# INK RUN — brief

Variation: art style of `references/x/Jimosax-2126166494736429420.mp4` ("Climbing the Dragon Gate", 15 s,
16:9, made in code) replicated one-to-one; the subject changes from koi-to-dragon to runner-to-Swoosh.

## What the reference does (measured on 12 fps sheets and full-resolution stills)

**Structure (seconds).** One unbroken journey, no hard cuts; worlds change by ink-wash wipes and a flash.

| time | world | event |
|---|---|---|
| 0.00–0.20 | washi paper | ink drop falls in from top-left, motion-blurred, soft shadow under it |
| 0.21 | paper | lands: blot, radial spatter (elongated drops), a faint water ring |
| 0.50–1.60 | paper | blot opens, vermilion bleeds in, the swirl resolves |
| 1.67–1.92 | paper | black koi with translucent grey fins swims out; spatter dries to grey |
| 2.00 | paper → indigo | wash wipe: a spiky, feathered, dark-rimmed front grows from the subject (≈0.12 s) |
| 2.17–2.50 | indigo water | 鯉 written stroke by stroke (cream), then `K O I` (gold caps); held to 3.42 |
| 3.00–4.00 | water → falls | continuous tilt up; foam, dark cliffs |
| 4.17–5.50 | falls | 滝 / `THE FALLS`, left side, same write-on |
| 5.75–6.58 | falls | whip push-in to close-up with motion blur, whip back out |
| 7.00–7.50 | falls → sky | layered clouds scroll through; rise above them |
| 7.50–8.75 | gate | vermilion gate, sun disc, karst peaks, cloud sea; small ribboned tag top-left; glow grows in the gate |
| 8.83 / 8.92 | flash | one duotone gold/black frame, then a near-white gold frame |
| 9.00–9.42 | gold leaf | tiled leaf wall, god-rays, leaf flakes, the hero as a silhouette that takes colour |
| 9.50 | gold → navy | wash wipe from the centre |
| 9.58–10.67 | navy storm | 龍 written in gold leaf (left), `D R A G O N`; gold-rimmed clouds, lightning |
| 10.67–11.50 | storm | whip pan, one grey lightning frame (11.08), close-up of the head |
| 11.50–11.80 | navy → paper | wash wipe from the left |
| 12.00–12.75 | paper | the hero settles into the ensō; column 登龍門 written top to bottom |
| 12.60–13.50 | paper | brush signature, red seal stamps at 13.00, caption and spaced caps fade in |
| 13.50–15.00 | paper | hold; gold flakes drift, the hero breathes |

Picture events sit on a 0.5 s grid (2.0, 3.5, 7.5, 9.0, 9.5, 11.5, 13.0). The reference's own score reads
≈127.5 BPM by autocorrelation but the picture is not locked to it; INK RUN keeps the 120 BPM grid the
picture already implies.

**Palette (sampled).**
paper `#EDE7CF` with pools to `#DAD4BC` · sumi `#2C2A29` (edge `#252420`, cloudy pools `#3E3D39`), dried
spatter `#9A958A` · vermilion: gate `#C5321F`, sun `#CF4322` to `#DD5A2C`, deep `#941F0E`, seal `#BA3127`,
caption red `#8E2B21` · indigo `#28456F` (vignette `#183056`, lift `#30496C`), water lines `#9DB7D9` at
≈40 % with one gold `#C9A44E` line per bundle · label cream `#F3E8D3`, subtitle gold `#E2C081` ·
petals `#EA9BAD` · sky `#E9DBAC` → `#DAC399` → `#CC9E7A` at the horizon · roof `#394F66`, trim `#BF983E`,
peaks `#76717B`/`#888192` · clouds `#DDC4AF`, mist bands `#F8EED9` with a gold lip · gold leaf `#E2BD6A`
(tiles `#F0D784`…`#C8A057`, glare `#FFFFCB`) · navy `#1A1B29`/`#1C2540`, storm cloud indigo with
`#D0A53F` outlines, gold kanji `#D9A53A`, bolt `#FEFDF4` · final card: disc tint `#E7D5AF`, sumi hills
`#BEBBA8`.

