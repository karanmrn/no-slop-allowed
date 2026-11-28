# HOW DOES AIR WORK? — motion brief

Format: 1080x1920 (9:16), 60 fps, 15.0 s, silent picture locked to a 120 BPM grid (beat 0.5 s, bar 2.0 s).
Engine: `handmade/engine` (Skia canvas in Node). The picture is drawn on a 270x480 pixel canvas by a small
software rasteriser in this folder (`pix.mjs`) and scaled x4 with no smoothing.
One line: a sprinter's heel lands at real speed; time slows, the sole opens, and the Nike Air unit is shown
compressing, pushing back and returning to shape; time speeds back up and the film loops.

## Style rules extracted from the references

Primary: `references/reels/DgNncIuxUZg.mp4` (drill). Checked against `references/liked/Df7FC6aR8pO.mp4`
(controller, same creator) and `references/liked/Df7WCLIhioY.mp4` (radial engine, different creator, looser match).
Research notes read: `references/research/notes-batch-3.md` section B. My frames confirm its findings (speed HUD,
numbered plaques on 2.0 s bars, one unbroken camera move, 0.25 s event grid, loop); one correction below.

1. **Pixel grid.** Measured by Fourier analysis of edge positions: the period is 2.667 px at 720 wide in every
   region (object, HUD, plaque, label). That is exactly a 270x480 canvas, 4 px per art pixel at 1080x1920.
   (The research note says "3 to 4 px at 720"; the measurement says 2.67.) Everything, including type, sits on it.
2. **Stage.** Flat deep navy (`#050D30`, darker `#020929`), no horizon. A warm brown/orange surface belongs to
   the scene prop (`#D2893E`, `#8A4D28`, `#432224`). A few 1 px orange/cream specks drift.
3. **Object rendering.** Looks like a 3D model through a pixel filter: 3 flat tones per material (light, base,
   shade), transitions in 2x2 ordered dither (25 %, checker, 75 %), white rim highlights on cut edges, and
   1 px dark outlines between parts. Silhouettes against navy carry a darker shade of their own colour, not black.
   Hero colour is one saturated body colour (their yellow `#FCDB60/#FBC31A/#DB9403`); mechanism parts take
   red (`#FC9983/#FB5748`), blue (`#A8C7FC/#6A99FB`), orange (`#F19E5E`), metal lavender greys
   (`#F7F9FD/#9AA4C2/#5B5B84/#3C3B5D/#25293B`).
4. **Cutaway.** The housing stays; a window is cut into it with a light rim, dark cavity behind, parts inside
   in accent colours. A thin cream ring expands from the part on every reveal and bar line.
5. **HUD row (y 47..76).** Left: yellow bevelled speed chip with a coloured tab, 9 px two-pixel-stroke face:
   "REAL SPEED" (maroon), "Nx SLOWER" (teal), "x2 FASTER!" (red); it blanks to a bar for 2 frames when it
   changes. Centre: dark panel with 11 rising bars, lit count = 11 - log2(slow factor), last bar gold.
   Right: yellow counter pill, 5 px two-line caption, mint LCD with ghost digits, dark icon button. A 5 px
   credit line sits under it.
6. **Plaque.** Cream box, gold three-line border, hazard-stripe end caps, heavy slab-serif capitals 12 px
   tall in navy (one key word red on the title). Numbered chapters carry a red disc with a white numeral on
   the top-left corner. On entry the plaque flashes for 2 frames without caps and with red type.
7. **Sub-chip.** Hangs from the plaque on two 1 px wires: cream with brown border and red 7 px capitals
   (title variant: red with cream capitals). It arrives one beat after the plaque.
8. **Labels.** Cream box, 1 px dark outline, coloured 3 px tab, 9 px slab capitals, a 1 px cream leader with
   a dark shadow pixel, ending in a 3x3 square on the part. They pop in one at a time, about 0.5 s apart.
9. **Motion.** Not stepped: the picture moves on every frame. What is quantised is the *event grid*: every
   reveal, label, chip change and mechanism accent lands on 0.25 s. Chapters change on 2.0 s bars; the camera
   leaves about 0.35 s before the bar and lands on it. No hard cuts.
10. **Arithmetic honesty.** The counter and the mechanism stay true to the slow-motion factor on the chip.
11. **Ending.** The end card is a physical sign in the scene (gold riveted frame, navy panel); the last
    moments return to the first frame so the reel loops.
12. **Implied sound.** 120 BPM; a tick on every chip change, a thud on each landing, a riser into each bar,
    a whoosh on camera moves, a sparkle on ring pulses.

## Subject mapping

