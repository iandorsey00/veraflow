# Native Desktop library migration rehearsal

The native Mac and Windows previews can import compatible templates, Workspace records, and Workspace snippets from an explicitly selected VeraFlow Desktop version 1 `library.json`. [Fictional Desktop library](../examples/migration/desktop-library.json)

1. Use **File → Import Desktop Library…** and choose the fictional library. The native client reports two templates, two Workspace records, two snippets, and one skipped template.
2. Reopen the native client. Choose **File → Open Imported Record…** and select **North Depot shipment** in **Fulfillment / Dispatch workspace**. The reference is `000042`, and the prepared output is `Dispatch 000042 to North Depot.` The form instructions include the original row ID and the dispatch manifest reference.
3. Edit the record. While the edit is pending, choose **File → Copy Imported Snippet…** and select **Dispatch handoff** in **Fulfillment / Dispatch workspace**. Paste into a plain-text editor and check that `{{reference}}`, the em dash, and the line break are present. Repeat with the unlinked **Gate note**. The record edit is still present.
4. Use **Save Copy…** to write a new `.veraflow` file. Reopen the record from the imported library to see the original imported values. The separate form copy contains your edits.
5. Use **File → Roll Back Desktop Import…** to remove the imported library. Reopen the client and confirm that the imported forms and snippets are unavailable and existing native recents still open. Check that the original Desktop library matches the fixture and the separately saved form remains readable.

The isolated import retains Workspace table structure, row IDs, values, external references, and snippet links. Opening an imported row creates an editable native form from that snapshot. Compatible table output expressions continue to render, and a field summary is available when the table has no usable output expression. Copying a snippet places its literal text on the clipboard. Version 1 template imports and version 2 template and record imports stay readable. Roll back an earlier import and import the original library again to include its snippets. Desktop preferences, template session responses and checks, and unsupported template features remain migration gaps.

Run the native tests using `./apps/macos/test.sh` on macOS and `./apps/windows/build.ps1 -Smoke` on Windows. Desktop remains available while the remaining parity and migration items are verified.
