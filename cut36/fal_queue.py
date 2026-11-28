"""Authenticated JSON inference through fal's durable queue."""

import hashlib
import json
import os
import re
import subprocess
import time
from pathlib import Path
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


def _validated_handle(handle):
    if not isinstance(handle, dict):
        raise RuntimeError("Invalid fal queue handle.")
    request_id = handle.get("request_id")
    if not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", request_id):
        raise RuntimeError("fal queue returned an invalid request ID.")
    for field, suffix in (("status_url", "/status"), ("response_url", "")):
        url = handle.get(field)
        pattern = rf"{re.escape(BASE)}/{PATH}/requests/{re.escape(request_id)}{suffix}"
        if not isinstance(url, str) or not re.fullmatch(pattern, url) or {"..", "."}.intersection(url.split("/")):
            raise RuntimeError("fal queue returned an invalid request handle.")
    # Only persist validated queue URLs and the provider ID.
    return {field: handle[field] for field in ("request_id", "status_url", "response_url")}


def _submit(endpoint, arguments, key, deadline):
    payload = NamedTemporaryFile(mode="w", encoding="utf-8", delete=False)
    try:
        with payload:
            json.dump(arguments, payload)
        return _validated_handle(_request(f"{BASE}/{endpoint}", key, deadline, 65536, payload.name))
    finally:
        Path(payload.name).unlink(missing_ok=True)


def _checkpointed_submit(path, endpoint, arguments, key, deadline):
    encoded = json.dumps(arguments, sort_keys=True, separators=(",", ":")).encode()
    signature = {"endpoint": endpoint, "input_sha256": hashlib.sha256(encoded).hexdigest()}
    # Claim before POST. A worker dying between POST and the response leaves a
    # pending marker; a later worker cannot safely repeat that billable call.
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            raise RuntimeError("Unable to read the existing fal request checkpoint.") from None
        if not isinstance(record, dict) or any(record.get(k) != v for k, v in signature.items()):
            raise RuntimeError("Fal checkpoint belongs to a different request.")
        if "handle" not in record:
            raise RuntimeError("Fal submission is pending or unconfirmed. Check the original request in fal history.")
        return _validated_handle(record["handle"])
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        json.dump(signature, stream)
        stream.flush()
        os.fsync(stream.fileno())
    handle = _submit(endpoint, arguments, key, deadline)
    staged = NamedTemporaryFile("w", dir=path.parent, delete=False)
    try:
        with staged:
            json.dump({**signature, "handle": handle}, staged)
            staged.flush()
            os.fsync(staged.fileno())
        os.replace(staged.name, path)
    finally:
        Path(staged.name).unlink(missing_ok=True)
    return handle


def queue_json(endpoint, arguments, *, timeout=120, limit=1_000_000, checkpoint=None):
    """Use an optional persistent handle to resume an accepted job after a restart."""
    key = os.environ.get("FAL_KEY", "").strip()
    if not re.fullmatch(r'[!-~]+', key) or any(c in key for c in '"\\'):
        raise RuntimeError("Set a valid FAL_KEY.")
    if not re.fullmatch(PATH, endpoint) or any(p in {".", ".."} for p in endpoint.split("/")):
        raise ValueError("Invalid fal endpoint.")
    deadline = time.monotonic() + timeout
    if checkpoint is None:
        handle = _submit(endpoint, arguments, key, deadline)
    else:
        handle = _checkpointed_submit(Path(checkpoint), endpoint, arguments, key, deadline)
    while True:
        state = _get(handle["status_url"], key, deadline, 65536)
        if state.get("status") == "COMPLETED":
            if state.get("error") or state.get("error_type"):
                raise RuntimeError("fal queued inference failed.")
            return _get(handle["response_url"], key, deadline, limit)
        if state.get("status") not in ("IN_QUEUE", "IN_PROGRESS"):
            raise RuntimeError("fal queue returned an unexpected status.")
        time.sleep(max(0, min(1, deadline - time.monotonic())))
