import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createHash } from "node:crypto";
import {
  normalizeCollectionAnswer,
  readCollectionRequest,
} from "../src/core/collection";
import {
  googleFormsInstallation,
  googleFormsProvider,
} from "../src/workflow/google-forms";

const included = process.env.VERAFLOW_TEST_FORMS_REST === "1";
const integration = new URL("../integrations/", import.meta.url);
const adapter = new URL("forms-rest/index.mjs", integration);
const requestFixture = new URL("examples/collection-request.json", integration);

test(
  "the worker loads the Forms adapter from this source checkout",
  { skip: !included },
  async () => {
    assert.deepEqual(googleFormsInstallation(), {
      status: "supported",
      version: "0.2.0",
    });
    await assert.rejects(
      async () => googleFormsProvider().configure("fictional", "{}"),
      { message: "providerInvalidCredentials" },
    );
  },
);

test(
  "official Forms wire mapping round-trips the existing eight-type native fixture",
  { skip: !included },
  async () => {
    const { itemsFor, mappingFor, normalizeResponse, GoogleFormsRest } =
      await import(adapter.href);
    const request = readCollectionRequest(
      await readFile(requestFixture, "utf8"),
    );
    const items = itemsFor(request);
    const form = {
      formId: "fixture",
      revisionId: "rev1",
      info: { documentTitle: "VeraFlow draft " + request.requestId },
      publishSettings: {
        publishState: { isPublished: false, isAcceptingResponses: false },
      },
      items: items.map((item: any, index: number) => ({
        ...item,
        questionItem: {
          question: { ...item.questionItem.question, questionId: "q" + index },
        },
      })),
    };
    const mapping = mappingFor(form, request);
    assert.deepEqual(
      mapping.map(({ field }: { field: string }) => field),
      request.questions.map(({ id }) => id),
    );
    assert.equal(items[1].questionItem.question.textQuestion.paragraph, true);
    assert.equal(items[2].questionItem.question.required, true);
    assert.equal(
      items[7].questionItem.question.choiceQuestion.type,
      "DROP_DOWN",
    );
    assert.throws(
      () =>
        itemsFor({
          ...request,
          questions: [
            {
              ...request.questions[5],
              options: [
                { label: "same", id: "true" },
                { label: "same", id: "false" },
              ],
            },
          ],
        }),
      /providerRequestRejected/,
    );

    const raw = (id: string, time: string, rate = "+001.250e2") => ({
      responseId: id,
      lastSubmittedTime: time,
      answers: Object.fromEntries(
        [
          "软件架构师",
          "第一行\r\n\r\n第二行",
          "worker@example.invalid",
          "2024-02-29",
          rate,
          "是 / Yes",
          "在职",
        ].map((value, index) => [
          "q" + index,
          { questionId: "q" + index, textAnswers: { answers: [{ value }] } },
        ]),
      ),
    });
    const newest = raw("r2", "2026-11-28T14:32:30.309123Z", "150.00");
    const earliest = raw("r1", "2026-11-28T13:00:00Z");
    const native = normalizeResponse(
      "fixture",
      earliest,
      request,
      mapping,
      normalizeCollectionAnswer,
    );
    assert.equal(native.fields["职位"], "软件架构师");
    assert.equal(native.fields.notes, "第一行\n第二行");
    assert.equal(native.fields.rate, "+001.250e2");
    assert.equal(native.fields.remote, "true");
    assert.equal(native.fields.status, "employed");
    assert.equal(native.fields.region, null);
    assert.equal(
      native.responseId,
      createHash("sha256").update("fixture:r1").digest("hex"),
    );
    assert.equal(
      JSON.stringify(native),
      JSON.stringify(
        normalizeResponse(
          "fixture",
          earliest,
          request,
          mapping,
          normalizeCollectionAnswer,
        ),
      ),
    );
    for (const [id, value] of [
      ["q2", "not-email"],
      ["q3", "2025-02-29"],
      ["q4", "not-a-number"],
    ]) {
      const wrong = structuredClone(earliest);
      wrong.answers[id].textAnswers.answers[0].value = value;
      assert.throws(
        () =>
          normalizeResponse(
            "fixture",
            wrong,
            request,
            mapping,
            normalizeCollectionAnswer,
          ),
        /providerInvalidAnswer/,
      );
    }

    const queries: string[] = [];
    let failPage = true;
    const forms = new GoogleFormsRest({
      normalize: normalizeCollectionAnswer,
      oauth: { token: async () => "fictional-access" },
      fetcher: async (url: string) => {
        const uri = new URL(url);
        assert.equal(uri.origin, "https://forms.googleapis.com");
        if (uri.pathname === "/v1/forms/fixture") return Response.json(form);
        const token = uri.searchParams.get("pageToken") ?? "";
        queries.push(token);
        if (token === "gap" && failPage)
          return Response.json(
            {},
            { status: 429, headers: { "Retry-After": "7" } },
          );
        return Response.json(
          token === ""
            ? { responses: [newest], nextPageToken: "gap" }
            : token === "gap"
              ? { responses: [], nextPageToken: "old" }
              : { responses: [earliest] },
        );
      },
    });
    const view = { formId: "fixture", mapping };
    const partial = forms.responses("local", request, view);
    assert.equal((await partial.next()).value.response.fields.rate, "150.00");
    await assert.rejects(partial.next(), {
      message: "providerQuota",
      retryAfterMs: 7000,
    });
    failPage = false;
    const all = [];
    for await (const result of forms.responses("local", request, view))
      all.push(result.response);
    assert.deepEqual(
      all.map((r) => r.fields.rate),
      ["150.00", "+001.250e2"],
    );
    assert.equal(all[0].submittedAt, "2026-11-28T14:32:30.309Z");
    assert.deepEqual(queries, ["", "gap", "", "gap", "old"]);
  },
);

