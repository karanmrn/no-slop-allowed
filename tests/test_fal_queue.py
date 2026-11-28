import json
import os
import subprocess
import unittest
from unittest.mock import patch

from cut36 import fal_queue


class QueueTests(unittest.TestCase):
    url = "https://queue.fal.run/owner/app/requests/abc"
    handle = {"status_url": url + "/status", "response_url": url, "request_id": "abc"}

    def invoke(self, replies):
        def transfer(command, **kwargs):
            self.calls.append(command)
            self.assertIn(b"Authorization: Key fixture", kwargs["input"])
            self.assertNotIn("fixture", str(command))
            body, status = next(replies)
            return subprocess.CompletedProcess(command, 0, json.dumps(body).encode() + b"\n" + status)
        self.calls = []
        with patch.dict(os.environ, FAL_KEY="fixture"), patch("subprocess.run", transfer), patch("time.sleep"):
            return fal_queue.queue_json("owner/app/model", {})

    def test_handles_and_transient_read_failure(self):
        result = self.invoke(iter([(self.handle, b"200"), ({}, b"503"), ({"status": "IN_QUEUE"}, b"200"),
                                   ({"status": "COMPLETED"}, b"200"), ({"ok": True}, b"200")]))
        self.assertEqual(result, {"ok": True})
        self.assertEqual([c[-1] for c in self.calls[1:]], [self.url + "/status"] * 3 + [self.url])

    def test_ambiguous_submit_and_foreign_handle(self):
        for reply in [({"secret": "private"}, b"503"), ({**self.handle, "status_url": "https://example.org"}, b"200")]:
            with self.assertRaises(RuntimeError) as caught:
                self.invoke(iter([reply]))
            self.assertNotIn("private", str(caught.exception))
            self.assertEqual(len(self.calls), 1)
