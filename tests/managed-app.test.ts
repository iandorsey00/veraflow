import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import {
  formatAppRecordReference,
  readAppPackage,
} from "../src/core/app-package";
import { parseSource } from "../src/core/source";
import { createBridge } from "../src/macos-bridge";

const packageFile = new URL(
  "../examples/apps/dispatch.app.json",
  import.meta.url,
);
const portable = readFileSync(packageFile, "utf8");
const portableRecord = readFileSync(
  new URL("dispatch.record.json", packageFile),
  "utf8",
);

function fixture() {
  const app = JSON.parse(portable);
  return {
    ...app,
    experience: {
      name: "Dispatch desk",
      summary: "Prepare fictional dispatch notes and front desk copies.",
      icon: "shippingbox.fill",
      home: {
        id: "start",
        title: "Dispatch desk",
        summary: "Choose your Workspace.",
        cards: [
          {
            id: "new-dispatch",
            title: "New dispatch",
            summary: "Start a new dispatch Record.",
            icon: "plus.circle",
            kind: "create",
            workspace: "outbound",
          },
          {
            id: "desk-copies",
            title: "Front desk copies",
            summary: "Browse existing dispatches.",
            icon: "tray.fill",
            kind: "browse",
            workspace: "front-desk",
          },
        ],
      },
      workspaces: [
        {
          id: "outbound",
          icon: "shippingbox",
          summary: "Prepare a dispatch note.",
          titleField: "reference",
          subtitleField: "destination",
          sections: [
            {
              id: "shipment",
              title: "Shipment",
              summary: "Delivery details",
              fields: ["reference", "destination"],
            },
          ],
          links: [
            {
              id: "desk",
              title: "Open front desk",
              icon: "tray",
              workspace: "front-desk",
            },
          ],
        },
        {
          id: "front-desk",
          icon: "tray",
          summary: "Prepare a desk copy.",
          sections: [
            { id: "recipient", title: "Recipient", fields: ["contact"] },
          ],
          links: [],
        },
      ],
    },
  };
}

const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

function requestBridge() {
  const bridge = createBridge(false, digest, randomUUID);
  return async (action: string, payload: Record<string, unknown> = {}) =>
    JSON.parse(await bridge(JSON.stringify({ action, ...payload })));
}

test("managed experience validates declarative metadata and leaves existing portable revisions intact", async () => {
  const send = requestBridge();
  assert.equal(
    (await readAppPackage(portable)).revision,
    JSON.parse(portableRecord).appRevision,
  );
  assert.ok((await send("inspect-managed-app", { app: portable })).error);

  const definition = fixture();
  const app = JSON.stringify(definition);
  const inspection = await send("inspect-managed-app", { app });
  assert.deepEqual(inspection.managedApp, {
    id: "example.dispatch",
    release: definition.release,
    revision: (await readAppPackage(app)).revision,
    experience: definition.experience,
    workspaces: [
      { id: "outbound", label: "Outbound dispatch", record: "shipment" },
      { id: "front-desk", label: "Front desk", record: "shipment" },
    ],
  });
  assert.notEqual(
    inspection.managedApp.revision,
    JSON.parse(portableRecord).appRevision,
  );

  const invalidEdits: Array<
    (experience: ReturnType<typeof fixture>["experience"]) => void
  > = [
    ({ home }) => {
      home.cards[0].workspace = "unknown";
    },
    ({ home }) => {
      home.cards[0].kind = "invoke";
    },
    ({ home }) => {
      home.cards.push(home.cards[0]);
    },
    ({ home }) => {
      Object.assign(home.cards[0], { href: "https://example.test" });
    },
    ({ home }) => {
      home.id = "UpperCase";
    },
    ({ workspaces }) => {
      workspaces[0].titleField = "wrong_field";
    },
    ({ workspaces }) => {
      workspaces[0].sections[0].fields.push("wrong_field");
    },
    ({ workspaces }) => {
      workspaces[0].sections[0].fields.push("reference");
    },
    ({ workspaces }) => {
      workspaces[0].links[0].workspace = "unknown";
    },
    ({ workspaces }) => {
      workspaces.push(workspaces[0]);
    },
    (experience) => {
      experience.icon = "https://example.test/icon";
    },
    (experience) => {
      experience.summary = "a".repeat(1001);
    },
  ];
  for (const edit of invalidEdits) {
    const rejected = fixture();
    edit(rejected.experience);
    assert.ok(
      (await send("inspect-managed-app", { app: JSON.stringify(rejected) }))
        .error,
    );
  }

  const orderOnly = fixture();
  const { icon, ...remaining } = orderOnly.experience;
  assert.equal(
    (
      await readAppPackage(
        JSON.stringify({ ...orderOnly, experience: { icon, ...remaining } }),
      )
    ).revision,
    inspection.managedApp.revision,
  );
});

