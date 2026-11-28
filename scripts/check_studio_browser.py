"""Exercise the real local renderer and Studio UI in headless Chromium.

Requires Playwright, Pillow, ffmpeg and ffprobe. Playwright's installed Chromium
is the default; CUT36_CHROME can point to an installed Chrome executable.
"""

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
RENDER_TIMEOUT_MS = 180_000


@contextmanager
def studio(folder):
    # Let the operating system allocate the port so parallel test runs are independent.
    command = (
        "from studio import StudioServer; import sys; "
        "s=StudioServer('run.py', sys.argv[1], port=0); "
        "print(s.origin, flush=True); s.serve_forever()"
    )
    env = os.environ.copy()
    env.update(FAL_KEY="", CUT36_SCOUT_LIVE="0", CUT36_DATA=str(folder / "scout"))
    with (folder / "server.log").open("w+") as log, subprocess.Popen(
        [sys.executable, "-u", "-c", command, str(folder / "jobs")],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=log, text=True,
    ) as process:
        try:
            origin = process.stdout.readline().strip()
            if not re.fullmatch(r"http://127\.0\.0\.1:\d+", origin):
                raise RuntimeError("Studio failed to bind a loopback port")
            yield origin
        except Exception:
            log.seek(0)
            print(log.read()[-5000:], file=sys.stderr)
            raise
        finally:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()


def submit(page, origin, brief):
    page.get_by_role("textbox", name="Creative brief", exact=True).fill(brief)
    with page.expect_response(
        lambda response: response.url == origin + "/api/jobs" and response.request.method == "POST"
    ) as result:
        page.get_by_role("button", name="Make the cut").click()
    response = result.value
    assert response.status == 202, response.text()
    return response.json()["status"]


def wait_for_movie(page, cut, *, at=None):
    film = page.locator("#film")
    expect(film).to_have_attribute("src", re.compile(r"/cuts/" + re.escape(cut) + "$"))
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        ready, current = film.evaluate("f => [f.readyState, f.currentTime]")
        if ready >= 1 and (at is None or abs(current - at) < 0.35):
            return
        time.sleep(0.05)
    raise AssertionError(f"Opening {cut} did not become playable at {at}s; last state {ready}, {current}s")


def check_download(page, origin, job, cut, folder):
    link = page.get_by_role("link", name="Download MP4")
    with page.expect_download() as event:
        link.click()
    destination = folder / (cut + ".mp4")
    event.value.save_as(destination)
    expected = page.request.get(origin + job + "/cuts/" + cut)
    canonical = page.request.get(origin + job + "/download")
    assert expected.ok and canonical.ok
    movie = destination.read_bytes()
    assert movie and movie == expected.body() == canonical.body(), "Selected export bytes differ"
    return movie


