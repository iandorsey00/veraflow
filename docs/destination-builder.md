# Destination builder

[简体中文](destination-builder.zh-CN.md)

[Visual PDF destinations](visual-pdf-destinations.md) covers placing fields on non-fillable PDFs and scans.

[Fillable PDF destinations](pdf-destinations.md) explains how to fill a local PDF from a verified record and review it in a PDF reader.

[Multipage destinations](multipage-destinations.md) covers ordered pages, intermediate authorization, and recovery.

Open **Workflows → Destination builder** in VeraFlow Desktop or in the local dashboard started by `scripts/veraflow workflow-worker`. Select a blank VeraFlow form or a registered workflow revision to use its field names, IDs, and option IDs. Enter the exact address of a destination you are permitted to inspect. The browser opens in its own temporary Chromium session.

The builder displays the loaded filename or workflow revision and its field count. Use **Replace form** to choose a different file. If inspection fails to load or initialize, follow the dashboard's retry message. For repeated failures, check the worker terminal for a diagnostic code. The diagnostic omits website content, addresses, and access keys.

Click a control in the inspection browser or choose it from **Discovered controls**. VeraFlow outlines the selection. In selection mode, clicks select controls without changing their values. **Interact manually** lets you reveal controls that depend on a choice you make. Return to selection mode and refresh the list after a change. Only use fictional data for a trial. Opening a website or interacting with it can trigger requests or other effects. Inspection blocks form submission, page navigation, cross-origin requests and write methods, but a same-origin GET can still have effects. Inspection uses no existing sign-in session and does not collect current input values.

Choose **Map selected control**, then select a native field. Map each option ID to the destination option for dropdowns and radio groups. The editor shows destination labels and exact values. Checkbox fields use native booleans. For dependent controls, choose an earlier mapped field and the value that makes the operation apply. Mark the control as dynamic if it appears later and optional if the mapped native input can be absent. The order controls let you move mappings before validation. An inapplicable control can still contain a previous value. VeraFlow's existing executor checks for this.

Review the destination name, ID, revision, exact page title, and identity marker. A marker should uniquely identify the page, such as a labeled region or an identified form container. It helps catch accidental page changes. **Advanced settings and JSON** contains the field and run time limits, a readiness selector, and a JSON/JSON5 editor. Import an existing definition there to edit it. If you select a registered workflow, **Open pinned destination** loads its current definition into the draft. Discovery covers ordinary text, email, URL, telephone and search inputs, textareas, single selects, radios and checkboxes. Custom controls and framed pages are outside this scope. Hidden, disabled, or read-only controls need to be available and writable for interactive validation. When labels are duplicated, try a suggested unique ID, name, or stable data attribute. Supply a custom Phase 3A locator if the suggestions cannot identify the control reliably.

**Validate destination** checks the existing specification, native field compatibility, page identity, locator uniqueness and destination choices. Review warnings for unmapped native and required destination fields. Validation checks the page as it is now. Actual runtime behavior and readback are checked during authorized autofill. Export produces canonical JSON with the existing destination format. For file-based workflows, `scripts/veraflow workflow-destination FILE` checks the file and prints its fingerprint. Use it with `workflow-add --destination FILE` when your workflow references the destination by ID, revision and fingerprint. [Configurable destinations](configurable-destinations.md)

The dashboard keeps the draft in the browser for its local address and port. Reopen the builder in the same browser profile and at the same address to recover it. Re-select the native form or workflow after reloading. The browser connection and live discovery are temporary. Export validated work that you want to keep across browsers or ports. To change a registered configuration, start a new destination revision and register a new workflow revision. VeraFlow keeps the old pinned configuration and fingerprint. The new workflow revision requires its own authorization. A registration from a blank form uses native-file collection and manual autofill queuing. Register from an existing workflow revision to carry forward its other settings.

## Fictional housing walkthrough

Use Node.js 24 and a source checkout. Run setup once. The fixture and worker remain running in separate terminals.

```sh
npm ci
npx playwright install chromium
node examples/source/destinations/serve.ts
```

```sh
STATE="$(mktemp -d)"
scripts/veraflow workflow-worker --state "$STATE"
```

