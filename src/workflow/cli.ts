import {
  readDestinationExchange,
  readWorkflow,
  readWorkflowJSON,
  validateWorkflowForm,
} from "./spec";
import {
  DestinationSchemaError,
  isPdfDestination,
  validateBrowserInspection,
} from "./destination-spec";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { CliError, diagnostic } from "../cli-options";
import { recordInputLimit } from "../core/source-record";
import { workflowAction, workflowStatus } from "./actions";
import { dashboardPort } from "./dashboard-port";
import { discoveryReport } from "./inspection-page";
import { definition } from "./engine";
import { importResponseFile, ResponseInbox } from "./inbox";
import { WorkflowDatabase } from "./store";

function defaultStateFolder() {
  if (process.env.VERAFLOW_WORKFLOW_HOME)
    return process.env.VERAFLOW_WORKFLOW_HOME;
  if (process.platform === "darwin")
    return join(
      homedir(),
      "Library",
      "Application Support",
      "VeraFlow",
      "Workflows",
    );
  if (process.platform === "win32")
    return join(
      process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
      "VeraFlow",
      "Workflows",
    );
  return join(
    process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"),
    "veraflow",
    "workflows",
  );
}

function enabled(value: string) {
  if (value !== "on" && value !== "off")
    throw new CliError("usage", "Use on or off.");
  return value === "on";
}

