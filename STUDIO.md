# Cut36 screening room

Install Python 3.10 or newer, FFmpeg, and FFprobe. The studio can render motion graphics locally. For generated imagery, set `FAL_KEY` in the launching environment. Start the studio from the repository root.

```sh
python -m pip install -r requirements.txt
python studio.py
```

Open `http://127.0.0.1:8765` on the same machine. Enter a brief, choose **Make the cut**, and play the finished film in the browser. **Download MP4** saves the film, and **Decision trace** opens the runner’s JSON record separately.

Use the **+** button beside the message field to attach up to four text-bearing PDFs, Word (.docx), Markdown or UTF-8 text files. Each file can be up to 4 MiB. The director receives their extracted text with your prompt, up to 32,000 characters from attachments combined. Scanned PDFs need OCR first.

Open **Settings** in the sidebar (under **Open sidebar** on a phone) to choose a theme or create a local username and password. Local profiles share the Studio film library. **Connectors** can bring public GitHub README or Google Docs text into the composer. **Lovable** opens your brief in Lovable for you to review and start a project.

For generated visuals, the studio offers two openings from the same source shots. Choose an opening beside the player to save that version for playback and export. Your choice survives a restart. Uploaded creator footage keeps a single synchronized edit. If the alternate render fails, the finished story cut remains available.

Open **Tools** to guide the cut. A reference format and track name guide discovery. Upload a recording to replace the score (12 MiB), a creator video to edit (32 MiB), or a reference evidence JSON file (256 KiB). Files are saved in the job directory on this computer. Hero animation starts enabled. Uncheck it to use still frames for generated shots.

The evidence upload accepts Div’s `cut36.signal/v1` export or the existing [flat signal input](docs/signals.example.json). The studio uses the highest-ranked eligible discovery reference, respects a recording or format filter, and retains source links, observation dates, unavailable sources, and per-metric attribution in the decision trace. An unavailable discovery run leaves the story opening selected.

The screening room runs one brief at a time and gives each cut up to ten minutes. The pipeline logs to the terminal. Job links work while the server is running, and the brief, MP4, and decision trace stay under `outputs/.studio/` after it stops. Run the HTTP and subprocess smoke tests with `python -m unittest discover -s tests -p test_studio.py`.

The harness calls Div's discovery engine before directing each brief. Source checkouts and new desktop packages look for it at `apps/Cut36` inside the harness. Install Node on the studio's PATH to run the engine, or point `CUT36_SCOUT_ROOT` at another checkout. Set `CUT36_SCOUT_LIVE=1` to request live retrieval through the configured connectors. Curated discovery has a 35-second budget and live retrieval has three minutes. The harness records a fallback reason and uses the Python catalogue if the engine cannot return references. Uploading reference evidence or a discovery envelope uses that evidence directly. Uploading audience questions alone combines them with automatic discovery.

## Check a teammate integration

From the repository root, run `python -m unittest discover -s tests -v` in the studio environment. This covers discovery handoffs, failed alternate renders, creator footage, and saved export recovery. For MCP, run `uv run --locked --directory plugins/cut36 python -m unittest discover -s tests -v`.

For the browser journey, install Playwright into the studio Python environment. Set `CUT36_CHROME` to the executable path of Chrome, or run `python -m playwright install chromium`, then run `python scripts/check_studio_browser.py`. The script uses a temporary film library and offline rendering. The **Studio integration** workflow runs these checks on pull requests and pushes to main.

For a generated reel, the Mac and its paired phone use the same studio renderer. With a fal key, it requests one five-second Kling 3.0 Pro clip per storyboard frame (up to three billable video requests), then edits the clips into both cuts. Disable scene animation to use camera moves on stills. A failed motion request keeps its storyboard frame and records the reason in the trace. Creator footage and motion graphics use their own render paths. The Mac launcher reads FAL_KEY or the login Keychain item with service `ai.cut36.fal` and account `Cut36`.

Paid chat renders compare two portrait storyboards before sending one to video generation. Expand **Compare storyboard openings** in the conversation to see both candidates and the selection reason. Attach a product or brand image to condition both boards on its appearance. Cut36 records the image fingerprint and the panels where it should remain recognizable. If the vision service is unavailable, the trace identifies the contrast-based fallback.

The edit plan records three shot durations and checks the closing title for reading time and generic copy. After export, a visual reviewer can propose one local edit that moves a synchronized middle excerpt to the opening. A second comparison determines whether that edit replaces the original. Each decision is recorded in the job trace.

After an interrupted app session, Studio restores pending treatment jobs using the original render directory and accepted fal request handles. If the process stopped before fal acknowledged a submission, check fal history before retrying. The local motion-poster and creator-footage workflows remain available through their existing entry points.
