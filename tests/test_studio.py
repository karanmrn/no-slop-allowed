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
            "import json, sys, time\n"
            "brief = Path(sys.argv[1]).read_text()\n"
            "assert sys.argv[2] == '--output'\n"
            "if brief == 'with files':\n"
            "    assert sys.argv[4:]==['--format=product macro','--music=demo track','--still',"
            "'--music-file','soundtrack','--footage','footage','--signals','signals.json']\n"
            "    assert Path('soundtrack').read_bytes()==b'music' and Path('footage').read_bytes()==b'clip'\n"
            "    assert json.loads(Path('signals.json').read_bytes())=={'references':[]}\n"
            "if brief == 'storyboard engine':\n"
            "    assert sys.argv[4:]==['--engine=storyboard-first','--treatment=launch','--format=launch',"
            "'--brand-image','brand-image','--music-file','soundtrack','--footage','footage']\n"
            "    assert not Path('pending-render.json').exists()\n"
            "    assert Path('brand-image').read_bytes() == b'brand'\n"
            "    assert Path('soundtrack').read_bytes() == b'audio'\n"
            "    assert Path('footage').read_bytes() == b'clip'\n"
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

    def test_running_job_reports_active_phase_after_an_optional_screening_failure(self):
        job_id = "1" * 32
        directory = self.server.jobs_dir / job_id / "output" / "brief-aabbccdd"
        directory.mkdir(parents=True)
        progress = "Animating storyboard shots with Kling · 0 of 3 processed"
        (directory / "traces.json").write_text(json.dumps({
            "steps": [{"name": "Visual screening unavailable"}], "progress": progress,
        }))
        with self.server.lock:
            self.server.jobs[job_id] = ("running", None)
        with self.request("/api/jobs/" + job_id) as response:
            self.assertEqual(json.load(response), {
                "state": "running", "step": "Visual screening unavailable", "progress": progress,
            })

    def test_storyboard_is_available_while_final_is_still_rendering(self):
        job = "a" * 32
        directory = self.server.jobs_dir / job
        directory.mkdir(parents=True)
        self.server.jobs[job] = ("running", None)
        url = "/api/jobs/" + job
        with self.request(url) as response:
            self.assertNotIn("preview", json.load(response))
        (directory / "storyboard.mp4").write_bytes(b"storyboard")
        with self.request(url) as response:
            self.assertEqual(json.load(response), {"state": "running", "preview": url + "/storyboard"})
        with self.request(url + "/storyboard", headers={"Range": "bytes=0-4"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.read(), b"story")
        with self.request(url + "/storyboard-download") as response:
            self.assertEqual(response.headers["Content-Disposition"], 'attachment; filename="Cut36-storyboard.mp4"')
            self.assertEqual(response.read(), b"storyboard")
        with self.assertRaises(HTTPError) as pending:
            self.request(url + "/film")
        self.assertEqual(pending.exception.code, 404)

    def test_submits_a_brief_and_serves_the_cut_download_and_trace(self):
        with self.request("/") as page:
            html = page.read()
            self.assertIn(b"What would you like to create?", html)
            self.assertNotIn(b"Play sample", html)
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

    def test_ready_cuts_are_listed_after_restart_and_example_supports_scrubbing(self):
        with self.request("/api/jobs", {"brief": "Morning coffee"}) as response:
            job_url = json.load(response)["status"]
        self.assertEqual(self.wait_for(job_url)["state"], "ready")
        with self.request("/api/library") as response:
            library = json.load(response)
        self.assertEqual(library[0]["title"], "Morning coffee")
        with StudioServer(self.server.runner, self.server.jobs_dir, port=0) as restored:
            self.assertEqual(restored.history(), library)
        with self.request("/preview.mp4", headers={"Range": "bytes=0-15"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(len(response.read()), 16)
        with self.request("/preview.json") as response:
            self.assertEqual(json.load(response)["status"], "complete")

    def test_selected_opening_controls_download_and_survives_restart(self):
        with self.request("/api/jobs", {"brief": "Bakery"}) as response:
            url = json.load(response)["status"]
        self.wait_for(url)
        job = url.rsplit("/", 1)[1]
        _, directory = self.server.jobs[job]
        cuts = []
        for key in ("story", "signal"):
            (directory / f"{key}.mp4").write_bytes(key.encode())
            cuts.append({"id": key, "title": key, "reason": "test", "file": f"{key}.mp4"})
        manifest = {"selected": "story", "recommended": "story", "cuts": cuts}
        (directory / "cuts.json").write_text(json.dumps(manifest))
        with self.request(url + "/selection", {"id": "signal"}) as response:
            self.assertEqual(json.load(response)["selected"], "signal")
        with self.request(url + "/download") as response:
            self.assertEqual(response.read(), b"signal")
        with self.request(url + "/cuts/story") as response:
            self.assertEqual(response.read(), b"story")
        with self.assertRaises(HTTPError):
            self.request(url + "/selection", {"id": "missing"})
        # Simulate interruption between publishing the movie and committing its manifest.
        (directory / "final.mp4").unlink()
        (directory / "final.mp4").write_bytes(b"story")
        with StudioServer(self.server.runner, self.server.jobs_dir, port=0) as restarted:
            self.assertEqual(restarted.jobs[job][0], "ready")
            self.assertEqual((directory / "final.mp4").read_bytes(), b"signal")

    def upload(self, data, blobs, headers=None):
        metadata = json.dumps(data).encode()
        request_headers = {"Origin": self.origin, "Content-Type": "application/vnd.cut36.job",
                           "X-Cut36-Metadata-Length": str(len(metadata)), **(headers or {})}
        return urlopen(Request(self.origin + "/api/jobs", data=metadata + b"".join(blobs),
                               headers=request_headers), timeout=4)

    def test_creative_controls_forward_only_known_files_and_options(self):
        payload = [b"music", b"clip", b'{"references":[]}']
        sizes = dict(zip(("audio", "footage", "evidence"), map(len, payload)))
        data = {"brief": "with files", "format": "product macro", "music": "demo track",
                "animate": False, "sizes": sizes}
        with self.assertRaises(HTTPError) as rejected:
            self.upload(data, payload, {"Origin": "https://example.test"})
        self.assertEqual(rejected.exception.code, 403)
        with self.upload(data, payload) as response:
            url = json.load(response)["status"]
        self.assertEqual(self.wait_for(url)["state"], "ready")
        for sizes, blobs in [({"../arbitrary": 1}, [b"x"]), ({"footage": 32 * 1024**2 + 1}, []),
                             ({"evidence": 1}, [b"x"]), ({"audio": 3}, [b"xx"])]:
            with self.subTest(sizes=sizes), self.assertRaises(HTTPError) as invalid:
                self.upload({"brief": "invalid", "sizes": sizes}, blobs)
            self.assertEqual(invalid.exception.code, 400)


    def test_storyboard_first_engine_preserves_assets_and_uses_its_own_run(self):
        payload = [b"brand", b"audio", b"clip"]
        sizes = dict(zip(("brand", "audio", "footage"), map(len, payload)))
        options = {"brief": "storyboard engine", "engine": "storyboard-first",
                   "format": "launch", "treatment": "launch", "sizes": sizes}
        with self.upload(options, payload) as response:
            url = json.load(response)["status"]
        self.assertEqual(self.wait_for(url)["state"], "ready")
        for invalid in ({"engine": "unknown"}, {"engine": "storyboard-first", "animate": False}):
            with self.assertRaises(HTTPError) as response:
                self.request("/api/jobs", {"brief": "Invalid engine request", **invalid})
            self.assertEqual(response.exception.code, 400)

    def test_document_upload_reaches_runner_and_allows_document_only_brief(self):
        blobs = [b"# Orbit", b"The launch is Friday at noon."]
        documents = [{"name": name, "size": len(blob)}
                     for name, blob in zip(("title.md", "event.txt"), blobs)]
        with self.upload({"brief": "", "documents": documents}, blobs) as response:
            url = json.load(response)["status"]
        job = self.wait_for(url)
        self.assertEqual(job["state"], "ready")
        with self.request(job["download"]) as response:
            self.assertEqual(response.read(), b"# Orbit\n\nThe launch is Friday at noon.")

    def test_unreadable_document_returns_actionable_error_and_releases_render_slot(self):
        with self.assertRaises(HTTPError) as rejected:
            self.upload({"brief": "Launch", "documents": [{"name": "bad.docx", "size": 1}]}, [b"x"])
        self.assertIn("bad.docx", json.load(rejected.exception)["error"])
        with self.request("/api/jobs", {"brief": "Recovered"}) as response:
            url = json.load(response)["status"]
        self.assertEqual(self.wait_for(url)["state"], "ready")