test("managed library defaults expose dropdown labels separately from saved output values", async () => {
  const send = requestBridge();
  const definition = fixture();
  definition.templates[0].source = definition.templates[0].source.replace(
    "fields: {reference:",
    "fields: {route: {type: 'dropdown', label: 'Delivery area', default: 'local', options: [{id: 'local', label: 'Local', output: 'Local (exact)'}, {id: 'remote', label: 'Remote', output: 'Remote (exact)'}]}, reference:",
  );
  Object.assign(definition.experience.workspaces[0], {
    libraryDefaults: ["route"],
  });
  const { managedApp } = await send("inspect-managed-app", {
    app: JSON.stringify(definition),
  });
  assert.deepEqual(managedApp.experience.workspaces[0].libraryDefaults, [
    {
      id: "route",
      label: "Delivery area",
      options: [
        { id: "local", label: "Local" },
        { id: "remote", label: "Remote" },
      ],
      templateDefault: "local",
    },
  ]);
});

test("managed App updates rebind validated private Records in order without changing the active session", async () => {
  const send = requestBridge();
  const previous = fixture();
  previous.templates[0].source = previous.templates[0].source.replace(
    "reference: {type: 'text'}",
    "reference: {type: 'text', verify: true}",
  );
  const previousApp = JSON.stringify(previous);
  const records: string[] = [];
  for (const reference of ["000481", "000482"]) {
    await send("create-app-record", {
      app: previousApp,
      workspace: "outbound",
    });
    assert.ok(
      (await send("edit", { field: "reference", value: reference })).changed,
    );
    assert.ok(
      (await send("verify", { field: "reference", value: reference })).matched,
    );
    records.push((await send("save")).content);
  }

  const candidate = structuredClone(previous);
  candidate.release = "1.1.0";
  candidate.experience.home.title = "Dispatch desk preview";
  const app = JSON.stringify(candidate);
  const request = { previousApp, app, records };
  const updated = await send("update-managed-app", request);
  assert.equal(updated.managedApp.release, "1.1.0");
  assert.equal(
    updated.managedApp.experience.home.title,
    "Dispatch desk preview",
  );
  assert.equal(updated.migratedRecords.length, 2);
  for (const [index, text] of records.entries()) {
    const old = JSON.parse(text);
    assert.notEqual(old.appRevision, updated.managedApp.revision);
    assert.deepEqual(JSON.parse(updated.migratedRecords[index]), {
      ...old,
      appRevision: updated.managedApp.revision,
    });
  }

  const incompatible = structuredClone(candidate);
  incompatible.templates[0].source += "\n";
  for (const bad of [
    { app: JSON.stringify(incompatible), records: [] },
    { app: JSON.stringify({ ...candidate, id: "example.other" }) },
    { app: portable },
    { previousApp: portable },
    { records: [...records, records[0]] },
    { records: [records[0], portableRecord] },
    { records: [records[0], 42] },
  ]) {
    const failed = await send("update-managed-app", { ...request, ...bad });
    assert.ok(failed.error);
    assert.equal(failed.migratedRecords, undefined);
  }
  assert.equal((await send("save")).content, records[1]);

  const reopened = await send("open-app-record", {
    app,
    record: updated.migratedRecords[0],
    workspace: "outbound",
  });
  assert.equal(reopened.form.appRecord.recordId, JSON.parse(records[0]).id);
  const reference = reopened.form.fields.find(
    ({ id }: { id: string }) => id === "reference",
  );
  assert.equal(reference.value, "000481");
  assert.equal(reference.status, "verified");
});

