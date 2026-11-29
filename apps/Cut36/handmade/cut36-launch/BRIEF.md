# Cut36 launch film: motion brief

## Format
1920x1080, 60 fps, 20.0 s. 120 BPM, one beat = 0.5 s = 30 frames. 36 beats of film (0.0 to 18.0 s) and a
4-beat end hold (18.0 to 20.0 s). Silent picture; the score is written afterwards to TIMING.md.

## Engine
handmade/engine (Skia canvas in Node, every frame a pure function of t). Drawn as vectors only: no
screenshots, no bitmaps. Component kit in ui.mjs, the loud frames in loud.mjs, the cut in film.mjs.
The Nike film (handmade/nike/film.mjs) is played inside the picture for the motion-graphics beat.

## One-line story
One prompt goes into a quiet, dark studio; a crew studies, draws, cuts and checks; loud films come out.
Thirty-six beats, like the thirty-six frames on the roll the product is named after.

## Two ideas, and how they show
1. A roll of thirty-six. An edge-print counter (CUT36 ▸ 07, amber, bottom left) ticks once per beat from
   01 to 36. It is the metronome under every scene. Black film edges with sprocket holes frame the picture
   at the open, on every loud frame and on the end card; the holes advance one pitch per beat.
2. Quiet studio, loud films. The studio is near-black, Inter, thin borders, one violet accent used only
   for "selected". The films are cream, hot pink, teal, orange and black with Montserrat Black. The two
   worlds never dissolve into each other: they hard-cut on the beat. Inside the studio the loud colour is
   only ever seen through the interface (storyboard tiles, timeline clips, the player).

## What the references taught
- filippocarnvl (launch film for a video product): one sentence at a time; the interface shot close, large
  and slightly moving; long black; a small, calm logo ending. Text is about 4 to 5 % of frame height.
- Granola ad (DfbsqpIMoJj): one idea held for the whole film; the interface is the canvas; a typed line and
  a quiet lockup to finish. Used here for the timeline beat (the clips are the picture) and the ending
  (the contact sheet is the film itself, then the mark).
- science_in_8bit Studio film (Dfgr-20D5Hw): black field, one accent, one loop under every title, type that
  rises from behind its baseline, about one visible change every half second.
- 12 rules article, UI section: stagger about 40 ms, follow-through (small parts settle after the body),
  one focal point; if a shot is busy, make two things stop moving.
- iOS motion notes (De5oNXKteqU): overshoot comes from damped springs, not from fixed timers.
- Kozy (DfsBbiwonsX): a plan sheet of timestamped beats is how a reference becomes an edit; the shot map
  uses that shape.

