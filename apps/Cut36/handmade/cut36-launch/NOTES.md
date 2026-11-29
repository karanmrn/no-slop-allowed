# Cut36 launch film: notes and self-critique

Film: handmade/out/cut36-launch-v1-silent.mp4 (1920x1080, 60 fps, 20.0 s, silent).
Source: film.mjs (the cut), ui.mjs (the studio interface as vectors), loud.mjs (the films, the storyboard, the
reference reel). kit-test.mjs and loud-test.mjs are the still pages the kit was judged on.

## How it was reviewed
I cannot play video here. Everything was judged on frames: whole-film sheets at 0.5 s and 0.25 s, dense sheets
(every frame or every second frame) around each hit for the three passes (weight, overlap, staging),
full-resolution stills of the key frames, and sheets pulled back out of the encoded file to check the blurred
camera moves. handmade/tools/check.mjs passes everything except "audio present" (the film is silent by
design). No independent art-director pass (README step 6) has been run on it yet.

## Where it departs from the first board, and why
- Crew: the board named Animator, Colourist and Composer. Those roles are not in the product (code and docs
  have Scout, Director, Writer, Artist, Producer, Editor, Critic), so the six cards are Scout, Director,
  Writer, Artist, Editor, Critic. The easing-curve, grade-swatch and waveform-composer cards were dropped.
  The cards do not all start together: they land asleep and wake in pipeline order.
- Storyboard fills land on triplet eighths (8.5 to 9.333), not on beats, so that beat 20 could be a full-frame
  loud hit (DOORS 6AM). Without it the first real cut to the loud world would not arrive until 14.5 s.
- The caret does not travel from the headline into the composer. It leaves the headline and appears in the
  field, as focus does in the app. A travelling caret crossed the text and read as a glitch.
- Lines sit top left as headlines, not as lower-third captions, to keep the bottom left clear for the counter.
- Hits follow the README rule added during the build: hard swaps (two white frames, a two-frame negative, a
  colour swap), not white veils.

## What is still off (true as of this render)
1. Unverified at speed. Rhythm was designed on a frame grid and checked on stills. The typing cadence, the
   0.36 s fold at 4.0, and whether three 0.5 s loud cuts in a row read or just strobe are the things most
   likely to feel wrong when played. They need a human eye on the moving picture.
2. The crew board is still the densest two seconds. The cards now land asleep and wake one at a time on
   sixteenths (4.5 to 5.125) in pipeline order, so the eye has a path, but from 5.1 to 5.7 all six are
   moving at once and each card's contents get about half a second. It reads as a cascade on stills;
   whether six sixteenths in a row can be followed at speed is unverified.
3. The quiet scenes are dark and the secondary text is small. Grey detail lines (critic note evidence, shot
   tags, ruler labels, the counter at 19 px) are legible on a monitor and will be lost on a phone. The film
   was never checked at phone size.
4. Three kinds of film: each kind gets 0.5 s full frame. The labels are a 30 px slate in the corner; the
   phones beat before it is doing most of the labelling. A viewer may not be able to say which was which.
5. The drawn "films" are drawings. The human-led frame is a cartoon baker, not a person; the launch frame is
   an illustrated loaf. They stand for the formats in the same graphic language as the Nike film, they are
   not convincing as output of those formats. The flour hand is a cartoon glove. The reference reel is four
   stylised frames; the quiet exterior is the weakest drawing in the film.
6. The contact sheet is mostly dark frames, because the film is mostly a dark interface. It reads as a sheet;
   individual frames are not readable in the second it is up. Frames 33 to 36 are stand-ins (two grid icons
   and two wordmarks), since the sheet cannot contain itself.
7. Motion blur is temporal supersampling on five camera moves only (10 to 16 samples). On the two fastest
   frames of each whip, high-contrast edges still show faint stepping. Nothing else in the film has blur, so
   fast pops (cards, tiles, phones) are crisp on every frame.
8. The timeline beat cheats time: the playhead crosses an 8 s film in 2 s, clip lengths were chosen so the
   cuts fall on eighths, and the waveform is synthetic.
9. The razor mark crosses the right edge of the "t". It is meant as a cut through the word; someone could
   read it as a stray line. The halves keep a 6 px gap after the cut.
10. The end hold is two seconds of a blinking caret, two glints and a 3 % push. It is alive, but only just.
11. Letterforms: the app sets Inter with cv11 and ss03; the canvas draws default Inter, so a few glyphs
    differ from the real interface. Spacing, sizes, radii and colours are from ui/styles.css.
12. The Nike film is imported live for beat 32 and the third phone. If that module changes, those frames
    change with it (they already changed once during this build).
13. Small things seen on stills and left: the clip tags on the editor card sit under the playhead when it
    passes; the first frame of the launch cut has no product in it yet (it enters on frame 2); the shot-map
    card has spare room on its right edge; the storyboard and shot-map scenes are top-heavy, with the lower
    fifth of the frame empty apart from the counter.

## Honesty check
- Shown and described in the docs: one-prompt composer with its real placeholder, starters and controls; a
  scout that weights shares x4, comments x2, likes x1; two pitches and a pick; a writer (hook, problem, reveal,
  payoff); a storyboard drawn before video; cutting on the beat; a critic leaving a timecoded note; a selected
  range, a re-rendered shot, v1 and v2; three formats.
- Extrapolated: two of the four shot-map rows (Quiet exterior -> Quiet street, The reveal -> Doors open); the
  other two are from vision.md. The bakery film itself (DOORS 6AM, the six shots) is invented as the example.
  The critic's note text is an illustration of the kind of note the docs describe.
- Film devices, not screens in the app: the six-card crew board, the shot-map card, the three phones. The
  real app shows a thread with a run card. The composer, the thread items, the panel and the timeline follow
  the real components.
- No metrics, customers, handles or claims.

## With more time
1. Watch it, with a metronome, and retime by eye. Then lock it to the score (TIMING is exported for that).
2. Stage the crew board one card at a time.
3. Redraw the reference reel and the two stand-in film frames to a higher standard, or use real footage
   where the brief allows it, and give each kind a full bar instead of a beat.
4. Per-layer parallax and a little depth of field on the push-ins, so the 2.5D camera has depth and not
   only moves.
5. A phone-size pass: raise the small greys, enlarge the counter and the slates.
6. An independent art director comparing matched frames against the app screenshots and the launch-film
   reference, then another round.
