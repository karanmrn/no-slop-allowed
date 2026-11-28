"""Generate one portrait frame with fal's synchronous FLUX.1 schnell endpoint."""

import hashlib
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


MODEL = "fal-ai/flux/schnell"
FRAME_SIZE = {"width": 576, "height": 1024}


def _fetch(request, limit, timeout, stage):
    try:
        with urlopen(request, timeout=timeout) as response:
            data = response.read(limit + 1)
    except HTTPError as error:
        raise RuntimeError(f"{stage} failed (HTTP {error.code}).") from None
    except (URLError, OSError) as error:
        raise RuntimeError(f"{stage} failed ({type(error).__name__}).") from None
    if not data or len(data) > limit:
        raise RuntimeError(f"{stage} returned an empty or oversized response.")
    return data


def generate(prompt: str, destination: Path, seed: int) -> dict:
    """Write one frame atomically and return traceable, credential-free metadata."""
    key = os.environ.get("FAL_KEY", "").strip()
    if not key:
        raise RuntimeError("Set FAL_KEY in the process environment to generate frames.")
    if not prompt.strip():
        raise ValueError("A frame prompt is required.")
    destination = Path(destination)
    formats = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg"}
    try:
        output_format = formats[destination.suffix.lower()]
    except KeyError:
        raise ValueError("Use a .png, .jpg or .jpeg frame destination.") from None
    args = {
        "prompt": prompt,
        "seed": seed,
        "image_size": FRAME_SIZE,
        "num_inference_steps": 4,
        "num_images": 1,
        "output_format": output_format,
    }
    request = Request(
        f"https://fal.run/{MODEL}",
        data=json.dumps(args).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    request.add_unredirected_header("Authorization", f"Key {key}")
    raw = _fetch(request, 1_000_000, 120, "fal inference")
    try:
        result = json.loads(raw)
        image_url = result["images"][0]["url"]
        if not isinstance(image_url, str) or urlsplit(image_url).scheme != "https":
            raise ValueError
    except (KeyError, IndexError, TypeError, ValueError):
        raise RuntimeError("fal did not return a valid image URL.") from None
    if any(result.get("has_nsfw_concepts") or []):
        raise RuntimeError("fal withheld the generated frame.")
    image = _fetch(image_url, 24_000_000, 30, "fal image download")
    signature = b"\x89PNG\r\n\x1a\n" if output_format == "png" else b"\xff\xd8\xff"
    if not image.startswith(signature):
        raise RuntimeError("The downloaded frame has an unexpected file format.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=destination.parent, delete=False) as staged:
        temporary = Path(staged.name)
        try:
            staged.write(image)
            staged.close()
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)
    return {
        "model": MODEL,
        "tool": "fal.run",
        "arguments": args,
        "result": {
            "filename": destination.name,
            "bytes": len(image),
            "sha256": hashlib.sha256(image).hexdigest(),
        },
    }