export async function runWorkflowCommand(
  name: string,
  [first, second, third]: string[],
  flags: {
    state?: string;
    revision?: string;
    source?: string;
    acknowledge?: boolean;
    credentials?: string;
    destination?: string;
    revoke?: boolean;
    "dashboard-port"?: string;
    headless?: boolean;
    "request-id"?: string;
    "json-errors"?: boolean;
  },
  read: (path: string, limit: number) => Promise<string>,
  print: (value: unknown) => void,
) {
  if (name === "workflow-provider" || name === "workflow-questionnaire") {
    const payload =
      name === "workflow-provider"
        ? {
            action: "collection-provider",
            operation: first,
            credentials:
              flags.credentials === undefined
                ? undefined
                : await read(flags.credentials, 65536),
          }
        : {
            action: "questionnaire",
            id: first,
            operation: second,
            requestId: flags["request-id"],
            approved: flags.acknowledge === true,
          };
    const result = await callLocalWorker(payload);
    print(result);
    if (
      result.diagnostic ||
      result.creationUncertain ||
      result.recovering ||
      (payload.operation === "close" && result.intakeClosed === false)
    )
      process.exitCode = 2;
    return;
  }
  const command = name.slice("workflow-".length);
  const folder = flags.state ?? defaultStateFolder();
  const fromFile = async <T>(file: string, operation: () => T | Promise<T>) => {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof DestinationSchemaError)
        throw new CliError(
          "invalidDestination",
          `Invalid destination property ${error.property}${error.field ? " for " + JSON.stringify(error.field) : ""} · ${file}`,
          {
            file,
            property: error.property,
            field: error.field,
          },
        );
      const { code, message, ...details } = diagnostic(error);
      throw new CliError(code, message + " · " + file, { ...details, file });
    }
  };
  if (command === "destination")
    return print(
      await fromFile(first, async () =>
        readDestinationExchange(await read(first, recordInputLimit), true),
      ),
    );
  if (command === "discover" && !flags.acknowledge)
    throw Error("inspectionApprovalRequired");
  if (command === "validate") {
    const supplied = flags.destination;
    const workflowText = await read(first, recordInputLimit);
    const destinationText =
      supplied === undefined
        ? undefined
        : await fromFile(supplied, async () => {
            const source = await read(supplied, recordInputLimit);
            readDestinationExchange(source, true);
            return source;
          });
    const workflow = await fromFile(first, () =>
      readWorkflow(workflowText, true, destinationText),
    );
    const { validateDestination } = await import("./destination");
    await fromFile(first, () => validateDestination(workflow.destination));
    await fromFile(second, async () => {
      validateWorkflowForm(workflow, await read(second, 4 * recordInputLimit));
    });
    const destination = workflow.destination;
    if (isPdfDestination(destination)) {
      const { validatePdf } = await import("./pdf-destination");
      await fromFile(supplied ?? first, () => validatePdf(folder, destination));
    }
    return print({
      ok: true,
      id: workflow.id,
      revision: workflow.revision,
      ...("fingerprint" in destination
        ? { destinationFingerprint: destination.fingerprint }
        : {}),
    });
  }
  const db = new WorkflowDatabase(folder);
  try {
    const action = (operation: string, args: Record<string, unknown>) =>
      workflowAction(db, operation, args);
    switch (command) {
      case "authorize":
        return print(
          await action("destination-authorization", {
            id: first,
            revision: second,
            fingerprint: third,
            enabled: !flags.revoke,
            acknowledge: flags.acknowledge === true,
          }),
        );
      case "status":
        return print(workflowStatus(db));
      case "inspect": {
        const { destinationConfig } = await import("./studio");
        const { workflow, form } = definition(db.read(), first, flags.revision);
        return print({
          workflow: {
            ...workflow,
            destination: destinationConfig(workflow.destination),
          },
          form,
          destinationFingerprint:
            "fingerprint" in workflow.destination
              ? workflow.destination.fingerprint
              : undefined,
        });
      }
      case "discover": {
        const file = flags.destination;
        const config =
          file === undefined
            ? undefined
            : await fromFile(file, async () =>
                validateBrowserInspection(
                  readWorkflowJSON(
                    await read(file, recordInputLimit),
                    true,
                    "invalidDestination",
                  ),
                ),
              );
        if (config && config.url !== first)
          throw new CliError(
            "inspectionInvalidUrl",
            "Use the exact starting URL from the destination draft.",
            { file, property: "url" },
          );
        const { BrowserDestination } = await import("./destination");
        const { DestinationAuthoring } =
          await import("./destination-authoring");
        const browser = new BrowserDestination({ headless: true });
        const inspection = new DestinationAuthoring(
          db,
          () => browser.inspectionContext(),
          flags["json-errors"] ? () => {} : undefined,
        );
        const origin = `http://127.0.0.1:${dashboardPort}`;
        try {
          const opened = await inspection.open(
            first,
            origin,
            flags.acknowledge,
          );
          const { session, discovery } = opened;
          const pages = [
            {
              ...discovery.pages[0],
              page: config?.version === 2 ? config.pages[0].id : undefined,
            },
          ];
          if (config?.version === 2) {
            for (const [index, current] of config.pages.entries()) {
              if (!current.transition || current.fields.length) break;
              const next = config.pages[index + 1];
              const result = await inspection
                .handle(
                  "builder-transition",
                  {
                    session,
                    approved: true,
                    current,
                    next,
                    locator: current.transition.locator,
                  },
                  origin,
                )
                .catch((error) => {
                  const { code, message } = diagnostic(error);
                  throw new CliError(code, message, {
                    page: current.id,
                    locator: current.transition!.locator,
                    file,
                  });
                });
              if (!("discovery" in result))
                throw Error("inspectionDiscoveryFailed");
              pages.push({ ...result.discovery.pages[0], page: next.id });
            }
          }
          return print(discoveryReport(pages));
        } finally {
          await inspection.close();
          await browser.close();
        }
      }
      case "add":
        return print(
          await action("add", {
            workflow: await read(first, recordInputLimit),
            form: await read(second, 4 * recordInputLimit),
            ...(flags.destination === undefined
              ? {}
              : {
                  destination: await read(flags.destination, recordInputLimit),
                }),
          }),
        );
      case "create":
        return print(
          await action("create", {
            id: first,
            revision: flags.revision,
            source:
              flags.source === undefined
                ? undefined
                : await read(flags.source, recordInputLimit),
          }),
        );
      case "request":
      case "request-inspect": {
        const result = await action(command, { id: first, requestId: second });
        if (!("request" in result)) throw Error("workflowUnknownAction");
        return print(result.request);
      }
      case "link":
      case "close":
        return print(
          await action(command, { id: first, requestId: second, url: third }),
        );
      case "import": {
        const result =
          first === "-"
            ? await action("import", {
                response: await read(first, recordInputLimit),
              })
            : await importResponseFile(db, resolve(first));
        print(result);
        if (
          "status" in result &&
          ["quarantined", "conflict"].includes(result.status)
        )
          process.exitCode = 2;
        return;
      }
      case "scan": {
        const entries = await new ResponseInbox(db, resolve(first)).scan(
          Date.now(),
          true,
        );
        const { inboxError } = db.read();
        print({ entries, ...(inboxError ? { error: inboxError } : {}) });
        if (
          inboxError ||
          entries.some(({ status }) =>
            ["quarantined", "conflict"].includes(status),
          )
        )
          process.exitCode = 2;
        return;
      }
      case "values":
        return print(
          await action("values", {
            id: first,
            source: await read(second, recordInputLimit),
          }),
        );
      case "verify": {
        // Do not pass source evidence as an argument, where process listings can expose it.
        const candidate = (await read(third, recordInputLimit)).replace(
          /\r?\n$/,
          "",
        );
        const result = await action("verify", {
          id: first,
          field: second,
          candidate,
        });
        print(result);
        if ("matched" in result && !result.matched) process.exitCode = 2;
        return;
      }
      case "resolve":
        return print(
          await action("resolve", {
            id: first,
            responseId: second,
            decision: third,
          }),
        );
      case "action":
        return print(
          await action("execution", {
            id: first,
            transition: second,
            acknowledge: flags.acknowledge === true,
          }),
        );
      case "pause":
        return print(
          await action("pause", { id: first, enabled: enabled(second) }),
        );
      case "stop":
        return print(await action("stop", { enabled: enabled(first) }));
      case "record":
        return print(await action("record", { id: first }));
      case "working-form": {
        const result = await action("record-working", { id: first });
        if (!("form" in result) || typeof result.form !== "string")
          throw Error("workflowUnknownAction");
        process.stdout.write(result.form);
        return;
      }
      case "test": {
        const { BrowserDestination } = await import("./destination");
        const adapter = new BrowserDestination({
          headless: true,
          stateFolder: db.folder,
        });
        try {
          await adapter.test(
            definition(db.read(), first, flags.revision).workflow.destination,
          );
          return print({ ok: true });
        } finally {
          await adapter.close();
        }
      }
      case "worker": {
        const [{ BrowserDestination }, { WorkflowWorker }, { startDashboard }] =
          await Promise.all([
            import("./destination"),
            import("./worker"),
            import("./dashboard"),
          ]);
        const port = flags["dashboard-port"] ?? String(dashboardPort);
        if (!/^\d{1,5}$/.test(port) || Number(port) > 65535)
          throw new CliError("usage", "Use a dashboard port from 0 to 65535.");
        const worker = new WorkflowWorker(
          db,
          first === undefined ? undefined : resolve(first),
          new BrowserDestination({
            headless: flags.headless,
            stateFolder: db.folder,
          }),
          (code) => console.error(`veraflow: ${code}`),
        );
        await worker.start();
        const stop = new AbortController();
        const abort = () => stop.abort();
        process.on("SIGINT", abort);
        process.on("SIGTERM", abort);
        try {
          const dashboard = await startDashboard(db, worker, Number(port));
          try {
            print({
              format: "veraflow-workflow-worker",
              version: 1,
              status: "running",
              dashboard: dashboard.accessUrl,
            });
            await worker.run(stop.signal);
            if (!stop.signal.aborted) throw Error("workflowWorkerInterrupted");
          } finally {
            await dashboard.close();
          }
        } finally {
          process.off("SIGINT", abort);
          process.off("SIGTERM", abort);
          await worker.close();
        }
        return;
      }
      default:
        throw Error("workflowUnknownAction");
    }
  } finally {
    db.close();
  }
}

async function callLocalWorker(payload: Record<string, unknown>) {
  const token = process.env.VERAFLOW_WORKER_KEY;
  if (!token || !/^[a-f0-9]{64}$/.test(token))
    throw Error("providerWorkerKeyRequired");
  const origin = `http://127.0.0.1:${dashboardPort}`;
  let response;
  try {
    response = await fetch(origin + "/api", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(210_000),
      headers: {
        Authorization: "Bearer " + token,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw Error("providerWorkerUnavailable");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw Error("providerWorkerUnavailable");
  }
  if (!result || typeof result !== "object")
    throw Error("providerWorkerUnavailable");
  if (!response.ok)
    throw Error(
      typeof result.code === "string"
        ? result.code
        : "providerWorkerUnavailable",
    );
  return result;
}
