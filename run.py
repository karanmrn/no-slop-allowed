"""Run Cut36 on a product brief and retain the complete decision trail."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
import secrets
import sys
import time
from uuid import uuid4

from cut36 import director, editor, provider


def now():
    return datetime.now(timezone.utc).isoformat()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brief", type=Path)
    parser.add_argument("--output", type=Path, default=Path("outputs"))
    parser.add_argument("--seed", type=int, default=None)
    args = parser.parse_args()
    brief = args.brief.read_text().strip()
    if not brief:
        parser.error("The brief is empty.")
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

    def step(name, started, inputs, outputs, model=None, prompt=None, calls=None):
        trace["steps"].append(dict(id=f"step-{len(trace['steps']) + 1}", name=name,
                                   model=model, inputs=inputs, prompt=prompt,
                                   tool_calls=calls or [], outputs=outputs,
                                   duration_ms=round(1000 * (time.monotonic() - started))))
        checkpoint()

    checkpoint()
    try:
        start = time.monotonic()
        plan = director.plan(brief, seed)
        step("Choose creative direction", start, {"brief": brief, "seed": seed}, plan)
        beats = plan["beats"]

        def image(index):
            image_path = folder / f"shot-{index + 1}.jpg"
            prompt = beats[index]["image_prompt"]
            started = time.monotonic()
            result = provider.generate(prompt, image_path, (seed + index) % (2**31))
            return started, image_path, prompt, result

        images = []
        with ThreadPoolExecutor(max_workers=3) as pool:
            futures = [pool.submit(image, i) for i in range(len(beats))]
            for future in futures:
                started, path, prompt, result = future.result()
                images.append(path)
                step("Generate shot", started, {}, {"asset": str(path)},
                     model=result.get("model"), prompt=prompt,
                     calls=[dict(tool="fal", arguments={"prompt": prompt}, result=result)])
        start = time.monotonic()
        details = editor.render(plan, images, movie)
        step("Edit selected sequence", start, {"images": list(map(str, images))}, details)
        start = time.monotonic()
        inspection = editor.inspect_video(movie)
        step("Inspect finished export", start, {"video": str(movie)}, inspection)
        trace.update(output_video=str(movie), status="complete")
    except Exception as exc:
        trace.update(status="failed", error=str(exc))
        print(f"Run failed: {exc}", file=sys.stderr)
    finally:
        trace["finished_at"] = now()
        checkpoint()
        print(trace_path)
    if trace["status"] == "complete":
        print(movie)
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
