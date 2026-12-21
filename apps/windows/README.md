# VeraFlow for Windows

The native Windows preview shares VeraFlow’s source language and record engine with the released Desktop app. The layout follows the Swift app’s file-first workflow. Use the **Recently opened forms** rail or open a file directly, then switch among **Review**, **Output**, and **Guided Entry**. The preview uses system light, dark, and contrast themes.

## Try the preview

Download the x64 ZIP from the [native Windows preview release](https://github.com/iandorsey00/veraflow/releases/tag/windows-native-v0.1.0). Extract the entire ZIP and run **VeraFlow.Windows.exe**. This is an unsigned, self-contained preview for x64 Windows. Keep the files from the ZIP together. An installed copy of VeraFlow Desktop can run alongside it.

- Open `.veraflow`, `.vf`, `.csv`, `.json`, or `.json5` with **Ctrl+O** or by dropping a file into the window. Use **Ctrl+S** to save a prefilled copy.
- Fill and verify a record under **Review**, then select **Copy Output** or press **Ctrl+Enter** to copy the current output. **Preview Output** opens a preview below the fields, with section copying and text exports. Use **Guided Entry** to transfer answers one at a time.
- Use **Tools** to save record JSON, copy a spreadsheet row, or preview an append to CSV. Open a form with linked CSV data to step through its records. Open a snippets file to use its actions.
- Use **Tools → Collect missing information** to export only the selected questions as JSON. Keep the working copy locally. Reopen it to review an incoming collection response or close an open request.
- Find recent forms in the welcome sidebar or through **Open Recent** while a form is open. Entries use the declared title or filename, and show the path on hover. Use **View** to hide the welcome list or clear recents. Preview settings and source mappings are local to `%LOCALAPPDATA%\VeraFlow\WindowsPreview`. Clipboard source text is kept in memory while you review it. Saved copies and exports are plain text.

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
