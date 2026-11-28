import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image

from cut36 import storyboard_choice as boards


class StoryboardChoiceTests(unittest.TestCase):
    def test_select_cache_and_repair_corrupt_board(self):
        def generate(prompt, path, seed, *, checkpoint):
            Image.new("RGB", (60, 100), "#798880").save(path)
            return {"model": "test"}
        with TemporaryDirectory() as tmp, patch.object(boards.provider, "generate", side_effect=generate) as gen, \
                patch.object(boards.screening, "_inspect", return_value=(
                    {"winner": "b", "scores": [2, 4], "reason": "The second panel shows the handle turning."}, {})) as review:
            args = ("A pocket drill", "craft", "hold the shot", Path(tmp))
            winner, trace = boards.choose(*args)
            self.assertEqual(winner.name, "storyboard-b.jpg")
            self.assertEqual(trace["method"], "vision")
            self.assertNotEqual(gen.call_args_list[0].args[0], gen.call_args_list[1].args[0])
            self.assertEqual(boards.choose(*args)[1], trace)
            self.assertEqual(gen.call_count, 2)
            self.assertEqual(review.call_count, 1)
            winner.write_bytes(b"damaged")
            boards.choose(*args)
            self.assertEqual(gen.call_count, 3)

    def test_failed_second_board_reuses_first_image_and_second_request_identity(self):
        attempts = []

        def generate(prompt, path, seed, *, checkpoint):
            attempts.append((path.name, checkpoint))
            if path.name == "storyboard-b.jpg" and sum(x[0] == path.name for x in attempts) == 1:
                raise RuntimeError("poll interrupted")
            Image.new("RGB", (30, 60), "yellow").save(path)
            return {"model": "test"}

        with TemporaryDirectory() as tmp, patch.object(boards.provider, "generate", side_effect=generate), \
                patch.object(boards.screening, "_inspect", side_effect=RuntimeError("offline")):
            args = ("Coffee", "launch", "Show the product", Path(tmp))
            with self.assertRaisesRegex(RuntimeError, "interrupted"):
                boards.choose(*args)
            boards.choose(*args)
            self.assertCountEqual([name for name, _ in attempts], ["storyboard-a.jpg", "storyboard-b.jpg", "storyboard-b.jpg"])
            retried = [checkpoint for name, checkpoint in attempts if name == "storyboard-b.jpg"]
            self.assertEqual(retried[0], retried[1])
            self.assertNotIn(next(checkpoint for name, checkpoint in attempts if name == "storyboard-a.jpg"), retried)

    def test_reference_pixels_and_fallback(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            asset = root / "pack.jpg"
            Image.new("RGB", (45, 60), "red").save(asset)
            with patch.object(boards, "queue_json", return_value={"images": [{"url":"https://example.com/image.jpg"}]}) as queue, \
                    patch.object(boards.provider, "_fetch", return_value=asset.read_bytes()), \
                    patch.object(boards.screening, "_inspect", side_effect=RuntimeError("unavailable")):
                _, trace = boards.choose("Milk", "launch", "Pour", root, brand_asset=asset)
                self.assertEqual(queue.call_count, 2)
                self.assertTrue(queue.call_args.args[1]["image_urls"][0].startswith("data:image/jpeg;base64,"))
                self.assertEqual(trace["candidates"][0]["brand_asset"]["filename"], asset.name)
                self.assertEqual(trace["method"], "local luminance contrast")
                self.assertNotIn("base64", json.dumps(trace))
