import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import { createBridge as createMacBridge } from "../src/macos-bridge";

const appFile = new URL("../examples/apps/dispatch.app.json", import.meta.url);
const app = readFileSync(appFile, "utf8");
const record = readFileSync(new URL("dispatch.record.json", appFile), "utf8");
const id = JSON.parse(record).id;
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

function requests(bridge: (request: string) => string | Promise<string>) {
  return async (action: string, payload: Record<string, unknown> = {}) =>
    JSON.parse(await bridge(JSON.stringify({ action, ...payload })));
}

test("the same fictional App Record crosses Windows, macOS, and the CLI with its workspace and ID intact", async (t) => {
  Object.defineProperty(globalThis, "hostSha256", {
    value: digest,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "hostSha256");
  });
  const windows = requests(createWindowsBridge());
  const mac = requests(createMacBridge(false, digest));
  const paths = { app, record };
  assert.deepEqual((await windows("inspect-app-record", paths)).appWorkspaces, [
    { id: "outbound", label: "Outbound dispatch" },
    { id: "front-desk", label: "Front desk" },
  ]);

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

  const render = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("../scripts/veraflow", import.meta.url)),
      "app-action",
      fileURLToPath(appFile),
      "outbound",
      "prepare-note",
      "--record",
      "-",
    ],
    { input: macCopy.content, encoding: "utf8" },
  );
  assert.equal(render.status, 0, render.stderr);
  assert.match(
    render.stdout,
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
