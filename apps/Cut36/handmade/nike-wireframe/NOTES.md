# NIKE / wireframe — notes and self-critique

Film: `handmade/out/nike-wireframe-v1-silent.mp4` (1080x1920, 60 fps, 15.000 s, 900 frames).
Source: `film.mjs` (timeline), `shoe.mjs` (the model), `wire.mjs` (renderer), `shoe-test.mjs` (turnaround).

    flock .tools/heavy.lock node handmade/engine/render.mjs handmade/nike-wireframe/film.mjs --out handmade/out/nike-wireframe-v1-silent.mp4
    flock .tools/heavy.lock node handmade/engine/render.mjs handmade/nike-wireframe/film.mjs --sheet out.jpg --from 6.6 --to 7.9 --every 0.0334 --cols 10 --cell 216
    flock .tools/heavy.lock node handmade/engine/render.mjs handmade/nike-wireframe/shoe-test.mjs --sheet out.jpg --times 0,1,2,3,4,5,6,7 --cols 4 --cell 540

A full render takes about two and a half minutes. Sheets cap motion blur at 8 sub-frames, stills and
video use up to 22, so a fast frame on a sheet shows stepping that the film does not have.

## How it is built

- **Real 3D, no assets.** The shoe is 144 named polylines generated from a plan outline of the sole, height
  profiles, and one cross-section function for the upper (a superellipse arch from the feather line to the
  crown, cut open along the collar and throat). A triangle skin of the same surfaces is rasterised into a
  half-resolution depth buffer each frame; every stroke is tested against it, so hidden contours vanish and hidden mesh drops to 5 %.
- **One renderer for everything.** Lines are batched by width and grey level and stroked with `lighten`
  compositing, so joins and crossings never add up. Bloom is three blurred copies of the line art added back.
- **Motion blur is real.** A frame is the average of up to 22 sub-frames across a 150 degree shutter; the
  count is chosen per frame from how far a handful of probe points travel.
- **Deformation is physical in intent.** The first line bends by scaling its curvature (no segment changes
  length). The sole flexes with a bend deformer at the ball. All of the heel compression happens inside the
  band of the Air chamber, and the chamber is what lights up.
- **The collapse is a shape tween.** Every point of the shoe knows where it sits in the side silhouette
  (heel to toe, ground to top line); the Swoosh is treated as a ribbon between its under edge and its top
  edge, both running tail to hook. Heel goes to the tail, toe curls into the hook.

## Review passes (what each one changed)

1. **Blocking.** First pass had the shoe leaving the top of frame in the heel close-up (camera now follows
   60 % of the lift), a city of tall isolated cubes that out-weighed the shoe, outgoing and incoming
   captions colliding (phrases now clear before the next begins), and a point that fell through the Swoosh
   after rolling to the hook (it now rides the outline round the hook and lets go at the lowest point,
   moving the way the words read).
2. **Weight.** Point leans back before drawing; closing ends rebound; extrusion overshoots; the shoe hangs
   0.25 s before the drop; the Air unit squashes a little more before release and rings past rest height; the
   frame itself kicks 16 px on the heel strike and 4.5 px on each run strike; the collapse breathes out
   before it is pulled in and arrives with speed exactly on 12.0.
3. **Overlap.** Struts and deck lines arrive heel to toe 20 ms apart after the extrusion; ribs sweep outward
   from the point; laces, bow and tongue ring 35 to 70 ms behind every impact; ripples leave 70 ms apart;
   the forefoot slap has its own small ring at 7.24.
4. **Staging.** The mesh dims when the shoe is small so white does not clump; the point shrinks while it
   is inside the Air unit; in the run the camera follows the foot at 72 % so the shoe stays sharp and the
   ground does the moving; nothing is ever frozen (camera drift, point breathing, specks sliding).
5. **Style match.** Captions were 30 % too heavy against the reference (Montserrat Medium stem 5.1 px against
   3.9 px); each word is now drawn once and its edge eaten back 0.6 px. Side by side:
   `handmade/out/nike-wireframe-sidebyside.jpg`.
