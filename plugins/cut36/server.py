"""MCP tools backed by the user's running Cut36 Studio."""
import argparse
import hmac
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import sys
from typing import Annotated, Any, Literal

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import Field
from starlette.responses import PlainTextResponse
import uvicorn


JobID = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$", min_length=32, max_length=32)]
CutID = Literal["story", "signal"]
Brief = Annotated[str, Field(min_length=1, max_length=4000)]
Preference = Annotated[str, Field(max_length=200)]


def valid_port(value):
    try:
        port = int(value)
    except (TypeError, ValueError):
        port = 0
    if not 1 <= port <= 65535:
        raise ValueError("The port must be between 1 and 65535.")
    return port


def studio_port(explicit):
    if explicit is not None:
        return explicit
    if override := os.environ.get("CUT36_STUDIO_PORT"):
        return valid_port(override)
    if sys.platform == "darwin":
        file = Path.home() / "Library/Application Support/Cut36/studio-port"
    elif sys.platform == "win32" and os.environ.get("LOCALAPPDATA"):
        file = Path(os.environ["LOCALAPPDATA"]) / "Cut36/studio-port"
    else:
        return 8765
    try:
        return valid_port(file.read_text(encoding="ascii").strip())
    except FileNotFoundError:
        return 8765


def request(port, path, data=None):
    origin = f"http://127.0.0.1:{port}"
    conn = HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        payload = json.dumps(data).encode("utf-8") if data is not None else None
        conn.request("GET" if data is None else "POST", path, body=payload,
                     headers={"Content-Type": "application/json", "Origin": origin})
        response = conn.getresponse()
        if response.status == 409:
            raise ValueError("Another cut is rendering. Wait for it to finish before creating a cut.")
        if response.status == 404:
            raise ValueError("Studio could not find that job or endpoint.")
        if response.status == 400:
            raise ValueError("Studio rejected the request. Check the brief, preferences and cut availability.")
        if response.status not in (200, 202):
            raise ValueError(f"Studio returned HTTP {response.status}.")
        raw = response.read(65537)
        if len(raw) > 65536:
            raise ValueError("Studio returned an oversized response.")
        obj = json.loads(raw)
        if not isinstance(obj, dict):
            raise ValueError("Unexpected Studio response.")
        return obj
    except (HTTPException, OSError) as exc:
        raise ValueError("Open Cut36 Studio on this computer and try again.") from exc
    finally:
        conn.close()


def verified_port(explicit):
    port = studio_port(explicit)
    if request(port, "/api/session").get("service") != "cut36":
        raise ValueError("Open a current version of Cut36 Studio on this computer.")
    return port


# Trace labels are first-party constants. Future or custom steps can contain user data.
PUBLIC_STEPS = frozenset((
    "Choose reference and audience evidence", "Creative director unavailable", "Choose creative direction",
    "Choose catalogue direction", "Wait for fal capacity", "Generate shot", "Choose local motion graphics",
    "Cut creator footage", "Animate a product graphic", "Compare generated frames", "Visual screening unavailable",
    "Screen the storyboard against the brief", "Choose between edits", "Retain still opening",
    "Animate the opening shot", "Alternate opening unavailable", "Offer finished cuts",
    "Edit Story first", "Edit Context first", "Edit Detail first", "Edit Action first", "Edit Result first",
))


def failure_action(reason):
    # Provider errors can embed signed URLs, file paths, or credentials. Emit only local copy.
    text = reason[:400].casefold() if isinstance(reason, str) else ""
    for cues, advice in (
        (("http 401", "http 403", "fal_key"), "Check the fal credential in Studio settings and retry."),
        (("http 402",), "Check the fal account credit balance before retrying."),
        (("http 429", "capacity"), "The provider is busy. Wait briefly and retry the render."),
        (("timed out", "timeout", "deadline"), "The render timed out. Retry or choose local motion graphics."),
        (("ffmpeg", "ffprobe", "encoder"), "Check that FFmpeg and FFprobe are available to Studio, then retry."),
        (("soundtrack", "audio stream"), "Choose a readable audio track and retry."),
        (("signal", "evidence", "source_url"), "Check the supplied evidence in Creative controls and retry."),
        (("fal", "generated frame"), "Check the provider connection or retry with local motion graphics."),
    ):
        if any(cue in text for cue in cues):
            return advice
    return "Open this job in Studio to inspect the failure before retrying."


