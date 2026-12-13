// The scene: N poster cards and the floor they land on.
//
// In the hero the cards stand in a ring around a vertical axis, tilted toward
// the viewer, turning slowly. Scroll and drag add spin that settles with a
// damped, physical decay; speed brings motion blur and a slight chromatic
// split. The hovered card tilts toward the cursor and the ring eases to a stop
// under it.
//
// Past the hero the ring unrolls: card by card, each one peels off the ring
// and glides down onto its slot in its chapter's block on the floor grid,
// while the camera follows a path of shots set from outside (src/lib/story).
import {
  CanvasTexture,
  CustomBlending,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NoColorSpace,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  VideoTexture,
  WebGLRenderer,
} from 'three';
import { Strobe } from './strobe';
import { Spine } from './spine';
import { laneAt, type Spine as SpinePlace } from '../story/path';
import { NAME_CELLS, cardFragment, cardVertex, floorFragment, floorVertex, nameFragment, nameVertex } from './shaders';
import { paintPoster, readPalette, type CardData } from './poster';
import { tokenCss, tokenNumber, tokenRgb01 } from '../tokens';
import { CELL, type Shot, type Slot } from '../story/path';

const TAU = Math.PI * 2;
const CARD_W = 1;
const CARD_H = 4 / 3;
const MARGIN = 0.16; // quad overhang each side, for blur to smear into
// The kinetic name: the most a letter leans (x per y, on top of the italic)
// and stretches, at full spin. Small: the name is read before it is seen.
const NAME_LEAN = 0.2;
const NAME_STRETCH = 0.06;
const NAME_SLANT = 0.2; // Archivo's italic, near enough: cells split along it
const TILT_X = 0.32; // the ring leans toward the viewer, about 18°: an ellipse around the name
const TILT_Z = -0.07;
/** The ring's centre stands this high over the floor. */
export const RING_Y = 2.4;
const HERO_FOV = 22;
/** The ring rides a little above the name's line, so its front arc clips the
    foot of the letters and its back arc passes behind them. On a portrait
    screen the name stands in two lines, so the ring sits lower instead. */
const RING_LIFT = 0.2;
const RING_LIFT_PORTRAIT = -0.35;
/** How far the floor falls away with distance (the planet bend). */
const BEND = 0.0042;

export type RingOpts = {
  phone: boolean;
  /** Reduced motion: one still frame, no input. */
  still: boolean;
};

type Card = {
  data: CardData;
  holder: Object3D;
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  base: number; // angle on the ring
  local: Matrix4; // its place on the ring, in the ring's frame
  slot: Vector3;
  tiltX: number;
  tiltY: number;
  lift: number;
  /** How much of its opacity a card has lost to the words over it: 0 to 0.8. */
  dim: number;
  video?: HTMLVideoElement;
};

// Scratch, reused every frame.
const _m = new Matrix4();
const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _floorQ = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0));
const _look = new Vector3();
const _c = new Vector3();
const _ring = new Vector3();
/** A front card under the name keeps this much of its opacity. */
const UNDER_NAME = 0.35;
/** A card under the page's words (the story's, Spot me's) keeps this much. */
const UNDER_TEXT = 0.2;
const _ndc = new Vector2();

export class Ring {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  readonly camera = new PerspectiveCamera(HERO_FOV, 1, 0.1, 90);
  private group = new Group();
  private cards: Card[] = [];
  private floor: Mesh<PlaneGeometry, ShaderMaterial>;
  private name: Mesh<PlaneGeometry, ShaderMaterial>;
  private maskCanvas = document.createElement('canvas');
  private maskTex: CanvasTexture;
  private ray = new Raycaster();
  private pointer = new Vector2(9, 9);
  private pointerIn = false;
  private radius: number;
  private size = { w: 1, h: 1 };
  private dpr = 1;
  private heroDist = 12;
  private lift = RING_LIFT;
  /** The name's box in page coordinates: left, top, right, bottom. */
  private nameBox: [number, number, number, number] | null = null;
  /** Each line of the name, in page coordinates: what a front card must not cover. */
  private nameLines: [number, number, number, number][] = [];
  /** Text any card fades behind (the story's big type, Spot me's words), in page coordinates. */
  private clearRects: [number, number, number, number][] = [];
  /** Where the ring stands on the floor (x, z): the origin in the hero, past Lockout for Spot me. */
  readonly anchor = new Vector3();

