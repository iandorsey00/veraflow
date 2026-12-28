# VeraFlow CLI preview

VeraFlow CLI is a portable executable for inspecting and validating forms, extracting labeled text, prefilling records, rendering outputs, and working with CSV and collection exchanges. It includes its own Node.js runtime and runs without a VeraFlow checkout or desktop app.

## Download and run

Choose your platform in a successful [Standalone CLI build](https://github.com/iandorsey00/veraflow/actions/workflows/standalone-cli.yml). Open its Artifacts list, then extract the downloaded artifact and the platform archive inside it. The artifact includes a SHA-256 checksum for the platform archive.

| Platform            | Build                | Command from the extracted folder     |
| ------------------- | -------------------- | ------------------------------------- |
| Windows x64         | `windows-x64.zip`    | `./veraflow.exe --help` in PowerShell |
| macOS Apple silicon | `macos-arm64.tar.gz` | `./veraflow --help`                   |
| macOS Intel         | `macos-x64.tar.gz`   | `./veraflow --help`                   |
| Linux x64           | `linux-x64.tar.gz`   | `./veraflow --help`                   |
| Linux ARM64         | `linux-arm64.tar.gz` | `./veraflow --help`                   |

The macOS executable is ad hoc signed for preview testing. The Windows executable is unsigned. Linux packages use glibc.

```sh
./veraflow inspect dispatch-report.vf
./veraflow validate dispatch-report.vf --record dispatch-record.json5
./veraflow render dispatch-record.json5 dispatch-report.vf --format json
```

Use the supplied [dispatch form and example record](https://github.com/iandorsey00/veraflow/tree/main/examples/source) to try the commands. The Windows equivalents use `./veraflow.exe`. Use `--help --json` for the packaged command list and `--json-errors` for a structured diagnostic on stderr.

The [source CLI](https://github.com/iandorsey00/veraflow/blob/main/docs/cli.md) also includes PDF and workflow commands, which rely on their own tools and setup. Verification follows the form’s rules in both distributions.

## Mac and ThinkPad acceptance

Keep [VeraFlow Desktop](https://github.com/iandorsey00/veraflow/releases/tag/v0.36.0) installed while testing the replacement workflows on both machines.

1. Run the packaged CLI from a folder outside the repository. Check `--version` and render the dispatch example, then repeat with a saved copy of one of your own forms.
2. Open a known form in the native app, review the record, and verify that copying the output and reopening a prefilled copy work. Compare the CLI render with the app output using the same saved answers.
3. On Windows, test the fictional service desk source profile and its field mapping in the native app. On the Mac, check the forms and output workflows you use. Keep any real ticket data on the device.
4. Record which specialized workflows still use Desktop, including PDF or saved templates. Confirm the app and data migration path on both devices before retiring Desktop.

## Build from source

Use the Node.js version pinned in [package.json](package.json) and the official runtime distribution, which provides the bundled runtime license.

```sh
npm ci
node scripts/build-cli-preview.mjs
node scripts/test-cli-preview.mjs apps/cli/.build/package/veraflow
```

On Windows, use `veraflow.exe` in the smoke command. Build on the target platform and architecture. The smoke test runs the copied executable with an empty PATH in a temporary directory and exercises Unicode paths, stdin, CSV, saving and reopening a form, and the verification gate.
