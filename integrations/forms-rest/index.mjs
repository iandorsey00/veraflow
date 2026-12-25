import { createHash } from "node:crypto";
import { GoogleOAuth } from "./oauth.mjs";

const api = "https://forms.googleapis.com/v1/forms";
const choiceTypes = new Map([
  ["boolean", "RADIO"],
  ["radio", "RADIO"],
  ["dropdown", "DROP_DOWN"],
]);
const instructions = {
  email: "电子邮件 / Email address",
  date: "日期格式 / Date format: YYYY-MM-DD",
  number: "请输入数字 / Enter a number",
};
const validId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,512}$/.test(value);

export function itemsFor(request) {
  return request.questions.map((field) => {
    const choice = choiceTypes.get(field.type);
    const labels = field.options?.map(({ label }) => label);
    if (
      (choice &&
        (!labels?.length ||
          labels.some(
            (label) =>
              !label.trim() ||
              label !== label.trim() ||
              /[\p{Cc}\p{Zl}\p{Zp}]/u.test(label),
          ) ||
          new Set(labels.map((label) => label.normalize("NFC"))).size !==
            labels.length)) ||
      (!choice &&
        !["text", "textarea", "email", "date", "number"].includes(field.type))
    )
      throw Error("providerRequestRejected");
    return {
      title: field.label,
      description: [field.instructions, instructions[field.type]]
        .filter(Boolean)
        .join("\n"),
      questionItem: {
        question: {
          required: !!field.required,
          ...(choice
            ? {
                choiceQuestion: {
                  type: choice,
                  options: labels.map((value) => ({ value })),
                },
              }
            : {
                textQuestion: {
                  paragraph:
                    field.type === "textarea" || field.multiline === true,
                },
              }),
        },
      },
    };
  });
}

export function mappingFor(form, request, items = itemsFor(request)) {
  if (!Array.isArray(form.items) || form.items.length !== items.length)
    throw Error("providerDraftChanged");
  const seen = new Set();
  return form.items.map((item, index) => {
    const expected = items[index];
    const desired = expected.questionItem.question;
    const actual = item.questionItem?.question;
    const id = actual?.questionId;
    if (
      !validId(id) ||
      seen.has(id) ||
      item.title !== expected.title ||
      (item.description ?? "") !== expected.description ||
      !!actual.required !== desired.required ||
      (desired.choiceQuestion
        ? actual.choiceQuestion?.type !== desired.choiceQuestion.type ||
          actual.choiceQuestion.shuffle === true ||
          JSON.stringify(
            actual.choiceQuestion.options?.map(({ value, isOther }) =>
              isOther ? null : value,
            ),
          ) !==
            JSON.stringify(
              desired.choiceQuestion.options.map(({ value }) => value),
            )
        : !actual.textQuestion ||
          !!actual.textQuestion.paragraph !== desired.textQuestion.paragraph)
    )
      throw Error("providerDraftChanged");
    seen.add(id);
    const field = request.questions[index];
    return {
      id,
      field: field.id,
      choices: field.options?.map(({ label, id }) => [label, id]),
    };
  });
}

export function normalizeResponse(formId, raw, request, mapping, normalize) {
  if (!validId(formId) || !validId(raw.responseId))
    throw Error("providerInvalidReply");
  const submittedAt = new Date(raw.lastSubmittedTime ?? raw.createTime);
  if (!Number.isFinite(submittedAt.getTime()))
    throw Error("providerInvalidReply");
  const native = new Map(request.questions.map((field) => [field.id, field]));
  const fields = Object.fromEntries(
    mapping.map(({ id, field, choices }) => {
      const answer = raw.answers?.[id];
      const values = answer?.textAnswers?.answers;
      if (
        answer &&
        ((answer.questionId !== undefined && answer.questionId !== id) ||
          !Array.isArray(values) ||
          values.length !== 1 ||
          typeof values[0]?.value !== "string")
      )
        throw Error("providerInvalidAnswer");
      let value = answer ? values[0].value : null;
      if (choices && value !== null) {
        value = new Map(choices).get(value);
        if (value === undefined) throw Error("providerInvalidAnswer");
      }
      try {
        return [field, normalize(native.get(field), value)];
      } catch {
        throw Error("providerInvalidAnswer");
      }
    }),
  );
  return {
    format: "veraflow-collection-response",
    version: 1,
    requestId: request.requestId,
    responseId: responseIdentity(formId, raw.responseId),
    submittedAt: submittedAt.toISOString(),
    fields,
  };
}

const responseIdentity = (formId, id) =>
  createHash("sha256")
    .update(formId + ":" + id)
    .digest("hex");
