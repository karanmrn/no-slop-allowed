#!/bin/sh
set -eu
desktop=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
root=$(dirname "$desktop")
swift build --package-path "$desktop"
bin=$(swift build --package-path "$desktop" --show-bin-path)
app="$desktop/.build/Cut36.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$desktop/distribution/Cut36.icns" "$app/Contents/Resources/"
cp "$bin/Cut36" "$app/Contents/MacOS/Cut36"
cp -R "$bin/Cut36_Cut36.bundle" "$app/Contents/Resources/"
ln -sfn "$root" "$app/Contents/Resources/checkout"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>studio.cut36.desktop</string>
<key>CFBundleIconFile</key><string>Cut36.icns</string>
<key>CFBundleName</key><string>Cut36</string>
<key>CFBundleExecutable</key><string>Cut36</string>
<key>NSLocalNetworkUsageDescription</key><string>Connect your phone to the Cut36 studio running on this Mac.</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST
open --env "CUT36_ROOT=$root" "$app"
