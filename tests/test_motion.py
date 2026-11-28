import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from cut36 import motion


class HeroMotionTests(unittest.TestCase):
    def test_provider_receipt_and_corrupt_download(self):
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            image, sample, destination = (work / name for name in ("shot.jpg", "sample.mp4", "hero.mp4"))
            image.write_bytes(b"\xff\xd8\xffsource fixture")
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=96x128:d=0.25",
                            "-c:v", "libx264", str(sample)], check=True)
            def transfer(url, path, deadline, limit, payload=None, key=None):
                if payload:
                    data = json.loads(payload.read_text())
                    self.assertTrue(data["image_url"].startswith("data:image/jpeg;base64,"))
                    self.assertEqual(url, "https://fal.run/" + motion.MODEL)
                    self.assertEqual(key, "mock-key")
                    path.write_text(json.dumps({"video": {"url": "https://fal.media/movie?signature=secret"}}))
                else:
                    self.assertIsNone(key)
                    path.write_bytes(sample.read_bytes())
            with patch.dict(os.environ, FAL_KEY="mock-key"), patch.object(motion, "_transfer", transfer):
                receipt = motion.animate(image, "A gentle tilt", destination)
                serialized = json.dumps(receipt)
                for private in ("data:", "mock-key", "signature", "secret"):
                    self.assertNotIn(private, serialized)
                self.assertEqual(receipt["result"]["height"], 128)
                self.assertEqual(destination.read_bytes(), sample.read_bytes())
                original = destination.read_bytes()
                sample.write_bytes(b"truncated")
                with self.assertRaisesRegex(RuntimeError, "MP4"):
                    motion.animate(image, "A gentle tilt", destination)
                self.assertEqual(destination.read_bytes(), original)
