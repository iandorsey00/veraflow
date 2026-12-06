# Workflow Studio

[简体中文](workflow-studio.zh-CN.md)

On Desktop, open **Workflow Studio** from **Recently opened forms**. Define fields and their independent verification requirements, then add the outputs you want available. In **Outputs**, use **Insert field** or **Insert condition** for common templates. The editor also accepts existing [VeraFlow template syntax](veraflow-language-reference.md), including sections and multiline conditions. Give each output a name. To keep an output optional to use, leave it in the output picker and choose it only when needed.

Choose **Review** to validate the definition, then **Use form** to open it in the regular Desktop form or **Save VeraFlow form** to reuse it later. The saved file is an ordinary `.veraflow` definition. Desktop authoring, verification, and output generation do not require a worker or a provider connection.

## Add automation when needed

Open **Workflow Studio** from the worker dashboard and load the same blank form. You can also use **Open in Studio** on an existing workflow revision. **Automation** offers native offline questionnaire files or an optional Google Forms connection, exact-match replacements, and execution policies. The worker applies configured replacements to incoming records before evaluating readiness. Existing advanced source mapping and collection scope remain attached when editing a registered revision.

Review and register the revision. In workflow JSON, `destination: null` keeps the workflow manual. An instance can collect and verify values, then offer its prefilled form for local review and output. Choose **Choose destination** after registering to hand that same workflow and form to the existing Website, Fillable PDF, or Visual PDF builder. The builder registers a new revision with the destination. **Return to Studio** shows the registered result. Previous revisions and their authorization remain unchanged. Verification and separate destination authorization still gate execution, and final review remains manual.

Studio keeps a definition draft locally in the same app or dashboard browser profile. Load blank forms for authoring. To work with responses, import them into a workflow instance or open them in Desktop. Export a workflow JSON alongside its matching form to move an advanced definition. The existing **Add workflow** and CLI can import compatible workflow JSON. PDF destinations also require their pinned assets in the worker state folder. Plain-text templates stay single-output when edited in Studio. Advanced existing form metadata is retained, and unchanged imports keep their original bytes.

Phase 5 can improve draft transfer between Desktop and the dashboard and make inherited advanced field and output settings easier to inspect. Studio currently uses the existing form file for transfer and preserves those settings.

## Fictional support workflow

Run Desktop from the source checkout, or use your installed test build when available. For the source build:

```sh
npm ci
npm run desktop
```

Run a separate local worker for the automation part of the example:

```sh
vf_state=$(mktemp -d)
node scripts/veraflow workflow-worker --state "$vf_state" --dashboard-port 0
```

On Windows, use a fresh temporary directory for `--state`. Open the dashboard URL printed by the worker.

1. **Author and use a simple form.** In Desktop Studio, define Ticket ID, a multiline Summary, and the Boolean Service is blocked. Require verification for Ticket ID. Add Ticket documentation, Troubleshooting prompt, and Engineering escalation. Use **Insert condition** on the last output to include a priority line when the Boolean is true. The [sample form](../examples/source/workflow-studio/support-triage.vf) has the exact template text. Choose **Use form**, fill the [fictional record](../examples/source/workflow-studio/support-triage.source.json), verify `VF-2048`, and cycle through all three output previews.
2. **Add optional automation.** Save the blank form and open it in the dashboard Studio. Use **Offline questionnaire file**, then register and choose **Choose destination → Fillable PDF**. Load [support-intake.pdf](../examples/source/workflow-studio/support-intake.pdf) and map Ticket, Summary, and Blocked to Ticket, Summary, and Urgent. Review and register the next revision. Create an empty instance and prepare a native request. Open it in [VeraFlow Web](../apps/web/docs/collection.md), export the standalone questionnaire, and return the fictional values. Import the response into the same workflow.
3. **Check persistence and gates.** Reload the dashboard, reopen the saved revision in Studio, and check that all outputs and the Ticket verification rule survived. Verify Ticket ID independently. Queue execution and confirm generation still requires authorization for the attached PDF revision. Authorize it, download the output, and confirm Ticket `VF-2048`, the summary, and the checked Service is blocked box. The earlier revision can still download a prefilled form for local outputs.

```sh
node --import tsx --test tests/workflow-studio.test.ts && npm run test:ui -- --workers=2 workflow-studio
```

The larger workspace keeps stage navigation and footer actions visible as you scroll. New fields suggest an ID from the label until you edit the ID or leave Fields. Existing IDs stay stable when labels change. Use **Move up** and **Move down** to order declared fields. Update references flagged by Review after changing or removing an ID. For advanced mapping and diagnostics, use the [text-first guide](workflow-text-first.md).

After loading a file, Studio shows its filename and collapses the replacement picker. Review identifies which outputs still use a renamed or removed field. After registration, create an instance directly or choose an optional destination.
