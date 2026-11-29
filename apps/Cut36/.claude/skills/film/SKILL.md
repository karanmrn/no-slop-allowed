---
name: film
description: Make a Cut36 film by hand with the crew - reference-first, drawn and animated in code, scored to a timing sheet, reviewed by an independent art director until nothing reads as off. Use for motion graphics, launch films and explainers, or when asked to match a reference's art style.
---

# Making a film with the crew

This is how the films in `handmade/` were made after the generated ones were rejected. You are the creative
director: you hold the brief, pick the reference, write the concept, dispatch the crew and decide when it ships.
The crew are the agents in `.claude/agents/`: `film-scout`, `film-director`, `film-art-director`,
`film-composer`, `film-colourist`.

## Rules that do not bend
- Reference first. Nothing is designed before a reference has been broken into frame sheets and its rules written down.
- Story, then storyboard, then picture. Show the beat board before the film; never call a contact sheet of a finished film a storyboard.
- One film folder, one owner. A director writes only in `handmade/<slug>/`; shared code in `handmade/engine/` is imported, not edited.
- The machine is small. Every render and every ffmpeg call goes through `flock .tools/heavy.lock`; no two heavy jobs at once.
- Spending and publishing are the owner's calls. Code films cost nothing to render; ask before any paid generation, push or post.
- Discarded renders move to `.trash/`; nothing is deleted.

## The run
1. **Scout** (parallel, one agent per pool or batch of about 20 references). Pull the owner's saved and liked
   reels and X bookmarks with `scripts/reach.mjs`, download what fits the brief, write notes. Recover generation
   prompts from threads. Do not stop at the first page of results.
2. **Concept** (you). Choose the reference, then write the concept in one line and the beat board on the tempo
   grid (120 BPM, beat = 0.5 s, is the default; cuts land every one or two beats). Check "familiar but unexpected".
   For several variations, give each its own reference and its own idea; do not make five recolours of one film.
3. **Direct** (one `film-director` per film, in parallel). Brief each with: the concept and beat board, the
   reference paths and any recovered prompt, size and length, the facts they may and may not state, their slug.
   They return a silent render, `TIMING.md` and `NOTES.md`.
4. **Review** (`film-art-director`, fresh agent each round so the read is not anchored). Matched frames against
   the reference, three motion passes, ranked fixes. Send the fixes to the same director (continue it; do not
   start a new one) and repeat. Stop when a round returns nothing above a nit.
5. **Score** (`film-composer`). To the film's `TIMING.md`; every hit has an onset on its frame; a dip before the
   one moment; about -14 LUFS. Retimes after this point change `HITS`, not the music.
6. **Finish** (`film-colourist`). Palette audit, legibility, levels, grain, delivery encode and crops.
7. **Final mix and last look.** Render with `--audio`, run the art director's picture-against-sound check, watch
   the first frame (it has to stop a thumb) and the last (the brand ending must use the brand's own mark, type and line).
8. **Deliver.** `outputs/<slug>/final.mp4`, `outputs/<slug>/storyboard.jpg` (the beat board), a contact sheet, and
   `outputs/<slug>/traces.json` listing the reference, the brief, each crew step with its input and output paths,
   review rounds and what changed in each. Report what is still imperfect in plain words.

## Briefing a crew member
A brief is the only context they have. Give the goal and the bar, the files to read (not their contents), the
exact folder they own, what they must not touch, the render rule, and what to return. State facts they may use;
they must not invent claims about real products. Ask for an honest self-critique instead of a summary of effort.

## What we learned the hard way
- One timecoded multi-cut brief beats shot-by-shot generation: the reference film was a single 15 s piece with 13
  cuts written as "CUT 05 | 4.00-5.10 s - ...", a character lock, and "80 % graphic design in motion, 20 % character".
- Code does flat vector, line, pixel, paper and ink looks well, with exact type and brand marks; that is where
  films are made by code. Photoreal needs go to a video model, with one clean character sheet as reference.
- Build the hardest art first and fix proportions on stills. The first character pass was squat; three rounds of
  measuring it against the reference (head 16 % of height, hoodie 42 %, stride 59 %) fixed it before any animation.
- Held frames die. Every hold gets a slow push and a breathing pose.
- A physical gag needs three beats: the hit, the settle, and a release (the letter that takes the shoe throws it back).
- Review on frames, never at full speed, and let someone who did not make it do the reviewing.
- The first independent review of the Nike film found what its maker could not see: type and figures at 55 to 70 %
  of the reference's size, white flash overlays that turned every hit into a grey fade, a hero beat that fired
  late and all on one frame, and a character with a head twice too big in one view. Measure against the reference;
  do not trust your own eye on scale.
- Fragments, shards and dust never cross the subject's face or body. Stage them behind or to the sides.
- Sound follows the same three beats as picture: a hit needs air before it. When the picture is retimed, the
  quiet before the one moment has to move with it, or the footsteps that set it up are muted.
