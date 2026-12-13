// Flex: letters near the pointer swell in weight, like a muscle, then relax.
// A tap or click clenches the whole word. Flexed letters also draw themselves
// into the heat field's glyph mask, so the field warms behind them.
import { gsap } from 'gsap';
import { tokenNumber } from './tokens';
import type { GlyphSource } from './heat/field';

interface Letter {
  el: HTMLElement;
  ch: string;
  /** Live flex, 0 (rest) to 1 (full) */
  f: number;
  /** Driven by clench and the intro wave */
  boost: { v: number };
  /** Centre at rest, in page pixels */
  cx: number;
  cy: number;
  wght: number;
  last: string;
}

/** How quickly a letter swells toward a stronger flex, and relaxes from it. */
const RISE = 15;
const RELAX = 3.2;

export class FlexWord implements GlyphSource {
  private root: HTMLElement;
  private letters: Letter[];
  private rest = { wght: 100, wdth: 100, ytuc: 712 };
  private peak = { wght: 1000, wdth: 94, ytuc: 760 };
  private clenchWdth = 44;
  private px = 0;
  private py = 0;
  private hovering = false;
  private size = 100;
  private drewLast = false;
  enabled = true;
  /** Called when the word clenches, so the heart can answer it. */
  onClench: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.letters = Array.from(root.querySelectorAll<HTMLElement>('.name__l')).map((el) => ({
      el,
      ch: el.textContent ?? '',
      f: 0,
      boost: { v: 0 },
      cx: 0,
      cy: 0,
      wght: 100,
      last: '',
    }));
    this.readTokens();
    root.addEventListener('pointerdown', (e) => this.clench(e.clientX));
    this.measure();
  }

  private settings(wght: number, wdth: number, ytuc: number) {
    return `"wght" ${wght.toFixed(1)}, "wdth" ${wdth.toFixed(1)}, "YTUC" ${ytuc.toFixed(0)}`;
  }

  /** Heavy letters lose their side bearings; give a flexed letter air so neighbours never touch. */
  private spacing(e: number, clench: number) {
    return `${(0.03 * e * (1 - 0.5 * clench)).toFixed(4)}em`;
  }

  /** Rest and peak loads from tokens.css; they change at the phone breakpoint. */
  private readTokens() {
    this.rest = {
      wght: tokenNumber('--load-hero-wght', 100),
      wdth: tokenNumber('--load-hero-wdth', 100),
      ytuc: tokenNumber('--rest-ytuc', 712),
    };
    this.peak = {
      wght: tokenNumber('--flex-wght', 1000),
      wdth: tokenNumber('--flex-wdth', 94),
      ytuc: tokenNumber('--flex-ytuc', 760),
    };
    this.clenchWdth = tokenNumber('--clench-wdth', 44);
  }

  /** Rest centres, so the pointer is measured against where letters live, never where they have swollen to. */
  measure() {
    this.readTokens();
    const restStr = this.settings(this.rest.wght, this.rest.wdth, this.rest.ytuc);
    for (const l of this.letters) {
      l.el.style.fontVariationSettings = restStr;
      l.el.style.letterSpacing = '';
    }
    const sx = window.scrollX, sy = window.scrollY;
    for (const l of this.letters) {
      const r = l.el.getBoundingClientRect();
      l.cx = r.left + r.width / 2 + sx;
      l.cy = r.top + r.height / 2 + sy;
      l.last = '';
    }
    this.size = parseFloat(getComputedStyle(this.root).fontSize) || 100;
  }

  pointer(clientX: number, clientY: number) {
    this.px = clientX;
    this.py = clientY;
    this.hovering = true;
  }

  leave() {
    this.hovering = false;
  }

  /** Clench: the whole word flexes outward from the letter nearest x. */
  clench(clientX: number) {
    if (!this.enabled) return;
    const x = clientX + window.scrollX;
    let from = 0;
    let best = Infinity;
    this.letters.forEach((l, i) => {
      const d = Math.abs(l.cx - x);
      if (d < best) { best = d; from = i; }
    });
    const boosts = this.letters.map((l) => l.boost);
    gsap.killTweensOf(boosts);
    this.onClench?.();
    gsap
      .timeline()
      .to(boosts, { v: 1, duration: 0.16, ease: 'power2.out', stagger: { each: 0.045, from } })
      .to(boosts, { v: 0, duration: 0.95, ease: 'power3.out', stagger: { each: 0.045, from } }, '+=0.22');
  }

  /** The entrance: one wave across the word, under 0.8s, showing it can move. */
  wave() {
    const boosts = this.letters.map((l) => l.boost);
    gsap
      .timeline()
      .to(boosts, { v: 0.62, duration: 0.2, ease: 'power2.out', stagger: 0.05 })
      .to(boosts, { v: 0, duration: 0.42, ease: 'power2.inOut', stagger: 0.05 }, 0.2);
  }

  update(dt: number, beatEnv: number) {
    const sx = window.scrollX, sy = window.scrollY;
    const reach = this.size * 0.5;
    for (const l of this.letters) {
      let prox = 0;
      if (this.enabled && this.hovering) {
        const dx = (this.px + sx - l.cx) / reach;
        const dy = (this.py + sy - l.cy) / (reach * 1.15);
        prox = Math.exp(-(dx * dx + dy * dy));
      }
      const target = Math.max(prox, l.boost.v);
      const rate = target > l.f ? RISE : RELAX;
      l.f += (target - l.f) * (1 - Math.exp(-dt * rate));
      if (l.f < 0.0005) l.f = 0;

      // Ease the swell so it bulges early and tops out firmly.
      const e = 1 - (1 - l.f) * (1 - l.f);
      // The clench works the word in place: full weight, width pulled in so
      // the whole word still fits its container.
      const clench = Math.min(1, l.boost.v);
      const wght = this.rest.wght + (this.peak.wght - this.rest.wght) * e + beatEnv * 16 * (1 - e);
      const hoverWdth = this.rest.wdth + (this.peak.wdth - this.rest.wdth) * e;
      const wdth = hoverWdth + (this.clenchWdth - hoverWdth) * clench;
      const ytuc = this.rest.ytuc + (this.peak.ytuc - this.rest.ytuc) * e;
      l.wght = wght;
      const str = this.settings(wght, wdth, ytuc);
      if (str !== l.last) {
        l.el.style.fontVariationSettings = str;
        l.el.style.letterSpacing = this.spacing(e, clench);
        l.last = str;
      }
    }
  }

  /** Glyph mask for the heat field: each flexed letter, drawn where it stands. */
  draw(ctx: CanvasRenderingContext2D, scaleX: number, scaleY: number) {
    const any = this.letters.some((l) => l.f > 0.01);
    if (!any && !this.drewLast) return false;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (!any) {
      this.drewLast = false;
      return true;
    }
    const px = this.size * scaleY;
    ctx.fillStyle = 'white';
    ctx.textBaseline = 'alphabetic';
    for (const l of this.letters) {
      if (l.f <= 0.01) continue;
      const r = l.el.getBoundingClientRect();
      ctx.font = `${Math.round(l.wght)} ${px.toFixed(1)}px "Roboto Flex"`;
      const w = ctx.measureText(l.ch).width || 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, l.f * 1.15);
      ctx.translate(r.left * scaleX, (r.top + this.size * 0.712) * scaleY);
      ctx.scale((r.width * scaleX) / w, 1);
      ctx.fillText(l.ch, 0, 0);
      ctx.restore();
    }
    this.drewLast = true;
    return true;
  }
}
