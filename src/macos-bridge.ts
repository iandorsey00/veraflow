import { Assistant, registration, type Command } from "./assistance/host";
import { defaultPreferences, type Session } from "./core/model";
import { checkAppActionRequirements } from "./core/app-package";
import { emailDraftText } from "./core/email-draft";
import {
  browseDesktopLibraryMigration,
  openDesktopLibraryRecord,
  openDesktopLibraryTemplate,
  prepareDesktopLibraryMigration,
  readDesktopLibrarySnippet,
} from "./core/desktop-library-migration";
import {
  activeSourceFields,
  activateFormStep,
  applyRecordChanges,
  currentFormStep,
  fieldRequiresVerification,
  formAttention,
  guidedItems,
  prepareSections,
  prepareWorkflow,
  previewSections,
  sectionText,
  startSession,
  verify,
} from "./core/session";
import { normalizeText } from "./core/form";
import { opaqueId } from "./core/record-state";
import { validTicketText } from "./core/ticket-contract";
import {
  planRecordValues,
  prefilledContent,
  selectedSourceOutput,
  sourceFilename,
} from "./core/source-record";
import {
  forgetSource,
  parseSource,
  sourceOutput,
  SourceSyntaxError,
} from "./core/source";
import {
  assignNativeAppRecordReference,
  createNativeAppRecord,
  inspectManagedApp,
  inspectNativeAppPackage,
  inspectNativeAppRecord,
  openNativeAppRecord,
  openNativeLinkedTicket,
  reviewNativeExistingTicket,
  unlinkNativeExistingTicket,
  updateManagedApp,
} from "./core/native-app-record";
import { en } from "./locales/en";
import { zh } from "./locales/zh-CN";

type Request =
  | Command
  | {
      action: "desktop-library-prepare" | "desktop-library-browse";
      content: string;
    }
  | {
      action:
        | "desktop-library-template"
        | "desktop-library-record"
        | "desktop-library-snippet";
      content: string;
      id: string;
    }
  | { action: "open"; content: string; name: string }
  | {
      action: "assign-app-record-reference";
      app: string;
      record: string;
      namespace: string;
      number: number;
    }
  | { action: "inspect-managed-app"; app: string }
  | {
      action: "update-managed-app";
      previousApp: string;
      app: string;
      records: string[];
    }
  | { action: "inspect-app-package"; app: string }
  | { action: "create-app-record"; app: string; workspace: string }
  | { action: "inspect-app-record"; app: string; record: string }
  | {
      action:
        | "review-existing-ticket"
        | "link-existing-ticket"
        | "replace-existing-ticket";
      app: string;
      record: string;
      workspace: string;
      readback: string;
    }
  | { action: "open-linked-ticket"; app: string; record: string }
  | {
      action: "unlink-existing-ticket";
      app: string;
      record: string;
      workspace: string;
    }
  | {
      action: "open-app-record";
      app: string;
      record: string;
      workspace: string;
    }
  | { action: "edit"; field: string; value: string | null }
  | { action: "verify"; field: string; value: string }
  | { action: "output"; id: string }
  | { action: "prepare-output" }
  | { action: "preview-output"; drafts: [string, string | null][] }
  | { action: "step"; offset: -1 | 1 }
  | { action: "save" }
  | {
      action: "accept-ticket-model";
      value: string;
      requestId: string;
      operationId: string;
    }
  | { action: "close" };

// Session startup clones only the template definition and validated record
// metadata. Both contain JSON data. JavaScriptCore has no DOM structuredClone.
function cloneJSON<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

type AppRecordContext = ReturnType<typeof openNativeAppRecord>;

function availableOutputs(s: Session, allowed?: ReadonlySet<string>) {
  const step = currentFormStep(s);
  const source = parseSource(s.template.content);
  const outputs = step
    ? step.outputs.map((id) => sourceOutput(source, id))
    : source.outputs;
  return allowed ? outputs.filter(({ id }) => allowed.has(id)) : outputs;
}

function selectAvailableOutput(s: Session, allowed: ReadonlySet<string>) {
  const outputs = availableOutputs(s, allowed);
  if (!outputs.some(({ id }) => id === s.outputId)) s.outputId = outputs[0]?.id;
}

