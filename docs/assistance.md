# Offline Assistance API v1

[简体中文](assistance.zh-CN.md)

The native App Record editor can ask a bundled provider for a second opinion. Only the operator can accept a proposed change. The fictional provider uses local rules and two short editions of a fictional lamp guide. No credentials, server, model or network are needed when running the demo.

## Try the lamp example

Use Node.js 24 and install the repository dependencies once with `npm ci`. From the checkout root, build the native client for your computer. Build tools may need to download dependencies.

**Windows** requires PowerShell and the .NET 10 SDK.

```powershell
./apps/windows/build.ps1 -Smoke
& "./apps/windows/.build/win-x64/VeraFlow.Windows.exe"
```

**macOS** requires Xcode. If the launcher appears, choose **Forms & Files**.

```sh
./apps/macos/test.sh
./apps/macos/build.sh
open "apps/macos/.build/VeraFlow Swift.app"
```

1. Disconnect from the network if desired. Choose **File → Open App Record…**. Pick [lamp.app.json](../examples/apps/lamp.app.json), then [lamp.record.json](../examples/apps/lamp.record.json). Choose **Lamp support**.
2. In **Review → Assistant**, click **Ask**. Expect “Was another outlet tested?” and a citation for the fictional Lumen 7 guide. **Dismiss** leaves Notes unchanged.
3. Enter `yes` in **Outlet** and ask again. Expect “Did the flicker persist?” Compare **Before** and **After**, then choose **Accept change**. The Notes field changes without a verification or an Action.
4. Choose **File → Save Copy…** and use a new filename. Open the same App with the saved copy. Confirm the outlet answer and note survived.
5. Change **Model** to `Unknown` and ask again. Expect a request for clarification with no proposed edit. Choose **Retry** to ask again. Open the original record in **Archive** to check that the panel is absent.

## Contract and trust boundary

The host registers providers in [host.ts](../src/assistance/host.ts). The registration is keyed by App ID, exact validated package revision and workspace. It declares a task, readable fields, editable targets, permitted article editions and a synchronous function. A new package revision requires a new explicit registration. This leaves the closed package schema, revision calculation and saved envelope unchanged. No file can register executable code. Existing Apps retain their ordinary controls.

The [contract](../src/assistance/contract.ts) uses plain data in process. The native host creates a fresh UUID on each Ask or Retry. The provider receives only this frozen request shape.

```json
{
  "version": 1,
  "requestId": "2af4cfb9-e530-4c33-908b-1c49fd7a21cd",
  "language": "en",
  "task": "diagnose",
  "inputs": { "model": "Lumen 7", "symptom": "Lamp flickers", "outlet": "" }
}
```

Windows and macOS select English or Simplified Chinese from the native UI language. Each input is limited to 500 UTF-16 code units. Contact, previous notes, history, workspace, record identity and the private input snapshot stay in the host. The provider receives no handles or tools.

A response repeats the version and request ID. Its outcome is `answer` or `insufficient`. It includes an answer (600 units), arrays of questions and ordered suggestions (up to four each, 300 units each), up to three distinct citations and zero or one edit containing `field` and `value` (1,000 units). The complete JSON response is limited to 12,000 units. See the [bilingual example](../src/assistance/lamp.ts). An answer requires evidence. Insufficient evidence permits clarifying questions and forbids suggestions and edits.

Each citation must match a trusted article ID, language, revision, title and optional section. The host supplies the excerpt. Both clients render plain text. No returned links, markup, tool calls or actions are interpreted. Extra properties fail validation. The host validates each proposal against the editable list and ordinary record validation, derives Before locally and accepts only by request ID. Acceptance uses the existing candidate origin. Save Copy remains separate.

Each engine keeps at most one request or pending edit. A record instance and its current field values and statuses bind each request. Changes, including uncommitted edits in the native controls, invalidate pending work. Cancellation and newer requests supersede older ones. A response must arrive within 10 seconds and an edit must be accepted within five minutes of asking. Time limits reject late results. The synchronous example has a brief cancellable delay before execution and cannot preempt a running provider. Provider errors are replaced by a fixed error before crossing the native bridge. No assistance payload is logged or saved.

## Adding a local adapter

Implement a trusted `Registration.provide` in a separate module. Register a fixed local collection of vetted article editions and a narrowly scoped input and target list. Start with an in-memory lookup over those excerpts. Return `insufficient` when the product or language is missing. Keep file access, indexing and inference outside the record engine. Before using a slower adapter, move computation off the UI thread and preserve the same identity, expiry and cancellation checks at delivery. Do not add a cloud fallback.

Run `node --import tsx --test tests/assistance.test.ts` for the portable boundary checks. The native commands above exercise the same App and Record through Jint and JavaScriptCore.
