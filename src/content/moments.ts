// The cards on the ring, in story order. Every word comes from content.md;
// the site may tighten the wording, never add a fact.
//
// A card's photo or clip is found by its id in public/moments/ at build time:
// public/moments/<id>.jpg (or .jpeg .png .webp .avif) for a photo,
// public/moments/<id>.mp4 (or .webm) for a short muted clip.

export type Chapter = { n: string; name: string };

export const chapters = {
  hang: { n: '01', name: 'Dead hang' },
  pull: { n: '02', name: 'The pull' },
  transition: { n: '03', name: 'The transition' },
  lockout: { n: '04', name: 'Lockout' },
} satisfies Record<string, Chapter>;

export type Moment = {
  id: string;
  /** The poster's big line. */
  big: string;
  /** The poster's second line. */
  label: string;
  /** One line of detail, in full sentences. */
  detail: string;
  chapter: Chapter;
  /** Printed on the lime accent instead of the deep green surface. */
  accent?: boolean;
  /** Kept on phones, where the ring carries 8 cards instead of 12. */
  phone?: boolean;
  /** The back of the card: a short story, every fact from content.md. */
  story: string;
};

export const moments: Moment[] = [
  { id: 'dead-hang', big: '2022', label: 'Dead hang', detail: 'Data science associate at Belong Education.', chapter: chapters.hang, phone: true, story: '2022. My first role: data science associate at Belong Education. The hang is also the waiting.' },
  { id: 'python', big: 'Python', label: 'Learning it all', detail: 'Python, data analysis, machine learning, deep learning.', chapter: chapters.hang, phone: true, story: 'I learned it all from the start: Python, data analysis, machine learning and deep learning.' },
  { id: 'youtube', big: 'YouTube', label: 'Tutorials', detail: 'Tried teaching, and made YouTube tutorials.', chapter: chapters.hang, story: 'In 2022 I also tried teaching, and made YouTube tutorials.' },
  { id: 'teaching', big: '~2.5 yrs', label: 'Teaching', detail: 'Data science and machine learning, at Belong Education and Wingy Online.', chapter: chapters.pull, phone: true, story: 'About two and a half years of working and teaching data science, machine learning and data analysis, at Belong Education and Wingy Online. Explaining it to others was how I actually learned it.' },
  { id: 'java', big: 'Java', label: 'The course', detail: 'Java, system design and software engineering.', chapter: chapters.transition, story: 'A course in Java, system design and software engineering. The start of the hard part.' },
  { id: 'ibs', big: 'IBS', label: 'Backend', detail: 'About a year of Spring Boot microservices on a crew management platform.', chapter: chapters.transition, phone: true, story: 'Then about a year of backend engineering at IBS Software: Spring Boot microservices on a crew management platform. The hard part wasn’t the code. It was staying consistent, and getting through the interviews.' },
  { id: 'on-and-off', big: 'On, off', label: 'For a long time', detail: 'Gym, study, habits.', chapter: chapters.lockout, story: 'For a long time I was on and off: gym, study, habits.' },
  { id: 'back-on-track', big: '6 months', label: 'Back on track', detail: 'The last six months, back on track.', chapter: chapters.lockout, accent: true, phone: true, story: 'In the last six months I got back on track.' },
  { id: 'lifting', big: 'Lifting', label: 'Bodybuilding, calisthenics', detail: 'Bodybuilding and calisthenics.', chapter: chapters.lockout, phone: true, story: 'Bodybuilding and calisthenics. Strength is a slow build.' },
  { id: 'muscle-up', big: 'Muscle-up', label: 'In progress', detail: 'Still training it.', chapter: chapters.lockout, phone: true, story: 'The muscle-up: I’m still training it.' },
  { id: 'reels', big: 'Reels', label: 'Starting soon', detail: 'Daily reels, on a new account.', chapter: chapters.lockout, story: 'Daily reels start soon, on a new account. The handle is still to come.' },
  { id: 'next-ai', big: 'Next', label: 'AI engineering', detail: 'From backend to AI engineering.', chapter: chapters.lockout, accent: true, phone: true, story: 'Next: AI engineering. I waited years for the right time. This is me starting anyway, in this AI era, and documenting it.' },
];
