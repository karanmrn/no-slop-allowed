# Creator footage

Cut36 can prepare a local recording as the three source shots of a portrait cut. It keeps the original file intact and writes the excerpts, their starting JPEGs, and any assembled source audio under `creator-footage/` in the run folder.

The sampler starts at the opening and looks for strong visual transitions near the one-third and two-thirds points. If it finds none near a point, it samples at that point. The cuts stay in source order. Frames are fit within the portrait canvas with even padding when needed, so landscapes retain their full width. When an excerpt ends before its edit slot, its final frame holds. These choices use visible changes in the recording. They do not detect speech boundaries or identify actions or people.

The source-authored audio cut follows the same timecodes, plays excerpts at their original speed, and fills visual holds with silence. A cut can begin or end mid-sentence. The audio export is stereo 48 kHz WAV and matches the exact edit duration at 24 fps. The runner can use that path in place of its score when no separate music file is supplied. For a silent input, there is no source-audio export.

The receipt identifies the source by SHA-256 and records each excerpt’s source and output times, selection basis, output frame count, and artifact hashes. Supported local media must contain a readable video stream, run from 1.5 seconds to 3 minutes, fit within 4096 × 4096 pixels, and be at most 512 MiB.

The preparation interface is `footage.prepare(video, folder, edit_frames=(...))`. Callers pass the editor’s three frame counts to get matching clip and audio lengths. It defaults to three four-second slots.
