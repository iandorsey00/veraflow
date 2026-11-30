import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createCollectionResponse } from "../src/core/collection";
import { defaultComparison } from "../src/core/model";
import {
  guidedItems,
  prepareWorkflow,
  startSession,
} from "../src/core/session";
import { parseSource } from "../src/core/source";
import { workflowAction } from "../src/workflow/actions";
import { WorkflowDatabase } from "../src/workflow/store";

const fixture = (name: string) =>
  readFile(
    new URL("../examples/source/guided-entry/" + name, import.meta.url),
    "utf8",
  );

function session(content: string) {
  const result = startSession({
    id: "guided",
    name: "Guided fixture",
    content,
    comparison: defaultComparison,
    folder: "",
    fieldOrder: [],
    placeholderStyle: "source",
    verificationEnabled: false,
  });
  result.unifiedForm = true;
  prepareWorkflow(result, true);
  return result;
}

test("known JSON values and a gap-only questionnaire prepare a verified bilingual answer sheet", async () => {
  const folder = await mkdtemp(join(tmpdir(), "vf-guided-"));
  const db = new WorkflowDatabase(folder);
  try {
    const form = await fixture("renter.vf");
    const known = await fixture("renter-known.json");
    const answers = JSON.parse(await fixture("renter-answers.json"));
    await workflowAction(db, "add", {
      form,
      workflow: await fixture("renter.workflow.json"),
    });
    const instance = await workflowAction(db, "create", {
      id: "guided-renter",
      source: known,
    });
    assert.ok("id" in instance && typeof instance.id === "string");
    const { id } = instance;
    const prepared = await workflowAction(db, "request", { id });
    assert.ok("request" in prepared);
    const { request } = prepared;
    assert.deepEqual(
      request.questions.filter(({ id }) =>
        ["name", "email", "phone"].includes(id),
      ),
      [],
    );
    assert.equal(
      request.questions.find(({ id }) => id === "lease")?.label,
      "期望租期",
    );
    const response = await createCollectionResponse(
      request,
      new Map(Object.entries<string>(answers)),
    );
    const applied = await workflowAction(db, "import", {
      response: JSON.stringify(response),
    });
    assert.ok("status" in applied);
    assert.equal(applied.status, "accepted");
    const working = async () => {
      const result = await workflowAction(db, "record-working", { id });
      assert.ok("form" in result && typeof result.form === "string");
      return session(result.form);
    };
    const pending = guidedItems(await working());
    assert.equal(pending[0].status, "unverified");
    assert.equal(pending[0].text, undefined);
    const verified = await workflowAction(db, "verify", {
      id,
      field: "name",
      candidate: "Alex 林 Morgan",
    });
    assert.deepEqual(verified, { matched: true });

    const result = await working();
    const items = guidedItems(result);
    const byId = Object.fromEntries(items.map((item) => [item.id, item]));
    assert.deepEqual(
      items.slice(0, 3).map(({ label }) => label),
      ["Full name", "Phone", "Email"],
    );
    assert.equal(byId.name.text, "Alex 林 Morgan");
    assert.equal(byId.name.status, "verified");
    assert.equal(byId.phone.text, "001 202 555 0148");
    assert.equal(byId.income.text, "085000");
    assert.equal(byId.parking.text, "Covered parking preferred");
    assert.equal(byId.lease.text, "12 months");
    assert.equal(byId.lease.manual, true);
    assert.equal(
      result.fields.find(({ name }) => name === "lease")?.value,
      "year",
    );
    assert.equal(byId.voucher.text, "No");
    assert.equal(byId.voucher.manual, true);
    assert.equal(byId.verify_contact.manual, true);
    assert.equal(byId.pet_details, undefined);
    assert.equal(byId.notes.status, "optional");
    assert.equal(
      result.fields.find(({ name }) => name === "pets")?.value,
      "false",
    );
    result.fields.find(({ name }) => name === "pets")!.value = "true";
    const revealed = guidedItems(result).find(({ id }) => id === "pet_details");
    assert.equal(revealed?.status, "missing");
    assert.equal(revealed?.text, undefined);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("existing unsectioned forms use their fields and keep exact text and canonical Booleans", () => {
  const source = `--- veraflow 2
{
  "fields": {
    "name": {"type":"text","label":"Name"},
    "active": {"type":"boolean"},
    "notes": {"type":"textarea","optional":true}
  },
  "responses": {"active":"false","notes":"  第一行\\n\\nnext line  "}
}
---
{{name}} {{active}} {{notes}}`;
  const active = session(source);
  const items = guidedItems(active);
  assert.deepEqual(
    items.map(({ label }) => label),
    ["Name", "active", "notes"],
  );
  assert.equal(items[0].status, "missing");
  assert.equal(items[0].text, undefined);
  assert.equal(items[1].boolean, false);
  assert.equal(items[1].manual, true);
  assert.equal(items[2].text, "  第一行\n\nnext line  ");
  assert.equal(active.fields[1].value, "false");
});

test("manualSections must refer to actual section IDs", async () => {
  const source = await fixture("renter.vf");
  assert.throws(
    () =>
      parseSource(
        source.replace('"verify_contact", "lease"', '"wrong", "lease"'),
      ),
    { detail: /manualSections.*unique named section IDs/ },
  );
});