const sameMapping = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class GoogleFormsRest {
  constructor({ normalize, oauth = new GoogleOAuth(), fetcher = fetch }) {
    this.normalize = normalize;
    this.oauth = oauth;
    this.fetcher = fetcher;
  }
  configure(id, config) {
    this.oauth.configure(id, config);
  }
  connect(id) {
    return this.oauth.connect(id);
  }
  async test(id) {
    await this.oauth.token(id);
  }
  disconnect() {
    this.oauth.disconnect();
  }
  forget(id) {
    this.oauth.forget(id);
  }

  async send(id, path, body) {
    const token = await this.oauth.token(id);
    let result;
    try {
      result = await this.fetcher(api + path, {
        method: body === undefined ? "GET" : "POST",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw Error("providerUnavailable");
    }
    if (result.status === 401) throw Error("providerAuthRequired");
    if (result.status === 403) throw Error("providerPermissionDenied");
    if (result.status === 404) throw Error("providerFormMissing");
    if (result.status === 429 || result.status >= 500) {
      const header = result.headers.get("retry-after");
      const ms =
        header && /^\d+$/.test(header)
          ? Number(header) * 1000
          : header
            ? Date.parse(header) - Date.now()
            : 0;
      throw Object.assign(
        Error(result.status === 429 ? "providerQuota" : "providerUnavailable"),
        {
          retryAfterMs: Number.isFinite(ms) ? Math.max(0, ms) : 0,
        },
      );
    }
    if (!result.ok) throw Error("providerRequestRejected");
    try {
      return await result.json();
    } catch {
      throw Error("providerInvalidReply");
    }
  }

  async *responses(id, request, view) {
    if (!validId(view.formId) || !view.mapping)
      throw Error("providerDraftChanged");
    const form = await this.form(id, view.formId);
    if (!sameMapping(mappingFor(form, request), view.mapping))
      throw Error("providerDraftChanged");
    const used = new Set();
    const path = "/" + view.formId + "/responses";
    let token;
    do {
      const query = new URLSearchParams({ pageSize: "100" });
      if (token) query.set("pageToken", token);
      const page = await this.send(id, path + "?" + query);
      if (
        !page ||
        (page.responses !== undefined && !Array.isArray(page.responses))
      )
        throw Error("providerInvalidReply");
      for (const raw of page.responses ?? []) {
        if (!raw || !validId(raw.responseId))
          throw Error("providerInvalidReply");
        try {
          yield {
            response: normalizeResponse(
              view.formId,
              raw,
              request,
              view.mapping,
              this.normalize,
            ),
          };
        } catch (error) {
          yield {
            responseId: responseIdentity(view.formId, raw.responseId),
            code:
              error.message === "providerInvalidAnswer"
                ? "providerInvalidAnswer"
                : "providerInvalidReply",
          };
        }
      }
      token = page.nextPageToken;
      if (
        token !== undefined &&
        (typeof token !== "string" || token.length > 8192 || used.has(token))
      )
        throw Error("providerInvalidReply");
      if (token) used.add(token);
    } while (token);
  }

  async form(id, formId) {
    if (!validId(formId)) throw Error("providerInvalidReply");
    const form = await this.send(id, "/" + formId);
    if (form?.formId !== formId) throw Error("providerInvalidReply");
    return form;
  }

  async operate(
    id,
    operation,
    request,
    approved,
    previous,
    checkpoint,
    workflowTitle,
  ) {
    const legacyTitle = "VeraFlow draft " + request.requestId;
    const title = workflowTitle
      ?.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
      .trim()
      .slice(0, 100);
    const documentTitle = title
      ? title + " · " + request.requestId
      : legacyTitle;
    const items = itemsFor(request);
    let formId = previous?.formId;
    if (!formId) {
      if (operation === "inspect") return { state: "missing" };
      if (operation !== "create") throw Error("providerFormMissing");
      // No HTTP retries on creation. If the reply is lost only an operator can
      // establish that the named draft is absent, or attach a verified form.
      const created = await this.send(id, "?unpublished=true", {
        info: {
          title: title || "Information collection / 信息采集",
          documentTitle,
        },
      });
      if (!validId(created?.formId)) throw Error("providerInvalidReply");
      formId = created.formId;
      await checkpoint({ state: "building", formId });
    }
    let form = await this.form(id, formId);
    if (
      form.info?.documentTitle !== documentTitle &&
      form.info?.documentTitle !== legacyTitle
    )
      throw Error("providerFingerprintConflict");
    const editUrl = "https://docs.google.com/forms/d/" + formId + "/edit";
    let state = form.publishSettings?.publishState;
    if (!state) throw Error("providerInvalidReply");
    if (operation === "create" && !form.items?.length) {
      if (
        state.isPublished ||
        state.isAcceptingResponses ||
        typeof form.revisionId !== "string" ||
        !form.revisionId
      )
        throw Error("providerDraftChanged");
      await this.send(id, "/" + formId + ":batchUpdate", {
        writeControl: { requiredRevisionId: form.revisionId },
        requests: items.map((item, index) => ({
          createItem: { item, location: { index } },
        })),
      });
      form = await this.form(id, formId);
      state = form.publishSettings?.publishState;
      if (!state) throw Error("providerInvalidReply");
    }
    if (!form.items?.length && operation === "inspect")
      return { state: "building", formId, editUrl };
    const mapping = mappingFor(form, request, items);
    if (previous?.mapping && !sameMapping(previous.mapping, mapping))
      throw Error("providerDraftChanged");
    if (operation === "publish" || operation === "close") {
      if (approved !== true) throw Error("providerApprovalRequired");
      const published = operation === "publish";
      if (published && ["closed", "closing"].includes(previous?.state))
        throw Error("providerDraftChanged");
      await this.send(id, "/" + formId + ":setPublishSettings", {
        publishSettings: {
          publishState: {
            isPublished: published,
            isAcceptingResponses: published,
          },
        },
        updateMask: "publishState",
      });
      form = await this.form(id, formId);
      state = form.publishSettings?.publishState;
      if (
        !state ||
        !!state.isPublished !== published ||
        !!state.isAcceptingResponses !== published
      )
        throw Error("providerOperationUncertain");
      if (!sameMapping(mappingFor(form, request, items), mapping))
        throw Error("providerDraftChanged");
    }
    const active = !!state.isPublished && !!state.isAcceptingResponses;
    const closed =
      !active &&
      (operation === "close" ||
        ["closing", "closed"].includes(previous?.state));
    return {
      state: active
        ? "active"
        : closed
          ? "closed"
          : state.isPublished
            ? "unavailable"
            : "draft",
      formId,
      editUrl,
      mapping,
      ...(active ? { respondentUrl: form.responderUri } : {}),
    };
  }
}
