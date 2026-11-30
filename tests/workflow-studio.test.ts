import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { composeStudioForm, inspectStudioForm } from "../src/core/studio-form";
import { parseSource, sourceParts } from "../src/core/source";
import {
  acquireWorker,
  changeExecution,
  claimExecution,
  createInstance,
  registerWorkflow,
  verifyValue,
} from "../src/workflow/engine";
import { readWorkflow } from "../src/workflow/spec";
import { WorkflowDatabase } from "../src/workflow/store";
import { studioAction, type StudioAutomation } from "../src/workflow/studio";

const example = new URL("../examples/source/workflow-studio/", import.meta.url);
const form = await readFile(new URL("support-triage.vf", example), "utf8");
const source = await readFile(
  new URL("support-triage.source.json", example),
  "utf8",
);

test("Studio preserves imported form syntax and uses the existing conditional renderer", () => {
  const advanced = form.replace(
    '"title":',
    '// A comment preserved on an unchanged export\n  "title":',
  );
  const model = inspectStudioForm(advanced);
  assert.equal(
    composeStudioForm(JSON.parse(JSON.stringify(model))).form,
    advanced,
  );
  const plain = inspectStudioForm("Hello {{Name}}.");
  plain.title = "Greeting";
  assert.equal(parseSource(composeStudioForm(plain).form).outputs.length, 1);
  assert.throws(
    () =>
      inspectStudioForm(
        advanced.replace(
          '"fields":',
          '"responses": {"Ticket":"secret"},\n  "fields":',
        ),
      ),
    /workflowNeedsBlankForm/,
  );

  model.outputs[2].text +=
    '\n{{when "Urgent" equals "true": "Check network access"}}';
  const edited = parseSource(composeStudioForm(model).form);
  const render = (urgent: string) =>
    sourceParts(
      edited,
      new Map([
        ["Ticket", "VF-2048"],
        ["Urgent", urgent],
        ["Summary", "Reconnect failed."],
      ]),
      undefined,
      "escalation",
    )
      .flatMap(({ parts }) => parts)
      .map(({ text }) => text)
      .join("");
  assert.match(render("true"), /Service blocked|service blocked/);
  assert.match(render("true"), /Check network access/);
  assert.doesNotMatch(render("false"), /Check network access/);
  assert.equal(edited.controls.get("Ticket")?.verify, true);
});

test("Studio uses the existing portable workflow envelope and a manual revision cannot queue", async () => {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-studio-unit-"));
  const db = new WorkflowDatabase(folder);
  try {
    const automation: StudioAutomation = {
      id: "support",
      revision: "1",
      provider: "native-file",
      autofill: "automatic",
      defaults: "confirm",
      maxAttempts: 2,
      keepDestination: false,
      transformations: {},
    };
    const exported = await studioAction(db, "studio-validate", {
      model: inspectStudioForm(form),
      automation,
    });
    assert.ok("workflow" in exported);
    assert.equal(exported.form, form);
    assert.deepEqual(
      exported.model.fields.map(({ id }) => id),
      ["Ticket", "Summary", "Urgent"],
    );
    const workflow = readWorkflow(JSON.stringify(exported.workflow));
    await db.update(async (state) => {
      registerWorkflow(state, workflow, exported.form);
      acquireWorker(state, "test", () => false);
      const instance = await createInstance(state, workflow.id, "1", source);
      assert.equal(instance.issues[0].code, "verificationRequired");
      await verifyValue(state, instance.id, "Ticket", "VF-2048");
      assert.equal(instance.state, "ready");
      assert.throws(
        () => changeExecution(state, instance.id, "queue"),
        /studioManualDestination/,
      );
      assert.equal(claimExecution(state, "test"), null);
      changeExecution(state, instance.id, "complete");
      assert.equal(instance.state, "completed");
      assert.equal(instance.attempts.length, 0);
    });
    const registered = await studioAction(db, "studio-open", {
      id: "support",
      revision: "1",
    });
    assert.ok("revisionKey" in registered);
    await assert.rejects(
      studioAction(db, "studio-register", {
        model: inspectStudioForm(form),
        automation: { ...automation, revision: "2" },
        base: { id: "support", revision: "1", key: "another-worker" },
      }),
      /studioDraftBaseChanged/,
    );
    const second = await studioAction(db, "studio-register", {
      model: inspectStudioForm(form),
      automation: { ...automation, revision: "2", provider: "google-forms" },
      base: { id: "support", revision: "1", key: registered.revisionKey },
    });
    assert.ok("workflow" in second);
    assert.equal(second.form, form);
    assert.equal(second.workflow.collection.provider, "google-forms");
    assert.equal(
      db.read().definitions[0].workflow.collection.provider,
      "native-file",
    );
    assert.equal(db.read().definitions.length, 2);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("Studio identifies references left behind by renaming or removing a field", () => {
  const original = inspectStudioForm(`--- veraflow 2
{}
---
{{#output greeting "Greeting"}}
Hello {{Name}}
{{/output}}
{{#output unrelated "Unrelated"}}
Goodbye
{{/output}}
`);
  original.fields[0].id = "Recipient";
  assert.throws(() => composeStudioForm(original), {
    studioCode: "studioUnresolvedReference",
    detail: '"Greeting" · "Name"',
  });
  original.outputs[0].text = "Hello {{Recipient}}";
  assert.deepEqual(
    composeStudioForm(original).model.fields.map(({ id }) => id),
    ["Recipient"],
  );
});