def exercise(page, origin, folder):
    # Capture the browser-to-OS handoff without posting to a social account.
    page.add_init_script("""Object.defineProperties(navigator, {
      canShare: {value: ({files}) => files.length === 1 && files[0].type === 'video/mp4'},
      share: {value: async ({files, text}) => {
        const digest = await crypto.subtle.digest('SHA-256', await files[0].arrayBuffer());
        window.sharedCut = {text, hash: Array.from(new Uint8Array(digest),
          x => x.toString(16).padStart(2, '0')).join('')};
        document.body.dataset.shareCaptured = 'true';
      }}
    });""")
    page.goto(origin)
    page.locator("#close-library").click()
    expect(page.locator("#library")).to_be_hidden()
    page.locator("#show-cuts").click()
    page.get_by_role("button", name="Search chats").click()
    page.get_by_role("searchbox").fill("absent film")
    expect(page.get_by_text("No matching chats")).to_be_visible()
    page.get_by_role("button", name="Search chats").click()
    page.locator("#library-connectors").click()
    expect(page.locator("#connector-settings")).to_be_visible()
    page.locator("#settings-close").click()
    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("button", name="Appearance").click()
    page.get_by_label("Theme", exact=True).select_option("light")
    page.get_by_role("button", name="Close settings").click()
    page.reload()
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_label("Theme", exact=True).select_option("dark")
    page.get_by_role("button", name="Profile", exact=True).click()
    page.get_by_role("button", name="Create a profile").click()
    page.get_by_label("Username", exact=True).fill("studio_creator")
    page.get_by_label("Display name (optional)").fill("Studio Creator")
    page.get_by_label("Password", exact=True).fill("temporary-test-account")
    page.get_by_role("button", name="Create profile", exact=True).click()
    expect(page.locator(".profile-status")).to_have_text("Profile created.")
    page.get_by_role("button", name="Sign out", exact=True).click()
    expect(page.locator(".profile-status")).to_have_text("Signed out.")
    page.keyboard.press("Escape")
    page.get_by_role("button", name="New chat", exact=True).click()
    expect(page.get_by_text("What would you like to create?")).to_be_visible()
    expect(page.locator("#inspector")).to_be_hidden()
    assert not any("preview." in url or "sample-strip" in url for url in
                   page.evaluate("performance.getEntriesByType('resource').map(entry => entry.name)"))
    page.locator("#brief").focus()
    assert page.locator("#brief").evaluate("el => getComputedStyle(el).outlineStyle") == "none"
    page.locator(".options summary").click()
    page.get_by_label("Reference format").fill("Launch film")
    page.get_by_label("Reference track").fill("Quiet piano")
    page.locator("#animate").click()
    for field in ["#footage", "#audio", "#evidence"]:
        with page.expect_file_chooser() as picker:
            page.locator(field).click()
        picker.value.set_files([])
    page.locator(".options summary").click()
    with page.expect_file_chooser() as picker:
        page.get_by_role("button", name="Attach documents").click()
    picker.value.set_files([
        {"name": "menu.md", "mimeType": "text/markdown", "buffer": b"Feature the sesame sourdough."},
        {"name": "old.txt", "mimeType": "text/plain", "buffer": b"Archive"},
    ])
    page.get_by_role("button", name="Remove old.txt").click()
    expect(page.locator("#document-list li")).to_have_count(1)
    job = submit(page, origin, "Make a bakery opening Reel. Dough at dawn. Crust at seven.")
    expect(page.locator("#opening-options button")).to_have_count(2, timeout=RENDER_TIMEOUT_MS)
    state = page.request.get(origin + job).json()
    trace = page.request.get(origin + job + "/trace").json()
    assert any("sesame sourdough" in step.get("inputs", {}).get("brief", "") for step in trace["steps"])
    first = state["selected"]
    second = next(cut["id"] for cut in state["cuts"] if cut["id"] != first)
    first_button = page.locator(f'button[data-cut="{first}"]')
    second_button = page.locator(f'button[data-cut="{second}"]')
    wait_for_movie(page, first)
    page.locator("#show-inspector").click()
    page.locator("#close").click()
    page.locator("#export-shortcut").click()
    page.locator("#play").click()
    page.locator("#play").click()
    page.locator("#expand").click()
    page.wait_for_function("document.fullscreenElement?.id === 'film'")
    page.evaluate("document.exitFullscreen()")
    page.locator("#timeline summary").click()
    with page.expect_download():
        page.locator("#trace").click()
    first_bytes = check_download(page, origin, job, first, folder)
    film = page.locator("#film")
    film.evaluate("(f) => { f.pause(); f.currentTime = 2; }")
    expect(first_button).to_have_attribute("aria-pressed", "true")
    second_button.click()
    expect(second_button).to_have_attribute("aria-pressed", "true")
    wait_for_movie(page, second, at=2)
    second_bytes = check_download(page, origin, job, second, folder)
    assert first_bytes != second_bytes, "Cuts have identical bytes"
    page.get_by_label("Post caption").fill("Fresh bread at seven.")
    page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=origin)
    page.locator("#copy-caption").click()
    assert page.evaluate("navigator.clipboard.readText()") == "Fresh bread at seven."
    for label, host in [("Open Instagram", "www.instagram.com"), ("TikTok upload", "www.tiktok.com"),
                        ("Draft on X", "twitter.com")]:
        page.context.route("https://" + host + "/**", lambda route: route.fulfill(body="Test destination"))
        with page.expect_popup() as popup:
            page.get_by_role("link", name=label).click()
        popup.value.wait_for_load_state()
        assert popup.value.url.startswith("https://" + host + "/")
        popup.value.close()
    assert "Fresh+bread+at+seven." in page.locator("#x-draft").get_attribute("href")
    page.get_by_role("button", name="Share video").click()
    expect(page.locator("body")).to_have_attribute("data-share-captured", "true")
    assert page.evaluate("window.sharedCut") == {
        "text": "Fresh bread at seven.", "hash": hashlib.sha256(second_bytes).hexdigest(),
    }

    page.reload()
    expect(second_button).to_have_attribute("aria-pressed", "true")
    wait_for_movie(page, second)
    film.evaluate("async f => { f.muted = true; await f.play(); }")
    # A second client uses the same Studio endpoint as MCP's select_cut tool.
    changed = page.request.post(origin + job + "/selection", data={"id": first}, headers={"Origin": origin})
    assert changed.ok, changed.text()
    # A visible studio tab must converge even if it never loses or regains focus.
    expect(first_button).to_have_attribute("aria-pressed", "true", timeout=12_000)
    assert film.evaluate("(f, id) => !f.paused && f.src.endsWith('/cuts/' + id)", second)
    page.locator("#export-shortcut").click()
    assert check_download(page, origin, job, first, folder) == first_bytes
    page.get_by_role("button", name="Replay opening").click()
    wait_for_movie(page, first, at=0)
    film.evaluate("async f => { f.currentTime = f.duration - 0.15; await f.play(); }")
    expect(film).to_have_js_property("ended", True)
    second_button.click()
    expect(second_button).to_have_attribute("aria-pressed", "true")
    wait_for_movie(page, second, at=0)

    page.set_viewport_size({"width": 320, "height": 740})
    page.get_by_role("button", name="Open sidebar", exact=True).click()
    expect(page.locator("#new")).to_be_focused()
    page.locator("#close-library").click()
    page.locator("#show-cuts").click()
    page.locator("#shade").click(position={"x": 310, "y": 200})
    page.locator("#show-cuts").click()
    page.keyboard.press("Escape")
    expect(page.locator("#show-cuts")).to_be_focused()
    page.locator("#show-cuts").click()
    page.locator("#new").click()
    page.locator(".options summary").click()
    panel = page.locator(".inputs").bounding_box()
    assert panel and panel["y"] >= 0 and panel["y"] + panel["height"] <= 740
    page.locator(".options summary").click()
    pending = submit(page, origin, "A coffee launch film. Fresh beans. First pour.")
    page.locator("#show-cuts").click()
    page.get_by_role("button", name="New chat", exact=True).click()
    page.get_by_role("textbox", name="Creative brief", exact=True).fill("Keep this next idea in my workspace.")
    page.reload()
    expect(page.locator("#brief")).to_have_value("Keep this next idea in my workspace.")
    page.locator("#show-cuts").click()
    # The render can finish in the background; its saved result appears in the library.
    pending_id = pending.rsplit("/", 1)[-1]
    expect(page.locator(f'.history-item[data-id="{pending_id}"]')).to_be_visible(timeout=RENDER_TIMEOUT_MS)
    page.locator(f'.history-item[data-id="{pending_id}"]').click()
    expect(page.locator("#result")).to_be_visible()
    page.locator("#show-cuts").click()
    page.locator("#new").click()
    expect(page.locator("#cut-title")).to_have_text("New cut")
    expect(page.get_by_role("textbox", name="Creative brief", exact=True)).to_have_value("Keep this next idea in my workspace.")
    expect(page.locator("#result")).to_be_hidden()
    return job


