#!/bin/sh
# Build the macOS helper app into bin/macos/NotifierForClaudeCode.app.
# Run on a Mac with Xcode or its command line tools:  sh tools/build_macos_helper.sh
#
# A universal binary (Apple Silicon and Intel), with an ad-hoc signature: no
# Developer ID is needed, because files VS Code unpacks from an extension don't
# get the quarantine flag that makes Gatekeeper check them.
set -eu
cd "$(dirname "$0")/.."

APP=bin/macos/NotifierForClaudeCode.app
VERSION=$(plutil -extract version raw -o - package.json)
BUILD=$(mktemp -d)
trap 'rm -rf "$BUILD"' EXIT

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

for arch in arm64 x86_64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos12" macos/main.swift -o "$BUILD/notifier-helper-$arch"
done
lipo -create "$BUILD/notifier-helper-arm64" "$BUILD/notifier-helper-x86_64" -output "$APP/Contents/MacOS/notifier-helper"

sed "s/__VERSION__/$VERSION/g" macos/Info.plist > "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist" >/dev/null

# The icon, from images/icon-1024.png (rendered from icon.svg by render_icon.py).
ICONSET="$BUILD/AppIcon.iconset"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z "$s" "$s" images/icon-1024.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z "$((s * 2))" "$((s * 2))" images/icon-1024.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

xattr -cr "$APP"
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --strict "$APP"
lipo -archs "$APP/Contents/MacOS/notifier-helper"
echo "$APP $VERSION"
