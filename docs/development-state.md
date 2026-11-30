# VeraFlow development state

[简体中文](development-state.zh-CN.md)

## Baseline and checkpoint

- The published baseline is Desktop/CLI v0.33.0, Web v0.6.2 and Integrations v0.2.0. Both release tags point to `40a7583`.
- Phases 4 and 5 shipped together. The [guide and fixtures](workflow-studio.md#fictional-support-workflow) cover interactive multiple outputs, offline collection, verification, authorization, PDF and earlier revisions.
- Phase 5 implements approved navigation-only website steps, browser-closure diagnostics, CLI discovery and validation, revised Studio and dashboard workflows, and [PDF usability changes](pdf-phase-5.md). Definitions remain portable, execution deterministic, and authorization tied to the pinned revision.
- Interactive discovery can export multiple observed states. Confirm the destination’s business requirements independently before authoring a questionnaire or field mapping.
- The consolidated Phase 4/5 release is complete. Distribution changes, PDF.js packaging separation, and shared Desktop/dashboard draft storage are deferred. No Integrations changes are needed.

## Release checkpoint

Desktop/CLI 0.33.0 and Web 0.6.2 are public. Integrations stays at 0.2.0.

Downloaded assets passed SHA-256 checks. Both macOS architectures passed app-signature verification, all three updater signatures verified, the live update feed matched the published manifest, and the Web ZIP contained version 0.6.2. Windows and macOS CI passed. The initial macOS WebKit timeout did not recur on retry. Installer and in-app update smoke tests were outside this cycle.

Resume with Phase 6 distribution planning. Live website execution and human-assisted verification remain separate follow-up work.
