import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBridge } from "../src/macos-bridge";

const renter = readFileSync(
  new URL(
    "../examples/source/guided-entry/renter-prepared.vf",
    import.meta.url,
  ),
  "utf8",
);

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
