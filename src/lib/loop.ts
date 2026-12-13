// The one frame loop. GSAP's ticker drives Lenis, the heat field, the pulse
// line and the flex, in that order, so there is never a second
// requestAnimationFrame loop fighting this one.
import { gsap } from 'gsap';

export type FrameFn = (time: number, dt: number) => void;

const subs: { fn: FrameFn; order: number }[] = [];
let running = true;

export function onFrame(fn: FrameFn, order = 0) {
  subs.push({ fn, order });
  subs.sort((a, b) => a.order - b.order);
  return () => {
    const i = subs.findIndex((s) => s.fn === fn);
    if (i >= 0) subs.splice(i, 1);
  };
}

// Lenis asks for no lag smoothing; dt is clamped below instead, so a long
// frame (a tab coming back, a GC pause) never makes the simulation jump.
gsap.ticker.lagSmoothing(0);

gsap.ticker.add((time, deltaMs) => {
  if (!running) return;
  const dt = Math.min(Math.max(deltaMs / 1000, 0), 1 / 20);
  for (const s of subs) s.fn(time, dt);
});

// Hidden tab: stop all work, and wake cleanly when it comes back.
document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  if (running) gsap.ticker.wake();
  else gsap.ticker.sleep();
});
