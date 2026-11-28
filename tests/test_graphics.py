import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from cut36.graphics import create


class GraphicsTests(unittest.TestCase):
    def test_three_animated_portrait_sources(self):
        plan = {"title": "Pocket sampler", "selected_concept": "The sampled city",
                "beats": [{"copy": "Catch it."}] * 3}
        with tempfile.TemporaryDirectory() as tmp:
            images, clips, trace = create(plan, Path(tmp))
            self.assertEqual(trace["study"], "Signal capture")
            self.assertEqual(set(clips), {0, 1, 2})
            for i, path in clips.items():
                with Image.open(images[i]) as poster:
                    self.assertEqual(poster.size, (720, 1280))
                hashes = subprocess.check_output([
                    "ffmpeg", "-v", "error", "-i", str(path), "-vf",
                    "crop=720:550:0:150,scale=90:68", "-f", "framemd5", "-"
                ], text=True)
                rows = [s.split(",")[-1] for s in hashes.splitlines() if not s.startswith("#")]
                self.assertEqual(len(rows), trace["frames"][i])
                self.assertGreater(len(set(rows)), 5)
