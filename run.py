"""Run Cut36 on a product brief and retain the complete decision trail."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import secrets
import sys
import threading
import time
from uuid import uuid4

from cut36 import adaptive, critic, director, discovery, editor, footage, graphics, motion, provider, screening, scout, signals, soundtrack, trend_handoff, variants


def now():
    return datetime.now(timezone.utc).isoformat()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brief", type=Path)
    parser.add_argument("--output", type=Path, default=Path("outputs"))
    parser.add_argument("--signals", type=Path, help="Optional reference and audience evidence JSON")
    parser.add_argument("--footage", type=Path, help="Edit a local creator recording")
    parser.add_argument("--music-file", type=Path, help="Replace the score with a local audio file")
    parser.add_argument("--music", default="", help="Find references with this credited track")
    parser.add_argument("--format", default="", help="Preferred reference format")
    parser.add_argument("--still", action="store_true", help="Use still imagery and editorial camera moves")
    parser.add_argument("--direction", choices=["adaptive", "catalogue"], default="adaptive")
    parser.add_argument("--seed", type=int, default=None)
    from cut36 import short_film, storyboard_engine
    parser.add_argument("--engine", choices=["standard", "storyboard-first"], default="standard")
    parser.add_argument("--treatment", choices=short_film.TREATMENTS)
    parser.add_argument("--resume-folder", type=Path)
    parser.add_argument("--brand-image", type=Path)
    args = parser.parse_args()
    brief = args.brief.read_text(encoding="utf-8-sig").strip()
    if not brief:
        parser.error("The brief is empty.")
    if args.engine == "storyboard-first":
        if args.resume_folder or args.still:
            parser.error("The storyboard crew requires a fresh motion render.")
        storyboard_engine.render(
            brief, args.output / f"{args.brief.stem}-{uuid4().hex[:8]}",
            treatment=short_film.TREATMENTS.get(args.treatment), reference_format=args.format,
            track=args.music, footage=args.footage, brand_image=args.brand_image,
            music_file=args.music_file, evidence=args.signals,
        )
        return 0
    if args.treatment:
        short_film.render(brief, args.treatment, args.resume_folder or args.output / f"{args.brief.stem}-{uuid4().hex[:8]}", args.brand_image)
        return 0
    seed = args.seed if args.seed is not None else secrets.randbelow(2**30)
    folder = args.output / f"{args.brief.stem}-{uuid4().hex[:8]}"
    folder.mkdir(parents=True)
    movie = folder / "final.mp4"
    trace = dict(brief=str(args.brief), seed=seed, started_at=now(), steps=[])
    trace_path = folder / "traces.json"

    def checkpoint():
        temp = trace_path.with_suffix(".tmp")
        temp.write_text(json.dumps(trace, indent=2, default=str, ensure_ascii=False))
        temp.replace(trace_path)

    trace_lock = threading.Lock()

    def step(name, started, inputs, outputs, model=None, prompt=None, calls=None):
        with trace_lock:
            trace["steps"].append(dict(id=f"step-{len(trace['steps']) + 1}", name=name,
                                       model=model, inputs=inputs, prompt=prompt,
                                       tool_calls=calls or [], outputs=outputs,
                                       duration_ms=round(1000 * (time.monotonic() - started))))
            checkpoint()

    def phase(message):
        with trace_lock:
            trace["progress"] = message
            checkpoint()

    phase("Finding references for your brief…")
    try:
        start = time.monotonic()
        if args.music_file:
            soundtrack.validate(args.music_file)
        supplied = json.loads(args.signals.read_text()) if args.signals else {}
        if not isinstance(supplied, dict) or not isinstance(supplied.get("preferences", {}), dict):
            raise ValueError("Signal input and preferences must be JSON objects.")
        from_scout = "schema" in supplied
        if from_scout:
            supplied = trend_handoff.normalize(supplied)
        preferences = dict(supplied.get("preferences", {}))
        if args.music:
            preferences["music"] = args.music
        if args.format:
            preferences["format"] = args.format
        if not from_scout and not supplied.get("references"):
            try:
                team_evidence, unavailable = scout.discover(brief, preferences, bool(args.footage))
            except OSError:
                team_evidence, unavailable = None, "Discovery could not start."
            if team_evidence and team_evidence["references"]:
                preferences = {**team_evidence["preferences"], **preferences}
                supplied = {**team_evidence, "audience": supplied.get("audience", team_evidence["audience"])}
                from_scout = True
            else:
                step("Use bundled discovery", start, {}, {
                    "reason": unavailable or "Discovery returned no usable references.",
                    "provenance": team_evidence["provenance"] if team_evidence else None,
                })
        if from_scout or supplied.get("references"):
            evidence = dict(supplied, preferences=preferences)
            source = supplied.get("provenance", str(args.signals))
        else:
            evidence = discovery.discover(brief, music=preferences.get("music", ""),
                                          format=preferences.get("format", ""))
            evidence["audience"] = supplied.get("audience", [])
            source = evidence["provenance"]
        decision = signals.choose(evidence)
        step("Choose reference and audience evidence", start, {"source": source},
             {"decision": decision, "reference_candidates": evidence.get("references", [])})
        start = time.monotonic()
        phase("Planning the storyboard…")
        plan = None
        fal_connected = bool(os.environ.get("FAL_KEY", "").strip())
        if fal_connected and args.direction == "adaptive":
            try:
                plan, receipt = adaptive.choose(brief, seed, decision)
            except RuntimeError as exc:
                step("Creative director unavailable", start, {"brief": brief},
                     {"reason": str(exc), "fallback": "catalogue"}, model=adaptive.MODEL)
            else:
                step("Choose creative direction", start, {"brief": brief, "seed": seed}, plan,
                     model=receipt["model"], prompt=receipt["arguments"]["prompt"], calls=[receipt])
        if plan is None:
            start = time.monotonic()
            plan = director.plan(brief, seed)
            step("Choose catalogue direction", start, {"brief": brief, "seed": seed}, plan)
        plan = signals.apply_decision(plan, decision)
        beats = plan["beats"]

        def image(index, prompt, offset=0):
            suffix = "-alternate" if offset else ""
            path = folder / f"shot-{index + 1}{suffix}.jpg"
            shot_seed = (seed + index + offset) % (2**31)
            started = time.monotonic()
            for attempt in range(3):
                try:
                    receipt = provider.generate(prompt, path, shot_seed)
                    break
                except RuntimeError as exc:
                    if "HTTP 429" not in str(exc) or attempt == 2:
                        raise
                    step("Wait for fal capacity", started, {"shot": index + 1},
                         {"attempt": attempt + 1, "delay_seconds": 2 ** (attempt + 1)})
                    time.sleep(2 ** (attempt + 1))
            step("Generate shot", started, {"shot": index + 1}, {"asset": str(path)},
                 model=receipt["model"], prompt=prompt, calls=[receipt])
            return path

        motion_clips = {}
        source_audio = None
        requested_format = preferences.get("format", "").casefold().strip()
        graphics_requested = requested_format in {"graphics", "motion graphics", "motion-graphics", "motion_graphics", "motion"}
        if not fal_connected and not args.footage and not graphics_requested:
            graphics_requested = True
            step("Choose local motion graphics", time.monotonic(), {"brief": brief},
                 {"reason": "The studio is using its local graphics renderer."})
        if args.footage:
            start = time.monotonic()
            edit = editor.EDITS.get(plan.get("edit_profile", plan["selected_concept"]), editor.DEFAULT_EDIT)
            phase("Preparing your footage…")
            images, motion_clips, receipt = footage.prepare(args.footage, folder, edit_frames=edit.frames)
            source_audio = receipt["audio"]["path"]
            step("Cut creator footage", start, {"source": args.footage.name}, receipt)
        elif graphics_requested:
            start = time.monotonic()
            phase("Rendering motion graphics…")
            images, motion_clips, receipt = graphics.create(plan, folder)
            step("Animate a product graphic", start, {"concept": plan["selected_concept"]}, receipt)
        else:
            phase(f"Generating {len(beats)} storyboard images…")
            images = [None] * len(beats)
            with ThreadPoolExecutor(max_workers=3) as workers:
                shots = {workers.submit(image, i, beat["image_prompt"]): i for i, beat in enumerate(beats)}
                for completed, future in enumerate(as_completed(shots), start=1):
                    images[shots[future]] = future.result()
                    phase(f"Generating storyboard images · {completed} of {len(beats)} ready")
        start = time.monotonic()
        observation = critic.assess(images)
        step("Compare generated frames", start, {"frames": images}, observation)
        def screen(frames):
            started = time.monotonic()
            try:
                verdict, calls = screening.review(brief, beats, frames)
            except RuntimeError as exc:
                step("Visual screening unavailable", started, {"frames": frames}, {"reason": str(exc)})
                return None
            step("Screen the storyboard against the brief", started, {"frames": frames}, verdict,
                 model=screening.MODEL, prompt=calls[-1]["arguments"]["prompt"], calls=calls)
            return verdict

        phase("Checking the storyboard…")
        verdict = screen(images) if fal_connected and not args.footage else None
        retry = observation["retry_indices"]
        correction = "Change the camera distance and separate the subject from the background."
        if verdict and min(verdict["scores"]) <= 2:
            weakest = verdict["scores"].index(min(verdict["scores"]))
            if not retry or retry == [weakest]:
                retry = [weakest]
                correction = verdict["correction"]
        for index in ([] if motion_clips else retry):
            prompt = beats[index]["image_prompt"] + " Reshoot direction: " + correction
            phase(f"Refining storyboard image {index + 1}…")
            alternative = image(index, prompt, offset=1000)
            revised = images.copy()
            revised[index] = alternative
            start = time.monotonic()
            comparison = critic.assess(revised)
            revised_verdict = screen(revised) if verdict else None
            accepted = not comparison["retry_indices"]
            if verdict and revised_verdict:
                accepted = accepted and revised_verdict["scores"][index] >= verdict["scores"][index]
            elif verdict:
                accepted = accepted and bool(observation["retry_indices"])
            if accepted:
                images = revised
            step("Choose between edits", start, {"original_problem": observation["reason"]},
                 {"accepted_alternate": accepted, "inspection": comparison, "selected": images})
        start = time.monotonic()
        if not motion_clips and not args.still:
            phase(f"Animating storyboard shots with Kling · 0 of {len(beats)} processed")
            with ThreadPoolExecutor(max_workers=3) as workers:
                pending = {}
                for index, (still, beat) in enumerate(zip(images, beats)):
                    clip = folder / f"shot-{index + 1}-motion.mp4"
                    prompt = ("One continuous shot. Animate the physical action while preserving "
                              "the subject and composition. " + beat["image_prompt"])
                    started = time.monotonic()
                    future = workers.submit(motion.animate, still, prompt, clip)
                    pending[future] = (index, clip, prompt, started)
                for completed, future in enumerate(as_completed(pending), start=1):
                    index, clip, prompt, started = pending[future]
                    try:
                        call = future.result()
                    except (RuntimeError, OSError, ValueError) as exc:
                        step("Retain storyboard frame", started, {"shot": index + 1},
                             {"reason": str(exc)}, model=motion.MODEL, prompt=prompt)
                    else:
                        motion_clips[index] = clip
                        step("Animate storyboard shot", started, {"shot": index + 1},
                             {"clip": str(clip)}, model=call["model"], prompt=prompt, calls=[call])
                    phase(f"Animating storyboard shots with Kling · {completed} of {len(pending)} processed")
        phase("Editing and exporting your video…")
        audio_file = args.music_file or (Path(source_audio) if source_audio else None)
        manifest = variants.publish(plan, images, folder, motion_clips=motion_clips,
                                    audio_file=audio_file, creator_footage=bool(args.footage), step=step)
        trace.update(output_video=str(movie), cuts=manifest["cuts"], recommended=manifest["recommended"],
                     status="complete")
    except Exception as exc:
        trace.update(status="failed", error=str(exc))
        print(f"Run failed: {exc}", file=sys.stderr)
    finally:
        trace.pop("progress", None)
        trace["finished_at"] = now()
        checkpoint()
        print(trace_path)
    if trace["status"] == "complete":
        print(movie)
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
