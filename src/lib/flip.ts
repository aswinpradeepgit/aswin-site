// The card flip. A card leaves the scene as a page element laid exactly over
// it (a CSS 3D pose computed from the camera), flies to the centre at full
// size and turns over to show its story. Closing flies it back to wherever
// its card is by then, and hands the card back to the scene.
//
// The open card is a modal dialog: focus moves into it and stays there, Esc,
// a click outside or Close shut it, and focus goes back where it came from.
// Without the scene (no WebGL, or a phone's ring without that card) it turns
// over in place; with reduced motion it only fades in, already turned.
import { gsap } from 'gsap';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Ring } from './ring/ring';
import { motion } from './motion';

type Pose = { p: Vector3; q: Quaternion; s: Vector3 };
type Hooks = {
  lock: (on: boolean) => void;
  /** The flip's sounds: the paper turning over, and the card landing. */
  play?: (name: 'flip' | 'land', o?: { reverse?: boolean }) => void;
};

const _view = new Matrix4();
const _m = new Matrix4();

export class CardFlip {
  private root: HTMLElement;
  private scrim: HTMLElement;
  private stage: HTMLElement;
  private card: HTMLElement;
  private inner: HTMLElement;
  private poster: HTMLCanvasElement;
  private closeBtn: HTMLButtonElement;
  private index = -1;
  private opener: HTMLElement | null = null;
  private tl: gsap.core.Timeline | null = null;
  private size = { w: 360, h: 480 };
  private dest = { x: 0, y: 0, P: 1000 };
  open_ = false;