def exercise_storyboard_preview(page, origin, path, job):
    preview = job + "/storyboard"
    finishing = False
    polls = 0
    choice = {"winner": "b", "reason": "The opening shows the product sooner."}
    brand = ROOT / "studio_web" / "preview.jpg"

    def accept_job(route):
        metadata_size = int(route.request.headers["x-cut36-metadata-length"])
        payload = route.request.post_data_buffer
        assert json.loads(payload[:metadata_size])["treatment"] == "editorial"
        assert payload[metadata_size:] == brand.read_bytes()
        route.fulfill(status=202, json={"status": job})

    def job_status(route):
        nonlocal polls
        if finishing:
            ready = route.fetch()
            route.fulfill(response=ready, json={**ready.json(), "storyboards": choice})
        else:
            polls += 1
            route.fulfill(json={
                "state": "running",
                "progress": f"Rendering the final cut ({polls})",
                "preview": preview,
                "storyboards": choice,
            })

    def show_review(route):
        trace_response = route.fetch()
        trace = trace_response.json()
        trace["steps"].append({
            "name": "Review the exported film",
            "review": {"selected": "repair", "comparison": {"reason": "The product is easier to recognize."}},
        })
        route.fulfill(response=trace_response, json=trace)

    page.route(origin + "/api/jobs", accept_job)
    page.route(origin + job, job_status)
    page.route(origin + preview, lambda route: route.continue_(url=origin + "/preview.mp4"))
    page.route(origin + job + "/board-*", lambda route: route.continue_(url=origin + "/preview.jpg"))
    page.route(origin + job + "/trace", show_review)
    page.goto(origin + path)
    page.locator("#brand").set_input_files(brand)
    field = page.get_by_role("textbox", name="Creative brief", exact=True)
    field.fill("Preview a film while the final cut renders.")
    field.press("Enter")
    film = page.locator(f'video[src="{preview}"]')
    preview_region = page.locator(".archived-reply" if path == "/chat" else "#studio-preview")
    label = preview_region.get_by_text("Storyboard preview · Final cut is rendering", exact=True)
    expect(label).to_be_visible()
    expect(film).to_be_visible()
    page.get_by_text("Compare storyboard openings", exact=True).click()
    expect(page.get_by_text("Storyboard B · Selected", exact=True)).to_be_visible()
    expect(page.get_by_text(choice["reason"], exact=False)).to_be_visible()
    download = preview_region.locator(f'a[href="{job}/storyboard-download"]')
    expect(download).to_be_visible()
    with page.expect_download() as saved:
        download.click()
    assert saved.value.path().stat().st_size > 0
    enlarge = preview_region.get_by_role("button", name=re.compile("Enlarge", re.I))
    enlarge.click()
    page.wait_for_function("document.fullscreenElement !== null")
    page.evaluate("document.exitFullscreen()")
    page.wait_for_function("document.fullscreenElement === null")
    player = film.element_handle()
    page.wait_for_function("player => player.readyState >= 1", arg=player)
    player.evaluate("player => { player.currentTime = 1; }")
    # The next progress response must leave the same player and its seek position intact.
    expect(page.get_by_text(f"Rendering the final cut ({polls + 1})", exact=True)).to_be_visible()
    expect(film).to_be_visible()
    assert player.evaluate("player => player.isConnected && player.currentTime > 0")
    finishing = True
    expect(page.locator("#result")).to_be_visible()
    expect(page.locator(".storyboard-preview-label:visible")).to_have_count(0)
    expect(page.locator(f'video[src="{preview}"]')).to_have_count(0)
    page.get_by_text("Final visual review", exact=True).click()
    expect(page.get_by_text("The product is easier to recognize.", exact=False)).to_be_visible()


