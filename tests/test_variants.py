import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

from cut36 import variants


class EditorialChoicesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.images = []
        for i, color in enumerate(("red", "green", "blue")):
            path = self.root / f"shot-{i+1}.png"
            Image.new("RGB", (72, 128), color).save(path)
            self.images.append(path)
        self.plan = {
            "title": "House roast", "beats": [{"copy": s} for s in ("Open", "Pour", "Taste")],
            "signals": {"recommendation": "signal", "opening": {
                "focus": "result", "reason": "Lead with the finished cup.",
                "source_url": "https://example.org/cup"}},
        }
        self.events = []

    def render(self, creator=False):
        return variants.publish(self.plan, self.images, self.root, motion_clips={}, audio_file=None,
                                creator_footage=creator, step=lambda *event: self.events.append(event))

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires FFmpeg")
    def test_two_decodable_openings_from_same_three_assets(self):
        manifest = self.render()
        self.assertEqual(manifest["recommended"], "signal")
        story, signal = manifest["cuts"]
        self.assertEqual(signal["shots"], ["Taste", "Open", "Pour"])
        self.assertEqual((self.root / "final.mp4").read_bytes(), (self.root / signal["file"]).read_bytes())
        for cut, source_ids, dominant in ((story, [1, 2, 3], 0), (signal, [3, 1, 2], 2)):
            entry = next(event for event in self.events if event[2].get("cut") == cut["id"])
            self.assertEqual([s["source_shot"] for s in entry[3]["edit"]["timeline"]], source_ids)
            self.assertEqual(entry[3]["has_audio"], True)
            pixels = subprocess.check_output([
                "ffmpeg", "-v", "error", "-ss", "0.4", "-i", str(self.root / cut["file"]),
                "-frames:v", "1", "-vf", "crop=72:72:40:40,scale=1:1", "-pix_fmt", "rgb24",
                "-f", "rawvideo", "-",
            ])
            self.assertGreater(pixels[dominant], 200)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires FFmpeg")
    def test_context_opens_on_three_shared_images(self):
        self.plan["signals"]["opening"]["focus"] = "context"
        self.render()
        signal = next(event for event in self.events if event[2].get("cut") == "signal")
        opening = signal[3]["edit"]["timeline"][0]
        self.assertEqual(opening["source_images"], [p.name for p in self.images])
        self.assertEqual(opening["composition"], "three-panel establishing frame")
        for name, expected_channels in (("story", (0, 0, 0)), ("signal", (0, 1, 2))):
            raw = subprocess.check_output([
                "ffmpeg", "-v", "error", "-i", str(self.root / f"{name}.mp4"), "-frames:v", "1",
                "-vf", "scale=72:128", "-pix_fmt", "rgb24", "-f", "rawvideo", "-",
            ])
            frame = Image.frombytes("RGB", (72, 128), raw)
            for point, channel in zip(((36, 30), (12, 74), (60, 74)), expected_channels):
                rgb = frame.getpixel(point)
                self.assertEqual(rgb.index(max(rgb)), channel)
                self.assertGreater(max(rgb), 90)

    def test_failed_alternate_is_never_published(self):
        def fail_second(plan, images, path, **kwargs):
            path.write_bytes(b"encoded")
            if path.name == "signal.mp4":
                raise subprocess.CalledProcessError(1, "ffmpeg")
            return {}
        with patch("cut36.editor.render", side_effect=fail_second) as encode:
            self.render()
        self.assertEqual(encode.call_count, 2)
        manifest = json.loads((self.root / "cuts.json").read_text())
        self.assertEqual(manifest["selected"], "story")
        self.assertEqual([cut["id"] for cut in manifest["cuts"]], ["story"])
        self.assertFalse((self.root / "signal.mp4").exists())
        self.assertEqual((self.root / "final.mp4").read_bytes(), b"encoded")
        self.assertIn("Alternate opening unavailable", [event[0] for event in self.events])

    def test_creator_footage_retains_recorded_sequence(self):
        def encode(plan, images, path, **kwargs):
            path.write_bytes(b"original")
            self.assertEqual(kwargs["shot_order"], (0, 1, 2))
            return {}
        with patch("cut36.editor.render", side_effect=encode):
            self.assertEqual(self.render(creator=True)["selected"], "story")
