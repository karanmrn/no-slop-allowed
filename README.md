# Cut36

Cut36 accepts a product brief and directs a short portrait film. The director proposes treatments, selects one from the evidence in the brief and plans three shots. The harness generates original frames with fal, checks for flat or repeated imagery, assembles the edit with captions and sound, and writes a decision trace beside the MP4.

[Watch the four starter films and inspect their traces](outputs/README.md).

## Download the desktop app

[Download Cut36 for macOS or Windows](https://karanmrn.github.io/no-slop-allowed/). The Mac distribution includes a universal DMG and a Terminal installer. The Windows distribution is a per-user x64 EXE.

```sh
curl -fsSL https://github.com/karanmrn/no-slop-allowed/releases/latest/download/install.sh | sh
```

This fork contains the [macOS app](apps/Cut36/desktop), [Windows packaging](apps/Cut36/windows), [download page](apps/Cut36/docs/index.html), [discovery and crew workflow](apps/Cut36/skills.md), [credited reference library](apps/Cut36/references/catalogue.md) and [Div's studio pipeline](apps/Cut36/server/pipeline.js). The packaged studio uses the Python judging harness at the repository root. Div's Node studio can also be run from `apps/Cut36` using its own package scripts. The [two-minute demo](DEMO.md) is the team's presentation plan.

## Connect Claude or ChatGPT

Start a film from chat, inspect both openings, and save the version to export from the desktop studio. [Install the Claude plugin or connect ChatGPT](docs/MCP.md).

## Open the screening room

After installing the dependencies below, run `.venv/bin/python studio.py` and open the local address it prints. Type the product and objective, click **Make the cut**, then compare the openings in the player. Selecting an opening saves it for playback, download and sharing. Creator footage keeps its original synchronized edit. [Screening room details](STUDIO.md).

## Run a brief

Install Python 3.10 or newer, FFmpeg and FFprobe. Set `FAL_KEY` in the launching environment. On a Mac with Homebrew, `brew install ffmpeg` supplies both media tools.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py briefs/03-minor-figures.md
```

The command prints the paths to the video and trace. Runs use separate folders under `outputs/`. The default director compares concepts using a language model through fal. If it cannot obtain a valid plan, it records the reason and uses the local catalogue. Use `--direction catalogue --seed 36` to replay the starter direction and requested image seeds, or `--output /path/to/folder` to choose another destination. A failed run exits nonzero and leaves its partial trace for diagnosis.

Supply optional evidence with `--signals path/to/signals.json`. Div can provide observed metrics and an edit note for each reference. Ved can provide relevant audience questions with confidence and a source. See [the synthetic input example](docs/signals.example.json). A music preference filters incoming references by track. To use your own recording as the soundtrack, add `--music-file path/to/your-track.wav`. Cut36 loops or trims it to the video length and fades the ends.

## Official hackathon brief

**36 Labs × fal**
Ramen Space, Saturday 28 November 2026

## Why we are here

Generating a video from a prompt takes thirty seconds. Knowing what to make, how to compose it and whether it actually engages the viewer is the unsolved problem.

36 Labs works on creative judgment and reasoning, teaching models what captures human attention. fal gives you one API for frontier image, video and audio models. Today is about pushing past default AI output.

## The challenge

Build a system that takes a brief describing what to promote and produces a finished video worth watching.

What shape it takes is up to you. It can be a set of agent skills, a TypeScript or Python loop, a multi-agent workflow, a Remotion or Blender pipeline, or anything else that fits the problem. How you get from brief to final video is yours to figure out.

## Input and scope

Each input describes what is being promoted and the objective, without creative direction. What kind of piece you make and how your system gets there is up to you.

- **Passable input**: your system must accept a passed-in brief and run end to end without interactive Q&A
- **Hidden briefs**: 20 minutes before the submission deadline we will release hidden briefs. You run your system on them locally and include those outputs in your submission
- **Starter briefs**: sample briefs live in [`briefs/`](briefs/) so you can test while you build
- **Open format**: think across different video modalities and what frontier capabilities can actually do (images, AI-generated video, code-driven visuals and anything else)
- **Open stack**: any language, framework, skill setup or agent architecture is fair game

## What makes a strong harness

- **Reusable**: it should run multiple times and produce fresh, creative results rather than the same output with minor variations
- **Adaptable**: it should respond effectively to different inputs, including the hidden briefs used during judging
- **High quality**: each output should be polished, engaging and clearly tailored to the brief
- **Creatively diverse**: it should demonstrate range by producing visually distinct content across different briefs and runs
- **Reliable but flexible**: the process should work consistently while leaving room for varied and original results

## Repo layout

```text
.
├── README.md            # This brief
├── SUBMISSION.md        # Fill this in before the submission deadline
├── traces.example.json  # Example trace structure
├── briefs/              # Starter briefs
└── outputs/             # Put rendered videos and traces.json here
```

## What you submit

1. Fork this repository and add your fork on the Your team page of the [hackathon portal](https://hack.36labs.ai/team) straight away
2. Build everything today in your fork. Commit as often as you can and push to GitHub as you go: it helps judges see what you're working on
3. 20 minutes before the deadline, run your system on the hidden briefs we release without manually editing the outputs
4. Fill in [`SUBMISSION.md`](SUBMISSION.md) with your hidden-brief outputs and how your system works
5. Check your fork URL on the hackathon portal is up to date before the deadline

Every hidden-brief run must produce two artifacts:
1. **Video output**: the final rendered video chosen by your system
2. **`traces.json`**: a structured JSON log of how the video was made, covering steps, inputs and outputs, prompts and tool calls

See [`traces.example.json`](traces.example.json) for a minimal shape. Add any extra fields that show how your system works.

If a video file is too large for GitHub (>100 MB), keep `traces.json` in the repo and link the video in `SUBMISSION.md`.

## Finalist presentations

The top eight teams will be invited to present their work. Please prepare a two-minute presentation in advance so you are ready if your team is selected.

Schedule, judging criteria, prizes, team setup and fal credits are on the hackathon portal.
