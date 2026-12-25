# Google Forms adapter

[简体中文](google-forms.zh-CN.md)

## Local development

Run the checks before changing or deploying the script.

```sh
cd ~/dev/veraflow-integrations
npm ci
npm run check
npm run check:contract -- ../veraflow
```

`npm run check` checks server scripts against the Apps Script syntax profile and unavailable browser and Node.js globals, parses the dashboard JavaScript, runs exchange unit tests, and exercises Google Forms, Drive, locks, properties, and triggers with mocks. No Google sign-in is needed. The optional contract check reads a temporary snapshot of VeraFlow at `8c43c11`; it needs the pinned revision available locally and VeraFlow's dependencies installed.

The deployable directory is `google-forms/`. Its server files are plain Apps Script V8 scripts. Momoa is already vendored. To regenerate it from the pinned npm release, follow these commands from the repository root.

```sh
momoa_work=$(mktemp -d)
npm pack @humanwhocodes/momoa@3.3.13 --pack-destination "$momoa_work"
tar -xf "$momoa_work/humanwhocodes-momoa-3.3.13.tgz" -C "$momoa_work"
node scripts/vendor-momoa.cjs "$momoa_work/package/dist/momoa.cjs"
npm run check
```

The vendor script checks the upstream distribution's SHA-256, then uses the pinned esbuild version to lower it to ES2020. Explicit feature overrides lower class fields, private members and static blocks. The generator checks the result before writing it and retains the `momoaParse_` interface. The checked-in server scripts need no build tools in Apps Script. Local checks cover the documented restrictions. The isolated clasp push and acceptance test verify Google's actual parser and services. [Apps Script V8 restrictions](https://developers.google.com/apps-script/guides/v8-runtime#v8_runtime_limitations)

## Fresh installation and live acceptance

Use a standalone sandbox project under the Google account that will own its triggers and response folder. The original experimental account, forms and Drive folders are unnecessary. The account must be allowed to create Google Forms and Apps Script web apps.

1. Enable the **Google Apps Script API** in [Apps Script user settings](https://script.google.com/home/usersettings) for the deploying account. Install clasp 3.4.1 using the commands below. Sign in as that account using the clasp login flow. Keep OAuth client files, credentials and Script IDs private. Apps Script scopes in the manifest are separate from the authorization clasp needs to manage source.
2. From the repo root, stage a copy in a new directory. Verify that clasp shows only the manifest, dashboard and four JavaScript source files. `clasp push` replaces the target project's source.
3. Open the editor, verify **Drive API v3** appears under **Services**, and run `setupResponseFolder` once to authorize the script and create a private folder called **VeraFlow Collection Responses**. If the script uses a standard Google Cloud project, enable Drive API in that project as well. The adapter reuses its configured folder on later runs. [Advanced Google services](https://developers.google.com/apps-script/guides/services/advanced)
4. In the editor use **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Only myself**. Open the resulting `/exec` URL as the deploying user and use the dashboard to choose a recovery interval if desired. Keep the administrative URL private. Share only the individual form's respondent URL with respondents.

```sh
cd ~/dev/veraflow-integrations
npm ci
npm run check
npm install -g @google/clasp@3.4.1
clasp login
integration_repo="$PWD"
acceptance_dir=$(mktemp -d)
cd "$acceptance_dir"
clasp create-script --type standalone --title "VeraFlow Forms Acceptance"
cp "$integration_repo"/google-forms/{.claspignore,appsscript.json,Code.js,Exchange.js,Momoa.js,Recovery.js,Index.html} .
clasp show-file-status
clasp push
clasp open-script
```

The manifest grants `forms` for questionnaires and submissions, `drive.file` for the adapter's own folder and exports, and `script.scriptapp` for triggers. Keep the web app running as the owner with access limited to the owner. Use the same Google account for maintenance. Apps Script installation triggers belong to the account that installed them.

### Acceptance checklist

1. In the deployed dashboard, upload [the fictional collection request](../examples/collection-request.json), then upload it again. Check that the same form is returned and only one submission trigger exists. Attempt to upload a copy with a changed label and the same request ID. Expect a conflict.
2. Confirm the form is unpublished. Review all eight questions in the editor, then explicitly **Publish**. Set the responder access intended for the test and verify the respondent URL from an appropriate second account or signed-out session. Verify a second account cannot open the **administrative web app**.
3. Submit the fictional [example values](../examples/collection-response.json). For notes enter `第一行`, a blank line, then `第二行`. Select **是 / Yes**, **在职**, and **西部 / West**. Use `2024-02-29` and `+001.250e2`. Confirm the resulting Drive file has the same field values as the example and has a generated response ID and submission timestamp.
4. In this sandbox only, remove the form's `onCollectionSubmit` trigger in the Apps Script Triggers page. Submit a second fictional response. Run dashboard **Run recovery and reconcile triggers**. Verify the missed file and a single replacement trigger. Run **Run full recovery** repeatedly until it finishes. File counts should stay stable.
5. Use **Close questionnaire**. Verify the respondent URL no longer accepts submissions, previous files remain, and the trigger is gone. Run another sweep and verify the closed form stays closed with no new submission trigger. Optional scheduled recovery can be verified in Apps Script **Executions** after its chosen interval.
6. For a true Desktop round trip, generate a registered fictional request from a private VeraFlow working record. Upload that request, submit and export once, and import the resulting JSON into the original Desktop record. Review the proposed changes before choosing what to apply. The static example has no registered Desktop record.

To compare a downloaded response from step 3 with the fixture, put the downloaded file in a private folder and run this from the repository root.

```sh
cd ~/dev/veraflow-integrations
response_file="/absolute/path/to/downloaded-response.json"
node - "$response_file" <<'JS'
const fs = require("node:fs");
const assert = require("node:assert/strict");
const result = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const expected = JSON.parse(fs.readFileSync("examples/collection-response.json", "utf8"));
assert.equal(result.format, expected.format);
assert.equal(result.version, expected.version);
assert.equal(result.requestId, expected.requestId);
assert.match(result.responseId, /^[a-f0-9]{64}$/);
assert.equal(new Date(result.submittedAt).toISOString(), result.submittedAt);
assert.deepEqual(result.fields, expected.fields);
console.log("Live response matches the fictional fixture.");
JS
```

## Operating questionnaires

- **Create and publish.** Generate a collection request in VeraFlow and save the originating private working record. Upload only the request JSON. Wait for a registered draft, open its editor, review it, and publish it manually. Keep private records, prefilled information, VeraData vaults, histories and credentials out of uploads. Check responder permissions before sharing a link.
- **Collect and review.** Download the JSON files from the private response folder and open them through VeraFlow Desktop's **Import collection response** action on the originating record. The adapter does no automatic import, application, verification or approval.
- **Monitor.** Refresh the dashboard for state, links, submission trigger status, the last recovery window, and sanitized errors. The recovery display may show the stable response ID to correlate a failing submission with an expected export. Inspect private answers only in Forms and the authorized response folder.
- **Recover.** **Run recovery and reconcile triggers** checks up to three questionnaires per invocation, rotating across eligible registrations. A schedule runs the same sweep every 5, 10, 15, 30 or 60 minutes. It rechecks a 48-hour overlap behind the last completed scan, including time the schedule was offline. **Run full recovery** starts from the beginning and resumes unfinished batches. Use it for a submission that becomes visible outside the overlap. Each form processes up to 25 submissions per batch with a time budget and a durable timestamp-plus-ID cursor. The cursor stays before a failed export and the dashboard reports the error. Resolve it and retry. Scheduled recovery resumes unfinished full scans. Keep filenames and their response folder stable for deduplication.
- **Close.** Closing unpublishes the form, or disables responses on older Forms. It exhausts a full scan before removing the submission trigger. If the scan is incomplete or fails, leave the form in **Closing**, fix the issue and retry. Scheduled recovery can finish closure and checks for late submissions during the 48-hour tail. Closed questionnaires stay registered and can still be recovered manually. Closing a Google Form leaves the originating private VeraFlow request open until you close it in VeraFlow.
- **Suspend or remove.** Close each questionnaire and recover the remaining submissions. Disable scheduled recovery, archive its deployment under **Manage deployments**, and verify no adapter triggers remain under the deploying account. Preserve any forms, exports, or private backups you still need. The adapter never deletes Google Forms or response files.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Creation in progress | Re-upload the same request to continue. Leave an unfinished draft unpublished and avoid editing its items. |
| Creation needs review | Search Drive for the unpublished draft with the request ID in its title. If found, copy the form ID from `/forms/d/<id>/edit`, attach it, then re-upload. If you confirm no draft exists, clear the interrupted attempt and re-upload. If more than one candidate exists, verify their ownership and contents before choosing. |
| Folder missing or export failed | Check Advanced Drive is enabled and restore access to the original folder. Check Apps Script and Drive quotas. Run recovery again. Retain the configured folder and pending export properties during recovery. |
| Missing trigger or trigger quota | Close a completed questionnaire or remove an unused trigger owned by the deploying account. Run recovery and reconciliation. Scheduled recovery itself consumes one trigger slot. |
| Invalid answer, unknown item or choice | Check Forms for the referenced submission and compare the form with the original request. Restore altered choices or layout. An inherently invalid submission may require a corrected submission or a local VeraFlow follow-up. Preserve the original in an authorized location before making any manual disposition in Forms. The batch stops at the failed submission, and the adapter does not skip or delete it. |
| Reused request ID conflicts | Use the original request or generate a fresh request and ID in VeraFlow. Registrations from the experimental adapter have no fingerprint and cannot be reused by re-uploading. |
| `DRAFT_METADATA` | A pending questionnaire record is invalid. Compare the script properties with a private backup. Keep the values private and leave the Experiment 8 `REQUEST_FOLDER_ID` property in place. |
| Scheduled recovery paused or delayed | Check the trigger and Apps Script Executions, then run recovery from the dashboard. Run full recovery for older submissions outside the overlap or to finish reconciling a historical form. |

The adapter records the intention to create a form before calling Google Forms. A timeout between service creation and durable recording can require operator resolution. Form builds, exports and closures span several Google services. A successful step can remain in place even when a later step fails.

## Upgrading and rolling back

1. Finish any experiment in progress and retain a private backup of its Apps Script source, deployment version, registrations and response folder details. Record the live forms and triggers via the dashboard or Apps Script editor. Keep ID values and sources with account-specific data outside Git.
2. For the existing project, verify its binding without sharing the ID. From the integration checkout run `cd google-forms`, `clasp show-file-status`, then `clasp push` when ready. Use **Manage deployments** to update its private web app to a new version. Existing installable triggers run project code and can see changes to the saved head, so choose a maintenance window.
3. Keep the existing `FORM_…` registrations and `RESPONSE_FOLDER_ID`. If the Experiment 8 project still has `REQUEST_FOLDER_ID`, leave it in place. The adapter ignores this obsolete property when listing pending questionnaires and leaves the associated Drive folder intact. Legacy forms continue using their existing item IDs and response IDs. The adapter infers legacy multiline layout from the registered form item's control, and applies v1 rules to newly exported answers. Closed lifecycle metadata is stored separately. Use a new native request ID for a replacement questionnaire.
4. To roll back the dashboard, repoint its deployment to the prior version. To roll back trigger code, restore the saved project source as well. Pause scheduled and affected submission triggers before doing this. The experimental script has no fingerprint or closed-state support and cannot correctly export the new choice mappings. Keep the new forms unpublished or paused during rollback, and avoid running the experimental trigger installer against mixed registrations. Preserve all registration, recovery and response data for resuming with the new version. Verify which code is serving the web app and which code the triggers execute before reopening collection.

For direct Forms REST polling, use the [Forms REST adapter](../forms-rest/README.md). This guide covers the manual Apps Script alternative.