  /** The ring's angle, radians. */
  angle = 0;
  /** The transition's chronophotograph, on the floor. */
  strobe: Strobe;
  /** The bar path, the story's spine, over the floor. */
  spine: Spine;
  /** How far the story has drawn the bar path, in its k (0 to 5). */
  draw = 0;
  private strobeAt: [number, number] = [0, -6];
  /** The kinetic name: off under reduced motion. */
  kinetic = true;
  private letters = 0;
  private kLean = new Float32Array(NAME_CELLS);
  private kVel = new Float32Array(NAME_CELLS);
  private kDrive = new Float32Array(NAME_CELLS);
  /** Extra spin from scroll and drag, radians per second; it decays. */
  spin = 0;
  /** How fast it turns on its own, 0 to 1 (eased; 0 when paused or hovered). */
  drive = 1;
  driveTarget = 1;
  /** The entrance, 0 to 1, tweened from outside. */
  intro = 1;
  /** The name's left-to-right reveal, 0 to 1. */
  nameReveal = 1;
  /** Ring to floor, 0 to 1, set from the scroll. */
  unroll = 0;
  /** Where the camera stands; set from outside, the hero's shot by default. */
  shot: Shot;
  /** Screen-space framing for the story: shift of the subject, in clip units. */
  frameShift = { x: 0.34, y: 0 };
  /** The page's scroll, for the name's knockout. */
  scrollY = 0;
  hovered: Card | null = null;
  /** The card the keyboard is on (its focus ring shows), or -1. */
  focused = -1;
  /** 0 to 1: a card is open; the ring slows almost to a stop. */
  calm = 0;
  private bendNow = 0;
  dragging = false;
  onFront: (i: number, card: CardData) => void = () => {};
  /** The cursor has come onto a card. */
  onHover: () => void = () => {};

  private idle: number;
  private damping: number;
  private front = -1;
  private needsFrame = true;
  /** The plate drop: seconds since it hit (-1 when still), and where. */
  private waveT = -1;
  private waveAt = { x: 0, z: 0 };
  private waveR = 0;
  private waveA = 0;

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
    this.scene.add(this.group);

    const geo = new PlaneGeometry(CARD_W * (1 + 2 * MARGIN), CARD_H);
    const paper = tokenRgb01('--color-paper', { l: 0.177, c: 0.014, h: 169.6 });
    const accent = tokenRgb01('--color-accent', { l: 0.929, c: 0.221, h: 124.4 });
    const frag = cardFragment(opts.phone ? 5 : 9);

    data.forEach((d, i) => {
      const base = (i / n) * TAU;
      const local = new Matrix4().compose(
        new Vector3(Math.sin(base) * this.radius, 0, Math.cos(base) * this.radius),
        new Quaternion().setFromEuler(new Euler(0, base, 0)),
        new Vector3(1, 1, 1),
      );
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
          uDepth: { value: [1, 2, 0.38] },
          uResolution: { value: [1, 1] },
          uPaper: { value: paper },
          uBend: { value: 0 },
          uFocus: { value: new Vector3() },
          uFocusFall: { value: [4.5, 9, 0] },
          uAccent: { value: accent },
          uRing: { value: 0 },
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
      const holder = new Object3D();
      holder.add(mesh);
      this.scene.add(holder);
      this.cards.push({ data: d, holder, mesh, base, local, slot: new Vector3(0, 0, -6), tiltX: 0, tiltY: 0, lift: 0, dim: 0 });
    });

