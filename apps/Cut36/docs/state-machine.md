# Cut36 state machine

One run is one project moving through these states. Bracketed states wait on the creator; everything
else is the crew working. The studio renders whatever state the server reports — it holds no logic of
its own.

```
intake ─▶ [form] ─▶ scouting ─▶ [connectors] ─▶ [reference] ─▶ pitching ─▶ planning
                                                                              │
     done ◀─ revising ◀─ critiquing ◀─ assembling ◀─ producing ◀─ [connectors]┘
       │         ▲
       └─ creator selects a range and says what to change ─┘   (new version, never an overwrite)
```

| State | What happens | Waits on the creator? |
|---|---|---|
| `intake` | Researcher visits the brief's URL (product images, site captures, brand colours). Director reads the footage or assets and decides the film type. | no |
| `form` | A generated tap-form (kind of edit, feel, length, track) with the director's picks pre-selected. | yes — skipped when Autonomous is on, when the brief is specific, and in unattended runs |
| `scouting` | Scout identifies the reference format the brief needs, then ranks on signal. Live search and pasted links if the web scout is on. | no |
| `connectors` | The director asks to switch on an app it needs (web scout before a live search; Blender / Brave after the shot map). | yes — unattended runs approve and record it |
| `reference` | Reference pick with the director's choice marked. | yes — auto in Autonomous and unattended |
| `pitching` | Two independent treatments; for UGC the voiceover is written and recorded first; the soundtrack starts generating. | no |
| `planning` | Shot map: the reference's slots, one shot each, with an engine per layer. Launch and motion films are snapped to the track's beat grid. | no |
| `producing` | Anchor image and all Blender shots first (one warm process), then every shot in parallel within the machine's limits. | no |
| `assembling` | FFmpeg concatenates shots (stream copy), mixes voice and music with ducking. | no |
| `critiquing` | Critic measures the export and inspects its frames, then asks for one change. | no |
| `revising` | Director patches only the affected shots; they re-render; the critic compares both exports and keeps the stronger. | no |
| `done` | The creator can select any range on the timeline and describe a change. | — |

Every transition is timed and stored in `project.timing.transitions` and in `traces.json`.

## Where the time went, and what was done about it

Measured on the development machine (i7-8550U, 8 GB RAM, integrated graphics) with real runs.

| Transition | Before | After | What changed |
|---|---:|---:|---|
| `pitching → planning` | 42.8 s | 2.3 s | The fal key allows 2 concurrent requests; a third parallel call returned HTTP 429 and backed off. All reasoning calls now pass through a local gate of 2 with a rate-limit-aware retry. The fast model was also reasoning past its token cap and returning empty text, forcing retries; reasoning is now off for the fast model and low for the director. |
| `planning → connectors` | 40.3 s | 2.3–20 s | Same two causes. Shot maps longer than 6 slots are now written as a short outline followed by two halves in parallel against that outline. |
| `intake → scouting` | 17.6 s | 4–6 s | Intake no longer waits for transcription (it starts at upload and is awaited only by the step that needs words). Intake moved to the fast model. |
| `producing → assembling` (7 Blender shots) | 543 s | — | Blender paid a ~17 s cold start per shot and queued behind an engine-level file lock. Now: at most 3 Blender shots per film, all rendered in one warm process, drafts at 0.75× resolution, no engine lock inside the app. |
| `producing → assembling` (typical) | 30 s | 10–20 s | Motion overlays render two at a time; layers and shots are cached by content hash, so a revision re-renders only what changed (1.9–5 s). |
| `scouting` with live search | 46 s | ~28 s | Live candidates are analysed on a fast path (one contact sheet, fast model) and two at a time. |
| first motion shot | +1.5 s | 0 | The headless browser is warmed during intake. |

Work that does not depend on an answer keeps going while the run waits: clips are probed, sampled and
transcribed the moment they are dropped into the composer; shots that do not need a pending connector
start rendering while the connector question is still on screen; the soundtrack generates while the
shot map is being written.

## End-to-end timings

| Run | Total | Notes |
|---|---:|---|
| Footage only, talking edit, autonomous | 79 s | first run, before the fixes above |
| Footage, "wild looks", manual mode | 85 s | includes form and reference pick (auto-answered in the test) |
| Footage + named song, live scout | 64–101 s | search, download and analysis of two live references included |
| Promotion brief, unattended (EP-133) | 226 s | site research, 12 shots across four engines, two generated clips, critique, revision, comparison |

## Guards

- **Budget** — `CUT36_FAL_FLOOR` (default 75 USD): a paid call that would take the fal balance under
  the floor is refused and the shot uses its designed alternative. `CUT36_RUN_CAP` (default 3 USD)
  limits one film's generation spend.
- **Memory** — before Blender or a browser render starts, the governor checks free memory and load and
  waits; if the machine stays tight, 3D shots use their 2D alternative rather than risk the system.
- **Unknown stays unknown** — a metric that was not observed is `null`, excluded from the score, and
  the coverage is shown.
