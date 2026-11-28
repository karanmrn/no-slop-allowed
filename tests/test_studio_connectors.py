import io
from email.message import Message
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request

from cut36.studio_connectors import ConnectorRedirects, import_source


class ConnectorTest(unittest.TestCase):
    def test_github_import_uses_public_readme_endpoint(self):
        response = io.BytesIO(b" # Example\r\nUseful copy.\n")
        response.headers = Message()
        response.headers["Content-Type"] = "text/plain"
        with patch("cut36.studio_connectors.OPENER.open", return_value=response) as fetch:
            result = import_source({"service": "github", "url": "https://github.com/octocat/Hello-World"})
        request = fetch.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.github.com/repos/octocat/Hello-World/readme")
        self.assertEqual(request.get_header("Accept"), "application/vnd.github.raw+json")
        self.assertEqual(result["text"], "# Example\nUseful copy.")

    def test_docs_uses_plain_text_export(self):
        response = io.BytesIO(b"\xef\xbb\xbfLaunch brief")
        response.headers = Message()
        response.headers["Content-Type"] = "text/plain"
        with patch("cut36.studio_connectors.OPENER.open", return_value=response) as fetch:
            result = import_source({"service": "google-docs", "url": "https://docs.google.com/document/d/abc_123/edit?usp=sharing"})
        self.assertEqual(fetch.call_args.args[0].full_url, "https://docs.google.com/document/d/abc_123/export?format=txt")
        self.assertEqual(result["text"], "Launch brief")

    def test_github_rate_limit_tries_public_default_branch_readme(self):
        headers = Message()
        headers["X-RateLimit-Remaining"] = "0"
        limit = HTTPError("https://api.github.com/repos/github/docs/readme", 403, "Rate limit", headers, io.BytesIO())
        response = io.BytesIO(b"# GitHub Docs")
        response.headers = Message()
        response.headers["Content-Type"] = "text/plain"
        with patch("cut36.studio_connectors.OPENER.open", side_effect=[limit, response]) as fetch:
            result = import_source({"service": "github", "url": "https://github.com/github/docs"})
        self.assertEqual(fetch.call_args.args[0].full_url,
                         "https://raw.githubusercontent.com/github/docs/HEAD/README.md")
        self.assertEqual(result["text"], "# GitHub Docs")

    def test_invalid_addresses_never_fetch(self):
        with patch("cut36.studio_connectors.OPENER.open") as fetch:
            for url in ("http://github.com/octocat/Hello-World", "https://github.com@localhost/a/b",
                        "https://github.com/a/b/issues", "https://github.com/a/..", "https://github.com:123/a/b",
                        "https://github.com/a/b?token=secret"):
                with self.subTest(url=url), self.assertRaises(ValueError):
                    import_source({"service": "github", "url": url})
            fetch.assert_not_called()

    def test_docs_only_follows_google_text_export(self):
        redirects = ConnectorRedirects()
        request = Request("https://docs.google.com/document/d/example/export?format=txt")
        allowed = "https://doc-08-54-docstext.googleusercontent.com/export/abc?format=txt"
        self.assertEqual(redirects.redirect_request(request, None, 307, None, {}, allowed).full_url, allowed)
        for url in ("http://doc-08-54-docstext.googleusercontent.com/export/x", "https://accounts.google.com/login",
                    "https://doc-08-54-docstext.googleusercontent.com.example.com/export/x",
                    "https://doc-08-54-docstext.googleusercontent.com@localhost/export/x"):
            with self.subTest(url=url), self.assertRaises(HTTPError) as raised:
                redirects.redirect_request(request, io.BytesIO(), 307, None, {}, url)
            raised.exception.close()
