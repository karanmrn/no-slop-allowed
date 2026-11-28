import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

from cut36.editor import render


@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'Requires ffmpeg and ffprobe')
class MotionEditTest(unittest.TestCase):
    def test_conforms_short_and_long_motion_shots(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            still = root / 'still.jpg'
            Image.new('RGB', (288, 512), 'green').save(still)
            # Landscape 0.75s at 12fps loops; tall 6s at 30fps trims to the five-second shot.
            clips = {0: root / 'short.mp4', 2: root / 'long.mp4'}
            for index, size, fps, seconds in [(0, '390x220', 12, 0.75), (2, '240x600', 30, 6)]:
                subprocess.run([
                    'ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc2=s={size}:r={fps}',
                    '-f', 'lavfi', '-i', 'sine=frequency=555', '-t', str(seconds),
                    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', str(clips[index])
                ], check=True)
            plan = {'title': 'Test film', 'beats': [{'copy': line} for line in ('Open', 'Hold', 'Finish')]}
            movie = root / 'final.mp4'
            report = render(plan, [still] * 3, movie, motion_clips=clips)
            self.assertEqual((report['width'], report['height']), (720, 1280))
            self.assertAlmostEqual(report['duration'], 15, places=1)
            self.assertEqual(report['edit']['motion_clips'],
                             [{'shot': 1, 'filename': 'short.mp4'}, {'shot': 3, 'filename': 'long.mp4'}])
            streams = json.loads(subprocess.check_output([
                'ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(movie)
            ]))['streams']
            self.assertEqual([stream['codec_type'] for stream in streams], ['video', 'audio'])
            self.assertEqual(int(streams[0]['nb_frames']), 360)
            self.assertEqual(streams[0]['r_frame_rate'], '24/1')

            def frame_at(seconds):
                pixels = subprocess.check_output([
                    'ffmpeg', '-v', 'error', '-ss', str(seconds), '-i', str(movie), '-frames:v', '1',
                    '-vf', 'scale=72:128', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'
                ])
                return Image.frombytes('RGB', (72, 128), pixels).crop((0, 0, 72, 64))

            # Check source motion well beyond the first clip's original duration.
            for t in [2, 11]:
                difference = ImageChops.difference(frame_at(t), frame_at(t + 0.3))
                self.assertGreater(sum(ImageStat.Stat(difference).mean), 4)
            red, green, blue = ImageStat.Stat(frame_at(6)).mean
            self.assertGreater(green, max(red, blue) + 60)
            subprocess.run(['ffmpeg', '-v', 'error', '-i', str(movie), '-f', 'null', '-'], check=True)

    def test_invalid_shot_index(self):
        with self.assertRaisesRegex(ValueError, 'indices'):
            render({'beats': [{}] * 3}, [Path('still')] * 3, Path('unused.mp4'), motion_clips={3: Path('clip')})
