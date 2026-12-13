// The sound layer: quiet, short, physical, from the gym. Nothing here makes a
// sound, or even opens an audio context, until the visitor chooses sound with
// a click ("Enter with sound", or the equaliser in the top bar). The choice is
// remembered; a remembered "on" still waits for the visitor's first click or
// key on the next visit, as browsers require.
//
// Every sound is synthesized here with the Web Audio API, unless a recording
// of the same name is in public/sounds/ (whoosh, tick, flip, land, plate,
// chalk, click, phase: .wav, .mp3, .ogg, .m4a, .webm or .flac). The page finds
// those at build time; a recording replaces its synth, at the same level.
//
// Everything passes one master gain, kept low, and a limiter, so nothing can
// clip. The context sleeps while sound is off or the tab is hidden.
import { onFrame } from './loop';
import { motion } from './motion';

import { SOUNDS, type SoundName } from '../content/sounds';
export type SoundFiles = Partial<Record<SoundName, string>>;

/** Each sound's level into the master, before the limiter. */
const LEVEL: Record<SoundName, number> = {
  whoosh: 0.3,
  tick: 0.09,
  flip: 0.28,
  land: 0.32,
  plate: 0.6,
  chalk: 0.38,
  click: 0.1,
  phase: 0.09,
};
/** The least time between two plays of one sound, in seconds. */
const GAP: Partial<Record<SoundName, number>> = { tick: 0.06, click: 0.03, phase: 0.08, chalk: 0.3, plate: 0.5 };
const MASTER = 0.5;

const KEY = 'aswin:sound';

/** The visitor's remembered choice, if any. */
export function storedChoice(): 'on' | 'off' | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'on' || v === 'off' ? v : null;
  } catch {
    return null;
  }
}

function remember(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or storage off: the choice lasts this visit.
  }
}

type PlayOpts = { rate?: number; gain?: number; reverse?: boolean; when?: number };

export class SoundLayer {
  /** The visitor's choice. */
  on = false;
  /** Four levels, 0 to 1, for the equaliser; called each frame while sound plays. */
  onLevels: (levels: number[]) => void = () => {};
  /** Called when sound is switched on or off. */
  onChange: (on: boolean) => void = () => {};

  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private bins: Uint8Array | null = null;
  private buffers = new Map<SoundName, AudioBuffer>();
  private reversed = new Map<SoundName, AudioBuffer>();
  private last = new Map<SoundName, number>();
  private whoosh: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  private spin = 0;
  private spinSet = -1;
  private quiet = true;

  constructor(private files: SoundFiles) {
    document.addEventListener('visibilitychange', () => this.sync());
    onFrame(() => this.frame(), 4);
  }

  /** Switches sound on or off: call it from the visitor's click. */
  set(on: boolean) {
    this.on = on;
    remember(on);
    if (on) this.start();
    this.sync();
    this.onChange(on);
  }

  /**
   * A remembered "on": the toggle shows it at once, and the sound starts at
   * the visitor's first click or key, the gesture browsers ask for.
   */
  resume() {
    this.on = true;
    this.onChange(true);
    const go = () => {
      window.removeEventListener('pointerdown', go, true);
      window.removeEventListener('keydown', go, true);
      if (!this.on) return;
      this.start();
      this.sync();
    };
    window.addEventListener('pointerdown', go, true);
    window.addEventListener('keydown', go, true);
  }

  /** Plays one sound, if sound is on and running. */
  play(name: SoundName, o: PlayOpts = {}) {
    const ctx = this.ctx;
    if (!this.on || !ctx || ctx.state !== 'running' || !this.out) return;
    const buf = (o.reverse ? this.reversed : this.buffers).get(name);
    if (!buf) return;
    const now = ctx.currentTime;
    const gap = GAP[name] ?? 0;
    if (gap && now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = LEVEL[name] * (o.gain ?? 1);
    src.connect(g).connect(this.out);
    src.start(now + (o.when ?? 0));
    src.onended = () => g.disconnect();
  }

  /** The ring's extra spin, radians per second: the whoosh follows it. */
  setSpin(v: number) {
    this.spin = v;
  }

  // ---- The graph ------------------------------------------------------------

  /** Opens the context, once, inside the visitor's gesture. */
  private start() {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = MASTER;
    // The limiter: a hard knee, a high ratio and a fast attack, just under 0 dB.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.7;
    master.connect(limit).connect(analyser).connect(ctx.destination);
    this.out = master;
    this.analyser = analyser;
    this.bins = new Uint8Array(analyser.frequencyBinCount);
    void this.load(ctx);
  }

  private async load(ctx: AudioContext) {
    const sr = ctx.sampleRate;
    await Promise.all(
      SOUNDS.map(async (name) => {
        let buf: AudioBuffer | null = null;
        const file = this.files[name];
        if (file) {
          try {
            const res = await fetch(file);
            buf = await ctx.decodeAudioData(await res.arrayBuffer());
          } catch {
            buf = null;
          }
        }
        buf ??= await SYNTH[name](sr);
        this.buffers.set(name, buf);
        this.reversed.set(name, reverse(ctx, buf));
      }),
    );
    // The whoosh: its noise (or recording) looped, through a moving band.
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.get('whoosh')!;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.value = 180;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.out!);
    src.start();
    this.whoosh = { filter, gain };
  }

