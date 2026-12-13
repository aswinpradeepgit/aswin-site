// The site's sounds, by name. Each is synthesized in src/lib/sound.ts until a
// recording of the same name is dropped into public/sounds/ (.wav, .mp3,
// .ogg, .m4a, .webm or .flac) and the site is rebuilt.
export const SOUNDS = [
  'whoosh', // the ring spun by drag or scroll; looped, so a few seconds of steady air
  'tick', // a card under the cursor (desktop)
  'flip', // a card turned over as it opens; played backwards as it closes
  'land', // the card landing open; backwards as it lifts to close
  'plate', // the plate drop at the transition
  'chalk', // the chest passing bar height: a chalk clap
  'click', // a button
  'phase', // the rep tracker reaching a new part; pitched up per part
] as const;
export type SoundName = (typeof SOUNDS)[number];
