// Boot: the clock, the loader, the ring and Lenis, all on the one frame loop,
// kept honest to reduced motion and the pause control.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { onFrame } from './loop';
import { motion, onMotionChange, setPaused, isTouch, isSmall } from './motion';
import { startClock } from './clock';
import { Loader } from './loader';
import { Ring } from './ring/ring';
import type { CardData } from './ring/poster';

/** The moments, read from the page's own list: the words exist once. */
function readCards(phone: boolean): CardData[] {
  const items = [...document.querySelectorAll<HTMLElement>('[data-moment]')].map((li) => ({
    id: li.dataset.moment ?? '',
    big: li.dataset.big ?? '',
    label: li.dataset.label ?? '',
    detail: li.dataset.detail ?? '',
    chapter: li.dataset.chapter ?? '',
    accent: li.dataset.accent === 'true',
    phone: li.dataset.phone === 'true',
    media: li.dataset.media,
    kind: li.dataset.kind as CardData['kind'],
  }));
  return phone ? items.filter((c) => c.phone) : items;
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function boot() {
  const root = document.documentElement;
  const clockEl = document.querySelector<HTMLTimeElement>('[data-clock]');
  const loaderEl = document.querySelector<HTMLElement>('[data-loader]');
  const canvas = document.querySelector<HTMLCanvasElement>('[data-ring]');
  const nameText = document.querySelector<HTMLElement>('[data-name-text]');
  const toggle = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');
  const frameEl = document.querySelector<HTMLElement>('[data-readout-frame]');
  const labelEl = document.querySelector<HTMLElement>('[data-readout-label]');
  const angleEl = document.querySelector<HTMLElement>('[data-readout-angle]');
  const hero = document.querySelector<HTMLElement>('.hero');

  if (clockEl) startClock(clockEl);

  const phone = isTouch || isSmall();
  const cards = readCards(phone);
  const still = motion.reduced;
  const loader = loaderEl && !still ? new Loader(loaderEl) : null;
  if (loaderEl && still) loaderEl.remove();

  const fonts = Promise.all([
    document.fonts.load(`italic 900 100px Archivo`),
    document.fonts.load(`500 16px Archivo`),
    document.fonts.load(`400 12px "JetBrains Mono"`),
  ]).catch(() => []);
  loader?.track(fonts);

  // The ring, where WebGL works. Without it the name and the list carry the page.
  let ring: Ring | null = null;
  if (canvas && hasWebGL()) {
    try {
      ring = new Ring(canvas, cards, { phone, still });
    } catch {
      ring = null;
    }
  }
  const painted = ring ? fonts.then(() => ring!.paint()) : Promise.resolve();
  loader?.track(painted);
  if (import.meta.env.DEV) Object.assign(window, { __site: { ring, motion } });

  // The readout: which moment faces you, and where the ring stands.
  const total = String(cards.length).padStart(2, '0');
  if (ring) {
    ring.onFront = (i, c) => {
      if (frameEl) frameEl.textContent = `${String(i + 1).padStart(2, '0')}/${total}`;
      if (labelEl) labelEl.textContent = `${c.big}, ${c.label}`;
    };
  }

  // Lenis, for when there is a page to scroll (phase B). The ring takes the
  // wheel and the swipe directly, since the first screen does not scroll.
  let lenis: Lenis | null = null;
  const apply = () => {
    root.classList.toggle('still', motion.reduced);
    if (motion.reduced) {
      lenis?.destroy();
      lenis = null;
    } else if (!lenis) {
      lenis = new Lenis({ autoRaf: false, lerp: 0.1 });
    }
    ring?.setPlaying(motion.live);
    if (toggle) {
      toggle.textContent = motion.paused ? 'Play motion' : 'Pause motion';
      toggle.setAttribute('aria-pressed', String(motion.paused));
    }
  };
  apply();
  onMotionChange(apply);
  toggle?.addEventListener('click', () => setPaused(!motion.paused));

  onFrame((time) => lenis?.raf(time * 1000), 0);

  if (!ring || !canvas) {
    loader?.ready.then(() => loader.open());
    return;
  }
  const r = ring;

  // The name: knocked out of the ring once the face is in. Where a browser
  // cannot match the canvas text to it, the name still sits over the ring.
  const matchName = () => {
    if (nameText) r.matchName(nameText);
  };

  // Visible only: pause the scene when the hero is off screen.
  let onScreen = true;
  if (hero) {
    new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      r.setPlaying(onScreen && motion.live);
    }).observe(hero);
  }

  // The hand. Wheel and vertical swipes push the spin; a horizontal drag turns
  // it directly and lets go with inertia; hover tilts a card.
  const interactive = () => !motion.reduced;
  window.addEventListener(
    'wheel',
    (e) => {
      if (!interactive()) return;
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      r.impulse(d);
    },
    { passive: true },
  );
  let touchY = 0;
  window.addEventListener('touchstart', (e) => (touchY = e.touches[0]?.clientY ?? 0), { passive: true });
  window.addEventListener(
    'touchmove',
    (e) => {
      if (!interactive() || r.dragging) return;
      const y = e.touches[0]?.clientY ?? 0;
      r.impulse((touchY - y) * 1.6);
      touchY = y;
    },
    { passive: true },
  );

  let lastX = 0;
  let lastT = 0;
  let startX = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!interactive() || e.button !== 0) return;
    r.dragging = true;
    startX = lastX = e.clientX;
    lastT = performance.now();
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    r.pointerMove(e.clientX, e.clientY);
    if (!r.dragging) return;
    const now = performance.now();
    r.drag(e.clientX - lastX, (now - lastT) / 1000);
    lastX = e.clientX;
    lastT = now;
  });
  const release = (e: PointerEvent) => {
    if (!r.dragging) return;
    r.dragging = false;
    canvas.classList.remove('is-dragging');
    // A hand that stopped before letting go lets go of nothing.
    if (performance.now() - lastT > 90) r.spin = 0;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    void startX;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => r.pointerLeave());

  // The loop: the ring, then the readout's angle a few times a second.
  let readTick = 0;
  onFrame((_, dt) => {
    if (!onScreen || motion.reduced) return;
    r.frame(dt, motion.live);
    readTick += dt;
    if (angleEl && readTick > 0.08) {
      readTick = 0;
      angleEl.textContent = `${r.degrees.toFixed(1).padStart(5, '0')}°`;
    }
  }, 2);

  // A governor for slower phones: if frames run long, drop the pixel ratio.
  let acc = 0;
  let frames = 0;
  let settle = 0;
  onFrame((_, dt) => {
    if (!onScreen || !motion.live) return;
    settle += dt;
    if (settle < 3) return;
    acc += dt;
    frames++;
    if (acc < 2) return;
    const avg = acc / frames;
    acc = 0;
    frames = 0;
    if (avg > 1 / 48 && r.pixelRatio > 1) r.setPixelRatio(Math.max(1, r.pixelRatio - 0.25));
  }, 5);

  // The entrance. Reduced motion gets the ring at rest, in one frame.
  const show = () => {
    canvas.classList.add('is-live');
    matchName();
  };

  if (still) {
    painted.then(() => {
      r.intro = 1;
      r.angle = -0.18;
      show();
      r.frame(0, false);
      r.render();
    });
  } else {
    // The opening state, under the loader.
    r.intro = 0;
    // Land the entrance on the first moment, facing the viewer.
    r.angle = 0.5;
    r.nameReveal = 0;
    gsap.set(nameText, { clipPath: 'inset(-20% 100% -20% -5%)' });
    gsap.set('.bar', { yPercent: -100 });
    gsap.set('.hero__foot > *', { opacity: 0, y: 16 });
    Promise.all([painted, loader?.ready]).then(() => {
      show();
      const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
      if (loader) tl.add(loader.open(), 0);
      tl.to(r, { intro: 1, duration: 2.6, ease: 'expo.out' }, 0.35);
      const reveal = { p: 0 };
      tl.to(
        reveal,
        {
          p: 1,
          duration: 1.3,
          ease: 'expo.inOut',
          onUpdate: () => {
            r.nameReveal = reveal.p;
            nameText?.style.setProperty('clip-path', `inset(-20% ${(1 - reveal.p) * 105 - 5}% -20% -5%)`);
          },
          onComplete: () => nameText?.style.removeProperty('clip-path'),
        },
        0.55,
      );
      tl.to('.bar', { yPercent: 0, duration: 1 }, 1.2);
      tl.to('.hero__foot > *', { opacity: 1, y: 0, duration: 1, stagger: 0.08 }, 1.35);
      tl.add(() => r.setPlaying(motion.live), 1.4);
    });
  }

  // Resize: refit the camera and re-match the name once the window settles.
  // Height-only changes on phones (the toolbar) only refit.
  let timer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      r.resize();
      matchName();
      if (motion.reduced) {
        r.frame(0, false);
        r.render();
      }
    }, 120);
  });
}
