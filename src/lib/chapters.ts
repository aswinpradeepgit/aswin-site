// The story's chapters and the load each one carries. Shared by the Astro
// markup (server) and the client modules (pulse, heat, type).
// Display weights live in tokens.css (--load-*); these are the live values.

export interface Chapter {
  /** Element id of the chapter's section */
  id: string;
  /** Name in the chapter nav */
  title: string;
  /** Resting heart rate the pulse line eases to inside this chapter */
  bpm: number;
  /** How warm the heat field runs, 0 (cold) to 1 (hottest) */
  warmth: number;
  /** Built yet? Only built chapters are rendered and linked */
  built: boolean;
}

export const chapters: Chapter[] = [
  { id: 'top', title: 'Start', bpm: 56, warmth: 0.18, built: true },
  { id: 'dead-hang', title: 'Dead hang', bpm: 58, warmth: 0.1, built: false },
  { id: 'the-pull', title: 'The pull', bpm: 74, warmth: 0.3, built: false },
  { id: 'the-transition', title: 'The transition', bpm: 148, warmth: 0.62, built: false },
  { id: 'lockout', title: 'Lockout', bpm: 118, warmth: 1, built: false },
  { id: 'spot-me', title: 'Spot me', bpm: 82, warmth: 0.7, built: false },
];
