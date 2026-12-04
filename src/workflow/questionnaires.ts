import { sha256 } from "../core/collection";
import {
  closeQuestionnaire,
  definition,
  findInstance,
  ingestResponse,
  providerIntakeRecovered,
  requestQuestionnaire,
  type Instance,
  type WorkflowStore,
} from "./engine";
import type {
  ConnectedCollectionProvider,
  ProviderOperation,
  ProviderQuestionnaire,
} from "./provider";
import type { WorkflowDatabase } from "./store";

const operations = new Set([
  "inspect",
  "create",
  "publish",
  "recover",
  "close",
]);
const noDispatch = new Set([
  "providerAuthRequired",
  "providerKeyringUnavailable",
  "providerConnectorUnavailable",
  "providerConnectorIncompatible",
  "providerNotConfigured",
]);

function safeCode(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return /^provider[A-Z][a-zA-Z]{1,64}$/.test(code)
    ? code
    : "providerOperationUncertain";
}
function roundFor(instance: Instance, requestId: string) {
  const round = instance.requests.find(
    ({ request }) => request.requestId === requestId,
  );
  if (!round) throw Error("collectionUnknown");
  return round;
}

export class Questionnaires {
  private connection: "disconnected" | "sign-in" | "ready" = "disconnected";
  private connectionError?: string;
  private connecting = false;
  private stopping = false;
  private blockedUntil = 0;
  private inFlight = new Set<string>();
  private schedule = new Map<string, { failures: number; next: number }>();

  constructor(
    private db: WorkflowDatabase,
    private provider: ConnectedCollectionProvider,
    private responseDirectory?: string,
  ) {}

  status() {
    const config = this.db.read().collectionConnection;
    return {
      type: "google-forms",
      configured: !!config?.id,
      authorization: config?.authorization,
      paused: !!config?.paused,
      connection:
        this.connection === "disconnected" && config?.id && !config.paused
          ? "unchecked"
          : this.connection,
      error: this.connectionError,
      responseDirectory: this.responseDirectory,
    };
  }

  async configure(operation: string, credentials?: string) {
    if (operation === "status") return this.status();
    if (this.stopping || this.connecting || this.inFlight.size)
      throw Error("providerBusy");
    this.connecting = true;
    this.connectionError = undefined;
    try {
      const config = this.db.read().collectionConnection;
      if (operation === "configure") {
        if (config?.id) throw Error("providerAlreadyConfigured");
        if (!credentials || Buffer.byteLength(credentials) > 65536)
          throw Error("providerInvalidCredentials");
        const id = crypto.randomUUID();
        await this.provider.configure(id, credentials);
        try {
          await this.db.update((state) => {
            state.collectionConnection = {
              id,
              paused: true,
              authorization: "pending",
            };
          });
        } catch (error) {
          await this.provider.forget(id);
          throw error;
        }
        this.connection = "disconnected";
      } else if (operation === "forget" || operation === "disconnect") {
        if (operation === "forget" && config?.id)
          await this.provider.forget(config.id);
        await this.provider.disconnect();
        this.connection = "disconnected";
        await this.db.update((state) => {
          if (operation === "forget") delete state.collectionConnection;
          else if (state.collectionConnection?.id)
            state.collectionConnection.paused = true;
        });
      } else if (operation === "connect" || operation === "test") {
        if (!config?.id) throw Error("providerNotConfigured");
        if (operation === "connect") {
          const authorizationUrl = await this.provider.connect(config.id);
          await this.enable();
          this.connection = "sign-in";
          return { ...this.status(), authorizationUrl };
        }
        if (config.paused) throw Error("providerAuthRequired");
        await this.provider.test(config.id);
        this.schedule.clear();
        await this.db.update((state) => {
          const connection = state.collectionConnection;
          if (connection && connection.id === config.id)
            connection.authorization = "confirmed";
        });
        this.connection = "ready";
      } else throw Error("providerUnknownOperation");
      return this.status();
    } catch (error) {
      this.connectionError = safeCode(error);
      if (this.connectionError === "providerAuthRequired")
        this.connection = "sign-in";
      throw Error(this.connectionError);
    } finally {
      this.connecting = false;
    }
  }

  private async enable() {
    await this.db.update((state) => {
      if (state.collectionConnection) delete state.collectionConnection.paused;
    });
    this.schedule.clear();
    this.blockedUntil = 0;
  }

