"""Replace a render's score with a local recording while stream-copying its video."""

import hashlib
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


def _streams(path):
    result = subprocess.run([
        "ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe",
        "-show_entries", "stream=codec_type,duration,nb_frames", "-of", "json", str(path.resolve()),
    ], capture_output=True, timeout=30)
    if result.returncode:
        raise ValueError(f"Cannot read media file {path.name}.")
    return json.loads(result.stdout)["streams"]


def validate(music: Path):
    if not music.is_file() or not any(s["codec_type"] == "audio" for s in _streams(music)):
        raise ValueError(f"Select a local file with an audio stream: {music.name}.")


def replace(movie: Path, music: Path) -> dict:
    """Loop or trim music to the video duration and verify the mux before publishing."""
    original = next(s for s in _streams(movie) if s["codec_type"] == "video")
    duration = float(original["duration"])
    fade = min(0.5, duration / 4)
    filters = (f"atrim=duration={duration},asetpts=PTS-STARTPTS,"
               f"afade=in:d={fade},afade=out:st={duration-fade}:d={fade}")
    with TemporaryDirectory(dir=movie.parent) as directory:
        staged = Path(directory) / "soundtracked.mp4"
        mux = subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-i", str(movie.resolve()),
            "-stream_loop", "-1", "-protocol_whitelist", "file,pipe", "-i", str(music.resolve()),
            "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac",
            "-ac", "2", "-ar", "48000", "-af", filters, "-t", str(duration),
            "-map_metadata", "-1", "-movflags", "+faststart", str(staged),
        ], capture_output=True, timeout=180)
        if mux.returncode:
            raise ValueError(f"Cannot use {music.name} as a soundtrack.")
        streams = _streams(staged)
        video = next(s for s in streams if s["codec_type"] == "video")
        audio = next(s for s in streams if s["codec_type"] == "audio")
        if (video["nb_frames"] != original["nb_frames"] or
                abs(float(video["duration"]) - duration) > 0.001 or
                abs(float(audio["duration"]) - duration) > 0.025):
            raise ValueError("Soundtrack verification failed: video and audio durations differ.")
        # Decode the actual mux before replacing the original, including its entire audio stream.
        decode = subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(staged),
            "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-",
        ], capture_output=True, timeout=120)
        if decode.returncode:
            raise ValueError("Soundtrack verification failed while decoding the completed movie.")
        digest = hashlib.sha256()
        with music.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        staged.replace(movie)
    return {"source": music.name, "source_sha256": digest.hexdigest(), "action": "replace_score",
            "duration_seconds": duration, "fade_seconds": fade, "video_stream": "copied"}