function snapshot(s: Session, appRecord?: AppRecordContext) {
  const source = parseSource(s.template.content);
  const step = currentFormStep(s);
  const active = activeSourceFields(s)!;
  const attention = new Map(formAttention(s).map((a) => [a.index, a.check]));
  const outputs = availableOutputs(s, appRecord?.outputIds);
  const output = outputs.find(({ id }) => id === s.outputId);
  const requirements = output && appRecord?.requirements.get(output.id);
  return {
    appRecord: appRecord?.binding,
    assistantEnabled: registration(appRecord) ? true : undefined,
    title: s.template.name,
    instructions: source.instructions,
    fields: s.fields.flatMap((field, index) => {
      if (
        !active.has(field.name) ||
        (step && !step.fields.includes(field.name))
      )
        return [];
      const control = s.controls?.get(field.name);
      return [
        {
          id: field.name,
          label: control?.label ?? field.name,
          instructions: control?.instructions,
          kind: control?.kind ?? "text",
          multiline: control?.multiline ?? false,
          optional: control?.optional ?? false,
          booleanDefault:
            control?.kind === "boolean" ? control.defaultValue : undefined,
          options: Array.from(control?.options ?? [], ([id, label]) => ({
            id,
            label: control?.optionLabels?.get(id) ?? label,
          })),
          value: field.value,
          status: field.status,
          needsValue: attention.get(index) === false,
          needsCheck:
            field.value !== null &&
            !!field.value.trim() &&
            field.status !== "verified" &&
            fieldRequiresVerification(s, field),
        },
      ];
    }),
    outputs: outputs.map(({ id, label }) => ({ id, label })),
    outputId: output?.id,
    requiredByAction: requirements?.requires,
    requiredChecksByAction: requirements?.requiresChecked,
    outputInstructions: output?.instructions,
    items: output ? guidedItems(s, { outputOnly: !!appRecord }) : [],
    step: step
      ? {
          title: step.title,
          index: s.stepIndex ?? 0,
          count: source.steps!.length,
          ready: attention.size === 0,
        }
      : undefined,
  };
}

function currentOutputId(s: Session, allowed?: ReadonlySet<string>) {
  const id = s.outputId;
  if (!id || !availableOutputs(s, allowed).some((output) => output.id === id))
    throw Error("missingValue");
  return id;
}

function preparedOutput(s: Session, appRecord?: AppRecordContext) {
  const id = currentOutputId(s, appRecord?.outputIds);
  checkAppActionRequirements(s, appRecord?.requirements.get(id));
  const output = selectedSourceOutput(s);
  const sections = prepareSections(s);
  const draft = output.emailDraft ? emailDraftText(sections) : undefined;
  const phoneSections = sections.filter(({ text }) => text.trim());
  return {
    id: output.id,
    label: output.label,
    sections,
    clipboardText:
      draft ?? sections.map(({ text }) => text).join(output.delivery.separator),
    textFile: {
      text: draft ?? sectionText(sections),
      filename:
        parseSource(s.template.content).filename !== undefined
          ? sourceFilename(s, "txt")
          : "veraflow-output.txt",
    },
    iphoneFile: phoneSections.length
      ? {
          text: draft ?? sectionText(phoneSections, { labelSingle: true }),
          filename: `veraflow-${output.id.slice(0, 60)}-iphone.txt`,
        }
      : undefined,
  };
}

