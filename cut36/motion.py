"""Animate one selected still using the fal Wan 2.2 Turbo image-to-video endpoint."""

import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlsplit


MODEL = "fal-ai/wan/v2.2-a14b/image-to-video/turbo"
OPTIONS = {"resolution": "480p", "aspect_ratio": "9:16", "acceleration": "regular",
           "enable_safety_checker": True, "enable_output_safety_checker": True}


def _remaining(deadline):
    left = deadline - time.monotonic()
    if left <= 0:
        raise RuntimeError("Hero motion exceeded its time budget.")
    return left


def _run(command, deadline, stage, stdin=None):
    try:
        proc = subprocess.run(command, input=stdin, capture_output=True, timeout=_remaining(deadline))
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{stage} exceeded the hero-motion deadline.") from None
    if proc.returncode:
        raise RuntimeError(f"{stage} failed (exit {proc.returncode}).")
    return proc.stdout


def _transfer(url, path, deadline, limit, payload=None, key=None):
    # Keep credentials and signed result URLs out of process argument lists.
    config = f'url = {json.dumps(url)}\n'
    args = ["curl", "--disable", "--silent", "--fail", "--globoff", "--proto", "=https",
            "--max-filesize", str(limit), "--output", str(path), "--config", "-"]
    if payload:
        config += f'header = "Authorization: Key {key}"\n'
        args += ["--header", "Content-Type: application/json", "--data-binary", f"@{payload}"]
    _run(args, deadline, "fal hero inference" if payload else "fal hero download", config.encode())
    if not path.is_file() or not 0 < path.stat().st_size <= limit:
        raise RuntimeError("fal returned an empty or oversized hero response.")


def animate(image: Path, prompt: str, destination: Path) -> dict:
    deadline = time.monotonic() + 140
    key = os.environ.get("FAL_KEY", "").strip()
    if not key or any(c in key for c in '\r\n"\\'):
        raise RuntimeError("Set a valid FAL_KEY to animate a hero shot.")
    if not prompt.strip() or destination.suffix.lower() != ".mp4":
        raise ValueError("Hero motion needs a prompt and an MP4 destination.")
    if not 0 < image.stat().st_size <= 8_000_000:
        raise ValueError("Hero still must fit within 8 MB.")
    raw = image.read_bytes()
    if raw.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    else:
        raise ValueError("Hero still must be JPEG or PNG.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as tmp:
        work = Path(tmp)
        payload, result, clip = work / "input.json", work / "receipt.json", work / "hero.mp4"
        arguments = {**OPTIONS, "prompt": prompt}
        encoded = base64.b64encode(raw).decode("ascii")
        payload.write_text(json.dumps({**arguments, "image_url": f"data:{mime};base64,{encoded}"}))
        _transfer(f"https://fal.run/{MODEL}", result, deadline, 1_000_000, payload, key)
        try:
            url = json.loads(result.read_bytes())["video"]["url"]
            parsed = urlsplit(url)
            if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError
        except (KeyError, ValueError, TypeError, AttributeError):
            raise RuntimeError("fal returned an invalid hero video URL.") from None
        _transfer(url, clip, deadline, 32_000_000)
        with clip.open("rb") as stream:
            if stream.read(12)[4:8] != b"ftyp":
                raise RuntimeError("fal did not return an MP4 file.")
        probe = _run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                      "stream=width,height,duration,nb_frames", "-of", "json", str(clip)],
                     deadline, "Hero stream inspection")
        try:
            stream = json.loads(probe)["streams"][0]
            width, height = int(stream["width"]), int(stream["height"])
            duration = float(stream["duration"])
            if not (0 < width <= 4096 and 0 < height <= 4096 and 0 < duration <= 30
                    and int(stream["nb_frames"]) >= 2):
                raise ValueError
        except (KeyError, IndexError, TypeError, ValueError):
            raise RuntimeError("Hero video has invalid dimensions, duration or frame count.") from None
        _run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(clip),
              "-map", "0:v:0", "-f", "null", "-"], deadline, "Hero frame decode")
        digest = hashlib.sha256(clip.read_bytes()).hexdigest()
        clip.replace(destination)
    return {"model": MODEL, "tool": "fal.run", "arguments": {
                **arguments, "source": image.name, "source_sha256": hashlib.sha256(raw).hexdigest()},
            "result": {"filename": destination.name, "sha256": digest,
                       "width": width, "height": height, "duration_seconds": duration}}
