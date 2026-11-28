"""Exercise both installed MCP transports against the real Studio HTTP handler."""
import asyncio
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
from urllib.request import urlopen

import httpx
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamable_http_client

PLUGIN = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PLUGIN))
from server import job_view

sys.path.insert(0, str(PLUGIN.parents[1]))
from studio import StudioServer


class ProgressTest(unittest.TestCase):
    def test_exposes_stage_and_failure_action_without_provider_payload(self):
        job = "a" * 32
        current = job_view(8765, job, {"state": "running", "step": "Generate shot"})
        self.assertEqual(current["step"], "Generate shot")
        hidden = job_view(8765, job, {"state": "running", "step": "Generate shot secret-payload"})
        self.assertNotIn("secret-payload", str(hidden))
        failed = job_view(8765, job, {"state": "failed", "error": "HTTP 429 private-provider-token"})
        self.assertIn("retry", failed["error"])
        self.assertNotIn("private-provider-token", str(failed))


class StudioToolsTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        runner = folder / "run.py"
        runner.write_text(
            "import json,sys\nfrom pathlib import Path\n"
            "p=Path(sys.argv[3])/'brief-12345678'; p.mkdir()\n"
            "cuts=[{'id':k,'file':k+'.mp4','title':k} for k in ['story','signal']]\n"
            "for c in cuts: (p/c['file']).write_bytes(c['id'].encode())\n"
            "(p/'final.mp4').write_bytes(b'story'); (p/'traces.json').write_text('{}')\n"
            "(p/'cuts.json').write_text(json.dumps(dict(selected='story',recommended='story',cuts=cuts)))\n",
            encoding="utf-8")
        studio = StudioServer(runner, folder / "jobs", port=0)
        worker = threading.Thread(target=studio.serve_forever)
        worker.start()
        self.addCleanup(studio.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(studio.shutdown)
        self.args = [str(PLUGIN / "server.py"), "--studio-port", str(studio.server_port)]

    async def test_stdio_and_private_http_share_one_job(self):
        command = StdioServerParameters(command=sys.executable, args=self.args)
        async with stdio_client(command) as (reader, writer), ClientSession(reader, writer) as stdio:
            await stdio.initialize()
            tools = await stdio.list_tools()
            self.assertEqual({t.name for t in tools.tools}, {"create_cut", "get_cut", "select_cut"})
            self.assertTrue((await stdio.call_tool("get_cut", {"job_id": "../secrets"})).isError)
            created = await stdio.call_tool("create_cut", {"brief": "Open on the result."})
            job = created.structuredContent["job_id"]

        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        token = secrets.token_urlsafe(32)
        process = subprocess.Popen([sys.executable, *self.args, "--transport", "http", "--port", str(port)],
                                   env={**os.environ, "CUT36_MCP_TOKEN": token}, stderr=subprocess.DEVNULL)
        self.addCleanup(process.wait, 5)
        self.addCleanup(process.terminate)
        endpoint = f"http://127.0.0.1:{port}/mcp"
        async with httpx.AsyncClient(trust_env=False) as http:
            for _ in range(80):
                try:
                    denied = await http.post(endpoint, json={})
                    break
                except httpx.ConnectError:
                    await asyncio.sleep(0.05)
            else:
                self.fail("MCP HTTP server did not start")
            self.assertEqual(denied.status_code, 401)
            http.headers["Authorization"] = "Bearer " + token
            foreign_origin = await http.post(endpoint, json={}, headers={"Origin": "https://example.org"})
            self.assertEqual(foreign_origin.status_code, 403)
            async with streamable_http_client(endpoint, http_client=http) as (r, w, _), ClientSession(r, w) as remote:
                await remote.initialize()
                ready = await remote.call_tool("get_cut", {"job_id": job})
                self.assertEqual(ready.structuredContent["state"], "ready")
                chosen = await remote.call_tool("select_cut", {"job_id": job, "cut_id": "signal"})
                self.assertEqual(chosen.structuredContent["selected"], "signal")
                with urlopen(chosen.structuredContent["local_download_url"]) as film:
                    self.assertEqual(film.read(), b"signal")
