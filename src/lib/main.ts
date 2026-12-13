// Boot: the clock, the loader, the scene, the story and Lenis, all on the one
// frame loop, kept honest to reduced motion and the pause control.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { onFrame } from './loop';
import { motion, onMotionChange, setPaused, isTouch, isSmall } from './motion';
import { startClock } from './clock';
import { Loader } from './loader';
import { Ring } from './ring/ring';
import type { CardData } from './ring/poster';
import { LightText } from './light';
import { CardFlip } from './flip';
import { drawnAt, overBarAt, samplePath } from './barpath';
import { SoundLayer, storedChoice, type SoundFiles } from './sound';
import { Tracker } from './tracker';
import { cloneShot, dampShot, laneAt, layout, mixShot, shotFor, type Shot } from './story/path';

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

const CHAPTER_NAMES: Record<string, string> = { '01': 'Dead hang', '02': 'The pull', '03': 'The transition', '04': 'Lockout' };
const SHOT_ZONE: Record<string, string> = {
  hang: '01', 'hang-out': '01', pull: '02', 'pull-out': '02',
  transition: '03', 'transition-swing': '03', 'transition-out': '03', lockout: '04',
};

export function boot() {
  const root = document.documentElement;
  const clockEl = document.querySelector<HTMLTimeElement>('[data-clock]');
  const loaderEl = document.querySelector<HTMLElement>('[data-loader]');
  const canvas = document.querySelector<HTMLCanvasElement>('[data-ring]');
  const nameText = document.querySelector<HTMLElement>('[data-name-text]');
  // The pause control: one in the hero, one at Spot me, where the ring turns again.
  const toggles = [...document.querySelectorAll<HTMLButtonElement>('[data-motion-toggle]')];
  const frameEl = document.querySelector<HTMLElement>('[data-readout-frame]');
  const labelEl = document.querySelector<HTMLElement>('[data-readout-label]');
  const angleEl = document.querySelector<HTMLElement>('[data-readout-angle]');

  if (clockEl) startClock(clockEl);

  const phone = isTouch || isSmall();
  const cards = readCards(phone);
  const still = motion.reduced;
  const loader = loaderEl && !still ? new Loader(loaderEl) : null;
  if (loaderEl && still) loaderEl.remove();

  // Sound: off until the visitor chooses it, at the loader or in the top bar.
  const soundBtn = document.querySelector<HTMLButtonElement>('[data-sound-toggle]');
  let files: SoundFiles = {};
  try {
    files = JSON.parse(soundBtn?.dataset.sounds || '{}');
  } catch {
    files = {};
  }
  const sound = new SoundLayer(files);
  const bars = soundBtn ? [...soundBtn.querySelectorAll<HTMLElement>('.sound__bars > span')] : [];
  sound.onChange = (on) => {
    soundBtn?.setAttribute('aria-pressed', String(on));
    if (soundBtn) soundBtn.title = on ? 'Sound is on' : 'Sound is off';
    if (!on) bars.forEach((b) => b.style.removeProperty('transform'));
  };
  sound.onLevels = (l) => {
    if (!sound.on) return bars.forEach((b) => b.style.removeProperty('transform'));
    bars.forEach((b, i) => (b.style.transform = `scaleY(${(0.4 + 0.6 * l[i]).toFixed(3)})`));
  };
  sound.onChange(false);
  // A choice made on an earlier visit holds; "on" waits for a first click or key.
  const stored = storedChoice();
  if (stored === 'on') sound.resume();
  soundBtn?.addEventListener('click', () => sound.set(!sound.on));
  // Buttons and the tracker's parts answer with a quiet click.
  document.addEventListener('click', (e) => {
    const t = (e.target as Element | null)?.closest('button, a.btn, .tracker__part');
    if (t && !t.matches('[data-sound-toggle], [data-enter]')) sound.play('click');
  });
  /** At 100, the loader asks how to come in, unless a visit already said. */
  const enter = () => (loader && stored === null ? loader.choose((on) => sound.set(on)) : Promise.resolve());

  const fonts = Promise.all([
    document.fonts.load(`italic 900 100px Archivo`),
    document.fonts.load(`400 16px Archivo`),
    document.fonts.load(`400 12px "JetBrains Mono"`),
  ]).catch(() => []);
  loader?.track(fonts);

  // The scene, where WebGL works. Without it the name, the story and the list
  // carry the page.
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
  root.classList.toggle('gl', !!ring);
  if (import.meta.env.DEV) Object.assign(window, { __site: { ring, motion, sound } });

  // Letters that light as they scroll in. Reduced motion reads them lit.
  const light = still ? null : new LightText(document.querySelectorAll<HTMLElement>('[data-light]'));

  // Lenis smooths the scroll; the scene reads its speed.
  let lenis: Lenis | null = null;
  const apply = () => {
    root.classList.toggle('still', motion.reduced);
    if (motion.reduced) {
      lenis?.destroy();
      lenis = null;
      light?.all();
    } else if (!lenis) {
      lenis = new Lenis({ autoRaf: false, lerp: 0.1 });
    }
    ring?.setPlaying(motion.live);
    if (ring) ring.kinetic = !motion.reduced;
    for (const toggle of toggles) {
      toggle.textContent = motion.paused ? 'Play motion' : 'Pause motion';
      toggle.setAttribute('aria-pressed', String(motion.paused));
    }
  };
  apply();
  onMotionChange(apply);
  for (const toggle of toggles) toggle.addEventListener('click', () => setPaused(!motion.paused));
  onFrame((time) => lenis?.raf(time * 1000), 0);

  // The card flip: every moment opens to its story, from the scene when it
  // is live, from the list's posters when it is not.
  const flip = new CardFlip(ring, {
    lock: (on) => (on ? lenis?.stop() : lenis?.start()),
    play: (name, o) => sound.play(name, o),
  });
  const items = [...document.querySelectorAll<HTMLElement>('[data-moment]')];
  for (const item of items) {
    const btn = item.querySelector<HTMLButtonElement>('[data-open]');
    btn?.addEventListener('click', () => flip.open(item, btn));
  }

  // The rep tracker. With the scene live it reads the camera's damped scroll
  // each frame; otherwise the page's own scroll, as it happens.
  const trackerEl = document.querySelector<HTMLElement>('[data-tracker]');
  const tracker = trackerEl
    ? new Tracker(trackerEl, (y) => (lenis ? lenis.scrollTo(y, { duration: 1.2 }) : window.scrollTo(0, y)))
    : null;
  const sceneLive = () => !!ring && !motion.reduced;
  // Each part of the lift, a soft note, a step higher than the last.
  const STEP = [0, 2, 4, 7];
  if (tracker) tracker.onPart = (_, i) => sound.play('phase', { rate: 2 ** (STEP[i] / 12) });
  if (tracker) {
    const sync = () => {
      tracker.full = motion.reduced;
      tracker.measure();
      if (!sceneLive()) tracker.update(window.scrollY);
    };
    sync();
    onMotionChange(sync);
    window.addEventListener('scroll', () => !sceneLive() && tracker.update(window.scrollY), { passive: true });
    let t = 0;
    new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(sync, 120);
    }).observe(document.body);
  }

  if (!ring || !canvas) {
    onFrame(() => light?.update(window.innerHeight), 3);
    loader?.ready.then(enter).then(() => loader.open());
    return;
  }
  const r = ring;

  // The floor: each card's slot in its chapter's block.
  const { slots, zones, strobe, spine } = layout(cards.map((c) => c.chapter.slice(0, 2)));
  r.setSlots(slots);
  r.setStrobe(strobe.x, strobe.z);
  r.setSpine(spine);

  // Spot me: past Lockout the cards lift off the floor and gather into a ring
  // again, standing on the path a little beyond the last chapter's block.
  const spotAt: [number, number] = [zones['04']?.focus[0] ?? 0, (zones['04']?.focus[2] ?? -40) - 10];

  // The path: every [data-shot] screen is a stop, reached as that screen
  // centres in the view. The hero is the first stop, at the top.
  type Stop = { name: string; y: number; shot: Shot };
  let stops: Stop[] = [];
  const portrait = () => window.innerWidth / window.innerHeight < 0.8;
  const measure = () => {
    const vh = window.innerHeight;
    const sy = window.scrollY;
    const list: Stop[] = [{ name: 'hero', y: 0, shot: r.heroShot() }];
    document.querySelectorAll<HTMLElement>('[data-shot]').forEach((el) => {
      const name = el.dataset.shot ?? '';
      const shot = name === 'spot' ? r.ringShot(...spotAt) : shotFor(name, zones, portrait());
      if (!shot) return;
      const b = el.getBoundingClientRect();
      list.push({ name: el.dataset.shot ?? '', y: b.top + sy + b.height / 2 - vh / 2, shot });
    });
    stops = list.sort((a, b) => a.y - b.y);
    // Words no card may cover at full strength: the story's titles, kept
    // lines and captions, and Spot me's words. A card passing under them
    // fades. Each line of text is a box.
    const boxes: [number, number, number, number][] = [];
    document.querySelectorAll<HTMLElement>('.chapter__title, .chapter__line, .chapter__text p, [data-clear]').forEach((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines: DOMRect[] = [];
      for (const q of range.getClientRects()) {
        if (q.width < 2 || q.height < 2) continue;
        const line = lines.find((l) => Math.abs(l.top - q.top) < q.height * 0.5);
        if (line) {
          const l = Math.min(line.left, q.left);
          const rt = Math.max(line.right, q.right);
          line.x = l;
          line.width = rt - l;
          line.height = Math.max(line.height, q.bottom - line.top);
        } else lines.push(DOMRect.fromRect(q));
      }
      for (const l of lines) boxes.push([l.left - 10, l.top + sy - 8, l.right + 10, l.bottom + sy + 8]);
    });
    r.setClear(boxes);
    // Framing: the subject beside the text on wide screens, above it on narrow ones.
    const w = window.innerWidth;
    r.frameShift = w < 640 ? { x: 0, y: 0.34 } : w < 960 ? { x: 0.24, y: 0.12 } : { x: 0.34, y: 0 };
  };

  // The readout: which moment faces you in the hero; which chapter and where
  // the camera stands on the floor.
  const total = String(cards.length).padStart(2, '0');
  let inStory = false;
  let front: [number, CardData] = [0, cards[0]];
  const showFront = () => {
    const [i, c] = front;
    if (frameEl) frameEl.textContent = `${String(i + 1).padStart(2, '0')}/${total}`;
    if (labelEl) labelEl.textContent = `${c.big}, ${c.label}`;
  };
  // A card under the cursor: a paper tick (pointers only, not touch).
  r.onHover = () => !isTouch && sound.play('tick');
  r.onFront = (i, c) => {
    front = [i, c];
    if (!inStory) showFront();
  };

  // The hand: a horizontal drag turns the ring while it is a ring, and lets go
  // with inertia; hover tilts a card, on the ring or on the floor.
  const interactive = () => !motion.reduced;

  // A click on a card in the scene (not the end of a drag) opens it.
  const itemFor = (id: string) => document.querySelector<HTMLElement>(`[data-moment="${id}"]`);
  let down = { x: 0, y: 0, t: 0 };
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  canvas.addEventListener('click', (e) => {
    if (!interactive() || flip.isOpen || r.intro < 1) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 500) return;
    const i = r.pick(e.clientX, e.clientY);
    const item = i >= 0 ? itemFor(cards[i].id) : null;
    if (item) flip.open(item, null);
  });

  // The keyboard reaches the cards through the moments list's buttons: focus
  // one and its card shows a focus ring (turned to the front in the hero, or
  // brought into view on the floor); Enter opens it.
  const FIRST_SHOT: Record<string, string> = { '01': 'hang', '02': 'pull', '03': 'transition', '04': 'lockout' };
  items.forEach((item) => {
    const btn = item.querySelector<HTMLButtonElement>('[data-open]');
    const id = item.dataset.moment ?? '';
    if (!btn) return;
    btn.addEventListener('focus', () => {
      if (motion.reduced) return;
      const i = r.indexOf(id);
      r.focused = i;
      r.invalidate();
      if (i >= 0 && r.unroll >= 0.5 && !r.onScreen(i)) {
        const stop = stops.find((s) => s.name === FIRST_SHOT[(item.dataset.chapter ?? '').slice(0, 2)]);
        if (stop) {
          if (lenis) lenis.scrollTo(stop.y, { duration: 1.2 });
          else window.scrollTo(0, stop.y);
        }
      }
    });
    btn.addEventListener('blur', () => {
      r.focused = -1;
      r.invalidate();
    });
  });
  let lastX = 0;
  let lastT = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!interactive() || e.button !== 0 || r.unroll > 0.05) return;
    r.dragging = true;
    lastX = e.clientX;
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
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => r.pointerLeave());

  // The loop. The scroll is damped once more on top of Lenis, so the camera
  // glides with weight; everything on the path reads that one value.
  const ease = gsap.parseEase('power2.inOut');
  const target = cloneShot(r.heroShot());
  let ys = window.scrollY;
  let readTick = 0;
  let lastY = -1;
  // The plate drop fires once each time the camera arrives at the transition.
  let dropArmed = true;
  // The chalk clap: where the chest passes over the bar, from the path's data.
  const overBar = overBarAt(samplePath(10));
  let lastK = -1;
  onFrame((_, dt) => {
    if (motion.reduced) return sound.setSpin(0);
    // The whoosh: the ring's extra spin, while it is a ring.
    sound.setSpin(r.spin * (1 - r.unroll));
    const y = window.scrollY;
    const vh = window.innerHeight;
    ys += (y - ys) * (1 - Math.exp(-6 * dt));
    if (Math.abs(y - ys) < 0.1) ys = y;

    // Where on the path.
    if (stops.length > 1) {
      let i = 0;
      while (i < stops.length - 2 && ys >= stops[i + 1].y) i++;
      const a = stops[i];
      const b = stops[i + 1];
      const t = Math.min(1, Math.max(0, (ys - a.y) / Math.max(1, b.y - a.y)));
      mixShot(a.shot, b.shot, ease(t), target);
      // The ring comes down over the way to the first chapter, and gathers
      // again over the way from Lockout to Spot me, where it stands.
      const first = stops[1].y;
      const down = Math.min(1, Math.max(0, (ys - vh * 0.06) / Math.max(1, first * 0.9 - vh * 0.06)));
      const from = stops.find((s) => s.name === 'lockout');
      const to = stops.find((s) => s.name === 'spot');
      const g = from && to ? Math.min(1, Math.max(0, (ys - from.y - vh * 0.1) / Math.max(1, to.y - from.y - vh * 0.1))) : 0;
      r.unroll = g > 0 ? 1 - ease(g) : down;
      if (g > 0) r.anchor.set(spotAt[0], 0, spotAt[1]);
      else r.anchor.set(0, 0, 0);
      const nowStory = r.unroll > 0.5;
      const zone = SHOT_ZONE[(ys - a.y < b.y - ys ? a : b).name];
      if (nowStory !== inStory || (nowStory && zone && labelEl && labelEl.textContent !== CHAPTER_NAMES[zone])) {
        inStory = nowStory;
        if (inStory && zone) {
          if (frameEl) frameEl.textContent = `${zone}/04`;
          if (labelEl) labelEl.textContent = CHAPTER_NAMES[zone];
        } else showFront();
      }
    }
    dampShot(r.shot, target, 5, dt);

    // The plate drop: on arriving at the transition, once per visit. Leaving
    // the chapter (up past its start, or down past its end) re-arms it.
    const tIn = stops.find((s) => s.name === 'transition');
    const tOut = stops.find((s) => s.name === 'transition-out');
    if (tIn && tOut) {
      const inside = ys >= tIn.y - vh * 0.12 && ys <= tOut.y;
      if (inside && dropArmed && motion.live) {
        dropArmed = false;
        // The plate lands on the bar, as the path hooks over it.
        r.drop(laneAt(spine.lane, spine.barZ), spine.barZ);
        sound.play('plate');
      } else if (ys < tIn.y - vh * 0.6 || ys > tOut.y + vh * 0.6) dropArmed = true;
    }
    // The bar path is drawn as far as the reader has come.
    tracker?.update(ys);
    const k = drawnAt(ys, stops);
    if (lastK >= 0 && lastK < overBar !== k < overBar) sound.play('chalk');
    lastK = k;
    if (Math.abs(k - r.draw) > 1e-4) {
      r.draw = k;
      r.invalidate();
    }
    // The strobe card's poses spread across the chapter, start to last line.
    if (tIn && tOut) {
      const p = Math.min(1, Math.max(0, (ys - tIn.y) / (tOut.y - tIn.y)));
      r.setSpread(p * p * (3 - 2 * p));
    }
    r.scrollY = y;
    if (lenis && r.unroll < 1) r.scrollPush(lenis.velocity);
    if (y !== lastY) {
      r.invalidate();
      light?.update(vh);
      lastY = y;
    } else if (Math.abs(r.shot.dist - target.dist) + Math.abs(r.shot.yaw - target.yaw) > 1e-4) {
      r.invalidate();
    }

    r.frame(dt, motion.live);

    readTick += dt;
    if (angleEl && readTick > 0.08) {
      readTick = 0;
      if (inStory) {
        const p = r.camera.position;
        angleEl.textContent = `x ${fmt(p.x)} z ${fmt(p.z)}`;
      } else {
        angleEl.textContent = `${r.degrees.toFixed(1).padStart(5, '0')}°`;
      }
    }
  }, 2);

  // A governor for slower phones: if frames run long, drop the pixel ratio.
  let acc = 0;
  let frames = 0;
  let settle = 0;
  onFrame((_, dt) => {
    if (!motion.live) return;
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

  // The name: knocked out of the ring once the face is in. Where a browser
  // cannot match the canvas text to it, the name still sits over the ring.
  // The name: sized so the ring is about 1.4 times as wide, then drawn into
  // the scene between the ring's halves. Where a browser cannot match the
  // canvas text to it, the page's own text shows over the ring instead.
  const nameEl = nameText?.closest<HTMLElement>('.name') ?? null;
  const fitName = () => {
    if (!nameEl || !nameText) return;
    // The whole name's box: one line on wide screens, the longer line when stacked.
    const widest = nameText.getBoundingClientRect().width;
    const size = parseFloat(getComputedStyle(nameEl).fontSize);
    const room = (nameEl.parentElement?.clientWidth ?? window.innerWidth) * 0.9;
    if (!widest || !size) return;
    const target = Math.min(r.ringWidthPx / 1.4, room);
    nameEl.style.setProperty('--name-fit', `${((size * target) / widest).toFixed(2)}px`);
  };
  const matchName = () => {
    if (!nameText) return;
    fitName();
    nameEl?.classList.toggle('is-drawn', r.matchName(nameText));
  };
  const show = () => {
    canvas.classList.add('is-live');
    measure();
    matchName();
  };

  if (still) {
    // Reduced motion: the ring at rest, in one frame, and a plain page.
    painted.then(() => {
      r.intro = 1;
      r.angle = -0.18;
      show();
      r.shot = r.heroShot();
      r.frame(0, false);
      r.render();
    });
  } else {
    // The opening state, under the loader.
    r.intro = 0;
    // Land the entrance on the first moment, facing the viewer.
    r.angle = 0.5;
    r.nameReveal = 0;
    lenis?.stop();
    gsap.set(nameText, { clipPath: 'inset(-20% 100% -20% -5%)' });
    gsap.set('.bar', { yPercent: -100 });
    gsap.set('.hero__foot > *, .readout', { opacity: 0, y: 16 });
    Promise.all([painted, loader?.ready.then(enter)]).then(() => {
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
      tl.to('.hero__foot > *, .readout', { opacity: 1, y: 0, duration: 1, stagger: 0.08 }, 1.35);
      tl.add(() => {
        r.setPlaying(motion.live);
        lenis?.start();
      }, 1.4);
    });
  }

  // Layout changes (fonts, resize, the list): re-measure the path and the name.
  let timer = 0;
  const relayout = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      r.resize();
      measure();
      matchName();
      if (motion.reduced) {
        r.shot = r.heroShot();
        r.frame(0, false);
        r.render();
      }
    }, 120);
  };
  window.addEventListener('resize', relayout);
  new ResizeObserver(relayout).observe(document.body);
}

function fmt(v: number) {
  const s = Math.abs(v).toFixed(1).padStart(4, '0');
  return v < 0 ? `−${s}` : ` ${s}`;
}
