# aswinpradeep.com

Aswin Pradeep's personal site. The facts live in [content.md](content.md): never add a fact, number, date or testimonial that isn't there.

## Concept: Progressive Overload

The site gets heavier as the story goes on, the way training does. It should feel alive: a pulse, body heat and weight.

1. **Weight as typography.** One variable font, Roboto Flex (wght 100 to 1000, wdth 25 to 151, opsz, GRAD, YTUC). Chapter 1 is the thinnest weight with the most empty space. Each chapter adds load. Lockout is the heaviest and densest.
2. **Flex.** Big headlines react to the cursor. Letters near the pointer swell in weight, like a muscle flexing, then relax. On touch, a tap flexes the word. The hero name ASWIN is the first thing people play with.
3. **Body heat.** A full-screen WebGL background that looks like a thermal camera, kept restrained: near-black and warm tones, never a rainbow. The cursor leaves heat trails that slowly cool, and flexed letters heat the field behind them. The page warms chapter by chapter: coldest at Dead hang, hottest at Lockout.
4. **Pulse.** A thin, live heartbeat line across the top, in place of a progress bar. Its rhythm speeds up deeper into the story: resting at the top, peaking at the transition, recovering at Spot me. Clicking it jumps between chapters.
5. **The hard part.** In the Transition chapter, scrolling gets noticeably heavier (Lenis smoothing changes), the heartbeat peaks and the headline strains: its letters stretch on the width axis, as if under load. When you push through, it releases: the type snaps to full weight, the heat flares and scrolling goes light again. It should be felt, but subtle enough not to annoy.
6. **Scroll velocity.** Fast scrolling stretches and skews type slightly. It springs back with a damped, physical feel. Nothing floaty.
7. **Alive in real time.** A small Kerala-time (IST) clock with a line like "probably training" or "probably coding", from an easy-to-edit placeholder schedule. No locations.

### The load ladder

Display type moves up this ladder. Body copy stays readable at every step (400 to 500 weight, 16px or larger).

| Stage | Display wght | Display wdth | Density | Heat | Pulse |
| --- | --- | --- | --- | --- | --- |
| Hero, at rest | 100, flexes toward 1000 | 100 | open | cold, resting | resting |
| 01 Dead hang | 100 | 100 | the most empty space | coldest | resting |
| 02 The pull | 340 | 100 | open | cool | rising |
| 03 The transition | 560, strains to wdth 151, then snaps to 900 | 100 to 151 | tightening | warm, flares on release | peak |
| 04 Lockout | 1000 | 112 | the densest | hottest | high |
| 05 Spot me | 700 | 100 | settling | warm | recovering |

All of these values live as tokens in `src/styles/tokens.css` and in `src/lib/chapters.ts`. Change them there, never inline.

## Stack

- **Astro** (static output) + **Tailwind v4** (via `@tailwindcss/vite`) + **GSAP** for all animation + **Lenis** for scrolling + **OGL** for the background shader only. No React, no other runtime.
- One `gsap.ticker` loop drives everything per frame: Lenis, the shader, the pulse and the flex. Never start a second `requestAnimationFrame` loop.
- 21st.dev: search, reference and the free `check` review only (component code pulls are not available). React Bits and Hairline only where a piece clearly beats writing it here. Never use the `hairline-create` skill.

## Design rules (Hallmark, custom direction)

Hallmark is the lead design discipline. This is a **custom** run: the concept above is the direction, and no catalog theme applies. Its Floor is not optional:

- Every colour and font goes through a token in `src/styles/tokens.css`. No literal colour or `font-family` anywhere else.
- Never `transition: all`. Never animate `width`, `height`, `top` or `left`. Type flexes through `font-variation-settings` and transforms only.
- No eyebrows, no tracked capitals or small caps on labels, no middle-dot meta strings, no arrows glued to links, no decorative status dots, no emoji icons.
- No em or en dashes in site copy. Curly quotes and apostrophes.
- Never an invented metric, testimonial, logo wall or count. Placeholders are visible slots, never fake values.
- `overflow-x: clip` on `html` and `body`. Heroes sized in `dvh`/`svh`, never `vh`.
- Every interactive element has an instant `:focus-visible` ring.
- About 80 words on any one screen. The hero is the name, one sentence and its actions, all visible at 1280 x 800.
- The CSS stamp (Hallmark's first lines in `src/styles/global.css`) stays current: update its fields and waivers when the design changes.
- The palette is the thermal ramp only: near-black, oxblood, ember, burnt orange. No purple, blue or green anywhere, and never a rainbow ramp.

## Non-negotiables

- **All copy is real HTML** and readable with JavaScript off. Canvases are `aria-hidden`. Split-letter headlines carry the real text for screen readers.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no velocity effects, no heavy scroll, a static warm background (no simulation), and type set at each chapter's final weight. The pulse line holds still.
- **Smooth on a mid-range phone:** lower shader resolution on mobile, cap the pixel ratio, pause everything when the tab is hidden or the canvas is off screen.
- **Contrast over the heat:** the field's brightest colour is capped so body ink keeps 4.5:1 and display ink keeps 3:1 everywhere. Check this whenever the ramp changes.
- **Muscle-up:** never imply Aswin can do one.
- No locations beyond "Kerala time".

## Build phases

Stop after each phase: commit, tell Aswin exactly what to try, report the FPS measured on desktop and in mobile emulation, and run the Hallmark sweep.

- [x] **Phase A:** scaffold, the hero, the pulse line and the body-heat background, polished. No other chapters.
- [ ] **Phase B:** chapters 1 and 2 with the weight progression.
- [ ] **Phase C:** the hard part (chapter 3).
- [ ] **Phase D:** Lockout, Spot me, the IST clock, mobile tuning, the full Hallmark audit, performance.

## Commands

```bash
npm run dev       # local dev server
npm run build     # static build into dist/
npm run preview   # serve dist/
```

Hallmark sweep (with the site running; the script links every source file into one folder, because sloplint groups files by folder and would lint the layout without its stylesheet):

```bash
scripts/hallmark-lint.sh http://localhost:4321/
```

## Deploy

GitHub Pages from `aswinpradeepgit/aswin-site`, via `.github/workflows/deploy.yml`. It runs **only** when triggered by hand (Actions tab, "Deploy to GitHub Pages", Run workflow). `public/CNAME` holds `aswinpradeep.com`. In the repo settings, Pages must use "GitHub Actions" as its source.

## Files

- `src/pages/index.astro`: the page.
- `src/components/`: one component per piece (Hero, Pulse, HeatField).
- `src/lib/`: client modules: `loop.ts` (the one ticker), `beat.ts` (the shared heartbeat clock), `heat/` (the OGL simulation), `flex.ts` (the cursor flex), `pulse.ts`, `chapters.ts` (the load ladder).
- `src/styles/tokens.css`: every colour, font, size, space and easing. `global.css` imports it and carries the Hallmark stamp.
- `.hallmark/`: Hallmark's pre-flight cache and build log.
