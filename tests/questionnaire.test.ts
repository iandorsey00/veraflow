import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  createCollectionResponse,
  type CollectionRequest,
} from "../src/core/collection";
import {
  closeQuestionnaire,
  createInstance,
  findInstance,
  ingestResponse,
  registerWorkflow,
  requestQuestionnaire,
  resolveResponse,
  verifyValue,
} from "../src/workflow/engine";
import type {
  ProviderOperation,
  ProviderQuestionnaire,
} from "../src/workflow/provider";
import { Questionnaires } from "../src/workflow/questionnaires";
import { readWorkflow } from "../src/workflow/spec";
import { WorkflowDatabase } from "../src/workflow/store";

const deployment =
  "https://script.google.com/macros/s/FictionalDeployment123/exec";
const replaced =
  "https://script.google.com/macros/s/FictionalDeployment456/exec";
const formUrl = "https://docs.google.com/forms/d/form_1/edit";
const respondentUrl = "https://docs.google.com/forms/d/e/public_1/viewform";
const demo = new URL("../examples/source/collection/", import.meta.url);
const workflow = readWorkflow(
  await readFile(new URL("employment-workflow.json5", demo), "utf8"),
  true,
);
const form = await readFile(new URL("employment.vf", demo), "utf8");

const seed = (name: string) =>
  JSON.stringify({
    full_name: name,
    employment_status: "employed",
    employer: "Private fictional employer",
  });

class MockProvider {
  authenticated = true;
  calls: {
    action: ProviderOperation;
    request: CollectionRequest;
    approved: boolean;
  }[] = [];
  forms = new Map<string, ProviderQuestionnaire>();
  fail?: string;
  nextClosureIds: string[] = [];
  async configure() {}
  async forget() {}
  async connect() {
    return "https://accounts.google.com/o/oauth2/v2/auth";
  }
  retrieved: unknown[] = [];
  invalid: string[] = [];
  async *responses() {
    for (const responseId of this.invalid)
      yield { responseId, code: "providerInvalidAnswer" };
    for (const response of this.retrieved) yield { response };
  }
  async test() {
    if (!this.authenticated) throw Error("providerAuthRequired");
  }
  async disconnect() {}
  async operate(
    _url: string,
    action: ProviderOperation,
    request: CollectionRequest,
    approved: boolean,
  ) {
    this.calls.push({ action, request, approved });
    if (!this.authenticated) throw Error("providerAuthRequired");
    if (this.fail) throw Error(this.fail);
    const id = request.requestId;
    const existing = this.forms.get(id);
    if (action === "inspect") return existing ?? { state: "missing" as const };
    if (action === "create") {
      if (existing) return existing;
      const draft: ProviderQuestionnaire = {
        state: "draft",
        formId: "form_" + (this.forms.size + 1),
        mapping: request.questions.map((question) => ({
          id: question.id,
          field: question.id,
        })),
        editUrl: formUrl,
      };
      this.forms.set(id, draft);
      return draft;
    }
    assert.ok(existing);
    if (action === "recover") return existing;
    assert.equal(approved, true);
    const result: ProviderQuestionnaire =
      action === "publish"
        ? { ...existing, state: "active", respondentUrl }
        : {
            ...existing,
            state: "closed",
            respondentUrl: undefined,
            responseIds: this.nextClosureIds,
          };
    this.forms.set(id, result);
    return result;
  }
}

async function setup(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-questionnaire-"));
  const connections: WorkflowDatabase[] = [];
  const connect = () => {
    const db = new WorkflowDatabase(folder);
    connections.push(db);
    return db;
  };
  const db = connect();
  t.after(async () => {
    connections.forEach((connection) => connection.close());
    await rm(folder, { recursive: true, force: true });
  });
  await db.update((state) => registerWorkflow(state, workflow, form));
  const provider = new MockProvider();
  const management = new Questionnaires(db, provider);
  await management.configure("configure", deployment);
  await management.configure("connect");
  const instance = (name: string) =>
    db.update((state) =>
      createInstance(state, workflow.id, undefined, seed(name)),
    );
  return { db, connect, provider, management, instance };
}