## Beats (absolute seconds; beat n starts at (n - 1) / 2)
| Beats | Time | World | What happens | Line |
|---|---|---|---|---|
| 01-04 | 0.0-2.0 | quiet, film edges in | Caret blinks on black. "What are we cutting?" types. The composer draws itself under the line: box, placeholder, plus, plug, Autonomous, send, three suggestion chips, 40 ms apart. Camera pulls back from the caret. | What are we cutting? |
| 05-08 | 2.0-4.0 | quiet | Edges retract. The brief types into the composer; send wakes on the first key. Camera pushes in, then follows the pointer across to send. Press at 3.75, release on 4.0. | Launch my bakery like a club opening. |
| 09-12 | 4.0-6.0 | quiet | The composer folds into the user's bubble (top right). Six crew cards land 50 ms apart, asleep, then wake one by one on sixteenths (4.5 to 5.125): Scout, Director, Writer, Artist, Editor, Critic. The director's pick lands at 5.25. | A crew goes to work. |
| 13-16 | 6.0-8.0 | quiet | Push through the Scout card. The reference reel (9:16) is picked, then cuts on eighths (6.5, 6.75, 7.0) while four rows "reference beat -> your shot" snap in beside it (6.25, 6.5, 6.75, 7.0); the reveal holds; the rows confirm on beat 16. | It studies an edit that already works. |
| 17-19 | 8.0-9.5 | quiet | Whip right. Six 9:16 pencil frames draw on; from 8.5 they fill with finished frames, one per triplet eighth (six hits in two beats). | It draws every shot first. |
| 20 | 9.5-10.0 | LOUD | Hard cut, full frame: DOORS 6AM (two-frame negative, slams at 9.5 and 9.6, stamp, sunrise). Film edges, holes lit. | (type in picture) |
| 21-24 | 10.0-12.0 | quiet | Hard cut back. Timeline close-up: clips land on the beat grid just as the playhead arrives (10.0, 10.25, 10.5, 11.0, 11.25, 11.5); the waveform kicks sit on the same lines. | It cuts on the beat. |
| 25-28 | 12.0-14.0 | quiet | Camera pulls back off the timeline to the player and the thread; the film plays to 0:07. The critic's note lands at 12.5 with brackets on the flaw; the range is selected at 13.0; v1 swaps to v2 at 13.5. | Then it watches its own film. |
| 29 | 14.0-14.5 | quiet | Whip. Three phones, labelled Human-led, Launch, Motion graphics. | Three kinds of film. |
| 30 | 14.5-15.0 | LOUD | Human-led, full frame. Captions on the words, punch-in on the last. | slate: HUMAN-LED |
| 31 | 15.0-15.5 | LOUD | Launch, full frame. The product lands, then is named. | slate: LAUNCH |
| 32 | 15.5-16.0 | LOUD | Motion graphics, full frame: the Nike film (its "LOUD" barrage). | slate: MOTION GRAPHICS |
| 33-34 | 16.0-17.0 | black | Contact sheet: six strips of six, the 36 beats of this film. Exposed in a burst, then scanned. | |
| 35 | 17.0-17.5 | black | The sheet collapses to a line; the line opens into the wordmark. Tagline rises. | Cut36 / One prompt. A finished cut. |
| 36 | 17.5-18.0 | black | A razor mark crosses the wordmark. Counter reads 36. | a roll of thirty-six frames |
| hold | 18.0-20.0 | black | Alive: slow push, glint on the cut, caret, grain. | |

## Crew, and why it is not the six in the first board
The first board named Animator, Colourist and Composer. The product's crew in code and docs is Scout,
Director, Writer, Artist, Producer, Editor, Critic. The film shows the six whose work the later beats
follow (Scout, Director, Writer, Artist, Editor, Critic), with what each really does: the scout ranks
shares x4, comments x2, likes x1; the director takes two pitches and picks one; the writer writes hook,
problem, reveal, payoff; the artist draws the shots; the editor cuts on the beat; the critic leaves a
timecoded note.

## Motion rules
1. Everything lands on a beat or an eighth. Entrances are 6 to 14 frames; nothing fades for longer than 8.
2. Stagger 40 to 60 ms inside a group; the container arrives first, its contents 4 to 8 frames later.
3. Pops and camera arrivals are damped springs with one small overshoot. Exits are fast (inExpo/inCubic).
   Nothing is linear except the playhead, the reel and the type-on.
   Hits are hard swaps (two white frames, a two-frame negative, a colour swap), never white veils.
4. One focal point per beat. When a new thing arrives, everything else holds or dims.
5. Holds breathe: a slow camera push (1 to 3 %), spinners, the playhead, the counter tick.

## Staging and camera
A 2.5D camera over a larger canvas. Scene to scene inside the studio is a camera move (pull back, push
through, whip, pull back), with motion blur on the whips. Studio to film is always a hard cut. Headlines
sit top left on the UI's left margin (x 180), Inter 600 at 62 px, grey with the key words in white, and
rise from behind their baseline one word at a time. The counter never moves.

## Style and palette
Studio: #09090B / #0F0F11 / #151518 / #1C1C20 / #26262B, borders rgba(255,255,255,.08) and .16, text
#EDEDEF / #A1A1AA / #6B6B76, accent #7C6CFF (soft .16, text #C9C2FF), ok #3DD68C. Inter and JetBrains Mono.
Radii 6 to 20 css px, drawn at 2.0 to 2.4x. Soft shadows. A faint dot field behind the UI moves at a
third of the camera for depth.
Films: cream #EFE7D5, pink #E40475, teal #17B389, orange #F2600F, black #0A0A0B, ink #17141A; Montserrat
Black; halftone, checker, stamp ring; print grain.
Film edge: #050506 base, amber #F0A63C print.

## Honesty
Only behaviour the docs describe. No metrics, no customers, no handles. The signal weights (x4, x2, x1)
are the ones on the presentation page. The bakery example and its two shot swaps are from vision.md; the
other two swaps (street before opening, doors open) extend the same example and are labelled as a shot
map, not a result.