  constructor(private ring: Ring | null, private hooks: Hooks) {
    const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
    this.root = q('[data-flip]');
    this.scrim = q('[data-flip-scrim]');
    this.stage = q('[data-flip-stage]');
    this.card = q('[data-flip-card]');
    this.inner = q('[data-flip-inner]');
    this.poster = q<HTMLCanvasElement>('[data-flip-poster]');
    this.closeBtn = q<HTMLButtonElement>('[data-flip-close]');

    this.closeBtn.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (!this.card.contains(e.target as Node)) this.close();
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Tab') {
        // The one control inside: focus stays on it.
        e.preventDefault();
        this.closeBtn.focus();
      }
    });
  }

  get isOpen() {
    return this.open_;
  }

  /** Opens a moment's card; `opener` gets focus back on close. */
  open(item: HTMLElement, opener: HTMLElement | null) {
    if (this.open_ || !this.root) return;
    this.open_ = true;
    this.opener = opener ?? (document.activeElement as HTMLElement | null);
    const id = item.dataset.moment ?? '';
    // It flies from the scene only when the scene is live and holds the card.
    this.index = this.ring && !motion.reduced ? this.ring.indexOf(id) : -1;
    const quiet = motion.reduced;

    // The words, from the page's own list.
    const text = (sel: string) => item.querySelector(sel)?.textContent?.trim() ?? '';
    const set = (sel: string, v: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = v;
    };
    const all = [...document.querySelectorAll('[data-moment]')];
    set('[data-flip-chapter]', item.dataset.chapter ?? '');
    set('[data-flip-n]', `${String(all.indexOf(item) + 1).padStart(2, '0')}/${String(all.length).padStart(2, '0')}`);
    set('[data-flip-big]', item.dataset.big ?? '');
    set('[data-flip-label]', item.dataset.label ?? '');
    set('[data-flip-story]', text('.moment__story'));
    this.card.classList.toggle('flip__card--accent', item.dataset.accent === 'true');

    // Full size: most of the screen's height, never wider than it.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const h = Math.round(Math.min(vh * 0.8, vw * 0.88 * (4 / 3), 760));
    const w = Math.round(h * 0.75);
    this.size = { w, h };
    this.card.style.width = `${w}px`;
    this.card.style.height = `${h}px`;
    this.card.style.setProperty('--card-w', `${w}px`);

    // The front: the very poster the scene carries.
    const src = this.ring?.posterCanvas(this.ring.indexOf(id)) ?? null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.poster.width = Math.round(w * dpr);
    this.poster.height = Math.round(h * dpr);
    const ctx = this.poster.getContext('2d');
    if (ctx && src) ctx.drawImage(src, 0, 0, this.poster.width, this.poster.height);

    this.root.hidden = false;
    this.setInert(true);
    this.hooks.lock(true);

    const flying = this.index >= 0;
    const to = this.centrePose();
    const from = flying ? this.scenePose() : to;
    const st = { t: flying ? 0 : 1, turn: quiet ? 1 : 0 };
    const draw = () => this.applyPose(from, to, st.t, st.turn);
    if (flying) this.ring!.setHidden(this.index, true);
    else gsap.set(this.card, { opacity: 0 });

    this.tl?.kill();
    this.tl = gsap.timeline({ onUpdate: draw, onComplete: () => this.rest() });
    this.tl.to(this.scrim, { opacity: 1, duration: quiet ? 0.2 : 0.5, ease: 'power1.out' }, 0);
    // The paper turning over, as the turn begins.
    if (!quiet) this.tl.call(() => this.hooks.play?.('flip'), undefined, flying ? 0.32 : 0.05);
    if (flying) this.tl.to(st, { t: 1, duration: 0.9, ease: 'power3.inOut' }, 0);
    if (!quiet) this.tl.to(st, { turn: 1, duration: 0.7, ease: 'power2.inOut' }, flying ? 0.32 : 0.05);
    if (!flying) this.tl.to(this.card, { opacity: 1, duration: quiet ? 0.2 : 0.35 }, 0);
    this.calm(1, 0.6);
    draw();
  }

  close() {
    if (!this.open_) return;
    const flying = this.index >= 0;
    const quiet = motion.reduced;
    const st = { t: 1, turn: 1 };
    const to = this.centrePose();
    const draw = () => {
      // Back to wherever the card is now: the ring has kept turning.
      const home = flying ? this.scenePose() : to;
      this.applyPose(home, to, st.t, st.turn);
    };
    this.tl?.kill();
    this.tl = gsap.timeline({ onUpdate: draw, onComplete: () => this.done() });
    // The opening's sounds, backwards: the landing lifts, then the paper
    // turns back, ending as the turn does.
    this.hooks.play?.('land', { reverse: true });
    if (!quiet) this.tl.call(() => this.hooks.play?.('flip', { reverse: true }), undefined, 0.34);
    if (!quiet) this.tl.to(st, { turn: 0, duration: 0.55, ease: 'power2.inOut' }, 0);
    if (flying) this.tl.to(st, { t: 0, duration: 0.85, ease: 'power3.inOut' }, 0.12);
    else this.tl.to(this.card, { opacity: 0, duration: quiet ? 0.2 : 0.3 }, quiet ? 0 : 0.3);
    this.tl.to(this.scrim, { opacity: 0, duration: quiet ? 0.2 : 0.6, ease: 'power1.in' }, quiet ? 0 : 0.3);
    this.calm(0, 0.8);
    draw();
  }

  /** The scene slows while a card is open, apart from the card's own motion. */
  private calm(to: number, duration: number) {
    if (!this.ring) return;
    gsap.killTweensOf(this.ring, 'calm');
    gsap.to(this.ring, { calm: to, duration });
  }

  /** Landed: the card sits flat and still, so its text renders sharp. */
  private rest() {
    this.card.style.transform = `translate3d(${this.dest.x}px, ${this.dest.y}px, 0)`;
    this.inner.style.transform = 'rotateY(180deg)';
    this.hooks.play?.('land');
    this.closeBtn.focus({ preventScroll: true });
  }

  private done() {
    this.root.hidden = true;
    if (this.index >= 0) this.ring?.setHidden(this.index, false);
    gsap.set(this.card, { opacity: 1 });
    this.setInert(false);
    this.hooks.lock(false);
    this.open_ = false;
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }

  /** The card's pose in the scene, in the page's pixels, y down. */
  private scenePose(): Pose {
    const v = this.ring!.cardView(this.index, _view);
    this.stage.style.perspective = `${v.P}px`;
    this.stage.style.perspectiveOrigin = `${v.cx}px ${v.cy}px`;
    this.card.style.left = `${v.cx - this.size.w / 2}px`;
    this.card.style.top = `${v.cy - this.size.h / 2}px`;
    this.dest = { x: v.w / 2 - v.cx, y: v.h / 2 - v.cy, P: v.P };
    // World units to pixels, and three's y-up to the page's y-down.
    const k = this.size.w / v.cardW;
    const e = _m.copy(_view).elements;
    e[12] *= k;
    e[13] *= k;
    e[14] *= k;
    for (const i of [1, 4, 6, 7, 9, 13]) e[i] = -e[i];
    const pose = { p: new Vector3(), q: new Quaternion(), s: new Vector3() };
    _m.decompose(pose.p, pose.q, pose.s);
    return pose;
  }

  /** At the centre of the screen, facing the viewer, at its own size. */
  private centrePose(): Pose {
    if (this.index < 0) {
      // Not in the scene (a phone carries fewer cards): it rises in place.
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const P = vh / 2 / Math.tan((30 * Math.PI) / 360);
      this.stage.style.perspective = `${P}px`;
      this.stage.style.perspectiveOrigin = `${vw / 2}px ${vh / 2}px`;
      this.card.style.left = `${vw / 2 - this.size.w / 2}px`;
      this.card.style.top = `${vh / 2 - this.size.h / 2}px`;
      this.dest = { x: 0, y: 0, P };
    }
    return { p: new Vector3(this.dest.x, this.dest.y, -this.dest.P), q: new Quaternion(), s: new Vector3(1, 1, 1) };
  }

  private applyPose(a: Pose, b: Pose, t: number, turn: number) {
    const p = a.p.clone().lerp(b.p, t);
    const q = a.q.clone().slerp(b.q, t);
    const s = a.s.clone().lerp(b.s, t);
    // A slight lift toward the viewer mid-flight, so it clears the scene.
    p.z += Math.sin(Math.PI * t) * this.dest.P * 0.08;
    const e = _m.compose(p, q, s).elements;
    this.card.style.transform = `translateZ(${this.dest.P}px) matrix3d(${e.map((x) => x.toFixed(6)).join(',')})`;
    this.inner.style.transform = `rotateY(${turn * 180}deg)`;
  }

  /** While a card is open, the rest of the page is out of reach. */
  private setInert(on: boolean) {
    for (const sel of ['main', '.bar', '.readout', '.tracker', '[data-ring]']) {
      const el = document.querySelector<HTMLElement>(sel);
      if (el) el.inert = on;
    }
  }
}
