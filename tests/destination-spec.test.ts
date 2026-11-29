import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  pinDestination,
  planDestination,
  destinationPages,
} from "../src/workflow/destination-spec";
import {
  acquireWorker,
  authorizeDestination,
  changeExecution,
  checkpointDestination,
  claimExecution,
  createInstance,
  definition,
  emptyStore,
  findInstance,
  registerWorkflow,
  verifyValue,
} from "../src/workflow/engine";
import { readDestination, readWorkflow } from "../src/workflow/spec";

const demo = new URL("../examples/source/destinations/", import.meta.url);
const load = (file: string) => readFile(new URL(file, demo), "utf8");
const destinationText = await load("housing.destination.json");
const workflowText = await load("housing.workflow.json");
const form = await load("housing.vf");
const source = await load("housing.source.json");

test("destination definitions use strict interchange and stable pins", () => {
  const pin = readDestination(destinationText);
  assert.equal(
    readDestination(
      JSON.stringify(
        Object.fromEntries(
          Object.entries(JSON.parse(destinationText)).reverse(),
        ),
      ),
    ).fingerprint,
    pin.fingerprint,
  );
  assert.equal(
    readDestination("// comment\n" + destinationText, true).fingerprint,
    pin.fingerprint,
  );
  assert.throws(
    () => readDestination("// comment\n" + destinationText),
    /invalidDestination/,
  );
  assert.throws(
    () =>
      readDestination(
        destinationText.replace('"version": 1', '"version": 1, "version": 1'),
        true,
      ),
    /invalidDestination/,
  );
  assert.throws(() => readWorkflow(workflowText), /destinationFileRequired/);
  assert.throws(
    () =>
      readWorkflow(
        workflowText,
        false,
        destinationText.replace("8765", "8766"),
      ),
    /destinationPinMismatch/,
  );
  const resolved = readWorkflow(
    workflowText,
    false,
    destinationText,
  ).destination;
  assert.ok(resolved.config);
  assert.equal(resolved.fingerprint, pin.fingerprint);
  for (const edit of [
    (raw: any) => (raw.version = 2),
    (raw: any) => (raw.url = "http://example.invalid/form"),
    (raw: any) => (raw.url = "https://account:secret@example.invalid/form"),
    (raw: any) => (raw.url += "?data=secret"),
    (raw: any) => (raw.policy.submission = "automatic"),
    (raw: any) => (raw.fields[0].action = "submit"),
    (raw: any) => (raw.fields[0].action = ["fill"]),
    (raw: any) => (raw.fields[0].locator.value = "#tenant >> text=first"),
    (raw: any) => (raw.fields[0].locator.by = "script"),
    (raw: any) => (raw.fields[0].valueMap = { fake: 3 }),
    (raw: any) => (raw.fields[0].when = { fieldId: "budget", equals: "1" }),
    (raw: any) => (raw.fields[4].optional = true),
    (raw: any) => (raw.fields[0].script = "alert(1)"),
  ]) {
    const raw = JSON.parse(destinationText);
    edit(raw);
    assert.throws(() => pinDestination(raw), /invalidDestination/);
  }
});

test("planning preserves exact strings and rejects missing input or mapped values", () => {
  const { config } = readDestination(destinationText);
  const fields = { ...JSON.parse(source), has_pets: "false" };
  const plan = planDestination(
    { fields: destinationPages(config)[0].fields },
    fields,
  );
  assert.equal(plan[1].value, "+001.250e2");
  assert.equal(plan[2].value, "APT");
  assert.equal(plan[5].plan, "skip");
  assert.throws(
    () =>
      planDestination(
        { fields: destinationPages(config)[0].fields },
        { ...fields, has_pets: null },
      ),
    /destinationMissingInput/,
  );
  assert.throws(
    () =>
      planDestination(
        { fields: destinationPages(config)[0].fields },
        { ...fields, property: "unknown" },
      ),
    /destinationMappingMissing/,
  );
});

