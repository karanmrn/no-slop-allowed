"""Build a lightweight, three-shot animatic from the director's brief."""
import hashlib
from pathlib import Path
import re
import subprocess
import tempfile

from PIL import ImageDraw

from .director import _excerpt, plan
from .editor import _title_font, _wrap_title
from .graphics import _frame, STUDIES


def shot_copy(brief, seed):
    original, *revisions = brief.split("\nRevision: ")
    direction = plan(original or brief, seed)
    words = [beat["copy"] for beat in direction["beats"]]
    title = direction["title"]
    words[0] = title
    if words[1] == title:
        words[1] = f"A closer look at {title}"
    if words[2] == title:
        words[2] = f"Wide shot · {title}"
    if revisions and revisions[-1].strip():
        words[-1] = _excerpt(revisions[-1], words=15, chars=85)
    return title, words


def render(brief, directory):
    seed = int.from_bytes(hashlib.sha256(brief.encode()).digest()[:4], "big")
    title, words = shot_copy(brief, seed)
    kind, labels = next(((kind, labels) for pattern, kind, labels, _ in STUDIES
                         if re.search(pattern, brief, re.I)), ("index", words))
    accent = ("#ffab70", "#a6d0ed", "#dfde95", "#dbabd7")[seed % 4]
    with tempfile.TemporaryDirectory(dir=directory) as staging:
        staging = Path(staging)
        for shot, copy in enumerate(words):
            frame = _frame(shot, .8, kind, labels, "Local storyboard draft", title, accent)
            draw = ImageDraw.Draw(frame)
            draw.text((64, 815), ("OPENING", "DEVELOPMENT", "PAYOFF")[shot],
                      font=_title_font("bold", 29), fill=accent)
            for size in range(62, 31, -2):
                font = _title_font("serif", size, copy)
                lines = _wrap_title(copy, font, 592)
                if len(lines) * (size + 10) < 335:
                    break
            draw.multiline_text((64, 885), "\n".join(lines), font=font,
                                fill="#faf0da", spacing=7)
            frame.save(staging / f"{shot}.png")
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-framerate", "1/5", "-i", "%d.png",
            "-vf", "zoompan=z='1+0.045*mod(on,100)/99':x='(iw-iw/zoom)/2':"
                   "y='(ih-ih/zoom)/2':d=100:s=360x640:fps=20",
            "-an", "-c:v", "libx264", "-threads", "2", "-preset", "ultrafast",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "board.mp4",
        ], cwd=staging, check=True, timeout=30)
        (staging / "board.mp4").replace(directory / "storyboard.mp4")
