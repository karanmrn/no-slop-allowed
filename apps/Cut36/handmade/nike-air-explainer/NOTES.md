# HOW DOES AIR WORK? — notes and honest self-critique

Output: `handmade/out/nike-air-explainer-v1-silent.mp4` (1080x1920, 60 fps, 15.0 s, silent).
Review sheets: `handmade/out/nike-air-explainer-compare.jpg` (reference above, this film below) and the
`nike-air-explainer-*.jpg` sheets beside it.

## How it is built

- `pix.mjs`: a small software rasteriser. Vector shapes are filled without anti-aliasing into a 270x480
  buffer (pixel centres, even-odd), with tone bands, 2x2 ordered dither, 1 px outlines and "selective
  outlining" (edge pixels that face the light take a lighter colour). The buffer is scaled x4.
- `fonts.mjs`: five bitmap faces. The 12 px plaque slab was recovered glyph by glyph from the reference's own
  pixel grid (phase-locked resample of its frames) and J, the full stop and a few label letters were drawn
  to match. The HUD, sub-chip and tiny faces were redrawn from the same resample.
- `ui.mjs`: speed chip, bar meter, counter, plaque, numbered disc, sub-chip, label with leader, meter panel,
  ring pulse, impact word. Positions and sizes are the reference's, measured in its art pixels.
- `shoe.mjs`: the shoe, the heel window, the Air unit and the leg. One load field bends every shape, so the
  upper, the window, the foam and the unit can never disagree.
- `stride.mjs`: one clock. Stride phase is the integral of the playback rate; leg poses, the load on the
  unit, the dust, the step counter and the HUD all read from it.
- `scene.mjs`: track, contact shadows, the sign. `film.mjs`: camera and script.

## What was checked

- `handmade/tools/check.mjs` on the final file: h264 yuv420p, 1080x1920, 60.00 fps, 15.000 s, 900 frames,
  6.0 MB, no frozen stretch over 0.3 s, no black stretch. It reports "audio present: FAIL" because this is
  the silent cut; that is the only failing line.
- `loopcheck.mjs`: the last instant of the film against frame 0 differs in 674 of 129,600 art pixels, against
  about 12,000 for an ordinary frame step. The 674 are the events that fire on frame 0 (the counter ticks to
  15 and its LCD flashes, the landing ring and dust are born). Motion, camera and scene are continuous.
- Stride clock: phase is 3.0000 at 4.000 s and 10.0000 at 15.000 s; strikes fall on 0, 0.25 ... 1.25, 4.0,
  10.5, 11.0, 11.5, 12.0, 12.5, 13.0 and every 0.25 s after (printed from `stride.mjs`).
- Review sheets, all in `handmade/out/`: `-compare.jpg` (reference above, film below), `-A.jpg` (every
  0.25 s), `-D1..D4.jpg` (dense sheets of the punch-in, the landing, the pull-back and the return),
  `-C.jpg` (one stride, every other frame), `-P1..P3.jpg` (pixel-exact 2x stills), `-encode-*.png` (crops
  taken back out of the encoded mp4), `-ui.jpg` and `-shoe.jpg` (the kit and the hero art on their own).
  Some dense sheets predate the last shading pass; `-A`, `-P1` and `-compare` are from the final code.
- Not checked: nobody other than me has looked at it. The README's independent art director pass has not
  happened, and nothing was reviewed in motion at full speed, only on frame sheets.

## What matches the reference closely

Pixel grid (270x480), stage colour, HUD row geometry and behaviour (chip blanking on change, bar meter as
log2 of the slow factor, counter that survives the loop), plaque construction and face, sub-chip on wires,
label construction, ring pulses, bloom on reveals, 2.0 s chapter cadence with the camera leaving about
0.35 s early, no hard cuts, the end card as a physical sign in the scene, loop to the first frame.

## What still reads as off (ranked)

