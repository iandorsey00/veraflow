import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readAppPackage } from "../src/core/app-package";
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

function requestBridge() {
  const digest = (text: string) =>
    createHash("sha256").update(text).digest("hex");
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
