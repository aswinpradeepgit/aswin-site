// The pulse line: the heartbeat trace drawn across the top of the page.
// Newest beat enters at the right and the strip runs left, like a monitor.
// The faster the heart, the closer the beats and the warmer the trace.
import { trace, SAMPLE_RATE } from './beat';
import { tokenOklch, toRgbString, type Oklch } from './tokens';

const REST_BPM = 56;
const PEAK_BPM = 150;

function mixOklch(a: Oklch, b: Oklch, t: number): Oklch {
  return { l: a.l + (b.l - a.l) * t, c: a.c + (b.c - a.c) * t, h: a.h + (b.h - a.h) * t };
}

export class PulseLine {
  private host: HTMLElement;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private cool: Oklch;
  private hot: Oklch;

  constructor(host: HTMLElement) {
    this.host = host;
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context for the pulse line');
    this.ctx = ctx;
    this.cool = tokenOklch('--color-ink-2', { l: 0.87, c: 0.022, h: 65 });
    this.hot = tokenOklch('--color-accent', { l: 0.76, c: 0.15, h: 58 });
    this.resize();
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  draw(bpm: number) {
    const { ctx, w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // About 6 seconds across a desktop, 3 on a phone.
    const seconds = Math.min(6.5, Math.max(3, w / 230));
    const step = w / seconds / SAMPLE_RATE; // px per sample
    const base = h * 0.66;
    const amp = h * 0.52;

    const heat = Math.min(1, Math.max(0, (bpm - REST_BPM) / (PEAK_BPM - REST_BPM)));
    const ink = mixOklch(this.cool, this.hot, heat);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, toRgbString(ink, 0));
    grad.addColorStop(0.22, toRgbString(ink, 0.55));
    grad.addColorStop(1, toRgbString(ink, 1));

    ctx.beginPath();
    const n = Math.min(trace.filled, Math.ceil(w / step) + 2);
    const len = trace.data.length;
    for (let i = 0; i < n; i++) {
      const v = trace.data[(trace.head - 1 - i + len * 2) % len];
      const x = w - i * step;
      const y = base - v * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}
