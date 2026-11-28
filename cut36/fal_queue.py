"""Authenticated JSON inference through fal's durable queue."""

import json
import os
import re
import subprocess
import time
from tempfile import NamedTemporaryFile

BASE = "https://queue.fal.run"
PATH = r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_.-]+)*"


class _TransientError(RuntimeError):
    pass


def _request(url, key, deadline, limit, payload=None):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise RuntimeError("fal queue deadline exceeded.")
    command = ["curl", "--disable", "--silent", "--globoff", "--proto", "=https",
               "--max-filesize", str(limit), "--write-out", "\n%{http_code}", "--config", "-"]
    config = f'header = "Authorization: Key {key}"\n'
    if payload:
        command += ["--header", "Content-Type: application/json", "--data-binary", "@" + payload]
    try:
        result = subprocess.run([*command, url], input=config.encode(), capture_output=True,
                                timeout=remaining)
    except subprocess.TimeoutExpired:
        raise RuntimeError("fal queue deadline exceeded.") from None
    body, _, status = result.stdout.rpartition(b"\n")
    if result.returncode or not re.fullmatch(rb"[1-5][0-9]{2}", status):
        raise _TransientError("fal queue transport failed.")
    if not status.startswith(b"2"):
        error = _TransientError if int(status) in (408, 429, 500, 502, 503, 504) else RuntimeError
        raise error(f"fal queue failed (HTTP {status.decode()}).")
    try:
        data = json.loads(body)
        if not isinstance(data, dict):
            raise ValueError
        return data
    except (ValueError, RecursionError):
        raise RuntimeError("fal queue returned invalid JSON.") from None


def _get(url, key, deadline, limit):
    while True:
        try:
            return _request(url, key, deadline, limit)
        except _TransientError:
            time.sleep(max(0, min(1, deadline - time.monotonic())))


def queue_json(endpoint, arguments, *, timeout=120, limit=1_000_000):
    """Submit once and return the model result dictionary within timeout seconds."""
    key = os.environ.get("FAL_KEY", "").strip()
    if not re.fullmatch(r'[!-~]+', key) or any(c in key for c in '"\\'):
        raise RuntimeError("Set a valid FAL_KEY.")
    if not re.fullmatch(PATH, endpoint) or any(p in {".", ".."} for p in endpoint.split("/")):
        raise ValueError("Invalid fal endpoint.")
    deadline = time.monotonic() + timeout
    with NamedTemporaryFile(mode="w") as payload:
        json.dump(arguments, payload)
        payload.flush()
        handle = _request(f"{BASE}/{endpoint}", key, deadline, 65536, payload.name)
    request_id = handle.get("request_id")
    if not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", request_id):
        raise RuntimeError("fal queue returned an invalid request ID.")
    for field, suffix in (("status_url", "/status"), ("response_url", "")):
        url = handle.get(field)
        pattern = rf"{re.escape(BASE)}/{PATH}/requests/{re.escape(request_id)}{suffix}"
        if not isinstance(url, str) or not re.fullmatch(pattern, url) or {"..", "."}.intersection(url.split("/")):
            raise RuntimeError("fal queue returned an invalid request handle.")
    while True:
        state = _get(handle["status_url"], key, deadline, 65536)
        if state.get("status") == "COMPLETED":
            if state.get("error") or state.get("error_type"):
                raise RuntimeError("fal queued inference failed.")
            return _get(handle["response_url"], key, deadline, limit)
        if state.get("status") not in ("IN_QUEUE", "IN_PROGRESS"):
            raise RuntimeError("fal queue returned an unexpected status.")
        time.sleep(max(0, min(1, deadline - time.monotonic())))
