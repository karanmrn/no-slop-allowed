"""Import public text from the supported brief sources."""

from http.client import HTTPException
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

MAX_BYTES = 16_000
GITHUB_RAW = "application/vnd.github.raw+json"
GITHUB_REPOSITORY = re.compile(r"/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([A-Za-z0-9_.-]{1,100})/?")
GOOGLE_DOCUMENT = re.compile(r"/document/d/([A-Za-z0-9_-]{1,200})(?:/(?:edit|view|preview))?/?")
GOOGLE_EXPORT_HOST = re.compile(r"doc-[a-z0-9-]+-docstext\.googleusercontent\.com")


class ConnectorUnavailable(Exception):
    """A supported source could not supply text."""


class ConnectorRedirects(HTTPRedirectHandler):
    max_redirections = 1

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlsplit(newurl)
        if (urlsplit(req.full_url).netloc == "docs.google.com" and target.scheme == "https"
                and GOOGLE_EXPORT_HOST.fullmatch(target.netloc)
                and target.path.startswith("/export/") and target.query == "format=txt"):
            return super().redirect_request(req, fp, code, msg, headers, newurl)
        raise HTTPError(req.full_url, code, msg, headers, fp)


OPENER = build_opener(ConnectorRedirects())


def read_text(url, accept="text/plain"):
    req = Request(url, headers={"Accept": accept, "User-Agent": "Cut36 Studio"})
    with OPENER.open(req, timeout=5) as response:
        if response.headers.get_content_type() not in {"text/plain", GITHUB_RAW}:
            raise ConnectorUnavailable("This source did not return plain text.")
        raw = response.read(MAX_BYTES + 1)
    content = raw[:MAX_BYTES].decode("utf-8-sig", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    content = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]", "", content).strip()
    if not content:
        raise ConnectorUnavailable("This source returned no text.")
    return {"text": content, "truncated": len(raw) > MAX_BYTES}


def github_readme(owner, repo):
    try:
        return read_text(f"https://api.github.com/repos/{owner}/{repo}/readme", GITHUB_RAW)
    except HTTPError as error:
        limited = error.code == 429 or (
            error.code == 403 and error.headers.get("X-RateLimit-Remaining") == "0")
        if not limited:
            raise
        error.close()
    try:
        return read_text(f"https://raw.githubusercontent.com/{owner}/{repo}/HEAD/README.md")
    except HTTPError as error:
        with error:
            raise ConnectorUnavailable("GitHub's public API limit was reached. Try again later.") from None


def import_source(data):
    if not isinstance(data, dict):
        raise ValueError("Choose a source and enter a link.")
    service, url = data.get("service"), data.get("url")
    if not isinstance(url, str) or not 0 < len(url) <= 2048 or not url.isascii() or not url.isprintable():
        raise ValueError("Enter a supported HTTPS link.")
    source = urlsplit(url.strip())
    try:
        if service == "github":
            repo = GITHUB_REPOSITORY.fullmatch(source.path)
            if (source.scheme != "https" or source.netloc != "github.com" or source.query
                    or not repo or repo[2] in {".", ".."}):
                raise ValueError("Enter a public GitHub repository URL, such as https://github.com/github/docs.")
            return github_readme(*repo.groups())
        if service == "google-docs":
            doc = GOOGLE_DOCUMENT.fullmatch(source.path)
            if source.scheme != "https" or source.netloc != "docs.google.com" or not doc:
                raise ValueError("Enter a public Google Docs sharing link.")
            return read_text(f"https://docs.google.com/document/d/{doc[1]}/export?format=txt")
    except HTTPError as error:
        with error:
            if service == "google-docs" and error.code in {302, 303, 307, 401, 403, 404}:
                raise ConnectorUnavailable("The document could not be exported. Check that anyone with the link can view and download it.") from None
            if service == "github" and error.code == 404:
                raise ConnectorUnavailable("No public README was found for this repository.") from None
            raise ConnectorUnavailable("The source is unavailable. Check the link and try again.") from None
    except (OSError, HTTPException):
        raise ConnectorUnavailable("The source could not be reached. Try again in a moment.") from None
    raise ValueError("Choose a supported source.")
