# aswinpradeep.com

Aswin Pradeep's personal site. The facts live in [content.md](content.md): never add a fact, number, date or testimonial that isn't there.

## Concept: Orbit

Aswin's life as a ring of moments in 3D space. Each moment is a card; the cards orbit, unroll onto a floor and gather again.

1. **Intro.** A minimal 0 to 100% loader in tiny mono figures, then the page opens. Top corners: the wordmark ASWIN PRADEEP, and a live clock, "Kerala, IN" with HH:MM:SS IST.
2. **Hero.** A WebGL ring of about 12 cards spins into view and keeps slowly turning. Scrolling speeds it up, with motion blur and slight chromatic edges; dragging spins it with inertia; hovering a card tilts it toward the cursor. The ring orbits the name like Saturn's rings: tilted about 18°, about 1.4 times as wide as the name, which is set in heavy, condensed, italic Archivo and drawn in the scene between the ring's halves. It is drawn over every card, so no card ever covers it, on a thin dark halo; a front card fades to about 35% while it passes under it. It stays readable through the spin, the drag and the kinetic lean. On phones it stands in two lines, by the same rules. Under it: "I waited years for the right time. This is me starting anyway."
3. **Story.** Past the hero the ring unrolls and the cards settle onto an infinite perspective floor grid; the camera glides over it. Each chapter (Dead hang, The pull, The transition, Lockout) is a zone on the grid, and its text lights up letter by letter as you scroll. The transition gets the most dramatic camera move.
4. **Spot me.** Past Lockout the cards lift off the grid and gather into a slowly turning ring again (it stands a little beyond Lockout's block; the floor falls away) around the close: "Open to" and its three items, the action, GitHub and LinkedIn, and the sign-off "Strength is a slow build." (moved here from Lockout). "Start with me" leads once there is somewhere to follow along (`followUrl` in `src/content/profile.ts`); until then it is hidden and "Say hi" (mailto) is the primary action. Its own "Pause motion" control, since the ring turns again. Any card under the page's words (the story's titles, kept lines and captions, Spot me's words) fades to 20%; a front card under the hero's name to 35%. On phones every chapter's words sit at the foot of the screen, the cards framed above them.
5. **Cards.** Until there are photos, each card is a designed poster for a moment. Real photos and short clips drop in by adding files to `public/moments/` (see below).

**Look:** the Monsoon palette: a green-black base, deep green cards, off-white type and one accent, lime. Big heavy condensed type and tiny monospace figures (the clock, frame numbers, angles). Thin rules. No cheap gradients, no glows.

References, for qualities only (never their layouts, code, assets or text): premotio.com (the spinning card ring, blur, chromatic edges), herasymenkox.com (the loader, the live clock), labs.griflan.com (the perspective floor grid, thin rules, mono corners), dkton.at (heavy italic condensed type, warm accent, letter-by-letter light-up, the entrance).

## Cards and media

- The moments are one list in `src/content/moments.ts`: id, the poster's big line, its second line, a detail line and the chapter. Every word comes from content.md.
- A card's photo or clip is found at build time by file name: `public/moments/<id>.jpg|jpeg|png|webp|avif` for a photo, `public/moments/<id>.mp4|webm` for a clip (muted, looped, about 3 to 8 seconds, 720px wide is plenty). Add the file, rebuild, done. Without a file the card is its poster.
- The moments are also a real HTML list on the page: it is what screen readers, search and visitors without JavaScript or with reduced motion read. Each item carries the moment's `story` (the back of the card when it is opened) and, while the scene is live, a visually hidden "Read the story" button: the keyboard's way to each card.
- **The bar path** is the story's spine: a muscle-up's chest path, side on (forward and up, in metres, the bar at the origin), in `src/content/barpath.ts` with the index where each part starts (hang, pull, transition, lockout) and the hook over the bar. It is modelled, not Aswin's: replace the points with a real chest path from pose estimation of a side-on clip, set the indices, rebuild. It is drawn three ways from that one list: a thin lime ribbon over the floor, drawn as far as the reader has come (each part spans its chapter, the hook lands on the bar, one brighter grid line, where the plate drop lands); the camera's shots, which ride it; and the rep tracker in the lower left (the curve in miniature, the bar, a dot; the four parts in the body face, each one a jump). No glow, and never a figure.
- **The strobe card** (the transition chapter): a chronophotograph of a muscle-up attempt, 8 to 12 overlapping poses that spread as the chapter is read, the last in the accent. Its frames come from Aswin's own side-on clip: `npm run frames -- path/to/clip.mp4` (options `--count 8..12`, `--start`, `--end` in seconds) extracts them with ffmpeg, removes the background locally with rembg, crops them to one box, tints them to the ink and writes `public/strobe/frame-NN.webp` and `frames.json`. Needs `brew install ffmpeg` and `pipx install "rembg[cli]"`. Without frames the card strobes its own word. Never draw a figure in code, and the clip must not show a finished muscle-up.

## Sound

- Off until the visitor chooses it: at 100 the loader asks "Enter with sound" or "Enter quietly"; the equaliser in the top bar switches it any time. The choice is remembered (localStorage); a remembered "on" still waits for the first click or key, and no audio context exists before that. Nothing plays while sound is off or the tab is hidden. With reduced motion there is no loader, so sound starts off and the toggle is the way in.
- Quiet, short, felt more than heard, from the gym: the ring's whoosh follows its spin and is silent at rest; a paper tick on a card under the cursor (not touch); the flip and its landing on open, both backwards on close; the plate's thud; a chalk clap where the chest passes over the bar (found from the bar path's data); a quiet click on buttons; a soft note per tracker part, a step higher each part. One master gain, kept low, and a limiter.
- Every sound is synthesized in `src/lib/sound.ts` (Web Audio, rendered once into buffers). To use a recording, drop `public/sounds/<name>.wav|mp3|ogg|m4a|webm|flac` named after a sound in `src/content/sounds.ts` (whoosh, tick, flip, land, plate, chalk, click, phase) and rebuild: it replaces that synth at the same level. The whoosh loops, so record a few seconds of steady air.
- The equaliser only moves while something plays (it follows the output), so it is never a loop of motion on its own; with reduced motion it stays still.

## Stack

- **Astro** (static output) + **Tailwind v4** (via `@tailwindcss/vite`) + **GSAP** for all animation + **Lenis** for scrolling + **Three.js** for the ring and the grid. No React, no other runtime.
- One `gsap.ticker` loop (`src/lib/loop.ts`) drives Lenis and the scene. Never start a second `requestAnimationFrame` loop.
- 21st.dev and React Bits: references and the free `check` review only. Never use the `hairline-create` skill.

## Design rules (Hallmark, custom direction)

Hallmark is the design discipline, on a **custom** run: the concept above is the direction. Its Floor is not optional:

- Every colour and font goes through a token in `src/styles/tokens.css`. No literal colour or `font-family` anywhere else. Canvas and WebGL code reads the same tokens at runtime (`src/lib/tokens.ts`).
- Never `transition: all`. Never animate `width`, `height`, `top` or `left`.
- Mono is the material for figures only: the clock, the loader count, frame numbers and angles. Labels and captions are the body face, sentence case, untracked. Capitals only in the wordmark and in display type.
- No eyebrows, no middle-dot meta strings, no arrows glued to links, no decorative status dots, no emoji icons.
- No em or en dashes in site copy. Curly quotes and apostrophes.
- Never an invented metric, testimonial, logo wall or count. Placeholders are visible slots, never fake values.
- `overflow-x: clip` on `html` and `body`. Heroes sized in `dvh`/`svh`, never `vh`.
- Every interactive element has an instant `:focus-visible` ring.
- About 80 words on any one screen. The hero is the name, one sentence and its action, all visible at 1280 x 800.
- Anything that moves for more than 5 seconds pauses on hover and has a visible pause control ("Pause motion").
- The palette is Monsoon: green-black `#0B1310`, deep green surface and cards `#14211C`, off-white text `#ECF1EA`, sage muted text `#8FA39A`, lime accent `#C8FF2E`. The steps between (a third surface, a mid text, rules) stay in the same green hue. One accent only: no purple, blue or a second accent. The accent marks the action, the focus ring, the loader, the clock, figures and labels, the posters' labels and frame numbers, and two of the twelve posters.
- The CSS stamp (Hallmark's first lines in `src/styles/global.css`) stays current: update its fields and waivers when the design changes.

## Non-negotiables

- **All copy is real HTML** and readable with JavaScript off. Canvases are `aria-hidden`.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no spinning, no camera flights, no blur. A still ring and a normal, readable page with the moments as a list.
- **Smooth on a mid-range phone:** fewer cards (8), smaller textures, a capped pixel ratio, and everything pauses when the tab is hidden or the ring is off screen.
- **Muscle-up:** never imply Aswin can do one.
- No locations beyond "Kerala" (Kerala time, "Kerala, IN" on the clock).

## Build phases

Stop after each phase: commit, tell Aswin exactly what to try, report the FPS measured on desktop and in mobile emulation, and run the Hallmark sweep.

- [x] **Phase A:** the loader, the hero ring, the clock and the name, polished. Only this screen.
- [x] **Phase B:** the ring unrolling onto the floor grid, and the chapters.
- [x] **Phase C:** Spot me, mobile tuning, the full Hallmark audit, performance.

## Commands

```bash
npm run dev       # local dev server
npm run build     # static build into dist/
npm run preview   # serve dist/
npm run frames -- path/to/clip.mp4   # the strobe card's frames into public/strobe/
```

Hallmark sweep (with the site running; the script links every source file into one folder, because sloplint groups files by folder and would lint the layout without its stylesheet):

```bash
scripts/hallmark-lint.sh http://localhost:4321/
```

## Deploy

GitHub Pages at https://aswinpradeep.com from `aswinpradeepgit/aswin-site`, via `.github/workflows/deploy.yml`: it builds and deploys on every push to `master`, and can be run by hand (Actions tab, "Deploy to GitHub Pages", Run workflow). `astro.config.mjs` sets `site` to `https://aswinpradeep.com`, with no base path; `public/CNAME` holds `aswinpradeep.com`. In the repo settings, Pages must use "GitHub Actions" as its source.

Production shows no placeholder: facts still to come (the reels handle and its link, the follow-along link for "Start with me") live in `src/content/profile.ts`, with the real links (email, GitHub, LinkedIn), empty, and appear only once they hold a real value. A link without a real URL is left out, never `#`.

## Files

- `src/pages/index.astro`: the page. It finds each moment's media in `public/moments/` at build time.
- `src/components/`: one component per piece (Loader: the count and the sound choice, Corners: the bar, the clock, the sound toggle and the readout, Hero, Story, Moments, CardFlip: the open card, Tracker: the rep tracker, SpotMe: the close). Corners finds the recordings in `public/sounds/` at build time. The scene's canvas sits in `index.astro`, fixed behind the page.
- `src/components/Story.astro`: the intro line and the four chapters. Each screen carries `data-shot`, the camera stop it reaches as it centres; `data-light` marks the text that lights letter by letter.
- `src/content/moments.ts`: the cards.
- `src/content/barpath.ts`: the bar path's points.
- `src/content/sounds.ts`: the sounds' names, and what each one is for.
- `src/content/profile.ts`: the real links, and the facts still to come (empty until real: nothing that needs them shows).
- `src/lib/`: client modules: `loop.ts` (the one ticker), `motion.ts` (reduced motion and the pause control), `tokens.ts` (tokens at runtime), `clock.ts`, `loader.ts`, `ring/` (the Three.js scene: the ring, the floor, the unroll, their shaders and the poster painter), `story/path.ts` (the floor layout of each chapter's cards, the bar path's place and the bar, and the camera shots), `barpath.ts` (the bar path smoothed and measured, and how far each scroll stop draws it), `tracker.ts` (the rep tracker), `sound.ts` (the sound layer: the synths, the limiter, the recordings that replace them), `light.ts` (the letter light-up), `flip.ts` (the card flip: a card's exact pose from the scene to the centre, the dialog's focus), `main.ts` (boot, the scroll-driven path, the plate drop's trigger and the strobe's spread). In `ring/`: `spine.ts` (the bar path's ribbon), `strobe.ts` (the strobe card), and the kinetic name lives in the name's shader and `Ring.kineticName`.
- `scripts/frames.mjs`: the strobe card's frames from a clip (`npm run frames`).
- `src/styles/tokens.css`: every colour, font, size, space and easing. `global.css` imports it and carries the Hallmark stamp.
- `public/fonts/`: Archivo (wdth 62 to 125, wght 100 to 900, roman and italic) and JetBrains Mono, Latin only, self-hosted, OFL.
- `.hallmark/`: Hallmark's pre-flight cache and build log.
