// Who may move. Reduced motion is the visitor's system setting; paused is the
// "Pause motion" control (remembered for the session). Everything that moves
// on its own checks `motion.live`.

const query = window.matchMedia('(prefers-reduced-motion: reduce)');
const KEY = 'aswin:motion-paused';

type Listener = () => void;
const listeners = new Set<Listener>();

export const motion = {
  reduced: query.matches,
  paused: sessionStorage.getItem(KEY) === '1',
  get live() {
    return !this.reduced && !this.paused;
  },
};

export function setPaused(paused: boolean) {
  motion.paused = paused;
  sessionStorage.setItem(KEY, paused ? '1' : '0');
  listeners.forEach((fn) => fn());
}

export function onMotionChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

query.addEventListener('change', () => {
  motion.reduced = query.matches;
  listeners.forEach((fn) => fn());
});

/** Phones and tablets: a coarse pointer, or a narrow screen. */
export const isTouch = window.matchMedia('(pointer: coarse)').matches;
export const isSmall = () => window.innerWidth < 760;
