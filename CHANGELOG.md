# Release notes

[简体中文](CHANGELOG.zh-CN.md)

## v0.2.0

- Add the preferred Google Forms REST connector for **VeraFlow v0.28.0**. Run the worker from its source checkout with this v0.2.0 checkout alongside it. [Installation and OAuth](forms-rest/README.md)
- Use ordinary-browser Desktop OAuth with PKCE, only `drive.file`, and OS credential storage. Create unpublished drafts, publish and close after explicit approval, and poll responses directly with complete pagination.
- Experiments 12B and 12C confirmed live refresh, all eight question types, Unicode, exact numeric strings, pagination, stable IDs, and closure. Experiment 13 confirmed native response application, blind verification, five matching destination fields, deduplication, restart recovery, and historical response preservation. Descriptive naming is covered by automated tests.
- Keep the manual Apps Script adapter. External Testing grants expire after seven days. Longer unattended authorization, in-flight crashes, and response ID equivalence between providers remain unverified live.

## v0.1.0 — 2026-11-27

Initial stable release of VeraFlow Integrations. The Google Forms adapter exchanges collection requests and responses with VeraFlow using the v1 contract at revision `8c43c11`.

- Supports all eight native question types, Unicode field IDs and answers, native text normalization, exact numeric strings, and stable choice and response IDs.
- Creates unpublished questionnaires, resumes interrupted creation, reuses identical requests, and rejects fingerprint conflicts. Reviewed questionnaires can be published from the Google Forms editor.
- Exports responses automatically to Drive and supports manual and scheduled recovery, submission trigger reconciliation, and questionnaire closure. VeraFlow retains control of response review, application, and verification.
- Provides an owner-only administrative dashboard in English and Simplified Chinese. The manifest retains the Forms, `drive.file`, and trigger-management scopes.

### Fixes found during live acceptance

- An isolated `clasp push` exposed class syntax that the Apps Script V8 parser could not accept. Vendoring now checks the upstream Momoa 3.3.13 checksum and transpiles that pinned release with esbuild. Local checks enforce an Apps Script syntax profile and catch references to unavailable browser and Node.js globals.
- During the Experiment 8 upgrade, the legacy plain-text `REQUEST_FOLDER_ID` caused the dashboard to interpret a folder reference as pending questionnaire JSON. The adapter now excludes that reserved property and leaves its Drive folder intact. A regression test keeps the property in place alongside `RESPONSE_FOLDER_ID`, three legacy forms, and an interrupted draft.

### Verification

- **Local automated checks.** `npm ci`, `npm run check`, and `git diff --check` passed. The 42 tests cover request and response validation, the Apps Script syntax profile, mocked Google services, and mocked dashboard interactions. The separate native contract check passed against VeraFlow `8c43c11`.
- **Operator-confirmed live acceptance.** Isolated testing passed for all eight question types, the exact answer representation, automatic exports, idempotency and conflict detection, missed-response recovery and trigger reconciliation, scheduled execution, closure, the mobile dashboard, and the VeraFlow review and verification workflow. The original project migrated successfully, keeping the original response folder and legacy exports. Production questionnaire creation and export passed the final smoke test.
- **Legacy verification gap.** The obsolete property was removed during the live upgrade before the dashboard and legacy closure were verified. Keeping that property in place is covered by the local mocked regression. A live retest with it restored has not been performed.

### Operating limits

- Apps Script, Forms, and Drive quotas constrain throughput. Recovery batches processing, and the Forms service can still return large, unpaginated response sets.
- Scheduled recovery checks a 48-hour overlap. Run full recovery for submissions that become visible outside that window.
- If Google creates a draft before Apps Script saves its form ID, the operator may need to locate and attach the unpublished draft or confirm that no draft was created before clearing the interrupted attempt.

See the [setup, privacy, operations, recovery, and migration guide](docs/google-forms.md), [native compatibility and platform limits](docs/compatibility.md), and [licenses](docs/third-party.md).
