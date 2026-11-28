"""Serve the local Cut36 screening room. Start with python studio.py."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import threading
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
MAX_BODY = 48_000
MAX_BRIEF = 4_000
RUN_TIMEOUT = 600
ASSETS = {"/": ("index.html", "text/html"),
          "/studio.css": ("studio.css", "text/css"),
          "/studio.js": ("studio.js", "text/javascript")}
ARTIFACTS = {"film": "final.mp4", "download": "final.mp4", "trace": "traces.json"}
JOB_ROUTE = re.compile(r"/api/jobs/([0-9a-f]{32})(?:/(film|download|trace))?")


class StudioServer(ThreadingHTTPServer):
    def __init__(self, runner, jobs_dir, port=8765):
        self.runner = Path(runner).resolve()
        self.jobs_dir = Path(jobs_dir).resolve()
        self.lock = threading.Lock()
        self.active = None
        self.jobs = {}
        super().__init__(("127.0.0.1", port), StudioHandler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.origin = f"http://{self.host}"

    def submit(self, brief):
        with self.lock:
            if self.active is not None:
                return None
            job = uuid4().hex
            directory = self.jobs_dir / job
            directory.mkdir(mode=0o700, parents=True)
            (directory / "brief.txt").write_text(brief, encoding="utf-8")
            self.jobs[job] = ("running", None)
            self.active = job
            threading.Thread(target=self.render, args=(job, directory)).start()
            return f"/api/jobs/{job}"

    def render(self, job, directory):
        state, artifact_dir = "failed", None
        try:
            output = directory / "output"
            output.mkdir()
            with subprocess.Popen(
                [sys.executable, str(self.runner), str(directory / "brief.txt"), "--output", str(output)],
                cwd=self.runner.parent,
                stdin=subprocess.DEVNULL,
                start_new_session=True,
            ) as process:
                try:
                    returncode = process.wait(timeout=RUN_TIMEOUT)
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait()
                    print("Cut36 runner timed out.", file=sys.stderr)
                    return
            if returncode:
                return
            candidates = [path for path in output.glob("brief-*")
                          if re.fullmatch(r"brief-[0-9a-f]{8}", path.name)
                          and path.is_dir() and not path.is_symlink()]
            if len(candidates) == 1:
                candidate = candidates[0]
                if all((candidate / name).is_file() and not (candidate / name).is_symlink()
                       and (candidate / name).stat().st_size > 0
                       for name in ("final.mp4", "traces.json")):
                    state, artifact_dir = "ready", candidate
        except OSError as exc:
            print(f"Cut36 runner could not finish: {exc}", file=sys.stderr)
        finally:
            with self.lock:
                self.jobs[job] = (state, artifact_dir)
                self.active = None


class StudioHandler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def respond(self, status, kind, length, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; style-src 'self'; "
                         "connect-src 'self'; media-src 'self'; frame-ancestors 'none'; "
                         "base-uri 'none'; form-action 'self'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()

    def send_json(self, status, data):
        body = json.dumps(data).encode()
        self.respond(status, "application/json", len(body))
        if self.command != "HEAD":
            self.wfile.write(body)

    def local_host(self):
        return self.headers.get_all("Host") == [self.server.host]

    def do_POST(self):
        if not self.local_host() or self.headers.get_all("Origin") != [self.server.origin]:
            self.send_json(403, {"error": "Submit from the local screening room."})
            return
        if self.path != "/api/jobs":
            self.send_json(404, {"error": "Page unavailable."})
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "Expected a JSON brief."})
            return
        lengths = self.headers.get_all("Content-Length") or []
        if self.headers.get("Transfer-Encoding") or len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,8}", lengths[0]):
            self.send_json(400, {"error": "Invalid request length."})
            return
        length = int(lengths[0])
        if length > MAX_BODY:
            self.send_json(413, {"error": "Brief is too long."})
            return
        try:
            data = json.loads(self.rfile.read(length))
            brief = data.get("brief") if isinstance(data, dict) else None
            if not isinstance(brief, str) or not 0 < len(brief.strip()) <= MAX_BRIEF:
                raise ValueError
            brief.encode("utf-8")
        except (ValueError, TimeoutError, RecursionError):
            self.send_json(400, {"error": "Enter a brief of 1–4,000 characters."})
            return
        try:
            status_url = self.server.submit(brief.strip())
        except OSError as exc:
            print(f"Cut36 could not save a brief: {exc}", file=sys.stderr)
            self.send_json(500, {"error": "Could not save the brief. Check the terminal."})
            return
        if status_url is None:
            self.send_json(409, {"error": "A cut is already rendering. Try again when it finishes."})
        else:
            self.send_json(202, {"status": status_url})

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.local_host():
            self.send_json(403, {"error": "Open the local screening room."})
            return
        if self.path in ASSETS:
            filename, content_type = ASSETS[self.path]
            self.send_file(ROOT / "studio_web" / filename, content_type + "; charset=utf-8")
            return
        match = JOB_ROUTE.fullmatch(self.path)
        if match:
            job, artifact = match.groups()
            with self.server.lock:
                record = self.server.jobs.get(job)
            if record:
                state, directory = record
                if artifact is None:
                    data = {"state": state}
                    if state == "ready":
                        base = f"/api/jobs/{job}"
                        data.update(movie=f"{base}/film", download=f"{base}/download", trace=f"{base}/trace")
                    if state == "failed":
                        data["error"] = "The cut could not finish. Check the terminal and try again."
                    self.send_json(200, data)
                    return
                if directory is not None:
                    extra = {"Content-Disposition": 'attachment; filename="Cut36.mp4"'} if artifact == "download" else {}
                    kind = "application/json" if artifact == "trace" else "video/mp4"
                    self.send_file(directory / ARTIFACTS[artifact], kind, extra)
                    return
        self.send_json(404, {"error": "Page unavailable."})

    def send_file(self, path, kind, headers=None):
        try:
            stream = path.open("rb")
        except OSError:
            self.send_json(404, {"error": "File unavailable."})
            return
        with stream:
            size = path.stat().st_size
            start, end, status = 0, size - 1, 200
            headers = dict(headers or {})
            if kind == "video/mp4":
                headers["Accept-Ranges"] = "bytes"
                request_range = self.headers.get("Range")
                if request_range:
                    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", request_range)
                    if match and any(match.groups()):
                        first, last = match.groups()
                        if first:
                            start = int(first)
                            if last:
                                end = min(end, int(last))
                        else:
                            start = max(0, size - int(last))
                    if not match or not any(match.groups()) or start > end:
                        headers["Content-Range"] = f"bytes */{size}"
                        self.respond(416, kind, 0, headers)
                        return
                    headers["Content-Range"] = f"bytes {start}-{end}/{size}"
                    status = 206
            remaining = end - start + 1
            self.respond(status, kind, remaining, headers)
            if self.command == "HEAD":
                return
            stream.seek(start)
            while remaining:
                chunk = stream.read(min(remaining, 64 * 1024))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)


def main():
    runner = ROOT / "run.py"
    if not runner.is_file():
        print("Cut36 needs run.py alongside studio.py. See STUDIO.md.", file=sys.stderr)
        return 1
    try:
        with StudioServer(runner, ROOT / "outputs" / ".studio") as server:
            print(f"Cut36 screening room: {server.origin}", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        return 0
    except OSError as exc:
        print(f"Could not start Cut36: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
