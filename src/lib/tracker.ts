// The rep tracker: moves its dot along the miniature bar path as the story is
// read, marks the part being read, and jumps to a part when one is chosen.
// It never animates on its own: each update sets the dot where the reader is.
import { DRAW_AT, drawnAt, sampleAt, samplePath, type Phase } from './barpath';

type Stop = { name: string; y: number };

const PARTS: Phase[] = ['hang', 'pull', 'transition', 'lockout'];
const FIRST: Record<Phase, string> = { hang: 'hang', pull: 'pull', transition: 'transition', lockout: 'lockout' };
const HEADING: Record<Phase, string> = { hang: '#ch-1', pull: '#ch-2', transition: '#ch-3', lockout: '#ch-4' };

/** The part a scroll stop belongs to. */
function partOf(name: string): Phase {
  return name.startsWith('pull') ? 'pull' : name.startsWith('transition') ? 'transition' : name.startsWith('lockout') ? 'lockout' : 'hang';
}

export class Tracker {
  private el: HTMLElement;
  private drawn: SVGPathElement | null;
  private dot: SVGCircleElement | null;
  private links: HTMLAnchorElement[];
  private samples = samplePath(10);
  /** Each sample's distance along the miniature, for the drawn stroke. */
  private lengths: number[] = [];
  private total = 0;
  private stops: Stop[] = [];
  private last = { k: -1, part: '', on: false };
  /** Reduced motion: the whole path is drawn, still. */
  full = false;
  /** The reader has reached another part (not called for the first one shown). */
  onPart: (part: Phase, index: number) => void = () => {};

  constructor(el: HTMLElement, jump: (y: number) => void) {
    this.el = el;
    this.drawn = el.querySelector('[data-tracker-drawn]');
    this.dot = el.querySelector('[data-tracker-dot]');
    this.links = [...el.querySelectorAll<HTMLAnchorElement>('[data-phase]')];
    let acc = 0;
    this.samples.forEach((p, i) => {
      if (i) acc += Math.hypot(p.x - this.samples[i - 1].x, p.y - this.samples[i - 1].y);
      this.lengths.push(acc);
    });
    this.total = acc;
    if (this.drawn) this.drawn.style.strokeDasharray = `${this.total} ${this.total}`;

    this.links.forEach((a) => {
      a.addEventListener('click', (e) => {
        const part = a.dataset.phase as Phase;
        const stop = this.stops.find((s) => s.name === FIRST[part]);
        if (!stop) return;
        e.preventDefault();
        jump(stop.y);
        // Keyboard users land on the part's heading, as a link would take them.
        const h = document.querySelector<HTMLElement>(HEADING[part]);
        if (h) {
          h.tabIndex = -1;
          h.focus({ preventScroll: true });
        }
      });
    });
  }

  /** Where each scroll stop sits on the page. */
  measure() {
    const vh = window.innerHeight;
    const sy = window.scrollY;
    const list: Stop[] = [{ name: 'hero', y: 0 }];
    document.querySelectorAll<HTMLElement>('[data-shot]').forEach((el) => {
      const name = el.dataset.shot ?? '';
      if (!(name in DRAW_AT)) return;
      const b = el.getBoundingClientRect();
      list.push({ name, y: Math.max(0, b.top + sy + b.height / 2 - vh / 2) });
    });
    this.stops = list.sort((a, b) => a.y - b.y);
    this.last.k = -1;
  }

  /** The reader is at scroll position y. */
  update(y: number) {
    const s = this.stops;
    if (s.length < 2) return;
    const vh = window.innerHeight;
    const first = s.find((st) => st.name === 'hang');
    const end = s.find((st) => st.name === 'lockout-out');
    // Through the chapters only: not on the first screen, nor past lockout.
    const on = !!first && !!end && y >= first.y - vh * 0.55 && y <= end.y + vh * 0.6;
    if (on !== this.last.on) {
      this.el.classList.toggle('is-on', on);
      this.last.on = on;
    }
    if (!on) return;

    const k = drawnAt(y, s);
    if (Math.abs(k - this.last.k) > 1e-3) {
      this.last.k = k;
      const p = sampleAt(this.samples, k);
      this.dot?.setAttribute('transform', `translate(${p.x.toFixed(4)} ${(-p.y).toFixed(4)})`);
      if (this.drawn) this.drawn.style.strokeDashoffset = String(this.full ? 0 : this.total - this.lengthAt(k));
    }
    // The part being read: the last stop at or above the middle of the view.
    let part: Phase = 'hang';
    for (const st of s) if (st.name !== 'hero' && st.y <= y + vh * 0.25) part = partOf(st.name);
    if (part !== this.last.part) {
      if (this.last.part) this.onPart(part, PARTS.indexOf(part));
      this.last.part = part;
      this.links.forEach((a) => (a.dataset.phase === part ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
    }
  }

  private lengthAt(k: number) {
    const s = this.samples;
    for (let i = 1; i < s.length; i++) {
      if (s[i].k >= k) {
        const t = (k - s[i - 1].k) / Math.max(1e-6, s[i].k - s[i - 1].k);
        return this.lengths[i - 1] + (this.lengths[i] - this.lengths[i - 1]) * t;
      }
    }
    return this.total;
  }
}
