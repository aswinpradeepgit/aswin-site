// The floor and the camera's path over it.
//
// The floor is the plane y = 0, ruled in cells a card fits in. Each chapter is
// a zone: a tight block of cells holding that chapter's cards, the zones laid
// out away from the viewer along -z. A shot frames a point (focus) from a
// yaw, a pitch and a distance, so moving between two shots swings the camera
// on an arc around the subject instead of cutting through it.

export const CELL = { w: 1.3, d: 1.75 };

/** Where each chapter's block starts, in cells (column, row). */
const ZONE_ORIGIN: Record<string, [number, number]> = {
  '01': [-1, -5],
  '02': [2, -11],
  '03': [-2, -17],
  '04': [0, -24],
};

/** Cells a block of k cards takes, in reading order. Flush, like prints laid out on a table. */
const PATTERN: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
  [2, 0],
  [2, 1],
];

export type Slot = { x: number; z: number };
export type Zone = { focus: [number, number, number] };

/** Lays every card into its chapter's block; returns each card's slot and each zone's centre. */
export function layout(chapters: string[]): { slots: Slot[]; zones: Record<string, Zone> } {
  const count: Record<string, number> = {};
  const used: Record<string, [number, number][]> = {};
  const slots = chapters.map((ch) => {
    const k = (count[ch] = (count[ch] ?? 0) + 1) - 1;
    const [ox, oz] = ZONE_ORIGIN[ch] ?? [0, -6];
    const [c, r] = PATTERN[k % PATTERN.length];
    (used[ch] ??= []).push([c, r]);
    return { x: (ox + c + 0.5) * CELL.w, z: (oz + r + 0.5) * CELL.d };
  });
  const zones: Record<string, Zone> = {};
  for (const ch of Object.keys(ZONE_ORIGIN)) {
    const [ox, oz] = ZONE_ORIGIN[ch];
    const cells = used[ch] ?? [[0, 0]];
    const cols = Math.max(...cells.map((p) => p[0])) + 1;
    const rows = Math.max(...cells.map((p) => p[1])) + 1;
    zones[ch] = { focus: [(ox + cols / 2) * CELL.w, 0, (oz + rows / 2) * CELL.d] };
  }
  return { slots, zones };
}

export type Shot = {
  focus: [number, number, number];
  /** Around the vertical axis, radians; 0 looks toward -z. */
  yaw: number;
  /** Above the floor, radians; 0 is level, PI/2 straight down. */
  pitch: number;
  dist: number;
  /** Bank, radians. */
  roll: number;
  fov: number;
  /** 0: the subject at the centre of the screen. 1: framed beside the text. */
  frame: number;
};

type ShotSpec = Omit<Shot, 'focus'> & { zone: string };

// The path. Each chapter arrives on one shot and drifts to a second while it
// is read. The transition swings the furthest: low along the floor, then a
// close banked arc, then up to look straight down on it.
const SPECS: Record<string, ShotSpec> = {
  hang: { zone: '01', yaw: 0, pitch: 0.95, dist: 7.4, roll: 0, fov: 32, frame: 1 },
  'hang-out': { zone: '01', yaw: 0.2, pitch: 0.84, dist: 6.4, roll: 0.02, fov: 32, frame: 1 },
  pull: { zone: '02', yaw: -0.28, pitch: 0.9, dist: 5.6, roll: -0.02, fov: 32, frame: 1 },
  'pull-out': { zone: '02', yaw: -0.06, pitch: 0.78, dist: 4.8, roll: 0, fov: 32, frame: 1 },
  transition: { zone: '03', yaw: -1.32, pitch: 0.3, dist: 6, roll: 0.06, fov: 38, frame: 1 },
  'transition-swing': { zone: '03', yaw: 0.15, pitch: 0.72, dist: 4.2, roll: 0.3, fov: 42, frame: 1 },
  'transition-out': { zone: '03', yaw: 1.55, pitch: 1.3, dist: 7.2, roll: -0.14, fov: 34, frame: 1 },
  lockout: { zone: '04', yaw: 0, pitch: 1.05, dist: 8.6, roll: 0, fov: 32, frame: 1 },
  'lockout-out': { zone: '04', yaw: 0.12, pitch: 1.16, dist: 7.4, roll: 0.03, fov: 32, frame: 1 },
};

export function shotFor(name: string, zones: Record<string, Zone>, portrait: boolean): Shot | null {
  const s = SPECS[name];
  if (!s) return null;
  const { zone, ...rest } = s;
  // A narrow screen stands further back to keep the block in frame.
  return { ...rest, focus: zones[zone]?.focus ?? [0, 0, 0], dist: rest.dist * (portrait ? 1.6 : 1) };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function mixShot(a: Shot, b: Shot, t: number, out: Shot): Shot {
  out.focus[0] = lerp(a.focus[0], b.focus[0], t);
  out.focus[1] = lerp(a.focus[1], b.focus[1], t);
  out.focus[2] = lerp(a.focus[2], b.focus[2], t);
  out.yaw = lerp(a.yaw, b.yaw, t);
  out.pitch = lerp(a.pitch, b.pitch, t);
  out.dist = lerp(a.dist, b.dist, t);
  out.roll = lerp(a.roll, b.roll, t);
  out.fov = lerp(a.fov, b.fov, t);
  out.frame = lerp(a.frame, b.frame, t);
  return out;
}

/** Damps `cur` toward `target`, frame-rate independent. */
export function dampShot(cur: Shot, target: Shot, k: number, dt: number) {
  const a = 1 - Math.exp(-k * dt);
  mixShot(cur, target, a, cur);
}

export function cloneShot(s: Shot): Shot {
  return { ...s, focus: [...s.focus] as [number, number, number] };
}
