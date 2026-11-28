"""Three-scene portrait editor. Requires Pillow >= 10, ffmpeg and ffprobe."""
from dataclasses import dataclass, replace
from functools import lru_cache
import json
import os
import re
import unicodedata
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

WIDTH, HEIGHT = 720, 1280
FPS = 24
CLIP_SECONDS = 15


@dataclass(frozen=True)
class Edit:
    name: str
    frames: tuple
    movement: tuple
    alignment: str
    face: str
    ink: str
    accent: str
    tempo: int
    score: str


# All timings are integer frames. Cues land on each scene change in the score.
EDITS = {
    "The sampled city": Edit("street percussion", (60, 105, 195), ("snap", "pull", "drift"),
                             "left", "bold", "#fff5da", "#f29739", 120, "percussion"),
    "A beat in three gestures": Edit("pad sequence", (90, 90, 180), ("hold", "snap", "pull"),
                                     "right", "bold", "#ffffff", "#ff543f", 120, "percussion"),
    "Before the crowd": Edit("starting line", (120, 60, 180), ("creep", "snap", "pull"),
                             "left", "bold", "#f2f7ff", "#96c4ff", 90, "pulse"),
    "The extra possession": Edit("court rhythm", (60, 150, 150), ("snap", "drift", "pull"),
                                 "right", "bold", "#f6ffef", "#c3ed8c", 96, "pulse"),
    "One continuous pour": Edit("pour study", (120, 150, 90), ("creep", "drift", "pull"),
                                "center", "serif", "#fff2d8", "#d6a978", 72, "warm"),
    "Café opening hour": Edit("opening light", (135, 90, 135), ("drift", "hold", "pull"),
                              "left", "serif", "#fff5eb", "#f7c191", 64, "warm"),
    "The missing decision": Edit("quiet reveal", (105, 105, 150), ("hold", "drift", "creep"),
                                 "left", "sans", "#f1f6ff", "#9ec6ff", 68, "chime"),
    "Back to back": Edit("paper sequence", (75, 120, 165), ("snap", "hold", "pull"),
                         "center", "sans", "#fff4e8", "#e9a6c9", 80, "chime"),
    "The working detail": Edit("detail study", (98, 134, 128), ("creep", "drift", "pull"),
                               "left", "sans", "#fffdf6", "#d8d7be", 72, "warm"),
    "A moment in use": Edit("observational", (120, 120, 120), ("hold", "drift", "hold"),
                            "left", "serif", "#ffffff", "#e0daca", 68, "warm"),
    "The visual proof": Edit("match cut", (90, 120, 150), ("hold", "snap", "pull"),
                             "center", "bold", "#f5f5f5", "#dbdbdb", 84, "pulse"),
}
DEFAULT_EDIT = EDITS["A moment in use"]
FONTS = {"serif": ("Georgia.ttf", "DejaVuSerif.ttf"),
         "bold": ("Arial Bold.ttf", "DejaVuSans-Bold.ttf"),
         "sans": ("Arial.ttf", "DejaVuSans.ttf")}


def _motion(kind, frames):
    zoom = {"creep": f"1+0.09*on/{frames}", "pull": f"1.12-0.12*on/{frames}",
            "hold": "1", "snap": f"if(lt(on,{frames // 2}),1.00,1.18)", "drift": "1.09"}[kind]
    x = f"(iw-iw/zoom)*on/{frames}" if kind == "drift" else "(iw-iw/zoom)/2"
    return (f"zoompan=z='{zoom}':x='{x}':y='(ih-ih/zoom)/2':"
            f"d={frames}:s={WIDTH}x{HEIGHT}:fps={FPS}")


def _sound(edit):
    beat = f"mod(t,{60 / edit.tempo:.6f})"
    # Escaping commas keeps the FFmpeg filter graph from splitting the expression.
    scores = {
        "percussion": f"0.24*exp(-22*{beat})*sin(2*PI*(65*{beat}+1.5*(1-exp(-32*{beat}))))"
                      f"+0.045*exp(-36*mod(t,{30 / edit.tempo}))*sin(2*PI*720*t)",
        "pulse": f"0.17*exp(-9*{beat})*(sin(2*PI*82.4*t)+0.3*sin(2*PI*164.8*t))",
        "warm": f"0.04*sin(2*PI*146.83*t)+0.035*sin(2*PI*220*t)+0.05*exp(-3*{beat})*sin(2*PI*293.66*t)",
        "chime": f"0.075*exp(-3*{beat})*(sin(2*PI*440*t)+0.35*sin(2*PI*659.25*t))",
    }
    phrase = scores[edit.score]
    for frame in (edit.frames[0], sum(edit.frames[:2])):
        since_cut = f"(t-{frame / FPS})"
        phrase += f"+if(between({since_cut},0,0.4),0.08*exp(-13*{since_cut})*sin(2*PI*330*{since_cut}),0)"
    expression = phrase.replace(",", r"\,")
    return f"aevalsrc={expression}:d={sum(edit.frames)/FPS}:s=48000"


