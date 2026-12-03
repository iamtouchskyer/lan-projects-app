#!/bin/sh
set -eu

electron-packager . 'LAN Projects' --platform=darwin --arch=arm64 --out=dist \
  --icon=assets/icon.icns --app-bundle-id=local.lan-projects.desktop \
  --ignore='^/dist' --ignore='^/test' --ignore='^/design' --no-asar --overwrite

app="$PWD/dist/LAN Projects-darwin-arm64/LAN Projects.app"
cmp assets/icon.icns "$app/Contents/Resources/electron.icns"
test -f "$app/Contents/Resources/app/vendor/lan-project/scripts/lan_import.py"
test -f "$app/Contents/Resources/app/node_modules/zod/package.json"
/usr/libexec/PlistBuddy -c 'Add :NSLocalNetworkUsageDescription string 连接局域网主机以访问项目工作区和共享资料。' "$app/Contents/Info.plist"
if [ -n "${LAN_SIGN_IDENTITY:-}" ]; then
  node --input-type=module -e '
    import { sign } from "@electron/osx-sign";
    await sign({
      app: process.argv[1], identity: process.env.LAN_SIGN_IDENTITY, platform: "darwin",
      ignore: [file => file.endsWith(".pak")],
    });
  ' "$app"
else
  codesign --force --deep --sign - "$app"
fi
codesign --verify --deep --strict "$app"
