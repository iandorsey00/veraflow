# VeraFlow native test candidate

Open **Native Test Candidate** in GitHub Actions after pushing `codex/native-test-candidate`. Download **VeraFlow-Native-Test-Candidate-…** from the run’s artifacts after the Windows x64 and Intel Mac jobs pass. `BUILD.txt` records the source commit and the detected executable formats. Artifacts are retained for 14 days.

Extract the outer download and verify the two platform ZIPs against `SHA256SUMS.txt` before extracting the one for your platform.

- **Windows x64.** Run `Get-FileHash -Algorithm SHA256 .\VeraFlow-Native-Windows-x64.zip` in PowerShell and compare the result. Extract the complete ZIP and open `VeraFlow.Windows.exe`. This is an unsigned portable preview.
- **Intel Mac.** Run `shasum -a 256 -c SHA256SUMS.txt` in Terminal from the extracted folder. Extract the Mac ZIP and open `VeraFlow Swift.app` from Finder. The ad hoc signed bundle targets macOS 13 or later.
- **Apple Silicon Mac.** The same Actions run can supply **VeraFlow-Native-macOS** separately after its Xcode 27.2 preview job completes. The Intel Mac and Windows download is available independently of that job.

Keep VeraFlow Desktop alongside the preview. Use the included [fictional Desktop library](../examples/migration/desktop-library.json) for the [migration and rollback rehearsal](native-library-migration.md). For App Record interchange, choose **File → Open App Record…**, open the [Dispatch package](../examples/apps/dispatch.app.json) and its [Record](../examples/apps/dispatch.record.json), then select **Outbound dispatch**. Verify the output, edit the destination, save a copy to a new path, and reopen with the same package.

To start a Record from the package, choose **File → New App Record…** and select **Front desk**. Enter a fictional contact and package count, copy the front desk output, and save the Record to a new JSON file. The other native client can reopen it with the included App package.

Hosted acceptance covers the native build and fictional migration and App Record checks. Complete OS clipboard, file association, and physical-machine checks separately. This candidate is distributed through Actions artifacts for testing alongside Desktop.
