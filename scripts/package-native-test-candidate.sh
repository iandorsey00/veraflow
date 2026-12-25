#!/usr/bin/env bash
set -euo pipefail

windows_dir="${1:?Expected the Windows build directory}"
mac_archive="${2:?Expected the Intel Mac archive}"
bundle_dir="${3:?Expected a new bundle directory}"
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
revision="$(git -C "$repo_dir" rev-parse HEAD)"

test -f "$windows_dir/VeraFlow.Windows.exe"
windows_image="$(file -b -- "$windows_dir/VeraFlow.Windows.exe")"
if [[ "$windows_image" != 'PE32+ executable'*x86-64* ]]; then
  printf 'Expected a Windows x64 executable, got %s\n' "$windows_image" >&2
  exit 1
fi

mac_app='VeraFlow Swift.app/Contents/MacOS/VeraFlowMac'
unzip -tq "$mac_archive"
inspection_dir="$(mktemp -d)"
trap 'rm -rf -- "$inspection_dir"' EXIT
unzip -p "$mac_archive" "$mac_app" > "$inspection_dir/VeraFlowMac"
mac_image="$(file -b -- "$inspection_dir/VeraFlowMac")"
if [[ "$mac_image" != 'Mach-O 64-bit x86_64 executable'* ]]; then
  printf 'Expected an Intel macOS executable, got %s\n' "$mac_image" >&2
  exit 1
fi

mkdir -- "$bundle_dir"
bundle_dir="$(cd -- "$bundle_dir" && pwd)"
windows_zip='VeraFlow-Native-Windows-x64.zip'
mac_zip='VeraFlow-Native-macOS-Intel.zip'
(cd -- "$windows_dir" && zip -qr "$bundle_dir/$windows_zip" .)
unzip -tq "$bundle_dir/$windows_zip"
cp -- "$mac_archive" "$bundle_dir/$mac_zip"
printf '# VeraFlow native test candidate\n\n[Open the test instructions](docs/native-test-candidate.md).\n' > "$bundle_dir/README.md"
install -Dm644 "$repo_dir/LICENSE" "$bundle_dir/LICENSE"
install -Dm644 "$repo_dir/docs/native-test-candidate.md" "$bundle_dir/docs/native-test-candidate.md"
install -Dm644 "$repo_dir/docs/native-library-migration.md" "$bundle_dir/docs/native-library-migration.md"
install -Dm644 "$repo_dir/docs/signing.md" "$bundle_dir/docs/signing.md"
install -Dm644 "$repo_dir/examples/migration/desktop-library.json" "$bundle_dir/examples/migration/desktop-library.json"
install -Dm644 "$repo_dir/examples/apps/dispatch.app.json" "$bundle_dir/examples/apps/dispatch.app.json"
install -Dm644 "$repo_dir/examples/apps/dispatch.record.json" "$bundle_dir/examples/apps/dispatch.record.json"

(
  cd -- "$bundle_dir"
  printf 'Revision: %s\nWindows: %s\nmacOS: %s\n' "$revision" "$windows_image" "$mac_image" > BUILD.txt
  sha256sum "$windows_zip" "$mac_zip" BUILD.txt README.md LICENSE \
    docs/native-test-candidate.md docs/native-library-migration.md docs/signing.md \
    examples/migration/desktop-library.json examples/apps/dispatch.app.json \
    examples/apps/dispatch.record.json > SHA256SUMS.txt
  sha256sum --check SHA256SUMS.txt
)