  private sync() {
    const ctx = this.ctx;
    if (!ctx) return;
    const want = this.on && !document.hidden;
    if (want && ctx.state === 'suspended') void ctx.resume().catch(() => {});
    else if (!want && ctx.state === 'running') void ctx.suspend();
  }

  private frame() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.on) {
      if (!this.quiet) {
        this.quiet = true;
        this.onLevels([0, 0, 0, 0]);
      }
      return;
    }
    // The whoosh: louder and brighter the faster the ring is spun, silent at rest.
    if (this.whoosh && Math.abs(this.spin - this.spinSet) > 0.02) {
      this.spinSet = this.spin;
      const v = Math.min(1, Math.max(0, (Math.abs(this.spin) - 0.15) / 6));
      const t = ctx.currentTime;
      this.whoosh.gain.gain.setTargetAtTime(LEVEL.whoosh * v ** 1.4, t, 0.08);
      this.whoosh.filter.frequency.setTargetAtTime(160 + 900 * v, t, 0.08);
    }
    // The equaliser reads what is really playing; still, it rests.
    if (this.analyser && this.bins && !motion.reduced) {
      this.analyser.getByteFrequencyData(this.bins);
      const b = this.bins;
      const band = (a: number, z: number) => {
        let s = 0;
        for (let i = a; i < z; i++) s += b[i];
        return Math.min(1, s / ((z - a) * 200));
      };
      this.quiet = false;
      this.onLevels([band(0, 2), band(2, 5), band(5, 12), band(12, 30)]);
    }
  }
}

// ---- The synths ----------------------------------------------------------------
// Each one renders once, offline, into a buffer: the same shape a recording
// takes, so either can be played, pitched or reversed alike.

type Build = (c: OfflineAudioContext) => void;

function render(sr: number, dur: number, build: Build) {
  const c = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
  build(c);
  return c.startRendering();
}

function noiseBuffer(c: BaseAudioContext, dur: number, pink = false) {
  const n = Math.ceil(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (!pink) {
      d[i] = w;
      continue;
    }
    // A cheap pink: three leaky integrators.
    b0 = 0.997 * b0 + w * 0.029591;
    b1 = 0.985 * b1 + w * 0.032534;
    b2 = 0.95 * b2 + w * 0.048056;
    d[i] = (b0 + b1 + b2 + w * 0.05) * 2.2;
  }
  return buf;
}

function noise(c: OfflineAudioContext, dur: number, at = 0, pink = false) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c, dur, pink);
  s.start(at);
  return s;
}

function filter(c: BaseAudioContext, type: BiquadFilterType, f: number, q = 0.7) {
  const n = c.createBiquadFilter();
  n.type = type;
  n.frequency.value = f;
  n.Q.value = q;
  return n;
}

/** A gain with a hit: up to `peak` in `attack`, then down to silence by `end`. */
function hit(c: BaseAudioContext, at: number, peak: number, attack: number, end: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0, 0);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0004, at + end);
  g.gain.linearRampToValueAtTime(0, at + end + 0.005);
  return g;
}

/** A sine (or other) dropping in pitch: the body of a thud. */
function drop(c: OfflineAudioContext, at: number, f0: number, f1: number, fall: number, end: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + fall);
  o.start(at);
  o.stop(at + end + 0.01);
  return o;
}

