import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from cut36 import final_review


class FinalReviewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = Path(cls.temp.name) / 'sample.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
                        'testsrc2=size=96x144:rate=12:duration=4', '-f', 'lavfi',
                        '-i', 'sine=duration=4', '-c:v', 'libx264', '-pix_fmt',
                        'yuv420p', '-c:a', 'aac', str(cls.source)], check=True)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.movie = self.source.with_name('cut.mp4')
        self.original = self.source.read_bytes()
        self.movie.write_bytes(self.original)

    def judge(self, choose_repair):
        def run(images, instruction, prompt):
            for image in images:
                self.assertTrue(image.is_file())
            if 'candidate A' in instruction:
                repair = 'A' if final_review._repair_first(self.original) else 'B'
                winner = repair if choose_repair else ('B' if repair == 'A' else 'A')
                return {'winner': winner, 'reason': 'The first image has a clear subject.'}, {}
            return {'action': 'promote_middle', 'reason': 'The middle shot first reveals the product.'}, {}
        return run

    def test_winning_repair_has_audio_and_preserves_length(self):
        with patch.object(final_review.screening, '_inspect', side_effect=self.judge(True)):
            result = final_review.review('A product film', self.movie)
        self.assertEqual('repair', result['selected'])
        self.assertNotEqual(self.original, self.movie.read_bytes())
        subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(self.movie),
                        '-map','0:v:0','-map','0:a:0','-f','null','-'],check=True)
        meta = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format',
                                                  '-of','json',str(self.movie)]))
        self.assertAlmostEqual(float(meta['format']['duration']), 4, delta=.12)

    def test_losing_repair_keeps_original_bytes(self):
        with patch.object(final_review.screening, '_inspect', side_effect=self.judge(False)) as judge:
            result = final_review.review('A product film', self.movie)
        self.assertEqual(2, judge.call_count)
        self.assertEqual('original', result['selected'])
        self.assertEqual(self.original, self.movie.read_bytes())

    def test_unavailable_critic_keeps_original_bytes(self):
        with patch.object(final_review.screening, '_inspect', side_effect=RuntimeError('unavailable')):
            result = final_review.review('A product film', self.movie)
        self.assertEqual('original', result['selected'])
        self.assertIn('unavailable', result['reason'])
        self.assertEqual(self.original, self.movie.read_bytes())