export function createBridge(
  chinese = false,
  digest?: (text: string) => string,
  makeAppRecordId?: () => string,
) {
  const strings = chinese ? zh : en;
  const assistant = new Assistant(chinese);
  let session: Session | undefined;
  let appRecord: AppRecordContext | undefined;

  function errorMessage(error: unknown) {
    const key = error instanceof Error ? error.message : "";
    return error instanceof SourceSyntaxError
      ? [error.line && `${strings.sourceLine} ${error.line}`, error.detail]
          .filter(Boolean)
          .join(" · ")
      : key.startsWith("recordInvalidField:")
        ? strings.invalidControlValue
        : key === "macosUnsupportedForm"
          ? chinese
            ? "请在 VeraFlow 桌面版中打开 CSV 工作流程或片段集合。"
            : "Open CSV workflows and snippet collections in VeraFlow Desktop."
          : Object.hasOwn(strings, key)
            ? strings[key as keyof typeof en]
            : strings.invalidSource;
  }

  function previewOutput(s: Session, drafts: [string, string | null][]) {
    const allowed = appRecord?.outputIds;
    const id = currentOutputId(s, allowed);
    let notice: string | undefined;
    if (!drafts.length) {
      try {
        return { output: preparedOutput(s, appRecord) };
      } catch (error) {
        notice = errorMessage(error);
      }
    }

    // Render pending input without changing the working record or its checks.
    const values = new Map(drafts);
    const projected: Session = {
      ...s,
      fields: s.fields.map((field) => {
        const value = values.get(field.name);
        if (value === undefined) return field;
        return {
          ...field,
          value:
            value === null
              ? null
              : normalizeText(s.controls?.get(field.name), value),
          status: value === null ? "empty" : "captured",
        };
      }),
    };
    return {
      outputPreview: {
        id,
        notice,
        sections: previewSections(s.template, projected).map((part) => ({
          id: part.key,
          label: "label" in part ? part.label : part.key,
          tokens: part.parts,
        })),
      },
    };
  }

  function execute(request: Request) {
    switch (request.action) {
      case "assistant-start":
      case "assistant-answer":
      case "assistant-cancel":
      case "assistant-accept": {
        const result = assistant.run(request, appRecord);
        return "changed" in result && result.changed && appRecord
          ? { changed: true, form: snapshot(appRecord.session, appRecord) }
          : result;
      }
    }
    if (
      [
        "edit",
        "apply",
        "verify",
        "accept-ticket-model",
        "open",
        "create-app-record",
        "open-app-record",
        "close",
        "step",
        "output",
      ].includes(request.action)
    )
      assistant.cancel();
    if (request.action === "desktop-library-prepare")
      return prepareDesktopLibraryMigration(request.content, cloneJSON);
    if (request.action === "desktop-library-browse")
      return browseDesktopLibraryMigration(request.content, cloneJSON);
    if (request.action === "desktop-library-template")
      return openDesktopLibraryTemplate(request.content, request.id, cloneJSON);
    if (request.action === "desktop-library-record")
      return openDesktopLibraryRecord(request.content, request.id, cloneJSON);
    if (request.action === "desktop-library-snippet")
      return readDesktopLibrarySnippet(request.content, request.id, cloneJSON);
    if (request.action === "close") {
      session = undefined;
      appRecord = undefined;
      forgetSource();
      return {};
    }
    if (request.action === "inspect-managed-app") {
      if (!digest) throw Error("invalidAppPackage");
      return inspectManagedApp(request.app, digest);
    }
    if (request.action === "assign-app-record-reference") {
      if (!digest) throw Error("invalidAppPackage");
      return assignNativeAppRecordReference(
        request.app,
        request.record,
        request.namespace,
        request.number,
        digest,
        cloneJSON,
      );
    }
    if (request.action === "update-managed-app") {
      if (!digest) throw Error("invalidAppPackage");
      return updateManagedApp(
        request.previousApp,
        request.app,
        request.records,
        digest,
        cloneJSON,
      );
    }
    if (request.action === "inspect-app-package") {
      if (!digest) throw Error("invalidAppPackage");
      return {
        appWorkspaces: inspectNativeAppPackage(request.app, digest).workspaces,
      };
    }
    if (request.action === "inspect-app-record") {
      if (!digest) throw Error("invalidAppPackage");
      const record = inspectNativeAppRecord(
        request.app,
        request.record,
        digest,
        cloneJSON,
      );
      return {
        appWorkspaces: record.workspaces,
        reference: record.reference,
      };
    }
    if (
      request.action === "review-existing-ticket" ||
      request.action === "link-existing-ticket" ||
      request.action === "replace-existing-ticket"
    ) {
      if (
        !digest ||
        (request.action !== "review-existing-ticket" && !makeAppRecordId)
      )
        throw Error("appRecordBinding");
      return reviewNativeExistingTicket(
        request.app,
        request.record,
        request.workspace,
        request.readback,
        digest,
        cloneJSON,
        {
          makeDetailId:
            request.action === "review-existing-ticket"
              ? undefined
              : makeAppRecordId,
          replace: request.action === "replace-existing-ticket",
        },
      );
    }
    if (request.action === "unlink-existing-ticket") {
      if (!digest) throw Error("appRecordBinding");
      return unlinkNativeExistingTicket(
        request.app,
        request.record,
        request.workspace,
        digest,
        cloneJSON,
      );
    }
    if (request.action === "open-linked-ticket") {
      if (!digest) throw Error("appRecordBinding");
      return openNativeLinkedTicket(
        request.app,
        request.record,
        digest,
        cloneJSON,
      );
    }
    if (
      request.action === "open-app-record" ||
      request.action === "create-app-record"
    ) {
      if (!digest) throw Error("invalidAppPackage");
      if (request.action === "create-app-record" && !makeAppRecordId)
        throw Error("invalidAppRecord");
      const next =
        request.action === "create-app-record"
          ? createNativeAppRecord(
              request.app,
              request.workspace,
              digest,
              makeAppRecordId,
              cloneJSON,
            )
          : openNativeAppRecord(
              request.app,
              request.record,
              request.workspace,
              digest,
              cloneJSON,
            );
      selectAvailableOutput(next.session, next.outputIds);
      const form = snapshot(next.session, next);
      session = next.session;
      appRecord = next;
      return { form };
    }
    if (request.action === "open") {
      if (!request.content.trim()) throw Error("invalidSource");
      const source = parseSource(request.content);
      if (
        source.snippets ||
        source.workflow === "csv" ||
        source.workflow === "append"
      )
        throw Error("macosUnsupportedForm");
      const title = request.name
        .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
        .slice(0, 250)
        .trim();
      const next = startSession(
        {
          id: "macos-form",
          name:
            source.title ?? (title || (chinese ? "核流表单" : "VeraFlow form")),
          content: request.content,
          folder: "",
          fieldOrder: [],
          placeholderStyle: "source",
          verificationEnabled: defaultPreferences.verificationDefault,
          comparison: defaultPreferences.comparison,
        },
        cloneJSON,
      );
      next.unifiedForm = true;
      prepareWorkflow(next, true);
      if (!source.steps)
        next.outputId = source.defaultOutput ?? source.outputs[0].id;
      const form = snapshot(next);
      session = next;
      appRecord = undefined;
      return { form };
    }
    if (!session) throw Error("invalidSource");
    const s = session;
    switch (request.action) {
      case "accept-ticket-model": {
        const profile = appRecord?.ticketProfile;
        if (
          !profile ||
          !validTicketText(request.value, 500) ||
          !opaqueId(request.requestId) ||
          !opaqueId(request.operationId)
        )
          throw Error("appRecordBinding");
        const changes = planRecordValues(
          s,
          new Map([[profile.salesModelField, request.value]]),
        );
        applyRecordChanges(s, changes, {
          source: "candidate",
          requestId: request.requestId,
          responseId: request.operationId,
        });
        return { form: snapshot(s, appRecord), changed: changes.length > 0 };
      }
      case "edit": {
        const changes = planRecordValues(
          s,
          new Map([[request.field, request.value]]),
        );
        applyRecordChanges(s, changes, { source: "manual" });
        return { form: snapshot(s, appRecord), changed: changes.length > 0 };
      }
      case "verify": {
        const index = s.fields.findIndex(({ name }) => name === request.field);
        if (index < 0 || !s.fields[index].value?.trim()) throw Error("noValue");
        s.active = index;
        const mode = s.mode;
        s.mode = "verify";
        try {
          const matched = verify(s, request.value, false);
          return { form: snapshot(s, appRecord), matched, changed: true };
        } finally {
          s.mode = mode;
        }
      }
      case "output":
        if (
          !availableOutputs(s, appRecord?.outputIds).some(
            ({ id }) => id === request.id,
          )
        )
          throw Error(appRecord ? "appActionUnavailable" : "invalidSource");
        s.outputId = request.id;
        return { form: snapshot(s, appRecord) };
      case "prepare-output":
        return { output: preparedOutput(s, appRecord) };
      case "preview-output":
        return previewOutput(s, request.drafts);
      case "step": {
        const next = (s.stepIndex ?? 0) + request.offset;
        if (!parseSource(s.template.content).steps?.[next])
          throw Error("invalidSource");
        if (request.offset > 0) {
          const attention = formAttention(s);
          if (attention.some(({ check }) => !check)) throw Error("incomplete");
          if (attention.length) throw Error("unverified");
        }
        activateFormStep(s, next);
        if (appRecord) selectAvailableOutput(s, appRecord.outputIds);
        return { form: snapshot(s, appRecord) };
      }
      case "save":
        return (
          appRecord?.save() ?? {
            content: prefilledContent(s),
            filename: sourceFilename(s, "veraflow"),
          }
        );
    }
  }

  return (input: string): string => {
    try {
      return JSON.stringify({ version: 1, ...execute(JSON.parse(input)) });
    } catch (error) {
      return JSON.stringify({ version: 1, error: errorMessage(error) });
    }
  };
}
