"""Render a three-plate animated product study for the portrait editor."""
from functools import lru_cache
import math
from pathlib import Path
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

from .editor import DEFAULT_EDIT, EDITS, FONTS, FPS, HEIGHT, WIDTH

PAPER = "#faf0da"
INK = "#172321"
MUTED = "#86968c"
# Each plate illustrates a different operation with its own vocabulary.
STUDIES = (
    (r"sampler|sequencer|microphone", "wave", ("Listen", "Sample", "Repeat"), "Signal capture"),
    (r"transcri|meeting|notepad", "notes", ("Record", "Distill", "Recall"), "Decision index"),
    (r"coffee|espresso|barista|cold brew", "pour", ("Measure", "Pour", "Serve"), "Fill study"),
    (r"runner|running|basketball|athlete", "track", ("Plant", "Drive", "Release"), "Motion study"),
)


@lru_cache(maxsize=128)
def _font(size):
    for name in FONTS["bold"]:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def _type(draw, xy, label, size, color, width=600):
    while size > 12 and draw.textlength(label, font=_font(size)) > width:
        size -= 2
    draw.text(xy, label, fill=color, font=_font(size), anchor="lt")


def _diagram(d, kind, p, accent, words):
    if kind == "wave":
        for i in range(80):
            h = 10 + 100 * abs(math.sin(i * .41) * math.cos(i * .14))
            x = 78 + i * 7
            d.line((x, 454-h, x, 454+h), fill=accent if i <= p*80 else MUTED, width=4)
    elif kind == "pour":
        d.line([(210, 315), (243, 542), (477, 542), (510, 315)], fill=PAPER, width=5)
        y = 530 - 195*p
        inset = (542-y)*.145
        d.polygon([(246-inset, y), (474+inset, y), (474, 537), (246, 537)], fill=accent)
        d.line((365, 285, 365, y), fill=accent, width=8)
    elif kind == "track":
        for i in range(5):
            y = 353 + 49*i
            d.line((72, y, 648, y-55), fill=MUTED, width=2)
        x = 86 + 513*p
        y = 425 - 49*p
        d.line((86, 425, x, y), fill=accent, width=12)
        d.ellipse((x-14, y-14, x+14, y+14), fill=PAPER)
    else:
        for row, word in enumerate(words):
            y = 320 + row*87
            progress = min(1, max(0, p*3-row))
            d.rectangle((80, y, 115, y+35), outline=MUTED, width=2)
            if progress:
                d.line((84, y+17, 92, y+26, 92+21*progress, y+26-27*progress),
                       fill=accent, width=4)
            _type(d, (145, y), word, 36, PAPER)


def _frame(shot, p, kind, words, heading, title, accent):
    image = Image.new("RGB", (WIDTH, HEIGHT), INK)
    d = ImageDraw.Draw(image)
    _type(d, (64, 94), heading.upper(), 24, PAPER, 490)
    _type(d, (590, 94), f"0{shot+1}", 28, accent)
    d.line((64, 145, 656, 145), fill=MUTED, width=2)
    if shot == 0:
        for i, word in enumerate(words):
            settle = min(1, max(0, p*1.9-i*.43))
            _type(d, (64+round(85*(1-settle)**2), 214+i*144), word, 108,
                  accent if i == min(2, int(p*3)) else PAPER, 500)
    elif shot == 1:
        _diagram(d, kind, p, accent, words)
    else:
        initials = "".join(word[0] for word in title.split()[:2]).upper()
        size = 186 + int(36*p)
        d.rounded_rectangle((64, 215, 405, 536), radius=20, fill=accent)
        _type(d, (93, 263), initials, size, INK, 279)
        _type(d, (64, 578), words[-1], 67, PAPER)
    d.line((64, 716, 656, 716), fill=MUTED, width=2)
    d.rectangle((64, 712, 65+590*p, 718), fill=accent)
    return image


def create(plan: dict, folder: Path) -> tuple[list[Path], dict[int, Path], dict]:
    beats = plan["beats"]
    if len(beats) != 3:
        raise ValueError("Expected three graphics beats")
    concept = plan["selected_concept"]
    title = plan["title"].strip() or "Product"
    edit = EDITS.get(plan.get("edit_profile", concept), DEFAULT_EDIT)
    subject = " ".join([title, concept, *(b.get("image_prompt", "") for b in beats)])
    kind, words, heading = next(((k, w, h) for pattern, k, w, h in STUDIES
                                 if re.search(pattern, subject, re.I)),
                                ("index", ("Identify", "Apply", "Verify"), concept))
    if kind == "index":
        # Index the director’s actual subject matter for unfamiliar products.
        ignored = {"product", "vertical", "photograph", "frame", "clean", "visible",
                   "detail", "unlettered", "cinematography", "specific", "scene",
                   "image", "physical", "subject", "central", "person", "show"}
        labels = []
        for beat, fallback in zip(beats, words):
            prompt = beat.get("image_prompt", "").split(".")[0]
            candidates = re.findall(r"[A-Za-z]{4,}", prompt.lower())
            labels.append(next((w.capitalize() for w in candidates
                                if w not in ignored and w.capitalize() not in labels), fallback))
        words = tuple(labels)
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    images, clips = [], {}
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        stage = Path(tmp)
        for shot, frames in enumerate(edit.frames):
            clip = folder / f"graphic-{shot+1}.mp4"
            poster = clip.with_suffix(".png")
            cmd = ["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                   "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-", "-an",
                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                   "-pix_fmt", "yuv420p", str(stage / clip.name)]
            with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
                for i in range(frames):
                    frame = _frame(shot, i/(frames-1), kind, words, heading, title, edit.accent)
                    if i == frames//2:
                        frame.save(stage / poster.name)
                    encoder.stdin.write(frame.tobytes())
                encoder.stdin.close()
                if encoder.wait():
                    raise RuntimeError("Graphics encoder failed")
            images.append(poster)
            clips[shot] = clip
        for asset in [*images, *clips.values()]:
            (stage / asset.name).replace(asset)
    return images, clips, {"tool": "pillow-ffmpeg", "study": heading, "concept": concept,
                           "frames": list(edit.frames), "clips": [p.name for p in clips.values()]}
