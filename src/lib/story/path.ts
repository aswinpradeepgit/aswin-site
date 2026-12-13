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
export type Zone = { focus: [number, number, number]; portrait?: [number, number, number]; left?: number };

/** The strobe card's chapter, and its size on the floor (along x, along z). */
const STROBE_ZONE = '03';
export const STROBE_FOOT = { x: 1.75, z: 2.8 };
const STROBE_GAP = 0.25;

/**
 * Lays every card into its chapter's block; returns each card's slot, each
 * zone's centre and the strobe card's place, beside the transition's block
 * on the +x side, the side the chapter's last shot looks down from. The
 * strobe card is a zone of its own ('strobe'), for that shot to frame.
 */
export function layout(chapters: string[]): { slots: Slot[]; zones: Record<string, Zone>; strobe: Slot; spine: Spine } {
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
    zones[ch] = { focus: [(ox + cols / 2) * CELL.w, 0, (oz + rows / 2) * CELL.d], left: ox * CELL.w };
  }
  const [sx] = ZONE_ORIGIN[STROBE_ZONE];
  const sCells = used[STROBE_ZONE] ?? [[0, 0]];
  const sCols = Math.max(...sCells.map((p) => p[0])) + 1;
  const strobe = { x: (sx + sCols) * CELL.w + STROBE_GAP + STROBE_FOOT.x / 2, z: zones[STROBE_ZONE].focus[2] };
  // On a wide screen it is framed a little off its centre, so the card clears
  // the chapter's text beside it; a narrow screen frames it a little low,
  // so it sits above the text.
  zones.strobe = { focus: [strobe.x, 0, strobe.z + 0.5], portrait: [strobe.x + 0.7, 0, strobe.z] };
  const spine = spineFor(zones);
  // Over the bar: the transition's block and the bar, where the path hooks.
  const bx = laneAt(spine.lane, spine.barZ);
  zones.bar = { focus: [(bx + (zones['03']?.focus[0] ?? 0)) / 2, 0, spine.barZ - 0.6] };
  return { slots, zones, strobe, spine };
}

/**
 * The bar path's place in the world. It runs away from the viewer along -z,
 * the story's axis: z at each of its keys (the start of each phase, the hook,
 * the top), so each phase spans its chapter. Its side-on shape stands across
 * it: forward in x, height in y, so from behind it reads as a coach's plot.
 * The hook lands on a grid line: the bar.
 */
export type Spine = {
  keysZ: number[];
  /**
   * The path's lane: (z, x) anchors it passes, just left of each chapter's
   * block; Dead hang's stretch, all of it, just right of its block instead,
   * clear of the chapter's words.
   */
  lane: [number, number][];
  barZ: number;
  scale: [number, number];
  base: number;
};

/** The lane's x at z: eased between its anchors. */
export function laneAt(lane: [number, number][], z: number) {
  if (z >= lane[0][0]) return lane[0][1];
  for (let i = 1; i < lane.length; i++) {
    const [z1, x1] = lane[i];
    const [z0, x0] = lane[i - 1];
    if (z >= z1) {
      const t = (z - z0) / (z1 - z0);
      return x0 + (x1 - x0) * (t * t * (3 - 2 * t));
    }
  }
  return lane[lane.length - 1][1];
}

function spineFor(zones: Record<string, Zone>): Spine {
  const z = (ch: string) => zones[ch]?.focus[2] ?? 0;
  const mid = (a: string, b: string) => (z(a) + z(b)) / 2;
  // The bar: the grid line nearest the transition's block, on its near edge.
  const barZ = Math.ceil(z('03') / CELL.d) * CELL.d;
  // Between the text and the cards: a little left of each block, but for
  // Dead hang, whose words run under the left of the screen on every size.
  const keysZ = [z('01') + 3, mid('01', '02'), mid('02', '03'), barZ, mid('03', '04'), z('04') - 4];
  // Dead hang: just right of its block (its right edge mirrors its left about
  // the focus) until the hang ends, then over to the pull's anchor.
  const h = zones['01'];
  const hangX = (h ? 2 * h.focus[0] - (h.left ?? 0) : 0) + 1.1;
  const lane: [number, number][] = [
    [z('01'), hangX],
    [keysZ[1], hangX],
    ...['02', '03', '04'].map((ch) => [z(ch), (zones[ch]?.left ?? 0) - 1.1] as [number, number]),
  ];
  return {
    keysZ,
    lane,
    barZ,
    // Metres to world units: forward, up; and the height of the lowest point.
    scale: [4.5, 1.7],
    base: 0.25,
  };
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
  /** The picture moved down the screen, in clip units (2 is the whole height). */
  dy?: number;
};

type ShotSpec = Omit<Shot, 'focus'> & { zone: string; portraitDist?: number };

// The path. The camera rides the bar path: it stays behind it, looking ahead
// along it, and climbs as the chest does. Dead hang is low over the floor;
// the pull rises; the transition comes up behind the bar, rises over it to
// look straight down as the path hooks across, then turns to look down on
// the strobe card; lockout looks down from above. Each chapter arrives on
// one shot and drifts to a second while it is read.
const SPECS: Record<string, ShotSpec> = {
  hang: { zone: '01', yaw: 0.06, pitch: 0.6, dist: 7.8, roll: 0, fov: 34, frame: 1 },
  'hang-out': { zone: '01', yaw: 0.16, pitch: 0.68, dist: 7, roll: 0.02, fov: 34, frame: 1 },
  pull: { zone: '02', yaw: 0.1, pitch: 0.8, dist: 6.2, roll: -0.02, fov: 32, frame: 1 },
  'pull-out': { zone: '02', yaw: 0.2, pitch: 0.96, dist: 5.6, roll: 0, fov: 32, frame: 1 },
  transition: { zone: '03', yaw: 0.32, pitch: 0.82, dist: 7.4, roll: 0.04, fov: 36, frame: 1 },
  'transition-swing': { zone: 'bar', yaw: 0.2, pitch: 1.42, dist: 6.2, roll: 0.22, fov: 40, frame: 1 },
  'transition-out': { zone: 'strobe', yaw: 1.55, pitch: 1.3, dist: 7.2, roll: -0.14, fov: 34, frame: 1, portraitDist: 1.85 },
  lockout: { zone: '04', yaw: 0.04, pitch: 1.3, dist: 9.4, roll: 0, fov: 32, frame: 1 },
  'lockout-out': { zone: '04', yaw: 0.1, pitch: 1.42, dist: 8.4, roll: 0.03, fov: 32, frame: 1 },
};

export function shotFor(name: string, zones: Record<string, Zone>, portrait: boolean): Shot | null {
  const s = SPECS[name];
  if (!s) return null;
  const { zone, portraitDist, ...rest } = s;
  const z = zones[zone];
  const focus = (portrait && z?.portrait) || z?.focus || [0, 0, 0];
  // A narrow screen stands further back to keep the block in frame.
  return { ...rest, focus: [...focus] as [number, number, number], dist: rest.dist * (portrait ? (portraitDist ?? 1.6) : 1) };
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
  out.dy = lerp(a.dy ?? 0, b.dy ?? 0, t);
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
