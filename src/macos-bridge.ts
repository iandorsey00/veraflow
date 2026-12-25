import { defaultPreferences, type Session } from "./core/model";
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
import { en } from "./locales/en";
import { zh } from "./locales/zh-CN";

type Request =
  | { action: "open"; content: string; name: string }
  | { action: "edit"; field: string; value: string | null }
  | { action: "verify"; field: string; value: string }
  | { action: "output"; id: string }
  | { action: "prepare-output" }
  | { action: "preview-output"; drafts: [string, string | null][] }
  | { action: "step"; offset: -1 | 1 }
  | { action: "save" }
  | { action: "close" };

// Session startup clones only the template definition and validated record
// metadata. Both contain JSON data. JavaScriptCore has no DOM structuredClone.
function cloneJSON<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function availableOutputs(s: Session) {
  const step = currentFormStep(s);
  const source = parseSource(s.template.content);
  return step
    ? step.outputs.map((id) => sourceOutput(source, id))
    : source.outputs;
}

function snapshot(s: Session) {
  const source = parseSource(s.template.content);
  const step = currentFormStep(s);
  const active = activeSourceFields(s)!;
  const attention = new Map(formAttention(s).map((a) => [a.index, a.check]));
  const outputs = availableOutputs(s);
  const output = outputs.find(({ id }) => id === s.outputId);
  return {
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
    outputInstructions: output?.instructions,
    items: output ? guidedItems(s) : [],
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

function preparedOutput(s: Session) {
  if (!s.outputId) throw Error("missingValue");
  const output = selectedSourceOutput(s);
  const sections = prepareSections(s);
  const phoneSections = sections.filter(({ text }) => text.trim());
  return {
    id: output.id,
    label: output.label,
    sections,
    clipboardText: sections
      .map(({ text }) => text)
      .join(output.delivery.separator),
    textFile: {
      text: sectionText(sections),
      filename:
        parseSource(s.template.content).filename !== undefined
          ? sourceFilename(s, "txt")
          : "veraflow-output.txt",
    },
    iphoneFile: phoneSections.length
      ? {
          text: sectionText(phoneSections, { labelSingle: true }),
          filename: `veraflow-${output.id.slice(0, 60)}-iphone.txt`,
        }
      : undefined,
  };
}

export function createBridge(chinese = false) {
  const strings = chinese ? zh : en;
  let session: Session | undefined;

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
    const id = s.outputId;
    if (!id) throw Error("missingValue");
    let notice: string | undefined;
    if (!drafts.length) {
      try {
        return { output: preparedOutput(s) };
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
    if (request.action === "close") {
      session = undefined;
      forgetSource();
      return {};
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
      return { form };
    }
    if (!session) throw Error("invalidSource");
    const s = session;
    switch (request.action) {
      case "edit": {
        const changes = planRecordValues(
          s,
          new Map([[request.field, request.value]]),
        );
        applyRecordChanges(s, changes, { source: "manual" });
        return { form: snapshot(s), changed: changes.length > 0 };
      }
      case "verify": {
        const index = s.fields.findIndex(({ name }) => name === request.field);
        if (index < 0 || !s.fields[index].value?.trim()) throw Error("noValue");
        s.active = index;
        const mode = s.mode;
        s.mode = "verify";
        try {
          const matched = verify(s, request.value, false);
          return { form: snapshot(s), matched, changed: true };
        } finally {
          s.mode = mode;
        }
      }
      case "output":
        if (!availableOutputs(s).some(({ id }) => id === request.id))
          throw Error("invalidSource");
        s.outputId = request.id;
        return { form: snapshot(s) };
      case "prepare-output":
        return { output: preparedOutput(s) };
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
        return { form: snapshot(s) };
      }
      case "save":
        return {
          content: prefilledContent(s),
          filename: sourceFilename(s, "veraflow"),
        };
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
