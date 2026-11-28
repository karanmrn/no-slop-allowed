import hashlib
import json
from pathlib import Path
import struct
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest
import wave

from PIL import Image
from cut36 import footage


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg required")
class FootageTest(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)

    def ffmpeg(self, *options):
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *options], check=True)

    def probe(self, path):
        return json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)
        ]))["streams"]

    def test_detects_real_scene_changes_and_builds_sync_audio(self):
        source = self.root / "original.mp4"
        self.ffmpeg(
            "-f", "lavfi", "-i", "color=black:size=320x180:rate=24:duration=3.5",
            "-f", "lavfi", "-i", "color=white:size=320x180:rate=24:duration=3.5",
            "-f", "lavfi", "-i", "color=red:size=320x180:rate=24:duration=3.5",
            "-f", "lavfi", "-i", "sine=frequency=220:duration=3.5",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=3.5",
            "-f", "lavfi", "-i", "sine=frequency=880:duration=3.5",
            "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];"
            "[3:a][4:a][5:a]concat=n=3:v=0:a=1[a]",
            "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-c:a", "aac", str(source),
        )
        original = source.read_bytes()
        images, clips, receipt = footage.prepare(source, self.root / "run", edit_frames=(48, 72, 96))
        self.assertEqual(source.read_bytes(), original)
        self.assertEqual(receipt["source_sha256"], hashlib.sha256(original).hexdigest())
        self.assertEqual([item["basis"] for item in receipt["cuts"]], ["opening", "scene_change", "scene_change"])
        for index, (item, seconds) in enumerate(zip(receipt["cuts"], (2, 3, 4))):
            self.assertAlmostEqual(item["source_start_seconds"], (0, 3.5, 7)[index], delta=0.25)
            video, = self.probe(clips[index])
            self.assertEqual((video["width"], video["height"]), (720, 1280))
            self.assertEqual(int(video["nb_frames"]), seconds * 24)
            with Image.open(images[index]) as still:
                pixel = still.convert("RGB").getpixel((360, 640))
            expected = ((0, 0, 0), (255, 255, 255), (255, 0, 0))[index]
            self.assertTrue(all(abs(a - b) <= 12 for a, b in zip(pixel, expected)), pixel)
        with wave.open(receipt["audio"]["path"]) as audio:
            self.assertEqual(audio.getframerate(), 48_000)
            self.assertEqual(audio.getnframes(), 9 * 48_000)
            for start, tone in zip((0, 2, 5), (220, 440, 880)):
                audio.setpos(round((start + 0.5) * 48_000))
                samples = [left for left, _ in struct.iter_unpack("<hh", audio.readframes(48_000))]
                crossings = sum(a <= 0 < b for a, b in zip(samples, samples[1:]))
                self.assertAlmostEqual(crossings, tone, delta=2)
            audio.setpos(round(8.75 * 48_000))
            self.assertFalse(any(audio.readframes(12_000)))

    def test_continuous_silent_clip_falls_back_to_spaced_moments(self):
        source = self.root / "continuous.mp4"
        self.ffmpeg("-f", "lavfi", "-i", "testsrc2=size=160x284:rate=24:duration=2",
                    "-c:v", "libx264", str(source))
        _, clips, receipt = footage.prepare(source, self.root / "run")
        self.assertIsNone(receipt["audio"]["path"])
        self.assertEqual([item["basis"] for item in receipt["cuts"]], ["opening", "temporal", "temporal"])
        self.assertEqual([item["source_start_seconds"] for item in receipt["cuts"]], [0.0, 0.666667, 1.333333])
        self.assertTrue(all(int(self.probe(path)[0]["nb_frames"]) == 96 for path in clips.values()))

    def test_invalid_local_input_leaves_no_prepared_artifacts(self):
        source = self.root / "bad.mp4"
        source.write_text("not a movie")
        run = self.root / "run"
        with self.assertRaises(ValueError):
            footage.prepare(source, run)
        self.assertFalse((run / "creator-footage").exists())