test("verification, explicit revision authorization and durable restart prevent unsafe replay", async () => {
  const workflow = readWorkflow(workflowText, false, destinationText);
  const pin = workflow.destination;
  assert.ok(pin.config);
  const store = emptyStore();
  registerWorkflow(store, workflow, form);
  acquireWorker(store, "first", () => false);
  const instance = await createInstance(store, workflow.id, undefined, source);
  assert.equal(instance.state, "needs-attention");
  authorizeDestination(
    store,
    workflow.id,
    workflow.revision,
    pin.fingerprint,
    true,
  );
  assert.equal(claimExecution(store, "first"), null);
  authorizeDestination(
    store,
    workflow.id,
    workflow.revision,
    pin.fingerprint,
    false,
  );
  assert.equal(
    await verifyValue(store, instance.id, "full_name", "陈 Example"),
    true,
  );
  assert.equal(claimExecution(store, "first"), null);
  assert.throws(
    () =>
      authorizeDestination(
        store,
        workflow.id,
        workflow.revision,
        "unrelated",
        true,
      ),
    /destinationPinMismatch/,
  );
  const changed = structuredClone(pin.config);
  destinationPages(changed)[0].fields[0].locator.value = "#new";
  assert.throws(
    () =>
      registerWorkflow(
        store,
        { ...workflow, revision: "2", destination: pinDestination(changed) },
        form,
      ),
    /destinationRevisionExists/,
  );
  const unknown = structuredClone(pin.config);
  unknown.id = "unknown-source";
  destinationPages(unknown)[0].fields[0].fieldId = "unknown";
  assert.throws(
    () =>
      registerWorkflow(
        store,
        { ...workflow, revision: "2", destination: pinDestination(unknown) },
        form,
      ),
    /workflowUnknownField/,
  );
  changed.revision = "2";
  registerWorkflow(
    store,
    { ...workflow, revision: "2", destination: pinDestination(changed) },
    form,
  );
  assert.equal(
    definition(store, workflow.id, "2").destinationAuthorized,
    undefined,
  );
  const missingPin = structuredClone(store);
  missingPin.definitions = missingPin.definitions.filter(
    ({ workflow }) => workflow.revision !== "1",
  );
  assert.equal(claimExecution(missingPin, "first"), null);
  assert.equal(
    findInstance(missingPin, instance.id).issues[0].code,
    "workflowDefinitionNotFound",
  );
  authorizeDestination(
    store,
    workflow.id,
    workflow.revision,
    pin.fingerprint,
    true,
  );
  const claim = claimExecution(store, "first")!;
  assert.equal(claim.authorizedFingerprint, pin.fingerprint);
  checkpointDestination(store, claim, [
    { field: "full_name", plan: "fill" },
    { field: "budget", plan: "fill" },
  ]);
  checkpointDestination(store, claim, {
    field: "full_name",
    plan: "fill",
    attempted: true,
    applied: true,
  });
  store.stopped = true;
  assert.throws(
    () =>
      checkpointDestination(store, claim, {
        field: "budget",
        plan: "fill",
        attempted: true,
      }),
    /executionPaused/,
  );
  const restarted = structuredClone(store);
  acquireWorker(restarted, "second", () => false);
  assert.equal(findInstance(restarted, instance.id).state, "uncertain");
  assert.deepEqual(
    findInstance(restarted, instance.id).attempts[0].operations,
    [
      {
        field: "full_name",
        plan: "fill",
        attempted: true,
        applied: true,
        result: "uncertain",
      },
      { field: "budget", plan: "fill" },
    ],
  );
  restarted.stopped = false;
  assert.equal(claimExecution(restarted, "second"), null);
  assert.throws(
    () => changeExecution(restarted, instance.id, "retry"),
    /workflowInvalidTransition/,
  );
});

test("multipage schema pins the order and limits and preserves the v1 fingerprint", async () => {
  const path = new URL(
    "../examples/source/multipage/housing.destination.json",
    import.meta.url,
  );
  const config = JSON.parse(await readFile(path, "utf8"));
  const pinned = pinDestination(config);
  assert.equal(pinned.config.version, 2);
  assert.equal(destinationPages(pinned.config).length, 3);
  const v1 = readDestination(destinationText);
  assert.equal(
    v1.fingerprint,
    "82ebf5d74285633afe590bf55f7b70862b7632c130d3df98e910d2bb721b419b",
  );
  const changed = structuredClone(config);
  changed.pages[0].transition.timeoutMs++;
  assert.notEqual(pinDestination(changed).fingerprint, pinned.fingerprint);
  for (const edit of [
    (value: typeof config) => {
      value.pages[1].id = value.pages[0].id;
    },
    (value: typeof config) => {
      value.pages[1].url = "https://example.com/veraflow";
    },
    (value: typeof config) => {
      value.pages[0].transition.approved = false;
    },
    (value: typeof config) => {
      value.pages.at(-1).transition = value.pages[0].transition;
    },
    (value: typeof config) => {
      value.pages[1].timeoutMs = 120001;
    },
    (value: typeof config) => {
      value.pages[1].url = value.pages[0].url;
      value.pages[1].identity = value.pages[0].identity;
    },
  ]) {
    const bad = structuredClone(config);
    edit(bad);
    assert.throws(() => pinDestination(bad), /invalidDestination/);
  }
});

test("global stop, workflow pause and revocation block a transition checkpoint", async () => {
  const text = await readFile(
    new URL(
      "../examples/source/multipage/housing.workflow.json",
      import.meta.url,
    ),
    "utf8",
  );
  const workflow = readWorkflow(text);
  assert.ok(workflow.destination.config);
  const store = emptyStore();
  registerWorkflow(store, workflow, form);
  const instance = await createInstance(
    store,
    workflow.id,
    workflow.revision,
    source,
  );
  assert.equal(
    await verifyValue(store, instance.id, "full_name", "陈 Example"),
    true,
  );
  acquireWorker(store, "multipage-owner", () => false);
  authorizeDestination(
    store,
    workflow.id,
    workflow.revision,
    workflow.destination.fingerprint,
    true,
  );
  changeExecution(store, instance.id, "queue");
  const claim = claimExecution(store, "multipage-owner")!;
  checkpointDestination(store, claim, { page: "personal", stage: "checked" });
  for (const stop of [
    (copy: typeof store) => {
      copy.stopped = true;
    },
    (copy: typeof store) => {
      definition(copy, workflow.id, workflow.revision).paused = true;
    },
    (copy: typeof store) => {
      delete definition(copy, workflow.id, workflow.revision)
        .destinationAuthorized;
    },
  ]) {
    const copy = structuredClone(store);
    stop(copy);
    assert.throws(
      () =>
        checkpointDestination(copy, claim, {
          page: "personal",
          stage: "checked",
          transition: "attempted",
        }),
      /executionPaused/,
    );
    assert.deepEqual(findInstance(copy, instance.id).attempts[0].pages, [
      { page: "personal", stage: "checked" },
    ]);
  }
});