    // The floor: one big ruled plane that follows the camera a cell at a time,
    // so it never ends.
    // Fine enough for the plate drop's ring to bend the floor smoothly.
    const seg = opts.phone ? 96 : 150;
    const floorGeo = new PlaneGeometry(150, 150, seg, seg);
    floorGeo.rotateX(-Math.PI / 2);
    this.floor = new Mesh(
      floorGeo,
      new ShaderMaterial({
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
        uniforms: {
          uLine: { value: tokenRgb01('--color-rule-floor', { l: 0.34, c: 0.024, h: 168 }) },
          uLineLit: { value: tokenRgb01('--color-ink-2', { l: 0.82, c: 0.018, h: 150 }) },
          uLineBar: { value: tokenRgb01('--color-muted', { l: 0.697, c: 0.026, h: 166.7 }) },
          uBar: { value: [0, 0, 0] },
          uWave: { value: [0, 0, 0, 0] },
          uWaveWidth: { value: 1.5 },
          uCell: { value: [CELL.w, CELL.d] },
          uFade: { value: [9, 40] },
          uOpacity: { value: 0 },
          uBend: { value: BEND },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneMinusSrcAlphaFactor,
      }),
    );
    this.floor.renderOrder = -10;
    this.floor.frustumCulled = false;
    this.floor.visible = false;
    this.scene.add(this.floor);
    this.strobe = new Strobe(opts.phone);
    this.scene.add(this.strobe.mesh);
    this.spine = new Spine(opts.phone);
    this.scene.add(this.spine.mesh);

    // The name, in the scene. It sorts with the cards by its place, the ring's
    // centre: the back half of the ring draws before it, the front half after.
    this.maskTex = this.makeMaskTexture();
    const nameMat = new ShaderMaterial({
      vertexShader: nameVertex,
      fragmentShader: nameFragment,
      uniforms: {
        uMask: { value: this.maskTex },
        uRect: { value: [0, 0, 0, 0] },
        uReveal: { value: 1 },
        uCells: { value: new Float32Array(NAME_CELLS * 4) },
        uBase: { value: new Float32Array(NAME_CELLS) },
        uLean: { value: new Float32Array(NAME_CELLS) },
        uStretch: { value: new Float32Array(NAME_CELLS) },
        uCount: { value: 0 },
        uActive: { value: 0 },
        uAspect: { value: 1 },
        uSlant: { value: NAME_SLANT },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    this.name = new Mesh(new PlaneGeometry(1, 1), nameMat);
    this.name.frustumCulled = false;
    // Over every card, always: no card covers any part of the name.
    this.name.renderOrder = 10;
    this.name.visible = false;
    this.scene.add(this.name);

    this.shot = { focus: [0, RING_Y, 0], yaw: 0, pitch: 0, dist: 12, roll: 0, fov: HERO_FOV, frame: 0 };
    this.resize();
  }

  private makeMaskTexture() {
    const t = new CanvasTexture(this.maskCanvas);
    t.colorSpace = NoColorSpace;
    t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    // Uploaded premultiplied, so the halo's soft edge blends without a fringe.
    t.premultiplyAlpha = true;
    return t;
  }

  /** Each card's slot on the floor, in card order. */
  setSlots(slots: Slot[]) {
    slots.forEach((s, i) => this.cards[i]?.slot.set(s.x, 0.002, s.z));
    this.needsFrame = true;
  }

  /** The hero's shot: the ring framed whole, looking level at its centre. */
  heroShot(): Shot {
    return this.ringShot(0, 0);
  }

  /** The ring framed whole, as in the hero, standing at (x, z) on the floor. */
  ringShot(x: number, z: number): Shot {
    return { focus: [x, RING_Y, z], yaw: 0, pitch: 0, dist: this.heroDist, roll: 0, fov: HERO_FOV, frame: 0 };
  }

  /** Text no card may sit under at full strength, in page coordinates. */
  setClear(rects: [number, number, number, number][]) {
    this.clearRects = rects;
    this.needsFrame = true;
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
        if (c.data.media && c.data.kind === 'video' && !c.video) {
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
        (c.mesh.material.uniforms.uMap.value as CanvasTexture | null)?.dispose();
        c.mesh.material.uniforms.uMap.value = tex;
      }),
    );
    await this.strobe.paint(this.canvas.dataset.strobe || null);
    this.renderer.compile(this.scene, this.camera);
    this.needsFrame = true;
  }

  /** The bar path's place on the floor. */
  setSpine(p: SpinePlace) {
    this.spine.place(p);
    // The bar: about a real bar's width either side of where the path crosses it.
    const x = laneAt(p.lane, p.barZ);
    this.floor.material.uniforms.uBar.value = [p.barZ, x - 2.2, x + 2.2];
    this.needsFrame = true;
  }

  /** The strobe card's place on the floor. */
  setStrobe(x: number, z: number) {
    this.strobe.mesh.position.set(x, 0.002, z);
    this.strobeAt = [x, z];
  }

  /** How far the strobe card's poses have spread, 0 to 1. */
  setSpread(p: number) {
    if (Math.abs(p - this.strobe.spreadNow) < 1e-4) return;
    this.strobe.setSpread(p);
    this.needsFrame = true;
  }

  /**
   * Draws the name into the scene, line by line, matched to the real text by
   * measurement: ink letters on a halo of paper. Where this browser cannot set
   * the canvas font's width, it returns false and the page's own text shows.
   */
  matchName(textEl: HTMLElement): boolean {
    const lines = [...textEl.querySelectorAll<HTMLElement>('[data-name-line]')];
    const ctx = this.maskCanvas.getContext('2d');
    this.nameBox = null;
    this.nameLines = [];
    this.name.visible = false;
    if (!ctx || !lines.length) return false;
    const style = getComputedStyle(lines[0]);
    const size = parseFloat(style.fontSize);
    const rects = lines.map((l) => l.getBoundingClientRect());
    if (rects.some((r) => r.width === 0)) return false;
    const box = {
      left: Math.min(...rects.map((r) => r.left)),
      top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
    // A gap of paper around each letter, over the cards behind.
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
      this.maskTex = this.makeMaskTexture();
      this.name.material.uniforms.uMask.value = this.maskTex;
    }
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    if ('fontStretch' in ctx) ctx.fontStretch = 'extra-condensed';
    if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const FB = { l: 0.5, c: 0, h: 0 };
    const ink = tokenCss('--color-ink', FB);
    ctx.fillStyle = ink;
    ctx.strokeStyle = tokenCss('--color-paper', FB);
    ctx.lineJoin = 'round';
    ctx.lineWidth = halo * 2;
    // Each letter's cell, for the kinetic name: one band per row of text
    // (the lines may sit side by side or stack), split at each letter's
    // advance, along the italic's slant. The cells tile the whole mask.
    const nu = this.name.material.uniforms;
    const cells = nu.uCells.value as Float32Array;
    const bases = nu.uBase.value as Float32Array;
    const rows: number[][] = [];
    rects.forEach((r, i) => {
      const row = rows.find((g) => Math.abs(rects[g[0]].top - r.top) < size * 0.3);
      if (row) row.push(i);
      else rows.push([i]);
    });
    rows.sort((a, b) => rects[a[0]].top - rects[b[0]].top);
    const rowTop = rows.map((g) => Math.min(...g.map((i) => rects[i].top)) - box.top + pad);
    const rowBot = rows.map((g) => Math.max(...g.map((i) => rects[i].bottom)) - box.top + pad);
    let count = 0;
    rows.forEach((g, ri) => {
      const y0 = ri === 0 ? 0 : (rowBot[ri - 1] + rowTop[ri]) / 2;
      const y1 = ri === rows.length - 1 ? bh : (rowBot[ri] + rowTop[ri + 1]) / 2;
      const letters: { a: number; b: number; base: number }[] = [];
      for (const i of g.sort((p, q) => rects[p].left - rects[q].left)) {
        const text = lines[i].textContent ?? '';
        const r = rects[i];
        const m = ctx.measureText(text);
        const asc = m.fontBoundingBoxAscent ?? size * 0.9;
        const desc = m.fontBoundingBoxDescent ?? size * 0.22;
        const base = r.top - box.top + pad + (r.height - (asc + desc)) / 2 + asc;
        const x = r.left - box.left + pad;
        const chars = [...text];
        for (let k = 0; k < chars.length; k++) {
          letters.push({
            a: x + ctx.measureText(chars.slice(0, k).join('')).width,
            b: x + ctx.measureText(chars.slice(0, k + 1).join('')).width,
            base,
          });
        }
      }
      letters.forEach((l, k) => {
        if (count >= NAME_CELLS) return;
        const a = k === 0 ? 0 : (letters[k - 1].b + l.a) / 2;
        const b = k === letters.length - 1 ? bw : (l.b + letters[k + 1].a) / 2;
        // The texture's v runs up from the bottom.
        cells.set([a / bw, 1 - y1 / bh, b / bw, 1 - y0 / bh], count * 4);
        bases[count] = 1 - l.base / bh;
        count++;
      });
    });
    this.letters = count;
    nu.uCount.value = count;
    nu.uAspect.value = bh / bw;
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].textContent ?? '';
      const r = rects[i];
      const m = ctx.measureText(text);
      // Measure, then trust: the canvas text must be as wide as the real text.
      if (Math.abs(m.width - r.width) / r.width > 0.03) return false;
      const asc = m.fontBoundingBoxAscent ?? size * 0.9;
      const desc = m.fontBoundingBoxDescent ?? size * 0.22;
      // Each line is an inline block one line-height tall, its content area
      // centred in it, as CSS lays it out.
      const base = r.top - box.top + pad + (r.height - (asc + desc)) / 2 + asc;
      const x = r.left - box.left + pad;
      ctx.strokeText(text, x, base);
    }
    // The ink over every halo, so one line's halo never covers the other's letters.
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].textContent ?? '';
      const r = rects[i];
      const m = ctx.measureText(text);
      const asc = m.fontBoundingBoxAscent ?? size * 0.9;
      const desc = m.fontBoundingBoxDescent ?? size * 0.22;
      const base = r.top - box.top + pad + (r.height - (asc + desc)) / 2 + asc;
      ctx.fillText(text, r.left - box.left + pad, base);
    }
    this.maskTex.needsUpdate = true;
    // Kept in page coordinates; the frame moves it with the scroll.
    const y = window.scrollY;
    this.nameBox = [box.left - pad, box.top - pad + y, box.right + pad, box.bottom + pad + y];
    this.nameLines = rects.map((r) => [r.left - halo, r.top + y, r.right + halo, r.bottom + y]);
    this.name.visible = true;
    this.needsFrame = true;
    return true;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Fit: the ring's width inside 94% of the screen (more on a portrait one),
    // its height inside 62%, clear of the bar and the foot. Past the
    // container's width the ring stops growing, as the page does.
    const t = Math.tan((HERO_FOV * Math.PI) / 360);
    const R = this.radius;
    const fitAspect = Math.min(w, tokenNumber('--container', 1440) + 160) / h;
    const share = aspect < 0.8 ? 1.7 : 0.94;
    this.lift = aspect < 0.8 ? RING_LIFT_PORTRAIT : RING_LIFT;
    const dW = (2 * R + CARD_W) / (share * 2 * t * fitAspect);
    const dH = (2 * R * Math.sin(TILT_X) + CARD_H * 1.3) / (0.62 * 2 * t);
    this.heroDist = Math.max(dW, dH);
    if (this.shot.frame === 0 && this.shot.pitch === 0) this.shot.dist = this.heroDist;
    for (const c of this.cards) c.mesh.material.uniforms.uResolution.value = [w * this.dpr, h * this.dpr];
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

  /** The scroll's own speed, in pixels per frame, pushing the ring as it unrolls. */
  scrollPush(v: number) {
    const k = tokenNumber('--ring-scroll', 0.004);
    this.spin = clamp(this.spin - v * k * (1 - this.unroll), -6, 6);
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

  /** Puts the camera on the current shot, with the story's framing. */
  private placeCamera() {
    const s = this.shot;
    const cp = Math.cos(s.pitch);
    this.camera.position.set(
      s.focus[0] + s.dist * cp * Math.sin(s.yaw),
      s.focus[1] + s.dist * Math.sin(s.pitch),
      s.focus[2] + s.dist * cp * Math.cos(s.yaw),
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(_look.set(s.focus[0], s.focus[1], s.focus[2]));
    this.camera.rotateZ(s.roll);
    // The plate drop's impact: a short, fast shake that dies in half a second.
    if (this.waveT >= 0 && this.waveT < 0.6) {
      const t = this.waveT;
      const a = 0.035 * Math.exp(-7 * t);
      this.camera.position.x += a * Math.sin(t * 57);
      this.camera.position.y += a * Math.sin(t * 71 + 1.3);
      this.camera.rotateZ(a * 0.12 * Math.sin(t * 63 + 0.4));
    }
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    // Frame the subject beside the text: shift the projection's centre.
    const e = this.camera.projectionMatrix.elements;
    e[8] = -this.frameShift.x * s.frame;
    e[9] = -this.frameShift.y * s.frame;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.camera.updateMatrixWorld();
  }

  /** Nearer the camera than the ring's centre: a card of the front half. */
  private isFront(p: Vector3) {
    _ring.setFromMatrixPosition(this.group.matrixWorld);
    const cam = this.camera.position;
    return p.distanceToSquared(cam) < _ring.distanceToSquared(cam);
  }

  /** Whether a card, posed at (p, q, s), covers any of these page rects on screen. */
  private covers(p: Vector3, q: Quaternion, s: Vector3, rects: [number, number, number, number][]) {
    if (!rects.length) return false;
    const W = this.size.w;
    const H = this.size.h;
    let l = Infinity;
    let t = Infinity;
    let r = -Infinity;
    let b = -Infinity;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      _c.set((x * CARD_W * s.x) / 2, (y * CARD_H * s.y) / 2, 0).applyQuaternion(q).add(p);
      // The floor's curve, as the card shader bends it.
      const dx = _c.x - this.camera.position.x;
      const dz = _c.z - this.camera.position.z;
      _c.y -= this.bendNow * (dx * dx + dz * dz);
      _c.project(this.camera);
      if (_c.z > 1) return false;
      const px = ((_c.x + 1) / 2) * W;
      const py = ((1 - _c.y) / 2) * H;
      l = Math.min(l, px);
      r = Math.max(r, px);
      t = Math.min(t, py);
      b = Math.max(b, py);
    }
    const sy = this.scrollY;
    return rects.some(([nl, nt, nr, nb]) => l < nr && r > nl && t < nb - sy && b > nt - sy);
  }

  /** The plate drop: a ring runs out through the floor from (x, z). */
  drop(x: number, z: number) {
    this.waveAt = { x, z };
    this.waveT = 0;
  }

  /** The floor's rise under a point, as the floor shader computes it. */
  private waveLift(x: number, z: number) {
    if (this.waveA <= 0) return 0;
    const d = Math.hypot(x - this.waveAt.x, z - this.waveAt.z);
    const u = (d - this.waveR) / 1.5;
    return this.waveA * (Math.exp(-u * u) - 0.35 * Math.exp(-(u + 1.6) * (u + 1.6)));
  }

  /** One frame. `live` false holds the ring still but still answers the hand. */
  frame(dt: number, live: boolean) {
    const U = this.unroll;
    this.placeCamera();
    // Hover: the ring eases to a stop under a card the cursor rests on.
    this.hover();
    const kbd = this.focused >= 0 && U < 0.5;
    const target = live && !this.hovered && !this.dragging && !kbd ? this.driveTarget * (1 - U) * (1 - 0.85 * this.calm) : 0;
    this.drive += (target - this.drive) * Math.min(1, dt * 3);
    if (!this.dragging) {
      this.spin *= Math.exp(-this.damping * dt);
      if (Math.abs(this.spin) < 1e-4) this.spin = 0;
    }
    const speed = this.idle * this.drive + (this.dragging ? 0 : this.spin);
    this.angle += speed * dt;
    // The keyboard brings its card round to the front.
    if (kbd && !this.dragging) {
      const n0 = this.cards.length;
      let d = (-(this.focused / n0) * TAU - this.angle) % TAU;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      this.angle += d * (1 - Math.exp(-5 * dt));
      if (Math.abs(d) > 1e-4) this.needsFrame = true;
    }

    // The entrance: the ring rises from edge-on and spins into place.
    const e = this.intro;
    const inv = 1 - e;
    this.group.rotation.set(TILT_X + inv * 1.05, this.angle + inv * 2.4, TILT_Z * e);
    this.group.scale.setScalar(0.62 + 0.38 * e);
    this.group.position.set(this.anchor.x, RING_Y + this.lift - inv * 0.6, this.anchor.z);
    this.group.updateMatrixWorld();

    // Blur follows how fast the ring's cards move, beyond the idle drift.
    const fast = Math.abs(this.dragging ? this.spin : speed + inv * 3.2) * (1 - U);
    const blur = clamp((fast - Math.abs(this.idle) * 1.4) * 0.035, 0, this.opts.phone ? 0.09 : 0.13);
    const chroma = 0.0012 + clamp(fast * 0.0022, 0, 0.0075);

    // Light falls off with distance: around the ring in the hero, toward the
    // horizon on the floor.
    const d0 = this.shot.dist;
    const near = mix(d0 - this.radius * 0.75, 10, U);
    const far = mix(d0 + this.radius, 24, U);
    const floorLight = mix(0.38, 0, U);
    const bend = BEND * U;
    this.bendNow = bend;

    // The plate drop: the ring runs out at 7 units a second and loses its
    // height as it goes; three seconds and it is gone.
    if (this.waveT >= 0) {
      this.waveT += dt;
      this.waveR = 7 * this.waveT;
      this.waveA = 0.42 * Math.exp(-1.3 * this.waveT) * Math.min(1, this.waveT * 12);
      if (this.waveT > 3.2) {
        this.waveT = -1;
        this.waveA = 0;
      }
    }
    this.floor.material.uniforms.uWave.value = [this.waveAt.x, this.waveAt.z, this.waveR, this.waveA];

    const n = this.cards.length;
    let moving = Math.abs(speed) > 1e-4 || inv > 0 || this.waveT >= 0;
    for (let i = 0; i < n; i++) {
      const c = this.cards[i];
      const u = c.mesh.material.uniforms;

      // Its pose: on the ring, on the floor, or on the way down.
      _m.multiplyMatrices(this.group.matrixWorld, c.local);
      _m.decompose(_p, _q, _s);
      // Cards leave in story order, each a beat after the one before.
      const t = clamp((U - (i / n) * 0.42) / 0.58, 0, 1);
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      if (k > 0) {
        const arc = Math.sin(Math.PI * k) * 1.1;
        _p.lerp(c.slot, k);
        _p.y += arc;
        _q.slerp(_floorQ, k);
        _s.setScalar(mix(_s.x, 1, k));
        // Cards on the floor ride the wave a little higher than the floor.
        _p.y += this.waveLift(c.slot.x, c.slot.z) * 1.25 * k;
      }
      c.holder.position.copy(_p);
      c.holder.quaternion.copy(_q);
      c.holder.scale.copy(_s);

      // Staggered arrival: each card fades in a beat after the one before.
      // A card nearer than the ring's centre, under the name, fades back
      // while it overlaps, so the name (drawn over every card) reads clean.
      // So does any card under the story's big type or Spot me's words.
      const dimTo = this.covers(_p, _q, _s, this.clearRects)
        ? 1 - UNDER_TEXT
        : U < 1 && this.name.visible && this.isFront(_p) && this.covers(_p, _q, _s, this.nameLines)
          ? 1 - UNDER_NAME
          : 0;
      c.dim += (dimTo - c.dim) * Math.min(1, dt * 10);
      if (Math.abs(dimTo - c.dim) > 1e-3) moving = true;
      u.uAlpha.value = clamp(e * 1.7 - (i / n) * 0.7, 0, 1) * (1 - c.dim);
      u.uBlur.value = blur;
      u.uChroma.value = chroma;
      u.uDepth.value = [near, far, floorLight];
      u.uBend.value = bend;
      (u.uFocus.value as Vector3).set(this.shot.focus[0], 0, this.shot.focus[2]);
      u.uFocusFall.value[2] = U;

      // Hover tilt, damped toward its target.
      const h = Math.min(1, dt * 9);
      u.uRing.value = this.focused === i ? 1 : 0;
      const isHover = this.hovered === c || this.focused === i;
      const tx = isHover ? this.tiltTarget.x : 0;
      const ty = isHover ? this.tiltTarget.y : 0;
      const tl = isHover ? 1 : 0;
      c.tiltX += (tx - c.tiltX) * h;
      c.tiltY += (ty - c.tiltY) * h;
      c.lift += (tl - c.lift) * h;
      if (Math.abs(tx - c.tiltX) + Math.abs(ty - c.tiltY) + Math.abs(tl - c.lift) > 1e-3) moving = true;
      c.mesh.rotation.set(c.tiltX, c.tiltY, 0);
      c.mesh.position.z = c.lift * 0.22;
      c.mesh.scale.setScalar(1 + c.lift * 0.05);
      u.uLift.value = c.lift;
    }

    // The floor appears as the ring comes down, and follows the camera a
    // whole cell at a time, so its lines never slide.
    const fo = this.floor.material.uniforms;
    fo.uOpacity.value = clamp((U - 0.1) / 0.5, 0, 1);
    this.floor.visible = fo.uOpacity.value > 0;
    // The bar path arrives with the floor and is drawn as far as the story.
    const pu = this.spine.mesh.material.uniforms;
    pu.uAlpha.value = fo.uOpacity.value;
    this.spine.mesh.visible = pu.uAlpha.value > 0 && this.draw > 0;
    pu.uDraw.value = this.draw;
    pu.uBend.value = bend;
    pu.uResolution.value = [this.size.w, this.size.h];
    // The strobe card lies on the floor with the cards: it arrives with the
    // floor, lifts with the plate drop and shares the floor's light.
    const su = this.strobe.mesh.material.uniforms;
    su.uAlpha.value = clamp((U - 0.55) / 0.35, 0, 1);
    this.strobe.mesh.visible = su.uAlpha.value > 0;
    if (this.strobe.mesh.visible) {
      const [sx, sz] = this.strobeAt;
      this.strobe.mesh.position.y = 0.002 + this.waveLift(sx, sz) * 1.25;
      su.uBend.value = bend;
      su.uDepth.value = [near, far, floorLight];
      su.uFocus.value = [this.shot.focus[0], 0, this.shot.focus[2]];
      su.uFocusFall.value = [4.5, 9, U];
    }
    const fx = Math.round(this.camera.position.x / CELL.w) * CELL.w;
    const fz = Math.round(this.camera.position.z / CELL.d) * CELL.d;
    this.floor.position.set(fx, 0, fz);

    // The kinetic name: each letter leans into the ring's spin a moment after
    // the one before it, and settles back on a damped spring.
    this.kineticName(dt, U);

    // The name rides with the page, drawn over every card (its renderOrder).
    this.name.position.set(0, RING_Y, 0);
    const cu = this.name.material.uniforms;
    cu.uReveal.value = this.nameReveal;
    if (this.nameBox) {
      const [l, t, r, b] = this.nameBox;
      const top = t - this.scrollY;
      const bottom = b - this.scrollY;
      const W = this.size.w;
      const H = this.size.h;
      this.name.visible = bottom > 0 && U < 1;
      cu.uRect.value = [(l / W) * 2 - 1, 1 - (bottom / H) * 2, (r / W) * 2 - 1, 1 - (top / H) * 2];
    }

    // Which card faces the viewer, while the ring is a ring.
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

  private kineticName(dt: number, U: number) {
    const nu = this.name.material.uniforms;
    const n = this.letters;
    const lean = nu.uLean.value as Float32Array;
    const stretch = nu.uStretch.value as Float32Array;
    // Only a real spin moves it: the slow tail of one is left alone.
    const sp = Math.max(0, Math.abs(this.spin) - 0.6) * Math.sign(this.spin);
    const sig = this.kinetic && this.name.visible ? clamp(sp / 4.4, -1, 1) * (1 - U) : 0;
    const h = Math.min(dt, 1 / 30);
    let active = false;
    for (let i = 0; i < n; i++) {
      // The letters on the side the spin comes from move first.
      const j = sig >= 0 ? i : n - 1 - i;
      this.kDrive[i] += (sig - this.kDrive[i]) * (1 - Math.exp(-h / (0.04 + 0.03 * j)));
      const acc = 180 * (this.kDrive[i] - this.kLean[i]) - 12 * this.kVel[i];
      this.kVel[i] += acc * h;
      this.kLean[i] += this.kVel[i] * h;
      if (Math.abs(this.kLean[i]) + Math.abs(this.kVel[i]) + Math.abs(this.kDrive[i]) > 1e-3) active = true;
      else this.kLean[i] = this.kVel[i] = this.kDrive[i] = 0;
      lean[i] = this.kLean[i] * NAME_LEAN;
      stretch[i] = Math.min(Math.abs(this.kLean[i]), 1.2) * NAME_STRETCH;
    }
    nu.uActive.value = active ? 1 : 0;
    if (active) this.needsFrame = true;
  }

  /** The index of a card by its moment's id, or -1 when it is not in the scene. */
  indexOf(id: string) {
    return this.cards.findIndex((c) => c.data.id === id);
  }

  /** The poster a card carries, to show on the open card's front. */
  posterCanvas(i: number): HTMLCanvasElement | null {
    const t = this.cards[i]?.mesh.material.uniforms.uMap.value as CanvasTexture | null;
    return (t?.image as HTMLCanvasElement) ?? null;
  }

  /** The card under a point on screen, facing the viewer, or -1. */
  pick(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    _ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(_ndc, this.camera);
    for (const h of this.ray.intersectObjects(this.cards.map((c) => c.mesh), false)) {
      const i = this.cards.findIndex((c) => c.mesh === h.object);
      if (i < 0 || !h.uv || !this.cards[i].mesh.visible) continue;
      const ux = (h.uv.x - 0.5) * (1 + 2 * MARGIN) + 0.5;
      if (ux < 0 || ux > 1) continue;
      const normal = h.face?.normal.clone().transformDirection(h.object.matrixWorld);
      if (normal && normal.dot(this.ray.ray.direction) > 0) continue;
      return i;
    }
    return -1;
  }

  /** A card is open as a page element: the scene's copy steps out of sight. */
  setHidden(i: number, hidden: boolean) {
    const c = this.cards[i];
    if (!c) return;
    c.mesh.visible = !hidden;
    this.needsFrame = true;
  }

  /** Whether a card's centre is on screen now. */
  onScreen(i: number) {
    const c = this.cards[i];
    if (!c) return false;
    _p.setFromMatrixPosition(c.holder.matrixWorld).project(this.camera);
    return Math.abs(_p.x) < 0.85 && Math.abs(_p.y) < 0.85 && _p.z < 1;
  }

  /**
   * Where a card is, as the page would draw it: its pose in the camera's
   * frame (world units, the floor's bend applied) and the projection a CSS
   * perspective needs to put an element exactly over it.
   */
  cardView(i: number, out: Matrix4) {
    const c = this.cards[i];
    c.holder.updateMatrixWorld(true);
    _m.copy(c.mesh.matrixWorld);
    const e = _m.elements;
    const dx = e[12] - this.camera.position.x;
    const dz = e[14] - this.camera.position.z;
    e[13] -= this.bendNow * (dx * dx + dz * dz);
    out.multiplyMatrices(this.camera.matrixWorldInverse, _m);
    const { w, h } = this.size;
    const P = h / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const sx = this.frameShift.x * this.shot.frame;
    const sy = this.frameShift.y * this.shot.frame;
    return { P, cx: w / 2 + (sx * w) / 2, cy: h / 2 - (sy * h) / 2, w, h, cardW: CARD_W };
  }

  /** The ring's width on screen in the hero, in CSS pixels, at its centre's depth. */
  get ringWidthPx() {
    const t = Math.tan((HERO_FOV * Math.PI) / 360);
    return ((2 * this.radius + CARD_W) / (2 * t * this.heroDist)) * this.size.h;
  }

  /** Something outside changed (the scroll, the camera): draw next frame. */
  invalidate() {
    this.needsFrame = true;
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
    // Hit-testing ignores the floor's bend; it is slight where cards are near.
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
    if (hit && hit !== this.hovered) this.onHover();
    this.hovered = hit;
  }

  render() {
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}
function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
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
