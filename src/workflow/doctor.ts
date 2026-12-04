import { accessSync, constants, statSync } from "node:fs";
import { createRequire } from "node:module";
import { version } from "../../package.json";
import * as session from "../core/session";
import { googleFormsInstallation } from "./google-forms";
import {
  processAlive,
  readWorkflowMetadata,
  workflowStateFile,
  workflowStateLocation,
} from "./store";
import { callLocalWorker, readWorkerConnection } from "./worker-connection";

const require = createRequire(import.meta.url);

function localState(folder: string) {
  try {
    const directory = statSync(folder);
    if (!directory.isDirectory()) return { status: "unavailable" as const };
    accessSync(folder, constants.R_OK | constants.W_OK | constants.X_OK);
    const file = workflowStateFile(folder);
    const stat = statSync(file);
    if (!stat.isFile()) return { status: "unavailable" as const };
    accessSync(file, constants.R_OK | constants.W_OK);
    const permissions = process.getuid
      ? directory.uid === process.getuid() &&
        stat.uid === process.getuid() &&
        ((directory.mode | stat.mode) & 0o077) === 0
        ? "owner-only"
        : "review-access"
      : "unverified";
    return {
      status: "available" as const,
      permissions,
      metadata: readWorkflowMetadata(folder),
    };
  } catch (error) {
    return {
      status:
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? ("not-initialized" as const)
          : ("unavailable" as const),
    };
  }
}

