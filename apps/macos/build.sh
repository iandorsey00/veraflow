#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'VeraFlow Swift requires macOS and the Swift toolchain.' >&2
  exit 1
fi

package_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "$package_dir/../.." && pwd)"
app_dir="$package_dir/.build/VeraFlow Swift.app"
engine_dir="$package_dir/.build/engine"

# Keep the SDK used for native controls separate from the deployment target.
sdk_path="$(xcrun --sdk macosx --show-sdk-path)"
sdk_version="$(xcrun --sdk macosx --show-sdk-version)"
minimum_os="$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$package_dir/Info.plist")"
export SDKROOT="$sdk_path"
sdk_flags=(
  -Xswiftc -sdk -Xswiftc "$sdk_path"
  -Xlinker -platform_version -Xlinker macos -Xlinker "$minimum_os" -Xlinker "$sdk_version"
)

cd "$repo_dir"
node scripts/build-macos-engine.mjs "$engine_dir"
swift build --package-path "$package_dir" --configuration release "${sdk_flags[@]}"
bin_dir="$(swift build --package-path "$package_dir" --configuration release "${sdk_flags[@]}" --show-bin-path)"
if ! xcrun vtool -show-build "$bin_dir/VeraFlowMac" | awk -v sdk="$sdk_version" -v minimum="$minimum_os" '
  $1 == "sdk" { sdks++; if ($2 != sdk) mismatch = 1 }
  $1 == "minos" { targets++; if ($2 != minimum) mismatch = 1 }
  END { exit (mismatch || !sdks || sdks != targets) }
'; then
  printf 'VeraFlow Swift must report macOS SDK %s and deployment target %s.\n' "$sdk_version" "$minimum_os" >&2
  exit 1
fi

mkdir -p "$app_dir/Contents/MacOS" "$app_dir/Contents/Resources"
install -m 755 "$bin_dir/VeraFlowMac" "$app_dir/Contents/MacOS/VeraFlowMac"
install -m 644 "$package_dir/Info.plist" "$app_dir/Contents/Info.plist"
install -m 644 "$repo_dir/src-tauri/icons/icon.icns" "$app_dir/Contents/Resources/VeraFlow.icns"
install -m 644 "$engine_dir/VeraFlowNative.js" "$app_dir/Contents/Resources/VeraFlowNative.js"
install -m 644 "$repo_dir/LICENSE" "$app_dir/Contents/Resources/LICENSE"
cp -R "$package_dir/Resources/zh-Hans.lproj" "$app_dir/Contents/Resources/"
rm -f "$app_dir/Contents/MacOS/veraflow-ticket-broker" "$app_dir/Contents/MacOS/veraflow-ticket-host"
if [[ "${VERAFLOW_BUILD_TICKET_BRIDGE:-0}" == 1 ]]; then
  ticket_build_dir="$package_dir/.build/ticket-bridge"
  cargo build --locked --release --bins --manifest-path "$package_dir/ticket-bridge/Cargo.toml" \
    --target-dir "$ticket_build_dir"
  for helper in veraflow-ticket-broker veraflow-ticket-host; do
    install -m 755 "$ticket_build_dir/release/$helper" "$app_dir/Contents/MacOS/$helper"
    codesign --force --sign - "$app_dir/Contents/MacOS/$helper"
  done
fi
plutil -lint "$app_dir/Contents/Info.plist" "$app_dir/Contents/Resources/zh-Hans.lproj/Localizable.strings"
codesign --force --sign - "$app_dir"
printf '%s\n' "$app_dir"