  private async prepare(
    state: WorkflowStore,
    instanceId: string,
    command: ProviderOperation,
    requestId: string | undefined,
    account: string,
    approved: boolean,
  ) {
    const instance = findInstance(state, instanceId);
    let round = requestId ? roundFor(instance, requestId) : undefined;
    if (!round) {
      if (command !== "create") throw Error("collectionUnknown");
      round = [...instance.requests]
        .reverse()
        .find(
          (candidate) =>
            candidate.provider === "google-forms" &&
            !candidate.closed &&
            !candidate.respondentUrl &&
            candidate.remote?.view?.state !== "closed" &&
            !instance.receipts.some(
              ({ requestId }) => requestId === candidate.request.requestId,
            ),
        );
      if (!round) {
        const request = await requestQuestionnaire(state, instanceId);
        round = roundFor(instance, request.requestId);
      }
    }
    if (
      round.provider !== "google-forms" ||
      round.respondentUrl ||
      (round.closed && command !== "inspect")
    )
      throw Error("providerRoundUnavailable");
    if (round.remote && round.remote.connectionId !== account)
      throw Error("providerConnectionChanged");
    const hadRemote = !!round.remote;
    if (command !== "create" && !hadRemote)
      throw Error("providerRoundUnavailable");
    const remote = (round.remote ??= { connectionId: account });
    if (remote.pending && command !== "inspect")
      throw Error("providerInspectFirst");
    if (
      command === "create" &&
      remote.creationUncertain &&
      !(approved && remote.view?.state === "missing")
    )
      throw Error("providerInspectFirst");
    if (
      command === "publish" &&
      (!approved || remote.view?.state !== "draft" || remote.error)
    )
      throw Error(
        !approved ? "providerApprovalRequired" : "providerInspectFirst",
      );
    if (command === "close" && !approved)
      throw Error("providerApprovalRequired");

    const previous =
      remote.pending === "close" && remote.view
        ? { ...remote.view, state: "closing" as const }
        : remote.view;
    if (
      command === "create" &&
      remote.view?.formId &&
      remote.view.state !== "building"
    )
      return { request: round.request, previous, hadRemote, call: false };
    // Only durable state is changed inside this transaction. External requests
    // run once outside the compare-and-swap callback.
    if (command !== "inspect" && command !== "recover") {
      remote.pending = command;
      if (command === "create") remote.creationUncertain = true;
    }
    return { request: round.request, previous, hadRemote, call: true };
  }

  async operate(
    instanceId: string,
    operation: string,
    requestId?: string,
    approved = false,
  ) {
    if (!operations.has(operation)) throw Error("providerUnknownOperation");
    if (this.stopping || this.connecting || this.inFlight.has(instanceId))
      throw Error("providerBusy");
    const config = this.db.read().collectionConnection;
    if (!config?.id) throw Error("providerNotConfigured");
    if (config.paused) throw Error("providerAuthRequired");
    if (Date.now() < this.blockedUntil) throw Error("providerQuota");
    const account = config.id;
    this.inFlight.add(instanceId);
    try {
      const command = operation as ProviderOperation;
      const attempt = await this.db.update((state) =>
        this.prepare(state, instanceId, command, requestId, account, approved),
      );
      const id = attempt.request.requestId;
      if (attempt.call) {
        try {
          const state = this.db.read();
          const instance = findInstance(state, instanceId);
          const view = await this.provider.operate(
            account,
            command,
            attempt.request,
            approved,
            attempt.previous,
            (partial) =>
              this.db.update((state) => {
                roundFor(findInstance(state, instanceId), id).remote!.view =
                  partial;
              }),
            definition(state, instance.workflowId, instance.revision).workflow
              .title,
          );
          await this.db.update((state) => {
            const remote = roundFor(
              findInstance(state, instanceId),
              id,
            ).remote!;
            remote.view = view;
            delete remote.error;
            if (view.state !== "missing") delete remote.creationUncertain;
            delete remote.pending;
            const config = state.collectionConnection;
            if (config?.id === account) config.authorization = "confirmed";
          });
          if (
            view.mapping &&
            (view.state === "closed" || command === "recover") &&
            !roundFor(findInstance(this.db.read(), instanceId), id).closed
          )
            await this.retrieve(account, instanceId, id, view);
          this.schedule.delete(id);
          this.connection = "ready";
          this.connectionError = undefined;
        } catch (error) {
          const code = safeCode(error);
          this.recordError(code, error);
          await this.db.update((state) => {
            const round = roundFor(findInstance(state, instanceId), id);
            if (
              !attempt.hadRemote &&
              noDispatch.has(code) &&
              !round.remote?.view
            ) {
              delete round.remote;
              return;
            }
            // An unknown write outcome stays pending until read-only inspection.
            round.remote!.error = code;
          });
          throw Error(code);
        }
      }
      const current = roundFor(findInstance(this.db.read(), instanceId), id);
      return {
        requestId: id,
        state: current.remote?.view?.state ?? "missing",
        formId: current.remote?.view?.formId,
        editUrl: current.remote?.view?.editUrl,
        respondentUrl: current.remote?.view?.respondentUrl,
        intakeClosed: !!current.closed,
        creationUncertain: !!current.remote?.creationUncertain,
        recovering: current.remote?.view?.recovering === true,
        diagnostic: current.remote?.view?.diagnostic,
      };
    } finally {
      this.inFlight.delete(instanceId);
    }
  }

