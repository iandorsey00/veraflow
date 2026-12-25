# Native Desktop library migration rehearsal

The native Mac and Windows previews can import compatible templates and Workspace records from an explicitly selected VeraFlow Desktop version 1 `library.json`. The fictional rehearsal library contains two compatible templates, an email template, two Workspace records, and a Workspace snippet. [Fictional Desktop library](../examples/migration/desktop-library.json)

1. Use **File → Import Desktop Library…** and choose the fictional library. The native client reports two templates, two Workspace records, and one skipped template.
2. Reopen the native client. Choose **File → Open Imported Record…** and select **North Depot shipment** in **Fulfillment / Dispatch workspace**. The reference is `000042`, and the prepared output is `Dispatch 000042 to North Depot.` The form instructions include the original row ID and the dispatch manifest reference.
3. Edit the record and use **Save Copy…** to write a new `.veraflow` file. Reopen the record from the imported library to see the original imported values. The separate form copy contains your edits.
4. Use **File → Roll Back Desktop Import…** to remove the imported library. Reopen the client and confirm that the import is unavailable and existing native recents still open. Check that the original Desktop library matches the fixture and the separately saved form remains readable.

The isolated import retains Workspace table structure, row IDs, values, and external references. Opening an imported row creates an editable native form from that snapshot. Compatible table output expressions continue to render, and a field summary is available when the table has no usable output expression. Template session responses and checks, Desktop preferences, Workspace snippets, and unsupported template features stay in the original library. A template-only import from the previous preview stays readable. Roll it back and import the original library again to include its Workspace records.

Run the native tests using `./apps/macos/test.sh` on macOS and `./apps/windows/build.ps1 -Smoke` on Windows. Desktop remains available while the remaining parity and migration items are verified.
