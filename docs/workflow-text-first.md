# Text-first workflow authoring

[简体中文](workflow-text-first.zh-CN.md)

Choose the simplest permitted approach before authoring. Use [Guided Entry](guided-entry.md) when an operator can transfer ordered, reviewed answers directly. Use a manual workflow (`destination: null`) for local collection and verification. Add destination configuration only for a permitted transfer whose expected reuse justifies the effort. [Optimal Automation](optimal-automation.md)

Use a blank VeraFlow form for fields, instructions, translations, verification rules and outputs. Use workflow JSON for collection, transformations and policy. A destination definition describes the approved website states and exact mappings. Author definitions in JSON or JSON5. Registered definitions can be inspected as strict JSON. The CLI, Studio and dashboard share the same definitions, validation, and execution rules.

Studio is useful for everyday form and output editing. Use the dashboard to monitor collection, review records, authorize pinned revisions and recover from interrupted attempts. Choose **Create form** for a quick ad hoc form or **Workflow Studio** for a reusable definition.

## Try a fictional tour request

From the source checkout with Node.js 24 and the Playwright Chromium browser installed, start the controlled fixture in one terminal.

```sh
node --import tsx examples/source/multipage/serve.ts
```

In a second terminal, inspect its form reveal and validate the complete translated workflow. The supplied destination file also works as an inspection draft. When authoring a new destination, its final page may have empty mappings during discovery. Registration still requires final mappings.

```sh
vf_state=$(mktemp -d)
vf_example=examples/source/multipage

scripts/veraflow workflow-discover http://127.0.0.1:8766/normal/tour \
  --destination "$vf_example/tour.destination.json" \
  --acknowledge --state "$vf_state" --json-errors

scripts/veraflow workflow-validate "$vf_example/tour.workflow.json" \
  "$vf_example/tour.vf" --json-errors

scripts/veraflow workflow-add "$vf_example/tour.workflow.json" \
  "$vf_example/tour.vf" --state "$vf_state"

scripts/veraflow workflow-inspect tour --revision 1 --state "$vf_state"
```

On Windows, use a fresh temporary directory for `--state` and run the CLI as `node scripts/veraflow`. Use `workflow-validate --destination FILE` when the workflow references a separate configuration by fingerprint. For PDF validation, use the state directory containing its pinned assets.

The [workflow](../examples/source/multipage/tour.workflow.json) embeds the [destination](../examples/source/multipage/tour.destination.json) and uses a [sample questionnaire in Simplified Chinese](../examples/source/multipage/tour.vf). Discovery reports **Listing** with no mapped fields, a candidate button `#open-tour`, and then **Tour notes** at the same URL with the exact label `Notes`. The form maps the stable ID `notes` to that control and requires an independent check. It presents the label 看房备注 to the respondent.

Discovery performs initial navigation and can follow explicitly approved navigation-only steps from the draft. It returns observed controls, locator candidates, identity markers and transition candidates as JSON. It stops at the first mapped page or the final page. The approval flag acknowledges contact with the given destination. Use only sites and interactions you are authorized to inspect. Discovery omits entered values and blocks non-GET requests and cross-origin traffic. A permitted GET or action can still have effects. Normal execution additionally requires workflow authorization and verification. If a browser closes mid-interaction, check the destination for saved changes before acknowledging a retry.

To exercise the rest of the fictional workflow, start `workflow-worker --state "$vf_state" --dashboard-port 0` and use the printed dashboard. Create an instance and prepare the offline questionnaire. Open the request in VeraFlow Web, export the standalone questionnaire, return a fictional response, and import it. Verify the response independently. Authorize the exact destination fingerprint, then queue and review the populated page. `workflow-status` shows state and readback, and `workflow-record` exports the private validated record. Final submission is manual.

## Inspect interactively

Open **Destination builder** in the local worker dashboard, enter an authorized URL, and choose **Open inspection browser**. This works before loading a VeraFlow form or adding mappings. For the local fixture above, use `http://127.0.0.1:8766/normal/tour`.

1. Choose **Capture current state** to record the listing.
2. Choose **Interact manually**, then click **Open tour form** in the inspection browser. After **Notes** appears, capture the current state again.
3. Choose **Copy discovery JSON**. Use **Download discovery JSON** if the clipboard is unavailable. For a single current observation, you can copy directly without capturing first.

The report keeps up to eight states in the order you capture them. Several states can share a URL. Controls, choices, identity markers and transition candidates are observations you can use to propose mappings and transitions. Execution still requires review and separate authorization. The report omits entered values, browser session credentials and URL query strings. Review website-provided labels and choices before sharing. Stop if the destination refuses or limits access.

## Work with an external AI assistant

Share the schema documentation, an authorized destination URL, the intended respondent language, your instructions and a reviewed discovery report. Ask the assistant to propose an ordinary .vf form and workflow JSON or JSON5. Keep these distinctions visible.

- **Observed** comes from discovery. Review labels, available choices, locators and identity markers before sharing.
- **Proposed** includes field meaning, translations, intended navigation and mappings. Ask the assistant to mark uncertain mappings and leave unknowns unresolved.
- **Approved** means a person reviewed the questionnaire wording and mapping semantics. Validate the files, then register a revision. Execution approval stays tied to the exact destination fingerprint.
- **Checked** means runtime verification and readback actually ran. It describes a point-in-time result.

Keep private response records, session details and credentials out of AI prompts. The CLI and worker run locally and use no AI provider. See the [CLI guide](cli.md), [destination specification](multipage-destinations.md) and [workflow automation guide](workflow-automation.md).