test(
  "Forms creation checkpoints the draft before batching and closure retains the response endpoint",
  { skip: !included },
  async () => {
    const { GoogleFormsRest } = await import(adapter.href);
    const request = readCollectionRequest(
      await readFile(requestFixture, "utf8"),
    );
    const workflowTitle = "Fictional employment intake / 就业信息采集示例";
    const form = {
      formId: "fixture",
      revisionId: "r1",
      info: { documentTitle: workflowTitle + " · " + request.requestId },
      publishSettings: {
        publishState: { isPublished: false, isAcceptingResponses: false },
      },
      responderUri: "https://docs.google.com/forms/d/e/fixture/viewform",
      items: [] as any[],
    };
    let checkpointed = false;
    let creations = 0;
    let interrupted = true;
    const provider = new GoogleFormsRest({
      normalize: normalizeCollectionAnswer,
      oauth: { token: async () => "fixture" },
      fetcher: async (url: string, request: RequestInit) => {
        const uri = new URL(url);
        if (!request.body) return Response.json(form);
        const data = JSON.parse(String(request.body));
        if (uri.searchParams.get("unpublished") === "true") {
          creations++;
          assert.equal(data.info.documentTitle, form.info.documentTitle);
          assert.equal(data.info.title, workflowTitle);
          return Response.json({ formId: form.formId });
        }
        if (uri.pathname.endsWith(":batchUpdate")) {
          assert.ok(checkpointed);
          assert.equal(data.writeControl.requiredRevisionId, "r1");
          if (interrupted) throw Error("private transport detail");
          form.items = data.requests.map(
            ({ createItem }: any, index: number) => ({
              ...createItem.item,
              questionItem: {
                question: {
                  ...createItem.item.questionItem.question,
                  questionId: "q" + index,
                },
              },
            }),
          );
        } else form.publishSettings = data.publishSettings;
        return Response.json({});
      },
    });
    const commit = async (view: { formId: string }) => {
      assert.equal(view.formId, form.formId);
      checkpointed = true;
    };
    await assert.rejects(
      provider.operate(
        "a",
        "create",
        request,
        false,
        undefined,
        commit,
        workflowTitle,
      ),
      { message: "providerUnavailable" },
    );
    interrupted = false;
    const resumed = await provider.operate(
      "a",
      "create",
      request,
      false,
      { state: "building", formId: form.formId },
      commit,
      workflowTitle,
    );
    assert.equal(creations, 1);
    assert.equal(resumed.state, "draft");
    await assert.rejects(
      provider.operate(
        "a",
        "publish",
        request,
        false,
        resumed,
        commit,
        workflowTitle,
      ),
      /providerApprovalRequired/,
    );
    const published = await provider.operate(
      "a",
      "publish",
      request,
      true,
      resumed,
      commit,
      workflowTitle,
    );
    assert.equal(published.respondentUrl, form.responderUri);
    assert.equal(
      (
        await provider.operate(
          "a",
          "close",
          request,
          true,
          published,
          commit,
          workflowTitle,
        )
      ).state,
      "closed",
    );
    assert.equal(form.publishSettings.publishState.isAcceptingResponses, false);
    form.info.documentTitle = "VeraFlow draft " + request.requestId;
    const legacy = await provider.operate(
      "a",
      "inspect",
      request,
      false,
      { ...published, state: "closed" },
      commit,
      workflowTitle,
    );
    assert.equal(legacy.state, "closed");
    assert.equal(
      legacy.editUrl,
      "https://docs.google.com/forms/d/fixture/edit",
    );
  },
);
