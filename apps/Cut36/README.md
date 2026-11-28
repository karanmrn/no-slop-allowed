# Cut36

Cut36 is a creative video harness for the **No Slop Allowed** hackathon by 36 Labs and fal. Give one director a brief such as *“Launch my Dalston bakery like a club opening.”* The intended output is a short film, a reference you can play beside it, and a revised cut showing what the crew improved.

**Available today.** Enter a brief and make an eight-second portrait motion-graphics study on your Mac. Inspect its curated reference, revise the brief, share an MP4, or send a new brief from a paired phone. The download includes ten credited reference films, their edit recipes and a local H.264 renderer. Live trend discovery, provider-generated footage and autonomous creative critique remain planned. [Vision and milestones](vision.md)

## Production harness roadmap

1. **Describe the idea.** The prompt is enough. Add a song to find examples using that recording, choose a format to find comparable edits, or supply both. A creator can also pin a reference or upload their footage.
2. **Pick a reference.** The scout distinguishes human-led edits, motion graphics and launch films. It finds comparable examples by creative mechanics and music, then compares available engagement. The demo starts with a labelled curated library.
3. **Plan the shots.** The lead hears independent pitches. Jev classifies audience comments so a specific reaction can inform the first draft. The lead maps the chosen pitch onto the reference's timing, framing, captions and reveal.
4. **Render and revise.** The producer uses fal for missing visuals. The editor assembles footage, graphics and audio with FFmpeg. The critic watches the actual export, names a timecoded issue, and requests a targeted change. The creator can compare the reference, draft and revision.

## Install Cut36 on your Mac

On macOS 14 or newer, run this in Terminal. It downloads the universal Mac app, verifies the archive checksum and bundle signature, installs under `~/Applications`, and opens Cut36. The reference library is included. This is an ad-hoc signed preview build.

~~~sh
curl -fsSL https://github.com/karanmrn/Cut36/releases/download/v0.2.1/install.sh | sh
~~~

For a manual install, download the ZIP and checksum from [GitHub Releases](https://github.com/karanmrn/Cut36/releases). The source checkout is optional.

## Make and share a first cut

1. Open **New brief**, type your idea, and click **Make first cut**. To inspect the suggested source first, choose **Preview reference**.
2. Play the result in the screening room. Edit its post caption, then use **Share video** for the Mac share sheet or **Draft on X** for a captioned post draft. Drag the selected MP4 from Finder into the X draft to attach it.
3. To generate on a phone, choose **Connect phone → Start phone access**. Scan the QR code on the same trusted Wi-Fi and keep Cut36 open on the Mac. The phone browser submits the brief, previews the rendered movie and downloads it. Choose **Stop access** on the Mac to end the session.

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

## Competition studio runtime (v0.3.0)

The installer prepares the bundled studio under `~/Library/Application Support/Cut36/competition/current`. Run `.venv/bin/python studio.py` from that directory with its `.venv/bin` first on PATH. Generated films persist in the sibling `outputs` directory across upgrades. A separate developer checkout and its virtual environment remain available.

Setup uses Python 3.10+, Pillow 10.1–12.x, ffmpeg and ffprobe. When local tools are unavailable it downloads a checksum-verified Miniforge installer and creates a private conda-forge environment under `~/.cut36`. If bootstrap fails, the native app stays installed and the installer prints the retry command.

To package, set `CUT36_HARNESS_REF` to the full approved commit SHA reachable from the competition repository's main branch and run `desktop/distribution/package.sh v0.3.0 /absolute/output`. To test the generated installer locally, set `CUT36_INSTALL_ZIP` to the generated ZIP, set `HOME` and `CUT36_INSTALL_DIR` to disposable directories, and set `CUT36_NO_OPEN=1`.