1. **Perspective.** Their object is a 3D model on a turntable: the camera orbits, parts slide out along
   depth, cylinders show their end faces. Mine is a side elevation: the camera can only pan and zoom, so the
   move into the sole is flatter than theirs and nothing is ever seen three-quarter. This is the largest gap
   and it is structural; closing it means modelling the shoe in 3D (the Blender route) and pixelating that.
2. **Shading.** Theirs is lit geometry, so highlights travel when the camera moves. Mine is tone bands tied
   to each shape, with selective outlining to fake a top light. Convincing in stills, a little static in motion.
3. **The runner stops at the waist.** The torso sinks into the dark in flat steps and there are no arms. It
   reads as a stage-light falloff, but a viewer who looks for the upper body will not find one.
4. **The sign is small.** Their follow plaque fills half the frame. Mine is 98x106 art pixels because a
   larger board would sit behind the knee on every stride and the line would flicker. The Swoosh is 66 px
   wide on a 270 px canvas: clear, not grand.
5. **Sign during the zoom.** The sign is a bitmap that is only pixel-exact at the wide scale; for about
   0.4 s of each camera move it is sampled at a non-integer scale and its type goes uneven. It is unlit for
   one of those two passes. The reference has the same artefact on its in-world lettering.
6. **Stride.** Four strikes a second with a short reach is quick and a little treadmill-like. It was chosen
   so every strike lands on the 0.25 s grid. The swing leg's knee still brushes the left rail of the sign.
7. **Chapter 5 framing.** To make each landing readable the camera sits on the landing zone, so for half of
   every beat the frame is mostly shin. The far shoe shows the same heel window as the near one, which is a
   cheat: we are looking at its inner side.
8. **"MIDSOLE" label.** It names a part that is not doing anything of its own while it is on screen (the
   whole shoe is moving). GAS and AIR UNIT do point at something moving.
9. **Gas dots are a picture, not a measurement.** They crowd when the bag flattens because the same dots
   share less room; their speed is not tied to pressure.
10. **Title returns half a second before the loop**, so the very last frames carry both the sign and the
    question. That is how the reference loops, but it means the film does not end on the sign alone.
11. **Far leg in the close frames.** It is dimmed almost to the stage colour, but it still drifts behind
    the plaque as a dark shape during bars 3 to 5. The reference keeps its close frames completely clean.
12. **Reveal.** Their parts slide off and fly out of frame; my window simply grows open inside a ring. It
    is the right device, with less spectacle.

## Decisions worth knowing

- **Wording.** Facts used: a tough, flexible bag of pressurised gas inside the midsole; compresses on
  impact; springs back to its original shape. "IT DOES NOT PACK DOWN" is the brief's own line for the fourth
  mechanism; on screen it is backed only by what is shown (the unit returning to its dotted outline on four
  landings in a row). If that reads as a durability claim, the quieter alternative is "BACK TO SHAPE, EVERY STEP".
- **Numbers.** The only numbers are the playback factor and the count of steps shown. The factors are true
  to the animation clock (the film's own stride takes 0.5 s per cycle at real speed), not measurements of a shoe.
  There is no "real time: N ms" chip as in the controller film, on purpose.
- **Chip text.** The reference flashes each factor for 0.5 s on the way down. To keep every text on screen
  for at least 0.5 s in a 15 s film, the way down is one "SLOWING..." chip over a smooth ramp instead.
- **Counter icon.** Their lightning bolt became a 9 px Swoosh.
- **Credit line.** Their handle under the counter became "CUT36". Remove `UI.credit` in `film.mjs` if unwanted.
- **Research note correction.** `references/research/notes-batch-3.md` gives the art pixel as "3 to 4 px at
  720 wide". Measured, it is 2.667 px (270 art pixels across), the same in the drill and controller films.

## If there is another pass

1. Model the shoe in 3D, render it through a pixel filter, and keep this HUD kit on top.
2. Give the runner a torso and arms, or commit to a framed "feet camera" with a hard matte.
3. A second, larger end sign that the camera travels to, as the reference does.
4. Sound: the timing sheet is ready; the landing at 4.00 and the sign at 13.00 are the two hits that matter.
