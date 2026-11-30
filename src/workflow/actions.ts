import {
  destinationInfo,
  isPdfDestination,
  isManualDestination,
  isPinnedDestination,
} from "./destination-spec";
import { sha256 } from "../core/collection";
import {
  associateQuestionnaire,
  authorizeDestination,
  hasDestinationAuthorization,
  changeExecution,
  closeQuestionnaire,
  createInstance,
  definition,
  findInstance,
  ingestResponse,
  providerIntakeRecovered,
  registerWorkflow,
  requestQuestionnaire,
  resolveResponse,
  setPaused,
  supplyValues,
  verifyValue,
} from "./engine";
import { collectionProvider } from "./provider";
import { readWorkflow } from "./spec";
import { processAlive, type WorkflowDatabase } from "./store";
import { validateDestination } from "./destination";

export function workflowStatus(db: WorkflowDatabase) {
  const state = db.read();
  return {
    format: "veraflow-workflow-status",
    version: 1,
    stopped: state.stopped,
    worker:
      state.worker && processAlive(state.worker.pid)
        ? { started: state.worker.started }
        : null,
    inboxError: state.inboxError,
    definitions: state.definitions.map((entry) => ({
      id: entry.workflow.id,
      title: entry.workflow.title,
      revision: entry.workflow.revision,
      provider: entry.workflow.collection.provider,
      paused: entry.paused,
      ...(isManualDestination(entry.workflow.destination)
        ? { manual: true }
        : {}),
      ...(isPinnedDestination(entry.workflow.destination)
        ? {
            destination: {
              ...destinationInfo(entry.workflow.destination),
              authorized: hasDestinationAuthorization(entry),
            },
          }
        : {}),
    })),
    instances: state.instances.map(
      ({ form: _form, record: _record, receipts, requests, ...instance }) => ({
        ...instance,
        requests: requests.map((round) => ({
          id: round.request.requestId,
          provider: round.provider,
          closed: round.closed,
          respondentUrl: round.remote
            ? !round.remote.pending && !round.remote.error
              ? round.remote.view?.respondentUrl
              : undefined
            : round.respondentUrl,
          received: receipts.filter(
            ({ requestId, disposition }) =>
              requestId === round.request.requestId &&
              disposition === "accepted",
          ).length,
          ...(round.remote
            ? {
                remote: {
                  state: round.remote.view?.state,
                  editUrl:
                    round.remote.view?.formId &&
                    /^[a-zA-Z0-9_-]{1,512}$/.test(round.remote.view.formId)
                      ? `https://docs.google.com/forms/d/${round.remote.view.formId}/edit`
                      : undefined,
                  pending: round.remote.pending,
                  error: round.remote.error ?? round.remote.view?.diagnostic,
                  recovering: round.remote.view?.recovering,
                  creationUncertain: round.remote.creationUncertain,
                  intakeRecovered: providerIntakeRecovered({ receipts }, round),
                },
              }
            : {}),
        })),
        responses: receipts.map(({ id, requestId, disposition }) => ({
          id,
          requestId,
          disposition,
        })),
      }),
    ),
    inbox: state.inbox.slice(-100).reverse(),
  };
}

