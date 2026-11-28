from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from cut36.studio_storyboard import render, shot_copy


class StoryboardTest(unittest.TestCase):
    def test_opening_identifies_subject_and_payoff_reflects_latest_revision(self):
        for subject in ("Louis Vuitton museum of trunk history", "handmade lamps"):
            brief = f"Make a film about {subject}.\nRevision: Go slowly.\nRevision: End in candlelight."
            title, captions = shot_copy(brief, 3)
            self.assertIn(subject, title)
            self.assertIn(subject, captions[0])
            self.assertIn("candlelight", captions[-1])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg")
    def test_publishes_fifteen_second_prompt_specific_movies(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            render("Coffee roasted daily", directory)
            movie = directory / "storyboard.mp4"
            first = movie.read_bytes()
            duration = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                                                "format=duration", "-of", "csv=p=0", str(movie)])
            self.assertEqual(float(duration), 15)
            render("A microphone records city traffic", directory)
            self.assertNotEqual(first, movie.read_bytes())

    def test_encoder_failure_preserves_published_preview(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            movie = directory / "storyboard.mp4"
            movie.write_bytes(b"previous")
            with patch("cut36.studio_storyboard.subprocess.run", side_effect=OSError), self.assertRaises(OSError):
                render("A craft studio", directory)
            self.assertEqual(movie.read_bytes(), b"previous")
            self.assertEqual(list(directory.iterdir()), [movie])
