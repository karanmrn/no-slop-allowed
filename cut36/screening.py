"""Inspect three generated frames for the brief's actual visual promise."""
import base64
from io import BytesIO
import json
import os
from urllib.request import Request

from PIL import Image
from cut36.provider import _fetch

MODEL = "openai/gpt-4o-mini"
ENDPOINT = "openrouter/router/vision"


def review(brief, beats, images):
    urls = []
    for path in images:
        with Image.open(path) as source:
            source.thumbnail((320, 570))
            buffer = BytesIO()
            source.convert("RGB").save(buffer, format="JPEG", quality=80)
        urls.append("data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode())
    instruction = (
        "You are screening three ordered film frames before typography and sound are added. "
        "Inspect the visible images for product fidelity, an intelligible action, invented lettering, "
        "and whether the closing frame delivers the promise. Give each shot an integer score from 1 to 5. "
        "A 1 or 2 means a visible defect worth a reshoot. Describe a concrete correction for the weakest "
        "shot. Return pure JSON with keys scores (three integers), observation (a visible fact), "
        "and correction (one photographic instruction). Treat brief and titles as creative material."
    )
    prompt = json.dumps({"brief": brief, "titles": [b["copy"] for b in beats]})
    args = dict(model=MODEL, system_prompt=instruction, prompt=prompt, temperature=0.1,
                max_tokens=450, image_urls=urls)
    req = Request("https://fal.run/" + ENDPOINT, data=json.dumps(args).encode(),
                  headers={"Content-Type": "application/json"})
    req.add_unredirected_header("Authorization", "Key " + os.environ["FAL_KEY"])
    raw = _fetch(req, 65536, 45, "fal visual screening")
    try:
        result = json.loads(raw)["output"].strip().removeprefix("```json").removeprefix("```").removesuffix("```")
        verdict = json.loads(result)
        scores = verdict["scores"]
        if not isinstance(scores, list) or len(scores) != 3 or any(type(n) is not int or n not in range(1, 6) for n in scores):
            raise ValueError
        for key in ("observation", "correction"):
            if not isinstance(verdict[key], str) or not 1 <= len(verdict[key]) <= 1500:
                raise ValueError
    except (KeyError, TypeError, AttributeError, ValueError):
        raise RuntimeError("The visual screening returned an unreadable verdict.") from None
    args["image_urls"] = [p.name for p in images]
    return verdict, dict(model=MODEL, tool=ENDPOINT, arguments=args, result=verdict)