export async function workflowAction(
  db: WorkflowDatabase,
  action: string,
  args: Record<string, unknown>,
) {
  const text = (name: string) => {
    if (typeof args[name] !== "string" || !args[name])
      throw Error("workflowMissingArgument");
    return args[name] as string;
  };
  const flag = (name: string) => {
    if (typeof args[name] !== "boolean") throw Error("workflowMissingArgument");
    return args[name] as boolean;
  };
  switch (action) {
    case "add": {
      const workflow = readWorkflow(
        text("workflow"),
        true,
        args.destination === undefined ? undefined : text("destination"),
      );
      validateDestination(workflow.destination);
      if (isPdfDestination(workflow.destination)) {
        const { validatePdf } = await import("./pdf-destination");
        await validatePdf(db.folder, workflow.destination);
      }
      await db.update((state) =>
        registerWorkflow(state, workflow, text("form")),
      );
      return { id: workflow.id, revision: workflow.revision };
    }
    case "destination-inspect": {
      const entry = definition(db.read(), text("id"), text("revision"));
      const destination = entry.workflow.destination;
      if (!isPinnedDestination(destination))
        throw Error("unsupportedWorkflowDestination");
      return { ...destination, authorized: hasDestinationAuthorization(entry) };
    }
    case "destination-authorization": {
      const enabled = flag("enabled");
      if (enabled && args.acknowledge !== true)
        throw Error("destinationAuthorizationRequired");
      return db.update((state) =>
        authorizeDestination(
          state,
          text("id"),
          text("revision"),
          text("fingerprint"),
          enabled,
        ),
      );
    }
    case "create":
      return db.update(async (state) => {
        const { id, revision } = await createInstance(
          state,
          text("id"),
          args.revision === undefined ? undefined : text("revision"),
          args.source === undefined ? undefined : text("source"),
        );
        return { id, revision };
      });
    case "request":
      return db.update(async (state) => {
        const id = text("id");
        const request = await requestQuestionnaire(state, id);
        const provider = findInstance(state, id).requests.at(-1)!.provider;
        return collectionProvider(provider).handoff(request);
      });
    case "request-inspect": {
      const round = findInstance(db.read(), text("id")).requests.find(
        ({ request }) => request.requestId === text("requestId"),
      );
      if (!round) throw Error("collectionUnknown");
      return collectionProvider(round.provider).handoff(round.request);
    }
    case "link":
      await db.update((state) =>
        associateQuestionnaire(
          state,
          text("id"),
          text("requestId"),
          text("url"),
        ),
      );
      return { ok: true };
    case "close":
      await db.update((state) =>
        closeQuestionnaire(state, text("id"), text("requestId")),
      );
      return { ok: true };
    case "import": {
      if (typeof args.response !== "string")
        throw Error("workflowMissingArgument");
      const response = args.response;
      const requestId =
        args.requestId === undefined ? undefined : text("requestId");
      // A selection in the wrong questionnaire must not replace the inbox entry for another import.
      const key = await sha256(
        requestId ? JSON.stringify([requestId, response]) : response,
      );
      return db.update((state) =>
        ingestResponse(state, response, "Manual import", key, false, requestId),
      );
    }
    case "values":
      await db.update((state) =>
        supplyValues(state, text("id"), text("source")),
      );
      return { ok: true };
    case "verify":
      return {
        matched: await db.update((state) =>
          verifyValue(state, text("id"), text("field"), text("candidate")),
        ),
      };
    case "resolve":
      await db.update((state) =>
        resolveResponse(
          state,
          text("id"),
          text("responseId"),
          text("decision"),
        ),
      );
      return { ok: true };
    case "execution":
      return db.update((state) => {
        const { id, state: status } = changeExecution(
          state,
          text("id"),
          text("transition"),
          args.acknowledge === true,
        );
        return { id, state: status };
      });
    case "pause":
      await db.update((state) => setPaused(state, text("id"), flag("enabled")));
      return { ok: true };
    case "stop":
      await db.update((state) => {
        state.stopped = flag("enabled");
      });
      return { ok: true };
    case "record": {
      const record = findInstance(db.read(), text("id")).record;
      if (!record) throw Error("recordNotReady");
      return record;
    }
    case "record-working":
      return { form: findInstance(db.read(), text("id")).form };
    case "response-inspect": {
      const receipt = findInstance(db.read(), text("id")).receipts.find(
        ({ id }) => id === text("responseId"),
      );
      if (!receipt?.pendingText) throw Error("workflowConflictNotFound");
      return { response: JSON.parse(receipt.pendingText) as unknown };
    }
    default:
      throw Error("workflowUnknownAction");
  }
}
