import { fieldId } from "./record-state";
import {
  namedBlocks,
  parseSource,
  SourceSyntaxError,
  sourceWithHeader,
} from "./source";
import { parseSourceMetadata, sourceHeader } from "./source-header";
import { recordInputLimit } from "./source-record";

type Properties = Record<string, unknown>;
export type StudioForm = {
  original?: string;
  retiredFields?: string[];
  title: string;
  instructions: string;
  fields: { id: string; settings: Properties | null }[];
  outputs: { id: string; label: string; text: string }[];
  named: boolean;
  plain: boolean;
};

export function inspectStudioForm(text: string): StudioForm {
  return readStudioForm(text).model;
}

function readStudioForm(text: string) {
  if (new TextEncoder().encode(text).length > 4 * recordInputLimit)
    throw Error("workflowInputTooLarge");
  const source = parseSource(text);
  const originalText = text.replace(/^\uFEFF/, "");
  const header = sourceHeader(originalText);
  const metadata = headerProperties(originalText);
  if (
    source.responses.size ||
    source.recordState ||
    source.verification.size ||
    source.snippets ||
    source.workflow === "csv" ||
    source.workflow === "append" ||
    ["responses", "recordState", "verification"].some((key) =>
      Object.hasOwn(metadata, key),
    )
  )
    throw Error("workflowNeedsBlankForm");
  const body = header?.body ?? originalText;
  const plain = !header || metadata.syntax === "plain";
  const named = plain ? undefined : namedBlocks(body, "output", 1);
  const definitions = (metadata.fields ?? {}) as Properties;
  const model: StudioForm = {
    original: text,
    title: source.title ?? "",
    instructions: source.instructions ?? "",
    fields: source.fields.map((id) => ({
      id,
      settings: Object.hasOwn(definitions, id)
        ? (definitions[id] as Properties)
        : null,
    })),
    outputs: named
      ? named.map(({ id, label, text }) => ({ id, label, text }))
      : [{ id: "main", label: source.outputs[0].label, text: body }],
    named: !!named,
    plain,
  };
  return { model, source };
}

function headerProperties(text: string): Properties {
  const header = sourceHeader(text.replace(/^\uFEFF/, ""));
  if (!header) return { syntax: "plain" };
  return parseSourceMetadata(header.metadata, () => {
    throw Error("invalidSource");
  }) as Properties;
}

function equivalent(left: unknown, right: unknown): boolean {
  const canonical = (_key: string, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) =>
            a < b ? -1 : a === b ? 0 : 1,
          ),
        )
      : value;
  return JSON.stringify(left, canonical) === JSON.stringify(right, canonical);
}

export function composeStudioForm(draft: StudioForm) {
  if (
    !draft ||
    typeof draft.title !== "string" ||
    typeof draft.instructions !== "string" ||
    !Array.isArray(draft.fields) ||
    draft.fields.length > 1000 ||
    (draft.retiredFields !== undefined &&
      (!Array.isArray(draft.retiredFields) ||
        draft.retiredFields.length > 1000 ||
        !draft.retiredFields.every(fieldId))) ||
    !Array.isArray(draft.outputs) ||
    !draft.outputs.length ||
    draft.outputs.length > 100 ||
    draft.fields.some(
      (field) =>
        !field ||
        !fieldId(field.id) ||
        (field.settings !== null &&
          (!field.settings ||
            typeof field.settings !== "object" ||
            Array.isArray(field.settings))),
    ) ||
    new Set(draft.fields.map(({ id }) => id)).size !== draft.fields.length ||
    draft.outputs.some(
      (output) =>
        !output ||
        typeof output.text !== "string" ||
        typeof output.label !== "string" ||
        !output.label.trim() ||
        /\p{Cc}/u.test(output.label) ||
        typeof output.id !== "string" ||
        !/^[a-zA-Z0-9_-]+$/.test(output.id),
    )
  )
    throw Error("studioInvalidForm");

  const original =
    draft.original === undefined
      ? undefined
      : inspectStudioForm(draft.original);
  if (
    original &&
    original.title === draft.title &&
    original.instructions === draft.instructions &&
    original.named === draft.named &&
    original.plain === draft.plain &&
    equivalent(original.fields, draft.fields) &&
    equivalent(original.outputs, draft.outputs)
  )
    return { form: original.original!, model: original };
  const metadata =
    draft.original === undefined ? {} : headerProperties(draft.original);
  const fields = Object.fromEntries(
    draft.fields.flatMap(({ id, settings }) =>
      settings === null ? [] : [[id, settings]],
    ),
  );
  if (draft.title.trim()) metadata.title = draft.title.trim();
  else delete metadata.title;
  if (draft.instructions.trim())
    metadata.instructions = draft.instructions.trim();
  else delete metadata.instructions;
  if (Object.keys(fields).length) metadata.fields = fields;
  else delete metadata.fields;

  const named = draft.named || draft.outputs.length > 1;
  if (draft.plain && named) throw Error("studioPlainOutput");
  if (draft.plain) metadata.syntax = "plain";
  let body: string;
  if (
    original &&
    original.named === draft.named &&
    equivalent(original.outputs, draft.outputs)
  ) {
    const text = original.original!.replace(/^\uFEFF/, "");
    body = sourceHeader(text)?.body ?? text;
  } else if (named) {
    body = draft.outputs
      .map(
        ({ id, label, text }) =>
          `{{#output ${id} ${JSON.stringify(label.trim())}}}\n${text}\n{{/output}}\n`,
      )
      .join("\n");
  } else body = draft.outputs[0].text;
  const form = sourceWithHeader(metadata, body);
  const { model, source } = readStudioForm(form);
  const currentIds = new Set(draft.fields.map(({ id }) => id));
  const removedIds = new Set([
    ...(draft.retiredFields ?? []),
    ...(original?.fields.map(({ id }) => id) ?? []),
  ]);
  const unresolved = model.fields
    .map(({ id }) => id)
    .filter((id) => removedIds.has(id) && !currentIds.has(id));
  if (unresolved.length) {
    const fields = new Set(unresolved);
    const identified = source.outputs.flatMap(({ label, references }) => {
      const ids = [...references].filter((id) => fields.has(id));
      return ids.length
        ? [
            JSON.stringify(label) +
              " · " +
              ids.map((id) => JSON.stringify(id)).join(", "),
          ]
        : [];
    });
    const error = new SourceSyntaxError(
      identified.length
        ? identified.join("\n")
        : unresolved.map((id) => JSON.stringify(id)).join(", "),
    );
    Object.assign(error, { studioCode: "studioUnresolvedReference" });
    throw error;
  }
  return { form, model };
}
