"""Three-scene portrait editor. Requires Pillow >= 10, ffmpeg and ffprobe."""
from dataclasses import dataclass
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

WIDTH, HEIGHT = 720, 1280
FPS = 24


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
    "The sampled city": Edit("street percussion", (48, 84, 156), ("snap", "pull", "drift"),
                             "left", "bold", "#fff5da", "#f29739", 120, "percussion"),
    "A beat in three gestures": Edit("pad sequence", (72, 72, 144), ("hold", "snap", "pull"),
                                     "right", "bold", "#ffffff", "#ff543f", 120, "percussion"),
    "Before the crowd": Edit("starting line", (96, 48, 144), ("creep", "snap", "pull"),
                             "left", "bold", "#f2f7ff", "#96c4ff", 90, "pulse"),
    "The extra possession": Edit("court rhythm", (48, 120, 120), ("snap", "drift", "pull"),
                                 "right", "bold", "#f6ffef", "#c3ed8c", 96, "pulse"),
    "One continuous pour": Edit("pour study", (96, 120, 72), ("creep", "drift", "pull"),
                                "center", "serif", "#fff2d8", "#d6a978", 72, "warm"),
    "Café opening hour": Edit("opening light", (108, 72, 108), ("drift", "hold", "pull"),
                              "left", "serif", "#fff5eb", "#f7c191", 64, "warm"),
    "The missing decision": Edit("quiet reveal", (84, 84, 120), ("hold", "drift", "creep"),
                                 "left", "sans", "#f1f6ff", "#9ec6ff", 68, "chime"),
    "Back to back": Edit("paper sequence", (60, 96, 132), ("snap", "hold", "pull"),
                         "center", "sans", "#fff4e8", "#e9a6c9", 80, "chime"),
    "The working detail": Edit("detail study", (78, 108, 102), ("creep", "drift", "pull"),
                               "left", "sans", "#fffdf6", "#d8d7be", 72, "warm"),
    "A moment in use": Edit("observational", (96, 96, 96), ("hold", "drift", "hold"),
                            "left", "serif", "#ffffff", "#e0daca", 68, "warm"),
    "The visual proof": Edit("match cut", (72, 96, 120), ("hold", "snap", "pull"),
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


def _overlay(copy, path, edit, credit=None):
    layer = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(layer)
    for y in range(HEIGHT // 2, HEIGHT):
        alpha = round(222 * ((y - HEIGHT / 2) / (HEIGHT / 2)) ** 0.7)
        draw.line((0, y, WIDTH, y), fill=(10, 14, 19, alpha))
    for size in range(60, 23, -2):
        for name in FONTS[edit.face]:
            try:
                font = ImageFont.truetype(name, size)
                break
            except OSError:
                continue
        else:
            font = ImageFont.load_default(size=size)
        lines = []
        for word in copy.split():
            if lines and draw.textlength(lines[-1] + " " + word, font=font) <= 584:
                lines[-1] += " " + word
            else:
                lines.append(word)
        if lines and len(lines) <= 4 and all(draw.textlength(s, font=font) <= 584 for s in lines):
            break
    else:
        raise ValueError("Beat copy must fit in four portrait caption lines")
    top = HEIGHT - 166 - len(lines) * (size + 9)
    x, anchor = {"left": (68, "lt"), "center": (WIDTH // 2, "mt"),
                 "right": (WIDTH - 68, "rt")}[edit.alignment]
    rule_start = {"left": x, "center": x - 25, "right": x - 50}[edit.alignment]
    draw.rectangle((rule_start, top - 24, rule_start + 50, top - 21), fill=edit.accent)
    for i, line in enumerate(lines):
        draw.text((x, top + i * (size + 9)), line, font=font, fill=edit.ink, anchor=anchor,
                  stroke_width=1, stroke_fill=(18, 20, 20, 160))
    if credit and credit.casefold() != copy.casefold():
        for size in range(30, 11, -2):
            credit_font = font.font_variant(size=size)
            if draw.textlength(credit, font=credit_font) <= WIDTH - 136:
                break
        draw.text((x, HEIGHT - 110), credit, font=credit_font, fill=edit.ink, anchor=anchor)
    layer.save(path)


def render(plan: dict, images: list[Path], destination: Path, *,
           motion_clips: dict[int, Path] | None = None) -> dict:
    """Encode three beats. Optional zero-based shot indices substitute generated clips."""
    concept = plan.get("selected_concept")
    profile = plan.get("edit_profile", concept)
    edit = EDITS.get(profile, DEFAULT_EDIT)
    beats = plan["beats"]
    if len(beats) != 3 or len(images) != 3:
        raise ValueError("Expected exactly three beats and three images")
    motion_clips = {} if motion_clips is None else motion_clips
    if any(type(index) is not int or index not in range(len(beats)) for index in motion_clips):
        raise ValueError("Motion clip indices must be integers from 0 to 2")
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        work = Path(tmp)
        for i, (beat, source) in enumerate(zip(beats, images)):
            if i in motion_clips:
                clip = Path(motion_clips[i]).resolve(strict=True)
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
                          "movement": ["source motion" if i in motion_clips else name
                                       for i, name in enumerate(edit.movement)],
                          "motion_clips": [{"shot": i + 1, "filename": Path(motion_clips[i]).name}
                                           for i in sorted(motion_clips)],
                          "alignment": edit.alignment,
                          "typeface": edit.face, "accent": edit.accent,
                          "sound": edit.score, "tempo_bpm": edit.tempo}
        output.replace(destination)
        return report