test("an App can add a draft output while preserving numbered Records and existing outputs", async () => {
  const send = requestBridge();
  const previous = {
    ...fixture(),
    recordReference: { prefix: "SHIP", minimumWidth: 6 },
  };
  previous.templates[0].source = previous.templates[0].source.replace(
    "fields: {reference:",
    "fields: {reviewed: {type: 'boolean', default: false}, reference:",
  );
  const previousApp = JSON.stringify(previous);
  const workspace = "front-desk";
  await send("create-app-record", { app: previousApp, workspace });
  assert.ok(
    (await send("edit", { field: "contact", value: "Sample desk" })).changed,
  );
  const { content: record } = await send("assign-app-record-reference", {
    app: previousApp,
    record: (await send("save")).content,
    namespace: "7K3X9P2W",
    number: 1,
  });
  const candidate = structuredClone(previous);
  candidate.release = "1.1.0";
  candidate.templates[0].source = candidate.templates[0].source
    .replace(
      "fields: {reviewed:",
      "fields: {handler: {type: 'text', optional: true, default: 'Desk default'}, reviewed:",
    )
    .replace(
      "{{#output desk",
      '{{#output checklist "Checklist"}}\nPrepare a copy for {{contact}}.\n{{/output}}\n\n{{#output desk',
    );
  candidate.experience.workspaces = candidate.experience.workspaces.map(
    (layout: { id: string }) =>
      layout.id === workspace
        ? { ...layout, libraryDefaults: ["handler"] }
        : layout,
  );
  candidate.actions.push({
    id: "prepare-checklist",
    record: "shipment",
    kind: "render",
    effect: "local",
    output: "checklist",
    requiresChecked: ["reviewed"],
  });
  candidate.workspaces
    .find(({ id }: { id: string }) => id === workspace)
    .actions.unshift("prepare-checklist");
  const app = JSON.stringify(candidate);
  const updated = await send("update-managed-app", {
    previousApp,
    app,
    records: [record],
  });
  const migrated = updated.migratedRecords[0];
  assert.equal(JSON.parse(migrated).id, JSON.parse(record).id);
  assert.equal(JSON.parse(migrated).reference, "SHIP-7K3X9P2W-000001");
  const opened = await send("open-app-record", {
    app,
    record: migrated,
    workspace,
  });
  assert.equal(opened.form.outputId, "checklist");
  assert.deepEqual(opened.form.requiredChecksByAction, ["reviewed"]);
  assert.ok((await send("prepare-output")).error);
  assert.ok((await send("edit", { field: "reviewed", value: "true" })).changed);
  assert.ok(
    opened.form.fields.some(
      ({ id, value }: { id: string; value: string | null }) =>
        id === "handler" && value === null,
    ),
  );
  assert.deepEqual(
    updated.managedApp.experience.workspaces.find(
      ({ id }: { id: string }) => id === workspace,
    ).libraryDefaults,
    [{ id: "handler", label: "handler" }],
  );
  assert.equal(
    (await send("prepare-output")).output.clipboardText.trim(),
    "Prepare a copy for Sample desk.",
  );
  const fresh = await send("create-app-record", { app, workspace });
  assert.ok(
    fresh.form.fields.some(
      ({ id, value }: { id: string; value: string | null }) =>
        id === "handler" && value === "Desk default",
    ),
  );

  for (const [from, to] of [
    ["Prepare a copy for {{contact}}", "Prepare a copy for {{new_field}}"],
    ["Expect {{packages}} packages", "Receive {{packages}} packages"],
  ]) {
    const incompatible = structuredClone(candidate);
    incompatible.templates[0].source = incompatible.templates[0].source.replace(
      from,
      to,
    );
    assert.notEqual(
      incompatible.templates[0].source,
      candidate.templates[0].source,
    );
    assert.ok(
      (
        await send("update-managed-app", {
          previousApp,
          app: JSON.stringify(incompatible),
          records: [record],
        })
      ).error,
    );
  }
});

