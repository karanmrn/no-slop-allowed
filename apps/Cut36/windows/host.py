"""Run the bundled studio on a stable loopback origin, with per-user films."""
import os
from pathlib import Path
import sys
import threading

from studio import StudioServer

root = Path(__file__).resolve().parent
data = Path(os.environ["LOCALAPPDATA"]) / "Cut36"
jobs = data / "Films"
jobs.mkdir(parents=True, exist_ok=True)
os.environ["PATH"] = str(root / "media") + os.pathsep + os.environ["PATH"]
port_file = data / "studio-port"
try:
    port = int(port_file.read_text(encoding="ascii"))
    if not 1024 <= port <= 65535:
        port = 0
except (OSError, ValueError):
    port = 0
try:
    server = StudioServer(root / "studio" / "run.py", jobs, port=port)
except OSError:
    if not port:
        raise
    server = StudioServer(root / "studio" / "run.py", jobs, port=0)


def receive_key():
    for line in sys.stdin:
        key = line.strip()
        if key:
            os.environ["FAL_KEY"] = key
        else:
            os.environ.pop("FAL_KEY", None)


threading.Thread(target=receive_key, daemon=True).start()
with server:
    port_file.write_text(str(server.server_port), encoding="ascii")
    print(server.origin, flush=True)
    server.serve_forever()
