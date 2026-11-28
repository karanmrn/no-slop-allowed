#!/bin/sh
# release.sh embeds the version and digest in the published installer.
set -eu

case "$(uname -s):$(uname -m)" in
  Darwin:arm64|Darwin:x86_64) ;;
  *) echo "Cut36 requires an Intel or Apple silicon Mac running macOS 14 or newer." >&2; exit 1 ;;
esac
macos=$(sw_vers -productVersion)
if [ "${macos%%.*}" -lt 14 ]; then
  echo "Cut36 requires macOS 14 or newer (found $macos)." >&2
  exit 1
fi
version='@RELEASE_TAG@'
digest='@ZIP_SHA256@'
destination=${CUT36_INSTALL_DIR:-"$HOME/Applications"}
mkdir -p "$destination"
stage=$(mktemp -d "$destination/.cut36-install.XXXXXX")
trap 'rm -rf "$stage"' EXIT
trap 'exit 1' HUP INT TERM
app="$destination/Cut36.app"

if [ -n "${CUT36_INSTALL_ZIP:-}" ]; then
  cp "$CUT36_INSTALL_ZIP" "$stage/app.zip"
else
  curl --fail --location --silent --show-error --retry 3 \
  "https://github.com/karanmrn/no-slop-allowed/releases/download/$version/Cut36-macOS.zip" -o "$stage/app.zip"
fi
actual=$(shasum -a 256 "$stage/app.zip" | cut -d ' ' -f 1)
if [ "$actual" != "$digest" ]; then
  echo 'Download checksum failed. Run the installer again.' >&2
  exit 1
fi
ditto -x -k "$stage/app.zip" "$stage"
codesign --verify --deep --strict "$stage/Cut36.app"
if [ -e "$app" ]; then
  if [ -L "$app" ] || [ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Contents/Info.plist" 2>/dev/null || :)" != "studio.cut36.desktop" ]; then
    echo "Another item exists at $app. Choose a different CUT36_INSTALL_DIR." >&2
    exit 1
  fi
  if pgrep -fx "$app/Contents/MacOS/Cut36" >/dev/null; then
    echo 'Quit the installed copy of Cut36 and rerun to update it.' >&2
    exit 1
  fi
  mv "$app" "$stage/previous.app"
fi
if ! mv "$stage/Cut36.app" "$app"; then
  [ ! -d "$stage/previous.app" ] || mv "$stage/previous.app" "$app"
  exit 1
fi
echo "Installed Cut36 $version in $app"
resources="$app/Contents/Resources"
if ! /bin/sh "$resources/prepare-runtime.sh" "$resources/competition"; then
  echo "Competition studio setup failed. Native Cut36 is installed. Retry when online:" >&2
  echo "  /bin/sh \"$resources/prepare-runtime.sh\" \"$resources/competition\"" >&2
fi
if [ "${CUT36_NO_OPEN:-0}" != 1 ]; then open "$app"; fi
