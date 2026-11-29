# Google Forms REST questionnaires

[简体中文](questionnaire-connection.zh-CN.md)

Workflows can create an unpublished Google Forms draft, publish it after explicit review, poll Google for responses and recover outstanding answers before closing intake. The worker runs from a source checkout and uses the Integrations adapter. The existing manual Apps Script upload and Drive inbox remain available for separate manual requests.

## Setup and authorization

The worker and CLI run from the VeraFlow **v0.32.0 source checkout**. Install **VeraFlow Integrations v0.2.0** alongside it. The packaged desktop app opens the dashboard and requires an independently running worker. It does not contain the worker, Node.js, Chromium, or the REST adapter.

If you need both checkouts, run these commands from a parent directory with those names available.

```sh
git clone --branch v0.32.0 https://github.com/iandorsey00/veraflow.git veraflow
git clone --branch v0.2.0 https://github.com/iandorsey00/veraflow-integrations.git veraflow-integrations
cd veraflow
```

1. In a Google Cloud project you control, enable the **Google Forms API**. Configure the OAuth consent screen and list your account as a test user if the project uses External Testing. Download a **Desktop app** OAuth client JSON file. Keep the download private.
2. Use Node.js 24 with the two source checkouts next to each other. Stop any previous workflow worker and run these commands from the VeraFlow checkout.

   ```sh
   npm ci
   (cd ../veraflow-integrations/forms-rest && npm ci)
   npx playwright install chromium
   scripts/veraflow workflow-worker --state "$HOME/.veraflow-questionnaire-demo"
   ```

3. Open the worker’s local dashboard URL. Use it in an ordinary browser such as Safari, Chrome, or Edge. Under **Google Forms connection**, choose **Configure connection** and select the Desktop OAuth client JSON. Click **Connect Google account**, follow **Continue to Google in your browser**, and approve access in Google. Return to Workflows and choose **Test connection**.

The adapter uses Google’s installed-app OAuth flow with PKCE and a loopback callback. It requests only `drive.file`. The client details and refresh token are stored in the operating system credential store. The local database holds an opaque connection ID, form and question mappings, and workflow state. A restart refreshes access automatically while the Google grant remains valid. **Disconnect session** pauses polling and keeps the saved credentials. **Remove configuration** deletes VeraFlow’s local credential entry. Existing managed questionnaires stay associated with their original connection. Manage the Google grant itself from your Google account. [Google Desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)

External Testing refresh tokens with `drive.file` expire after seven days. Longer unattended use requires an eligible Internal project or a properly configured production OAuth consent screen and any review required by Google. Other events can also invalidate grants. Reconnect through the system browser when VeraFlow requests authorization. [Google token expiration rules](https://developers.google.com/identity/protocols/oauth2/#expiration)

REST mode needs no Apps Script deployment, submission trigger, or Drive synchronization. To keep a separate manual inbox in the same worker, pass its directory as the optional positional argument. Use the [Phase 1 manual walkthrough](workflow-automation.md) for the Apps Script request upload.

## Dashboard

**Worker and connections** shows the worker, Google authorization, and global autofill separately. Workflow-level pause and destination tests are under **More actions** on the definition. Each instance shows its current blocker, its next action, questionnaire status, and the latest autofill result.

Choose **Inspect record** to see effective values and whether each field is valid, missing, inapplicable, or needs verification. Expand **Source and changes** for collected values and transformation history. Use **Verify field** with a separate reference. VeraFlow hides the record and the rest of the dashboard during verification. A match clears the requirement, while a mismatch retains the saved value.

**Activity** includes a readable history and expandable **Diagnostic JSON** with **Copy JSON**. After restart, a saved connection is shown as unchecked until polling or **Test connection** confirms it. **Questionnaire controls** holds recovery, status checks, and closure. After closing, **View original Google Form** opens the owner/editor view for historical responses. New managed forms use the workflow title and retain the native request ID in their Google Drive name. Use generic workflow titles without personal information.

## Fictional questionnaire walkthrough

Use the isolated test project and fictional information throughout.

1. In Workflows, add [employment-workflow.json5](../examples/source/collection/employment-workflow.json5) and [employment.vf](../examples/source/collection/employment.vf). Create an instance. Supply `{"full_name":"Casey Example","employment_status":"employed","employer":"Example Workshop"}`.
2. Choose **Create questionnaire** and **Review in Google Forms**. Verify that the draft is unpublished and has **职位** and optional **补充说明**. Configure the intended respondent access in Google Forms. Return to Workflows and explicitly approve **Publish questionnaire**. VeraFlow keeps the existing sharing settings. If Google requires changes in its publish dialog, complete them in Forms and choose **Check questionnaire status** in Workflows. [Google’s publication and responder access guide](https://developers.google.com/workspace/forms/api/guides/publish-form)
3. Copy the respondent link and open it on an iPhone with the intended access. Submit `软件架构师` and `可以远程办公。` from [answers.json](../examples/source/collection/answers.json). Within the next polling cycle, confirm **Response received** and **Independent verification required**.
4. Compare against a separate fictional reference and verify `Software Architect`. Open the populated employment page. Check all five values and confirm zero readback mismatches in the instance activity. Leave the destination form unsubmitted.
5. Under **Questionnaire controls**, choose **Recover responses** twice. Confirm the worker reports one accepted answer and one destination attempt. Stop the worker with Ctrl+C and restart it with the same command and state directory. Confirm the instance and its questionnaire return, polling resumes with the saved grant, and no second autofill occurs.
6. Under **Questionnaire controls**, choose **Close questionnaire** and explicitly approve. Confirm the respondent link no longer accepts answers. In the Forms editor, confirm the response remains. VeraFlow marks local intake closed after a complete provider scan accounts for the outstanding responses.

## Recovery and CLI

- **Creation uncertain.** Check status first. A known form ID lets VeraFlow inspect or resume the same draft. If the create reply was lost before saving the ID, look for the draft with the request ID in its Drive name. Retry only after confirming no draft exists. A found orphan can be managed manually in Google.
- **Polling and edits.** Each pass follows all page tokens, including empty pages, and accounts for each answer before local closure. Identical answers are deduplicated. Edited answers require review and affected verification is cleared when accepted. Changes to a record already autofilled require a new manual queue decision. A CAPTCHA or account approval belongs in the ordinary browser.
- **Validation.** The Forms controls are instructional for email, date, and number fields. VeraFlow applies native validation and maps displayed choices to native IDs. An invalid answer stays in Google Forms for correction and is flagged in the inbox. Unresolved conflicts and invalid answers keep local intake open.
- **Provider identity.** REST and Apps Script both hash a form ID and a Google response ID. Their exports are provider-specific. Use separate native requests and avoid assuming response IDs match across providers.

For CLI parity, set `VERAFLOW_WORKER_KEY` privately to the running worker’s access key. Use `workflow-provider configure --credentials <Desktop OAuth client JSON>`, `workflow-provider connect`, and `workflow-provider test`. The connect command returns the authorization URL for your regular browser. Use `workflow-questionnaire <instance-id> create|inspect|publish|recover|close` with `--request-id` for an existing request and `--acknowledge` for authorized publication, closure, or an inspected creation retry.
