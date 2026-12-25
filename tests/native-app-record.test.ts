import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import { createBridge as createMacBridge } from "../src/macos-bridge";

const appFile = new URL("../examples/apps/dispatch.app.json", import.meta.url);
const app = readFileSync(appFile, "utf8");
const record = readFileSync(new URL("dispatch.record.json", appFile), "utf8");
const id = JSON.parse(record).id;
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const workspaces = [
  { id: "outbound", label: "Outbound dispatch" },
  { id: "front-desk", label: "Front desk" },
];

function requests(bridge: (request: string) => string | Promise<string>) {
  return async (action: string, payload: Record<string, unknown> = {}) =>
    JSON.parse(await bridge(JSON.stringify({ action, ...payload })));
}

function windowsRequests(t: TestContext) {
  Object.defineProperty(globalThis, "hostSha256", {
    value: digest,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "hostSha256");
  });
  return requests(createWindowsBridge());
}

function renderAppAction(workspace: string, action: string, record: string) {
  const render = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("../scripts/veraflow", import.meta.url)),
      "app-action",
      fileURLToPath(appFile),
      workspace,
      action,
      "--record",
      "-",
    ],
    { input: record, encoding: "utf8" },
  );
  assert.equal(render.status, 0, render.stderr);
  return render.stdout;
}

test("the same fictional App Record crosses Windows, macOS, and the CLI with its workspace and ID intact", async (t) => {
  const windows = windowsRequests(t);
  const mac = requests(createMacBridge(false, digest));
  const paths = { app, record };
  assert.deepEqual(
    (await windows("inspect-app-record", paths)).appWorkspaces,
    workspaces,
  );

  const windowsRecord = await windows("open-app-record", {
    ...paths,
    workspace: "front-desk",
  });
  assert.deepEqual(windowsRecord.form.appRecord, {
    appId: "example.dispatch",
    recordId: id,
    workspaceId: "front-desk",
    workspaceLabel: "Front desk",
  });
  assert.deepEqual(
    windowsRecord.form.outputs.map(({ id }: { id: string }) => id),
    ["desk"],
  );
  assert.deepEqual(
    windowsRecord.form.items.map(({ id }: { id: string }) => id),
    ["contact", "packages"],
  );
  assert.ok((await windows("output", { id: "note" })).error);
  assert.match(
    (await windows("prepare-output")).output.clipboardText,
    /^Expect 3 packages/,
  );
  assert.ok((await windows("edit", { values: [["packages", "4"]] })).changed);
  const windowsCopy = await windows("save");
  assert.equal(JSON.parse(windowsCopy.content).id, id);

  const macRecord = await mac("open-app-record", {
    app,
    record: windowsCopy.content,
    workspace: "outbound",
  });
  assert.equal(macRecord.form.appRecord.recordId, id);
  assert.deepEqual(
    macRecord.form.outputs.map(({ id }: { id: string }) => id),
    ["note"],
  );
  assert.deepEqual(
    macRecord.form.items.map(({ id }: { id: string }) => id),
    ["reference", "contact", "destination", "packages"],
  );
  assert.ok((await mac("output", { id: "desk" })).error);
  assert.match(
    (await mac("prepare-output")).output.clipboardText,
    /\(4 packages\)/,
  );
  assert.ok(
    (await mac("edit", { field: "destination", value: "South Depot" })).changed,
  );
  const macCopy = await mac("save");
  assert.equal(JSON.parse(macCopy.content).id, id);

  assert.match(
    renderAppAction("outbound", "prepare-note", macCopy.content),
    /Dispatch 000184 to South Depot .*\(4 packages\)/,
  );

  for (const send of [windows, mac]) {
    const before = await send("save");
    const incompatible = await send("open-app-record", {
      app: app.replace("Outbound dispatch", "Changed dispatch"),
      record,
      workspace: "outbound",
    });
    assert.ok(incompatible.error);
    assert.equal((await send("save")).content, before.content);
    const ordinaryForm = readFileSync(
      new URL("../examples/source/dispatch-report.vf", import.meta.url),
      "utf8",
    );
    const ordinary = await send("open", {
      name: "Ordinary dispatch",
      content: ordinaryForm,
    });
    assert.equal(ordinary.form.appRecord, undefined);
    assert.match((await send("save")).filename, /\.veraflow$/);
    await send("close");
    assert.ok((await send("save")).error);
  }
});