def inspect_video(path: Path, *, timestamps=None) -> dict:
    """Probe encoded streams and measure three decoded scene midpoints."""
    probe = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)
    ])
    data = json.loads(probe)
    video = next(s for s in data["streams"] if s["codec_type"] == "video")
    duration = float(data["format"]["duration"])
    samples = []
    if timestamps is None:
        timestamps = [duration * (scene + 0.5) / 3 for scene in range(3)]
    for timestamp in timestamps:
        pixels = subprocess.check_output([
            "ffmpeg", "-loglevel", "error", "-ss", str(timestamp), "-i", str(path),
            "-frames:v", "1", "-vf", "scale=90:160", "-pix_fmt", "rgb24",
            "-f", "rawvideo", "-"
        ])
        frame = Image.frombytes("RGB", (90, 160), pixels)
        samples.append({"time": timestamp, "mean_rgb": ImageStat.Stat(frame).mean,
                        "luma_stddev": ImageStat.Stat(frame.convert("L")).stddev[0]})
    return {"width": video["width"], "height": video["height"], "duration": duration,
            "codec": video["codec_name"], "has_audio": any(
                s["codec_type"] == "audio" for s in data["streams"]), "samples": samples}


_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]")


@lru_cache(maxsize=256)
def _load_font(face, size, cjk):
    if cjk:
        names = ("/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
                 str(Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts" / "meiryo.ttc"),
                 str(Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts" / "YuGothM.ttc"),
                 "NotoSansCJK-Regular.ttc", "NotoSansJP-Regular.ttf", "msgothic.ttc")
    else:
        names = FONTS[face]
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    if cjk:
        raise ValueError("Install a Japanese-capable font such as Noto Sans CJK to render these captions.")
    return ImageFont.load_default(size=size)


def _title_font(face, size, text=""):
    return _load_font(face, size, bool(_CJK.search(text)))


def _wrap_title(text, font, width):
    """Balance neighbouring lines while retaining their words and reading order."""
    if any(font.getlength(word) > width for word in text.split()):
        lines, line = [], ""
        for char in text:
            if line and font.getlength(line + char) > width and not unicodedata.combining(char):
                lines.append(line.rstrip())
                line = ""
            line += char
        if line.strip():
            lines.append(line.strip())
        return lines
    lines = []
    for word in text.split():
        if lines and font.getlength(" ".join([*lines[-1], word])) <= width:
            lines[-1].append(word)
        else:
            lines.append([word])
    for i in reversed(range(1, len(lines))):
        previous, current = lines[i-1], lines[i]
        while len(previous) > 1:
            left = font.getlength(" ".join(previous))
            right = font.getlength(" ".join(current))
            next_left = font.getlength(" ".join(previous[:-1]))
            next_right = font.getlength(" ".join([previous[-1], *current]))
            if next_right > width or abs(next_left - next_right) >= abs(left - right):
                break
            current.insert(0, previous.pop())
    return [" ".join(words) for words in lines]


def _overlay(copy, path, edit, credit=None):
    layer = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(layer)
    # Leave room for a vertical platform's action rail and lower caption controls.
    left, right = 52, WIDTH - 104
    baseline = HEIGHT - 240
    for size in range(64, 23, -2):
        font = _title_font(edit.face, size, copy)
        lines = _wrap_title(copy, font, right - left)
        if 0 < len(lines) <= 4:
            break
    else:
        raise ValueError("Beat copy must fit in four portrait caption lines")
    line_height = round(size * 1.12)
    has_credit = credit and credit.casefold() != copy.casefold()
    top = baseline - len(lines) * line_height - (52 if has_credit else 0)
    scrim_from = max(0, top - 120)
    for y in range(scrim_from, HEIGHT):
        position = (y - scrim_from) / (HEIGHT - scrim_from)
        alpha = round(225 * (1 - (1 - position) ** 2))
        draw.line((0, y, WIDTH, y), fill=(10, 14, 19, alpha))
    x, anchor = {"left": (left, "lt"), "center": ((left + right) // 2, "mt"),
                 "right": (right, "rt")}[edit.alignment]
    for i, line in enumerate(lines):
        draw.text((x, top + i * line_height), line, font=font, fill=edit.ink, anchor=anchor,
                  stroke_width=1, stroke_fill=(18, 20, 20, 160))
    if has_credit:
        for credit_size in range(26, 11, -2):
            credit_font = _title_font("sans", credit_size, credit)
            credit_lines = _wrap_title(credit, credit_font, right - left)
            if len(credit_lines) <= 2:
                break
        for i, line in enumerate(credit_lines):
            draw.text((x, baseline - (len(credit_lines) - i) * credit_size), line,
                      font=credit_font, fill=edit.accent, anchor=anchor)
    layer.save(path)


def _context_frame(images, destination):
    """Establish the setting alongside its action and result in a three-panel frame."""
    canvas = Image.new("RGB", (WIDTH, HEIGHT), "#171713")
    gutter = 6
    split = HEIGHT // 2
    panels = ((0, 0, WIDTH, split - gutter),
              (0, split, WIDTH // 2 - gutter // 2, HEIGHT),
              (WIDTH // 2 + gutter // 2, split, WIDTH, HEIGHT))
    for source, (left, top, right, bottom) in zip(images, panels):
        with Image.open(source) as image:
            tile = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"),
                                (right - left, bottom - top), method=Image.Resampling.LANCZOS)
            canvas.paste(tile, (left, top))
    canvas.save(destination)


def render(plan: dict, images: list[Path], destination: Path, *,
           motion_clips: dict[int, Path] | None = None,
           shot_order: tuple[int, int, int] = (0, 1, 2), quick_open: bool = False,
           context_open: bool = False) -> dict:
    """Encode a timeline of source shot IDs. Each ID binds its image, clip and caption."""
    concept = plan.get("selected_concept")
    profile = plan.get("edit_profile", concept)
    edit = EDITS.get(profile, DEFAULT_EDIT)
    beats = plan["beats"]
    if len(beats) != 3 or len(images) != 3:
        raise ValueError("Expected exactly three beats and three images")
    motion_clips = {} if motion_clips is None else motion_clips
    if any(type(index) is not int or index not in range(len(beats)) for index in motion_clips):
        raise ValueError("Motion clip indices must be integers from 0 to 2")
    if sorted(shot_order) != [0, 1, 2]:
        raise ValueError("The timeline must contain each source shot exactly once")
    frames = [edit.frames[source_id] for source_id in shot_order]
    if quick_open:
        # An earlier first cut and longer closing beat keep overall runtime fixed.
        transfer = min(24, frames[0] // 3)
        frames[0] -= transfer
        frames[2] += transfer
    edit = replace(edit, frames=tuple(frames), movement=tuple(edit.movement[i] for i in shot_order))
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        work = Path(tmp)
        if context_open:
            _context_frame(images, work / "context.png")
            # The three-panel opener uses decoded source stills, including for animated assets.
            motion_clips = {k: v for k, v in motion_clips.items() if k != shot_order[0]}
        for i, source_id in enumerate(shot_order):
            beat, source = beats[source_id], images[source_id]
            if context_open and i == 0:
                source = work / "context.png"
            if source_id in motion_clips:
                clip = Path(motion_clips[source_id]).resolve(strict=True)
                inputs = ["-stream_loop", "-1", "-i", str(clip)]
                framing = (f"fps={FPS},scale=w='max(2,round(ih*dar/2)*2)':h=ih,setsar=1,"
                           f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
                           f"crop={WIDTH}:{HEIGHT},setsar=1")
            else:
                with Image.open(source) as image:
                    cropped = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"),
                                           (1440, 2560), method=Image.Resampling.LANCZOS)
                    cropped.save(work / "scene.jpg", quality=95)
                inputs = ["-i", "scene.jpg"]
                framing = _motion(edit.movement[i], edit.frames[i])
            _overlay(beat["copy"], work / "caption.png", edit, plan.get("title") if i == 2 else None)
            subprocess.run([
                "ffmpeg", "-nostdin", "-loglevel", "error", *inputs, "-i", "caption.png",
                "-filter_complex", f"[0:v:0]{framing}[bg];[bg][1:v]overlay,format=yuv420p[out]",
                "-map", "[out]", "-frames:v", str(edit.frames[i]), "-an",
                "-c:v", "libx264", "-preset", "veryfast", f"{i}.mp4"
            ], cwd=work, check=True)
        (work / "clips.txt").write_text("".join(f"file '{i}.mp4'\n" for i in range(3)))
        tone = _sound(edit)
        subprocess.run([
            "ffmpeg", "-loglevel", "error", "-f", "concat", "-i", "clips.txt", "-f", "lavfi",
            "-i", tone, "-af", "afade=in:d=0.6,afade=out:st=10.8:d=1.2", "-c:v", "copy",
            "-c:a", "aac", "-movflags", "+faststart", "final.mp4"
        ], cwd=work, check=True)
        output = work / "final.mp4"
        midpoints = [(sum(edit.frames[:i]) + frames / 2) / FPS for i, frames in enumerate(edit.frames)]
        report = inspect_video(output, timestamps=midpoints)
        report["edit"] = {"selected_concept": concept, "treatment": edit.name,
                          "scene_seconds": [frames / FPS for frames in edit.frames],
                          "movement": ["source motion" if shot_order[i] in motion_clips else name
                                       for i, name in enumerate(edit.movement)],
                          "motion_clips": [{"shot": i + 1, "filename": Path(motion_clips[i]).name}
                                           for i in sorted(motion_clips)],
                          "timeline": [
                              {"source_shot": source_id + 1, "image": Path(images[source_id]).name,
                               "copy": beats[source_id]["copy"], "frames": edit.frames[i]}
                              for i, source_id in enumerate(shot_order)],
                          "alignment": edit.alignment,
                          "typeface": edit.face, "accent": edit.accent,
                          "sound": edit.score, "tempo_bpm": edit.tempo}
        if context_open:
            opening = report["edit"]["timeline"][0]
            opening.update(composition="three-panel establishing frame",
                           source_images=[Path(image).name for image in images])
        output.replace(destination)
        return report
