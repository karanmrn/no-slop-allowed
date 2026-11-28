"""Inspect decoded shot artwork before choosing whether to regenerate one shot."""

import math
import subprocess
from pathlib import Path
from statistics import fmean, pstdev


def _sample(path: Path) -> bytes:
    # Downsample with area averaging so fine texture doesn't dominate comparisons.
    command = [
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(path.resolve()),
        "-vf", "scale=32:48:flags=area", "-frames:v", "1",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
    ]
    decoded = subprocess.run(command, capture_output=True, timeout=20)
    if decoded.returncode or len(decoded.stdout) != 32 * 48 * 3:
        raise ValueError(f"Cannot inspect the first frame of {path.name}.")
    return decoded.stdout


def assess(images: list[Path]) -> dict:
    """Return shot-level measurements and at most one zero-based retry index."""
    frames = []
    pairs = []
    samples = []
    candidates = []
    for index, path in enumerate(images):
        rgb = _sample(Path(path))
        channels = [rgb[offset::3] for offset in range(3)]
        luma = [round(0.2126 * r + 0.7152 * g + 0.0722 * b) for r, g, b in zip(*channels)]
        histogram = [0] * 16
        for value in luma:
            histogram[value // 16] += 1
        sorted_luma = sorted(luma)
        span = sorted_luma[math.floor(0.95 * len(luma))] - sorted_luma[math.floor(0.05 * len(luma))]
        color_contrast = max(pstdev(channel) for channel in channels)
        frames.append({
            "index": index,
            "file": Path(path).name,
            "mean_luma": round(fmean(luma), 2),
            "luma_stddev": round(pstdev(luma), 2),
            "luma_p95_minus_p05": span,
            "luma_histogram_16_bins": histogram,
            "max_rgb_channel_stddev": round(color_contrast, 2),
        })
        # Uniform luminance can be intentional in saturated artwork. Require
        # extremely low variation in every colour channel to flag a flat frame.
        if color_contrast < 3 and span <= 8:
            candidates.append((0, color_contrast, index, "Nearly uniform across all colour channels."))
        for earlier, previous in enumerate(samples):
            difference = fmean(abs(a - b) for a, b in zip(previous, rgb))
            repeated = difference <= 3.0
            pairs.append({
                "indices": [earlier, index],
                "mean_absolute_rgb_difference": round(difference, 2),
                "near_identical": repeated,
            })
            if repeated:
                candidates.append((1, difference, index, f"Nearly identical to shot {earlier}."))
        samples.append(rgb)

    selected = min(candidates) if candidates else None
    return {
        "sample_size": [32, 48],
        "frames": frames,
        "pairs": pairs,
        "retry_indices": [selected[2]] if selected else [],
        "reason": selected[3] if selected else "No flat or near-identical shot detected.",
    }