function hasModule(name: string) {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

function chromiumInstalled() {
  try {
    const executable: string = require("playwright").chromium.executablePath();
    accessSync(executable, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function providerStatus(
  folder: string,
  state: ReturnType<typeof localState>,
  live: boolean,
  installation: ReturnType<typeof googleFormsInstallation>,
) {
  const metadata = state.metadata;
  const lease = metadata?.worker;
  let worker =
    state.status === "unavailable"
      ? "unverified"
      : lease && processAlive(lease.pid)
        ? "unreachable"
        : "stopped";
  let local: Record<string, unknown> = {};
  if (worker === "unreachable" && readWorkerConnection(folder)) {
    try {
      local = await callLocalWorker(
        folder,
        { action: "collection-provider", operation: "status" },
        { timeout: 1500 },
      );
      worker = "running";
    } catch {
      // The lease alone does not establish a working dashboard.
    }
  }
  const configured =
    typeof local.configured === "boolean"
      ? local.configured
      : (metadata?.configured ??
        (state.status === "not-initialized" ? false : undefined));
  const paused =
    typeof local.paused === "boolean" ? local.paused : metadata?.paused;
  const storedAuthorization = local.authorization ?? metadata?.authorization;
  let authorization = "unverified";
  let error = local.error;
  let checked = false;
  if (
    live &&
    worker === "running" &&
    configured &&
    !paused &&
    ["supported", "unverified"].includes(installation.status)
  ) {
    checked = true;
    try {
      await callLocalWorker(
        folder,
        { action: "collection-provider", operation: "test" },
        { timeout: 20_000 },
      );
      authorization = "verified";
      error = undefined;
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  if (configured === false) authorization = "not-configured";
  else if (paused)
    authorization =
      storedAuthorization === "pending"
        ? "configured-not-authorized"
        : "paused";
  else if (error === "providerAuthRequired")
    authorization =
      storedAuthorization === "confirmed"
        ? "reauthorization-required"
        : storedAuthorization === "pending"
          ? "configured-not-authorized"
          : "authorization-required";
  else if (error === "providerNotConfigured")
    authorization = "credentials-missing";
  else if (error === "providerKeyringUnavailable")
    authorization = "credential-store-unavailable";
  else if (error === "providerConnectorIncompatible")
    installation.status = "incompatible";
  else if (error === "providerConnectorUnavailable")
    installation.status = "load-failed";
  else if (error === "providerUnavailable" || error === "providerQuota")
    authorization = "provider-unavailable";
  else if (!checked && local.connection === "ready" && !error)
    authorization = "previously-verified";

  const available =
    worker === "running" &&
    configured &&
    ["supported", "unverified"].includes(installation.status) &&
    ["verified", "previously-verified"].includes(authorization);
  const readiness =
    state.status !== "available" ||
    worker !== "running" ||
    configured === false ||
    !["supported", "unverified"].includes(installation.status)
      ? "blocked"
      : available
        ? "ready-to-attempt"
        : authorization === "unverified"
          ? "unverified"
          : "blocked";
  return {
    worker,
    google: {
      adapter: installation,
      configured: configured ?? "unverified",
      authorization,
      liveCheck: checked ? "attempted" : "not-run",
      draftCreation: readiness,
      responseRecovery: readiness,
    },
  };
}

export async function workflowDoctor(
  explicit: string | undefined,
  live: boolean,
  installation = googleFormsInstallation(),
) {
  const { folder, selection } = workflowStateLocation(explicit);
  const state = localState(folder);
  const { worker, google } = await providerStatus(folder, state, live, {
    ...installation,
  });
  const next =
    state.status === "unavailable"
      ? "check-workspace-access"
      : state.permissions === "review-access"
        ? "review-workspace-permissions"
        : !["supported", "unverified"].includes(google.adapter.status)
          ? "check-adapter-setup"
          : worker === "stopped"
            ? "start-worker"
            : worker !== "running"
              ? "check-worker-connection"
              : google.authorization === "not-configured" ||
                  google.authorization === "credentials-missing"
                ? "configure-google"
                : google.authorization === "credential-store-unavailable"
                  ? "unlock-credential-store"
                  : google.authorization === "provider-unavailable"
                    ? "retry-later-or-use-offline"
                    : google.authorization === "unverified"
                      ? "check-authorization-if-needed"
                      : google.draftCreation === "blocked"
                        ? "connect-google-in-host-browser"
                        : "use-existing-workflow";
  return {
    format: "veraflow-workflow-readiness",
    version: 1,
    veraFlowVersion: version,
    runtime: {
      node: process.versions.node,
      workflowSupported: Number(process.versions.node.split(".")[0]) >= 24,
    },
    workspace: {
      selection,
      state: state.status,
      permissions: state.permissions ?? "unverified",
    },
    worker,
    google,
    capabilities: {
      standaloneQuestionnaire: true,
      guidedEntryInThisSource: "guidedItems" in session,
      chromiumExecutable: chromiumInstalled(),
      pdfLibraries:
        hasModule("pdf-lib") && hasModule("pdfjs-dist/package.json"),
    },
    next,
  };
}

const nextSteps: Record<string, string> = {
  "check-workspace-access":
    "Check the selected state directory and its filesystem permissions.",
  "review-workspace-permissions":
    "Check that the state directory and database are private to the operator.",
  "check-adapter-setup":
    "For Google Forms, check the adjacent VeraFlow Integrations v0.2.0 checkout and its Forms REST dependencies.",
  "start-worker":
    "Start veraflow workflow-worker for the selected workspace if you need Google Forms.",
  "check-worker-connection":
    "Check the worker for this workspace. Restart it normally if it cannot be reached.",
  "configure-google":
    "If you need Google Forms, configure the Desktop client for this workspace once.",
  "unlock-credential-store":
    "Unlock the operating-system credential store for the worker.",
  "retry-later-or-use-offline":
    "Retry the provider later or choose a translated message or standalone questionnaire.",
  "check-authorization-if-needed":
    "If a live authorization check is approved, run veraflow workflow-doctor --live.",
  "connect-google-in-host-browser":
    "Choose Connect Google account and finish consent in a browser on the worker’s host.",
  "use-existing-workflow":
    "Reuse this workspace and its Google connection. A form’s permissions are checked during the requested operation.",
};

export function formatWorkflowDoctor(
  report: Awaited<ReturnType<typeof workflowDoctor>>,
) {
  const { workspace, google, worker, runtime, veraFlowVersion, capabilities } =
    report;
  return [
    `VeraFlow ${veraFlowVersion} · Node ${runtime.node} · ${runtime.workflowSupported ? "workflow runtime supported" : "Node 24 or later recommended"}`,
    `Workspace (${workspace.selection}) · ${workspace.state} · permissions ${workspace.permissions}`,
    `Worker · ${worker}`,
    `Google Forms · adapter ${google.adapter.status}${google.adapter.version ? " " + google.adapter.version : ""} · authorization ${google.authorization}`,
    `Draft creation and response recovery · ${google.draftCreation} · live authorization check ${google.liveCheck}`,
    `Standalone VFW questionnaire available · Guided Entry in this source ${capabilities.guidedEntryInThisSource ? "available" : "unavailable"}`,
    `Optional · Chromium executable ${capabilities.chromiumExecutable ? "found" : "unavailable"} · PDF libraries ${capabilities.pdfLibraries ? "found" : "unavailable"}`,
    nextSteps[report.next],
  ].join("\n");
}
