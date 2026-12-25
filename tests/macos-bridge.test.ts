import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  appRecordSession,
  readAppPackage,
  saveAppRecord,
} from "../src/core/app-package";
import { prefilledContent } from "../src/core/source-record";
import { createBridge } from "../src/macos-bridge";

const renter = readFileSync(
  new URL(
    "../examples/source/guided-entry/renter-prepared.vf",
    import.meta.url,
  ),
  "utf8",
);
const dispatchApp = readFileSync(
  new URL("../examples/apps/dispatch.app.json", import.meta.url),
  "utf8",
);
const dispatchRecord = readFileSync(
  new URL("../examples/apps/dispatch.record.json", import.meta.url),
  "utf8",
);
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

test("native bridge shares Guided Entry safeguards and saves verified responses", () => {
  const bridge = createBridge();
  const request = (payload: Record<string, unknown>) =>
    JSON.parse(bridge(JSON.stringify(payload)));
  const open = () =>
    request({ action: "open", name: "Renter", content: renter });
  const initial = open();
  assert.equal(initial.version, 1);
  assert.deepEqual(
    initial.form.items.slice(0, 3).map(({ label }: { label: string }) => label),
    ["Full name", "Phone", "Email"],
  );
  assert.equal(initial.form.items[0].status, "verified");
  assert.equal(initial.form.items[0].text, "Alex 林 Morgan");
  assert.equal(
    initial.form.items.find(({ id }: { id: string }) => id === "lease").manual,
    true,
  );

  const edit = request({ action: "edit", field: "name", value: "Casey 林" });
  assert.equal(edit.form.items[0].status, "unverified");
  assert.equal(edit.form.items[0].text, undefined);

  const failed = request({ action: "verify", field: "name", value: "Other" });
  assert.equal(failed.matched, false);
  assert.equal(failed.form.items[0].text, undefined);

  const match = request({ action: "verify", field: "name", value: "Casey 林" });
  assert.equal(match.matched, true);
  assert.equal(match.form.items[0].text, "Casey 林");

  const saved = request({ action: "save" });
  assert.match(saved.filename, /\.veraflow$/);
  assert.ok(
    request({ action: "open", name: "Broken", content: "--- veraflow 200" })
      .error,
  );
  assert.equal(request({ action: "save" }).content, saved.content);
  const reopen = request({
    action: "open",
    name: "Copy",
    content: saved.content,
  });
  assert.equal(reopen.form.items[0].status, "verified");
  assert.equal(reopen.form.items[0].text, "Casey 林");

  request({ action: "close" });
  assert.ok(request({ action: "save" }).error);
  assert.equal(open().form.items[0].text, "Alex 林 Morgan");
});

test("native bridge keeps step and named output selection within the form", () => {
  const bridge = createBridge();
  const request = (payload: Record<string, unknown>) =>
    JSON.parse(bridge(JSON.stringify(payload)));
  const content = `--- veraflow 2
  {fields: {name: {type: "text"}}, steps: [
    {title: "Review", fields: ["name"], outputs: []},
    {title: "Copy", fields: [], outputs: ["second", "first"]}
  ]}
---
{{#output first "First"}}
{{#section recipient "Recipient"}}
{{name}}
{{/section}}
{{/output}}
{{#output second "Second"}}
{{#section message "Message"}}
Hello {{name}}
{{/section}}
{{/output}}`;
  const initial = request({ action: "open", name: "Staged", content });
  assert.deepEqual(initial.form.outputs, []);
  assert.equal(initial.form.step.ready, false);
  assert.ok(request({ action: "step", offset: 1 }).error);
  assert.ok(request({ action: "output", id: "first" }).error);
  assert.ok(request({ action: "prepare-output" }).error);

  assert.equal(
    request({ action: "edit", field: "name", value: "林" }).form.step.ready,
    true,
  );
  const next = request({ action: "step", offset: 1 });
  assert.equal(next.form.step.index, 1);
  assert.deepEqual(
    next.form.outputs.map(({ id }: { id: string }) => id),
    ["second", "first"],
  );
  assert.equal(next.form.outputId, "second");
  assert.equal(next.form.items[0].text, "Hello 林");
  assert.deepEqual(request({ action: "prepare-output" }).output.iphoneFile, {
    filename: "veraflow-second-iphone.txt",
    text: "Message\nHello 林",
  });
  const first = request({ action: "output", id: "first" });
  assert.equal(first.form.outputId, "first");
  assert.equal(first.form.items[0].text, "林");
  assert.equal(
    request({ action: "prepare-output" }).output.clipboardText,
    "林",
  );
});

