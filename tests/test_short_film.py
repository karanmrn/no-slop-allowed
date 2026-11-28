import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from cut36 import short_film


class ShortFilmTests(unittest.TestCase):
    def test_rejects_wrong_duration_before_publishing_or_reviewing(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            board = folder / "storyboard-b.jpg"
            board.write_bytes(b"board")
            choice = {"winner": "b", "reason": "Visible detail"}
            with (
                patch.object(short_film.storyboard_choice, "choose", return_value=(board, choice)),
                patch.object(short_film, "queue_json", return_value={"video": {"url": "source"}}) as queue,
                patch.object(short_film.motion, "_transfer", side_effect=lambda _, path, *_rest: path.write_bytes(b"clip")),
                patch.object(short_film.subprocess, "run"),
                patch.object(short_film.subprocess, "check_output", return_value=b"12"),
                patch.object(short_film.final_review, "review") as review,
            ):
                with self.assertRaisesRegex(RuntimeError, "15-second request"):
                    short_film.render("Handmade lamps", "craft", folder)
            self.assertEqual(queue.call_args.args[1]["duration"], "15")
            review.assert_not_called()
            self.assertFalse((folder / "final.mp4").exists())
            trace = json.loads((folder / "traces.json").read_text())
            self.assertEqual(trace["status"], "failed")
            self.assertEqual(trace["storyboard_choice"], choice)
            self.assertNotIn("progress", trace)
