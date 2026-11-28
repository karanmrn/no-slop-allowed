"""Run an installed copy of the team's discovery engine before directing a film."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess

from . import trend_handoff

DISCOVER = """
import fs from 'node:fs';
import {discover} from './server/discovery.js';
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(await discover(input)));
"""


def discover(brief, preferences, footage=False):
    configured = os.environ.get("CUT36_SCOUT_ROOT")
    root = Path(configured) if configured else Path(__file__).resolve().parents[1] / "apps/Cut36"
    if not (root / "server/discovery.js").is_file() or not shutil.which("node"):
        return None, "Discovery engine or Node unavailable."
    data = dict(brief=brief, format=preferences.get("format") or None,
                song=preferences.get("music") or None, hasFootage=footage,
                live=os.environ.get("CUT36_SCOUT_LIVE") == "1")
    with subprocess.Popen(["node", "--input-type=module", "-e", DISCOVER], cwd=root,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          start_new_session=os.name != "nt") as process:
        try:
            output, _ = process.communicate(json.dumps(data).encode(), timeout=35)
        except subprocess.TimeoutExpired:
            if os.name == "nt":
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)], capture_output=True)
            else:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            process.communicate()
            return None, "Discovery exceeded its 35-second budget."
    if process.returncode or len(output) > 2_000_000:
        return None, "Discovery did not return a usable response."
    try:
        envelope = trend_handoff.normalize(json.loads(output))
    except (TypeError, AttributeError, ValueError):
        return None, "Discovery returned an unreadable evidence envelope."
    return envelope, None
