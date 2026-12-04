# Operating VeraFlow

[简体中文](workflow-operations.zh-CN.md)

Start with the [Optimal Automation Principle](optimal-automation.md). Reuse current, authorized information and ask only for missing or outdated answers. Compare one-time setup, preparation for each workflow, routine execution, review, and maintenance and recovery. For a few straightforward questions, a translated message can save more time than setting up a provider. Scan for restrictions and verification needs before choosing any destination interaction.

## Set up one operational host

Choose a trusted computer that can remain available during remote work. Install the current compatible VeraFlow source and Node.js 24 there. For Google Forms, use the adjacent VeraFlow Integrations v0.2.0 checkout and install its Forms REST dependencies once. See [Google Forms setup](questionnaire-connection.md#setup-and-authorization) for the release baseline. Use a complete VeraFlow dependency install. Installing Playwright's Chromium browser is a separate step for browser automation. Manual transfer and questionnaire operations work without launching Chromium.

From the source checkout, use `scripts/veraflow` wherever this guide says `veraflow`. The launcher can also be called by its absolute path from another directory. Keep the operational workspace separate from both repositories. On macOS the existing default is `~/Library/Application Support/VeraFlow/Workflows`. Windows uses `%LOCALAPPDATA%/VeraFlow/Workflows`, and Linux uses `$XDG_STATE_HOME/veraflow/workflows` or `~/.local/state/veraflow/workflows`. If you already use a private workspace, use `VERAFLOW_WORKFLOW_HOME` consistently or supply the same `--state` to the worker and each workflow command. Explicit selection takes precedence. Changing a checkout or starting a new chat does not move this state.

```sh
veraflow workflow-doctor
veraflow workflow-worker
```

Start the worker only when its dashboard, Google Forms operations or automatic inbox polling are needed. Leave one worker running for the chosen workspace. For a different local dashboard port, use `workflow-worker --dashboard-port 0`. The CLI selects the existing worker for that workspace. Keep the printed dashboard URL private. The worker removes its local connection file on normal shutdown. A stale connection file is ignored.

Use `workflow-doctor --json` for a compact, shareable diagnostic without private paths, IDs, links, records, or secrets. It reports the local workspace, worker, adapter, authorization, and optional capabilities. It does not initialize a workspace. The default checks only local state, including the running worker’s last known authorization status. With permission to contact Google, use `workflow-doctor --live` to test authorization. A valid Google grant still leaves the Forms API and each form’s permissions to be checked during the requested operation. Output availability for Guided Entry refers to the inspected source version. Launch the matching Desktop release for interactive Guided Entry.

## Prepare and collect

| Method                             | When to use it                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Existing structured record         | The necessary values are current and can be reused with authorization. VeraData can provide flat JSON and evidence. |
| Translated message or answer sheet | A few questions can be answered with less work through an existing, authorized channel.                             |
| Standalone VFW questionnaire       | Offline access, portability, or provider independence matters.                                                      |
| Google Forms                       | Structured remote responses justify the setup and an operational connection is available.                           |
| Direct destination entry           | Sensitive values, official verification, or consent belong at the destination.                                      |

Reuse the existing definition and instance when appropriate. For a new definition, use existing JSON/JSON5 and blank form formats. Run `workflow-validate WORKFLOW FORM`, then `workflow-add WORKFLOW FORM` and `workflow-create WORKFLOW_ID`. Use [native request and response tools](cli.md#collect-and-review-a-working-record) for standalone collection. A provider-side draft consumes an external resource. With approval, use `workflow-questionnaire INSTANCE create`, then review its editor view. Publication requires separate approval and `publish --acknowledge`. Return a respondent link only after confirming publication and access. Sending the link is a separate action. Review and validate recovered answers before preparing the destination-ordered output or copying values in Guided Entry.

On interruption, inspect the existing request and provider status before retrying. A pending or uncertain creation can have produced an external draft. Recover the existing form and responses with [the recovery procedure](questionnaire-connection.md#recovery-and-cli). Keep the same request and connection. If Google is unavailable, explain the blocker and agree on an alternative when it changes the respondent experience or privacy. A native file, translated message, or human-controlled entry may still solve the task.

For manually operated destinations whose questions appear in stages, capture each reachable screen, save a private editable draft, and prepare named outputs in the destination language as each stage becomes ready. See [staged Guided Entry on iPhone](mobile-guided-entry.md).

## Reusable handoff for an assistant

> Help someone who prefers [respondent language] complete this form in [destination language]. Choose the simplest permitted method. Reuse approved facts, ask only what is missing, and prepare a validated questionnaire for my review. Use the existing collection connection if it makes the task easier. Keep destination entry human-controlled. Ask before creating an external draft or publishing it. Keep the work outside repositories.

1. Identify the requested outcome, authorized sources and destination restrictions. Choose an automation level by function, including entirely manual work where appropriate. Use the destination’s order, choice meanings, optional fields and visibility rules. Mark any interpretation that needs review.
2. Check readiness in the existing workspace. Reconfirm changing values and prepare the smallest set of missing questions. Generate and validate definitions in that workspace. Show the proposed collection method, review artifact and any next approval in one response.
3. After approval, use the existing lifecycle to create a draft or prepare a local artifact. Keep publication, sharing, recovery and validation explicit. On an uncertain result, inspect before any retry. Prepare verified, destination-ready values and leave credentials, official attestations, and submission to the authorized person.

An ordinary usage request authorizes operational work in the private workspace. Source changes, dependency changes, repository edits, integrations and architecture changes require a separate development request. Explain a demonstrated capability gap and the simplest alternative.

## A second computer and recovery

Use the same compatible source and adapter releases with a separate private workspace. Synchronize source through Git. Configure the Desktop OAuth client through the local dashboard once and authorize in a browser running on that computer. A remote chat can run local commands and return review artifacts, while Google’s loopback callback requires a browser on the worker host. The remote chat connection does not establish browser access.

For recovery, back up the operational workspace privately with the worker stopped. Exclude its runtime connection file. The database retains definitions, instances, requests, form associations and recovery checkpoints. The credential store separately retains the grant associated with the connection ID. A copied database does not establish authorization on another computer. Prefer independent connections, and get explicit approval before moving existing state or replacing any connection with linked forms. Keep screenshots, records, OAuth client files, tokens and private links out of Git and shared logs.
