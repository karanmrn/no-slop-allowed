import json
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from studio import StudioServer


class StudioProfileTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.start_server()

    def start_server(self):
        self.server = StudioServer(self.root / "run.py", self.root / "jobs", port=0)
        thread = threading.Thread(target=self.server.serve_forever)
        thread.start()

        def stop():
            self.server.shutdown()
            thread.join()
            self.server.server_close()

        self.addCleanup(stop)

    def request(self, action="", *, data=None, cookie=None, status=200, origin=None):
        path = "/api/profile" + (f"/{action}" if action else "")
        headers = {"Cookie": cookie} if cookie else {}
        body = None
        if data is not None:
            headers.update({"Origin": origin or self.server.origin, "Content-Type": "application/json"})
            body = json.dumps(data).encode()
        try:
            response = urlopen(Request(self.server.origin + path, data=body, headers=headers), timeout=4)
        except HTTPError as exc:
            response = exc
        with response:
            self.assertEqual(response.code, status)
            return json.load(response), response.headers.get("Set-Cookie", "")

    def test_account_lifecycle_and_old_session_revocation(self):
        self.assertEqual(self.request()[0], {"profile": None})
        credentials = {"username": "Editor", "password": "sample passphrase"}
        data, cookie = self.request("register", data=credentials, status=201)
        self.assertEqual(data, {"profile": {"username": "Editor", "displayName": ""}})
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        token = cookie.split(";", 1)[0]
        self.assertEqual(self.request(cookie=token)[0], data)
        self.request(data={"username": "Editor", "displayName": "<Director>"}, status=401)
        edited, _ = self.request(data={"username": "Editor", "displayName": "<Director>"}, cookie=token)
        self.assertEqual(edited["profile"]["displayName"], "<Director>")
        self.request("sign-out", data={}, cookie=token)
        self.assertEqual(self.request(cookie=token)[0], {"profile": None})
        credentials["username"] = "editor"
        self.assertEqual(self.request("sign-in", data=credentials)[0], edited)

    def test_duplicate_usernames_and_bad_credentials(self):
        credentials = {"username": "Editor", "password": "sample passphrase"}
        self.request("register", data=credentials, status=201)
        self.request("register", data={**credentials, "username": "editor"}, status=409)
        self.request("register", data={**credentials, "username": "Viewer"}, status=201)
        self.request("sign-in", data={**credentials, "password": "wrong"}, status=401)
        self.request("register", data=credentials, origin="https://example.test", status=403)

    def test_password_change_persists_and_revokes_other_sessions(self):
        credentials = {"username": "Editor", "password": "sample passphrase"}
        first_token = self.request("register", data=credentials, status=201)[1].split(";", 1)[0]
        second_token = self.request("sign-in", data=credentials)[1].split(";", 1)[0]
        changed = {"username": "Editor", "displayName": "Director", "newPassword": "new sample passphrase"}
        self.request(data=changed, cookie=second_token, status=401)
        data, cookie = self.request(data={**changed, "currentPassword": credentials["password"]}, cookie=second_token)
        self.assertEqual(self.request(cookie=first_token)[0], {"profile": None})
        self.assertEqual(self.request(cookie=second_token)[0], {"profile": None})
        self.request("sign-in", data=credentials, status=401)
        with StudioServer(self.root / "run.py", self.root / "jobs", port=0) as restored:
            self.assertEqual(restored.profiles.current(cookie.split(";", 1)[0].split("=", 1)[1]), data["profile"])
        self.assertEqual(self.request("sign-in", data={**credentials, "password": changed["newPassword"]})[0], data)