test("native bridge prepares the selected output with Desktop copy and export formats", () => {
  const bridge = createBridge();
  const request = (payload: Record<string, unknown>) =>
    JSON.parse(bridge(JSON.stringify(payload)));
  const content = `--- veraflow 2
  {
    filename: 'Review {{output_name}}',
    fields: { name: { type: 'text', verify: true }, notes: { type: 'text', optional: true } },
    outputs: { review: { delivery: { separator: ' | ' } } }
  }
---
{{#output review "Details"}}
{{#section recipient "Recipient"}}
{{name}}
{{/section}}
{{#section reference "Reference"}}
0007
{{/section}}
{{#section notes "Notes"}}
{{notes}}
{{/section}}
{{/output}}`;
  request({ action: "open", name: "Format check", content });
  const missing = request({ action: "prepare-output" });
  assert.ok(missing.error);
  assert.equal(missing.output, undefined);
  const preview = request({ action: "preview-output", drafts: [] });
  assert.equal(preview.output, undefined);
  assert.deepEqual(preview.outputPreview.sections[0].tokens, [
    { text: "{{name}}", missing: true },
  ]);
  assert.deepEqual(preview.outputPreview.sections[2].tokens, []);
  const livePreview = request({
    action: "preview-output",
    drafts: [["name", "林 Casey"]],
  });
  assert.equal(livePreview.output, undefined);
  assert.deepEqual(livePreview.outputPreview.sections[0].tokens, [
    { text: "林 Casey", missing: false },
  ]);
  assert.ok(request({ action: "prepare-output" }).error);
  request({ action: "edit", field: "name", value: "林 Casey" });
  const unverified = request({ action: "prepare-output" });
  assert.ok(unverified.error);
  assert.equal(unverified.output, undefined);
  assert.equal(
    request({ action: "verify", field: "name", value: "林 Casey" }).matched,
    true,
  );
  assert.deepEqual(request({ action: "prepare-output" }).output, {
    id: "review",
    label: "Details",
    sections: [
      { id: "recipient", label: "Recipient", text: "林 Casey" },
      { id: "reference", label: "Reference", text: "0007" },
      { id: "notes", label: "Notes", text: "" },
    ],
    clipboardText: "林 Casey | 0007 | ",
    textFile: {
      filename: "Review-Details.txt",
      text: "Recipient\n林 Casey\n\nReference\n0007\n\nNotes\n",
    },
    iphoneFile: {
      filename: "veraflow-review-iphone.txt",
      text: "Recipient\n林 Casey\n\nReference\n0007",
    },
  });
  assert.deepEqual(
    request({ action: "preview-output", drafts: [] }).output,
    request({ action: "prepare-output" }).output,
  );
  request({ action: "edit", field: "name", value: "Changed" });
  assert.equal(request({ action: "prepare-output" }).output, undefined);
});

