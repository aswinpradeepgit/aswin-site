// The bar path, smoothed and measured. Shared by the scene (the ribbon over
// the floor), the rep tracker and the build (the tracker's drawing).
//
// Each sample carries k, its place in the story: 0 the start of the hang, 1
// the start of the pull, 2 the start of the transition, 3 the hook over the
// bar, 4 the start of lockout, 5 the top. Between those keys, k follows
// distance along the path.
import { barPath, type BarPath } from '../content/barpath';

export type Sample = { x: number; y: number; k: number };

export const PHASES = ['hang', 'pull', 'transition', 'lockout'] as const;
export type Phase = (typeof PHASES)[number];

/** Where each scroll stop has drawn the path to, in k. */
export const DRAW_AT: Record<string, number> = {
  hero: 0,
  hang: 0.55,
  'hang-out': 1,
  pull: 1.5,
  'pull-out': 2,
  transition: 3,
  'transition-swing': 3.5,
  'transition-out': 4,
  lockout: 4.6,
  'lockout-out': 5,
};

/** The phase a point in the story belongs to. */
export function phaseAt(k: number): Phase {
  return k < 1 ? 'hang' : k < 2 ? 'pull' : k < 4 ? 'transition' : 'lockout';
}

/** k at each data point: keys at the phases and the bar, distance between. */
function keyed(p: BarPath): Sample[] {
  const n = p.points.length;
  const keys: [number, number][] = [
    [p.phases.hang, 0],
    [p.phases.pull, 1],
    [p.phases.transition, 2],
    [p.bar, 3],
    [p.phases.lockout, 4],
    [n - 1, 5],
  ];
  const k = new Array<number>(n).fill(0);
  for (let s = 0; s < keys.length - 1; s++) {
    const [i0, k0] = keys[s];
    const [i1, k1] = keys[s + 1];
    let total = 0;
    const acc = [0];
    for (let i = i0 + 1; i <= i1; i++) {
      total += Math.hypot(p.points[i][0] - p.points[i - 1][0], p.points[i][1] - p.points[i - 1][1]);
      acc.push(total);
    }
    for (let i = i0; i <= i1; i++) k[i] = k0 + (total > 0 ? acc[i - i0] / total : (i - i0) / Math.max(1, i1 - i0)) * (k1 - k0);
  }
  return p.points.map(([x, y], i) => ({ x, y, k: k[i] }));
}

/** The path through every point, smoothed (Catmull-Rom), `per` samples a span. */
export function samplePath(per = 12, p: BarPath = barPath): Sample[] {
  const pts = keyed(p);
  const out: Sample[] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per;
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), k: p1.k + (p2.k - p1.k) * t });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Where the chest crosses over the bar: the first point at or above bar
 * height that is forward of it, in k. The chalk clap sounds there.
 */
export function overBarAt(samples: Sample[]): number {
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (b.y >= 0 && a.x < 0 && b.x >= 0) return a.k + ((0 - a.x) / Math.max(1e-6, b.x - a.x)) * (b.k - a.k);
  }
  return 3;
}

/** The sample at a point in the story, interpolated. */
export function sampleAt(samples: Sample[], k: number): Sample {
  if (k <= samples[0].k) return samples[0];
  for (let i = 1; i < samples.length; i++) {
    const b = samples[i];
    if (b.k >= k) {
      const a = samples[i - 1];
      const t = (k - a.k) / Math.max(1e-6, b.k - a.k);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k };
    }
  }
  return samples[samples.length - 1];
}

/** How far the story has drawn the path, from the scroll and the stops' places. */
export function drawnAt(y: number, stops: { name: string; y: number }[]): number {
  const s = stops.filter((st) => st.name in DRAW_AT);
  if (!s.length) return 0;
  if (y <= s[0].y) return DRAW_AT[s[0].name];
  for (let i = 1; i < s.length; i++) {
    if (y <= s[i].y) {
      const t = (y - s[i - 1].y) / Math.max(1, s[i].y - s[i - 1].y);
      return DRAW_AT[s[i - 1].name] + (DRAW_AT[s[i].name] - DRAW_AT[s[i - 1].name]) * t;
    }
  }
  return DRAW_AT[s[s.length - 1].name];
}
