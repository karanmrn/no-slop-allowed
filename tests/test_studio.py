import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from studio import StudioServer


class ScreeningRoomTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        root = Path(scratch.name)
        runner = root / "run.py"
        runner.write_text(
            "from pathlib import Path\n"
            "import sys, time\n"
            "brief = Path(sys.argv[1]).read_text()\n"
            "assert sys.argv[2] == '--output'\n"
            "time.sleep(0.25)\n"
            "if brief == 'fail': raise SystemExit(1)\n"
            "out = Path(sys.argv[3]) / 'brief-aabbccdd'\n"
            "out.mkdir()\n"
            "(out / 'final.mp4').write_bytes(brief.encode())\n"
            "(out / 'traces.json').write_text('{}')\n",
            encoding="utf-8",
        )
        self.server = StudioServer(runner, root / "jobs", port=0)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def request(self, path, body=None, headers=None):
        if body is not None:
            headers = {"Origin": self.origin, "Content-Type": "application/json", **(headers or {})}
            body = json.dumps(body).encode()
        return urlopen(Request(self.origin + path, data=body, headers=headers or {}), timeout=4)

    def wait_for(self, status_url):
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            with self.request(status_url) as response:
                job = json.load(response)
            if job["state"] != "running":
                return job
            time.sleep(0.025)
        self.fail("Runner did not finish")

    def test_submits_a_brief_and_serves_the_cut_download_and_trace(self):
        with self.request("/") as page:
            self.assertIn(b"Screening room", page.read())
        with self.request("/api/jobs", {"brief": "Portable projector"}) as response:
            self.assertEqual(response.status, 202)
            status_url = json.load(response)["status"]
        with self.assertRaises(HTTPError) as busy:
            self.request("/api/jobs", {"brief": "Another idea"})
        self.assertEqual(busy.exception.code, 409)
        job = self.wait_for(status_url)
        self.assertEqual(job["state"], "ready")
        with self.request(job["movie"], headers={"Range": "bytes=0-7"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.headers["Content-Range"], "bytes 0-7/18")
            self.assertEqual(response.read(), b"Portable")
        with self.request(job["download"]) as response:
            self.assertIn("attachment", response.headers["Content-Disposition"])
            self.assertEqual(response.read(), b"Portable projector")
        with self.request(job["trace"]) as response:
            self.assertEqual(json.load(response), {})

    def test_rejects_foreign_requests_and_allows_retry_after_runner_failure(self):
        for headers in ({"Origin": "https://example.test"}, {"Host": "example.test"}):
            with self.assertRaises(HTTPError) as rejected:
                self.request("/api/jobs", {"brief": "Rejected"}, headers)
            self.assertEqual(rejected.exception.code, 403)
        with self.assertRaises(HTTPError) as rejected:
            self.request("/api/jobs", {"brief": " "})
        self.assertEqual(rejected.exception.code, 400)
        with self.request("/api/jobs", {"brief": "fail"}) as response:
            status_url = json.load(response)["status"]
        self.assertEqual(self.wait_for(status_url)["state"], "failed")
        with self.request("/api/jobs", {"brief": "Recovered"}) as response:
            next_url = json.load(response)["status"]
        self.assertEqual(self.wait_for(next_url)["state"], "ready")
