"""Exercise the installed, offline render path with generated fixture frames."""
import sys
from pathlib import Path

from PIL import Image
from cut36 import director, editor

folder = Path(sys.argv[1]) / "Cut36 Windows export"
folder.mkdir(exist_ok=True)
plan = director.plan("Nightshift is a portable sampler for musicians. Promote its built-in pads.", 36)
frames = []
for index, color in enumerate(("navy", "crimson", "seagreen")):
    frame = folder / f"test-{index}.jpg"
    Image.new("RGB", (360, 640), color).save(frame)
    frames.append(frame)
report = editor.render(plan, frames, folder / "final.mp4")
assert report["width"] == 720 and report["height"] == 1280 and report["has_audio"]
print("Windows smoke export passed", report["duration"], "seconds")
