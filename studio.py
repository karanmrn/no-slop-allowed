"""Serve the local Cut36 screening room. Start with python studio.py."""

from concurrent.futures import ThreadPoolExecutor
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import signal
import shutil
from sqlite3 import DatabaseError
import subprocess
import sys
import threading
from uuid import uuid4

from cut36.studio_connectors import ConnectorUnavailable, import_source

from cut36 import studio_documents
from cut36.studio_profiles import COOKIE, PROFILE_ROUTE, SESSION_SECONDS, ProfileError, ProfileStore

ROOT = Path(__file__).resolve().parent
MAX_BODY = 48_000
MAX_BRIEF = 4_000
UPLOADS = {"brand": ("--brand-image", "brand-image", 8 * 1024**2),
           "audio": ("--music-file", "soundtrack", 12 * 1024**2),
           "footage": ("--footage", "footage", 32 * 1024**2),
           "evidence": ("--signals", "signals.json", 256 * 1024)}
UPLOAD_TYPE = "application/vnd.cut36.job"


def parse_options(data):
    flags = []
    engine = data.get("engine")
    if engine is not None:
        if engine != "storyboard-first":
            raise ValueError("Choose an available video engine.")
        flags.append("--engine=storyboard-first")
    treatment = data.get("treatment")
    if treatment is not None:
        from cut36.short_film import TREATMENTS
        if not isinstance(treatment, str) or treatment not in TREATMENTS:
            raise ValueError("Choose an available film treatment.")
        flags.append("--treatment=" + treatment)
    for key in ("format", "music"):
        value = data.get(key, "")
        if not isinstance(value, str) or len(value) > 200 or any(ord(ch) < 32 for ch in value):
            raise ValueError("Format and track names must fit on one line of up to 200 characters.")
        if value.strip():
            flags.append(f"--{key}={value.strip()}")
    animate = data.get("animate", True)
    if not isinstance(animate, bool):
        raise ValueError("Select a valid motion setting.")
    if not animate:
        if engine == "storyboard-first":
            raise ValueError("Enable scene animation to use the storyboard-first engine.")
        flags.append("--still")
    return flags


def save_uploads(directory, sizes, source):
    flags = []
    for name, (flag, filename, _) in UPLOADS.items():
        remaining = sizes.get(name, 0)
        if not remaining:
            continue
        path = directory / filename
        with path.open("xb") as out:
            while remaining:
                chunk = source.read(min(remaining, 64 * 1024))
                if not chunk:
                    raise ValueError("The upload was interrupted.")
                remaining -= len(chunk)
                out.write(chunk)
        if name == "evidence":
            try:
                if not isinstance(json.loads(path.read_bytes()), dict):
                    raise ValueError
            except (ValueError, RecursionError):
                raise ValueError("Choose an evidence JSON file containing an object.") from None
        flags.extend([flag, filename])
    return flags

RUN_TIMEOUT = 600
ASSETS = {"/": ("index.html", "text/html"),
          "/settings.js": ("settings.js", "text/javascript"),
          "/connectors.js": ("connectors.js", "text/javascript"),
          "/fonts/inter-latin-wght-normal.woff2": ("fonts/inter-latin-wght-normal.woff2", "font/woff2"),
          "/fonts/inter-latin-ext-wght-normal.woff2": ("fonts/inter-latin-ext-wght-normal.woff2", "font/woff2"),
          "/conversation.css": ("conversation.css", "text/css"),
          "/chat": ("index.html", "text/html"),
          "/chat.js": ("chat.js", "text/javascript"),
          "/studio.css": ("studio.css", "text/css"),
          "/profile.js": ("profile.js", "text/javascript"),
          "/studio.js": ("studio.js", "text/javascript"),
          "/preview.mp4": ("preview.mp4", "video/mp4"),
          "/sample-strip.jpg": ("sample-strip.jpg", "image/jpeg"),
          "/preview.jpg": ("preview.jpg", "image/jpeg"),
          "/preview.json": ("preview.json", "application/json")}
ARTIFACTS = {"film": "final.mp4", "download": "final.mp4", "trace": "traces.json"}
JOB_ROUTE = re.compile(r"/api/jobs/([0-9a-f]{32})(?:/(storyboard-download|storyboard|board-[ab]|film|download|trace|cuts/(?:story|signal)))?")


SELECTION_ROUTE = re.compile(r"/api/jobs/([0-9a-f]{32})/selection")