  private recordError(code: string, error: unknown) {
    const retryAfter = (error as { retryAfterMs?: number })?.retryAfterMs ?? 0;
    if (code === "providerQuota" || retryAfter)
      this.blockedUntil = Math.max(
        this.blockedUntil,
        Date.now() + Math.max(retryAfter, 10_000),
      );
    this.connectionError = code;
    if (code === "providerAuthRequired") this.connection = "sign-in";
  }

  private async retrieve(
    account: string,
    instanceId: string,
    requestId: string,
    view: ProviderQuestionnaire,
    signal?: AbortSignal,
  ) {
    const request = roundFor(
      findInstance(this.db.read(), instanceId),
      requestId,
    ).request;
    const ids = new Set<string>();
    let issue: string | undefined;
    for await (const item of this.provider.responses(account, request, view)) {
      if (this.stopping || signal?.aborted) throw Error("providerUnavailable");
      if ("response" in item) {
        const text = JSON.stringify(item.response);
        const digest = await sha256(text);
        const result = await this.db.update((state) =>
          ingestResponse(state, text, "Google Forms", "forms:" + digest, true),
        );
        if (result.responseId) ids.add(result.responseId);
        if (result.status === "quarantined") issue = result.code;
      } else {
        ids.add(item.responseId);
        issue = item.code;
        await this.db.update((state) => {
          const key = "forms-invalid:" + requestId + ":" + item.responseId;
          if (!state.inbox.some((entry) => entry.key === key))
            state.inbox.push({
              key,
              file: "Google Forms",
              at: new Date().toISOString(),
              status: "quarantined",
              code: item.code,
              instanceId,
              responseId: item.responseId,
            });
        });
      }
    }
    await this.db.update(async (state) => {
      const instance = findInstance(state, instanceId);
      const round = roundFor(instance, requestId);
      const config = state.collectionConnection;
      if (config?.id === account) config.authorization = "confirmed";
      const remote = round.remote!;
      remote.view = {
        ...view,
        diagnostic: issue,
        recovering: false,
        ...(view.state === "closed" ? { responseIds: [...ids].sort() } : {}),
      };
      delete remote.error;
      if (
        !round.closed &&
        instance.state !== "running" &&
        view.state === "closed" &&
        providerIntakeRecovered(instance, round)
      )
        await closeQuestionnaire(state, instanceId, requestId);
    });
  }

  async poll(signal?: AbortSignal) {
    const state = this.db.read();
    const config = state.collectionConnection;
    if (
      !config?.id ||
      config.paused ||
      this.connecting ||
      this.stopping ||
      Date.now() < this.blockedUntil
    )
      return;
    const account = config.id;
    for (const instance of state.instances) {
      if (this.inFlight.has(instance.id)) continue;
      for (const round of instance.requests) {
        const requestId = round.request.requestId;
        const remote = round.remote;
        const view = remote?.view;
        if (
          this.connecting ||
          this.stopping ||
          signal?.aborted ||
          round.closed ||
          remote?.connectionId !== account ||
          remote.pending ||
          !view?.mapping ||
          !["active", "closed"].includes(view.state)
        )
          continue;
        const previous = this.schedule.get(requestId);
        if (previous && previous.next > Date.now()) continue;
        this.inFlight.add(instance.id);
        try {
          await this.retrieve(account, instance.id, requestId, view, signal);
          this.schedule.set(requestId, {
            failures: 0,
            next: Date.now() + 15_000,
          });
          this.connection = "ready";
          this.connectionError = undefined;
        } catch (error) {
          const code = safeCode(error);
          this.recordError(code, error);
          const failures = (previous?.failures ?? 0) + 1;
          const retryAfter =
            (error as { retryAfterMs?: number })?.retryAfterMs ?? 0;
          const backoff = Math.min(300_000, 5_000 * 2 ** Math.min(failures, 6));
          const needsReview = [
            "providerDraftChanged",
            "providerPermissionDenied",
            "providerFormMissing",
          ].includes(code);
          if (needsReview) {
            await this.db.update((state) => {
              roundFor(
                findInstance(state, instance.id),
                requestId,
              ).remote!.error = code;
            });
          }
          this.schedule.set(requestId, {
            failures,
            next: needsReview
              ? Infinity
              : Date.now() +
                Math.max(retryAfter, backoff * (0.75 + Math.random() / 2)),
          });
          if (code === "providerAuthRequired" || code === "providerQuota")
            return;
        } finally {
          this.inFlight.delete(instance.id);
        }
      }
    }
  }

  async disconnect() {
    this.stopping = true;
    await this.provider.disconnect();
  }
}
