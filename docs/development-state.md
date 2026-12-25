# VeraFlow development state

[简体中文](development-state.zh-CN.md)

## Baseline and checkpoint

- The published baseline is Desktop/CLI v0.34.0, Web v0.6.3 and Integrations v0.2.0. The current Desktop and Web tags both point to `a6ef484`.
- Phases 4 and 5 shipped together. The [guide and fixtures](workflow-studio.md#fictional-support-workflow) cover interactive multiple outputs, offline collection, verification, authorization, PDF and earlier revisions.
- Phase 5 implements approved navigation-only website steps, browser-closure diagnostics, CLI discovery and validation, revised Studio and dashboard workflows, and [PDF usability changes](pdf-phase-5.md). Definitions remain portable, execution deterministic, and authorization tied to the pinned revision.
- Interactive discovery can export multiple observed states. Confirm the destination’s business requirements independently before authoring a questionnaire or field mapping.
- The consolidated Phase 4/5 release is complete. Distribution changes, PDF.js packaging separation, and shared Desktop/dashboard draft storage are deferred. No Integrations changes are needed.

## Release checkpoint

Desktop/CLI 0.33.0 and Web 0.6.2 are public. Integrations stays at 0.2.0.

Downloaded assets passed SHA-256 checks. Both macOS architectures passed app-signature verification, all three updater signatures verified, the live update feed matched the published manifest, and the Web ZIP contained version 0.6.2. Windows and macOS CI passed. The initial macOS WebKit timeout did not recur on retry. Installer and in-app update smoke tests were outside this cycle.

The [Optimal Automation methodology](optimal-automation.md) uses permission and reliability as constraints before comparing total human effort. [Guided Entry](guided-entry.md) uses reviewed records and ordered outputs for manual transfer.

## Phase 5.1 checkpoint

Guided Entry shipped in Desktop 0.34.0. It uses existing records, questionnaires, transformations, verification and output sections to show an answer sheet. VeraData and the existing JSON interface remain the path for reusable personal information. Optional `manualSections` identifies manual choices and checkpoints. Desktop provides the sheet and Web retains offline collection. There are no new dependencies, external services or distribution changes.

Human-assisted browser execution and Phase 6 distribution planning are deferred.

Local verification passed 139 Desktop/CLI tests, 39 focused UI cases, 19 Web export and unit tests, and 9 Web browser tests. Desktop frontend and Web builds passed. Independent operator acceptance remains pending.

Public downloads passed checksum verification. Both macOS app signatures and all three updater signatures verified, the live feed matched the release manifest, and the Web ZIP contained version 0.6.3. Windows and macOS release CI passed. The macOS packaging jobs succeeded on retry after hosted runner capacity cancellations. A separate `main` run timed out on one WebKit Destination Builder status assertion that passed in release CI for the same commit. Installer launches and in-app update smoke tests remain pending.

See the [Guided Entry validation procedure](guided-entry.md#focused-acceptance).

## Phase 5.2 checkpoint

Desktop and CLI 0.35.0 add a local readiness check and provider worker discovery, plus staged exports. Use **Save for iPhone…** for labeled text from a prepared stage, or render a saved form directly with the CLI. See [operating VeraFlow](workflow-operations.md) and [staged Guided Entry](mobile-guided-entry.md). Existing operational databases and OAuth scopes carry forward. Live authorization, physical iPhone handoff and packaged installer checks require independent acceptance.

## Native macOS preview

[VeraFlow Swift](../apps/macos/README.md) opens `.vf` and `.veraflow` forms in a SwiftUI window for review, independent verification, and Guided Entry. It bundles the shared form engine and runs it locally in JavaScriptCore. The preview keeps a separate recent list and saves responses and verification to a new file. It builds from source with Swift 6 and has a separate application identifier.