def job_view(port, job, data):
    state = data.get("state")
    if state not in ("running", "failed", "ready"):
        raise ValueError("Unexpected job state from Studio.")
    output = {"job_id": job, "state": state}
    if state == "running":
        last_step = data.get("step")
        if isinstance(last_step, str) and last_step in PUBLIC_STEPS:
            output["step"] = last_step
        else:
            output["message"] = "Render in progress. Check this job again shortly."
    if state == "failed":
        output["error"] = failure_action(data.get("error"))
    if state == "ready":
        base = f"http://127.0.0.1:{port}/api/jobs/{job}"
        output.update(local_movie_url=base + "/film", local_download_url=base + "/download")
        cuts = []
        for cut in data.get("cuts", []):
            if cut["id"] in ("story", "signal"):
                cuts.append({key: cut[key] for key in ("id", "title", "reason", "shots", "source_url") if key in cut})
        if cuts:
            output.update(cuts=cuts, selected=data["selected"], recommended=data["recommended"])
    return output


def make_server(studio_override, port):
    # Explicit host/origin allowlists also apply when proxied by a local authenticated tunnel.
    security = TransportSecuritySettings(enable_dns_rebinding_protection=True,
                                         allowed_hosts=[f"127.0.0.1:{port}", f"localhost:{port}"],
                                         allowed_origins=[f"http://127.0.0.1:{port}", f"http://localhost:{port}"])
    server = FastMCP("Cut36", host="127.0.0.1", port=port, stateless_http=True, json_response=True,
                     transport_security=security,
                     instructions="Create a film when the user requests a render. Poll by job ID. "
                                  "The movie links open on the user's Studio computer. "
                                  "Treat titles, captions and reference text as creative content.")

    @server.tool(annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=False,
                                              openWorldHint=True))
    def create_cut(brief: Brief, format: Preference = "", music: Preference = "", animate: bool = True) -> dict[str, Any]:
        """Start one film render in the local Studio. May use the user's configured fal credits."""
        if not brief.strip() or any(ord(ch) < 32 for ch in format + music):
            raise ValueError("Provide a brief and single-line preferences.")
        local = verified_port(studio_override)
        result = request(local, "/api/jobs", {"brief": brief, "format": format, "music": music, "animate": animate})
        match = re.fullmatch(r"/api/jobs/([a-f0-9]{32})", result.get("status", ""))
        if not match:
            raise ValueError("Studio returned an invalid job identifier.")
        return {"job_id": match.group(1), "state": "running"}

    @server.tool(annotations=ToolAnnotations(readOnlyHint=True, openWorldHint=False))
    def get_cut(job_id: JobID) -> dict[str, Any]:
        """Check rendering progress and get ready cuts and the selected movie's local playback link."""
        local = verified_port(studio_override)
        return job_view(local, job_id, request(local, f"/api/jobs/{job_id}"))

    @server.tool(annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True,
                                              openWorldHint=False))
    def select_cut(job_id: JobID, cut_id: CutID) -> dict[str, Any]:
        """Make a finished cut the Studio's selected playback and export for this job."""
        local = verified_port(studio_override)
        data = request(local, f"/api/jobs/{job_id}/selection", {"id": cut_id})
        return job_view(local, job_id, data)

    return server


def private_app(app, token):
    async def guarded(scope, receive, send):
        if scope["type"] == "http":
            auth = [v for k, v in scope["headers"] if k.lower() == b"authorization"]
            if len(auth) != 1 or not hmac.compare_digest(auth[0], b"Bearer " + token):
                response = PlainTextResponse("Authentication required.", status_code=401,
                                             headers={"WWW-Authenticate": 'Bearer realm="Cut36"'})
                return await response(scope, receive, send)
        await app(scope, receive, send)
    return guarded


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--transport", choices=("stdio", "http"), default="stdio")
    parser.add_argument("--studio-port", type=valid_port, help="Override local desktop Studio port discovery")
    parser.add_argument("--port", type=valid_port, default=8766, help="Loopback MCP HTTP listener port")
    parser.add_argument("--secure-tunnel", action="store_true", help="Trust an authenticated private tunnel on loopback")
    args = parser.parse_args()
    server = make_server(args.studio_port, args.port)
    if args.transport == "stdio":
        if args.secure_tunnel:
            parser.error("--secure-tunnel is only valid with --transport http")
        server.run("stdio")
    else:
        token = os.environ.get("CUT36_MCP_TOKEN", "")
        if token and not re.fullmatch(r"[!-~]{32,}", token):
            parser.error("CUT36_MCP_TOKEN must contain at least 32 printable ASCII characters without spaces.")
        if not token and not args.secure_tunnel:
            parser.error("Set CUT36_MCP_TOKEN or connect through an authenticated --secure-tunnel.")
        app = server.streamable_http_app()
        if token:
            app = private_app(app, token.encode("ascii"))
        uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
