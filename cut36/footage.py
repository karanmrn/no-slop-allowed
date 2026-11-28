"""Prepare three chronological excerpts from a creator's local video."""

import hashlib
import json
from math import isfinite
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import time
import wave

from .editor import FPS, HEIGHT, WIDTH

MAX_BYTES = 512 * 1024 * 1024
MAX_SECONDS = 180
MAX_DIMENSION = 4096
PROCESS_SECONDS = 120
AUDIO_RATE = 48_000
AUDIO_CHANNELS = 2
AUDIO_SAMPLE_BYTES = 2
FORMAT_WHITELIST = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,mxf,flv,asf,ogg"
INPUT_OPTIONS = ["-protocol_whitelist", "file", "-format_whitelist", FORMAT_WHITELIST]
SCENE_RECORD = re.compile(r"pts_time:([\d.]+)\s*\n(?:[^\n]*\n)*?lavfi\.scene_score=([\d.]+)")
FFMPEG = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-filter_threads", "2"]


def _run(command: list[str], deadline: float, stage: str) -> bytes:
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise ValueError("Creator footage exceeded its processing budget.")
    try:
        process = subprocess.run(command, capture_output=True, timeout=remaining)
    except subprocess.TimeoutExpired:
        raise ValueError("Creator footage exceeded its processing budget.") from None
    except FileNotFoundError:
        raise ValueError("Install FFmpeg and FFprobe to use creator footage.") from None
    if process.returncode:
        raise ValueError(f"Could not {stage} from the local footage.")
    return process.stdout


def _input(source: Path, start: float = 0) -> list[str]:
    return ["-threads", "2", *INPUT_OPTIONS, "-ss", f"{start:.6f}", "-i", str(source)]


def _probe(source: Path, deadline: float) -> tuple[dict, dict | None, float]:
    raw = _run([
        "ffprobe", "-v", "error", *INPUT_OPTIONS, "-probesize", "10000000",
        "-show_entries", "stream=index,codec_type,width,height,duration:stream_disposition=attached_pic:format=duration",
        "-of", "json", str(source),
    ], deadline, "read media streams")
    try:
        info = json.loads(raw)
        streams = info["streams"]
        video = next(stream for stream in streams if stream["codec_type"] == "video"
                     and not stream.get("disposition", {}).get("attached_pic"))
        audio = next((stream for stream in streams if stream["codec_type"] == "audio"), None)
        duration_value = video.get("duration")
        if duration_value in (None, "N/A"):
            duration_value = info["format"]["duration"]
        try:
            duration = float(duration_value)
        except (TypeError, ValueError):
            raise ValueError("Select a local video with a readable duration.") from None
        if not (isfinite(duration) and 1.5 <= duration <= MAX_SECONDS):
            raise ValueError("Creator footage must be 1.5–180 seconds long.")
        if not all(0 < video[axis] <= MAX_DIMENSION for axis in ("width", "height")):
            raise ValueError("Creator footage dimensions must fit within 4096 × 4096.")
    except (StopIteration, KeyError, TypeError):
        raise ValueError("Select a local video with a readable image stream and duration.") from None
    return video, audio, duration


def _scenes(source: Path, index: int, duration: float, deadline: float) -> list[tuple[float, float]]:
    scan = _run([
        *FFMPEG, *_input(source), "-map", f"0:{index}", "-an", "-sn", "-dn",
        "-t", f"{duration:.6f}", "-vf",
        r"fps=8,scale=160:-2,select=gte(scene\,0.22),metadata=mode=print:key=lavfi.scene_score:file=-",
        "-f", "null", "-",
    ], deadline, "scan visual transitions")
    return [(float(at), float(score)) for at, score in SCENE_RECORD.findall(scan.decode())]


def _moments(duration: float, changes: list[tuple[float, float]]) -> list[tuple[float, str, float | None]]:
    # Search each edit point's neighborhood. These separated windows avoid
    # spending two of the three cuts on a flurry of edits in the same passage.
    moments = [(0.0, "opening", None)]
    for number in (1, 2):
        anchor = duration * number / 3
        radius = duration / 8
        candidates = [(at, score) for at, score in changes
                      if abs(at - anchor) <= radius and duration - at >= 0.3]
        if candidates:
            at, score = max(candidates, key=lambda pair: (pair[1], -abs(pair[0] - anchor)))
            # Detection runs at 8 fps. Step just into the new shot rather
            # than risk starting with the frame on the earlier side of the cut.
            moments.append((at + 0.125, "scene_change", score))
        else:
            moments.append((anchor, "temporal", None))
    return moments


