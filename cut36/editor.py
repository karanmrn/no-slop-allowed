"""Three-scene portrait editor. Requires Pillow >= 10, ffmpeg and ffprobe."""
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

WIDTH, HEIGHT = 720, 1280
FPS, SECONDS = 24, 4


def inspect_video(path: Path) -> dict:
    """Probe encoded streams and measure three decoded scene midpoints."""
    probe = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)
    ])
    data = json.loads(probe)
    video = next(s for s in data["streams"] if s["codec_type"] == "video")
    duration = float(data["format"]["duration"])
    samples = []
    for scene in range(3):
        timestamp = duration * (scene + 0.5) / 3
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


def _overlay(copy, path):
    layer = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(layer)
    for y in range(HEIGHT // 2, HEIGHT):
        alpha = round(222 * ((y - HEIGHT / 2) / (HEIGHT / 2)) ** 0.7)
        draw.line((0, y, WIDTH, y), fill=(10, 14, 19, alpha))
    for size in range(60, 23, -2):
        for name in ("Georgia.ttf", "DejaVuSerif.ttf"):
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
    draw.rectangle((68, top - 24, 119, top - 21), fill="#edcf9e")
    for i, line in enumerate(lines):
        draw.text((68, top + i * (size + 9)), line, font=font, fill="#fffaf1", anchor="lt",
                  stroke_width=1, stroke_fill=(18, 20, 20, 160))
    layer.save(path)


def render(plan: dict, images: list[Path], destination: Path) -> dict:
    """Encode three four-second beats and atomically publish the verified MP4."""
    beats = plan["beats"]
    if len(beats) != 3 or len(images) != 3:
        raise ValueError("Expected exactly three beats and three images")
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        work = Path(tmp)
        for i, (beat, source) in enumerate(zip(beats, images)):
            with Image.open(source) as image:
                cropped = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"),
                                       (1440, 2560), method=Image.Resampling.LANCZOS)
                cropped.save(work / "scene.jpg", quality=95)
            _overlay(beat["copy"], work / "caption.png")
            motion = ("zoompan=z='1+0.00045*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':"
                      f"d={FPS * SECONDS}:s={WIDTH}x{HEIGHT}:fps={FPS}")
            subprocess.run([
                "ffmpeg", "-loglevel", "error", "-i", "scene.jpg", "-i", "caption.png",
                "-filter_complex", f"[0:v]{motion}[bg];[bg][1:v]overlay,format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", f"{i}.mp4"
            ], cwd=work, check=True)
        (work / "clips.txt").write_text("".join(f"file '{i}.mp4'\n" for i in range(3)))
        tone = ("aevalsrc=0.09*sin(2*PI*110*t)+0.06*sin(2*PI*165*t)"
                "+0.12*exp(-4*mod(t\\,0.75))*sin(2*PI*330*t):d=12:s=48000")
        subprocess.run([
            "ffmpeg", "-loglevel", "error", "-f", "concat", "-i", "clips.txt", "-f", "lavfi",
            "-i", tone, "-af", "afade=in:d=0.6,afade=out:st=10.8:d=1.2", "-c:v", "copy",
            "-c:a", "aac", "-movflags", "+faststart", "final.mp4"
        ], cwd=work, check=True)
        output = work / "final.mp4"
        report = inspect_video(output)
        output.replace(destination)
        return report
