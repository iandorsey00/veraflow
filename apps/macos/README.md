# VeraFlow Swift for macOS

See [Offline Assistance](../../docs/assistance.md) for the fictional lamp App Record demo.

## Managed Apps

Choose **Open App Package…** once to add a managed App to the launcher. Opening its tile shows the package's Home Workspace. Start or open a Record from the App, and move between its Workspaces with the same Record. Edits and unfinished drafts are saved in VeraFlow's private preview storage. On relaunch, the last App opens at Home and its records are available under Recent records and the configured Workspace lists.

Use **Import Record…** on App Home, in a Workspace list, or in the **File** menu to import a Record JSON exported from the same App. VeraFlow opens the imported Record in a compatible Workspace. Use **Export Record…** on a Record to create the portable file. Use **Forms & files** for the ordinary form editor, legacy App Record files, and fictional Desktop migration. App Home shows the installed package version. A compatible package update preserves managed Record IDs and drafts and can add outputs using existing fields. VeraFlow rejects an incompatible update before writing changes.

Apps can opt in to automatic managed Record references with a root `recordReference` package setting such as `{"prefix":"TASK","minimumWidth":6}`. The store places its random eight-character namespace between the App prefix and its atomically allocated sequence. For example, `TASK-7K3X9P2W-000001` can display as `TASK-000001` when that abbreviation is unique. The full reference travels with portable Record copies. The store reserves assigned references after deletion and rejects a copy whose reference belongs to a different Record ID.

When a backup could have rolled back the counter while preserving filesystem metadata, choose **File → Start New Record Reference Namespace…** before creating Records. VeraFlow confirms the new namespace and uses it for future Records. Standard copied directories and stale archives detected by the store already rotate automatically.

A Workspace can use its existing `titleField` for an external identifier. A blank value shows the generated reference. When the title field is filled, the full reference stays visible. Search accepts the full reference, its abbreviation, or the external identifier. Local render Actions can declare `requires` for fields that need values and `requiresChecked` for fields that must be checked. Numbered templates can use `{{@record_reference}}` in their output.

A new Record appears in the library after its first meaningful edit. Numbered Records reserve a reference when opened, so leaving an empty draft can leave a gap in the sequence. Export filenames use the external identifier or full reference followed by the UTC export timestamp.

A Workspace can name optional single-line text fields and dropdowns under `libraryDefaults`. When the library starts a new Record, it applies configured defaults to visible fields in the order listed by the Workspace. A configured default can also fill a blank field when a Record edit makes it visible. Each Record can override its defaults independently. Long dropdowns offer inline search by choice label or ID.

The native preview uses the VeraData control styles for file-based forms. Open a form from Finder or the file picker. Find previous forms on the welcome screen or in **Open Recent** while a form is open. In **Review**, type directly into the fields and move between them with Tab and Shift-Tab. Use the arrow keys on a focused choice field, or open its menu with the pointer. Use the checkmark beside an answer for independent verification. **Guided Entry** presents the answers in destination order. Save responses and verification to a new prefilled form with **Save Copy…**.

SwiftUI draws the app. A bundled JavaScriptCore engine uses VeraFlow's shared TypeScript parser, record handling, verification and Guided Entry rules. The recent list stores file paths and declared titles locally. Forms without a cached title use the filename until they are reopened. Saving a copy writes the working record on request.

## Build and run

The app targets macOS 13 or later. Preview CI builds and tests with Xcode 27.2 and the macOS 27.2 SDK. To match CI locally, use a Mac that can run Xcode 27.2, select that toolchain, and install Node.js 24. The build checks the SDK and deployment target recorded in the executable. The native tests use Swift Testing to exercise the bundled engine in JavaScriptCore. From the repository root:

```sh
npm ci
./apps/macos/test.sh
./apps/macos/build.sh
open "apps/macos/.build/VeraFlow Swift.app"
```

The package runner builds the shared engine and assembles an ad hoc signed application under the Swift package build directory. The preview uses its own bundle identifier and registers as an alternate editor for `.vf` and `.veraflow` files.

The native dispatch test can use a CLI-created seed and preserve the App Record it saves for independent CLI verification. Set `VERAFLOW_DISPATCH_INPUT` to the seed Record's absolute path and `VERAFLOW_DISPATCH_OUTPUT` to a new `.json` file in an existing directory before running `./apps/macos/test.sh`. The test saves six packages, rejects a second save to the same path, and reopens the saved Record in Front desk.

## Prepare and save an output

