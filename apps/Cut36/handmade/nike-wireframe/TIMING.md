# NIKE / wireframe — timing sheet for the score

Picture: `handmade/out/nike-wireframe-v1-silent.mp4`, 1080x1920, 60 fps, 15.000 s (900 frames).
Grid: 120 BPM, beat = 0.500 s, bar = 2.000 s, sixteenth = 0.125 s. Bar 1 starts at 0.000.
Every hit sits on a beat except the last two bounces, which sit on sixteenths (a sixteenth is 7.5 frames,
so those two land between two frames: the picture is within 8 ms of the grid).
All times are absolute seconds from the first frame. Frame = seconds x 60.
The same numbers live in code as `T` and `PHRASES` in `film.mjs`.

## Hits (things that land on a frame)

| Time | Frame | Bar.beat | Weight | Picture |
| --- | --- | --- | --- | --- |
| 0.000 | 0 | 1.1 | soft | The point appears and swells (settled by 0.26). A ring opens off it until 0.5. |
| 0.500 | 30 | 1.2 | soft | The point leaves (after leaning back from 0.30): the line starts to draw. |
| 1.000 | 60 | 1.3 | medium | The line is complete. Point flares, ring. |
| 1.500 | 90 | 1.4 | soft | The line starts to bend (camera starts to dolly in). |
| 2.500 | 150 | 2.2 | **hard** | The two ends meet: the outline closes. Flare, ring, the ends rebound for 0.3 s. |
| 3.000 | 180 | 2.3 | medium | The outline rises into the midsole (attack on 3.000, overshoot at 3.22, settled 3.36). |
| 3.500 | 210 | 2.4 | soft | The point climbs; the first rib rises. Ribs sweep outward until 4.5 (a run of 13 a side). |
| 4.150 to 4.700 | 249 to 282 | 3.1 | swell | The Swoosh strokes on along both sides. Tongue pops up at 4.30. |
| 4.500 | 270 | 3.2 | soft | Lacing starts (bar across the first eyelets, done by 4.62). |
| 4.772, 4.924, 5.076, 5.228 | 286, 295, 305, 314 | | ticks | The point passes an eyelet row (four crossings, 0.152 s apart). Reaches the knot at 5.38. |
| 5.500 | 330 | 3.4 | **hard** | Cinch: the bow snaps out, the upper squeezes and rings (to 6.0). Ring off the knot. The midsole's construction lines let go and one long sculpt line runs from heel to toe (5.5 to 5.92). |
| 6.000 | 360 | 4.1 | soft | Camera starts down to the heel; the shoe starts to lift; the point jumps from the knot to the heel (lands 6.50). |
| 6.300 to 6.740 | 378 to 404 | | swell | The Air window draws on, the chamber inflates. Small ring at 6.50. |
| 6.720 | 403 | | (silence) | Apex of the lift. The shoe hangs. Good place for a gap. |
| 7.000 | 420 | 4.3 | **hardest** | Heel strike. Air unit flattens, frame kicks, three rings run out across the ground (to 7.9). |
| 7.240 | 434 | | small | Forefoot slaps down. Small ring. |
| 7.410 to 7.500 | 445 to 450 | | (load) | The unit squashes a little further: anticipation. |
| 7.500 | 450 | 4.4 | **hard** | Release. The unit springs past its rest height (peak 7.63), the heel peels up, the belt starts to move. |
| 7.850 | 471 | | soft | Toe-off of the first step; camera is pulling back (7.6 to 8.3). The city rises from 7.65 to 8.5. |
| 8.000 | 480 | 5.1 | (air) | Airborne, rising to the top of the first swing (peak at 8.10). A downbeat with nothing touching the ground. |
| 8.500 | 510 | 5.2 | strike | Heel strike 1 of the run. Each strike: unit flashes, small ring on the belt, 4 px frame kick; the ground all but stops under the planted foot and rushes again on the swing. |
| 9.000 | 540 | 5.3 | strike | Heel strike 2. |
| 9.500 | 570 | 5.4 | strike | Heel strike 3. |
| 10.000 | 600 | 6.1 | strike | Heel strike 4. |
| 10.500 | 630 | 6.2 | strike | Heel strike 5, the last. |
| 10.700 | 642 | | lift | Toe-off: this time it does not come down. Ground and city fall away and fade (gone by 11.2). |
| 10.850 to 11.950 | 651 to 717 | 6.3 to 6.4 | sweep | Orbit round the toe, 180 degrees. Fastest at 11.40 (the shoe is seen from the front). |
| 11.350 to 12.000 | 681 to 720 | | riser | The mesh breathes out (to about 11.6), then is pulled into the Swoosh, toe first. Accelerates all the way. |
| 12.000 | 720 | 7.1 | **hard** | Lock: the last of the heel snaps into the tail tip. Biggest flare after the heel strike; the stroke rings to 12.4. |
| 12.080 to 12.550 | 725 to 753 | | glide | The point rides the stroke: top edge (to 12.33), up and round the hook (12.33 to 12.50), slows along the bottom. |
| 12.550 | 753 | | drop | It lets go at the lowest point of the hook and falls. |
| 13.000 | 780 | 7.3 | bounce | Lands: "just". |
| 13.500 | 810 | 7.4 | bounce | Lands: "do". |
| 13.875 | 832.5 | 7.4 + three sixteenths | bounce | Lands: "it". Each hop is three quarters as long as the one before, as a real bounce would be. |
| 14.125 | 847.5 | 8.1 + one sixteenth | **final** | Lands as the full stop and stays. Small flare. Hold to 15.000 (0.875 s). |

