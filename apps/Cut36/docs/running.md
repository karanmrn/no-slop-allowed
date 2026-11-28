# Running Cut36

## Brief in, film out (no questions asked)

```bash
npm install
echo "FAL_KEY=<your fal key>" > .env
node cut36.js briefs/01-ep-133.md              # → outputs/01-ep-133/final.mp4 + traces.json + storyboard.jpg
node cut36.js briefs/*.md                      # one film per brief, in sequence
```

Needs Node 20+, `ffmpeg`/`ffprobe`, and a Chromium-family browser (Chrome, Brave, Chromium or Edge).
Optional: Blender 4.2+ (3D titles; falls back to 2D type without it) and `yt-dlp` (live reference discovery;
falls back to the curated library). Outputs are written relative to the directory you run from, so from
the submission fork's root it is `node apps/Cut36/cut36.js briefs/<brief>.md`.

| Option | Effect |
|---|---|
| `--type ugc\|launch\|motion` | Force the film type (default: the director chooses) |
| `--ref <reference id>` | Pin the reference edit (default: the scout chooses and the director confirms by eye) |
| `--asset <file>` (repeatable) | Supply your own product shots, interface captures or logo |
| `--out <dir>` | Output root (default `outputs`) |
| `--fast` | One review pass and fewer script drafts, for a tight deadline |
| `--no-voice` | A silent, music-driven film |

| Environment | Default | Meaning |
|---|---|---|
| `FAL_KEY` | — | Required. Generation, voice, music, transcription and reasoning all run on fal |
| `CUT36_FAL_FLOOR` | `40` | Never let the fal balance fall below this many USD |
| `CUT36_RUN_CAP` | `9` | A guide figure for one film's generation spend, USD (not a gate: a film under way is allowed to finish) |
| `CUT36_R2V_RES` | `720p` | Resolution of generated footage (`480p` for cheap drafts) |
| `CUT36_LLM` | `auto` | `fal` = reasoning only through fal's router; `auto` = fal first, local Claude Code if fal's request slots stay blocked; `local` = prefer the local model |

## What a run does

1. **Research** — opens the brief's URL as a phone, strips pop-ups, captures the site, downloads real
   product images (and a store's product feed where there is one), reads the brand's colours and words.
2. **Format** — the director picks UGC, launch or motion graphics for this product.
3. **Discovery** — the scout searches live for real ads and launch films in the product's category and
   reads public directories of launch films (including posts on X); candidates are measured (views,
   likes, comments, reposts, followers), shortlisted for relevance, downloaded and analysed. The director
   then looks at the top candidates' frames and confirms or overrides the pick.
4. **Script** — written, then gated by a reviewer: a cold reader who is told nothing must be able to say
   what the product is and does; an executive-producer rubric scores it; it is rewritten until it passes.
5. **Film** —
   - *launch*: the reference edit and the real product photos go to a reference-to-video model with a
     directed shot list (one world, a camera move and a handover per shot); a 3D title is built in Blender
     and composited above the subject;
   - *UGC*: a generated creator speaks the script to camera holding the real product;
   - *motion graphics*: bespoke scenes are authored in code for the product's mechanism and checked on
     stills by a design reviewer; clips are generated from keyframes on the real product.
6. **Edit** — cuts follow the spoken phrases (or the take's real cut points); the transition master
   chooses and renders every join; captions come from the voice; music is ducked under it.
7. **Review** — the cold viewer watches the export, the reviewer scores it, and the fixes are carried
   out; up to three rounds. The best-scoring version is the final.

Every reasoning call, generation, render and check is in `traces.json`.

## The studio

```bash
npm run web        # http://localhost:3636
npm start          # the same studio in a desktop window (Electron)
```

Drop a clip or type a brief. The Autonomous toggle decides whether the director asks (kind of edit,
feel, track, reference) or just makes it. Select any part of the timeline and say what should change.

## Discovery on its own

```bash
node scripts/discover.js --brief "launch film for an oat milk brand" --format launch --live --summary
node scripts/scout-check.js                    # format-identification regression cases
```

`scripts/discover.js` emits the team's signal contract (`cut36.signal/v1`); `POST /api/discover` is the
same adapter over HTTP. See `docs/handoff-platform-discovery.md` for what each platform exposes.

## MCP

`.mcp.json` registers two stdio servers for any MCP client: `cut36-studio` (motion graphics, looks,
compositing, edit analysis, discovery, and directing a whole film through the running app) and
`cut36-blender` (templates, stills, custom `bpy` scenes).
