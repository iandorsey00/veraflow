import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serveDestinations } from "../examples/source/destinations/serve";
import {
  authorizeDestination,
  changeExecution,
  createInstance,
  findInstance,
  registerWorkflow,
  verifyValue,
} from "../src/workflow/engine";
import { readWorkflow } from "../src/workflow/spec";
import { WorkflowDatabase } from "../src/workflow/store";

test(
  "abrupt worker death preserves SQLite checkpoints and requires acknowledged recovery",
  { timeout: 45000 },
  async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "veraflow-abrupt-worker-"));
    const cleanup: (() => unknown | Promise<unknown>)[] = [
      () => rm(folder, { recursive: true, force: true }),
    ];
    t.after(async () => {
      const errors: unknown[] = [];
      for (const dispose of cleanup.reverse()) {
        try {
          await dispose();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length)
        throw new AggregateError(errors, "Worker test cleanup failed");
    });
    const site = await serveDestinations(0);
    cleanup.push(() => site.close());
    const browser = await chromium.launchServer({
      headless: true,
      chromiumSandbox: true,
    });
    cleanup.push(() => browser.close());
    const db = new WorkflowDatabase(folder);
    cleanup.push(() => db.close());
    const demo = new URL("../examples/source/destinations/", import.meta.url);
    const load = (name: string) => readFile(new URL(name, demo), "utf8");
    const config = JSON.parse(await load("housing.destination.json"));
    config.url = site.origin + "/housing-missing.html";
    config.timeouts = { fieldMs: 10000, runMs: 60000 };
    const raw = JSON.parse(await load("housing.workflow.json"));
    const workflow = readWorkflow(
      JSON.stringify({ ...raw, destination: config }),
    );
    assert.ok(workflow.destination.config);
    const form = await load("housing.vf");
    const source = await load("housing.source.json");
    const instance = await db.update(async (state) => {
      registerWorkflow(state, workflow, form);
      const instance = await createInstance(
        state,
        workflow.id,
        undefined,
        source,
      );
      authorizeDestination(
        state,
        workflow.id,
        workflow.revision,
        workflow.destination.config ? workflow.destination.fingerprint : "",
        true,
      );
      assert.equal(
        await verifyValue(state, instance.id, "full_name", "陈 Example"),
        true,
      );
      return instance;
    });
    function launch() {
      const subprocess = fork(
        fileURLToPath(
          new URL("./helpers/workflow-process.ts", import.meta.url),
        ),
        [folder, browser.wsEndpoint()],
        {
          execArgv: ["--import", "tsx"],
          stdio: ["ignore", "ignore", "inherit", "ipc"],
        },
      );
      const exit = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((resolve, reject) => {
        subprocess.once("error", reject);
        subprocess.once("exit", (code, signal) => resolve({ code, signal }));
      });
      cleanup.push(async () => {
        if (subprocess.exitCode === null && subprocess.signalCode === null)
          subprocess.kill("SIGKILL");
        await exit;
      });
      return { subprocess, exit };
    }
    const read = () => findInstance(db.read(), instance.id);
    const first = launch();
    const deadline = performance.now() + 18000;
    while (
      read().state !== "running" ||
      !read().attempts[0]?.operations?.some(
        ({ field, applied }) => field === "has_pets" && applied,
      )
    ) {
      assert.equal(
        first.subprocess.exitCode,
        null,
        "Worker exited before checkpoint",
      );
      assert.ok(
        performance.now() < deadline,
        "Timed out awaiting persisted has_pets checkpoint",
      );
      await delay(30);
    }
    const before = read().attempts[0];
    assert.equal(before.finished, undefined);
    assert.equal(before.operations?.filter(({ applied }) => applied).length, 5);
    assert.equal(first.subprocess.kill("SIGKILL"), true);
    const killed = await first.exit;
    if (process.platform === "win32")
      assert.ok(
        killed.signal === "SIGKILL" ||
          (killed.code !== null && killed.code !== 0),
      );
    else assert.equal(killed.signal, "SIGKILL");
    assert.equal(
      read().state,
      "running",
      "A normal timeout or graceful shutdown finalized the attempt",
    );
    assert.equal(read().attempts[0].finished, undefined);

    await db.update((state) => {
      state.stopped = true;
    });
    const second = launch();
    const recovering = performance.now() + 8000;
    while (read().state !== "uncertain") {
      assert.equal(
        second.subprocess.exitCode,
        null,
        "Recovery worker exited prematurely",
      );
      assert.ok(
        performance.now() < recovering,
        "Restart did not recover the interrupted attempt",
      );
      await delay(30);
    }
    const recovered = read().attempts[0];
    assert.equal(recovered.id, before.id);
    assert.equal(recovered.issue?.code, "executionInterrupted");
    assert.equal(
      recovered.operations?.filter(
        ({ applied, result }) => applied && result === "uncertain",
      ).length,
      5,
    );
    assert.deepEqual(
      recovered.operations
        ?.filter(({ attempted }) => !attempted)
        .map(({ field }) => field),
      ["pet_description", "notes"],
    );
    await db.update((state) => {
      state.stopped = false;
    });
    await assert.rejects(
      db.update((state) => changeExecution(state, instance.id, "retry")),
      /workflowInvalidTransition/,
    );
    await delay(250); // Observe several ordinary scheduler cycles after re-enabling.
    assert.equal(read().state, "uncertain");
    assert.equal(read().attempts.length, 1);
    assert.equal(site.counts().visits, 1);
    second.subprocess.send("stop");
    assert.equal((await second.exit).code, 0);
    t.diagnostic(
      "SIGKILL left an unfinished SQLite attempt; restart preserved 5 applied and 2 unattempted operations, with no replay.",
    );
  },
);