test("creates isolated drafts, reuses a request, and publishes only after explicit approval", async (t) => {
  const { db, provider, management, instance } = await setup(t);
  const [first, second] = await Promise.all([
    instance("Private Alice"),
    instance("Private Bob"),
  ]);
  const [draft, other] = await Promise.all([
    management.operate(first.id, "create"),
    management.operate(second.id, "create"),
  ]);
  assert.notEqual(other.requestId, draft.requestId);
  assert.notEqual(other.formId, draft.formId);
  assert.equal(draft.state, "draft");
  assert.equal(draft.respondentUrl, undefined);
  assert.equal(
    (await management.operate(first.id, "create")).requestId,
    draft.requestId,
  );
  assert.equal(provider.calls.length, 2);
  for (const { request } of provider.calls) {
    assert.deepEqual(Object.keys(request).sort(), [
      "format",
      "questions",
      "requestId",
      "version",
    ]);
    assert.doesNotMatch(
      JSON.stringify(request),
      /Private Alice|Private Bob|Private fictional employer/,
    );
  }
  await assert.rejects(
    management.operate(first.id, "publish", draft.requestId),
    /providerApprovalRequired/,
  );
  assert.equal(provider.calls.length, 2);
  const published = await management.operate(
    first.id,
    "publish",
    draft.requestId,
    true,
  );
  assert.equal(published.respondentUrl, respondentUrl);
  assert.equal(
    findInstance(db.read(), second.id).requests[0].remote?.view?.state,
    "draft",
  );
  await management.configure("forget");
  await management.configure("configure", replaced);
  await management.configure("connect");
  await assert.rejects(
    management.operate(first.id, "inspect", draft.requestId),
    /providerConnectionChanged/,
  );
});

test("expired login is recoverable and interrupted creation survives a worker restart", async (t) => {
  const { db, provider, connect, management, instance } = await setup(t);
  const entry = await instance("Private Person");
  provider.authenticated = false;
  await assert.rejects(
    management.operate(entry.id, "create"),
    /providerAuthRequired/,
  );
  assert.equal(management.status().connection, "sign-in");
  let round = findInstance(db.read(), entry.id).requests[0];
  const id = round.request.requestId;
  assert.equal(round.remote, undefined);
  provider.authenticated = true;
  await management.configure("test");
  provider.fail = "providerOperationUncertain";
  await assert.rejects(
    management.operate(entry.id, "create"),
    /providerOperationUncertain/,
  );
  assert.equal(
    findInstance(db.read(), entry.id).requests[0].remote?.pending,
    "create",
  );

  const restarted = new Questionnaires(connect(), provider);
  assert.equal(restarted.status().connection, "unchecked");
  provider.fail = undefined;
  await assert.rejects(
    restarted.operate(entry.id, "create"),
    /providerInspectFirst/,
  );
  const inspected = await restarted.operate(entry.id, "inspect", id);
  assert.equal(inspected.state, "missing");
  assert.equal(inspected.creationUncertain, true);
  await assert.rejects(
    restarted.operate(entry.id, "create", id),
    /providerInspectFirst/,
  );
  assert.equal(
    (await restarted.operate(entry.id, "create", id, true)).requestId,
    id,
  );
  round = findInstance(db.read(), entry.id).requests[0];
  assert.equal(round.remote?.creationUncertain, undefined);
  assert.equal(provider.forms.size, 1);
});

