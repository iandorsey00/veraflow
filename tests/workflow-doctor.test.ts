import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { workflowDoctor } from "../src/workflow/doctor";
import { googleFormsInstallation } from "../src/workflow/google-forms";
import { WorkflowDatabase } from "../src/workflow/store";
import {
  callLocalWorker,
  readWorkerConnection,
  saveWorkerConnection,
} from "../src/workflow/worker-connection";

function scratch(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "veraflow-readiness-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

const supported = { status: "supported", version: "0.2.0" };
const entry = fileURLToPath(new URL("../scripts/veraflow", import.meta.url));

test("doctor selects a state without initializing it or requiring Chromium", (t) => {
  const folder = scratch(t);
  const selected = join(folder, "selected");
  const inherited = join(folder, "environment");
  const env = {
    ...process.env,
    VERAFLOW_WORKFLOW_HOME: inherited,
    PLAYWRIGHT_BROWSERS_PATH: join(folder, "no-browser"),
  };
  const json = spawnSync(
    process.execPath,
    [entry, "workflow-doctor", "--state", selected, "--json"],
    {
      env,
      encoding: "utf8",
    },
  );
  assert.equal(json.status, 0, json.stderr);
  const report = JSON.parse(json.stdout);
  assert.equal(report.format, "veraflow-workflow-readiness");
  assert.equal(report.workspace.selection, "explicit");
  assert.equal(report.workspace.state, "not-initialized");
  assert.equal(report.google.authorization, "not-configured");
  assert.equal(report.google.liveCheck, "not-run");
  assert.equal(report.capabilities.chromiumExecutable, false);
  assert.equal(report.capabilities.standaloneQuestionnaire, true);
  assert.doesNotMatch(json.stdout, /readiness-test-/);
  const text = spawnSync(process.execPath, [entry, "workflow-doctor"], {
    env,
    encoding: "utf8",
  });
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /Workspace \(environment\)/);
  assert.equal(existsSync(selected), false);
  assert.equal(existsSync(inherited), false);
});

test("requests a compatible adapter when a pre-REST Integrations checkout is installed", (t) => {
  const folder = scratch(t);
  const location = pathToFileURL(folder + "/");
  assert.equal(googleFormsInstallation(location).status, "missing");
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      name: "veraflow-integrations",
      version: "0.1.0",
    }),
  );
  assert.deepEqual(googleFormsInstallation(location), {
    status: "incompatible",
    version: "0.1.0",
  });
});

test("routes to the matching worker without exporting credentials, and only tests Google on request", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "veraflow-readiness-test-"));
  const id = randomUUID();
  const key = "f".repeat(64);
  const configId = randomUUID();
  const newState = new WorkflowDatabase(folder);
  await newState.update((state) => {
    state.worker = { id, pid: process.pid, started: "2026-01-01" };
    state.collectionConnection = {
      id: configId,
      authorization: "pending",
      paused: true,
    };
  });
  newState.close();
  // Reopen the same store, as a new CLI invocation or a worker restart would.
  const db = new WorkflowDatabase(folder);
  t.after(() => {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  });
  let testCalls = 0;
  let providerError: string | undefined;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const part of req) chunks.push(part);
    const { operation } = JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(req.url, "/api");
    assert.equal(req.headers.authorization, "Bearer " + key);
    res.setHeader("Content-Type", "application/json");
    if (operation === "test") {
      testCalls++;
      if (providerError) {
        res.writeHead(400);
        res.end(JSON.stringify({ code: providerError }));
        return;
      }
    }
    res.end(
      JSON.stringify({
        configured: true,
        connection: "unchecked",
        responseDirectory: "/private/fictional/path",
      }),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const removeConnection = saveWorkerConnection(
    folder,
    id,
    `http://127.0.0.1:${address.port}#${key}`,
  );
  if (process.getuid)
    assert.equal(
      statSync(join(folder, "worker-connection.json")).mode & 0o777,
      0o600,
    );
  const paused = await workflowDoctor(folder, true, supported);
  assert.equal(paused.worker, "running");
  assert.equal(paused.google.authorization, "configured-not-authorized");
  assert.equal(testCalls, 0);

  await db.update((state) => {
    delete state.collectionConnection!.paused;
  });
  const local = await workflowDoctor(folder, false, supported);
  assert.equal(local.google.configured, true);
  assert.equal(local.google.liveCheck, "not-run");
  assert.equal(testCalls, 0);
  assert.doesNotMatch(
    JSON.stringify(local),
    new RegExp(`${key}|${configId}|fictional/path|${id}`),
  );
  const live = await workflowDoctor(folder, true, supported);
  assert.equal(live.google.authorization, "verified");
  assert.equal(live.google.draftCreation, "ready-to-attempt");
  assert.equal(live.google.responseRecovery, "ready-to-attempt");
  assert.equal(testCalls, 1);

  await db.update((state) => {
    state.collectionConnection!.authorization = "confirmed";
  });
  providerError = "providerAuthRequired";
  assert.equal(
    (await workflowDoctor(folder, true, supported)).google.authorization,
    "reauthorization-required",
  );
  providerError = "providerUnavailable";
  assert.equal(
    (await workflowDoctor(folder, true, supported)).google.authorization,
    "provider-unavailable",
  );
  assert.equal(testCalls, 3);
  await assert.rejects(
    callLocalWorker(join(folder, "wrong-state"), { operation: "status" }),
    /providerWorkerUnavailable/,
  );
  await db.update((state) => {
    state.worker!.id = randomUUID();
  });
  assert.equal(readWorkerConnection(folder), undefined);
  removeConnection();
  assert.equal(existsSync(join(folder, "worker-connection.json")), false);
});
