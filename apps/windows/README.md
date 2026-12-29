# VeraFlow for Windows

The native Windows preview shares VeraFlow’s source language and record engine with the released Desktop app. Open a form directly or use **Open Recent**, then switch among **Review**, **Output**, and **Guided Entry**. The preview uses system light, dark, and contrast themes.

## Manage apps

In **Apps → Add App…**, choose a trusted local App package. VeraFlow checks the package and remembers its location for this Windows account. Keep the file in place. Choose the app in **Apps** to create a record, open one, or **Remove from VeraFlow**. Removing a shortcut leaves the package and saved records on disk.

## Try the preview

Build this checkout to try App Records. The earlier unsigned x64 preview is available on GitHub. Extract the entire preview ZIP and run **VeraFlow.Windows.exe**. Keep the application files together. An installed copy of VeraFlow Desktop can run alongside the preview. [Build from source](#build-from-source) · [Published v0.1.0 preview](https://github.com/iandorsey00/veraflow/releases/tag/windows-native-v0.1.0)

- Open `.veraflow`, `.vf`, `.csv`, `.json`, or `.json5` with **Ctrl+O** or by dropping a file into the window. Use **Ctrl+S** to save a prefilled copy.
- Fill and verify a record under **Review**. The preview pane appears beside the fields in a wide window and opens below them with **Show Preview** in a narrow window. It highlights placeholders for missing required answers and refreshes when you finish editing a field. Once the output passes verification, use **Copy Output** or **Ctrl+Enter** to copy it, or use the preview to copy sections and export text. **Guided Entry** transfers answers one at a time.
- Use **Tools** to save record JSON, copy a spreadsheet row, or preview an append to CSV. Open a form with linked CSV data to step through its records. Open a snippets file to use its actions.
- Use **Tools → Collect missing information** to export only the selected questions as JSON. Keep the working copy locally. Reopen it to review an incoming collection response or close an open request.
- **Open Recent** opens a popup from the welcome screen or an open form. Entries use the declared title or filename, and show the path on hover. Use **View → Clear recent forms…** to clear recents. Preview settings and source mappings are local to `%LOCALAPPDATA%\VeraFlow\WindowsPreview`. Clipboard source text is kept in memory while you review it. Saved copies and exports are plain text.
- Use **Help → About VeraFlow…** to check the preview version and build ID.

### Create or review an App Record

Choose **File → New App Record…** with an App package to start a blank Record in a Workspace. Fill its fields and use **Save Copy…** to write its JSON. Reopen that copy with the same App package on Windows, macOS, or the CLI.

1. Choose **File → Open App Record…**. Select the [fictional Dispatch App package](../../examples/apps/dispatch.app.json), then its [matching Record](../../examples/apps/dispatch.record.json). Select **Front desk** or **Outbound dispatch** when prompted. A Record with one eligible workspace opens there automatically.
2. Review or edit the fields. **Preview**, **Copy Output**, and **Guided Entry** use the selected workspace’s output. The **Front desk** output contains the package count and contact. The **Outbound dispatch** output also includes the reference and destination.
3. Choose **Save Copy…** and use a new JSON filename. To reopen the copy, choose **Open App Record…**, select the same App package, and choose the saved file. The copy keeps the existing Record ID and App binding.

The App Record workflow supports local review and text rendering. Use an ordinary form for the separate CSV and collection tools described above.

### Import Desktop templates and records

1. Quit VeraFlow Desktop and make a private copy of its `%APPDATA%\com.veraflow.desktop\library.json`. In VeraFlow for Windows, choose **File → Import Desktop Library…** and select that copy. The import reports the number of imported templates, imported Workspace records, and skipped templates. For a fictional trial, use the [sample Desktop library](../../examples/migration/desktop-library.json).
2. Choose **File → Open Imported Template…** to start a blank form or prepare an email draft. For the fictional **Dispatch email**, enter and verify `000042`, then use **Prepare Output** to copy or export the ordered headers and body. Use **File → Open Imported Record…** to open a prefilled Workspace row. **Save Copy…** keeps an editable `.veraflow` file for either workflow.
3. Choose **File → Roll Back Desktop Import…** and confirm to remove the private import and restore native appearance settings. Open working forms and separate saved copies stay available. [Migration rehearsal](../../docs/native-library-migration.md)

### Test source extraction

1. Open [the synthetic troubleshooting form](../../examples/source/profiles/troubleshooting-demo.veraflow), then choose **Extract from source…** or press **Ctrl+Shift+E**.
2. Import [the fictional catalog model profile](../../examples/source/profiles/service-cases-catalog-model.vfsp). Map `serial_number` to **Serial number** and `catalog_model` to **Model number**. Save the mapping.
3. Open [the fictional service cases page](../../examples/source/profiles/service-cases-demo.html) in a browser and copy the heading and table. Paste into the empty source box, or select all in the box before replacing the paste. Check for `text/html` in the clipboard formats and verify the record picker shows two rows.
4. Select **DEMO-01** and review the proposed `001234` and `CATALOG-01`. Apply them. **DEMO-02** leaves the serial unresolved and proposes `CATALOG-02`. Fill **Issue** from the reported fault after reviewing the source.
5. Close and reopen the form. Check that the same profile and mapping are offered. Repeat with [the text records profile](../../examples/source/profiles/device-summary.vfsp) and [its sample](../../examples/source/profiles/device-summary-demo.txt) to test extraction when empty lines carry meaning.

On a ThinkPad, also check focus using Tab, Windows contrast and dark themes, and pasting into the destination app. Use synthetic data when sharing a test failure.

### Current scope

The released VeraFlow Desktop app handles PDF work, destination setup, the hosted answer collection flow, template library editing, and global keyboard and tray actions. Use **File → Open in VeraFlow Desktop…** to hand off an on-disk form. Save a copy before handing off an ordinary form with pending edits.

## Build from source

From the repository root on Windows, with Node.js 24, the .NET 10 SDK, and PowerShell:

```powershell
npm ci
./apps/windows/build.ps1 -Smoke
```

The app is published to `apps\windows\.build\win-x64`. Use `-Runtime win-arm64` for a Windows on Arm package. Run `-Smoke` on a machine matching the selected architecture.

Set `VERAFLOW_DISPATCH_INPUT` to the absolute path of a fictional CLI-created Dispatch Record with the reference, contact, destination, and package count filled in. Set `VERAFLOW_DISPATCH_OUTPUT` to the absolute path of a new `.json` file to retain the copy made by the Windows Save Copy button for CLI verification. Without these variables, the smoke test uses the checked-in Dispatch Record and saves its copy in a temporary directory.
