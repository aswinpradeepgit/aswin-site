// The bar path: where the chest travels through one muscle-up, seen side on,
// the way a coach plots a lift. It is the story's spine: drawn over the floor
// as you scroll, and in miniature in the rep tracker.
//
// This is a modelled path, not a recording of Aswin: a slight swing back, a
// steep rise, a hook forward over the bar, then straight up into lockout.
// To use a real one (from pose estimation on a side-on clip), replace
// `points` with the chest's positions in order and set the indices below.
//
// Units: metres. x runs forward (toward and over the bar), y up. The bar is
// at (0, 0). Any spacing works: the curve is smoothed, and each phase is
// spread over its chapter by distance along the path.

export type BarPath = {
  points: [number, number][];
  /** The index of the first point of each phase. */
  phases: { hang: number; pull: number; transition: number; lockout: number };
  /** The point where the chest passes over the bar: the hook. It lands on the bar line on the floor. */
  bar: number;
};

export const barPath: BarPath = {
  points: [
    // Hang, and the slight swing back.
    [0.0, -0.56],
    [-0.04, -0.56],
    [-0.09, -0.545],
    [-0.12, -0.52],
    // The pull: a steep rise, the chest coming back toward the bar.
    [-0.13, -0.47],
    [-0.12, -0.38],
    [-0.1, -0.27],
    [-0.08, -0.17],
    [-0.06, -0.09],
    [-0.035, -0.03],
    // The transition: over the bar and down into the bottom of the dip.
    [-0.005, 0.02],
    [0.04, 0.065],
    [0.1, 0.095],
    [0.155, 0.095],
    [0.19, 0.07],
    // Lockout: straight up.
    [0.2, 0.1],
    [0.19, 0.22],
    [0.175, 0.34],
    [0.16, 0.44],
    [0.155, 0.5],
  ],
  phases: { hang: 0, pull: 4, transition: 10, lockout: 15 },
  bar: 12,
};
