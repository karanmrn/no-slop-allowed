# Cut36 launch film: timing sheet for the score

1920x1080, 60 fps, 20.000 s, 1200 frames. 120 BPM, 4/4: one beat = 0.500 s = 30 frames, one eighth = 0.250 s,
one triplet eighth = 0.1667 s. Ten bars. Beat n starts at (n - 1) / 2 s. The film is 36 beats (0.0 to 18.0),
then a four-beat hold (18.0 to 20.0).

All times are absolute seconds. The same numbers are exported from `film.mjs` as `TIMING` (the scenes read the
constants it is built from), so a score module can `import { TIMING }` and keep its `HITS` in step. Frame =
seconds x 60.

The on-screen counter (CUT36 ▸ 01 to 36, bottom left) ticks on every beat from 0.0 to 17.5: a soft tick is
available on all 36 beats. Hard cuts between the quiet studio and the loud films are marked CUT.

## Bar by bar

| Bar | Beats | Time | World | Section |
|---|---|---|---|---|
| 1 | 01-04 | 0.0-2.0 | quiet | Cold open, headline types, composer draws itself |
| 2 | 05-08 | 2.0-4.0 | quiet | The brief types; pointer; send pressed |
| 3 | 09-12 | 4.0-6.0 | quiet | Crew cards |
| 4 | 13-16 | 6.0-8.0 | quiet | Reference reel and shot map |
| 5 | 17-20 | 8.0-10.0 | quiet, then LOUD on beat 20 | Storyboard fills; DOORS 6AM |
| 6 | 21-24 | 10.0-12.0 | quiet | Timeline: clips land on the grid |
| 7 | 25-28 | 12.0-14.0 | quiet | Critic: note, range, v1 to v2 |
| 8 | 29-32 | 14.0-16.0 | quiet for one beat, then LOUD x3 | Three kinds of film |
| 9 | 33-36 | 16.0-18.0 | black | Contact sheet, wordmark, razor |
| 10 | hold | 18.0-20.0 | black | End card, alive |

## Every hit

### Bar 1 · cold open (quiet, film edges in)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 0.000 | 0 | Caret on (black frame, film edges, counter 01) | room tone in; soft tick |
| 0.270 | 16 | Caret off | |
| 0.500 | 30 | Caret on; headline starts typing | first key |
| 0.500-1.220 | 30-73 | Type-on "What are we cutting?" (20 keys: 0.500 0.526 0.565 0.602 0.646 0.692 0.719 0.761 0.793 0.861 0.903 0.930 0.990 1.022 1.053 1.092 1.127 1.158 1.184 1.220) | soft keys |
| 0.920-1.720 | 55-103 | Camera pulls back from the headline | low swell |
| 1.280-1.820 | 77-109 | Composer outline draws on, surface fades up | pencil-line / shimmer |
| 1.500, 1.540, 1.580, 1.640 | 90, 92, 95, 98 | Plus, plug, Autonomous, send pop in (40 ms apart) | four small ticks, rising |
| 1.720, 1.770, 1.820 | 103, 106, 109 | Three suggestion chips rise | three softer ticks |

### Bar 2 · the brief (quiet)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 2.000-2.280 | 120-137 | Film edges retract | soft slide out |
| 2.060 | 124 | First key; the send button wakes (pops to white) | key + small chime |
| 2.060-3.140 | 124-188 | Type-on "Launch my bakery like a club opening." (37 keys, see `TIMING.brief.keys`; bursts inside words, short gaps at spaces) | keys |
| 3.100-3.680 | 186-221 | Camera travels right and pushes in to the send button | riser starts |
| 3.140-3.660 | 188-220 | Pointer arcs up to send | |
| 3.750 | 225 | PRESS: button squashes, pointer dips (held to 4.0) | click down; riser peaks, cut to silence |
| 4.000 | 240 | RELEASE (beat 09): button springs back, everything launches | click up + whoosh |

