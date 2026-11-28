"""Publish separately playable editorial choices using the finished storyboard assets."""
import json
from pathlib import Path
import shutil
import subprocess
import time

from . import editor, soundtrack


def _alternate(plan):
    opening = plan.get("signals", {}).get("opening") or {}
    focus = opening.get("focus", "detail")
    orders = {
        "context": ((0, 2, 1), "Context first"),
        "detail": ((1, 0, 2), "Detail first"),
        "action": ((1, 0, 2), "Action first"),
        "result": ((2, 0, 1), "Result first"),
    }
    order, title = orders.get(focus, orders["detail"])
    metadata = {"id": "signal", "title": title, "file": "signal.mp4"}
    if opening.get("source_url"):
        metadata["source_url"] = opening["source_url"]
    return metadata, order


def publish(plan, images, folder: Path, *, motion_clips, audio_file, creator_footage, step):
    story = {"id": "story", "title": "Story first", "file": "story.mp4",
             "reason": plan.get("rationale") or "Introduce the subject, show it in use, then reveal the result."}
    options = [(story, (0, 1, 2))]
    if not creator_footage:
        options.append(_alternate(plan))
    available = []
    for metadata, order in options:
        started = time.monotonic()
        path = folder / metadata["file"]
        inputs = {"cut": metadata["id"], "source_shots": [i + 1 for i in order]}
        try:
            opening = plan.get("signals", {}).get("opening") or {}
            context_open = metadata["id"] == "signal" and opening.get("focus") == "context"
            details = editor.render(plan, images, path, motion_clips=motion_clips,
                                    shot_order=order, quick_open=metadata["id"] == "signal",
                                    context_open=context_open)
            if audio_file:
                details["soundtrack"] = soundtrack.replace(path, audio_file)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            if metadata["id"] == "story":
                raise
            path.unlink(missing_ok=True)
            step("Alternate opening unavailable", started, inputs, {"error": str(exc), "kept": "story"})
            continue
        metadata["shots"] = [plan["beats"][i]["copy"] for i in order]
        if metadata["id"] == "signal":
            opening_shot = details["edit"]["timeline"][0]
            seconds = opening_shot["frames"] / editor.FPS
            framing = "Shows all three shots together" if context_open else f'Opens on “{opening_shot["copy"]}”'
            metadata["reason"] = f"{framing}, then cuts at {seconds:.2f} seconds."
        step("Edit " + metadata["title"], started, inputs, details)
        available.append(metadata)

    requested = plan.get("signals", {}).get("recommendation", "story")
    chosen = next((cut for cut in available if cut["id"] == requested), story)
    manifest = {"cuts": available, "recommended": chosen["id"], "selected": chosen["id"]}
    start = time.monotonic()
    staged_movie = folder / ".final.mp4"
    shutil.copyfile(folder / chosen["file"], staged_movie)
    staged_movie.replace(folder / "final.mp4")
    staged_manifest = folder / ".cuts.json"
    staged_manifest.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    staged_manifest.replace(folder / "cuts.json")
    step("Offer finished cuts", start, {"requested": requested}, manifest)
    return manifest