test("closing Google preserves local intake until recovered answers correlate and synchronize", async (t) => {
  const { db, provider, management, instance } = await setup(t);
  const entry = await instance("Private Person");
  const draft = await management.operate(entry.id, "create");
  const round = findInstance(db.read(), entry.id).requests[0];
  await management.operate(entry.id, "publish", draft.requestId, true);
  const response = {
    ...createCollectionResponse(
      round.request,
      new Map([["job_title", "软件架构师"]]),
    ),
    responseId: "a".repeat(64),
  };

  await assert.rejects(
    management.operate(entry.id, "close", draft.requestId),
    /providerApprovalRequired/,
  );
  provider.invalid = [response.responseId];
  const closing = await management.operate(
    entry.id,
    "close",
    draft.requestId,
    true,
  );
  assert.equal(closing.state, "closed");
  assert.equal(closing.intakeClosed, false);
  await assert.rejects(
    db.update((state) => closeQuestionnaire(state, entry.id, draft.requestId)),
    /providerSyncPending/,
  );
  const unrelated = { ...response, requestId: crypto.randomUUID() };
  assert.equal(
    (
      await db.update((state) =>
        ingestResponse(
          state,
          JSON.stringify(unrelated),
          "old.json",
          "unrelated",
        ),
      )
    ).code,
    "collectionUnknown",
  );
  assert.equal(
    (await management.operate(entry.id, "inspect", draft.requestId))
      .intakeClosed,
    false,
  );
  assert.equal(
    (
      await db.update((state) =>
        ingestResponse(
          state,
          JSON.stringify(response),
          "synced.json",
          "synced",
        ),
      )
    ).status,
    "accepted",
  );
  provider.invalid = [];
  provider.retrieved = [response];
  assert.equal(
    (await management.operate(entry.id, "inspect", draft.requestId))
      .intakeClosed,
    true,
  );
  const current = findInstance(db.read(), entry.id);
  assert.equal(current.issues[0].code, "verificationRequired");
  assert.match(current.form, /Software Architect/);
});

test("manual handoff stays available without a configured connector", async (t) => {
  const { db, management, instance } = await setup(t);
  await management.configure("forget");
  const entry = await instance("Private Person");
  await assert.rejects(
    management.operate(entry.id, "create"),
    /providerNotConfigured/,
  );
  const request = await db.update((state) =>
    requestQuestionnaire(state, entry.id),
  );
  assert.equal(request.format, "veraflow-collection-request");
  await db.update((state) =>
    closeQuestionnaire(state, entry.id, request.requestId),
  );
  assert.equal(findInstance(db.read(), entry.id).requests[0].closed, true);
});

test("edited Google responses require conflict review, reverification, and manual requeue after autofill", async (t) => {
  const { db, management, instance } = await setup(t);
  const entry = await instance("Private Person");
  await management.operate(entry.id, "create");
  const round = findInstance(db.read(), entry.id).requests[0];
  const initial = {
    ...createCollectionResponse(
      round.request,
      new Map([["job_title", "软件架构师"]]),
    ),
    submittedAt: "2026-11-28T13:00:00.000Z",
  };
  const revised = {
    ...initial,
    submittedAt: "2026-11-28T14:00:00.000Z",
    fields: { job_title: "Quality Engineer" },
  };
  const deliver = (response: unknown, key: string) =>
    db.update((state) =>
      ingestResponse(
        state,
        JSON.stringify(response),
        "Google Forms",
        key,
        true,
      ),
    );
  const current = () => findInstance(db.read(), entry.id);
  const verifyTitle = (candidate: string) =>
    db.update((state) => verifyValue(state, entry.id, "job_title", candidate));

  assert.equal((await deliver(initial, "first")).status, "accepted");
  assert.equal(await verifyTitle("Software Architect"), true);
  await db.update((state) => {
    findInstance(state, entry.id).state = "autofilled";
  });
  assert.equal((await deliver(revised, "edit")).status, "conflict");
  assert.match(current().form, /Software Architect/);
  assert.equal((await deliver(revised, "edit")).status, "duplicate");
  assert.equal((await deliver(initial, "first")).status, "duplicate");
  await db.update((state) =>
    resolveResponse(state, entry.id, initial.responseId, "accept"),
  );
  assert.equal(current().state, "needs-attention");
  assert.equal(current().issues[0].code, "verificationRequired");
  assert.equal(await verifyTitle("Quality Engineer"), true);
  assert.equal(current().state, "ready");
});