### Bar 3 · the crew (quiet)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 4.000-4.360 | 240-262 | Whoosh: camera snaps back, composer folds into the user's bubble (top right) | whoosh out |
| 4.060, 4.110, 4.160, 4.210, 4.260, 4.310 | 244, 247, 250, 253, 256, 259 | Six crew cards land asleep (Scout, Director, Writer, Artist, Editor, Critic), 50 ms apart | six soft thuds, panned left to right |
| 4.200 | 252 | Headline "A crew goes to work." rises | |
| 4.500, 4.625, 4.750, 4.875, 5.000, 5.125 | 270, 278, 285, 293, 300, 308 | The cards WAKE one by one on sixteenths, in pipeline order: border pulse, spinner starts, contents animate in (scan lines, pitches, script lines, pencil frames, blocks on a grid, timecoded notes) | six rising ticks, a sixteenth run from beat 10 |
| 5.250 | 315 | Director's pick: Pitch B selected (violet ring, check) | one clear blip |
| 4.5-5.7 | 270-342 | All six keep working: spinners, the editor's playhead | ticking bed under the run |
| 5.520-5.780 | 331-347 | Anticipation: camera breathes out, Scout card lifts, others dim | bed thins |
| 5.740-6.000 | 344-360 | Push through the Scout card (accelerating) | riser / suck-in |

### Bar 4 · reference to shot map (quiet)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 6.000 | 360 | LAND inside the reference reel, camera settles back (to 6.46) | impact + air |
| 6.120 | 367 | "Director's pick" ring, badge and check pop on the reel | tick |
| 6.160 | 370 | Headline "It studies an edit that already works." | |
| 6.250 | 375 | Row 1 snaps in: Quiet exterior -> Quiet street | snap |
| 6.500 | 390 | Reel cuts to the wrist stamp; row 2: Wrist stamp -> Flour-covered hand | snap (+ stamp thud in the reel) |
| 6.750 | 405 | Reel cuts to the record; row 3: Record hits turntable -> Tray hits counter | snap (+ needle) |
| 7.000 | 420 | Reel cuts to the reveal; row 4: The reveal -> Doors open | snap (+ crowd lift) |
| 7.500 | 450 | The four rows confirm in turn (45 ms apart) | four quick ticks |
| 6.0-8.0 | 360-480 | The reel's own beat ticks run under it (eighths) | muffled club music inside the reel, optional |
| 7.870-8.130 | 472-488 | WHIP right to the storyboard | whoosh |

### Bar 5 · storyboard to shots (quiet), then the first loud frame
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 8.030-8.680 | 482-521 | Six pencil frames draw on (45 ms apart) | pencil scratches |
| 8.060 | 484 | Headline "It draws every shot first." | |
| 8.500 | 510 | FILL 1 (5:58): two white frames, then colour | hit 1 of 6, triplet eighths |
| 8.667 | 520 | FILL 2 (FLOUR) | hit 2 |
| 8.833 | 530 | FILL 3 (DROP) | hit 3 |
| 9.000 | 540 | FILL 4 (HOT) | hit 4 |
| 9.167 | 550 | FILL 5 (RISE) | hit 5 |
| 9.333 | 560 | FILL 6 (DOORS 6AM) | hit 6 |
| 9.300-9.500 | 558-570 | Slight push in | breath before the drop |
| 9.500 | 570 | CUT to LOUD (beat 20): two frames of negative, DOORS slams (pink for three frames, then black), shake | SLAM, full band |
| 9.550 | 573 | Stamp lands | rim shot |
| 9.600 | 576 | 6AM slams (black for three frames, then pink), shake | second slam |
| 9.620-9.900 | 577-594 | Sun rises, rays out | brass stab / rise |

### Bar 6 · the cut (quiet)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 10.000 | 600 | CUT back to quiet. Clip S1 lands on the grid as the playhead starts | kick + clip snap |
| 10.080 | 605 | Headline "It cuts on the beat." | |
| 10.250 | 615 | Clip S2 lands (playhead arrives) | kick/snap |
| 10.500 | 630 | Clip S3 lands | kick/snap |
| 11.000 | 660 | Clip S4 lands | kick/snap |
| 11.250 | 675 | Clip S5 lands | kick/snap |
| 11.500 | 690 | Clip S6 lands | kick/snap |
| 10.0-12.0 | 600-720 | Playhead sweeps the whole timeline at constant speed; the drawn waveform has a kick on every one of its 16 grid lines (every 0.125 s of this film) | a dry four-on-the-floor heard "through the monitor" works here |
| 11.860 | 712 | Headline wipes up | |

