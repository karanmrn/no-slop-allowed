"""Build Cut36's portable Claude Desktop bundle using the official MCPB CLI."""

import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import tomllib
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from urllib.parse import unquote, urlsplit

PLUGIN = Path(__file__).resolve().parents[1] / "plugins" / "cut36"
MCPB = ["npx", "--yes", "@anthropic-ai/mcpb@2.1.2"]
PYTHON_MINOR = 14


def desktop_wheel(name):
    _, python, abi, platform = name.removesuffix(".whl").rsplit("-", 3)
    if platform == "any":
        return True
    if not ((platform.startswith("macosx_") and platform.endswith(("_arm64", "_universal2"))) or platform == "win_amd64"):
        return False
    if python == abi == f"cp3{PYTHON_MINOR}":
        return True
    return abi == "abi3" and python.startswith("cp3") and python[3:].isdigit() and int(python[3:]) <= PYTHON_MINOR


def vendor(wheel, folder):
    url = wheel["url"]
    name = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
    if not desktop_wheel(name):
        return
    with urlopen(url, timeout=60) as response:
        data = response.read()
    if wheel["hash"] != "sha256:" + hashlib.sha256(data).hexdigest():
        raise ValueError(f"Wheel checksum mismatch for {name}")
    (folder / name).write_bytes(data)


def build(output):
    lock = tomllib.loads((PLUGIN / "uv.lock").read_text())
    with tempfile.TemporaryDirectory() as tmp:
        project = Path(tmp)
        wheels = project / "wheels"
        wheels.mkdir()
        for filename in ("manifest.json", "server.py"):
            shutil.copy2(PLUGIN / filename, project / filename)
        dependencies = [package for package in lock["package"] if package.get("wheels")]
        downloads = [wheel for package in dependencies for wheel in package["wheels"]]
        with ThreadPoolExecutor(max_workers=8) as workers:
            list(workers.map(lambda wheel: vendor(wheel, wheels), downloads))
        # Re-lock against the vendored artifacts. Relative wheel paths remain valid
        # when Claude extracts the extension to a different directory.
        mcp = next(package["version"] for package in dependencies if package["name"] == "mcp")
        pyproject = f"""[project]
name = "cut36-mcp"
version = "0.4.1"
requires-python = ">=3.{PYTHON_MINOR},<3.{PYTHON_MINOR + 1}"
dependencies = ["mcp=={mcp}"]

[tool.uv]
no-index = true
find-links = ["wheels"]
environments = ["sys_platform == 'darwin' and platform_machine == 'arm64'", "sys_platform == 'win32' and platform_machine == 'AMD64'"]
"""
        (project / "pyproject.toml").write_text(pyproject)
        (project / ".python-version").write_text(f"3.{PYTHON_MINOR}\n")
        subprocess.run(["uv", "lock", "--offline"], check=True, cwd=project)
        for target in ("aarch64-apple-darwin", "x86_64-pc-windows-msvc"):
            subprocess.run([
                "uv", "pip", "install", "--dry-run", "--offline", "--no-index",
                "--find-links", str(wheels), "--only-binary", ":all:", "--target", str(project / ".probe"),
                "--python-platform", target, "--python-version", f"3.{PYTHON_MINOR}", f"mcp=={mcp}",
            ], check=True, cwd=project)
        output.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([*MCPB, "validate", str(project / "manifest.json")], check=True)
        subprocess.run([*MCPB, "pack", str(project), str(output.resolve())], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