Select the named output for the current step. In **Review**, choose **Preview Output** to open a pane beside the fields in a wide window or below them in a narrow window. It shows your answers as you type and highlights missing required values as placeholders. Copying individual sections, exporting text, and using **Copy Output** (Command-Return) require the form to pass its checks. The **Output** tab also shows the preview in a dedicated view.

Copy a section on its own, or choose **Copy Entire Output** to join sections with the form's configured separator. Under **Save Output…**, choose **Save Output as Text…** for standard UTF-8 text or **Save for iPhone…** for UTF-8 text with a label on every nonempty section, including single-section outputs. Transfer the file through AirDrop or a private folder you can access on your phone.

## Create or open an App Record

Choose **File → Open App Record…** and select the App package JSON and its matching Record JSON in order. If more than one Workspace can open the Record, choose the one you need. The Workspace name appears above Review. Output preview, copying, and Guided Entry use the outputs available in that Workspace and step. **Save Copy…** creates a separate Record JSON with the same Record ID and definition. Reopen it with the same App package.

Choose **File → New App Record…** with the App package alone to start a blank Record in a Workspace. Fill its fields and use **Save Copy…** to write the new Record. Open that JSON with the same App package on macOS, Windows, or the CLI.

1. With the fictional [dispatch App](../../examples/apps/dispatch.app.json) and [dispatch Record](../../examples/apps/dispatch.record.json), open **Outbound dispatch**. Under **Preview Output**, check for `Dispatch 000184 to North Depot for 林晓 / Alex Lin`.
2. Change **destination** to `South Depot`, save a copy to a new path, and open it again with the same App package. Confirm that the edited value persists and the original still shows **North Depot**.
3. Reopen the copy in **Front desk** and check that **Preview Output** offers the front desk copy. Cancel a new file selection and check that the current Record stays open.

## Import Desktop templates and records

Choose **File → Import Desktop Library…** and select the Desktop library JSON. The fictional fixture has ten compatible templates, including **Exact-match note**, the **Dispatch routing** dropdown, the **Dispatch priority** radio group, the **Dispatch seal** checkbox, the **Dispatch alert** switch, and the **Dispatch weight** number fields, plus two Workspace records, two snippets, and two appearance preferences. The preview stores its import in a private file in its own Application Support folder. [Fictional Desktop library](../../examples/migration/desktop-library.json)

Choose **File → Open Imported Template…**, then **Packing slip**. Enter `000184` and `North Depot` to prepare `Pack 000184 for North Depot.` Use **Save Copy…** to keep a working form as its own file. The import stays available when the preview restarts.

Choose **File → Open Imported Record…** and select **North Depot shipment**. Check the **Dispatch manifest** reference and prepare `Dispatch 000042 to North Depot.` Edit the destination and use **Save Copy…** to write a separate form.

Choose **File → Open Imported Template… → Dispatch email**, enter and verify `000042`, and prepare the ordered email draft in **Output**. Copy the full draft or save it as text. **Save Copy…** keeps an editable form. Rollback removes the import and restores native appearance settings. The current form and separate saved copies remain usable. [Migration rehearsal](../../docs/native-library-migration.md)

## Review the native workflow

1. Open `examples/source/guided-entry/renter-prepared.vf` with **Open Form…**. Confirm that **Open Recent** shows the form title and that the fields show their existing verification. The renter data is fictional.
2. Edit the name and press Tab to move to the email field. Use Shift-Tab to go back. Open **Guided Entry** and confirm that the edited name requires verification. In **Review**, compare the name with a deliberately different value, then with the independently confirmed value.
3. In **Guided Entry**, copy and advance through the first three answers. Paste into a local text editor to check Unicode and leading zeros. Confirm that Lease duration and the contact checkpoint present manual instructions. Check Command-Return, keyboard traversal and dark mode.
4. **Save Copy…** to a new filename. Close the form and reopen the copy from the sidebar. Confirm that the updated answer and its successful verification persist. Open the original and confirm its existing answers are still there.
5. Open `examples/source/housing-application.vf` to check step navigation. Use the system's Simplified Chinese app language to review the localized controls.
6. Reopen the fictional renter form and choose **Preview Output** from **Review**. Check that the first sections are Full name, Phone, and Email. Clear the name and check for the highlighted `{{name}}` placeholder. Type a fictional name, confirm it appears as you type, then verify it. Copy one section and then the entire output into a local text editor. Save both text formats. In `examples/source/mobile-workshop.vf`, prepare the on-site equipment output and check that its iPhone export includes the label **Borrow a laptop?**.

CSV and append workflows, snippet collections, browser automation, and the legacy library remain available in VeraFlow Desktop. The native preview handles file-based forms, App Records, and manual Guided Entry.
