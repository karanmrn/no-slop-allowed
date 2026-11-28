#!/bin/sh
# Usage: package.sh v0.1.0 /absolute/output/directory
set -eu
tag=${1:?Pass a release tag such as v0.1.0}
output=${2:?Pass an output directory}
case "$tag" in v[0-9]*) ;; *) exit 2 ;; esac
case "$tag" in *[!A-Za-z0-9._-]*) exit 2 ;; esac
desktop=$(cd "$(dirname "$0")/.." && pwd)
root=$(dirname "$desktop")
mkdir -p "$output"
output=$(cd "$output" && pwd)
scratch=${CUT36_BUILD_DIR:-"$desktop/.build/distribution"}
build() {
  swift build --package-path "$desktop" --configuration release --arch arm64 --arch x86_64 --scratch-path "$scratch" "$@"
}
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
app="$stage/Cut36.app"
resources="$app/Contents/Resources"
ref=${CUT36_HARNESS_REF:?Set CUT36_HARNESS_REF to an approved full commit SHA on harness main}
case "$ref" in *[!0-9a-f]*|'') exit 2 ;; esac
[ "${#ref}" = 40 ] || exit 2
git init -q --bare "$stage/source"
git -C "$stage/source" fetch --quiet https://github.com/karanmrn/no-slop-allowed.git refs/heads/main
git -C "$stage/source" merge-base --is-ancestor "$ref" FETCH_HEAD
set --
while IFS= read -r file; do set -- "$@" "$file"; done < "$desktop/distribution/scout-files.txt"
git -C "$stage/source" archive -o "$stage/runtime.tar" "$ref" -- studio.py run.py requirements.txt \
  'cut36/*.py' cut36/discovery_catalogue.json 'briefs/*.md' \
  studio_web "$@"
mkdir -p "$resources/competition"
tar -xf "$stage/runtime.tar" -C "$resources/competition"
echo "$ref" > "$resources/competition/REVISION"
cp "$desktop/distribution/prepare-runtime.sh" "$resources/"
build
bin=$(build --show-bin-path)
mkdir -p "$app/Contents/MacOS" "$resources/checkout/references"
cp "$desktop/distribution/Cut36.icns" "$resources/"
cp "$bin/Cut36" "$app/Contents/MacOS/"
architectures=" $(lipo -archs "$app/Contents/MacOS/Cut36") "
for required in arm64 x86_64; do
  case "$architectures" in *" $required "*) ;; *) echo "Missing $required build slice" >&2; exit 1 ;; esac
done
ditto "$bin/Cut36_Cut36.bundle" "$resources/Cut36_Cut36.bundle"
cp "$root/references/reel-data.json" "$resources/checkout/references/"
ditto "$root/references/reels" "$resources/checkout/references/reels"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>studio.cut36.desktop</string>
<key>CFBundleIconFile</key><string>Cut36.icns</string>
<key>CFBundleName</key><string>Cut36</string>
<key>CFBundleExecutable</key><string>Cut36</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${tag#v}</string>
<key>CFBundleVersion</key><string>${CUT36_BUILD_NUMBER:-1}</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSLocalNetworkUsageDescription</key><string>Connect your phone to the Cut36 studio running on this Mac.</string>
</dict></plist>
PLIST
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$app" "$output/Cut36-macOS.zip"
mkdir "$stage/disk"
ditto "$app" "$stage/disk/Cut36.app"
ln -s /Applications "$stage/disk/Applications"
hdiutil create -ov -fs HFS+ -format UDZO -volname Cut36 -srcfolder "$stage/disk" "$output/Cut36-macOS.dmg"
hdiutil verify "$output/Cut36-macOS.dmg"
digest=$(shasum -a 256 "$output/Cut36-macOS.zip" | cut -d ' ' -f 1)
sed -e "s/@RELEASE_TAG@/$tag/g" -e "s/@ZIP_SHA256@/$digest/g" "$desktop/distribution/install.sh" > "$output/install.sh"
(cd "$output" && shasum -a 256 Cut36-macOS.zip Cut36-macOS.dmg install.sh > SHA256SUMS)