### Bar 7 · the critic (quiet)
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 12.000-12.460 | 720-748 | Camera pulls back off the timeline to the player and the thread | whoosh back |
| 12.100-12.500 | 726-750 | The film plays in the player from 0:06.0 to 0:07.0 | |
| 12.120 | 727 | Headline "Then it watches its own film." | |
| 12.500 | 750 | NOTE pops: "0:07.0 Caption unreadable."; the film stops; brackets snap onto the caption | stop + alert blip |
| 13.000 | 780 | RANGE selected on the timeline (grows over 0.24 s), "Re-rendering 1 shot" | drag zip, then a working loop |
| 13.160-13.500 | 790-810 | Re-render stripes run over the shot | |
| 13.500 | 810 | SWAP v1 to v2: two white frames in the player, caption now on a clean strip, brackets go green, "v2 — Caption fixed" card pops | resolve chord / ding |
| 13.870-14.130 | 832-848 | WHIP right to the three phones | whoosh |

### Bar 8 · three kinds of film
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 13.960, 14.020, 14.080 | 838, 841, 845 | Three phones land (Human-led, Launch, Motion graphics) | three pops |
| 13.990 | 839 | Headline "Three kinds of film." | |
| 14.500 | 870 | CUT to LOUD: Human-led. Caption word "WE" | cut; voice-like stab |
| 14.625, 14.750 | 878, 885 | Caption words "OPEN", "AT" | two ticks |
| 14.875 | 893 | Punch-in on "SIX." | punch |
| 15.000 | 900 | CUT: Launch | cut; sub drop |
| 15.070 | 904 | The loaf lands on the plinth (squash, rays, shake) | thud |
| 15.050-15.170 | 903-910 | Title "THE 6AM LOAF" tracks in | |
| 15.500 | 930 | CUT: Motion graphics (the Nike film, its LOUD barrage) | cut |
| 15.583, 15.667, 15.750, 15.833, 15.917 | 935, 940, 945, 950, 955 | Five colour swaps inside the Nike film (twelfths of a second) | 16th-triplet roll |

### Bar 9 · the roll
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 16.000 | 960 | CUT to black. Contact sheet: six strips slide in 35 ms apart (16.000, 16.035, 16.070, 16.105, 16.140, 16.175); 36 frames expose in a burst, each two white frames, 22 ms apart along a strip | motor-drive shutter burst, 0.0-0.35 s |
| 16.500-16.940 | 990-1016 | A highlight runs frames 01 to 36 | fast counter roll / zip |
| 17.000 | 1020 | COLLAPSE: the sheet squeezes to a white line (0.13 s); film edges slide in | suck-in to a point |
| 17.130 | 1028 | The line opens into the wordmark "Cut36" (spring, settled by 17.5) | bloom / chord |
| 17.170-17.510 | 1030-1051 | Tagline rises word by word: "One prompt. A finished cut." | |
| 17.500 | 1050 | RAZOR (beat 36): the cut mark crosses the wordmark, the two halves kick apart and ring down, small shake | blade / tape splice |
| 17.640 | 1058 | "a roll of thirty-six frames" rises | |

### Bar 10 · hold
| Time | Frame | Event | Sound idea |
|---|---|---|---|
| 18.000 | 1080 | Counter holds at 36. Caret starts blinking after the tagline (on 0.53 s, off 0.53 s) | tail |
| 18.550, 19.500 | 1113, 1170 | Glint travels down the razor mark (0.36 s each) | faint shimmer |
| 17.5-20.0 | 1050-1200 | Slow push in (3 %) | |
| 20.000 | 1200 | Out | |

## Hard cuts (picture changes completely on these frames)
9.500 (570), 10.000 (600), 14.500 (870), 15.000 (900), 15.500 (930), 16.000 (960).

## Camera moves with motion blur (whooshes)
4.00-4.10, 5.84-6.08, 7.92-8.10, 12.00-12.12, 13.92-14.10.

## Notes for whoever scores it
- The quiet world wants space: tone, small ticks, typing, one riser into each transition. The loud world wants
  the full band for exactly its beats (9.5-10.0 and 14.5-16.0). The contrast is the film.
- The six fills at 8.5 to 9.333 are a triplet-eighth run into the slam at 9.5.
- The Nike swaps come from the Nike film's own grid (`TIMING.c8.swaps` in handmade/nike/film.mjs); if that film
  is retimed, `TIMING.kinds.swaps` here follows automatically.
