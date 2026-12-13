// Boot: wires the heat field, the pulse line, the flex and Lenis to the one
// frame loop, and keeps them honest to reduced motion and the pause control.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { onFrame } from './loop';
import { motion, onMotionChange, setPaused, isTouch, isSmall } from './motion';
import { beat, stepBeat, primeTrace, setTargetBpm } from './beat';
import { HeatField, type FieldQuality } from './heat/field';
import { FlexWord } from './flex';
import { PulseLine } from './pulse';
import { chapters } from './chapters';

/** Shader resolution, as fractions of CSS pixels. Phones get far fewer pixels. */
function startQuality(): FieldQuality {
  if (isTouch || isSmall()) return { display: 0.42, sim: 0.2 };
  return { display: 0.55, sim: 0.26 };
}
const FLOOR: FieldQuality = { display: 0.3, sim: 0.14 };

export function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-heat]');
  const nameEl = document.querySelector<HTMLElement>('[data-flex]');
  const traceEl = document.querySelector<HTMLElement>('[data-pulse-trace]');
  const toggle = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');

  const start = chapters[0];
  beat.bpm = beat.target = start.bpm;
  setTargetBpm(start.bpm);
  primeTrace();

  let pulse: PulseLine | null = null;
  try {
    pulse = traceEl ? new PulseLine(traceEl) : null;
  } catch {
    pulse = null;
  }

  // Without WebGL the still warm floor in the stylesheet stays.
  let field: HeatField | null = null;
  if (canvas) {
    try {
      field = new HeatField(canvas, startQuality());
      field.warmth = field.targetWarmth = start.warmth;
    } catch {
      field = null;
    }
  }

  const flex = nameEl ? new FlexWord(nameEl) : null;
  if (field && flex) field.glyphs = flex;
  if (import.meta.env.DEV) Object.assign(window, { __site: { field, flex, beat } });

  // Effort shows: a clench lifts the heart rate for a few beats, then it recovers.
  let recover = 0;
  if (flex) {
    flex.onClench = () => {
      if (!motion.live) return;
      setTargetBpm(Math.min(start.bpm + 34, beat.target + 14));
      window.clearTimeout(recover);
      recover = window.setTimeout(() => setTargetBpm(start.bpm), 2600);
    };
  }

  let lenis: Lenis | null = null;

  const stills = () => {
    field?.still();
    pulse?.draw(beat.bpm);
  };

  const apply = () => {
    if (motion.reduced) {
      lenis?.destroy();
      lenis = null;
    } else if (!lenis) {
      lenis = new Lenis({ autoRaf: false, lerp: 0.11, wheelMultiplier: 1 });
    }
    if (flex) flex.enabled = !motion.reduced;
    if (!motion.live) stills();
    if (toggle) {
      toggle.textContent = motion.paused ? 'Play motion' : 'Pause motion';
      toggle.setAttribute('aria-pressed', String(motion.paused));
    }
  };
  apply();
  onMotionChange(apply);
  toggle?.addEventListener('click', () => setPaused(!motion.paused));

  // The hand: mouse, pen and touch all leave heat.
  const move = (x: number, y: number) => {
    field?.pointer(x, y);
    flex?.pointer(x, y);
  };
  const leave = () => {
    field?.pointerLeave();
    flex?.leave();
  };
  window.addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
  // A tap leaves a print where the finger landed.
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') move(e.clientX, e.clientY);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (t) move(t.clientX, t.clientY);
  }, { passive: true });
  window.addEventListener('touchend', leave, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);

  // One loop, in order: scroll, heart, heat, type, trace.
  onFrame((time) => lenis?.raf(time * 1000), 0);
  onFrame((_, dt) => {
    if (motion.live) stepBeat(dt);
  }, 1);
  onFrame((time, dt) => {
    if (field && motion.live) field.frame(time, dt, beat.env);
  }, 2);
  onFrame((_, dt) => flex?.update(dt, motion.live ? beat.env : 0), 3);
  onFrame(() => {
    if (pulse && motion.live) pulse.draw(beat.bpm);
  }, 4);

  // A governor for slower phones: if frames run long, drop the field's resolution.
  let acc = 0;
  let frames = 0;
  let warm = 0;
  onFrame((_, dt) => {
    if (!field || !motion.live) return;
    warm += dt;
    if (warm < 1.5) return; // let the page settle first
    acc += dt;
    frames++;
    if (acc < 2) return;
    const avg = acc / frames;
    acc = 0;
    frames = 0;
    const q = field.quality;
    if (avg > 1 / 48 && q.display > FLOOR.display) {
      field.quality = { display: Math.max(FLOOR.display, q.display * 0.8), sim: Math.max(FLOOR.sim, q.sim * 0.8) };
      field.resize();
    }
  }, 5);

  // The entrance, once the face is in: the field warms up and the name flexes once.
  const ready = document.fonts?.ready ?? Promise.resolve();
  ready.then(() => {
    flex?.measure();
    pulse?.resize();
    canvas?.classList.add('is-live');
    if (!field) return;
    if (motion.live) {
      gsap.to(field, { intro: 1, duration: 1.4, ease: 'power2.out' });
      flex?.wave();
    } else {
      field.intro = 1;
      stills();
    }
  });

  // Resize: re-measure once the window settles. Height-only changes on phones
  // (the toolbar showing and hiding) don't rebuild the field.
  let lastW = window.innerWidth;
  let timer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const widthChanged = window.innerWidth !== lastW;
      lastW = window.innerWidth;
      if (widthChanged || !isTouch) field?.resize();
      flex?.measure();
      pulse?.resize();
      if (!motion.live) stills();
    }, 120);
  });
}