test("the Mac bridge opens a workspace-bound Record and retains the active document after failed imports", () => {
  const bridge = createBridge(false, digest);
  const request = (payload: Record<string, unknown>) =>
    JSON.parse(bridge(JSON.stringify(payload)));
  const files = { app: dispatchApp, record: dispatchRecord };
  assert.deepEqual(
    request({ action: "inspect-app-record", ...files }).appWorkspaces,
    [
      { id: "outbound", label: "Outbound dispatch" },
      { id: "front-desk", label: "Front desk" },
    ],
  );
  assert.ok(request({ action: "save" }).error);
  const open = request({
    action: "open-app-record",
    ...files,
    workspace: "outbound",
  });
  const original = JSON.parse(dispatchRecord);
  assert.deepEqual(open.form.appRecord, {
    appId: original.app,
    recordId: original.id,
    workspaceId: "outbound",
    workspaceLabel: "Outbound dispatch",
  });
  assert.deepEqual(open.form.outputs, [{ id: "note", label: "Dispatch note" }]);
  assert.deepEqual(
    open.form.items.map(({ id }: { id: string }) => id),
    ["reference", "contact", "destination", "packages"],
  );
  assert.ok(request({ action: "output", id: "desk" }).error);
  assert.match(
    request({ action: "prepare-output" }).output.clipboardText,
    /Dispatch 000184 to North Depot/,
  );
  request({
    action: "edit",
    field: "destination",
    value: "南仓 / South Depot",
  });
  const saved = request({ action: "save" });
  assert.match(saved.filename, /\.json$/);
  const { form, ...identity } = JSON.parse(saved.content);
  const { form: originalForm, ...originalIdentity } = original;
  assert.deepEqual(identity, originalIdentity);
  assert.notEqual(form, originalForm);

  assert.ok(
    request({
      action: "open-app-record",
      ...files,
      record: "{}",
      workspace: "front-desk",
    }).error,
  );
  assert.ok(request({ action: "open", content: "   ", name: "Broken" }).error);
  assert.ok(request({ action: "output", id: "desk" }).error);
  assert.equal(request({ action: "save" }).content, saved.content);
  const reopened = request({
    action: "open-app-record",
    ...files,
    record: saved.content,
    workspace: "front-desk",
  });
  assert.equal(reopened.form.outputId, "desk");
  assert.deepEqual(
    reopened.form.items.map(({ id }: { id: string }) => id),
    ["contact", "packages"],
  );
  assert.equal(reopened.form.appRecord.recordId, original.id);
  assert.ok(request({ action: "output", id: "note" }).error);
  assert.equal(
    reopened.form.fields.find(({ id }: { id: string }) => id === "destination")
      .value,
    "南仓 / South Depot",
  );
  const ordinary = request({ action: "open", content: renter, name: "Renter" });
  assert.equal(ordinary.form.appRecord, undefined);
  assert.match(request({ action: "save" }).filename, /\.veraflow$/);
  request({ action: "close" });
  assert.ok(request({ action: "save" }).error);
});

test("App Records filter stage outputs before selection, preview or preparation", async () => {
  const fixture = JSON.parse(dispatchApp);
  fixture.templates[0].source = `--- veraflow 2
{workflow: "form", defaultOutput: "desk",
fields: {name: {type: "text", verify: true}},
steps: [
  {title: "Dispatch", fields: ["name"], outputs: ["desk", "note"]},
  {title: "Confirm", fields: [], outputs: []}
]}
---
{{#output desk "Front desk"}}
Private entry {{name}}
{{/output}}
{{#output note "Dispatch note"}}
Dispatch {{name}}
{{/output}}
`;
  const app = JSON.stringify(fixture);
  const definition = "shipment";
  const parsed = await readAppPackage(app);
  const { text: record } = saveAppRecord(
    parsed,
    definition,
    prefilledContent(appRecordSession(parsed, definition)),
  );
  const bridge = createBridge(false, digest);
  const request = (payload: Record<string, unknown>) =>
    JSON.parse(bridge(JSON.stringify(payload)));
  const { form } = request({
    action: "open-app-record",
    app,
    record,
    workspace: "outbound",
  });
  assert.deepEqual(form.outputs, [{ id: "note", label: "Dispatch note" }]);
  assert.equal(form.outputId, "note");
  assert.ok(request({ action: "output", id: "desk" }).error);
  assert.equal(
    request({ action: "preview-output", drafts: [] }).outputPreview.id,
    "note",
  );
  assert.ok(request({ action: "prepare-output" }).error);
  request({ action: "edit", field: "name", value: "林" });
  assert.ok(request({ action: "step", offset: 1 }).error);
  assert.equal(
    request({ action: "verify", field: "name", value: "林" }).matched,
    true,
  );
  assert.equal(
    request({ action: "prepare-output" }).output.clipboardText,
    "Dispatch 林",
  );
  const next = request({ action: "step", offset: 1 }).form;
  assert.deepEqual(next.outputs, []);
  assert.equal(next.outputId, undefined);
  assert.ok(request({ action: "prepare-output" }).error);
  assert.ok(request({ action: "preview-output", drafts: [] }).error);
  assert.equal(request({ action: "step", offset: -1 }).form.outputId, "note");
});
