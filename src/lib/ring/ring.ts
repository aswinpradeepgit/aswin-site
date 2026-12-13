// The ring: N poster cards around a vertical axis, tilted toward the viewer,
// turning slowly. Scroll and drag add spin that settles with a damped, physical
// decay; speed brings motion blur and a slight chromatic split. The hovered
// card tilts toward the cursor and the ring eases to a stop under it.
import {
  CanvasTexture,
  CustomBlending,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  VideoTexture,
  WebGLRenderer,
  ZeroFactor,
  NoColorSpace,
} from 'three';
import { cardFragment, cardVertex, cutFragment, cutVertex } from './shaders';
import { paintPoster, readPalette, type CardData } from './poster';
import { tokenNumber, tokenRgb01 } from '../tokens';

const TAU = Math.PI * 2;
const CARD_W = 1;
const CARD_H = 4 / 3;
const MARGIN = 0.16; // quad overhang each side, for blur to smear into
const TILT_X = 0.24; // the ring leans toward the viewer
const TILT_Z = -0.07;

export type RingOpts = {
  phone: boolean;
  /** Reduced motion: one still frame, no input. */
  still: boolean;
};

type Card = {
  data: CardData;
  pivot: Group;
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  base: number; // angle on the ring
  tiltX: number;
  tiltY: number;
  lift: number;
  video?: HTMLVideoElement;
};

export class Ring {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(22, 1, 0.1, 80);
  private group = new Group();
  private cards: Card[] = [];
  private cut: Mesh<PlaneGeometry, ShaderMaterial>;
  private maskCanvas = document.createElement('canvas');
  private maskTex: CanvasTexture;
  private ray = new Raycaster();
  private pointer = new Vector2(9, 9);
  private pointerIn = false;
  private radius: number;
  private size = { w: 1, h: 1 };
  private dpr = 1;

  /** The ring's angle, radians. */
  angle = 0;
  /** Extra spin from scroll and drag, radians per second; it decays. */
  spin = 0;
  /** How fast it turns on its own, 0 to 1 (eased; 0 when paused or hovered). */
  drive = 1;
  driveTarget = 1;
  /** The entrance, 0 to 1, tweened from outside. */
  intro = 1;
  /** The name's left-to-right reveal, 0 to 1. */
  nameReveal = 1;
  /** False where the name could not be matched: no cutout. */
  cutoutOk = true;
  hovered: Card | null = null;
  dragging = false;
  onFront: (i: number, card: CardData) => void = () => {};

  private idle: number;
  private damping: number;
  private front = -1;
  private needsFrame = true;

  constructor(private canvas: HTMLCanvasElement, data: CardData[], private opts: RingOpts) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !opts.phone,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.dpr = Math.min(window.devicePixelRatio || 1, opts.phone ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this.dpr);

    // Negative: the ring turns so the moments pass the front in story order.
    this.idle = -tokenNumber('--ring-idle', 0.028) * TAU;
    this.damping = tokenNumber('--ring-damping', 2.6);

    const n = data.length;
    // Cards stand apart by about two thirds of a card, so the ring reads as a ring.
    this.radius = (n * CARD_W * 1.62) / TAU;

    this.group.rotation.set(TILT_X, 0, TILT_Z);
    this.scene.add(this.group);

    const geo = new PlaneGeometry(CARD_W * (1 + 2 * MARGIN), CARD_H);
    const paper = tokenRgb01('--color-paper', { l: 0.145, c: 0.009, h: 50 });
    const taps = opts.phone ? 5 : 9;
    const frag = cardFragment(taps);

