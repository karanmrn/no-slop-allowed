# Cut36

Cut36 is a desktop studio for directing a short film from a brief. Each cut brings its brief, creative decisions, playable film and editable post caption into one workspace.

[Download Cut36](https://karanmrn.github.io/no-slop-allowed/) · [Competition repository and judging command](https://github.com/karanmrn/no-slop-allowed) · [Starter films and traces](https://github.com/karanmrn/no-slop-allowed/tree/main/outputs)

## Install

On macOS 14 or newer, download the universal DMG and drag Cut36 to Applications. The Mac build is ad-hoc signed and has not been notarized. The Terminal installer verifies the archive checksum and bundle signature before installing in `~/Applications`.

```sh
curl -fsSL https://github.com/karanmrn/no-slop-allowed/releases/latest/download/install.sh | sh
```

On 64-bit Windows, download the per-user EXE installer. It includes the Python and FFmpeg runtime. The release is unsigned. [Installers and checksums](https://github.com/karanmrn/no-slop-allowed/releases/latest)

## Connect to your assistant

Install the [Claude Desktop extension](https://github.com/karanmrn/no-slop-allowed/releases/latest/download/Cut36.mcpb), or follow the [Claude Code and ChatGPT connection guide](https://github.com/karanmrn/no-slop-allowed/blob/main/docs/MCP.md). The assistant can start a film, compare its openings, and save the cut you choose.

## Make and share a cut

1. Open a saved cut or start a new brief. The included film lets you try playback and sharing immediately.
2. Use the composer for your brief. Creative controls accept a reference format, track, evidence, your own source footage or a soundtrack. Generated photographic imagery uses your fal key.
3. Select the finished cut. Edit its caption and choose **Download MP4**, **Draft on X** or the available system sharing action. X opens with the caption filled in; attach the selected MP4 in the composer before posting.
4. On a Mac, phone pairing lets a browser on the same trusted network submit a brief and retrieve its cut.

## Run from source

On macOS 14 or newer with Swift 5.9+ installed, run `./desktop/open.sh` from the checkout. [Desktop design and provider handoffs](desktop/DESIGN.md)

## Start with the crew

Clone with the submodule to get the same FirstMate revision as the team.

~~~sh
git clone --recurse-submodules https://github.com/karanmrn/Cut36.git
cd Cut36
# For an existing clone
git submodule update --init --recursive
cd vendor/firstmate
codex
~~~

Claude Code or Grok can also run in the FirstMate home. Follow its onboarding, register the Cut36 checkout two directories above as the project, then give the director this first task:

> Read ../../GROK_BOT.md and ../../skills.md. Run the drill-001 scout assignment using ../../references. Return the chosen reference and the edit decisions that transfer to the new brief.

| Team resource | What it contains |
|---|---|
| [Vision](vision.md) | User experience, discovery rules, milestones and demo acceptance criteria |
| [Crew playbook](skills.md) | Role boundaries, handoffs, asset records and critique criteria |
| [Cut36 GrokBot charter](GROK_BOT.md) | Director instructions and a first scout assignment |
| [Reference catalogue](references/catalogue.md) | Ten credited originals, local MP4 links, classifications and recreation directions |
| [Reference data](references/reel-data.json) | Source URLs, audio labels, duration, dimensions, candidate cuts and observed counts |
| [Visual contact sheet](references/reel-contact-sheet.jpg) | Eight sampled frames per Reel, in catalogue order |
| [Metric notes](references/metrics-notes.md) | Definitions, availability and limits for ranking references |

The fork is pinned under vendor/firstmate. Cut36 owns the creative workflow in this repository and can advance the pinned fork as the crew integration evolves. The original creators are credited beside each Reel. Available engagement figures are a snapshot from 28 November 2026. Shares, reposts and views in this batch are unknown.

[Team FirstMate fork](https://github.com/karanmrn/firstmate) · [Kun Chen’s upstream FirstMate](https://github.com/kunchenguid/firstmate) · [Hackathon brief](https://luma.com/x0qhqiyl)

## Films made by hand

When a film has to match a reference's art style, the crew draws and animates it in code instead of generating it:

```bash
node scripts/brave-bridge.mjs serve                                   # once, for the reach tool
node scripts/reach.mjs ig-saved --out references/research/ig-saved.json   # your own saved reels, read-only
node cut36.js "A 15 second Nike motion-graphics film" --crew --ref references/x/Nexoxh-2126288284405919790.mp4
```

The engine, the method and a finished 13-cut example are in [handmade](handmade/README.md). The crew roles are in [skills.md](skills.md#the-handmade-crew). This route spends no generation credit and takes about an hour per film.

## Competition studio runtime (v0.3.0)

The installer prepares the bundled studio under `~/Library/Application Support/Cut36/competition/current`. Run `.venv/bin/python studio.py` from that directory with its `.venv/bin` first on PATH. Generated films persist in the sibling `outputs` directory across upgrades. A separate developer checkout and its virtual environment remain available.

Setup uses Python 3.10+, Pillow 10.1–12.x, ffmpeg and ffprobe. When local tools are unavailable it downloads a checksum-verified Miniforge installer and creates a private conda-forge environment under `~/.cut36`. If bootstrap fails, the native app stays installed and the installer prints the retry command.

To package, set `CUT36_HARNESS_REF` to the full approved commit SHA reachable from the competition repository's main branch and run `desktop/distribution/package.sh v0.3.0 /absolute/output`. To test the generated installer locally, set `CUT36_INSTALL_ZIP` to the generated ZIP, set `HOME` and `CUT36_INSTALL_DIR` to disposable directories, and set `CUT36_NO_OPEN=1`.
