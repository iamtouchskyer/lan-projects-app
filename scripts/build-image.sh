#!/bin/sh
set -eu

version=$(node -p "require('./package.json').version")
base="$PWD/dist"
app="$base/LAN Projects-darwin-arm64/LAN Projects.app"
image="$base/LAN-Projects-$version-macos-arm64.dmg"
temp=$(mktemp -d "${TMPDIR:-/tmp}/lan-projects-image.XXXXXX")
trap 'rm -rf -- "$temp"' EXIT

mkdir "$temp/volume"
ditto "$app" "$temp/volume/LAN Projects.app"
ln -s /Applications "$temp/volume/Applications"
candidate="$temp/LAN Projects.dmg"
hdiutil create -quiet -fs HFS+ -format UDZO -volname "LAN Projects" -srcfolder "$temp/volume" "$candidate"

if [ -n "${LAN_SIGN_IDENTITY:-}" ]; then
  codesign --force --timestamp --sign "$LAN_SIGN_IDENTITY" "$candidate"
fi
if [ -n "${LAN_NOTARY_PROFILE:-}" ]; then
  xcrun notarytool submit "$candidate" --keychain-profile "$LAN_NOTARY_PROFILE" --wait
  xcrun stapler staple "$candidate"
  xcrun stapler validate "$candidate"
fi
hdiutil verify -quiet "$candidate"
mv -f "$candidate" "$image"
printf '%s\n' "$image"
