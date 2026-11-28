"""Run the autonomous storyboard crew and publish its export in a Studio job."""
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from . import signals, soundtrack, trend_handoff

ENGINE = Path(__file__).resolve().parents[1] / "apps" / "Cut36"


def _save_trace(folder, trace):
    staged = folder / ".storyboard-trace.tmp"
    staged.write_text(json.dumps(trace, indent=2, ensure_ascii=False), encoding="utf-8")
    staged.replace(folder / "traces.json")


def render(brief, folder, *, treatment=None, reference_format="", track="", footage=None,
           brand_image=None, music_file=None, evidence=None):
    folder = folder.resolve()
    folder.mkdir(mode=0o700, parents=True)
    trace = {"engine": "storyboard-first", "status": "running", "steps": []}
    _save_trace(folder, trace)
    try:
        if not os.environ.get("FAL_KEY", "").strip():
            raise ValueError("Connect fal before starting the storyboard crew.")
        bundled_node = ENGINE / "bin" / "node"
        node = str(bundled_node) if bundled_node.is_file() else shutil.which("node")
        if not node or not (ENGINE / "node_modules" / "@fal-ai" / "client").is_dir():
            raise ValueError("Install the storyboard-enabled Cut36 package, or install Node and run npm ci in apps/Cut36.")
        if music_file:
            soundtrack.validate(music_file)
        directions = [brief]
        if treatment:
            directions.append(treatment)
        if reference_format:
            directions.append("Requested reference format: " + reference_format)
        if track:
            directions.append("Requested reference track: " + track)
        if evidence:
            records = json.loads(evidence.read_text(encoding="utf-8-sig"))
            if "schema" in records:
                records = trend_handoff.normalize(records)
            decision = signals.choose(records)
            directions.append("Creator evidence: " + json.dumps(decision, ensure_ascii=False))

        with TemporaryDirectory(dir=folder.parent) as temp:
            source = Path(temp) / (folder.name + ".md")
            source.write_text("\n\n".join(directions), encoding="utf-8")
            args = [node, "cut36.js", str(source), "--out", str(folder.parent), "--fast"]
            if reference_format.casefold() in {"launch", "ugc", "motion"}:
                args.extend(["--type", reference_format.casefold()])
            for asset in (brand_image, footage):
                if asset:
                    args.extend(["--asset", str(asset.resolve(strict=True))])
            environment = {**os.environ, "CUT36_DATA": str(folder / "crew")}
            with subprocess.Popen(args, cwd=ENGINE, env=environment, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                  text=True, errors="replace") as child:
                for line in child.stdout:
                    if "] — " in line:
                        state = line.split("] — ", 1)[1].strip()
                        trace["steps"].append({"name": state[:100]})
                        _save_trace(folder, trace)
                    elif "ERROR:" in line:
                        trace["error"] = line.split("ERROR:", 1)[-1].strip()[:400].replace(
                            environment["FAL_KEY"], "[redacted]")
                returncode = child.wait()
        if returncode:
            raise RuntimeError(trace.get("error", "Storyboard crew did not finish the film."))
        movie = folder / "final.mp4"
        if not movie.is_file():
            raise RuntimeError("Storyboard crew finished without a video.")
        trace = json.loads((folder / "traces.json").read_text(encoding="utf-8"))
        if music_file:
            details = soundtrack.replace(movie, music_file)
            trace["steps"].append({"name": "Replace score with creator soundtrack", "outputs": details})
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(movie),
                        "-map", "0:v:0", "-map", "0:a?", "-f", "null", "-"], check=True, timeout=120)
        trace.update(engine="storyboard-first", status="complete", output_video=movie.name)
    except Exception as error:
        trace.update(status="failed", error=str(error))
        raise
    finally:
        _save_trace(folder, trace)