1. Open the private dashboard link printed by the worker. Open **Destination builder**, choose `examples/source/destinations/housing.vf`, set the destination ID to `housing-experiment`, and open `http://127.0.0.1:8765/housing.html`.
2. Click **Pets** in the inspection browser. Confirm it is outlined and stays unchecked. From the dashboard use **Interact manually**, check **Pets** with the mouse, and return to selection mode. **Pet description** should now be available.
3. Map the controls using the table below. Place **Pets** before **Pet description** and set the latter to dynamic and conditional on `has_pets` equaling `true`.
4. Validate the configuration. Confirm that the title and identity marker match the fixture. Export the JSON and note its fingerprint. Register the workflow from the builder.
5. In **Workflows**, create an instance and supply `examples/source/destinations/housing.source.json`. Check that the instance waits for independent verification and that autofill still requires authorization. Verify the name against the fictional reference `陈 Example`, explicitly authorize the pinned destination, and choose **Queue autofill**.
6. Open **Review populated page**. Expect seven readbacks with zero mismatches, budget `+001.250e2`, and pet description `一只猫`. **Not submitted** can coexist with **AUTOSAVED** because a site can persist data before submission. Leave final submission to the operator.
7. In the builder, use **Start a new destination revision** in advanced settings. Choose the original registered workflow as the field source, change the display name, validate, and register the next workflow revision. Confirm that it needs its own authorization and the original revision still has its original fingerprint and authorization.

| Website control | VeraFlow field    | Choice values                      |
| --------------- | ----------------- | ---------------------------------- |
| Applicant       | `full_name`       |                                    |
| Budget          | `budget`          |                                    |
| Property        | `property`        | Apartment → `APT`, House → `HOUSE` |
| Furnishing      | `furnishing`      | Furnished → `F`, Unfurnished → `U` |
| Pets            | `has_pets`        |                                    |
| Pet description | `pet_description` |                                    |
| Notes           | `notes`           |                                    |

Afterward, close the inspection session, stop both terminals with Ctrl+C, and remove the temporary state directory when you no longer need the evidence.

Run the automated acceptance checks after setup with one command. They start and clean up their own fixtures, dashboards and state, and also cover the employment destination.

```sh
npm run test:ui -- --workers=2 destination-builder
```

To check just inspection startup through the actual source-checkout worker, run:

```sh
npm run test:ui -- destination-builder-runtime
```

The regression starts the worker with `--dashboard-port 0` for a free loopback port and `--headless` for Chromium without a visible window. For interactive use, omit both flags and open the URL printed by the worker.

If you paused the walkthrough after an inspection startup error, restart the worker with the same `--state` directory. Use the new private dashboard link, reselect the blank form, and resume at **Open inspection browser**. Keep the existing fixture server if it is still running.

## Focused authoring acceptance

Use a distinct destination control for each mapping. Even when a conditional mapping is skipped, readback checks its control for a stale value. Two mappings to the same control can make those checks conflict.

Use the existing fictional housing setup to check authoring behavior. Make a new draft or use a new revision to preserve the previous version.

1. Map **Property** and **Furnishing**. Try saving with an option blank, then confirm each suggested match explicitly. Check that the field and destination control appear together in the mapping list.
2. Start a new mapping for **Notes**, then select **Pet description** in Chromium before saving the new mapping. The builder should ask you to review the changed selection. Try mapping Notes to the already mapped Pet description and confirm the conflict names both fields. Select **Notes** and save it to its distinct control.
3. Close the inspection browser, then validate. Use **Reopen inspection browser** and follow the conditional-field guidance to reveal Pet description manually. Validate and export again.
4. Register the revision, then choose **New instance** and load the fictional housing source. Confirm the dashboard takes you to exactly one new instance and the builder still has its mappings.

Run the visual and source-checkout checks together with `npm run test:ui -- --workers=2 destination-builder`. They cover both fingerprints and authorization isolation, as well as the seven housing readbacks without final submission.

## Safari acceptance and CSP compatibility

To check authoring in installed Safari, use the source-checkout worker and the fictional housing configuration.

1. Edit Property, clear one choice, and try to save. Confirm the error appears beside Save mapping and the other choice stays set.
2. Restore the choice and save successfully.
3. Start a new mapping, choose its native field, then switch the selection in Chromium before saving. Confirm that the editor identifies the selection change, keeps the native field, and leaves the saved mappings intact.
4. Confirm that moving focus between controls produces no error.

For the automated WebKit dashboard check, install Playwright WebKit with `npx playwright install webkit`, then run:

```sh
VERAFLOW_AUTHORING_WEBKIT=1 npm run test:ui -- --workers=2 destination-builder.spec
```

The automated check uses WebKit with a separate Chromium inspection browser. It verifies that no dashboard stylesheet violations fire during the tested flow and confirms that the observer detects an intentionally blocked stylesheet afterward.

Installed Safari may report an inline `style-src-attr` warning when HTML is inserted even if the resulting DOM has no inline style attributes. The snippet below isolates that browser behavior from the VeraFlow renderer. Keep the dashboard’s strict CSP enabled.

```js
(() => {
  const test = document.createElement("div");
  document.body.append(test);
  test.innerHTML = '<input type="file"><select><option>Test</option></select>';
  test.remove();
})();
```
