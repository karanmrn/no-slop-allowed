import tempfile
import unittest
from pathlib import Path

from cut36.critic import assess


class ShotCriticTests(unittest.TestCase):
    def test_flat_and_duplicate_frames(self):
        with tempfile.TemporaryDirectory() as directory:
            def fixture(name, pixels):
                path = Path(directory) / (name + ".ppm")
                path.write_bytes(b"P6\n32 48\n255\n" + bytes(pixels))
                return path

            red = fixture("red", [200, 0, 0] * 1536)
            stripes = fixture("stripes", ([255, 255, 255] * 16 + [0, 0, 0] * 16) * 48)
            reverse = fixture("reverse", ([0, 0, 0] * 16 + [255, 255, 255] * 16) * 48)
            self.assertEqual(assess([stripes, reverse])["retry_indices"], [])
            report = assess([stripes, reverse, stripes])
            self.assertEqual(report["retry_indices"], [2])
            self.assertTrue(report["pairs"][1]["near_identical"])
            self.assertEqual(report["frames"][0]["luma_p95_minus_p05"], 255)
            report = assess([red, stripes, stripes])
            self.assertEqual(report["retry_indices"], [0])
            self.assertEqual(sum(report["frames"][0]["luma_histogram_16_bins"]), 1536)