6. **Independent art director, first pass** (a fresh agent given only frames of reference and film). Verdict:
   rendering close, the shoe's drawing and the run shot gave it away. Acted on:
   - the midsole read as a cupsole "brick" wall: the vertical struts now belong to the build only and give
     way, on the cinch, to one sculpt line that carries the wedge; rocker lengthened, heel flare widened;
   - a cap seam with radial ribs on the toe is a shell toe, another brand's signature: both removed, toe
     tapered, a short bumper line instead;
   - over half the lines were grid: ribs halved (13 to 7 a side), the mesh is knocked out of the Swoosh so
     it is an empty shape, hidden contours are fully culled (a ghost of the far-side Swoosh used to show
     through as a double), three stroke tiers became two, laces went up to contour weight;
   - Swoosh moved back and lower so its hook no longer climbs the eyestay; collar's low point raised 8 mm;
     tongue given an underside; heel counter moved behind the Swoosh tail;
   - Air window from 4.2:1 to 3.4:1 with three visible pillars, compression reduced so it never reads as a slot;
   - close-up reframed so the Swoosh clears the frame edge, the far rail no longer runs through the Air
     window, ground lines dimmed and faded before the frame edge;
   - run: camera levelled (the belt used to slope down in the direction of travel), belt and city fade
     before the frame edge so there is no horizon, city made low, thin and 16 % bright, shutter shortened
     and sub-frames raised from 14 to 22;
   - the point is a steadier, crisper disc that no longer blooms into a blob on every hit;
   - the last three bounces were equal ("karaoke"): each hop is now three quarters of the one before
     (0.5, 0.375, 0.25 s, so heights 100 / 56 / 25 %), the full stop lands at 14.125 and holds 0.875 s.

## What still reads as off (honest list)

Ranked by how likely a viewer is to notice.

1. **The caption face is not the reference's.** The reference is Poppins Regular; this machine has no
   Poppins and the brief forbids installs, so captions are Montserrat Medium with the stems thinned to the
   reference's weight (3.9 px). Size, position, tracking and behaviour are matched, but the letterforms are
   wider and the `j`, `g` and `t` differ. Dropping `Poppins-Regular.ttf` into `handmade/fonts/` and setting
   `CAP.family = 'Poppins Regular'`, `CAP.erode = 0`, `CAP.tracking = 0` in `wire.mjs` closes this.
2. **Captions are lowercase because the brief says so; the reference uses sentence case** ("You can write",
   "Overlapping keyframes."). If one-to-one with the reference outranks the brief, capitalise the first word
   of each phrase in `PHRASES`.
3. **The run is the busiest shot.** Shoe, belt and city are three things where the reference always shows
   one. The city is at 16 % and the belt fades before the frame edge, but it is still the least
   reference-like frame in the film. Deleting the `CITY` loop in `worldLines` is a one-line change if the
   owner prefers the purer version.
4. **The run is fast.** One stride is 0.5 s (30 frames) so that every heel strike can sit on a beat. The
   poses are right frame by frame (`handmade/out/nike-wireframe-run-frames.jpg`) but at speed the swing is
   mostly a blur. A half-time run (strikes on 8.5, 9.5, 10.5) would read better and hit less.
5. **The heel close-up crops the shoe.** From 6.5 to 7.6 the forefoot leaves the right edge. The reference
   crops objects only in its two extreme close-ups. It is deliberate here (the Air window needs to be a third
   of the frame to read) but it is the one shot where the object does not sit in negative space.
6. **The shoe is nobody's shoe.** It reads as a Nike running shoe (rocker, sculpted midsole, visible Air,
   Swoosh, collar and tongue) but it is not a named model, and from the pure side the bow is a small tangle.
7. **Six frames of tangle at the start of the collapse.** When the mesh lets go (11.35 to 11.5) hidden-line
   removal is switched off while the camera is still orbiting, so near and far sides overlap. It is
   motion-blurred and brief, and the shape tween that follows is clean, but a still from there is not pretty.
8. **Hidden lines are tested at half resolution.** A hidden contour can show for 2 to 3 px past a silhouette
   before it is cut. I could not find it on stills at 1:1; it may be visible as a faint shimmer on the heel
   during the slow drift between 4.5 and 6.0.
9. **The glow was calibrated on one reference frame** (the easel at 17.5 s). The reviewer read it as slightly
   tighter and hotter than the reference; the measured profile is within 20 % at every distance I sampled.
10. **The Swoosh is the engine's path, unmodified.** The reviewer, from memory, thought the hook tip should
   sit lower than the tail tip; in the supplied path they are level. I did not change a supplied brand mark.
11. **No sound has been laid against it.** Every hit is on the 120 BPM grid by construction, but whether the
   hang before 7.0 and the riser into 12.0 feel right is only known once the score exists. The last two
   bounces (13.875, 14.125) fall on sixteenths, which at 60 fps is half a frame off the grid (8 ms).
12. **First half second.** The point sits alone at the left third of the frame before it draws. It is where
   the line starts, but as a poster frame it is the weakest composition in the film.