def exercise_desktop_chat(page, origin):
    page.goto(origin + "/chat")
    expect(page.locator("#desk")).to_be_visible()
    page.evaluate("document.fonts.ready")
    layout = page.evaluate("""() => {
      const left = s => document.querySelector(s).getBoundingClientRect().left;
      const family = s => getComputedStyle(document.querySelector(s)).fontFamily;
      return {
        loaded: [...document.fonts].some(f => f.family === 'Inter' && f.status === 'loaded'),
        title: left('#brief-heading'), dock: left('.dock'), header: left('.workspace-name'),
        families: ['#brief', '#new', '#brief-heading', '#theme-choice'].map(family),
      };
    }""")
    assert layout["loaded"] and len(set(layout["families"])) == 1, layout
    assert abs(layout["title"] - layout["dock"]) <= 1 and abs(layout["header"] - layout["dock"]) <= 1, layout
    first = "Make a vertical film for a pottery studio."
    revision = "End with the cobalt glaze."
    field = page.get_by_role("textbox", name="Creative brief", exact=True)
    field.fill(first)
    with page.expect_response(lambda r: r.url == origin + "/api/jobs" and r.request.method == "POST"):
        field.press("Enter")
    field.fill(revision)
    field.press("Enter")
    # The second message can be sent while the first film is rendering.
    page.wait_for_function(
        """() => {
          const turns = JSON.parse(localStorage.getItem('cut36.chat') || '[]');
          return turns.length === 2 && turns.every(turn => turn.done && turn.movie);
        }""", timeout=RENDER_TIMEOUT_MS * 2)
    turns = page.evaluate("JSON.parse(localStorage.getItem('cut36.chat'))")
    trace = page.request.get(origin + turns[1]["job"] + "/trace").json()
    assert any(first in step.get("inputs", {}).get("brief", "") and
               revision in step.get("inputs", {}).get("brief", "") for step in trace["steps"])
    page.reload()
    expect(page.locator("video:visible")).to_have_count(2)
    for turn in turns:
        assert page.request.get(origin + turn["movie"]).ok
    page.get_by_role("button", name="New chat", exact=True).click()
    expect(page.get_by_text("What would you like to create?")).to_be_visible()
    expect(page.locator("video:visible")).to_have_count(0)


def main():
    with tempfile.TemporaryDirectory(prefix="cut36-browser-") as temp, sync_playwright() as playwright:
        folder = Path(temp)
        with studio(folder) as origin:
            browser = playwright.chromium.launch(
                executable_path=os.environ.get("CUT36_CHROME") or None,
                args=["--autoplay-policy=no-user-gesture-required"],
            )
            try:
                with browser.new_context(accept_downloads=True, reduced_motion="reduce") as context:
                    page = context.new_page()
                    page.set_default_timeout(15_000)
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    job = exercise(page, origin, folder)
                    page.set_viewport_size({"width": 1280, "height": 800})
                    exercise_desktop_chat(page, origin)
                    assert not errors, errors
                for path in ("/", "/chat"):
                    with browser.new_context() as context:
                        exercise_storyboard_preview(context.new_page(), origin, path, job)
            finally:
                browser.close()
    print("PASS: local render, storyboard previews, opening comparison, exports, restore and background completion")


if __name__ == "__main__":
    main()
