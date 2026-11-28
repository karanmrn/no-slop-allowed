"""Render a storyboard-led portrait short with synchronized audio through fal."""
import base64
import hashlib
import json
import sqlite3
import subprocess
import time
from pathlib import Path

from . import edit_plan, final_review, motion, storyboard_choice
from .editor import CLIP_SECONDS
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


def _verify_movie(movie):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(movie),
                    "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], check=True)
    duration = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration",
        "-of", "default=nk=1:nw=1", str(movie),
    ]))
    if not 10 <= duration <= 60 or abs(duration - CLIP_SECONDS) > 0.25:
        raise RuntimeError(f"fal returned a {duration:.2f}-second film for a {CLIP_SECONDS}-second request.")
    return duration


def render(brief, treatment, folder, brand_asset=None):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    # A server can restart while its original worker is still rendering.
    with sqlite3.connect(folder / ".render-lock", timeout=1050) as lock:
        lock.execute("BEGIN IMMEDIATE")
        _render_locked(brief, treatment, folder, brand_asset)


def _render_locked(brief, treatment, folder, brand_asset):
    trace_path = folder / "traces.json"
    trace = json.loads(trace_path.read_text()) if trace_path.exists() else {
        "brief": brief, "treatment": treatment, "steps": []}
    if trace["brief"] != brief or trace["treatment"] != treatment:
        raise ValueError("This render directory belongs to a different brief.")
    movie = folder / "final.mp4"
    if trace.get("status") == "complete" and movie.is_file():
        return
    trace["status"] = "running"
    trace.pop("error", None)
    trace["progress"] = "Generating and comparing two storyboards with fal…"

    def checkpoint():
        staged = folder / ".trace.tmp"
        staged.write_text(json.dumps(trace, indent=2))
        staged.replace(trace_path)

    def record(name, **data):
        trace["steps"] = [s for s in trace["steps"] if s["name"] != name]
        trace["steps"].append(dict(name=name, **data))
        checkpoint()

    checkpoint()
    try:
        direction = TREATMENTS[treatment]
        timeline = edit_plan.plan(brief, treatment)
        record("Check shot timing and title readability", plan=timeline)
        board, choice = storyboard_choice.choose(brief, treatment, direction, folder, brand_asset=brand_asset)
        trace["storyboard_choice"] = choice
        record("Choose a storyboard", winner=choice["winner"], reason=choice["reason"])
        instruction = (f"Make a finished vertical promotional short for this brief:\n{brief}\n{direction} "
                       f"Follow the winning board and this edit plan: {json.dumps(timeline['shots'])}. "
                       "Fill each shot edge to edge. Synchronize original music and sound. Identify the subject clearly.")
        args = dict(prompt=instruction, duration=str(timeline["duration"]), resolution="720p", aspect_ratio="9:16", task="reference", generate_audio=True)
        trace["progress"] = f"Rendering the {CLIP_SECONDS}-second film and soundtrack with fal…"
        record("Direct film and sound", model=MODEL, arguments=args)
        if not movie.is_file():
            image = "data:image/jpeg;base64," + base64.b64encode(board.read_bytes()).decode()
            result = queue_json(MODEL, dict(args, image_urls=[image]), timeout=850, checkpoint=folder / ".video-job.json")
            trace["progress"] = "Downloading and checking your film…"
            checkpoint()
            partial = folder / ".download.mp4"
            motion._transfer(result["video"]["url"], partial, time.monotonic()+90, 100_000_000)
            _verify_movie(partial)
            partial.replace(movie)
        trace["progress"] = "Reviewing the final edit…"
        checkpoint()
        if not any(s["name"] == "Review the exported film" for s in trace["steps"]):
            record("Review the exported film", review=final_review.review(brief, movie))
        trace["duration_seconds"] = _verify_movie(movie)
        record("Verify final export", sha256=hashlib.sha256(movie.read_bytes()).hexdigest())
        trace["status"] = "complete"
    except Exception as error:
        trace.update(status="failed", error=str(error))
        raise
    finally:
        trace.pop("progress", None)
        checkpoint()
