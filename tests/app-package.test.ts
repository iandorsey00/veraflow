import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  appAction,
  readAppPackage,
  readAppRecord,
} from "../src/core/app-package";
import { parseSource } from "../src/core/source";

const entry = fileURLToPath(new URL("../scripts/veraflow", import.meta.url));
const appPath = fileURLToPath(
  new URL("../examples/apps/dispatch.app.json", import.meta.url),
);
const valuesPath = fileURLToPath(
  new URL("../examples/source/dispatch-record.json5", import.meta.url),
);
const appText = readFileSync(appPath, "utf8");
const run = (args: string[], input?: string) =>
  spawnSync(process.execPath, [entry, ...args], { input, encoding: "utf8" });

test("App package binds Workspaces, Record definitions and local Actions", async () => {
  const app = await readAppPackage(appText);
  const reserialized = await readAppPackage(
    JSON.stringify(JSON.parse(appText)),
  );
  assert.equal(app.revision, reserialized.revision);
  assert.equal(
    appAction(app, "outbound", "prepare-note", "shipment").output,
    "note",
  );
  assert.throws(
    () => appAction(app, "front-desk", "prepare-note", "shipment"),
    /appActionUnavailable/,
  );
  assert.throws(
    () => appAction(app, "outbound", "prepare-note", "another-record"),
    /appRecordBinding/,
  );

  for (const bad of [
    appText.replace('"version": 1', '"version": 2'),
    appText.replace('"version": 1', '"version": 2, "version": 1'),
    appText.replace('"output": "note"', '"output": "unknown"'),
    appText.replace(
      '"actions": ["prepare-note"]',
      '"actions": ["prepare-note", "prepare-note"]',
    ),
    appText.replace('"template": "dispatch-note"', '"template": "missing"'),
  ])
    await assert.rejects(readAppPackage(bad), /invalidAppPackage/);

  await assert.rejects(
    readAppPackage(
      appText.replace('"effect": "local"', '"effect": "external"'),
    ),
    /appUnsupportedAction/,
  );
  await assert.rejects(
    readAppPackage(
      appText.replace(
        "workflow: 'form',",
        "workflow: 'form', responses: {reference: 'fictional'},",
      ),
    ),
    /appNeedsBlankForm/,
  );
});

test("CLI saves, reopens and updates a bound record before rendering the workspace output", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "vf-app-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const first = join(dir, "draft.json");
  const next = join(dir, "edited.json");
  const note = join(dir, "dispatch.txt");
  const validated = run(["app-validate", appPath]);
  assert.equal(validated.status, 0, validated.stderr);
  assert.deepEqual(
    JSON.parse(validated.stdout).workspaces.map(({ id }: { id: string }) => id),
    ["outbound", "front-desk"],
  );

  const create = run([
    "app-create-record",
    appPath,
    "outbound",
    "--record",
    valuesPath,
    "--output",
    first,
  ]);
  assert.equal(create.status, 0, create.stderr);
  const original = readFileSync(first, "utf8");
  if (process.platform !== "win32")
    assert.equal(statSync(first).mode & 0o777, 0o600);

  const update = run(
    ["app-update-record", appPath, first, "-", "--output", next],
    '{destination: "South Depot"}',
  );
  assert.equal(update.status, 0, update.stderr);
  assert.equal(JSON.parse(update.stdout).id, JSON.parse(create.stdout).id);
  assert.equal(readFileSync(first, "utf8"), original);
  const edited = readFileSync(next, "utf8");
  const saved = parseSource(JSON.parse(edited).form);
  assert.equal(saved.recordState?.history?.destination.origin.source, "json");
  assert.equal(saved.responses.get("reference"), "000184");

  const render = run([
    "app-action",
    appPath,
    "outbound",
    "prepare-note",
    "--record",
    next,
    "--output",
    note,
  ]);
  assert.equal(render.status, 0, render.stderr);
  assert.equal(render.stdout, "");
  assert.match(
    readFileSync(note, "utf8"),
    /Dispatch 000184 to South Depot for 林晓 \/ Alex Lin \(3 packages\)/,
  );
  const repeat = run([
    "app-action",
    appPath,
    "outbound",
    "prepare-note",
    "--record",
    next,
    "--output",
    note,
    "--json-errors",
  ]);
  assert.equal(repeat.status, 1);
  assert.equal(JSON.parse(repeat.stderr).error.code, "outputExists");

  const different = await readAppPackage(
    appText.replace("Outbound dispatch", "Shipping office"),
  );
  const app = await readAppPackage(appText);
  assert.throws(() => readAppRecord(different, edited), /appRecordBinding/);
  assert.throws(
    () =>
      readAppRecord(
        app,
        edited.replace("Dispatch {{reference}}", "Changed {{reference}}"),
      ),
    /appRecordBinding/,
  );
});

test("a local App Action still enforces its form verification requirements", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "vf-app-verification-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, "checked.app.json");
  const record = join(dir, "checked.json");
  writeFileSync(
    app,
    appText.replace(
      "reference: {type: 'text'}",
      "reference: {type: 'text', verify: true}",
    ),
  );
  const create = run([
    "app-create-record",
    app,
    "outbound",
    "--record",
    valuesPath,
    "--output",
    record,
  ]);
  assert.equal(create.status, 0, create.stderr);
  const render = run([
    "app-action",
    app,
    "outbound",
    "prepare-note",
    "--record",
    record,
    "--json-errors",
  ]);
  assert.equal(render.status, 1);
  assert.equal(render.stdout, "");
  assert.equal(JSON.parse(render.stderr).error.code, "unverified");
});
