"""Render a storyboard-led portrait short with synchronized audio through fal."""
import base64
import hashlib
import json
import secrets
import subprocess
import time
from pathlib import Path

from . import motion, provider
from .fal_queue import queue_json

MODEL = "bytedance/seedance-2.5/flash/reference-to-video"
TREATMENTS = {
    "craft": "Observe a maker's hands. Begin with a tactile detail; pull back to reveal what it becomes. Sound carries the reveal.",
    "archive": "Create a physical museum installation. Travel from the earliest detail in the brief into its present-day counterpart in one match cut.",
    "editorial": "Build a graphic editorial film from the subject's own objects. One impossible transformation, restrained type, a confident final hold.",
    "launch": "Introduce a challenge, show the participants doing the work, reveal the result. Use a rhythmic environment and a decisive ending.",
    "pov": "Tell the story from one participant's handheld viewpoint. Start at the door, show one surprising detail, then pay it off.",
    "portrait": "Create a city portrait with cinematic night photography, graphic album references and an original instrumental score. Avoid impersonation or sampled recordings.",
}


def render(brief, treatment, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=False)
    trace = {"brief": brief, "treatment": treatment, "steps": [], "status": "running"}

    def checkpoint():
        staged = folder / ".trace.tmp"
        staged.write_text(json.dumps(trace, indent=2))
        staged.replace(folder / "traces.json")

    checkpoint()
    try:
        direction = TREATMENTS[treatment]
        prompt = f"Design a three-panel cinematic storyboard for this brief:\n{brief}\nDirection: {direction} Distinct opening, development and payoff. Use only supplied facts."
        board = folder / "storyboard.jpg"
        receipt = provider.generate(prompt, board, secrets.randbelow(2**30))
        trace["steps"].append({"name": "Generate storyboard", "call": receipt})
        checkpoint()
        instruction = f"Make a finished vertical promotional short for this brief:\n{brief}\n{direction} Use the reference as a storyboard. Each shot fills the screen. Hold the final image. Synchronize original sound and music. Identify the subject clearly."
        args = dict(prompt=instruction, duration="12", resolution="720p", aspect_ratio="9:16", task="reference", generate_audio=True)
        trace["steps"].append({"name": "Direct film and sound", "model": MODEL, "arguments": args})
        checkpoint()
        image = "data:image/jpeg;base64," + base64.b64encode(board.read_bytes()).decode()
        result = queue_json(MODEL, dict(args, image_urls=[image]), timeout=850)
        movie = folder / "final.mp4"
        motion._transfer(result["video"]["url"], movie, time.monotonic()+90, 100_000_000)
        subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(movie),"-map","0:v:0","-map","0:a:0","-f","null","-"], check=True)
        trace["steps"].append({"name":"Decode video and audio","sha256":hashlib.sha256(movie.read_bytes()).hexdigest()})
        trace["status"] = "complete"
    except Exception as error:
        trace.update(status="failed", error=str(error))
        raise
    finally:
        checkpoint()
