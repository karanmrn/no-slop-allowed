"""Build the same per-user installer on Windows or a cross-build host with Mono and NSIS."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ASSETS = {
    "python.zip": ("https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip",
                   "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"),
    "pillow.zip": ("https://files.pythonhosted.org/packages/8c/ce/e7dfc873bdd9828f3b6e5c2bbb74e47a98ec23cc5c74fc4e54462f0d9204/pillow-11.3.0-cp312-cp312-win_amd64.whl",
                   "a6444696fce635783440b7f7a9fc24b3ad10a9ea3f0ab66c5905be1c19ccf17d"),
    "pypdf.zip": ("https://files.pythonhosted.org/packages/9d/b5/36b52010264f40f35fcd469f62586c0d88753c16682f2e156c42347f884b/pypdf-7.2.0-py3-none-any.whl",
                  "5edb9b033dd55cecead9303370e6854c1a3b979669bde1c46024cde0228405b1"),
    "ffmpeg.zip": ("https://github.com/GyanD/codexffmpeg/releases/download/8.0.1/ffmpeg-8.0.1-essentials_build.zip",
                   "e2aaeaa0fdbc397d4794828086424d4aaa2102cef1fb6874f6ffd29c0b88b673"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("harness", type=Path)
    parser.add_argument("--ref", help="Full approved harness commit (defaults to windows/harness-revision.txt)")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "cut36-win-cache")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    stage = HERE / "stage"
    dist = HERE / "dist"
    if stage.exists():
        shutil.rmtree(stage)
    dist.mkdir(exist_ok=True)
    media = stage / "media"
    media.mkdir(parents=True)
    for name, (url, digest) in ASSETS.items():
        archive = args.cache / name
        if not archive.is_file():
            subprocess.run(["curl", "-fLsS", "--retry", "3", url, "-o", str(archive)], check=True)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
            raise RuntimeError(f"Unexpected digest for {name}")
        with zipfile.ZipFile(archive) as bundle:
            if name != "ffmpeg.zip":
                dest = stage / ("runtime" if name == "python.zip" else "runtime/site")
                bundle.extractall(dest)
            else:
                for filename in ("ffmpeg.exe", "ffprobe.exe", "LICENSE"):
                    member = next(p for p in bundle.namelist() if p.rsplit("/", 1)[-1] == filename)
                    with bundle.open(member) as source, (media / filename).open("wb") as target:
                        shutil.copyfileobj(source, target)
    (stage / "runtime/python312._pth").write_text("python312.zip\n.\nsite\n..\\studio\nimport site\n", encoding="ascii")
    studio = stage / "studio"
    studio.mkdir()
    revision = args.ref or (HERE / "harness-revision.txt").read_text().strip()
    commit = subprocess.check_output(["git", "-C", str(args.harness), "rev-parse",
                                      revision + "^{commit}"], text=True).strip()
    if commit != revision:
        raise ValueError("Expected full harness commit SHA")
    with tempfile.TemporaryDirectory() as temporary:
        source = Path(temporary) / "studio.zip"
        scout_files = (HERE.parent / "desktop/distribution/scout-files.txt").read_text().splitlines()
        subprocess.run(["git", "-C", str(args.harness), "archive", "--format=zip",
                        "-o", str(source), commit, "studio_web", "cut36", "briefs",
                        "studio.py", "run.py", "requirements.txt", *scout_files], check=True)
        with zipfile.ZipFile(source) as archive:
            archive.extractall(studio)
    (studio / "REVISION").write_text(revision, encoding="ascii")
    for name in ("host.py", "third-party.txt"):
        shutil.copy2(HERE / name, stage / name)
    compiler = (str(Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe")
                if os.name == "nt" else "mcs")
    subprocess.run([compiler, "-nologo", "-target:winexe", "-platform:x64", "-optimize+",
                    "-win32icon:" + str(HERE / "Cut36.ico"), "-reference:System.Drawing.dll", "-reference:System.Security.dll", "-reference:System.Windows.Forms.dll",
                    "-out:" + str(stage / "Cut36.exe"), str(HERE / "Launcher.cs")], check=True)
    nsis = shutil.which("makensis")
    if not nsis and os.name == "nt":
        nsis = str(Path(os.environ["ProgramFiles(x86)"]) / "NSIS/makensis.exe")
    subprocess.run([nsis or "makensis", "Cut36.nsi"], cwd=HERE, check=True)
    installer = dist / "Cut36-Windows-x64.exe"
    (dist / "Windows-SHA256.txt").write_text(hashlib.sha256(installer.read_bytes()).hexdigest()
                                             + "  " + installer.name + "\n", encoding="ascii")


if __name__ == "__main__":
    main()
