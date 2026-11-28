# INK RUN — timing sheet for the composer

1920×1080, 60 fps, 15.000 s (900 frames). Grid: **120 BPM**, beat = 0.500 s, bar = 2.000 s, eighth = 0.250 s.
All times are absolute seconds from frame 0; frame = round(t × 60). The source of truth is `T` in `film.mjs`.

The reference's own score reads ≈127.5 BPM, but its picture events sit on half-second marks
(2.0, 3.5, 7.5, 9.0, 9.5, 11.5, 13.0), so the picture here is locked to 120 BPM.

## Hits (things that want a sound exactly on the frame)

| time | frame | beat | event | weight |
|---|---|---|---|---|
| 0.000 | 0 | 1.1 | drop is falling (already in frame); air, a held breath | soft |
| 0.250 | 15 | 1.1+ | **drop lands**: blot blooms, spatter flies | hard, wet |
| 0.750 | 45 | 1.2+ | vermilion drop lands on the blot's edge | small, bright |
| 1.000 | 60 | 1.3 | the blot is drawn out into strokes (figure writes on to 1.43) | brush drag |
| 1.420 | 85 | — | "set": hips rise, a beat of stillness to 1.50 | silence |
| 1.500 | 90 | 1.4 | **the gun**: he leaves the blocks, ink kicks back | hard |
| 1.750 | 105 | 1.4+ | first foot strike · 走 starts to be written (7 strokes, done 2.10) | strike |
| 2.000 … | 120 … | 2.1 … | **foot strikes every 0.250 s** from 1.750 to 7.250 (near foot on .25/.75, far foot on .00/.50) | strikes |
| 2.020 | 121 | — | `R U N` fades in (to 2.30) | — |
| 2.920 | 175 | — | wash front starts to open from the runner | swell in |
| 3.000 | 180 | 2.3 | **paper → indigo** (front about a third open; closed by 3.16) | whoosh, low |
| 3.500 | 210 | 2.4 | 風 starts to be written (9 strokes, done 3.86) | brush |
| 3.780 | 227 | — | `W I N D` fades in; label gone by 5.25 | — |
| 5.000 | 300 | 3.3 | the wind hardens: gale streaks build to 5.60 | riser |
| 5.750 | 345 | 3.4+ | **whip push-in** to the close-up (settles 5.93) | whip |
| 5.93–6.50 | 356–390 | — | close-up, wind breaking over him | sustained roar |
| 6.500 | 390 | 4.1+ | whip back out (settles 6.63) | whip |
| 6.750 | 405 | 4.2+ | the climb starts: indigo falls away, cloud deck comes down | lift |
| 7.500 | 450 | 4.4 | **the gate** settles in frame | chord / gong |
| 7.750 | 465 | 4.4+ | tag `THE VICTORY GATE` writes on (0.5 s); off by 8.60 | tick |
| 8.200 | 492 | — | light starts to gather in the gate | shimmer in |
| 8.500 | 510 | 5.2 | **chest through the tape** (tape gives for 0.07 s, snaps at 8.57) | snap |
| 8.640 | 518 | — | he turns to gold; camera pushing in since 8.42 | rising |
| 8.833 | 530 | — | duotone frames (gold/black) for 5 frames | suck out |
| 8.917 | 535 | — | **white flash** (2 frames), decays to 9.16 | impact |
| 9.000 | 540 | 5.3 | gold leaf, god-rays, the leap in silhouette, wings open to 9.40 | big, bright |
| 9.450 | 567 | — | navy wash front opens from the centre | swell in |
| 9.500 | 570 | 5.4 | **gold → navy storm** (closed by 9.69) | low boom |
| 9.580 | 575 | — | 勝 starts to be written in gold leaf (12 strokes, done 10.02) | heavy brush |
| 9.833 | 590 | — | lightning 1 (right), 0.30 s | crack |
| 9.860 | 592 | — | `V I C T O R Y` fades in (to 10.20) | — |
| 10.333 | 620 | — | lightning 2 (through the kanji), 0.32 s | crack |
| 10.667 | 640 | 6.2+ | **whip pan** right (to 11.08) | whip |
| 11.083 | 665 | — | **lightning frame**: whole frame pale for 2 frames, decays to 11.24 | crack, biggest |
| 11.167 | 670 | — | close-up; small bolts at 11.20 and 11.36 | — |
| 11.500 | 690 | 6.4 | **navy → paper** washes in from the left (done 11.83) | air, hush |
| 12.000 | 720 | 7.1 | **the stroke begins**: hook 12.00–12.20, sweep 12.20–12.60 | one brush drag |
| 12.100 | 726 | — | column 勝 (to 12.55), then 利 (12.50–12.90) | brush ticks |
| 12.600 | 756 | — | stroke lifts off: flick, droplets (land by 12.78) | flick |
| 12.950 | 777 | — | caption `NIKE · GODDESS OF VICTORY` fades in (to 13.30) | — |
| 13.000 | 780 | 7.3 | **seal stamps** (ナイキ印), settles in 0.10 s | stamp, dry thud |
| 13.333 | 800 | — | `JUST DO IT.` fades in letter by letter (to 13.70) | — |
| 13.70–15.00 | 822–900 | — | hold: gold flakes drift, ink dries, slow push-in | ring out |

## Continuous layers

- **Foot strikes**: 1.750 + n × 0.250 for n = 0…22 (last 7.250). On paper each leaves a dab and spatter; on
  indigo each rings the surface. Good home for a dry percussive tick; they stop being visible as strikes
  after 7.0 (the cloud deck).
- **Run speed**: constant from 2.10. Lean increases with the gale 5.0–6.6.
- **Text on screen** (readable, fully drawn): 走 RUN 2.30–2.90 · 風 WIND 4.06–5.05 · THE VICTORY GATE
  8.25–8.45 · 勝 VICTORY 10.20–10.67 · final card complete from 13.70.

## Structure in bars (4/4 at 120)

| bar | seconds | world |
|---|---|---|
| 1 | 0–2 | paper: drop, blot, the start |
| 2 | 2–4 | RUN → wash at 3.0 → WIND |
| 3 | 4–6 | wind, gale, close-up |
| 4 | 6–8 | climb through cloud, the gate |
| 5 | 8–10 | tape, flash, gold leaf, storm |
| 6 | 10–12 | VICTORY, whip, lightning, paper |
| 7 | 12–14 | the stroke, column, seal, line |
| 8 (half) | 14–15 | hold |
