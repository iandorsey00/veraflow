import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { dashboardPort } from "./dashboard-port";
import { processAlive, readWorkflowMetadata } from "./store";

const filename = "worker-connection.json";
const keyPattern = /^[a-f0-9]{64}$/;

export function saveWorkerConnection(folder: string, id: string, url: string) {
  const file = join(folder, filename);
  const temporary = join(folder, `.${filename}.${id}`);
  const dashboard = new URL(url);
  try {
    writeFileSync(
      temporary,
      JSON.stringify({
        id,
        port: Number(dashboard.port),
        key: dashboard.hash.slice(1),
      }),
      { mode: 0o600, flag: "wx" },
    );
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
  // The worker holds its existing state-directory lease until after removal.
  return () => rmSync(file, { force: true });
}

export function readWorkerConnection(folder: string) {
  try {
    const fd = openSync(
      join(folder, filename),
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const stat = fstatSync(fd);
      if (
        !stat.isFile() ||
        stat.size > 512 ||
        (process.getuid &&
          (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
      )
        return;
      const { id, port, key } = JSON.parse(readFileSync(fd, "utf8"));
      if (
        typeof key !== "string" ||
        !keyPattern.test(key) ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
      )
        return;
      const { worker } = readWorkflowMetadata(folder);
      if (worker && worker.id === id && processAlive(worker.pid))
        return { port: port as number, key };
    } finally {
      closeSync(fd);
    }
  } catch {
    // Missing, stale, corrupt or inaccessible runtime data is never trusted.
  }
}

export async function callLocalWorker(
  folder: string,
  payload: Record<string, unknown>,
  { allowLegacy = false, timeout = 210_000 } = {},
) {
  const connection = readWorkerConnection(folder);
  const legacy = allowLegacy ? process.env.VERAFLOW_WORKER_KEY : undefined;
  const key = connection?.key ?? legacy;
  if (!key) throw Error("providerWorkerUnavailable");
  if (!keyPattern.test(key)) throw Error("providerWorkerKeyRequired");
  const origin = `http://127.0.0.1:${connection?.port ?? dashboardPort}`;
  let response: Response;
  let result: unknown;
  try {
    response = await fetch(origin + "/api", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      headers: {
        Authorization: "Bearer " + key,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    result = await response.json();
  } catch {
    throw Error("providerWorkerUnavailable");
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw Error("providerWorkerUnavailable");
  if (!response.ok) {
    const code = (result as { code?: unknown }).code;
    throw Error(
      typeof code === "string" && /^[a-zA-Z]{1,64}$/.test(code)
        ? code
        : "providerWorkerUnavailable",
    );
  }
  return result as Record<string, unknown>;
}
