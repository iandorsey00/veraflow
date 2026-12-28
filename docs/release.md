# Release and rollback

VeraFlow 0.37.0 uses native Mac and Windows packages. Verify each package against SHA256SUMS.txt before extracting. Preserve your old installation and library until you verify your files. Keep the CLI at the same source tag and use Node.js 24 with npm ci. Workflow automation remains available in the CLI.

## Desktop archive

The older procedures below are retained for historical reference. The retired Desktop publisher is archived and its last updater feed is unchanged.

## 0.36.0 source-profiles acceptance

Use the isolated [test builds](windows-testing.md). Run the synthetic table and text-record tests, then reopen a form and verify that its last-used profile and field mapping return. Confirm that external candidate import and ordinary labeled text still reach review. Check the installed icon in the macOS Finder and Dock and in the Windows taskbar and installer. Keep any real source text and acceptance evidence out of the repository.

To roll back before promotion, keep the current updater feed on the previous desktop build. For an installed copy, quit VeraFlow and reinstall the [0.35.0 preview](https://github.com/iandorsey00/veraflow/releases/tag/v0.35.0). Save in-progress forms before replacing the app.

## 0.35.0 operational readiness and staged exports

Test the [fictional staged handoff](mobile-guided-entry.md) with a packaged Desktop app. Confirm that required checks block preparation, then save one labeled stage and copy values on the phone. Use the [operating guide](workflow-operations.md) to verify the source CLI and a local workflow worker. A live provider check requires authorization.

For rollback, stop the worker and keep a private backup of its workspace and outstanding form associations. Use the [0.34.0 release](https://github.com/iandorsey00/veraflow/releases/tag/v0.34.0) for the previous Desktop and CLI behavior. Save any needed text sheets separately before downgrading.

## 0.26.1 macOS package integrity

Tauri applies the macOS ad hoc identity (`-`) to the complete app bundle before creating updater artifacts. The release job checks the bundle before ZIP creation and checks fresh extractions of the ZIP and updater tarball on both Mac targets. Keep the updater signature checks and authenticated version requirement as separate gates. Use 0.26.1 or later to replace the damaged 0.26.0 Mac application.

## 0.26.0 selective collection and reviewed records

Full release cycle for new JSON exchange formats and private working-record persistence. On packaged Windows and macOS, follow the [fictional employment walkthrough](record-interoperability.md). Export a minimal request, close and reopen the working record, review a response, and check that a repeated import leaves the saved values alone. Inspect the approved JSON before sending it to the local demo adapter.

Before rolling back to [0.25.1](https://github.com/iandorsey00/veraflow/releases/tag/v0.25.1), keep the latest private prefilled form and any outstanding requests separately. Export the reusable form definition and flat record for use in 0.25.1. Resume outstanding collections from their saved copies in 0.26.0 or later.

## 0.25.1 desktop appearance

Proportional release cycle for desktop styling, icon assets, and localized branding. Use [Shipment follow-up](../examples/source/shipment-steps.veraflow) to check verification and preview in a narrow window, then try Light, Dark, and System appearance. To roll back, reinstall [0.25.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.25.0). Existing forms and saved records use the same formats.

## 0.25.0 automation CLI and résumé layout

Full release cycle for the expanded CLI and the shared prefilled-form export. Verify the [CLI guide](cli.md) examples against the source checkout. On macOS, run the [PDF walkthrough](../examples/source/pdf-demo.md) and check the Helvetica résumé layout, links, and Chinese text. On Windows, run the record validation and structured render examples with Node.js.

To roll back to [0.24.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.24.0), use its source tag for the original `render` and `pdf` commands. Keep a copy of the updated résumé template if you want to continue using its layout with the earlier build.

## 0.24.0 PDF export and headless rendering

Full release cycle for local PDF conversion, native output writes, and the CLI. Use the [PDF demo](../examples/source/pdf-demo.md) on macOS. Check first-run tool setup, the native save dialog, Unicode text and paths, and the recovery path after a failed conversion. On Windows, verify JSON entry, recent form reuse, Markdown output via the source CLI, and the new icon.

To roll back to [0.23.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.23.0), keep the original form and record files. Remove `defaultOutput` from a copy of any form that declares it before opening the copy in 0.23.0. The existing PDF, Markdown, and JSON exports remain readable.

## 0.23.0 JSON and JSON5 input

Full release cycle for opening and pasting external records, generating forms, and merging values into reusable forms. Follow the [JSON demo](../examples/source/json-demo.md) on packaged Windows and macOS. Check the native file picker, the narrow review layout, the leading zeroes in the reference, and the JSON export and reopen round trip.

To roll back to [0.22.1](https://github.com/iandorsey00/veraflow/releases/tag/v0.22.1), keep the source data files and export any needed outputs as text. The previous version can import strict record JSON from an open matching form. A saved prefilled form carries its field definitions, output, and responses in a `.veraflow` file.

## 0.22.1 form usability

Proportional release cycle for form and candidate review layout changes. Follow the [display replacement demo](../examples/source/service-demo.md) in a narrow Windows or macOS window. Check that Form tools opens by keyboard, Needs attention jumps to the appropriate field, and the output and candidate actions stay reachable. To roll back, reinstall [0.22.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.22.0). Existing definitions and saved records use the same formats.

## 0.22.0 bulk acquisition and candidate review

Full release cycle for local acquisition and untrusted candidate imports. Extract `VeraFlow_Demo.zip` and follow [the display replacement demo](../examples/source/service-demo.md). On packaged Windows and macOS, check that selecting an entire block captures the right source, clipboard recovery preserves the ability to review, a conflicting serial needs an explicit choice, and a changed verified field requires another check.

To roll back to [0.21.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.21.0), save any accepted values as flat record JSON. Use a copy of the form definition with field `aliases` removed, and import the flat JSON into that form.

## 0.21.0 composable form steps and reviewed record imports

Full release cycle for JSON5 source headers, reviewed record merging, and multi-output steps. The release includes `VeraFlow_Demo.zip` in the asset checksums. On a packaged app, follow the [housing demo](../examples/source/housing-demo.md) to verify both output transfers and window pinning in Windows and macOS.

To roll back to [0.20.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.20.0), retain the original files and use a copy with a strict JSON header. Remove its `steps` array to use the regular output picker. Save any required responses or rendered text before changing versions.

## 0.20.0 form steps and output instructions

Full release cycle for the new source settings and staged form workflow. On macOS and Windows, open [Shipment follow-up](../examples/source/shipment-steps.veraflow), verify the reference, and copy the first output. Advance, enter the tracking number, then return and edit the reference. Check that VeraFlow flags the affected output and keeps the tracking value. Save to recent forms, reopen at the saved step, and try copying and native paste.

To roll back to [0.19.1](https://github.com/iandorsey00/veraflow/releases/tag/v0.19.1), save any outputs you need as text. On a separate copy of your source file, remove the `steps` array and any output-level `instructions` before opening it in 0.19.1. Its named outputs can still be selected individually.

## 0.19.1 field instructions

Proportional release cycle for additive source metadata and form accessibility. Open the [shipment log example](../examples/source/shipment-log.veraflow) and check that the instructions below Reference stay visible while editing and stay out of the output. To roll back to [0.19.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.19.0), use a copy of the source file with the field-level `instructions` property removed. Form-wide instructions work in both versions.

## 0.19.0 forms and field verification

Full release cycle for the combined form workflow and source-file verification rules. On Windows and macOS, open the [address example](../examples/source/address.veraflow). Enter or capture values, use the attention list, and compare a field against a differing value and then a matching value. Prepare output, save a prefilled form, and reopen it to check that verified values return. Test the launcher and tray, and switch between a form from a file, a custom form, and a snippet collection.

To downgrade, close VeraFlow and reinstall [0.18.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.18.0). Export any results you need as text before downgrading. Use copies of form files without 0.19.0-specific settings when using the older app.

## 0.18.0 snippet collections and open sessions

Full release cycle for snippet clipboard handling and keeping three tasks open. On each packaged platform, open the [Quick snippets example](../examples/source/quick-snippets.veraflow), a filled template, and Free Scanner. Verify the draft in each after switching. Try copying a timestamp and selected text, then exercise clipboard fallback and manual copying. Confirm only the visible session handles capture shortcuts.

To downgrade, close VeraFlow and reinstall [0.17.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.17.0). Save any required template drafts first. Keep new snippet files separately for use with 0.18.0 or later.

## 0.17.0 recent sessions

Full release cycle for storing responses and verification state on disk. On each packaged platform, save a filled template to Recent Sessions, quit, then reopen the session from the launcher and the tray or menu bar. Edit and resave it, open a separate record from the same template, and check that **Close without saving** preserves the previous saved copy. Confirm that **Clear recent sessions** removes the saved copies.

To downgrade, close VeraFlow and reinstall [0.16.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.16.0). That version uses the old recent-template list. Export any required sessions as prefilled files before downgrading, using syntax supported by 0.16.0. The 0.17.0 session store stays in the app data directory unless cleared.

## 0.16.0 CSV append and mode switching

Full release cycle for native CSV writes and switching among four workflows. Make a copy of the [shipment example](../examples/source/shipment-log.veraflow) and [its CSV](../examples/source/shipment-log.csv), then test review, duplicate confirmation, append, and carry-forward on both platforms. Change the CSV after opening the preview to exercise conflict recovery. On Windows, check an Excel-open CSV and paste a copied spreadsheet row into a workbook.

To downgrade, close VeraFlow and reinstall [0.15.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.15.0). The CSV remains readable. Keep copies of templates that use the new append and row settings when testing with an older app. A downgrade does not undo rows already written.

## 0.15.0 source language and prefilled verification

Full release cycle for source grammar changes and the verification state saved in prefilled files. On macOS and Windows, open the [dispatch note](../examples/source/dispatch-note.veraflow), confirm the formatted date and loop output, and verify that multiline cleanup is consistent between input and comparison. Save and reopen a checked response in its original workflow, then edit it and reverify. Confirm the update button appears beside Settings when a new version is available. The release workflow packages the VS Code extension with the signed update artifacts and verifies the downloads before publication.

To downgrade, close VeraFlow and reinstall [0.14.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.14.0). Keep the original copies of templates that use the new syntax or saved verification. Use the older template or a text export when you need to reuse an output with 0.14.0.

## 0.14.0 linked CSV and output navigation

Full release cycle for the new CSV workflow, source parser changes, and native linked-file reads. Open the [linked CSV example](../examples/source/linked-records.veraflow) with its companion CSV from Finder and Windows File Explorer. Check the row labels, boundary navigation in both directions, and copy/paste after switching rows. Move the CSV away to confirm VeraFlow reports the missing link. The existing release workflow checks both platforms and validates signatures and checksums before publishing installers and the update feed.

Keep the template and CSV together when moving them. To downgrade, close VeraFlow and reinstall [0.13.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.13.0). Keep any 0.14.0 templates separately because 0.13.0 cannot open CSV-linked headers or interpret quoted field names as references.

## 0.13.0 shared records and named outputs

Full release cycle for changes to the template parser, record exports, and native window behavior. Check that switching outputs preserves filled fields, incomplete outputs leave the previous output available, and Copy field works after returning to Scanner. Verify the configured output shortcut and Finder or Explorer file opening on the packaged app. The release workflow verifies the three update packages and the VSIX checksums before publishing and updating the feed.

Before downgrading, keep a copy of your library and source files. Older releases may reject files that use named outputs, filename patterns, or the new conditional syntax.

## 0.12.0 template syntax and Chinese guides

Full release cycle for parser semantics, native save and tray behavior, and an additional release asset. Check the inline greeting example, grouping, choice verification, output history, and the prefilled save dialog. Verify the new VSIX is installable and covered by the downloaded checksum list. Retain the pre-upgrade library backup when downgrading. Write new inline syntax and custom separators only in files intended for a compatible app.

## 0.11.0 session paste order

Proportional release cycle for a change to source output delivery in the frontend. The reorder setting applies only to the active session. The existing package signature, checksum, and feed checks still run. On Windows and macOS, try reordering a multi-section template with navigation keys configured, paste each section separately, and reset to confirm the original settings return. The file formats and stored preferences use the same schema as 0.10.0.

## 0.10.0 file-based workflows

Full release cycle: this is the first public preview of source templates, prefilled files, CSV sessions, native folder browsing, and configurable paste delivery. The public tag runs both platform checks and gates all three packages on updater signature, authenticated-version, checksum, and feed verification.

Smoke-test the folder picker, a nested template, CSV row verification, a multi-section paste, close/save/reopen, and the updater on Windows 11 and macOS. Before upgrading, back up `library.json` while the app is closed. To return to 0.9.1, quit 0.10.0, restore the pre-upgrade backup, and reinstall from the [0.9.1 assets](https://github.com/iandorsey00/veraflow/releases/tag/v0.9.1). Keep any new source files separately; 0.9.1 cannot open them. If a public build is bad, issue a forward fix rather than moving a published tag or update feed backwards.

## 0.9.1 portable templates

Full release cycle for the portable specification and the renderer shared by Typing, Scanner, and saved value maps. The template and workspace archives continue to use version 1. See the [portable specification](portable-templates.md) and [validation](validation.md).

## 0.9.0 unified template workflows

Full release cycle for shared template workflows, form directives, and optional persisted preferences. Back up the library before upgrading. For rollback to 0.8.1, restore the pre-upgrade library while VeraFlow is closed.

This page records the public release process and release history. For trial branch downloads, see [Windows test builds](windows-testing.md) and the [branch README](../README.md).

## 0.8.1 titled table snippets

Published as [v0.8.1](https://github.com/iandorsey00/veraflow/releases/tag/v0.8.1). Both platform checks, three packages, updater signatures/authenticated versions, public payload checksums and live feed were verified; see [validation](validation.md).

The 0.8.0 candidate was never published: Windows clipboard newline assertions blocked it. Its tag is retained; 0.8.1 corrects those assertions and uses only Ctrl/Cmd+C for snippet transfer, leaving normal paste unchanged.

FRC selected for persisted snippet records, extended JSON archives and reuse of native clipboard/source-focus output. Snippets have stable IDs, required titles, literal text and table links; empty tableId means Unfiled. Optional metadata preserves existing libraries. Native/frontend validators enforce bounds, IDs and parent links, and deny session/unknown properties. Database imports remap conflicts and snippet table links; snippet-only imports create fresh IDs in the chosen scope. Table deletion unfiles snippets. Clipboard transfer is explicit via selected-card Ctrl/Cmd+C or mouse Transfer to clipboard. Direct app paste reuses the existing adapter with no Tab/Send. Dialogs guard unsaved work. No new permissions, dependencies or updater-trust changes.

Back up library.json before upgrading. 0.7.4 and earlier reject workspace.snippets; restore a compatible pre-upgrade backup to downgrade. Never replace published binaries or move the feed backwards. Real Windows/macOS cross-app snippet paste, permissions, restart persistence and updater/relaunch remain manual acceptance checks. Both platform checks, three packages, independent signatures/authenticated versions, downloaded checksums and public feed verification remain mandatory.

## 0.7.4 direct paste, reverification and compact Scanner

Published as [v0.7.4](https://github.com/iandorsey00/veraflow/releases/tag/v0.7.4). Both platform checks, three packages, updater signatures/authenticated versions, public payload checksums and live feed were verified; see [validation](validation.md).

RC selected for frontend-only clipboard-event handling, reuse of existing comparison/capture state, and progressive disclosure of Scanner reorder controls. No native code, schema, dependencies, permissions or updater trust changes. Focused field buttons consume only user-initiated plain-text paste events; editable inputs/dialogs retain normal paste. Single/all-filled reverification preserves values and invalidates only chosen verification. Scanner reorder controls start hidden; template/email ordering is unchanged. Back up the library before upgrading; 0.7.3 remains schema-compatible. Existing platform checks, three packages, independent updater signatures/authenticated versions, downloaded checksums and public feed checks remain mandatory.

## 0.7.3 ordering, update placement and Windows DPI

Published as [v0.7.3](https://github.com/iandorsey00/veraflow/releases/tag/v0.7.3). Both platform checks, native Windows placement regression, three packages, updater signatures/authenticated versions, public payload checksums and live feed were verified; see [validation](validation.md).

FRC selected for Windows native placement changes, native WebView drag configuration, and the compatible Tokio safety patch. Window placement now saves/restores under per-monitor DPI awareness and restores the caller’s context. Existing once-per-session snapshots and Snap restoration remain. Real Windows 11 125/150/200% scaling, mixed-monitor DPI, and repeated session acceptance remain required; macOS placement is unchanged. Drag ordering keeps arrows and existing fieldOrder/email metadata; Scanner order is session-local and does not change table schemas. No schema or permissions change. Native file-drop interception is disabled so Windows WebView supports internal HTML drag; external drops do not import anything. Back up the library before upgrading; 0.7.2 remains schema-compatible. Public package/signature/checksum/feed gates remain mandatory.

## 0.7.2 verification layout and individual templates

Published as [v0.7.2](https://github.com/iandorsey00/veraflow/releases/tag/v0.7.2). Both platform checks, three packages, updater signatures/authenticated versions, public payload checksums and live feed were verified; see [validation](validation.md).

RC selected for field layout hardening and reuse of the existing bounded JSON archive parser. No schema, dependencies, permissions, or native capture/output behavior changes. Single-template export validates current edits without saving; import requires exactly one definition and creates a fresh ID after confirmation. Existing bulk exchange remains available. Binary publication retains all platform, signature, checksum and feed gates. Back up the library before upgrading; 0.7.1 remains schema-compatible. Windows WebView verification and native update acceptance remain manual checks.

## 0.7.1 extra Scanner fields

Published as [v0.7.1](https://github.com/iandorsey00/veraflow/releases/tag/v0.7.1). All three platform packages, updater signatures/authenticated versions, downloaded checksums and the live 0.7.1 feed were verified; see [validation](validation.md).

RC selected for additive template metadata and reuse of the existing capture/verification/review state. There are no new native capture or output adapters, OS permissions, or dependencies. Optional extraFields definitions are bounded and validated in the UI, JSON archive boundary, session construction, and native storage. Ordinary template output with extras now uses the existing guarded transfer-or-clear review instead of immediately erasing values; templates without extras are unchanged. Email uses the same existing review.

Back up the library before upgrading. Older binaries reject extraFields definitions. Restore a compatible pre-upgrade backup to downgrade; never move the public feed backwards or replace published binaries. Binary distribution still runs both platform checks, all three package jobs, independent updater signatures/authenticated versions, downloaded checksums and post-publication feed checks.

## 0.7.0 workspace, Scanner, and CSV

Published as [v0.7.0](https://github.com/iandorsey00/veraflow/releases/tag/v0.7.0). All three platform packages, independent updater signatures, downloaded checksums, and the live 0.7.0 feed were verified; see [validation](validation.md).

Full release cycle selected for persisted workspace rows, native mouse output, narrowed window constraints, CSV import, and compatible updater dependency changes. The existing email workflow remains; unified template/email editing, row macros and composition are deferred. The public preview keeps publisher-unsigned labeling and mandatory updater signatures. The release tag triggers all platform checks, packages three architectures, independently verifies updater signatures/authenticated versions, verifies downloaded checksums, publishes the preview, and only then updates the feed.

Free Scanner is temporary until explicit Save as row; saved rows and labeled references persist in the atomically replaced local Library. Older binaries reject new workspace and shortcut markers. Back up the public library before upgrading; restore a compatible backup when rolling back. Test and public libraries stay separate; transfer via explicit JSON exports/imports. Database JSON contains saved values and excludes standalone templates/preferences.

CSV import is UTF-8 text only with a preview and user-controlled header choice. It never executes formulas or macros. Excel files need a CSV UTF-8 export. Spaced brace placeholders share one parser across Scanner and email; angle syntax is unchanged. Scanner opens at 360px and supports a 300px minimum.

The release audit updated Vite to 7.3.7, rustls-webpki to 0.103.16, and webpki-root-certs to 1.0.10. The unused updater ZIP compatibility feature was disabled, removing zip 4.6.1 and its extraction advisories. The update feed already uses Windows EXE and macOS tar.gz; both remain enabled. The existing key, feed URL, authenticated-version enforcement and HTTPS/download guards are unchanged. Refreshed audits report zero vulnerabilities; nine maintenance and one unsupported-Linux glib unsoundness warning remain unsuppressed.

## 0.6.2 session layout, capture order, and window restoration

FRC selected because native window placement and persisted capture order change. No new library properties or migrations. Dormant email fields remain in fieldOrder while active session fields are filtered from enabled sections. Deleted placeholders are pruned. Import/export retains the same schema.

Windows saves WINDOWPLACEMENT before compact sizing and restores its normal rectangle with SetWindowPlacement on completion or departure. Repeated transitions do not overwrite the saved bounds. The native test covers resizing, maximization, repeated entry/exit, and subsequent sessions; real Windows 11 top/bottom Snap, taskbar offsets, display removal, and mixed-DPI acceptance remain manual gates. macOS saves physical size/position. No source window is resized.

Back up library.json before upgrading. Existing updater signatures and publisher-unsigned preview labeling remain. Rollback is a manual reinstall with a compatible library backup; never move the update feed backwards or replace public assets.

## 0.6.1 clipboard defaults and email headers

FRC selected for persisted preference migration and email output validation. The first load of a library without the migration marker disables clipboard preservation and atomically saves the marker. Later explicit opt-in is preserved. Email output trims only edge whitespace from headers and their substituted values after the existing verification gate; captured values and Body remain unchanged. Internal controls and line separators still fail with the affected section identified.

No publisher credentials are available. The release remains a publisher-unsigned preview with the existing mandatory update signatures and checksum verification. [Publisher signing setup](signing.md) records the prerequisites and required future verification gates; no signing identity is fabricated and the update key is unchanged.

Back up library.json before upgrading. Version 0.5.x and later can use the updater. Older binaries reject the new clipboard migration marker, so rollback requires quitting, reinstalling the previous binary, and restoring the compatible pre-upgrade backup. Corrections to published binaries require a higher version; do not overwrite public release assets.

## 0.6.0 mouse, email order, and field cleanup

FRC selected for persisted email metadata and explicit value transformation. Existing templates default to including Subject in the original paste order; optional new properties store header order and Subject inclusion. Native storage and JSON imports validate all four unique headers. Body stays last. Field cleanup is memory-only, affects only the chosen field, and invalidates verification. Mouse transfer now starts enabled but still retrieves text only on an explicit request.

Version 0.5.x can use the signed updater; earlier versions need a manual download. Back up library.json before installing. To downgrade after saving new email metadata, quit, reinstall the previous binary, and restore a compatible pre-upgrade library backup. Never overwrite a public release or move the feed backwards; corrections require a higher version. Publisher signing and the outstanding cross-app/native acceptance matrix remain preview limitations.

## 0.5.1 recovery and usability fixes

FRC selected because these fixes affect native clipboard capture, keyboard delivery, and update discovery. Version 0.5.1 adds an explicit session-only clipboard-preservation choice, manual email Back/Next navigation without injected keys, green backgrounds on verified fields only, specific held-modifier/permission errors, clear confirmation actions, and a main-page Update now action after a quiet startup check. The existing signed-package, downloaded-checksum, and feed-publication gates remain mandatory. Dependencies include the patched source-map-js 1.2.2 build dependency.

No storage-schema change is introduced. Version 0.5.0 can update in place after confirmation; 0.4.0 and earlier need a manual download. Back up the library before installing. Roll back manually with the existing 0.5.0 binary and a compatible library backup; the update feed deliberately does not advertise downgrades. Native cross-app acceptance and publisher signing remain preview limitations.

## 0.5.0 signed update pipeline

FRC selected for in-place software installation and the accumulated template, shortcut, and native mouse-panel changes. Installation runs only after an explicit button click and install confirmation. Version 0.5.1 also checks quietly for availability at startup. Frontend and native guards reject installation during unsaved work or active sessions. Tauri verifies HTTPS downloads with the embedded public key and requires an authenticated version in the signature before installation. Source URLs are restricted to this repository’s versioned GitHub Release assets. Release notes are rendered as text. Download progress is shown; installation restarts the application and preserves app-data files.

### One-time signing setup

The private update key is kept in the ignored `.release-keys/updater.key` file with restricted local permissions. Keep an independent encrypted backup; never commit it or paste it into an issue, chat, or release log. Put its complete file contents in the repository Actions secret `TAURI_SIGNING_PRIVATE_KEY`. This key has an empty signing password; access is protected by local permissions and GitHub’s secret store. Only the public key is committed in Tauri configuration. Do not generate a replacement key after shipping the updater: installed apps trust the original key. Key rotation requires an explicit migration release signed by the old key.

Build jobs receive the key only for tagged release packaging, with read-only repository permissions. Pull-request checks never receive it. Release jobs verify all three bundles with the independent minisign CLI and verify the signed version before publication. The updater artifacts flag is enabled only in the release build command so normal development/check builds need no signing key.

### Publish and verify

Push a version-consistent commit and matching tag. The release workflow gates packaging on macOS and Windows checks, produces normal downloads plus signed updater bundles, then verifies signatures and checksums before publishing a preview. A separate final job advertises the already-public release at `https://raw.githubusercontent.com/iandorsey00/veraflow/updates/latest.json`. The `updates` branch is release metadata; do not merge it into development. The feed rejects backwards version changes. If feed publication fails after binaries are public, rerun only that failed job. Do not repackage or overwrite an already-public version.

After publication verify the public feed’s version, all platform URLs, and signatures. Test a real upgrade on clean Windows 11, macOS Apple Silicon, and macOS Intel installations before claiming native acceptance. In particular test writable/unwritable installation locations, macOS permission prompts, Windows installer relaunch, network interruptions, no newer version, invalid signatures, and saved-library retention.

### Migration and rollback

Existing 0.4.0 installations need one manual install of 0.5.0; future releases can be installed from Settings. Back up the library before this upgrade. Older binaries reject newly saved `globalShortcuts` and `placeholderStyle` properties. To roll back, quit, reinstall the previous binary, and restore its compatible library backup. To recover from a bad published release, publish a corrected higher-version release; the updater deliberately rejects downgrades. Publisher signing/notarization remains separate and unconfigured, so these remain labeled previews.

## 0.4.0 email mode

FRC selected because this feature introduces native Paste/Tab injection. Review confirms only Paste, Tab, and Shift+Tab are emitted, with modifier-release waiting, external-focus checks, serialized native calls, text-size/NUL validation, and no automatic Send. Clipboard replacement is deliberate. A focus change or partial injection may occur after text is pasted; output index stays unchanged on errors and the UI advises checking the destination before retrying. Native email-client behavior remains a manual acceptance gate, so distribution remains an unsigned preview.

Back up the library before upgrading. Old templates load without email configuration; binaries before 0.4.0 reject saved email properties even though the library version remains 1. Restore the pre-upgrade backup to downgrade.

## 0.3.1 binary distribution

FRC selected for the first binary distribution. Publish an explicitly unsigned GitHub prerelease, with macOS arm64/x64 application ZIPs and a Windows x64 NSIS installer. No publisher signing credentials were configured by that release. Native interactive acceptance remains outstanding; preview publication does not mark those gates complete.

After reviewing and pushing a version-consistent commit, push its matching `vX.Y.Z` tag. `.github/workflows/release.yml` runs the shared checks on macOS and Windows, builds all three packages, then creates a draft prerelease. It computes SHA-256 checksums, uploads the assets, downloads and verifies them, and only then makes the prerelease public. Any failed check/build blocks publication. A failed upload can be retried while the release is a draft; the workflow refuses to replace a published release. Publish a new patch version to correct published binaries.

## 0.3.0 scope

Recommended release cycle selected RC for focused keyboard workflow and optional verification styling. Version 0.3.0 adds functionality without changing native clipboard adapters or dependencies. Existing schema-1 libraries load with `verifiedBackground` defaulting to false. This remains an unsigned source/local preview release.

## 0.2.0 scope

Full release cycle (FRC): the complete first MVP was uncommitted, including security-sensitive native capture. This is a source release and unsigned local preview, not a signed public installer release. Version 0.2.0 advances the original 0.1.0 development scaffold; storage schema remains version 1.

## Reproduce

1. Use Node 24 and stable Rust with the platform prerequisites in README.md.
2. Run `npm ci`, `npm run check:version`, `npm run format:check`, `npm test`, `npm run build`, and `npm run test:ui` (install Playwright Chromium first).
3. Run `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`, `cargo clippy --locked --manifest-path src-tauri/Cargo.toml -- -D warnings`, and `cargo test --locked --manifest-path src-tauri/Cargo.toml`.
4. Run `npm audit` and `cargo audit --file src-tauri/Cargo.lock`. Review maintenance warnings separately from vulnerabilities; do not suppress findings silently.
5. On macOS run `clang -fobjc-arc tests/native/macos-text.m -framework AppKit -framework ApplicationServices -o /tmp/veraflow-text-test && /tmp/veraflow-text-test` to check Unicode/NUL handling without touching the clipboard.
6. Build local platform packages with `npm run desktop:build`. On macOS `-- --bundles app` builds the app without making a disk image. Vite emits hashed assets, and Tauri bundles them directly; there is no service worker or external asset cache.
7. Review the native acceptance matrix in validation.md. Sign and notarize macOS artifacts and sign Windows installers before a stable release; unsigned previews must be labeled explicitly. Credentials are not part of the repository.
8. Review staged files and diff hygiene, commit, push, and inspect both platform CI jobs. Branch checks upload Windows test installers to Actions. Version tags invoke the public release workflow described above.

## Install and upgrade

Close VeraFlow, back up `library.json` from the OS app-data directory, then replace the app/installer with the intended version. On macOS keep the app at a stable location such as Applications before granting Accessibility access. Confirm the new version launches, templates load, and capture permissions still work. Save active work to Recent Forms or a private prefilled file before exiting.

## Rollback

Quit the app and reinstall the last known-good binary. Keep a backup of the library before any downgrade. Although the schema number remains 1, version 0.2.0 rejects the new `verifiedBackground` preference. Restore the pre-upgrade library backup with the app closed when downgrading to 0.2.0. For source rollback, check out the known-good commit in a separate checkout and rebuild with locked dependencies. Do not delete app data to work around an error; corrupt libraries fail closed for recovery. There is no prior published binary for this initial release.