def cut_manifest(directory):
    """Older single-film jobs have no manifest and keep their original routes."""
    try:
        path = directory / "cuts.json"
        if path.is_symlink():
            return None
        manifest = json.loads(path.read_text(encoding="utf-8"))
        cuts = manifest["cuts"]
        ids = set()
        for cut in cuts:
            key = cut["id"]
            if key not in ("story", "signal") or key in ids or cut["file"] != f"{key}.mp4":
                return None
            movie = directory / cut["file"]
            if movie.is_symlink() or not movie.is_file() or not movie.stat().st_size:
                return None
            ids.add(key)
        if manifest["selected"] in ids and manifest["recommended"] in ids:
            return manifest
    except (KeyError, TypeError, OSError, ValueError):
        pass
    return None


def publish_movie(directory, key):
    # Replace the legacy export atomically, including on filesystems without links.
    source = directory / f"{key}.mp4"
    final = directory / "final.mp4"
    if final.exists() and source.samefile(final):
        return
    temp = directory / f".{uuid4().hex}.mp4"
    try:
        try:
            os.link(source, temp)
        except OSError:
            shutil.copyfile(source, temp)
        os.replace(temp, final)
    finally:
        temp.unlink(missing_ok=True)


def ready_job(job, manifest):
    base = f"/api/jobs/{job}"
    data = dict(state="ready", movie=f"{base}/film", download=f"{base}/download", trace=f"{base}/trace")
    if manifest:
        data.update(selected=manifest["selected"], recommended=manifest["recommended"],
                    cuts=[dict(id=cut["id"], title=cut.get("title", cut["id"]),
                               reason=cut.get("reason", ""), source_url=cut.get("source_url"),
                               shots=cut.get("shots", []), movie=f"{base}/cuts/{cut['id']}")
                          for cut in manifest["cuts"]])
    return data