    data.forEach((d, i) => {
      const base = (i / n) * TAU;
      const pivot = new Group();
      pivot.position.set(Math.sin(base) * this.radius, 0, Math.cos(base) * this.radius);
      pivot.rotation.y = base;
      const mat = new ShaderMaterial({
        vertexShader: cardVertex,
        fragmentShader: frag,
        uniforms: {
          uMap: { value: null },
          uMedia: { value: null },
          uHasMedia: { value: 0 },
          uMediaFit: { value: [1, 1, 0, 0] },
          uMargin: { value: MARGIN },
          uBlur: { value: 0 },
          uChroma: { value: 0 },
          uAlpha: { value: 1 },
          uLift: { value: 0 },
          uDepth: { value: [1, 2] },
          uResolution: { value: [1, 1] },
          uPaper: { value: paper },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
      });
      const mesh = new Mesh(geo, mat);
      pivot.add(mesh);
      this.group.add(pivot);
      this.cards.push({ data: d, pivot, mesh, base, tiltX: 0, tiltY: 0, lift: 0 });
    });

    // The cutout over the name.
    this.maskTex = new CanvasTexture(this.maskCanvas);
    this.maskTex.colorSpace = NoColorSpace;
    this.maskTex.minFilter = LinearFilter;
    this.maskTex.generateMipmaps = false;
    const cutMat = new ShaderMaterial({
      vertexShader: cutVertex,
      fragmentShader: cutFragment,
      uniforms: { uMask: { value: this.maskTex }, uRect: { value: [0, 0, 0, 0] }, uReveal: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    this.cut = new Mesh(new PlaneGeometry(1, 1), cutMat);
    this.cut.frustumCulled = false;
    this.cut.visible = false;
    // Drawn last: it clears the canvas around every letter, so the name (laid
    // over the ring) always stands on the page's own paper, whatever card
    // passes behind it.
    this.cut.renderOrder = 10;
    this.scene.add(this.cut);

    this.resize();
  }

  /** Paints every poster; returns when photos and clips have loaded enough to show. */
  async paint(): Promise<void> {
    const pal = readPalette();
    const n = this.cards.length;
    const w = this.opts.phone ? 480 : 720;
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    await Promise.all(
      this.cards.map(async (c, i) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = Math.round(w * (CARD_H / CARD_W));
        let image: HTMLImageElement | null = null;
        if (c.data.media && c.data.kind === 'image') image = await loadImage(c.data.media);
        if (c.data.media && c.data.kind === 'video') {
          const v = await loadVideo(c.data.media);
          if (v) {
            c.video = v;
            const vt = new VideoTexture(v);
            vt.colorSpace = NoColorSpace;
            const u = c.mesh.material.uniforms;
            u.uMedia.value = vt;
            u.uHasMedia.value = 1;
            // Cover the 3:4 card.
            const va = v.videoWidth / v.videoHeight;
            const ca = CARD_W / CARD_H;
            u.uMediaFit.value = va > ca ? [ca / va, 1, (1 - ca / va) / 2, 0] : [1, va / ca, 0, (1 - va / ca) / 2];
          }
        }
        paintPoster(canvas, c.data, pal, {
          index: i,
          total: n,
          angle: (c.base / TAU) * 360,
          image,
          videoWindow: !!c.video,
        });
        const tex = new CanvasTexture(canvas);
        tex.colorSpace = NoColorSpace;
        tex.anisotropy = aniso;
        tex.minFilter = LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        c.mesh.material.uniforms.uMap.value = tex;
      }),
    );
    this.renderer.compile(this.scene, this.camera);
    this.needsFrame = true;
  }

  /**
   * Draws the name's letters into the cutout mask, line by line, matched to
   * the real text by measurement. Returns false where this browser cannot set
   * the canvas font's width, so the caller lifts the name over the ring.
   */
  matchName(textEl: HTMLElement): boolean {
    const lines = [...textEl.querySelectorAll<HTMLElement>('[data-name-line]')];
    const ctx = this.maskCanvas.getContext('2d');
    if (!ctx || !lines.length) return (this.cutoutOk = false);
    const style = getComputedStyle(lines[0]);
    const size = parseFloat(style.fontSize);
    const host = this.canvas.getBoundingClientRect();
    const rects = lines.map((l) => l.getBoundingClientRect());
    if (rects.some((r) => r.width === 0)) return (this.cutoutOk = false);
    const box = {
      left: Math.min(...rects.map((r) => r.left)),
      top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
    // The knockout: a gap of paper around each letter.
    const halo = Math.max(3, size * 0.032);
    const pad = Math.ceil(size * 0.25);
    const s = Math.min(this.dpr, 1.5);
    const bw = box.right - box.left + pad * 2;
    const bh = box.bottom - box.top + pad * 2;
    const mw = Math.ceil(bw * s);
    const mh = Math.ceil(bh * s);
    if (mw !== this.maskCanvas.width || mh !== this.maskCanvas.height) {
      // A texture's storage is fixed once uploaded: a new size needs a new one.
      this.maskCanvas.width = mw;
      this.maskCanvas.height = mh;
      this.maskTex.dispose();
      this.maskTex = new CanvasTexture(this.maskCanvas);
      this.maskTex.colorSpace = NoColorSpace;
      this.maskTex.minFilter = LinearFilter;
      this.maskTex.generateMipmaps = false;
      this.cut.material.uniforms.uMask.value = this.maskTex;
    }
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    if ('fontStretch' in ctx) ctx.fontStretch = 'extra-condensed';
    if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.lineJoin = 'round';
    ctx.lineWidth = halo * 2;
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].textContent ?? '';
      const r = rects[i];
      const m = ctx.measureText(text);
      // Measure, then trust: the canvas text must be as wide as the real text.
      if (Math.abs(m.width - r.width) / r.width > 0.03) return (this.cutoutOk = false);
      const asc = m.fontBoundingBoxAscent ?? size * 0.9;
      const desc = m.fontBoundingBoxDescent ?? size * 0.22;
      // Each line is an inline block one line-height tall, its content area
      // centred in it, as CSS lays it out.
      const base = r.top - box.top + pad + (r.height - (asc + desc)) / 2 + asc;
      const x = r.left - box.left + pad;
      ctx.fillText(text, x, base);
      ctx.strokeText(text, x, base);
    }
    this.maskTex.needsUpdate = true;

    // The quad, in clip space, over the text box plus its padding.
    const x0 = box.left - pad - host.left;
    const x1 = box.right + pad - host.left;
    const y0 = box.bottom + pad - host.top;
    const y1 = box.top - pad - host.top;
    const W = host.width;
    const H = host.height;
    this.cut.material.uniforms.uRect.value = [(x0 / W) * 2 - 1, 1 - (y0 / H) * 2, (x1 / W) * 2 - 1, 1 - (y1 / H) * 2];
    this.cut.visible = true;
    this.needsFrame = true;
    return (this.cutoutOk = true);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Past the container's width the ring stops growing, as the page does.
    const fitAspect = Math.min(w, tokenNumber('--container', 1440) + 160) / h;
    // Fit: the ring's width inside 94% of the screen (more on a portrait one),
    // its height inside half, clear of the bar and the foot.
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    const R = this.radius;
    // Measured at the ring's centre plane; the front cards come nearer and
    // grow, so the shares are set a little under what they need.
    // A portrait screen lets the ring run past its edges, so cards stay big.
    const share = aspect < 0.8 ? 1.7 : 0.94;
    const dW = (2 * R + CARD_W) / (share * 2 * t * fitAspect);
    const dH = (2 * R * Math.sin(TILT_X) + CARD_H * 1.3) / (0.5 * 2 * t);
    const d = Math.max(dW, dH);
    this.camera.position.set(0, 0, d);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    const near = d - R;
    const far = d + R;
    for (const c of this.cards) {
      c.mesh.material.uniforms.uDepth.value = [near + R * 0.25, far];
      c.mesh.material.uniforms.uResolution.value = [w * this.dpr, h * this.dpr];
    }
    this.needsFrame = true;
  }

  setPixelRatio(r: number) {
    this.dpr = r;
    this.renderer.setPixelRatio(r);
    this.resize();
  }
  get pixelRatio() {
    return this.dpr;
  }

  pointerMove(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.pointerIn = true;
  }
  pointerLeave() {
    this.pointerIn = false;
    this.pointer.set(9, 9);
  }

  /** A push from the wheel or a swipe, in pixels. */
  impulse(px: number) {
    const k = tokenNumber('--ring-wheel', 0.00032) * TAU;
    // Scrolling down pushes the ring the way it already turns.
    this.spin = clamp(this.spin - px * k * 60, -7, 7);
  }

  /** A drag step, in pixels, over dt seconds. */
  drag(dx: number, dt: number) {
    const k = tokenNumber('--ring-drag', 0.0011) * TAU;
    const step = dx * k;
    this.angle += step;
    // The release keeps the hand's speed.
    const v = dt > 0 ? step / dt : 0;
    this.spin = clamp(this.spin * 0.6 + v * 0.4, -9, 9);
  }

  setPlaying(videosOn: boolean) {
    for (const c of this.cards) {
      if (!c.video) continue;
      if (videosOn) c.video.play().catch(() => {});
      else c.video.pause();
    }
  }

  /** One frame. `live` false holds the ring still but still answers the hand. */
  frame(dt: number, live: boolean) {
    // Hover: the ring eases to a stop under a card the cursor rests on.
    this.hover();
    const target = live && !this.hovered && !this.dragging ? this.driveTarget : 0;
    this.drive += (target - this.drive) * Math.min(1, dt * 3);
    if (!this.dragging) {
      this.spin *= Math.exp(-this.damping * dt);
      if (Math.abs(this.spin) < 1e-4) this.spin = 0;
    }
    const speed = this.idle * this.drive + (this.dragging ? 0 : this.spin);
    this.angle += speed * dt;

    // The entrance: the ring rises from edge-on and spins into place.
    const e = this.intro;
    const inv = 1 - e;
    this.group.rotation.set(TILT_X + inv * 1.05, this.angle + inv * 2.4, TILT_Z * e);
    const sc = 0.62 + 0.38 * e;
    this.group.scale.setScalar(sc);
    this.group.position.y = -0.04 - inv * 0.6;

    // Blur follows how fast the cards are moving, beyond the idle drift.
    const fast = Math.abs(this.dragging ? this.spin : speed + inv * 3.2);
    const blur = clamp((fast - Math.abs(this.idle) * 1.4) * 0.035, 0, this.opts.phone ? 0.09 : 0.13);
    const chroma = 0.0012 + clamp(fast * 0.0022, 0, 0.0075);

    const n = this.cards.length;
    let moving = Math.abs(speed) > 1e-4 || inv > 0;
    for (let i = 0; i < n; i++) {
      const c = this.cards[i];
      const u = c.mesh.material.uniforms;
      // Staggered arrival: each card fades in a beat after the one before.
      const a = clamp(e * 1.7 - (i / n) * 0.7, 0, 1);
      u.uAlpha.value = a;
      u.uBlur.value = blur;
      u.uChroma.value = chroma;
      // Hover tilt, damped toward its target.
      const k = Math.min(1, dt * 9);
      const isHover = this.hovered === c;
      const tx = isHover ? this.tiltTarget.x : 0;
      const ty = isHover ? this.tiltTarget.y : 0;
      const tl = isHover ? 1 : 0;
      c.tiltX += (tx - c.tiltX) * k;
      c.tiltY += (ty - c.tiltY) * k;
      c.lift += (tl - c.lift) * k;
      if (Math.abs(tx - c.tiltX) + Math.abs(ty - c.tiltY) + Math.abs(tl - c.lift) > 1e-3) moving = true;
      c.mesh.rotation.set(c.tiltX, c.tiltY, 0);
      c.mesh.position.z = c.lift * 0.22;
      c.mesh.scale.setScalar(1 + c.lift * 0.05);
      u.uLift.value = c.lift;
    }
    this.cut.material.uniforms.uReveal.value = this.nameReveal;

    // Which card faces the viewer.
    const step = TAU / n;
    const f = ((Math.round(-this.angle / step) % n) + n) % n;
    if (f !== this.front) {
      this.front = f;
      this.onFront(f, this.cards[f].data);
    }

    if (moving || this.needsFrame || this.hasVideo) {
      this.renderer.render(this.scene, this.camera);
      this.needsFrame = false;
    }
  }

  /** The ring's angle in degrees, 0 to 360. */
  get degrees() {
    const d = ((-this.angle * 180) / Math.PI) % 360;
    return d < 0 ? d + 360 : d;
  }

  private get hasVideo() {
    return this.cards.some((c) => c.video && !c.video.paused);
  }

  private tiltTarget = { x: 0, y: 0 };
  private hover() {
    if (!this.pointerIn || this.dragging || this.opts.still || this.intro < 1) {
      if (this.hovered) this.canvas.classList.remove('is-over-card');
      this.hovered = null;
      return;
    }
    this.ray.setFromCamera(this.pointer, this.camera);
    const hits = this.ray.intersectObjects(
      this.cards.map((c) => c.mesh),
      false,
    );
    let hit: Card | null = null;
    for (const h of hits) {
      const card = this.cards.find((c) => c.mesh === h.object) ?? null;
      if (!card || !h.uv) continue;
      // Only the face toward the viewer, and only the card, not its blur margin.
      const ux = (h.uv.x - 0.5) * (1 + 2 * MARGIN) + 0.5;
      if (ux < 0 || ux > 1) continue;
      const normal = h.face?.normal.clone().transformDirection(card.mesh.matrixWorld);
      if (normal && normal.dot(this.ray.ray.direction) > 0) continue;
      hit = card;
      // Tilt toward the cursor: the near edge turns to meet it.
      this.tiltTarget.y = (ux - 0.5) * 0.55;
      this.tiltTarget.x = -(h.uv.y - 0.5) * 0.45;
      break;
    }
    if (!!hit !== !!this.hovered) this.canvas.classList.toggle('is-over-card', !!hit);
    this.hovered = hit;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function loadVideo(src: string): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    const done = (ok: boolean) => resolve(ok ? v : null);
    v.addEventListener('loadeddata', () => done(true), { once: true });
    v.addEventListener('error', () => done(false), { once: true });
    window.setTimeout(() => done(v.readyState >= 2), 5000);
    v.src = src;
  });
}

export type { Texture };
