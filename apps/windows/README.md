# VeraFlow for Windows

The native Windows preview shares VeraFlow’s source language and record engine with the released Desktop app. Open a form directly or use **Open Recent**, then switch among **Review**, **Output**, and **Guided Entry**. The preview uses system light, dark, and contrast themes.

## Try the preview

Download **VeraFlow-Native-Windows-x64** from the latest successful [native Windows branch build](https://github.com/iandorsey00/veraflow/actions/workflows/native-windows.yml?query=branch%3Acodex%2Fwindows-native) to try the layout described here. Extract the entire ZIP and run **VeraFlow.Windows.exe**. This is an unsigned, self-contained preview for x64 Windows. Keep the files from the ZIP together. An installed copy of VeraFlow Desktop can run alongside it. [Published v0.1.0 preview](https://github.com/iandorsey00/veraflow/releases/tag/windows-native-v0.1.0)

- Open `.veraflow`, `.vf`, `.csv`, `.json`, or `.json5` with **Ctrl+O** or by dropping a file into the window. Use **Ctrl+S** to save a prefilled copy.
- Fill and verify a record under **Review**. The preview pane appears beside the fields in a wide window and opens below them with **Show Preview** in a narrow window. It highlights placeholders for missing required answers and refreshes when you finish editing a field. Once the output passes verification, use **Copy Output** or **Ctrl+Enter** to copy it, or use the preview to copy sections and export text. **Guided Entry** transfers answers one at a time.
- Use **Tools** to save record JSON, copy a spreadsheet row, or preview an append to CSV. Open a form with linked CSV data to step through its records. Open a snippets file to use its actions.
- Use **Tools → Collect missing information** to export only the selected questions as JSON. Keep the working copy locally. Reopen it to review an incoming collection response or close an open request.
- **Open Recent** opens a popup from the welcome screen or an open form. Entries use the declared title or filename, and show the path on hover. Use **View → Clear recent forms…** to clear recents. Preview settings and source mappings are local to `%LOCALAPPDATA%\VeraFlow\WindowsPreview`. Clipboard source text is kept in memory while you review it. Saved copies and exports are plain text.
- Use **Help → About VeraFlow…** to check the preview version and build ID.

### Test source extraction

1. Open [the synthetic troubleshooting form](../../examples/source/profiles/troubleshooting-demo.veraflow), then choose **Extract from source…** or press **Ctrl+Shift+E**.
2. Import [the MAXHUB Sales Model profile](../../examples/source/profiles/maxhub-access-order-detail-sales-model.vfsp). Map `serial_number` to **Serial number** and `sales_model` to **Model number**. Save the mapping.
3. Open [the synthetic ticket page](../../examples/source/profiles/access-order-detail-demo.html) in a browser and copy the heading and table. Paste into the empty source box, or select all in the box before replacing the paste. Check for `text/html` in the clipboard formats and verify the record picker shows two rows.
4. Select **DEMO-01** and review the proposed `001234` and `SALES-01`. Apply them. **DEMO-02** leaves the serial unresolved and proposes `SALES-02`. Fill **Issue** manually from the expanded **Problem description** when it provides a usable description.
5. Close and reopen the form. Check that the same profile and mapping are offered. Repeat with [the text records profile](../../examples/source/profiles/device-summary.vfsp) and [its sample](../../examples/source/profiles/device-summary-demo.txt) to test extraction when empty lines carry meaning.

On a ThinkPad, also check focus using Tab, Windows contrast and dark themes, and pasting into the destination app. Use synthetic data when sharing a test failure.

### Current scope

The released VeraFlow Desktop app handles PDF work, destination setup, the hosted answer collection flow, the saved template library, and global keyboard and tray actions. Use **File → Open in VeraFlow Desktop…** to hand off an on-disk form. Save a copy before handing off a record that has pending edits.

## Build from source

From the repository root on Windows, with Node.js 24, the .NET 10 SDK, and PowerShell:

```powershell
npm ci
./apps/windows/build.ps1 -Smoke
```

The app is published to `apps\windows\.build\win-x64`. Use `-Runtime win-arm64` for a Windows on Arm package. Run `-Smoke` on a machine matching the selected architecture.
