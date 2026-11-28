"""Submit an offline brief to the installed service and verify the studio's delivery URLs."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("installation", type=Path)
    args = parser.parse_args()
    root = args.installation.resolve()
    with tempfile.TemporaryDirectory() as directory:
        env = os.environ.copy()
        env.update(LOCALAPPDATA=directory, PYTHONPATH=str(root / "studio"))
        env.pop("FAL_KEY", None)
        process = subprocess.Popen([sys.executable, "-u", str(root / "host.py")], cwd=root,
                                   env=env, stdout=subprocess.PIPE, stdin=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, text=True)
        try:
            origin = process.stdout.readline().strip()
            assert origin.startswith("http://127.0.0.1:")
            with urlopen(origin + "/preview.mp4") as sample:
                assert sample.read(8)[4:] == b"ftyp"
            brief = {"brief": "# Nightshift\nA portable sampler for musicians."}
            submit = Request(origin + "/api/jobs", data=json.dumps(brief).encode(),
                             headers={"Origin": origin, "Content-Type": "application/json"})
            with urlopen(submit) as result:
                assert result.status == 202
                status_url = origin + json.load(result)["status"]
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline:
                with urlopen(status_url) as result:
                    job = json.load(result)
                if job["state"] != "running":
                    break
                time.sleep(0.5)
            assert job["state"] == "ready", job
            choices = {cut["id"]: cut for cut in job["cuts"]}
            assert set(choices) == {"story", "signal"}, job
            alternate = next(key for key in choices if key != job["selected"])
            select = Request(status_url + "/selection", data=json.dumps({"id": alternate}).encode(),
                             headers={"Origin": origin, "Content-Type": "application/json"})
            with urlopen(select) as result:
                assert json.load(result)["selected"] == alternate
            with urlopen(origin + choices[alternate]["movie"]) as result:
                expected = result.read()
            with urlopen(origin + job["download"]) as result:
                film = result.read()
            assert film == expected and film[4:8] == b"ftyp" and len(film) > 2000
            with urlopen(origin + job["trace"]) as result:
                assert json.load(result)["status"] == "complete"
            print(f"Offline sample, submit, render, download ({len(film)} bytes) and trace passed.")
        finally:
            process.terminate()
            process.wait(timeout=10)


if __name__ == "__main__":
    main()
