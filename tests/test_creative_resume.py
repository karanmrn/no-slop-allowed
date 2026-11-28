import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from urllib.request import urlopen

from cut36.edit_plan import DURATIONS, plan
from studio import StudioServer


class CreativeResumeTests(unittest.TestCase):
    def test_restart_finishes_existing_job_and_serves_its_storyboards(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            job_id = "12345678" * 4
            job_dir = root / "jobs" / job_id
            relative = "output/brief-12345678"
            out = job_dir / relative
            out.mkdir(parents=True)
            (job_dir / "brief.txt").write_text("An evening coffee film")
            pending = job_dir / "pending-render.json"
            pending.write_text(json.dumps(["--treatment=craft", "--resume-folder", relative]))
            choice = {"winner": "b", "reason": "Opening frame shows the cup."}
            trace = {"status": "running", "treatment": "craft", "storyboard_choice": choice}
            (out / "traces.json").write_text(json.dumps(trace))
            (out / "final.mp4").write_bytes(b"unfinished")
            for board in ("a", "b"):
                (out / f"storyboard-{board}.jpg").write_bytes(b"\xff\xd8" + board.encode() + b"\xff\xd9")

            runner = root / "runner.py"
            runner.write_text("""
import json, sys, time
from pathlib import Path
assert sys.argv[1:] == ['brief.txt', '--output', 'output', '--treatment=craft',
                        '--resume-folder', 'output/brief-12345678']
out = Path(sys.argv[-1])
deadline = time.monotonic() + 5
while not Path('finish').exists():
    assert time.monotonic() < deadline
    time.sleep(.01)
(out / 'final.mp4').write_bytes(b'recovered')
trace = json.loads((out / 'traces.json').read_text())
trace['status'] = 'complete'
(out / 'traces.json').write_text(json.dumps(trace))
""")
            with StudioServer(runner, root / "jobs", port=0) as server:
                thread = threading.Thread(target=server.serve_forever)
                thread.start()
                try:
                    url = server.origin + "/api/jobs/" + job_id
                    with urlopen(url, timeout=3) as response:
                        status = json.load(response)
                    self.assertEqual(status["state"], "running")
                    self.assertEqual(status["storyboards"], choice)
                    for board in ("a", "b"):
                        with urlopen(url + "/board-" + board, timeout=3) as image:
                            self.assertEqual(image.headers.get_content_type(), "image/jpeg")
                            self.assertEqual(image.read(), (out / f"storyboard-{board}.jpg").read_bytes())
                    (job_dir / "finish").touch()
                    deadline = time.monotonic() + 5
                    while time.monotonic() < deadline:
                        with urlopen(url, timeout=3) as response:
                            status = json.load(response)
                        if status["state"] == "ready" and not pending.exists():
                            break
                        time.sleep(.02)
                    self.assertEqual(status["state"], "ready")
                    self.assertFalse(pending.exists())
                    with urlopen(server.origin + status["download"], timeout=3) as movie:
                        self.assertEqual(movie.read(), b"recovered")
                finally:
                    (job_dir / "finish").touch()
                    server.shutdown()
                    thread.join()

    def test_preflight_timing_and_copy(self):
        for treatment in DURATIONS:
            with self.subTest(treatment=treatment):
                edit = plan("# The Coffee Shop\nA brief.", treatment)
                self.assertEqual(edit["duration"], 15)
                self.assertEqual(sum(shot["seconds"] for shot in edit["shots"]), 15)
                self.assertEqual(edit["shots"][-1]["overlay"], "The Coffee Shop")
        for title in ("A revolutionary night", "A " * 40):
            with self.subTest(title=title):
                edit = plan("# " + title + "\nA brief.", "craft")
                self.assertEqual(edit["shots"][-1]["overlay"], "")
                self.assertTrue(edit["changes"])