class StudioServer(ThreadingHTTPServer):
    def __init__(self, runner, jobs_dir, port=8765):
        self.runner = Path(runner).resolve()
        self.jobs_dir = Path(jobs_dir).resolve()
        self.profiles = ProfileStore(self.jobs_dir)
        self.lock = threading.Lock()
        self.storyboards = ThreadPoolExecutor(max_workers=1)
        self.active = None
        self.jobs = {}
        pending = []
        for directory in self.jobs_dir.glob("*"):
            if not re.fullmatch(r"[a-f0-9]{32}", directory.name) or directory.is_symlink():
                continue
            candidate = self.completed_cut(directory / "output")
            if candidate:
                manifest = cut_manifest(candidate)
                if manifest:
                    publish_movie(candidate, manifest["selected"])
                self.jobs[directory.name] = ("ready", candidate)
            elif (directory / "pending-render.json").is_file():
                try:
                    flags = json.loads((directory / "pending-render.json").read_text())
                    if not isinstance(flags, list) or not all(isinstance(f, str) for f in flags):
                        continue
                except (ValueError, OSError):
                    continue
                pending.append((directory.name, directory, flags))
                self.jobs[directory.name] = ("running", None)
            elif (directory / "storyboard.mp4").is_file():
                self.jobs[directory.name] = ("failed", None)
        super().__init__(("127.0.0.1", port), StudioHandler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.origin = f"http://{self.host}"

        if pending:
            self.active = pending[0][0]
            threading.Thread(target=self._recover, args=(pending,), daemon=True).start()

    def _recover(self, pending):
        for job, directory, flags in pending:
            self.render(job, directory, flags, recovering=True)
        with self.lock:
            self.active = None

    @staticmethod
    def completed_cut(output):
        if output.is_symlink():
            return None
        candidates = [path for path in output.glob("brief-*")
                      if re.fullmatch(r"brief-[0-9a-f]{8}", path.name)
                      and path.is_dir() and not path.is_symlink()]
        if len(candidates) == 1 and all(
            (candidates[0] / name).is_file() and not (candidates[0] / name).is_symlink()
            and (candidates[0] / name).stat().st_size for name in ("final.mp4", "traces.json")
        ):
            try:
                trace = json.loads((candidates[0] / "traces.json").read_text())
                if not isinstance(trace, dict):
                    return None
            except (ValueError, OSError):
                return None
            if trace.get("treatment") and trace.get("status") != "complete":
                return None
            return candidates[0]
        return None

    def select_cut(self, job, key):
        with self.lock:
            state, directory = self.jobs.get(job, (None, None))
            if state != "ready":
                raise ValueError("Open a completed cut first.")
            manifest = cut_manifest(directory)
            if not manifest or key not in [cut["id"] for cut in manifest["cuts"]]:
                raise ValueError("This cut is unavailable.")
            previous = manifest["selected"]
            if previous != key:
                manifest["selected"] = key
                path = directory / "cuts.json"
                temp = directory / f".{uuid4().hex}.json"
                try:
                    temp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                    publish_movie(directory, key)
                    try:
                        os.replace(temp, path)
                    except OSError:
                        publish_movie(directory, previous)
                        raise
                finally:
                    temp.unlink(missing_ok=True)
            return ready_job(job, manifest)

    def history(self):
        with self.lock:
            saved = list(self.jobs.items())
        results = []
        for job, (state, directory) in saved:
            if state != "ready":
                continue
            try:
                brief = (self.jobs_dir / job / "brief.txt").read_text(encoding="utf-8")
                results.append({"id": job, "title": brief.splitlines()[0].strip("# ")[:90],
                                "updated": directory.stat().st_mtime})
            except (OSError, IndexError):
                continue
        return sorted(results, key=lambda item: item["updated"], reverse=True)

    def submit(self, brief, flags, sizes, source, documents=()):
        job = uuid4().hex
        with self.lock:
            if self.active is not None:
                return None
            self.active = job
        directory = self.jobs_dir / job
        try:
            directory.mkdir(mode=0o700, parents=True)
            flags.extend(save_uploads(directory, sizes, source))
            brief = studio_documents.extend_brief(brief, documents, source)
            (directory / "brief.txt").write_text(brief, encoding="utf-8")
            if "--engine=storyboard-first" not in flags and any(flag.startswith("--treatment=") for flag in flags):
                flags += ["--resume-folder", f"output/brief-{job[:8]}"]
                (directory / "pending-render.json").write_text(json.dumps(flags))
        except (ValueError, OSError):
            with self.lock:
                self.active = None
            shutil.rmtree(directory, ignore_errors=True)
            raise
        with self.lock:
            self.jobs[job] = ("running", None)
        self.storyboards.submit(self.render_storyboard, brief, directory)
        threading.Thread(target=self.render, args=(job, directory, flags)).start()
        return f"/api/jobs/{job}"

    def server_close(self):
        super().server_close()
        self.storyboards.shutdown(wait=True, cancel_futures=True)

    @staticmethod
    def render_storyboard(brief, directory):
        try:
            from cut36.studio_storyboard import render
            render(brief, directory)
        except Exception as exc:
            print(f"Storyboard preview unavailable: {exc}", file=sys.stderr)

    def render(self, job, directory, flags, recovering=False):
        state, artifact_dir = "failed", None
        try:
            output = directory / "output"
            output.mkdir(exist_ok=True)
            with subprocess.Popen(
                [sys.executable, str(self.runner), "brief.txt", "--output", "output", *flags],
                cwd=directory,
                stdin=subprocess.DEVNULL,
                start_new_session=os.name != "nt",
            ) as process:
                try:
                    timeout = RUN_TIMEOUT
                    if "--engine=storyboard-first" in flags:
                        timeout = 1200
                    elif any(f.startswith("--treatment=") for f in flags):
                        timeout = 1600
                    returncode = process.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    try:
                        if os.name == "nt":
                            subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)],
                                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        else:
                            os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait()
                    print("Cut36 runner timed out.", file=sys.stderr)
                    return
            if returncode:
                return
            candidate = self.completed_cut(output)
            if candidate:
                state, artifact_dir = "ready", candidate
        except OSError as exc:
            print(f"Cut36 runner could not finish: {exc}", file=sys.stderr)
        finally:
            with self.lock:
                self.jobs[job] = (state, artifact_dir)
                if not recovering:
                    self.active = None
            (directory / "pending-render.json").unlink(missing_ok=True)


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
                         "connect-src 'self'; font-src 'self'; media-src 'self'; img-src 'self'; frame-ancestors 'none'; "
                         "base-uri 'none'; form-action 'self'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()

    def send_json(self, status, data, headers=None):
        body = json.dumps(data).encode()
        self.respond(status, "application/json", len(body), headers)
        if self.command != "HEAD":
            self.wfile.write(body)

    def local_host(self):
        return self.headers.get_all("Host") == [self.server.host]

    def profile_token(self):
        try:
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            if COOKIE in cookies:
                return cookies[COOKIE].value
        except CookieError:
            pass
        return None

    def update_profile(self, action, data):
        if not isinstance(data, dict):
            raise ProfileError("Expected a JSON profile.")
        token = self.profile_token()
        profiles = self.server.profiles
        if action == "sign-in":
            profile, new_token = profiles.sign_in(data, token)
        elif action == "register":
            profile, new_token = profiles.register(data, token)
        elif action == "sign-out":
            profiles.sign_out(token)
            profile, new_token = None, ""
        else:
            profile, new_token = profiles.edit(data, token)
        headers = {}
        if new_token is not None:
            max_age = SESSION_SECONDS if new_token else 0
            headers["Set-Cookie"] = f"{COOKIE}={new_token}; Path=/api/profile; Max-Age={max_age}; HttpOnly; SameSite=Strict"
        self.send_json(201 if action == "register" else 200, {"profile": profile}, headers)

    def do_POST(self):
        if not self.local_host() or self.headers.get_all("Origin") != [self.server.origin]:
            self.send_json(403, {"error": "Submit from the local screening room."})
            return
        selection = SELECTION_ROUTE.fullmatch(self.path)
        profile = PROFILE_ROUTE.fullmatch(self.path)
        connector = self.path == "/api/connectors/import"
        if self.path != "/api/jobs" and not (selection or profile or connector):
            self.send_json(404, {"error": "Page unavailable."})
            return
        upload = self.headers.get_content_type() == UPLOAD_TYPE
        if (not upload or selection or profile or connector) and self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "Expected a JSON profile." if profile else "Expected a JSON brief."})
            return
        lengths = self.headers.get_all("Content-Length") or []
        if self.headers.get("Transfer-Encoding") or len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,8}", lengths[0]):
            self.send_json(400, {"error": "Invalid request length."})
            return
        length = int(lengths[0])
        limit = MAX_BODY
        if upload:
            limit += sum(entry[2] for entry in UPLOADS.values())
            limit += studio_documents.MAX_FILES * studio_documents.MAX_BYTES
        if profile or connector:
            limit = 4096
        if length > limit:
            self.send_json(413, {"error": "This submission exceeds the upload limit."})
            return
        metadata_length = length
        if upload:
            headers = self.headers.get_all("X-Cut36-Metadata-Length") or []
            if len(headers) != 1 or not re.fullmatch(r"[0-9]{1,5}", headers[0]):
                self.send_json(400, {"error": "Invalid upload metadata."})
                return
            metadata_length = int(headers[0])
        try:
            if not 0 < metadata_length <= min(MAX_BODY, length):
                raise ValueError("Invalid metadata length.")
            try:
                data = json.loads(self.rfile.read(metadata_length))
            except ValueError:
                raise ValueError("Expected a JSON profile." if profile else "Expected a JSON brief.") from None
            if connector:
                self.send_json(200, import_source(data))
                return
            if profile:
                self.update_profile(profile.group(1), data)
                return
            if selection:
                if not isinstance(data, dict):
                    raise ValueError("Choose a cut.")
                result = self.server.select_cut(selection.group(1), data.get("id"))
                self.send_json(200, result)
                return
            brief = data.get("brief") if isinstance(data, dict) else None
            documents = studio_documents.manifest(data.get("documents", [])) if isinstance(data, dict) else []
            if not isinstance(brief, str) or len(brief.strip()) > MAX_BRIEF or not (brief.strip() or documents):
                raise ValueError("Enter a brief of up to 4,000 characters or attach a document.")
            brief.encode("utf-8")
            flags = parse_options(data)
            sizes = data.get("sizes", {})
            if not isinstance(sizes, dict) or set(sizes) - UPLOADS.keys():
                raise ValueError("Unknown upload type.")
            for name, size in sizes.items():
                if type(size) is not int or not 0 < size <= UPLOADS[name][2]:
                    raise ValueError("A file is empty or exceeds the upload limit.")
            if sum(sizes.values()) + sum(item["size"] for item in documents) + metadata_length != length:
                raise ValueError("Upload sizes must match the request length.")
            status_url = self.server.submit(brief.strip(), flags, sizes, self.rfile, documents)
        except ConnectorUnavailable as exc:
            self.send_json(502, {"error": str(exc)})
            return
        except ProfileError as exc:
            self.send_json(exc.status, {"error": str(exc)})
            return
        except DatabaseError:
            self.send_json(500, {"error": "Could not access studio profiles."})
            return
        except (ValueError, TimeoutError, RecursionError) as exc:
            self.send_json(400, {"error": str(exc) if type(exc) is ValueError else "Invalid submission."})
            return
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
        if self.path == "/api/profile":
            try:
                self.send_json(200, {"profile": self.server.profiles.current(self.profile_token())})
            except DatabaseError:
                self.send_json(500, {"error": "Could not access studio profiles."})
            return
        if self.path == "/api/hidden-briefs":
            records = []
            for path in sorted((ROOT / "briefs" / "hidden").glob("*.md")):
                text = path.read_text(encoding="utf-8").strip()
                styles = {"01": ["craft", "archive", "editorial"], "02": ["launch", "pov"], "03": ["portrait"]}
                for style in styles.get(path.name[:2], []):
                    records.append({"title": text.splitlines()[0].lstrip("# "), "brief": text, "treatment": style})
            self.send_json(200, records)
            return
        if self.path == "/api/session":
            mode = "fal connected" if os.environ.get("FAL_KEY", "").strip() else "Local motion graphics"
            self.send_json(200, {"service": "cut36", "mode": mode})
            return
        if self.path == "/api/library":
            self.send_json(200, self.server.history())
            return
        if self.path in ASSETS:
            filename, content_type = ASSETS[self.path]
            self.send_file(ROOT / "studio_web" / filename, content_type)
            return
        match = JOB_ROUTE.fullmatch(self.path)
        if match:
            job, artifact = match.groups()
            with self.server.lock:
                record = self.server.jobs.get(job)
            if record:
                state, directory = record
                storyboard = self.server.jobs_dir / job / "storyboard.mp4"
                if artifact in ("storyboard", "storyboard-download"):
                    if storyboard.is_symlink():
                        self.send_json(404, {"error": "File unavailable."})
                    else:
                        headers = {"Content-Disposition": 'attachment; filename="Cut36-storyboard.mp4"'} if artifact == "storyboard-download" else {}
                        self.send_file(storyboard, "video/mp4", headers)
                    return
                if artifact is None:
                    data = {"state": state}
                    if state == "ready":
                        data = ready_job(job, cut_manifest(directory))
                    if state == "failed":
                        data["error"] = "The cut could not finish. Check your fal connection and try again."
                        output = self.server.jobs_dir / job / "output"
                        for trace in output.glob("brief-*/traces.json"):
                            try:
                                reason = json.loads(trace.read_text(encoding="utf-8")).get("error")
                                if isinstance(reason, str) and reason:
                                    data["error"] = reason[:400]
                            except (ValueError, OSError):
                                pass
                    elif state == "running":
                        for trace in (self.server.jobs_dir / job / "output").glob("brief-*/traces.json"):
                            try:
                                record = json.loads(trace.read_text(encoding="utf-8"))
                                if record.get("progress"):
                                    data["progress"] = record["progress"]
                                steps = record.get("steps", [])
                                if steps:
                                    data["step"] = steps[-1]["name"]
                            except (ValueError, KeyError, TypeError, OSError):
                                pass
                    if storyboard.is_file() and not storyboard.is_symlink():
                        data["preview"] = f"/api/jobs/{job}/storyboard"
                    output = self.server.jobs_dir / job / "output"
                    trace = next(output.glob("brief-*/traces.json"), None)
                    if trace:
                        try:
                            choice = json.loads(trace.read_text()).get("storyboard_choice")
                            if choice:
                                data["storyboards"] = {"winner": choice["winner"], "reason": choice["reason"]}
                        except (OSError, ValueError, KeyError):
                            pass
                    self.send_json(200, data)
                    return
                if artifact in ("board-a", "board-b"):
                    output = self.server.jobs_dir / job / "output"
                    image = next(output.glob("brief-*/storyboard-" + artifact[-1] + ".jpg"), None)
                    if image:
                        self.send_file(image, "image/jpeg")
                        return
                if directory is not None:
                    extra = {"Content-Disposition": 'attachment; filename="Cut36.mp4"'} if artifact == "download" else {}
                    kind = "application/json" if artifact == "trace" else "video/mp4"
                    filename = ARTIFACTS.get(artifact)
                    if artifact.startswith("cuts/"):
                        key = artifact.split("/")[1]
                        manifest = cut_manifest(directory)
                        if not manifest or key not in [cut["id"] for cut in manifest["cuts"]]:
                            self.send_json(404, {"error": "Cut unavailable."})
                            return
                        filename = f"{key}.mp4"
                    if not filename:
                        self.send_json(404, {"error": "Artifact unavailable."})
                        return
                    self.send_file(directory / filename, kind, extra)
                    return
        self.send_json(404, {"error": "Page unavailable."})

    def send_file(self, path, kind, headers=None):
        try:
            stream = path.open("rb")
        except OSError:
            self.send_json(404, {"error": "File unavailable."})
            return
        with stream:
            size = os.fstat(stream.fileno()).st_size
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
        with StudioServer(runner, os.environ.get("CUT36_JOBS_DIR") or ROOT / "outputs" / ".studio") as server:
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
