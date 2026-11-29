import { expect, type APIRequestContext } from "@playwright/test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Instance } from "../../src/workflow/engine";

const root = new URL("../../", import.meta.url);
const file = (path: string) => fileURLToPath(new URL(path, root));

export async function startWorker(
  state: string,
  request: APIRequestContext,
  env = process.env,
) {
  const child = spawn(
    process.execPath,
    [
      file("scripts/veraflow"),
      "workflow-worker",
      "--state",
      state,
      "--headless",
      "--dashboard-port",
      "0",
    ],
    { cwd: fileURLToPath(root), env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "";
  let startupError = false;
  child.stdout.setEncoding("utf8").on("data", (text) => {
    stdout += text;
  });
  child.stderr.resume();
  child.on("error", () => {
    startupError = true;
  });
  const exited = new Promise<number | null>((resolve) =>
    child.once("close", resolve),
  );
  async function stop(signal: NodeJS.Signals = "SIGTERM") {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
    child.kill(signal);
    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    let dashboard = "";
    await expect
      .poll(
        () => {
          if (startupError || child.exitCode !== null) return false;
          try {
            dashboard = JSON.parse(stdout).dashboard;
            return !!dashboard;
          } catch {
            return false;
          }
        },
        { timeout: 10000 },
      )
      .toBe(true);
    const url = new URL(dashboard);
    const headers = {
      Authorization: "Bearer " + url.hash.slice(1),
      Origin: url.origin,
    };
    return {
      dashboard,
      stop,
      async act(action: string, data: object) {
        const response = await request.post(url.origin + "/api", {
          headers,
          data: { action, ...data },
        });
        const result = await response.json();
        expect(response.ok(), result.code).toBe(true);
        return result;
      },
      async find(id: string): Promise<Instance | undefined> {
        const response = await request.get(url.origin + "/api/status", {
          headers,
        });
        expect(response.ok()).toBe(true);
        return (await response.json()).instances.find(
          (instance: Instance) => instance.id === id,
        );
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