const SYNTH: Record<SoundName, (sr: number) => Promise<AudioBuffer>> = {
  // Air: pink noise, looped and filtered live by the ring's speed.
  whoosh: async (sr) => {
    const c = new OfflineAudioContext(1, 1, sr);
    return noiseBuffer(c, 2.5, true);
  },

  // A paper tick: a bright grain and its echo off the card's edge.
  tick: (sr) =>
    render(sr, 0.035, (c) => {
      const bp = filter(c, 'bandpass', 3200, 1.4);
      bp.connect(c.destination);
      noise(c, 0.035).connect(hit(c, 0, 1, 0.0008, 0.012)).connect(bp);
      noise(c, 0.03, 0.009).connect(hit(c, 0.009, 0.4, 0.0008, 0.011)).connect(bp);
    }),

  // A card turned over: paper sliding, then the snap as it goes past edge-on.
  flip: (sr) =>
    render(sr, 0.21, (c) => {
      const hp = filter(c, 'highpass', 700);
      const bp = filter(c, 'bandpass', 1200, 0.8);
      bp.frequency.setValueAtTime(1200, 0);
      bp.frequency.linearRampToValueAtTime(4500, 0.15);
      const g = c.createGain();
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.45, 0.015);
      g.gain.linearRampToValueAtTime(0.18, 0.05);
      g.gain.linearRampToValueAtTime(0.9, 0.11);
      g.gain.linearRampToValueAtTime(0.3, 0.125);
      g.gain.exponentialRampToValueAtTime(0.0004, 0.2);
      noise(c, 0.21).connect(hp).connect(bp).connect(g).connect(c.destination);
    }),

  // The card settles: a soft, low thud.
  land: (sr) =>
    render(sr, 0.2, (c) => {
      drop(c, 0, 150, 52, 0.12, 0.17).connect(hit(c, 0, 1, 0.003, 0.16)).connect(c.destination);
      noise(c, 0.06).connect(filter(c, 'lowpass', 450)).connect(hit(c, 0, 0.45, 0.002, 0.05)).connect(c.destination);
    }),

  // A plate on rubber flooring: a low falling body, a muffled smack, one small bounce.
  plate: (sr) =>
    render(sr, 1, (c) => {
      const muffle = filter(c, 'lowpass', 800);
      muffle.connect(c.destination);
      drop(c, 0, 78, 34, 0.55, 0.9).connect(hit(c, 0, 1, 0.004, 0.9)).connect(muffle);
      drop(c, 0, 118, 52, 0.3, 0.4).connect(hit(c, 0, 0.3, 0.004, 0.4)).connect(muffle);
      noise(c, 0.1).connect(filter(c, 'lowpass', 280)).connect(hit(c, 0, 0.9, 0.002, 0.09)).connect(muffle);
      drop(c, 0.12, 70, 40, 0.15, 0.22).connect(hit(c, 0.12, 0.25, 0.004, 0.2)).connect(muffle);
    }),

  // A chalk clap: three quick slaps of the palms, then the dust.
  chalk: (sr) =>
    render(sr, 0.42, (c) => {
      const bp = filter(c, 'bandpass', 1100, 0.7);
      bp.connect(c.destination);
      [
        [0, 0.8],
        [0.007, 0.6],
        [0.016, 1],
      ].forEach(([at, peak]) => noise(c, 0.04, at).connect(hit(c, at, peak, 0.0007, 0.016)).connect(bp));
      // The dust: a soft hiss and a few grains in it, thinning out.
      noise(c, 0.4, 0.015).connect(filter(c, 'highpass', 2200)).connect(hit(c, 0.015, 0.22, 0.01, 0.36)).connect(c.destination);
      const n = Math.ceil(sr * 0.4);
      const grains = c.createBuffer(1, n, sr);
      const d = grains.getChannelData(0);
      for (let i = 0; i < n; i++) if (Math.random() < 0.004 * (1 - i / n)) d[i] = (Math.random() * 2 - 1) * 0.9;
      const gs = c.createBufferSource();
      gs.buffer = grains;
      gs.start(0.02);
      gs.connect(filter(c, 'highpass', 3000)).connect(hit(c, 0.02, 0.3, 0.005, 0.37)).connect(c.destination);
    }),

  // A button: a tiny, dry click.
  click: (sr) =>
    render(sr, 0.04, (c) => {
      drop(c, 0, 2200, 900, 0.02, 0.03).connect(hit(c, 0, 0.5, 0.001, 0.028)).connect(c.destination);
      noise(c, 0.02).connect(filter(c, 'highpass', 3000)).connect(hit(c, 0, 0.35, 0.0005, 0.008)).connect(c.destination);
    }),

  // A part of the lift reached: one soft note, pitched per part when played.
  phase: (sr) =>
    render(sr, 0.26, (c) => {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 660;
      o.start(0);
      o.stop(0.25);
      o.connect(hit(c, 0, 0.8, 0.004, 0.22)).connect(c.destination);
      const h = c.createOscillator();
      h.frequency.value = 1320;
      h.start(0);
      h.stop(0.1);
      h.connect(hit(c, 0, 0.15, 0.003, 0.08)).connect(c.destination);
    }),
};

function reverse(ctx: BaseAudioContext, buf: AudioBuffer) {
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const a = buf.getChannelData(ch);
    const b = out.getChannelData(ch);
    for (let i = 0, n = a.length; i < n; i++) b[i] = a[n - 1 - i];
  }
  return out;
}
