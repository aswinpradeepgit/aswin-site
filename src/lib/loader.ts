// The intro count. Real work registers with `track`; the figure climbs toward
// the share that is done, never faster than the floor time, so a fast cache
// still gets a beat of intro and a slow phone never shows a stuck number.
import { gsap } from 'gsap';
import { onFrame } from './loop';

export class Loader {
  private el: HTMLElement;
  private countEl: HTMLElement | null;
  private fillEl: HTMLElement | null;
  private total = 0;
  private done = 0;
  private shown = 0;
  private elapsed = 0;
  private finished = false;
  private off: () => void;
  private resolveReady!: () => void;
  /** Resolves when the count reaches 100, just before the page opens. */
  readonly ready = new Promise<void>((r) => (this.resolveReady = r));

  constructor(el: HTMLElement, private floor = 1.1, private ceiling = 7) {
    this.el = el;
    this.countEl = el.querySelector('[data-loader-count]');
    this.fillEl = el.querySelector('[data-loader-fill]');
    this.off = onFrame((_, dt) => this.step(dt), -1);
  }

  track<T>(p: Promise<T>): Promise<T> {
    this.total++;
    const settle = () => {
      this.done++;
    };
    p.then(settle, settle);
    return p;
  }

  private step(dt: number) {
    if (this.finished) return;
    this.elapsed += dt;
    const share = this.total ? this.done / this.total : 1;
    // Past the ceiling, finish anyway: the page never waits on a straggler.
    const target = this.elapsed > this.ceiling ? 1 : Math.min(share, this.elapsed / this.floor);
    this.shown += (target - this.shown) * Math.min(1, dt * 7);
    if (target >= 1 && this.shown > 0.995) this.shown = 1;
    const n = Math.round(this.shown * 100);
    if (this.countEl) this.countEl.textContent = String(n).padStart(3, '0');
    if (this.fillEl) this.fillEl.style.transform = `scaleX(${this.shown})`;
    if (this.shown >= 1) {
      this.finished = true;
      this.off();
      this.resolveReady();
    }
  }

  /** Lifts the panel off the page. */
  open(): gsap.core.Timeline {
    const tl = gsap.timeline({
      onComplete: () => {
        this.el.remove();
      },
    });
    this.el.classList.add('is-done');
    tl.to(this.el.querySelectorAll('.loader__row, .loader__rule'), { opacity: 0, duration: 0.25, ease: 'power2.in' }, 0.1);
    tl.to(this.el, { yPercent: -100, duration: 1.05, ease: 'expo.inOut' }, 0.15);
    return tl;
  }

  /** Reduced motion: no ceremony. */
  remove() {
    this.finished = true;
    this.off();
    this.el.remove();
    this.resolveReady();
  }
}
