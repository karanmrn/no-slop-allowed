# INK RUN — notes and honest self-critique

Deliverable: `handmade/out/nike-ink-v1-silent.mp4` (1920×1080, 60 fps, 15.0 s, no audio).
Review sheets, all cut from the final file or the final code:
`handmade/out/nike-ink-sbs-{1,2,3}.jpg` (reference above, INK RUN below, matched moments),
`handmade/out/nike-ink-overview.jpg` (every 0.25 s), `handmade/out/nike-ink-dense-{1,2,3}.jpg` (12 fps, 5 s each),
`handmade/out/nike-ink-still-*.jpg` (full-resolution frames). Engine proofs from the build stage (earlier states of brush, runner, Swoosh, kanji): `nike-ink-{t0,r0,r1,s0,s1,k0,k3}.jpg`.
Superseded work sheets were moved to `.trash/nike-ink-wip/`. Full render: 324 s on this laptop (two were made).

## How it was reviewed (and the limit of that)

Everything was judged on frames: dense sheets (every 3rd frame or closer) for weight, overlap and staging,
full-resolution stills for finish, and side-by-side sheets against the reference. **It was never watched in
motion.** Anything that only shows at speed (strobing, cadence feel, how long a hold feels) is unverified
and should be the first thing a human checks.

## What changed from the brief, and why

- **Chapters sit where the reference puts them.** 走 RUN is on paper, 風 WIND on indigo, and 勝 VICTORY is
  written in gold leaf on the navy storm *after* the flash, as 龍 is in the reference; the gate shot carries
  only the small ribboned tag (`THE VICTORY GATE`, the gate's plaque reads 凱旋門 right to left).
- **The idea got one more turn.** The hero opens wings in the flash (Nike is winged), and the last stroke is
  written over his body: the hook of the Swoosh is the leaning runner, the tail is the run. His headband
  crosses the sheet and is where the seal lands. Final column 勝利, caption `NIKE · GODDESS OF VICTORY`,
  seal ナイキ印 ("Nike, seal"), `JUST DO IT.` in the reference's spaced caps beside the seal.
- **120 BPM kept.** The reference's score reads ≈127.5 BPM but its picture is on half-second marks.
- **Hero colour follows the ground**, as the reference's koi does: sumi on paper and sky, white pigment
  (with blue-grey far limbs, black hair) on indigo and navy, sepia silhouette on gold; vermilion headband
  and sash throughout.

## What still reads as off

Ranked by how much it would bother an art director.

1. **The hero is simpler than the reference's hero.** The koi and dragon are dense illustrations (scales,
   outlines, eyes, shaded fins). The runner is deliberately brushwork: about fifteen strokes on a jointed
   pose. On wide shots it reads instantly; in the two close-ups (5.9–6.5, 11.2–11.5) it is flat shapes with
   bristle streaks and one shade stroke per limb. It holds, but it does not reward a freeze-frame the way
   the dragon's head does.
2. **The run cycle is a loop.** Eight keys per leg, sinusoidal arms, identical strides; no fatigue, no
   variation, no head turn. Stance-foot slip is matched to ground speed by calculation, not by eye. The
   start (set → drive → cycle, 1.42–1.84) is three blended poses and may pop.
3. **Gate shot staging is a convention, not a space.** A side-view runner runs "into" a frontal gate by
   shrinking up the picture plane; the tape (pillar to pillar) gives for 4 frames and snaps. It may read
   as running past the gate rather than through it, and the snap is small on screen. The hero is also much
   smaller here than the koi is in the reference's gate shot.
4. **Scenery is procedural and it shows on a second look.** Cloud sea and storm clouds are built from
   five lobed clusters each (repeats are findable); karst peaks are noisy cones with streaks; the gate has
   fewer ornaments and thinner detail than the reference; gold flakes are flat tumbling squares; rays are
   blurred wedges; lightning is a jittered polyline. Palette and line weights were matched by sampling;
   richness was not fully matched.
5. **Wash fronts are spiky blots, not fluid.** The reference's fronts feather like real ink in fibre. Mine
   are a noisy outline with a blurred dark rim. Fine at 7 frames; visibly synthetic on a still.
6. **Kanji are my own stroke skeletons** (placed over Noto Serif glyphs, correct stroke order) painted
   with the brush engine. They are legible and inky, but heavy and a little stiff; hooks end blunt; a
   calligrapher would not mistake 勝 for a master's hand. The plaque and the seal use Noto type.
7. **Latin type is Noto Serif** (no Cormorant/Trajan-like face is installed). Tracking was set by eye
   against the reference. `JUST DO IT.` is therefore not in Nike's own Futura; it follows the reference's
   signature block instead, as briefed.
8. **The Swoosh.** Silhouette is the real path, exactly (the texture is clipped to it), so accuracy is
   safe. The dry-brush tail is generated along a hand-fitted centreline: the last ≈15 % breaks into fine
   hairs and could read thin at small sizes; there is no brush-entry mark at the hook tip (kept exact
   rather than expressive). The hand-off from runner to stroke is a 0.2 s fade under the hook, not a morph.
9. **Headband → seal** is a ribbon that flies across and is covered by the stamp. A conceit; nothing
   actually transforms.
10. **Motion blur only on the drop and the three camera whips** (6 and 14 shutter samples). Elsewhere the world passes at ≈54 px a
    frame on paper (the sheet itself is shutter-streaked, but footprints and spatter are not) and limbs
    are unblurred. Possible strobing on the paper run and in the gale.
11. **Paper** is close in tone to the reference (sampled) but a little less cloudy; tooth in the ink is a
    tiled fleck mask in screen space, so it does not travel with scrolling ink.
12. **Duotone frames before the flash** are a blend-mode approximation (greyer, less black than the
    reference's).
13. **Gold flakes cross the type** in the storm for a few frames (as they do in the reference); `VICTORY`
    stays readable but is not untouched.
14. **No sound.** Every hit is in `TIMING.md`, but nothing has been checked against a score.

## If there were another pass

- Give the hero a second layer of finish for the close-ups (cloth folds in the sash, a face plane, fingers)
  or cut the close-ups shorter.
- Hand-key two strides (the first and the tape) instead of looping.
- Restage the gate in three-quarter view so the tape is in the picture plane and the hero stays large.
- Replace the cluster clouds with drawn ones; add the reference's foam/spray language to the wind.
- Per-object motion blur for the world on the paper run.

## Files

- `film.mjs` — timeline (`T`), scenes, camera, the film. `blur(t)` marks shutter-sampled frames.
- `ink.mjs` — palette, noise, washi, tooth, brush (`brushPath`), blots, spatter, wash wipe.
- `runner.mjs` — pose model (`sprintPose`, `POSES`), joints, brush figure, wings, speed marks.
- `swoosh.mjs` — the mark's path, centreline and extents, dry-brush texture, write-on.
- `kanji.mjs` — stroke skeletons for 走 風 勝 利, brush and glyph renderers, spaced caps.
- `scenery.mjs` — indigo field, wind, petals, gale, kumo clouds, sky, peaks, gate, gold leaf, rays,
  flakes, storm, lightning, sumi hills, seal, tag.
- `tests/` — proofs: `ink-test`, `runner-test`, `swoosh-test`, `kanji-test`, `glyph-grid`, `probe`,
  and `sbs.sh` (side-by-side sheets against the reference).
- `BRIEF.md` (measured style rules + motion brief), `TIMING.md` (every hit, absolute seconds).

Render (always through the lock):

    flock .tools/heavy.lock node handmade/engine/render.mjs handmade/nike-ink/film.mjs --out handmade/out/nike-ink-v1-silent.mp4
