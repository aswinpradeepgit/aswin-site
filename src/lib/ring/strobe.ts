// The strobe card: the transition, as a chronophotograph. A large card lies
// on the floor beside the transition's block. As the chapter is read, a pose
// repeated in fainter copies spreads from one stacked shape across the card,
// left to right, the last copy in the accent, as in strobe photographs of a
// body in motion.
//
// The poses are frames of a real muscle-up attempt, made from a clip with
// `npm run frames -- clip.mp4` into public/strobe/. Until those exist the
// card is a poster, its own word strobed in place of a figure: nothing here
// draws a body.
import {
  CanvasTexture,
  CustomBlending,
  Euler,
  LinearFilter,
  Mesh,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  type Texture,
} from 'three';
import { cardVertex, strobeFragment, STROBE_MAX } from './shaders';
import { readPalette, type Palette } from './poster';
import { tokenRgb01 } from '../tokens';

/** The card's size on the floor, world units: long side, short side. */
export const STROBE_W = 2.8;
export const STROBE_D = 1.75;

type Manifest = { frames: string[]; width: number; height: number };

const ASPECT = STROBE_W / STROBE_D;

export class Strobe {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private base = document.createElement('canvas');
  private sprite = document.createElement('canvas');
  private spread = 0;

  constructor(private phone: boolean) {
    const FB = { l: 0.5, c: 0, h: 0 };
    const mat = new ShaderMaterial({
      vertexShader: cardVertex,
      fragmentShader: strobeFragment,
      uniforms: {
        uBend: { value: 0 },
        uFocus: { value: [0, 0, 0] },
        uBase: { value: null },
        uSprite: { value: null },
        uGrid: { value: [1, 1] },
        uCopies: { value: 9 },
        uSingle: { value: 1 },
        uBox: { value: [0.5, 0.5, 0.6, 0.3] },
        uRange: { value: [0.3, 0.7] },
        uSpread: { value: 0 },
        uInk: { value: tokenRgb01('--color-ink', FB) },
        uAccent: { value: tokenRgb01('--color-accent', FB) },
        uPaper: { value: tokenRgb01('--color-paper', FB) },
        uDepth: { value: [10, 24, 0] },
        uFocusFall: { value: [4.5, 9, 0] },
        uAlpha: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(new PlaneGeometry(STROBE_W, STROBE_D), mat);
    // Flat on the floor, its left-to-right running away from the start of the
    // chapter: it reads the right way up from the chapter's last shot, high
    // above on the +x side.
    this.mesh.quaternion.copy(
      new Quaternion().setFromEuler(new Euler(0, Math.PI / 2, 0)).multiply(new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0))),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Paints the poster and the placeholder, then loads the frames if there are any. */
  async paint(frames: string | null) {
    const pal = readPalette();
    const w = this.phone ? 768 : 1280;
    this.base.width = w;
    this.base.height = Math.round(w / ASPECT);
    paintBase(this.base, pal);
    this.setTexture('uBase', this.base);

    const manifest = frames ? await loadManifest(frames) : null;
    const loaded = manifest ? await loadAtlas(manifest, frames!, this.sprite, this.phone) : false;
    const u = this.mesh.material.uniforms;
    if (loaded && manifest) {
      const n = Math.min(manifest.frames.length, STROBE_MAX);
      const cols = Math.min(n, 4);
      u.uGrid.value = [cols, Math.ceil(n / cols)];
      u.uCopies.value = n;
      u.uSingle.value = 0;
      // A pose stands about two thirds of the card's height, and is never
      // more than half its width, so the movement has room to spread.
      const fa = manifest.width / manifest.height;
      const h = Math.min(0.6, (0.5 * ASPECT) / fa);
      const pw = (h * fa) / ASPECT;
      u.uBox.value = [0.5, 0.52, pw, h];
      u.uRange.value = [0.06 + pw / 2, 0.94 - pw / 2];
    } else {
      // The placeholder: the card's own word, strobed.
      paintWord(this.sprite, pal, this.phone);
      const pw = 0.46;
      const ph = (pw * ASPECT * this.sprite.height) / this.sprite.width;
      u.uGrid.value = [1, 1];
      u.uCopies.value = 8;
      u.uSingle.value = 1;
      u.uBox.value = [0.5, 0.54, pw, ph];
      u.uRange.value = [0.06 + pw / 2, 0.94 - pw / 2];
    }
    this.setTexture('uSprite', this.sprite);
  }

  /** 0: one stacked pose. 1: the whole movement across the card. */
  setSpread(p: number) {
    this.spread = p;
    this.mesh.material.uniforms.uSpread.value = p;
  }

  get spreadNow() {
    return this.spread;
  }

  private setTexture(name: 'uBase' | 'uSprite', canvas: HTMLCanvasElement) {
    const u = this.mesh.material.uniforms[name];
    (u.value as Texture | null)?.dispose();
    const t = new CanvasTexture(canvas);
    // As the posters: the canvas's colours go to the screen as they are.
    t.colorSpace = NoColorSpace;
    t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    u.value = t;
  }
}

/** The poster under the poses: the chapter, two rules, the label. */
function paintBase(canvas: HTMLCanvasElement, pal: Palette) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const u = H / 100;
  const pad = 7 * u;
  ctx.fillStyle = pal.paper2;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  const top = pad + 4.6 * u;
  ctx.fillStyle = pal.ink2;
  ctx.font = `500 ${5.2 * u}px ${pal.body}`;
  ctx.textAlign = 'left';
  ctx.fillText('03 The transition', pad, top);
  ctx.fillStyle = pal.rule;
  ctx.fillRect(pad, top + 3.6 * u, W - pad * 2, Math.max(1, 0.35 * u));

  const bottom = H - pad;
  ctx.fillStyle = pal.rule;
  ctx.fillRect(pad, bottom - 10.5 * u, W - pad * 2, Math.max(1, 0.35 * u));
  ctx.fillStyle = pal.accentText;
  ctx.font = `italic 800 ${8.4 * u}px ${pal.display}`;
  if ('fontStretch' in ctx) ctx.fontStretch = 'condensed';
  ctx.fillText('IN PROGRESS', pad, bottom);
}

/** The placeholder's pose: the word, in white; the shader tints each copy. */
function paintWord(canvas: HTMLCanvasElement, pal: Palette, phone: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const word = 'MUSCLE-UP';
  const size = phone ? 150 : 240;
  const font = `italic 900 ${size}px ${pal.display}`;
  ctx.font = font;
  if ('fontStretch' in ctx) ctx.fontStretch = 'extra-condensed';
  const w = Math.ceil(ctx.measureText(word).width + size * 0.3);
  canvas.width = w;
  canvas.height = Math.ceil(size * 0.95);
  ctx.font = font;
  if ('fontStretch' in ctx) ctx.fontStretch = 'extra-condensed';
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(word, size * 0.12, size * 0.82);
}

async function loadManifest(url: string): Promise<Manifest | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const m = (await res.json()) as Manifest;
    return Array.isArray(m.frames) && m.frames.length > 1 && m.width > 0 && m.height > 0 ? m : null;
  } catch {
    return null;
  }
}

/** Packs the frames into one grid, four across, within a texture's limit. */
async function loadAtlas(m: Manifest, url: string, canvas: HTMLCanvasElement, phone: boolean) {
  const n = Math.min(m.frames.length, STROBE_MAX);
  const cols = Math.min(n, 4);
  const rows = Math.ceil(n / cols);
  const max = phone ? 2048 : 4096;
  const s = Math.min(1, max / (cols * m.width), max / (rows * m.height));
  const cw = Math.floor(m.width * s);
  const ch = Math.floor(m.height * s);
  const dir = url.slice(0, url.lastIndexOf('/') + 1);
  const imgs = await Promise.all(
    m.frames.slice(0, n).map(
      (f) =>
        new Promise<HTMLImageElement | null>((res) => {
          const img = new Image();
          img.onload = () => res(img);
          img.onerror = () => res(null);
          img.src = dir + f;
        }),
    ),
  );
  if (imgs.some((i) => !i)) return false;
  canvas.width = cols * cw;
  canvas.height = rows * ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  imgs.forEach((img, i) => ctx.drawImage(img!, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch));
  return true;
}