| Reference | This film |
|---|---|
| Yellow drill | Red Nike Air runner (red upper, darker red mudguard, white Swoosh, cream midsole, navy outsole) |
| Motor behind a round window | Air unit behind a window cut in the heel of the midsole |
| MOTOR RPM counter | STEP COUNT (foot strikes actually shown; never reset across the loop except at the cut-in) |
| FORCE panel | LOAD panel (bars only, no numbers) |
| "FOLLOW" sign | Trackside sign: Swoosh and "JUST DO IT." |

Facts used, nothing else: a Nike Air unit is a tough, flexible bag of pressurised gas inside the midsole; it
compresses on impact and springs back to its original shape. No numbers or performance claims. The only
numbers on screen are the playback factor (true to the animation clock) and the count of steps shown.

## Time model (what keeps the HUD honest)

One stride clock (`stride.mjs`): phase 0 = near heel strike, one cycle = 0.5 s of real time. Screen rate =
1 / slow factor. Schedule: real speed 0-1.25; a smooth ramp down to 1/64 over 1.25-2.0 (chip reads
"SLOWING..."; the ramp's shape is solved so it contains exactly 0.21875 s of real time); 64x 2.0-6.0;
32x 6.0-10.0; 8x 10.0-10.25 and 4x 10.25-10.5 (chip reads "x2 FASTER!" across both); 2x 10.5-13.0; real
13.0-15.0. Integrating gives phase 3.000 at 4.000 s (the heel lands exactly on the bar), strikes at 10.5,
11.0, 11.5, 12.0, 12.5, 13.0, then every 0.25 s, and phase 10.000 at 15.0 s, which equals phase 0: the
loop is exact. Every chip text holds at least 0.5 s.

## Beats

| Time | Chip | Plaque / sub-chip | Picture |
|---|---|---|---|
| 0.0-1.25 | REAL SPEED | HOW DOES **AIR** WORK? / NIKE AIR, IN SLOW MOTION | Legs sprint in place, a strike every 0.25 s, sign at right |
| 1.25-2.0 | SLOWING... | TOO FAST TO SEE | Punch in on the near heel as it swings down; action slows |
| 2.0-4.0 | 64x SLOWER | 1 WHAT IS INSIDE? / A BAG OF PRESSURISED GAS | Ring opens a window in the heel; labels AIR UNIT, GAS, MIDSOLE; heel glides down |
| 4.0-6.0 | 64x SLOWER | 2 WHAT TAKES THE HIT? / THE AIR UNIT COMPRESSES | Heel lands at 4.0; unit squashes to its peak at 5.5; LOAD panel fills |
| 6.0-8.0 | x2 FASTER!, 32x SLOWER | 3 WHAT PUSHES BACK? / THE GAS INSIDE | Closest framing; gas arrows press outward on the beat; label GAS PRESSURE |
| 8.0-10.0 | 32x SLOWER | 4 DOES IT STAY FLAT? / IT SPRINGS BACK TO SHAPE | Heel unloads; unit fills its dotted ORIGINAL SHAPE outline by 9.0; heel lifts |
| 10.0-12.0 | x2 FASTER!, 2x SLOWER | STEP AFTER STEP / IT DOES NOT PACK DOWN | Pull back to the landing zone; landings at 10.5, 11.0, 11.5, 12.0 |
| 12.0-13.0 | 2x SLOWER | ALL TOGETHER | Windows close, camera returns to the wide frame |
| 13.0-15.0 | REAL SPEED | (sign) JUST DO IT. ; title returns at 14.5 | Sign lights; real-speed stride beside the Swoosh; frame 15.0 = frame 0 |

## Staging and camera

Wide frame: 0.88 px per shoe unit (shoe 93 px long), hip at x = 88, ground at y = 412, sign at x 172..270,
y 158..264 so the knee only brushes its left rail and never crosses its text. Close frames: 3.5 to 4.7 px per unit, locked to a point on
the near shoe so the hero stays put while the ground comes up to it. One focal point per bar: title, heel,
window, unit, arrows, outline, landings, sign.

## Motion rules

1. The hero never leaves frame: the camera is locked to the near heel from 2.0 to 9.55.
2. Nothing starts or stops dead: camera moves ease in and out; UI pops overshoot and settle.
3. Every text element holds at least 0.5 s; labels name the thing that is moving when they appear.
4. One accent per quarter beat at most; bar lines get a ring pulse and a bloom.
5. The unit's squash, the LOAD bars and the dotted outline are all driven by the same load curve, and that
   curve is driven by the stride clock, so the mechanism is never out of step with the HUD.
