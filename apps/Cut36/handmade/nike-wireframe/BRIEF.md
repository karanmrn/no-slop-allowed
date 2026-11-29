# NIKE / wireframe — motion brief

**Format.** 1080x1920 (9:16), 60 fps, 15.0 s, silent picture for a 120 BPM score (beat 0.5 s, bar 2.0 s).
**Engine.** `handmade/engine` (Skia canvas in Node). Real 3D in code: `wire.mjs` (camera, depth buffer,
hidden-line strokes, bloom, captions) and `shoe.mjs` (the shoe as curves and cross-sections).
**Story in one line.** A point draws a line; the line learns to bend, becomes a shoe, takes a hit and gives
it back, keeps going, and pours itself into one stroke: the Swoosh.

## Style reference

`references/reels/DgH4GAaqd91.mp4` (@ryan_bro0ks, 38.9 s, 720x1280, 30 fps). Measured on full-resolution
frames (values converted to this film's 1080-wide frame, factor 1.5):

| What | Reference | This film |
| --- | --- | --- |
| Ground | pure black, RGB 0,0,0; 20 to 40 dim specks per frame (luma 20 to 60, about 1 px) | same; specks slide with camera rotation |
| Main stroke | pure white, 2.3 px at 720 wide = 3.4 px | 3.4 px, white |
| Secondary stroke (grids, meshes, construction) | 1.5 px at 65 % = 2.2 px | 1.8 px at 46 to 74 % (two weights in all, as the reference) |
| Glow round a stroke | 23 % of white beside the core, 15 % at 6 px, 10 % at 9 px, 4 % at 15 px, 1 % at 30 px | three blurs of the line art added back: sigma 4, 9 and 21 px at gains 0.5, 0.5, 0.52 |
| Focal point | solid white disc, 5 to 9 px radius at 720 (8 to 13 px), a thin ring at about 2.4 radii when it lands, much stronger bloom than any line | 10 px disc of near-constant size, a faint halo, a ring that opens on every hit |
| Hidden lines | boxy objects are drawn solid (back edges removed); round meshes show through faintly | depth buffer; hidden contours vanish, hidden mesh falls to 5 % |
| Depth | far side of an object visibly dimmer | luminance ramps to 55 % across the object's depth |
| Object size | 47 to 75 % of frame width, centre at 0.41 to 0.50 of frame height | 57 to 65 %, centre at 0.44 |
| Caption face | geometric sans (Poppins Regular), lowercase, white, no glow | Montserrat Medium (closest face on this machine) |
| Caption size | x-height 16.5 px at 720 = 25 px; ascender 34 px | 47 px, x-height 25 px |
| Caption place | centred, baseline at 0.803 of frame height | baseline y = 1542 |
| Caption motion | the phrase is laid out centred from the start; each word resolves in place from a dim blur in about 0.15 s; the phrase leaves in a blur, first word first, as the next begins | same: 0.17 s in, 0.17 s out |
| Shot length | 1.5 to 3.5 s per object, most about 2.2 s; one object and one change each | 1.5 to 2.5 s per shot |
| Transitions | no cuts: one continuous camera, objects leave and arrive in a motion-blurred whip, the glowing point travels between them | no cuts: one object throughout; camera moves and the point carry every change; real motion blur (sub-frame accumulation) |
| Rhythm | narration-led, no beat grid (tempo read is ambiguous: 89.5 / 153.5) | 120 BPM grid as briefed |

Rules taken from it:

1. A small family of thin strokes on black. Two weights, never more. Weight is in screen pixels and does
   not change when the camera moves in or out.
2. Glow is earned: lines carry a faint halo, the point carries the light. Hits make the bloom jump, then decay.
3. One object, one geometric change per shot. The object must read before the next change starts.
4. Negative space is the composition: the object sits above centre, the caption sits low, nothing else.
5. Captions are quiet: small, lowercase, word by word, no glow.

## Beats (absolute seconds)

| # | Time | What happens | Caption (word times) |
| --- | --- | --- | --- |
| 1 | 0.0 to 1.5 | A point appears, leans back, draws one line left to right (0.5 to 1.0). | it starts as a line. (0.25, 0.5, 0.625, 0.75, 0.875) |
| 2 | 1.5 to 3.5 | The line bends, a true length-preserving curl, and closes into the sole's outline on 2.5. On 3.0 the outline rises into a wireframe midsole. | then it learns to bend. (1.5, 1.75, 2.0, 2.25, 2.5) |
| 3 | 3.5 to 6.0 | The upper grows rib by rib from the point outward (3.5 to 4.5); tongue, Swoosh; the point laces it (4.5 to 5.4), knots, and the shoe pulls tight on 5.5: the construction struts of the midsole give way to one sculpt line. | rib by rib, (3.5, 3.64, 3.78) / it pulls itself together. (4.5, 4.75, 5.0, 5.5) |
| 4 | 6.0 to 8.5 | Camera drops to the heel. The point becomes the Air unit. The shoe lifts, comes down heel first on 7.0: the unit flattens, the ground answers in rings. On 7.5 the unit springs and throws the shoe forward. | it takes the hit. (6.25, 6.5, 6.75, 7.0) / and gives it back. (7.5, 7.75, 7.875, 8.0) |
| 5 | 8.5 to 10.7 | The run: heel strikes on 8.5, 9.0, 9.5, 10.0, 10.5. The ground is a belt of lines that fades before the frame edge; a low, dim wireframe city slides past behind it. | so you keep going. (8.75, 9.0, 9.25, 9.5) |
| 6 | 10.7 to 12.0 | The last toe-off does not come down. The camera orbits round the toe to the far side; the mesh squeezes, toe first, into its own side profile: the Swoosh, locked on 12.0. | (none) |
| 7 | 12.0 to 15.0 | The point rides the stroke (12.08 to 12.55): along the top edge, round the hook, and lets go at its lowest point. It lands on each word as the word appears. Each hop is three quarters of the last (13.0, 13.5, 13.875); on 14.125 it comes to rest as the full stop. | just do it. (13.0, 13.5, 13.875, stop 14.125) |

## Motion rules

1. **The point leads.** Nothing appears that the point has not touched or caused: it draws the line, closes
   the outline, raises the first rib, laces, becomes the air, rings on every strike, and ends as punctuation.
2. **Bends are honest.** The line never changes length while it curls; the sole flexes at the ball; the Air
   chamber takes all of the compression and everything above rides down with it.
3. **Anticipation, hit, settle.** The point leans back before it draws; the shoe hangs before it drops; the
   unit squashes a little more before it releases. Every hit rings on for 0.3 to 0.5 s as a damped spring.
4. **The camera is the cut.** Scale and angle change only on eased, motion-blurred moves; while something is
   being read the camera only drifts.
5. **Same pixels at every scale.** Stroke weights are fixed in screen space; when the shoe is small the mesh
   dims so the white does not clump.

## Staging and camera

Perspective camera, focal length 2600 px (40 degrees vertical). Target projects to (540, 845).
Shot 1 and 2: looking down 54 degrees at the ground plane, the camera fits the line then dollies in as it
curls. Shot 3: three-quarter front, 28 degrees up, 24 degrees down. Shot 4: low side view on the heel,
5 degrees down, close enough that the Air window is a third of the frame. Shot 5: side, 9 degrees round,
9 degrees down, following the foot at 72 % so the ground does the moving. Shot 6: a 180 degree orbit round the toe to a flat side view.
Shot 7: locked off.

## Palette

Black #000000. White #FFFFFF. Greys only as dimmer white (44 to 80 %). No colour.