def _hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as input_file:
        for chunk in iter(lambda: input_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _render_clip(source: Path, index: int, start: float, span: float, target: int,
                 clip: Path, image: Path, deadline: float) -> None:
    fit = (f"scale=w='min(8192,max(2,round(ih*dar/2)*2))':h=ih,setsar=1,"
           f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
           f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=0x101010")
    treatment = (f"trim=duration={span:.6f},setpts=PTS-STARTPTS,fps={FPS},"
                 f"tpad=stop_mode=clone:stop={target},{fit},format=yuv420p")
    _run([
        *FFMPEG, *_input(source, start), "-map", f"0:{index}", "-an", "-sn", "-dn",
        "-vf", treatment, "-frames:v", str(target), "-c:v", "libx264", "-threads", "2",
        "-preset", "ultrafast", "-crf", "20", "-map_metadata", "-1", "-map_chapters", "-1", str(clip),
    ], deadline, "encode a portrait cut")
    _run([
        *FFMPEG, "-i", str(clip), "-frames:v", "1", "-q:v", "2", str(image),
    ], deadline, "extract the starting frame")


def _audio_slice(source: Path, index: int, start: float, span: float,
                 target: int, deadline: float) -> bytes:
    raw = _run([
        *FFMPEG, *_input(source, start), "-map", f"0:{index}", "-vn", "-sn", "-dn",
        "-af", f"aresample={AUDIO_RATE}:async=1:first_pts=0,atrim=duration={span:.6f}",
        "-t", f"{span:.6f}", "-ar", str(AUDIO_RATE), "-ac", str(AUDIO_CHANNELS),
        "-c:a", "pcm_s16le", "-f", "s16le", "-",
    ], deadline, "cut source audio")
    length = target * AUDIO_RATE // FPS * AUDIO_CHANNELS * AUDIO_SAMPLE_BYTES
    return raw[:length].ljust(length, b"\0")


def prepare(video: Path, folder: Path, *, edit_frames: tuple[int, int, int] | None = None
            ) -> tuple[list[Path], dict[int, Path], dict]:
    """Return start-frame JPEGs, zero-indexed clips, and traceable source timecodes."""
    deadline = time.monotonic() + PROCESS_SECONDS
    frames = (96, 96, 96) if edit_frames is None else tuple(edit_frames)
    if len(frames) != 3 or any(type(count) is not int or not 1 <= count <= 12 * FPS for count in frames):
        raise ValueError("Creator footage requires three positive edit durations of up to 12 seconds each.")
    try:
        source = Path(video).resolve(strict=True)
        original = source.stat()
    except (FileNotFoundError, OSError):
        raise ValueError("Select an existing local video file.") from None
    if not source.is_file() or not 0 < original.st_size <= MAX_BYTES:
        raise ValueError("Select a nonempty local video of up to 512 MiB.")
    stream, audio, duration = _probe(source, deadline)
    changes = _scenes(source, stream["index"], duration, deadline)
    moments = _moments(duration, changes)
    source_hash = _hash(source)

    folder = Path(folder).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    destination = folder / "creator-footage"
    if destination.exists():
        raise ValueError("This run already has prepared creator footage.")
    cuts, audio_chunks = [], []
    with TemporaryDirectory(dir=folder) as temporary:
        stage = Path(temporary)
        for index, ((start, basis, score), target) in enumerate(zip(moments, frames)):
            target_seconds = target / FPS
            boundaries = [at for at, _ in changes if at - start >= 0.25]
            if index < 2:
                boundaries.append(moments[index + 1][0])
            end = min([duration, start + target_seconds, *boundaries])
            span = end - start
            clip, image = stage / f"clip-{index + 1}.mp4", stage / f"frame-{index + 1}.jpg"
            _render_clip(source, stream["index"], start, span, target, clip, image, deadline)
            if audio is not None:
                audio_chunks.append(_audio_slice(source, audio["index"], start, span, target, deadline))
            cuts.append({
                "shot": index + 1, "basis": basis, "scene_score": score,
                "source_start_seconds": round(start, 6), "source_end_seconds": round(end, 6),
                "output_start_seconds": sum(frames[:index]) / FPS,
                "output_frames": target, "output_seconds": target_seconds,
                "hold_seconds": round(target_seconds - span, 6),
                "clip": clip.name, "clip_sha256": _hash(clip), "start_frame": image.name,
            })
        audio_receipt = {"path": None, "mode": "no source audio"}
        if audio is not None:
            montage = stage / "source-audio.wav"
            with wave.open(str(montage), "wb") as output:
                output.setparams((AUDIO_CHANNELS, AUDIO_SAMPLE_BYTES, AUDIO_RATE, 0, "NONE", "not compressed"))
                for chunk in audio_chunks:
                    output.writeframes(chunk)
            audio_receipt = {"path": str(destination / montage.name), "mode": "source excerpts with silence padding",
                             "duration_seconds": sum(frames) / FPS, "sha256": _hash(montage)}
        current = source.stat()
        if (current.st_dev, current.st_ino, current.st_size, current.st_mtime_ns) != (
            original.st_dev, original.st_ino, original.st_size, original.st_mtime_ns
        ):
            raise ValueError("Creator footage changed while the excerpts were prepared.")
        stage.rename(destination)

    images = [destination / cut["start_frame"] for cut in cuts]
    clips = {index: destination / cut["clip"] for index, cut in enumerate(cuts)}
    return images, clips, {"source": source.name, "source_sha256": source_hash,
                           "source_duration_seconds": duration, "cuts": cuts, "audio": audio_receipt}
