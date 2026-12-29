import type { openNativeAppRecord } from "../core/native-app-record";
import { planRecordValues } from "../core/source-record";
import { applyRecordChanges } from "../core/session";
import {
  validateResponse,
  type AssistanceRequest,
  type Registration,
} from "./contract";
import { lamp } from "./lamp";

type RecordContext = ReturnType<typeof openNativeAppRecord>;
export type Command = {
  action:
    | "assistant-start"
    | "assistant-answer"
    | "assistant-accept"
    | "assistant-cancel";
  requestId: string;
};
const registered = [lamp];
export function registration(record?: RecordContext) {
  if (!record || record.session.readOnlySource) return;
  return registered.find(
    (entry) =>
      entry.appId === record.binding.appId &&
      entry.revision === record.packageRevision &&
      entry.workspaceId === record.binding.workspaceId,
  );
}
function fingerprint(record: RecordContext) {
  return JSON.stringify(
    record.session.fields.map((f) => [f.name, f.value, f.status]),
  );
}

export class Assistant {
  private pending?: {
    record: RecordContext;
    revision: string;
    request: AssistanceRequest;
    started: number;
    edit?: { field: string; value: string };
    answered: boolean;
  };
  constructor(
    private chinese: boolean,
    private now = () => Date.now(),
  ) {}
  cancel() {
    this.pending = undefined;
  }

  run(command: Command, record?: RecordContext) {
    const host = registration(record);
    const { requestId, action } = command;
    if (
      !host ||
      !record ||
      typeof requestId !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)
    )
      throw Error("invalidSource");
    if (action === "assistant-start") {
      this.cancel();
      const inputs: Record<string, string> = {};
      for (const key of host.inputs) {
        const field = record.session.fields.find((f) => f.name === key);
        if (!field || (field.value?.length ?? 0) > 500)
          throw Error("invalidSource");
        inputs[key] = field.value ?? "";
      }
      const request: AssistanceRequest = Object.freeze({
        version: 1,
        requestId,
        task: host.task,
        language: this.chinese ? "zh-CN" : "en",
        inputs: Object.freeze(inputs),
      });
      this.pending = {
        record,
        revision: fingerprint(record),
        request,
        started: this.now(),
        answered: false,
      };
      return {};
    }
    const p = this.pending;
    if (!p || p.request.requestId !== requestId) throw Error("invalidSource");
    this.cancel();
    if (action === "assistant-cancel") return {};
    const fresh = () =>
      p.record === record &&
      p.revision === fingerprint(record) &&
      this.now() - p.started < (p.answered ? 300000 : 10000);
    if (!fresh()) throw Error("invalidSource");
    if (action === "assistant-answer" && !p.answered) {
      try {
        const response = validateResponse(
          host.provide(p.request),
          p.request,
          host,
        );
        if (!fresh() || this.pending) throw Error();
        const proposed = response.edits[0];
        const change =
          proposed &&
          planRecordValues(
            record.session,
            new Map([[proposed.field, proposed.value]]),
          )[0];
        const edit =
          change && change.value === proposed.value
            ? { ...proposed, before: change.previous ?? "" }
            : undefined;
        if (edit)
          this.pending = {
            ...p,
            answered: true,
            edit: { field: edit.field, value: edit.value },
          };
        return {
          assistance: {
            requestId,
            answer: response.answer,
            questions: response.questions,
            suggestions: response.suggestions,
            evidence: response.evidence,
            edit,
          },
        };
      } catch {
        throw Error("invalidSource");
      }
    }
    if (
      action !== "assistant-accept" ||
      !p.edit ||
      !host.targets.includes(p.edit.field)
    )
      throw Error("invalidSource");
    const changes = planRecordValues(
      record.session,
      new Map([[p.edit.field, p.edit.value]]),
    );
    if (changes.length !== 1) throw Error("invalidSource");
    applyRecordChanges(record.session, changes, { source: "candidate" });
    return { changed: true };
  }
}
