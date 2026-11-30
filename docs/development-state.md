# VeraFlow development state

[简体中文](development-state.zh-CN.md)

## Baseline and checkpoint

- Published baseline recorded in the handoff is Desktop/CLI v0.32.0 at `4e1a091`, Web v0.6.1 and Integrations v0.2.0.
- Phases 4 and 5 are local working-tree changes. The [guide and fixtures](workflow-studio.md#fictional-support-workflow) cover interactive multiple outputs, offline collection, verification, authorization, PDF and earlier revisions.
- Phase 5 implements approved navigation-only website steps, browser-closure diagnostics, CLI discovery and validation, revised Studio and dashboard workflows, and [PDF usability changes](pdf-phase-5.md). Definitions remain portable, execution deterministic, and authorization tied to the pinned revision.
- Interactive discovery can export multiple observed states. Confirm the destination’s business requirements independently before authoring a questionnaire or field mapping.
- Prepare a consolidated Phase 4/5 release after acceptance. Distribution changes, PDF.js packaging separation, and shared Desktop/dashboard draft storage are deferred. No Integrations changes are needed.

## Release checkpoint

Desktop/CLI 0.33.0 and Web 0.6.2 are public. Integrations stays at 0.2.0.

After release verification, resume with Phase 6 distribution planning. Live website execution and human-assisted verification remain separate follow-up work.