**Surface.** Washi: low-frequency cloudy mottle, long pale fibres, darker flecks, darker corners. Ink sits
*in* the paper: every black area is flecked with paper (text included). Wet ink has a soft bleed fringe;
blots have smooth lobed edges with a fine tooth. Dry brush (the ensō): long paper-coloured streaks that
follow the stroke, ragged exit, stray bristles.

**Line.** Illustration outlines are ink lines of 3–5 px with slight weight change; water/wind lines 1.5–2 px
in bundles of 8–14, parallel, gently waved, fading at both ends.

**Type.** Chapter label = one large kanji (≈250 px on water, ≈600 px in gold) written stroke by stroke in
≈0.33 s, with a spaced serif caps romanisation fading in ≈0.25 s later, centred under it; tracking ≈0.5 em.
Labels alternate sides (right, left, top-left tag, left, right column). Final card: brush column, dark-red
caption caps, signature with a red square seal (white katakana, rough edge, red flecks), spaced caps line.

**Camera.** Always drifting; follows the hero; one whip push-in and one whip pan, both motion-blurred.
World changes are the wash wipe (≈7 frames, dark rim) or the two-frame flash.

## INK RUN — motion brief

- **Format** 1920×1080, 60 fps, 15.0 s, 120 BPM (beat 0.5 s; foot strikes on the eighth, 0.25 s).
- **Engine** handmade (Skia canvas), ink engine in `ink.mjs`; nothing is a bitmap asset.
- **Story** Nike is the goddess of victory. A drop of ink becomes a runner, the run crosses three
  chapters (走 RUN, 風 WIND, 勝 VICTORY), and what is left on the paper is one brushstroke: the Swoosh,
  her wing.
- **Beats**
  - 0.00 drop falls · 0.25 lands (blot, spatter, ring) · 0.75 vermilion bleeds in (the headband)
  - 1.00 the blot is pulled out into strokes: the sprinter on the blocks · 1.50 the gun: drive phase
  - 1.75… feet strike every 0.25 s, each with spatter · 1.75 走 written, `R U N` · held to 2.90
  - 2.92–3.16 wash front opens from the runner (on the beat at 3.00 it is a third open); the figure turns
    to white pigment, black hair, vermilion band and sash · 3.50 風 written, `W I N D`
  - 5.00 the wind hardens into streaks · 5.75 whip push-in, close-up to 6.50 · 6.58 back out
  - 7.00 clouds pass, rise · 7.50 the gate · 7.75 tag `THE VICTORY GATE` · 8.50 chest through the tape
  - 8.83 duotone frames · 8.92 flash · 9.00 gold leaf, rays, the leap in silhouette, wings open (Nike is winged)
  - 9.50 wash wipe to navy · 9.58 勝 written in gold leaf, `V I C T O R Y` · lightning 9.83, 10.33
  - 10.67 whip pan · 11.08 lightning frame · 11.17 close-up
  - 11.50 paper washes in from the left; the camera overtakes him · 12.00 he plants, and the figure is
    spent into one stroke written over his body: the hook is the leaning runner, the tail is the run (0.6 s)
  - 12.00–13.00 his headband crosses the sheet to where the seal will land · 12.10 column 勝利
  - 12.95 caption `NIKE · GODDESS OF VICTORY` · 13.00 seal ナイキ印 stamps · 13.33 `JUST DO IT.` · hold to 15.00
- **Motion rules**
  1. Ink is the only actor: things arrive by being written (stroke order, pressure, dry exit) and leave by
     washing or drying. Nothing pops, slides or scales in.
  2. The run is on the grid: a strike every 0.25 s, spatter and a ripple on each; the figure never floats.
  3. Cloth and hair lag the body by 2–3 frames and never hold still (headband tails, wings).
  4. Worlds change only by the wash front or the flash; the camera never cuts.
  5. Text obeys the reference: kanji first, romanisation ≈0.25 s later, both held ≥ 0.8 s.
- **Staging** runner left-of-centre heading right; labels alternate right/left as in the reference;
  final card: stroke left-centre, column right.
- **Style** as measured above; the runner is brushwork (one loaded stroke per limb, dry exit), sumi on
  light grounds, white pigment on indigo and navy, vermilion headband throughout.