Run-cycle detail for foley, every strike S in 8.5, 9.0, 9.5, 10.0, 10.5: heel down at S, flat by S + 0.075,
heel starts to peel at S + 0.10, toe-off at S + 0.20, highest and furthest back at S + 0.31, passes
forward at S + 0.35 to S + 0.45.

## Captions (word on-times; each word takes 0.17 s to resolve)

| Phrase | Word times | Leaves |
| --- | --- | --- |
| it starts as a line. | 0.25, 0.50, 0.625, 0.75, 0.875 | 1.36 |
| then it learns to bend. | 1.50, 1.75, 2.00, 2.25, 2.50 | 3.30 |
| rib by rib, | 3.50, 3.64, 3.78 | 4.34 |
| it pulls itself together. | 4.50, 4.75, 5.00, 5.50 | 6.05 |
| it takes the hit. | 6.25, 6.50, 6.75, 7.00 | 7.40 |
| and gives it back. | 7.50, 7.75, 7.875, 8.00 | 8.52 |
| so you keep going. | 8.75, 9.00, 9.25, 9.50 | 10.90 |
| just do it. | 13.00, 13.50, 13.875, full stop 14.125 | stays |

## Shape of the piece

| Bars | Seconds | Energy | Note |
| --- | --- | --- | --- |
| 1 | 0 to 2 | near silence | One point, one line. Leave air. |
| 2 | 2 to 4 | building | The bend is a one-second glide into the hit on 2.5; the extrusion on 3.0 is a second, lighter hit. |
| 3 | 4 to 6 | mechanical, light | Ribs then lace ticks; everything pulls into the cinch on 5.5. |
| 4 | 6 to 8 | tension then release | Empty before 7.0. The heel strike is the heaviest sound in the film; 7.5 is its answer. |
| 5 to 6 | 8 to 10.7 | full | Five strikes on the beat. This is where the beat can simply run. |
| 6 | 10.7 to 12 | riser | No ground contact. Rise into 12.0. |
| 7 to 8 | 12 to 15 | resolved | One hit on 12.0, a glide, three light bounces that close up (13.0, 13.5, 13.875), a full stop on 14.125, then 0.875 s of nothing. |