test("numbering adopts compatible fields, preserves private state and gates the Action in both bridges and the CLI", async (t) => {
  const send = requestBridge();
  const previous = fixture();
  previous.templates[0].source = previous.templates[0].source.replace(
    "reference: {type: 'text'}",
    "reference: {type: 'text', verify: true}",
  );
  const previousApp = JSON.stringify(previous);
  await send("create-app-record", { app: previousApp, workspace: "outbound" });
  for (const [field, value] of [
    ["reference", "000043"],
    ["contact", "Fictional desk"],
    ["packages", "4"],
  ])
    assert.ok((await send("edit", { field, value })).changed);
  assert.ok(
    (await send("verify", { field: "reference", value: "000043" })).matched,
  );
  const oldRecord = (await send("save")).content;
  const legacy = parseSource(JSON.parse(oldRecord).form);
  assert.equal(legacy.verification.get("reference"), "form");

  const next = structuredClone(previous);
  next.release = "1.1.0";
  next.recordReference = { prefix: "VF7", minimumWidth: 4 };
  next.actions[1].requires = ["priority", "tracking"];
  next.templates[0].source = next.templates[0].source
    .replace(
      "contact: {type: 'text'}",
      "contact: {type: 'text', optional: true}",
    )
    .replace(
      "priority: {type:",
      "case_note: {type: 'text', optional: true}, priority: {type:",
    )
    .replace(
      "Expect {{packages}}",
      "Case {{@record_reference}}: expect {{packages}}",
    );
  const app = JSON.stringify(next);
  const updated = await send("update-managed-app", {
    previousApp,
    app,
    records: [oldRecord],
  });
  assert.deepEqual(updated.managedApp.recordReference, next.recordReference);
  const original = updated.migratedRecords[0];
  const migrated = JSON.parse(original);
  assert.equal(migrated.id, JSON.parse(oldRecord).id);
  assert.equal(migrated.reference, undefined);
  const current = parseSource(migrated.form);
  assert.deepEqual(current.responses, legacy.responses);
  assert.deepEqual(current.verification, legacy.verification);
  assert.deepEqual(current.recordState, legacy.recordState);
  assert.ok(current.fields.includes("case_note"));
  assert.equal(current.controls.get("contact")?.optional, true);

  const namespace = "7Q9K2F6R";
  const assign = (record: string, number: unknown) =>
    send("assign-app-record-reference", { app, record, namespace, number });
  const { content: record } = await assign(original, 23);
  assert.deepEqual(JSON.parse(record), {
    ...migrated,
    reference: "VF7-7Q9K2F6R-000023",
  });
  for (const invalid of [0, -1, 1.5, "23", Number.MAX_SAFE_INTEGER + 1])
    assert.ok((await assign(original, invalid)).error);
  for (const invalidNamespace of [
    undefined,
    123,
    "",
    "7Q9K2F6",
    "7Q9K2F6RZ",
    "OILU0000",
    "7q9K2F6R",
    "7Q9K2F6\n",
    "７Q9K2F6R",
  ])
    assert.ok(
      (
        await send("assign-app-record-reference", {
          app,
          record: original,
          namespace: invalidNamespace,
          number: 23,
        })
      ).error,
    );
  assert.equal(
    JSON.parse((await assign(original, Number.MAX_SAFE_INTEGER)).content)
      .reference,
    "VF7-7Q9K2F6R-9007199254740991",
  );
  assert.equal(
    formatAppRecordReference({ prefix: "VF7", minimumWidth: 9 }, namespace, 23),
    "VF7-7Q9K2F6R-000000023",
  );
  assert.ok((await assign(record, 23)).error);
  assert.equal(
    (await send("inspect-app-record", { app, record })).reference,
    "VF7-7Q9K2F6R-000023",
  );
  for (const reference of [
    "VF7-23",
    "VF7-000000",
    "vf7-000023",
    "VF7-0000023",
    "VF7-9007199254740992",
    "VF7-7Q9K2F6R-0023",
    "VF7-7Q9K2F6R-000000",
    "VF7-7Q9K2F6R-0000023",
    "VF7-7Q9K2F6R-9007199254740992",
    "VF7-7O9K2F6R-000023",
    "VF7-7Q9K2F6R-000023-extra",
  ])
    assert.ok(
      (
        await send("inspect-app-record", {
          app,
          record: JSON.stringify({ ...migrated, reference }),
        })
      ).error,
    );
  const presentation = JSON.stringify({
    ...next,
    experience: { ...next.experience, name: "Dispatch preview" },
  });
  const legacyNumbered = {
    ...migrated,
    id: randomUUID(),
    reference: "VF7-0023",
  };
  const legacyText = JSON.stringify(legacyNumbered);
  assert.equal(
    (await send("inspect-app-record", { app, record: legacyText })).reference,
    legacyNumbered.reference,
  );
  assert.ok((await assign(legacyText, 23)).error);
  const presentational = await send("update-managed-app", {
    previousApp: app,
    app: presentation,
    records: [record, legacyText],
  });
  assert.deepEqual(JSON.parse(presentational.migratedRecords[0]), {
    ...JSON.parse(record),
    appRevision: presentational.managedApp.revision,
  });
  assert.deepEqual(JSON.parse(presentational.migratedRecords[1]), {
    ...legacyNumbered,
    appRevision: presentational.managedApp.revision,
  });
  const incompatible = structuredClone(next);
  incompatible.templates[0].source = incompatible.templates[0].source.replace(
    "packages: {type: 'text'}",
    "packages: {type: 'number'}",
  );
  assert.ok(
    (
      await send("update-managed-app", {
        previousApp,
        app: JSON.stringify(incompatible),
        records: [],
      })
    ).error,
  );
  for (const candidate of [
    { ...next, recordReference: { ...next.recordReference, minimumWidth: 5 } },
    { ...next, recordReference: undefined },
  ])
    assert.ok(
      (
        await send("update-managed-app", {
          previousApp: app,
          app: JSON.stringify(candidate),
          records: [],
        })
      ).error,
    );

  const selected = { app, record, workspace: "front-desk" };
  const opened = await send("open-app-record", selected);
  assert.equal(opened.form.appRecord.reference, "VF7-7Q9K2F6R-000023");
  assert.deepEqual(opened.form.requiredByAction, ["priority", "tracking"]);
  assert.ok((await send("prepare-output")).error);
  assert.ok((await send("edit", { field: "priority", value: "demo" })).changed);
  assert.ok((await send("prepare-output")).error);
  assert.ok((await send("edit", { field: "tracking", value: "0001" })).changed);
  const expected =
    "Case VF7-7Q9K2F6R-000023: expect 4 packages for Fictional desk.";
  assert.equal(
    (await send("prepare-output")).output.clipboardText.trim(),
    expected,
  );

  Object.defineProperty(globalThis, "hostSha256", {
    value: digest,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "hostSha256");
  });
  const windowsBridge = createWindowsBridge();
  const windows = async (
    action: string,
    payload: Record<string, unknown> = {},
  ) => JSON.parse(await windowsBridge(JSON.stringify({ action, ...payload })));
  assert.equal(
    (await windows("open-app-record", selected)).form.appRecord.reference,
    "VF7-7Q9K2F6R-000023",
  );
  assert.ok((await windows("prepare-output")).error);
  assert.ok(
    (
      await windows("edit", {
        values: [
          ["priority", "demo"],
          ["tracking", "0001"],
        ],
      })
    ).changed,
  );
  assert.equal(
    (await windows("prepare-output")).output.clipboardText.trim(),
    expected,
  );
  const windowsCopy = (await windows("save")).content;
  assert.equal(JSON.parse(windowsCopy).reference, "VF7-7Q9K2F6R-000023");

  const directory = mkdtempSync(join(tmpdir(), "veraflow-reference-"));
  t.after(() => rmSync(directory, { recursive: true }));
  const appPath = join(directory, "app.json");
  const recordPath = join(directory, "record.json");
  const copyPath = join(directory, "copy.json");
  writeFileSync(appPath, app);
  writeFileSync(recordPath, windowsCopy);
  const cli = (args: string[], input?: string) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../scripts/veraflow", import.meta.url)), ...args],
      { input, encoding: "utf8" },
    );
  const action = [
    "app-action",
    appPath,
    "front-desk",
    "prepare-desk-copy",
    "--record",
    "-",
  ];
  assert.notEqual(cli(action, record).status, 0);
  const output = cli(action, windowsCopy);
  assert.equal(output.status, 0, output.stderr);
  assert.equal(output.stdout.trim(), expected);
  const copy = cli(
    ["app-update-record", appPath, recordPath, "-", "--output", copyPath],
    '{"tracking":"0002"}',
  );
  assert.equal(copy.status, 0, copy.stderr);
  assert.equal(
    JSON.parse(readFileSync(copyPath, "utf8")).reference,
    "VF7-7Q9K2F6R-000023",
  );
  const legacyCopyPath = join(directory, "legacy-copy.json");
  writeFileSync(recordPath, legacyText);
  const legacyCopy = cli(
    ["app-update-record", appPath, recordPath, "-", "--output", legacyCopyPath],
    '{"tracking":"0002"}',
  );
  assert.equal(legacyCopy.status, 0, legacyCopy.stderr);
  assert.equal(
    JSON.parse(readFileSync(legacyCopyPath, "utf8")).reference,
    "VF7-0023",
  );
});
