import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBridge as windows } from "../apps/windows/engine";
import { createBridge as mac } from "../src/macos-bridge";
import { openNativeAppRecord } from "../src/core/native-app-record";
import { Assistant } from "../src/assistance/host";
import { lamp } from "../src/assistance/lamp";
import {
  validateResponse,
  type AssistanceRequest,
  type Response,
} from "../src/assistance/contract";

const fixture = (name: string) =>
  readFileSync(
    new URL("../examples/apps/" + name + ".json", import.meta.url),
    "utf8",
  );
const app = fixture("lamp.app"),
  record = fixture("lamp.record");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const input = { app, record, workspace: "support" };
const id = randomUUID();

test("strict offline response envelope, evidence identity and editable targets", () => {
  const request: AssistanceRequest = {
    version: 1,
    requestId: id,
    language: "en",
    task: "diagnose",
    inputs: { model: "Lumen 7", symptom: "flickers", outlet: "" },
  };
  const answer = lamp.provide(request) as Response;
  const [source] = answer.evidence;
  for (const invalid of [
    null,
    [],
    { ...answer, action: "run" },
    { ...answer, version: 2 },
    { ...answer, requestId: randomUUID() },
    { ...answer, answer: "x".repeat(601) },
    { ...answer, answer: "unsafe\0" },
    { ...answer, questions: [false] },
    { ...answer, suggestions: Array(5).fill("a") },
    { ...answer, edits: [...answer.edits, ...answer.edits] },
    { ...answer, edits: [{ field: "contact", value: "overwrite" }] },
    { ...answer, outcome: "insufficient" },
    { ...answer, evidence: [] },
    { ...answer, evidence: [source, source] },
    ...["articleId", "section", "revision", "language", "title", "url"].map(
      (k) => ({ ...answer, evidence: [{ ...source, [k]: "unknown" }] }),
    ),
  ])
    assert.throws(() => validateResponse(invalid, request, lamp));
  assert.equal(
    validateResponse(answer, request, lamp).evidence[0].excerpt,
    lamp.sources[0].excerpt,
  );
});

test("timeout before response and expiry after review consume the grant", () => {
  let time = 0;
  const host = new Assistant(false, () => time);
  const context = openNativeAppRecord(app, record, "support", digest);
  const run = (
    action: Parameters<Assistant["run"]>[0]["action"],
    requestId = id,
  ) => host.run({ action, requestId }, context);
  run("assistant-start");
  time = 10000;
  assert.throws(() => run("assistant-answer"));
  const retry = randomUUID();
  run("assistant-start", retry);
  run("assistant-answer", retry);
  time += 300000;
  assert.throws(() => run("assistant-accept", retry));
});

for (const platform of ["Windows", "macOS"])
  test(
    platform + " offline review, cancellation, scope and save",
    async (t) => {
      Object.defineProperty(globalThis, "hostSha256", {
        value: digest,
        configurable: true,
      });
      t.after(() => {
        Reflect.deleteProperty(globalThis, "hostSha256");
      });
      const fetch = t.mock.method(globalThis, "fetch", () => {
        throw Error("offline");
      });
      const bridge = platform === "Windows" ? windows() : mac(false, digest);
      const send = async (action: string, params: object = {}) =>
        JSON.parse(await bridge(JSON.stringify({ action, ...params })));
      const edit = (field: string, value: string) =>
        send(
          "edit",
          platform === "Windows"
            ? { values: [[field, value]] }
            : { field, value },
        );
      const call = (action: string, requestId: string) =>
        send("assistant-" + action, { requestId });
      const ask = async () => {
        const requestId = randomUUID();
        assert.ok(!(await call("start", requestId)).error);
        return (await call("answer", requestId)).assistance;
      };
      const observed = t.mock.method(lamp, "provide");
      const open = () => send("open-app-record", input);
      assert.equal((await open()).form.assistantEnabled, true);
      assert.equal(observed.mock.callCount(), 0);
      await edit("contact", "excluded-value");
      await edit("notes", "previous draft");
      const before = (await send("save")).content;
      const first = await ask();
      assert.equal(first.edit.before, "previous draft");
      assert.deepEqual(observed.mock.calls[0].arguments, [
        {
          version: 1,
          requestId: first.requestId,
          task: "diagnose",
          language: "en",
          inputs: { model: "Lumen 7", symptom: "Lamp flickers", outlet: "" },
        },
      ]);
      await call("cancel", first.requestId);
      assert.ok((await call("accept", first.requestId)).error);
      assert.equal((await send("save")).content, before);
      const old = randomUUID(),
        fresh = randomUUID();
      await call("start", old);
      await call("start", fresh);
      assert.ok((await call("answer", old)).error);
      assert.ok((await call("answer", fresh)).assistance);
      await edit("outlet", "yes");
      await edit("outlet", "");
      assert.ok((await call("accept", fresh)).error);
      const cancel = randomUUID();
      await call("start", cancel);
      await call("cancel", cancel);
      assert.ok((await call("answer", cancel)).error);
      for (const change of [
        { workspace: "archive" },
        { record: JSON.stringify({ ...JSON.parse(record), id: randomUUID() }) },
      ]) {
        const review = await ask();
        const switched = await send("open-app-record", { ...input, ...change });
        assert.ok(switched.form);
        if (change.workspace) assert.ok(!switched.form.assistantEnabled);
        assert.ok((await call("accept", review.requestId)).error);
        await open();
      }
      const faulty = randomUUID();
      observed.mock.mockImplementationOnce(() => {
        throw Error("excluded-value");
      });
      await call("start", faulty);
      const diagnostic = await call("answer", faulty);
      assert.ok(diagnostic.error);
      assert.doesNotMatch(
        JSON.stringify(diagnostic),
        /excluded-value|flickers|Lumen/,
      );
      await edit("outlet", "yes");
      const next = await ask();
      assert.deepEqual(next.questions, ["Did the flicker persist?"]);
      const accepted = await call("accept", next.requestId);
      assert.ok(accepted.changed);
      assert.ok((await call("accept", next.requestId)).error);
      const copy = await send("save");
      const reopened = await send("open-app-record", {
        ...input,
        record: copy.content,
      });
      const note = reopened.form.fields.find(
        (f: { id: string }) => f.id === "notes",
      );
      assert.equal(note.value, next.edit.value);
      assert.notEqual(note.status, "verified");
      await edit("model", "Unknown");
      const unknown = await ask();
      assert.equal(unknown.edit, undefined);
      assert.deepEqual(unknown.evidence, []);
      await call("start", id);
      await send("close");
      assert.ok((await call("answer", id)).error);
      const ordinary = await send("open-app-record", {
        app: fixture("dispatch.app"),
        record: fixture("dispatch.record"),
        workspace: "outbound",
      });
      assert.ok(ordinary.form && !ordinary.form.assistantEnabled);
      assert.ok((await call("start", randomUUID())).error);
      assert.equal(fetch.mock.callCount(), 0);
    },
  );

test("bilingual guide resolution and exact package revision opt-in", () => {
  const context = openNativeAppRecord(app, record, "support", digest);
  const host = new Assistant(true);
  host.run({ action: "assistant-start", requestId: id }, context);
  const result = host.run(
    { action: "assistant-answer", requestId: id },
    context,
  );
  assert.ok("assistance" in result && result.assistance);
  assert.equal(result.assistance.evidence[0].language, "zh-CN");
  assert.match(result.assistance.questions[0], /插座/);
  assert.throws(() =>
    host.run(
      { action: "assistant-start", requestId: randomUUID() },
      { ...context, packageRevision: "0".repeat(64) },
    ),
  );
});