test("both native bridges start a blank App Record scoped to the selected workspace and save portable copies", async (t) => {
  const windows = windowsRequests(t);
  const macId = "3527a76f-89fa-4ceb-aab6-57d552a74ac8";
  let nextMacId = macId;
  const mac = requests(createMacBridge(false, digest, () => nextMacId));
  const values = [
    ["reference", "000154"],
    ["contact", "Fictional receiving desk"],
    ["destination", "South Depot"],
    ["packages", "4"],
  ];
  const external = app.replace('"effect": "local"', '"effect": "send"');
  for (const [send, peer, selection, output, disallowed, action, expected] of [
    [
      windows,
      mac,
      workspaces[1],
      "desk",
      "note",
      "prepare-desk-copy",
      "Expect 4 packages for Fictional receiving desk.",
    ],
    [
      mac,
      windows,
      workspaces[0],
      "note",
      "desk",
      "prepare-note",
      "Dispatch 000154 to South Depot for Fictional receiving desk (4 packages).",
    ],
  ] as const) {
    assert.deepEqual(
      (await send("inspect-app-package", { app })).appWorkspaces,
      workspaces,
    );
    assert.ok((await send("create-app-record", { app })).error);
    const request = { app, workspace: selection.id };
    const { form } = await send("create-app-record", request);
    const recordId = form.appRecord.recordId;
    assert.match(recordId, /^[0-9a-f-]{36}$/);
    assert.notEqual(recordId, id);
    if (send === mac) assert.equal(recordId, macId);
    assert.deepEqual(form.appRecord, {
      appId: "example.dispatch",
      recordId,
      workspaceId: selection.id,
      workspaceLabel: selection.label,
    });
    assert.ok(
      form.fields.every(
        ({ value }: { value: string | null }) => value === null,
      ),
    );
    assert.equal(form.outputId, output);
    assert.deepEqual(
      form.outputs.map(({ id }: { id: string }) => id),
      [output],
    );
    assert.ok((await send("output", { id: disallowed })).error);
    assert.ok((await send("prepare-output")).error);
    if (send === windows) {
      assert.ok((await send("edit", { values })).changed);
    } else {
      for (const [field, value] of values)
        assert.ok((await send("edit", { field, value })).changed);
    }
    assert.equal(
      (await send("prepare-output")).output.clipboardText.trim(),
      expected,
    );

    const saved = await send("save");
    const file = JSON.parse(saved.content);
    assert.equal(saved.filename, `veraflow-record-${recordId}.json`);
    assert.equal(file.id, recordId);
    assert.equal(file.definition, "shipment");
    assert.equal(
      renderAppAction(selection.id, action, saved.content).trim(),
      expected,
    );
    const reopened = await peer("open-app-record", {
      ...request,
      record: saved.content,
    });
    assert.deepEqual(reopened.form.appRecord, form.appRecord);
    assert.equal(
      (await peer("prepare-output")).output.clipboardText.trim(),
      expected,
    );

    assert.ok((await send("inspect-app-package", { app: external })).error);
    assert.ok(
      (await send("create-app-record", { ...request, app: external })).error,
    );
    assert.ok(
      (await send("create-app-record", { ...request, workspace: "missing" }))
        .error,
    );
    if (send === mac) {
      nextMacId = "invalid-id";
      assert.ok((await send("create-app-record", request)).error);
      nextMacId = "820ba84e-b058-4ad0-a414-b3e21f4e8221";
    }
    assert.deepEqual(await send("save"), saved);
    assert.notEqual(
      (await send("create-app-record", request)).form.appRecord.recordId,
      recordId,
    );
  }
});
