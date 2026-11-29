# Configurable workflow destinations

[简体中文](configurable-destinations.zh-CN.md)

[Multipage destinations](multipage-destinations.md) covers ordered pages, intermediate authorization, and recovery.

Use the [Destination builder](destination-builder.md) to select controls, map fields, and export a destination interactively.

Phase 3A fills supported controls on one configured page. Use **Workflows** in Desktop or the source-checkout CLI and worker. Existing fictional employment workflows continue to use their bundled adapter. Google Forms and offline collection still produce the same native responses. The worker requires Node.js 24 and Playwright Chromium.

## Author a destination

Read the complete [housing example](../examples/source/destinations/housing.destination.json) and [employment example](../examples/source/destinations/employment.destination.json). Run `scripts/veraflow workflow-destination FILE` to validate a JSON or JSON5 authoring file and print its canonical SHA-256 fingerprint. The portable machine format is strict UTF-8 JSON. Unknown properties, duplicate keys, and unsupported versions are errors.

| Property                 | Meaning                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`, `version`      | `"veraflow-destination"` and integer `1`.                                                                                                                                             |
| `id`, `revision`, `name` | Stable destination ID, immutable revision string, and display name. IDs and revisions start with an ASCII letter or digit and allow up to 64 letters, digits, hyphens or underscores. |
| `url`                    | Exact canonical URL, with no credentials, query or fragment. Use HTTPS or HTTP on literal `127.0.0.1` for fixtures.                                                                   |
| `identity`               | Exact document `title` and a CSS `selector` for a unique marker.                                                                                                                      |
| `fields`                 | Ordered operations, each with a unique native `fieldId`, `locator`, and `action`. The field must exist in the workflow form.                                                          |
| `timeouts`               | `fieldMs` from 100 to 10,000 and `runMs` from `fieldMs` to 120,000.                                                                                                                   |
| `ready`                  | Optional CSS selector for a unique visible marker before final readback. Use a marker that appears only after the page finishes updating.                                             |
| `policy`                 | Requires `readback: "required"`, `submission: "manual"`, `navigation: "exact"`, and `sideEffects: "authorization-required"`.                                                          |

Use `{"by":"label","value":"Candidate name"}` for an exact accessible label or `{"by":"css","value":"#candidate"}` for a stable CSS selector. Prefer stable IDs or data attributes to positions. A target must be unique, visible, enabled, and compatible. Radio fields intersect the selector or label with the explicit radio input value. For example, a group selector can match several inputs, as long as exactly one has the requested value.

- `fill` replaces text in editable text, email, URL, telephone and search inputs and textareas. A text input preserves exact number strings such as `+001.250e2`.
- `select` selects one enabled option by its value in a single-select control. `radio` checks the matching radio. `checkbox` sets the state from the exact string `"true"` or `"false"`.
- `valueMap` explicitly maps native strings or option IDs to destination strings. Every applicable value must have an entry when a map is provided. VeraFlow preserves Unicode and leading zeros.
- `when: { "fieldId": "has_pets", "equals": "true" }` refers to an earlier required unconditional field. Conditions compare native values before mapping. A missing controller or required input blocks the run. `optional: true` makes an absent input inapplicable.
- Use CSS for conditional or optional fields so hidden controls can still be checked. By default, an inapplicable field must be absent or empty. `onInapplicable: "clear"` can clear text or uncheck a checkbox when it is visible and editable. An unsafe or hidden nonempty value requires review. A radio group selector must cover every choice if the field can become inapplicable.
- Mark fields that appear only after earlier writes as `dynamic: true`. VeraFlow checks static targets before writing and waits for missing applicable dynamic controls within the configured limit. It rejects ambiguity. All configured selectors are checked for browser syntax before writes.

AI can help draft a configuration from fictional markup and this specification. Check its locators, conditions, pinned origin and mappings yourself. Runtime execution uses the configuration and reviewed record deterministically.

## Pin, authorize, and review

Embed a full destination definition as the workflow’s `destination`, or reference a separate file with `{"adapter":"playwright-form","id":"…","revision":"…","fingerprint":"…"}`. In **Add definition**, select that file if you used a reference. On the CLI, supply `--destination FILE` to `workflow-add`. VeraFlow stores the full resolved configuration and fingerprint with the workflow revision. Editing an imported file cannot change a queued or recoverable run. For a change, increment the destination and workflow revisions, import again, and create a new instance. Older instances continue to use their pinned revisions. A missing file or a mismatched fingerprint blocks registration or execution. If local state loses a pinned workflow revision, restore it from backup. Existing databases require no migration.

Inspect the mapping under the definition’s **More actions → Inspect destination**. Authorization applies to subsequent instances of that exact workflow revision and destination fingerprint. A changed revision or destination requires separate authorization. Authorize in the dashboard, or use `workflow-authorize WORKFLOW REVISION FINGERPRINT --acknowledge`. Use the same command with `--revoke` to revoke it. The authorization covers input events and possible side effects from opening and filling the page. Authorized automatic workflows still wait for validation and all required independent source verification. Use **Test destination** or `workflow-test` to open an identity and selector check with no record supplied. This loads the page and its permitted GET resources. Use an approved test page.

**A site may autosave before you submit.** Browser storage, same-origin network requests, and website code can persist data or create a draft when inputs change. Only authorize destinations you trust with the record. VeraFlow creates a fresh context in sandboxed Chromium for each configured run. It blocks other origins on routed requests, redirects, WebSockets, service workers, routed subframe requests and unsolicited pop-ups. During autofill the main page must keep the exact URL. After you choose **Review populated page**, same-origin navigation is available in that temporary browser context. These controls govern VeraFlow’s browser routing. They cannot prove what a website does with data it receives, prevent every browser-side communication mechanism, or replace an OS network policy. The worker never supplies credentials, handles CAPTCHA, clicks Submit, or drives additional pages. Existing browser profiles are not used.

**Latest autofill attempt** shows the destination and revision. **Field operations** distinguishes planned, skipped, attempted, applied, checked and matched or mismatched operations. VeraFlow saves write intent to SQLite before invoking a control action and saves applied status when the browser action returns. The report stores field IDs and outcomes, without entered values. Both a successfully applied action and a mismatched readback can have side effects. Readback is a point-in-time comparison after all operations and is separate from source verification.

A preflight error can be corrected before retrying. A partial write, navigation, uncertain readback or interruption requires checking the destination and any saved draft before explicitly retrying. VeraFlow does not automatically replay an uncertain attempt. Graceful shutdown can cancel an action and save an interruption report. Abrupt termination can leave an unfinished attempt with only its committed checkpoints. The next worker recovers that attempt as uncertain. Restart or re-enabling alone will never replay it. Retry requires acknowledging the risk of repeated effects. The old browser may be unavailable after shutdown or restart. Check the destination directly for saved information or drafts. Use the site’s own review and submit controls. **Mark complete** records your local review decision and does not assert that the external submission happened. Multipage flows, browser login, arbitrary clicks or scripts, complex custom widgets, and general website discovery remain outside Phase 3A.

## Fictional destination walkthrough

Use fictional input and a new local state directory. The fixture server accepts only its built-in routes. It does not host local records.

1. In a terminal at the VeraFlow checkout, run `node examples/source/destinations/serve.ts`. From another terminal run the following.

   ```sh
   npm ci
   npx playwright install chromium
   STATE="$(mktemp -d)"
   DEMO=examples/source/destinations
   scripts/veraflow workflow-add "$DEMO/housing.workflow.json" "$DEMO/housing.vf" --destination "$DEMO/housing.destination.json" --state "$STATE"
   scripts/veraflow workflow-add "$DEMO/employment.workflow.json" "$DEMO/employment.vf" --destination "$DEMO/employment.destination.json" --state "$STATE"
   scripts/veraflow workflow-worker --state "$STATE"
   ```

2. Open the printed private dashboard link. For housing, choose **New instance** and supply `housing.source.json`. Verify the fictional name against a separate reference. Confirm the worker waits for authorization. Inspect the destination, then explicitly authorize it. Confirm that the existing values are replaced, the pet control appears after a delay, the budget remains `+001.250e2`, and readback passes. Confirm **AUTOSAVED** can coexist with **Not submitted**. Use **Review populated page** and manually submit only the fictional form.
3. Create an employment instance with `employment.source.json`. Choose **Prepare questionnaire** and open its downloaded request in [VeraFlow Web](../apps/web/README.md). Export the offline questionnaire, enter the fictional job title `软件架构师`, save the response, then choose **Import response** on the awaiting instance. **Download request** remains available beside its questionnaire status. Use the response inbox’s **Import response** to import the same file again and check duplicate feedback. Import it again and confirm no duplicate execution. Authorize employment separately and verify the job title using a separate reference. Check the populated page and attempt summary.
4. Stop and restart the worker using the same `--state`. Confirm the completed attempt reports persist and neither questionnaire response replays. For fault cases, copy the housing config, increment its revision, and change the URL to `/housing-late.html`, `/housing-navigation.html`, `/housing-missing.html` or `/housing-stale.html` at the same loopback origin. Use a different destination revision for each URL. Generate its new fingerprint with `workflow-destination` and update the pin and workflow revision. Import and authorize the new version. Keep the original instance pinned. Late changes should show a budget mismatch, navigation should interrupt, and a missing dynamic control should leave a partial run for review. For the stale case change `has_pets` to false in a copy of the source record and confirm the hidden previous pet details cause an exception.
5. Run the deterministic interruption check from the VeraFlow checkout. It starts a test-owned Chromium browser and a separate worker against a loopback fixture and a temporary SQLite database. It waits for five applied operations, abruptly terminates that worker, then starts a replacement and checks the report and retry gate.

   ```sh
   npm ci
   npx playwright install chromium
   node --import tsx --test tests/worker-process.ts
   ```

The attribution correction applies to new exports from Web v0.6.1. Existing HTML keeps its embedded footer.
