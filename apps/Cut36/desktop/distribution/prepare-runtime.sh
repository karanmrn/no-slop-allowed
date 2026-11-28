#!/bin/sh
set -eu
umask 077
source_dir=${1:?Pass the bundled competition directory}
base=${CUT36_RUNTIME_DIR:-"$HOME/Library/Application Support/Cut36/competition"}
mkdir -p "$base"
check() (
  cd "$1" || return 1
  export PATH="$PWD/.venv/bin:$PATH"
  .venv/bin/python -c 'import sys, PIL, pypdf; assert sys.version_info >= (3,10); assert (10,1) <= tuple(map(int,PIL.__version__.split(".")[:2])) < (13,0)' || return 1
  ffmpeg -version >/dev/null || return 1
  ffprobe -version >/dev/null
)
if [ -e "$base/current" ] && [ ! -L "$base/current" ]; then
  echo "A directory or file already exists at $base/current." >&2
  exit 1
fi
if cmp -s "$source_dir/REVISION" "$base/current/REVISION" && check "$base/current"; then exit 0; fi
work=$(mktemp -d "$base/build.XXXXXX")
conda_root=
cleanup() {
  rm -rf "$work"
  if [ -n "$conda_root" ]; then rm -rf "$conda_root"; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
cp -R "$source_dir/." "$work/"
mkdir -p "$base/outputs"
ln -s "$base/outputs" "$work/outputs"
local_setup() {
  python3 -c 'import sys; assert sys.version_info >= (3,10)' &&
  encoder=$(command -v ffmpeg) && probe=$(command -v ffprobe) &&
  python3 -m venv "$work/.venv" &&
  "$work/.venv/bin/python" -m pip install --disable-pip-version-check -r "$work/requirements.txt" &&
  ln -s "$encoder" "$work/.venv/bin/ffmpeg" && ln -s "$probe" "$work/.venv/bin/ffprobe"
}
if ! local_setup; then
  rm -rf "$work/.venv"
  arch=$(uname -m)
  case "$arch" in
    arm64) sha=fb567612b76f4ef46de326f04425dbe381b6afc6a66c545f5043255a5ef34258 ;;
    x86_64) sha=30e82ce68875fc50b917a3a541ea0516272866584187f7ea980ce8eaf715807d ;;
    *) exit 1 ;;
  esac
  curl -fsSL --retry 2 "https://github.com/conda-forge/miniforge/releases/download/26.9.4-2/Miniforge3-MacOSX-$arch.sh" -o "$work/miniforge.sh"
  (cd "$work" && echo "$sha  miniforge.sh" | shasum -a 256 -c -)
  # The installer requires a prefix without spaces.
  mkdir -p "$HOME/.cut36"
  conda_root=$(mktemp -d "$HOME/.cut36/miniforge.XXXXXX")
  bash "$work/miniforge.sh" -b -p "$conda_root/base"
  CONDA_PKGS_DIRS="$conda_root/pkgs" "$conda_root/base/bin/conda" create -y -p "$conda_root/studio" --override-channels -c conda-forge python=3.12 'pillow>=10.1,<13' pip ffmpeg
  "$conda_root/studio/bin/python" -m pip install --disable-pip-version-check -r "$work/requirements.txt"
  ln -s "$conda_root/studio" "$work/.venv"
  rm "$work/miniforge.sh"
fi
check "$work"
ln -s "$work" "$work/next"
mv -fh "$work/next" "$base/current"
trap - EXIT
echo "Competition studio ready at $base/current"
