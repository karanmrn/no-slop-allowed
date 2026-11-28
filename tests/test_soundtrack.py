import hashlib
import subprocess
import tempfile
import unittest
from pathlib import Path

from cut36 import soundtrack


class SoundtrackTests(unittest.TestCase):
    def test_short_audio_loops_and_invalid_audio_preserves_video(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            movie, music = folder / "film.mp4", folder / "my-tone.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=96x128:d=2",
                            "-c:v", "libx264", str(movie)], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:d=0.35",
                            str(music)], check=True)

            def video_hash():
                return subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(movie), "-map",
                                                "0:v:0", "-c", "copy", "-f", "hash", "-"])

            original = video_hash()
            soundtrack.validate(music)
            result = soundtrack.replace(movie, music)
            self.assertEqual(result["source_sha256"], hashlib.sha256(music.read_bytes()).hexdigest())
            self.assertEqual(result["source"], "my-tone.wav")
            self.assertEqual(video_hash(), original)
            self.assertEqual(float(soundtrack._streams(movie)[1]["duration"]), 2.0)
            exported = movie.read_bytes()
            bad = folder / "invalid.wav"
            bad.write_text("no media")
            with self.assertRaises(ValueError):
                soundtrack.validate(bad)
            with self.assertRaises(ValueError):
                soundtrack.replace(movie, bad)
            self.assertEqual(movie.read_bytes(), exported)
