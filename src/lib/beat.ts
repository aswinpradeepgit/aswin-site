// The shared heartbeat. One clock feeds the pulse line (the trace), the heat
// field (a faint flush on every beat) and the name (a small thump), so they
// beat together. The waveform is built in seconds, like a real ECG: at a
// higher rate the beats crowd closer but keep their shape.

export const SAMPLE_RATE = 300; // samples per second written for the trace
const HISTORY_SECONDS = 9;
const R_AT = 0.185; // seconds into a beat where the R spike peaks

export const beat = {
  /** Current rate, eased toward `target` */
  bpm: 56,
  target: 56,
  /** Seconds since the current beat began */
  t: 0,
  /** 1 at the R spike, falling away after it */
  env: 0,
  /** Seconds since the last R spike */
  sinceR: 10,
  count: 0,
};

/** Ring buffer of trace samples, newest at `head - 1`. */
export const trace = {
  data: new Float32Array(SAMPLE_RATE * HISTORY_SECONDS),
  head: 0,
  filled: 0,
};

type BeatFn = (n: number) => void;
const listeners = new Set<BeatFn>();
export function onBeat(fn: BeatFn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setTargetBpm(bpm: number) {
  beat.target = bpm;
}

const g = (t: number, mu: number, sigma: number, amp: number) => {
  const x = (t - mu) / sigma;
  return amp * Math.exp(-0.5 * x * x);
};

/** One beat of an ECG trace (P, QRS, T), t in seconds since the beat began. */
export function ecg(t: number) {
  return (
    g(t, 0.085, 0.022, 0.1) + // P
    g(t, 0.165, 0.007, -0.1) + // Q
    g(t, R_AT, 0.0075, 1) + // R
    g(t, 0.205, 0.009, -0.24) + // S
    g(t, 0.37, 0.042, 0.19) // T
  );
}

let carry = 0;

/** Advance the clock by dt seconds and write the trace samples it covers. */
export function stepBeat(dt: number) {
  // A heart changes rate over a few beats, never at once: quicker to climb
  // under effort than to come back down.
  const k = beat.target > beat.bpm ? 1.6 : 0.55;
  beat.bpm += (beat.target - beat.bpm) * (1 - Math.exp(-dt * k));
  const period = 60 / beat.bpm;
  const h = 1 / SAMPLE_RATE;
  carry += dt;
  while (carry >= h) {
    carry -= h;
    const before = beat.t;
    beat.t += h;
    if (before < R_AT && beat.t >= R_AT) {
      beat.sinceR = beat.t - R_AT;
      beat.count++;
      listeners.forEach((fn) => fn(beat.count));
    } else {
      beat.sinceR += h;
    }
    if (beat.t >= period) beat.t -= period;
    trace.data[trace.head] = ecg(beat.t);
    trace.head = (trace.head + 1) % trace.data.length;
    if (trace.filled < trace.data.length) trace.filled++;
  }
  // The flush: quick to rise, slow to fade.
  beat.env = Math.exp(-beat.sinceR * 4.2);
}

/** Fill the history with a steady resting rhythm, so the trace starts full. */
export function primeTrace(seconds = HISTORY_SECONDS) {
  const steps = Math.floor(seconds * SAMPLE_RATE);
  const period = 60 / beat.bpm;
  for (let i = 0; i < steps; i++) {
    beat.t += 1 / SAMPLE_RATE;
    if (beat.t >= period) beat.t -= period;
    trace.data[trace.head] = ecg(beat.t);
    trace.head = (trace.head + 1) % trace.data.length;
    if (trace.filled < trace.data.length) trace.filled++;
  }
}
