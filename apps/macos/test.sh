#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'The JavaScriptCore test requires macOS.' >&2
  exit 1
fi

package_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "$package_dir/../.." && pwd)"
engine_dir="$package_dir/.build/engine"
cd "$repo_dir"
node scripts/build-macos-engine.mjs "$engine_dir"

swift_bin="$(command -v swift)"
if [[ "$swift_bin" == /usr/bin/swift ]]; then
  swift_bin="$(xcrun --find swift)"
fi
testing_plugin="$(dirname -- "$swift_bin")/../lib/swift/host/plugins/testing/libTestingMacros.dylib"
test_options=(--disable-xctest)
if [[ -f "$testing_plugin" ]]; then
  test_options+=(-Xswiftc -load-plugin-library -Xswiftc "$testing_plugin")
fi
VERAFLOW_MACOS_ENGINE="$engine_dir/VeraFlowNative.js" \
  VERAFLOW_MACOS_FIXTURE="$repo_dir/examples/source/guided-entry/renter-prepared.vf" \
  VERAFLOW_MACOS_STAGED_FIXTURE="$repo_dir/examples/source/housing-application.vf" \
  VERAFLOW_MACOS_APP="$repo_dir/examples/apps/dispatch.app.json" \
  VERAFLOW_MACOS_APP_RECORD="${VERAFLOW_DISPATCH_INPUT:-$repo_dir/examples/apps/dispatch.record.json}" \
  VERAFLOW_MACOS_DESKTOP_LIBRARY="$repo_dir/examples/migration/desktop-library.json" \
  swift test "${test_options[@]}" --package-path "$package_dir" "$@"
