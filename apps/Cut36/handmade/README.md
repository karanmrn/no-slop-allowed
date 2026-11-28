# handmade — films drawn and animated in code

Frame-exact motion graphics on a Skia canvas in Node. No browser, no video model, no stock assets: every
frame is a pure function of time, so a 15 s 1080p60 film renders in about a minute on a laptop and any
moment can be inspected as a still. This is the route the saved references use ("animation by code") and
it is what the Cut36 harness adopts for its motion-graphics playbooks.

## Layout

    engine/core.mjs     maths, easing (E.*), seg/lerp/clamp, shake, seeded rng, layer/cached, runCuts
    engine/gfx.mjs      PAL, FONT, type/layout/fitSize/capMetrics/ringType, bg, checker, halftone,
                        stampRing, barcode, micro, brackets, cross, makeShards/drawShards, speedLines,
                        grain, flash, rgbSplit, swoosh
    engine/render.mjs   CLI renderer (video, contact sheet, still)
    fonts/              Montserrat (OFL). Inter and JetBrains Mono are picked up from the system.
    tools/onsets.mjs    onset + tempo read of any audio/video file (to lock picture to sound)
    audio/              offline synth for scores (see its header)
    nike/               the reference-matched Nike film: character.mjs, figures.mjs, film.mjs
    out/                renders and review sheets

## A film module

```js
import { E, seg, lerp, runCuts } from '../engine/core.mjs';
import { PAL, FONT, type, bg, grain } from '../engine/gfx.mjs';
const CUTS = [{ name: 'open', at: 0, draw(ctx, lt, env, cut) { /* lt = seconds since this cut began */ } }, ...];
export default { width: 1920, height: 1080, fps: 60, duration: 15,
  draw(ctx, t, env) { runCuts(CUTS, ctx, t, env); grain(ctx, env); } };
```

`draw` must be a pure function of `t` (no state carried between frames): the renderer jumps around in time.
Films draw in their own pixel space; previews are scaled by the renderer.

## Rendering (always through the lock; the machine is small)

    flock .tools/heavy.lock node handmade/engine/render.mjs <film.mjs> --sheet out.jpg --from 2 --to 4 --every 0.0834 --cols 8 --cell 290
    flock .tools/heavy.lock node handmade/engine/render.mjs <film.mjs> --sheet out.jpg --times 0.5,1.2,3.3 --cols 3 --cell 640
    flock .tools/heavy.lock node handmade/engine/render.mjs <film.mjs> --still out.jpg --at 3.62
    flock .tools/heavy.lock node handmade/engine/render.mjs <film.mjs> --out film.mp4 [--audio score.wav] [--crf 18]

Sheets are the review tool: a 24-frame sheet of one second shows every third frame.

## How a film gets made here

1. **Reference first.** Break the reference into dense frame sheets; write down its cut times, palette
   (sample the pixels), type, and what moves on which beat. If a generation prompt exists, recover it.
2. **Motion brief, not a prompt.** Format, engine, one-line story, beats with timestamps, 3 to 5 motion
   rules, staging and camera, style and palette.
3. **Build the hardest thing first** (here: the character), judge it on stills against the reference,
   and fix proportions before anything moves.
4. **Block every cut**, then review on frames in three passes, one kind of note at a time:
   weight (nothing starts or stops dead; anticipation, squash, settle), overlap (stagger entrances by
   about 40 ms; small parts settle after the body), staging (one focal point; no dead frames; holds
   still breathe).
5. **Lock to sound.** Picture and score share one timing sheet; every hit has an onset on its frame.
6. **An independent art director** compares matched frames of reference and render and returns ranked,
   concrete fixes. Repeat until nothing reads as off.

## Conventions

- **Fill the frame.** The first pass of the Nike film had type and figures at 55 to 70 % of the reference's size
  and read as timid. Measure cap heights and figure heights on the reference and match them; a four-letter word in
  a wide face needs a horizontal scale (`hs`) or the condensed face (`FONT.cond`) to stand 570 px tall.
- **Hits are hard swaps, never veils.** A white overlay at 40 % lifts every black to grey and reads as a fade.
  Land a hit with a colour swap at full density (the arriving letter is pink for three frames), a two-frame
  negative, a shake, squash and debris. Keep white for a deliberate white-out.
- **Character on twos, camera on ones.** Poses and positions step at 30 a second (`on2`) under a 60 fps camera;
  that is where the cel-animation texture comes from.
- **One timing sheet.** A film exports `TIMING`; its score keeps the same numbers in `HITS`. Retime both together
  and run `handmade/tools/check.mjs <film.mp4> --hits <score.mjs>`.

- Easing: `E.outExpo` for slams and snaps, `E.outBack` for pops with overshoot, `E.inExpo` for whip-outs,
  `E.inOutQuad` for camera drift. Nothing linear except constant-speed wipes.
- Impacts get: 1 to 3 frames of white `flash`, a decaying `shake`, squash on the thing hit, debris or dust.
- Type slams enter at 120 to 155 % and settle in 6 to 7 frames.
- Held poses use a small "alive" offset (weight shift, hem, strings, hair) so no frame is frozen.
- Line weight is specified in screen pixels (about 2.6 px at 1080p) and converted per figure scale.
