# Submission

Fill this in before the submission deadline and submit your fork link through the hackathon portal.

## Team

- **Team name**: Cut36
- **Members**: Karan, Ved and Div
- **Hidden brief(s) run**:

## How it works

Cut36 selects a treatment from the product evidence and a run seed, generates three original portrait frames with fal and checks for flat or near-identical shots. It can reshoot a weak frame, compare the results and retain the selected sequence. The editor composes captions and sound, encodes an MP4 and samples the final export. Each run records its prompts, tools and creative decisions.

## How to run

Use Python 3.10+, ffmpeg and ffprobe. Set the team fal credential in the environment. The command prints the output paths.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py briefs/01-ep-133.md
```

Required environment variables (names only, no keys):
- `FAL_KEY`

## Outputs

Include the final video (repo path or public link) and `traces.json` path for each hidden brief:

| Brief | Final video | Trace |
|---|---|---|
| Hidden brief 1 | | |
| Hidden brief 2 | | |

## Notes for judges

Anything worth flagging about what worked, what broke or what you would build next.
