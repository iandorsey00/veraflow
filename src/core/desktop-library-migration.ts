import { exchangeObject, readExchangeJSON } from "./exchange-json";
import { emailDraftLabels } from "./email-draft";
import type { Control } from "./form";
import { defaultComparison, type Preferences, type Template } from "./model";
import { parseSource, sourceDefinitionText, sourceWithHeader } from "./source";
import { recordFormSource } from "./source-record";
import {
  captureFieldNames,
  emailSections,
  templateControls,
  templateTokens,
} from "./template";
import { parseTemplateArchive } from "./transfer";
import {
  emptyWorkspace,
  scannerTemplateParts,
  validateWorkspace,
  type DataRow,
  type Workspace,
} from "./workspace";

const limit = 16 * 1024 * 1024;
const formLimit = 4 * 1024 * 1024;
const desktopError = "invalidDesktopLibrary";
const snapshotError = "invalidDesktopMigration";
const format = "veraflow-desktop-template-migration";

type TemplateLabel = { id: string; name: string; folder: string };
type MigratedTemplate = TemplateLabel & { content: string };
type MigratedPreferences = Partial<
  Pick<Preferences, "theme" | "hideLivePreview">
>;

function supportedPreferences({
  theme,
  hideLivePreview,
}: Record<string, unknown>) {
  const preferences: MigratedPreferences = {};
  if (theme === "SYSTEM" || theme === "LIGHT" || theme === "DARK")
    preferences.theme = theme;
  if (typeof hideLivePreview === "boolean")
    preferences.hideLivePreview = hideLivePreview;
  return preferences;
}

function readSnapshotPreferences(value: unknown) {
  const raw = exchangeObject(value, snapshotError, [
    "theme",
    "hideLivePreview",
  ]);
  const preferences = supportedPreferences(raw);
  if (
    ("theme" in raw && preferences.theme === undefined) ||
    ("hideLivePreview" in raw && preferences.hideLivePreview === undefined)
  )
    throw Error(snapshotError);
  return preferences;
}

function templateLabel(
  raw: Record<string, unknown>,
  error: string,
): TemplateLabel {
  const { id, name, folder } = raw;
  if (
    typeof id !== "string" ||
    !id.trim() ||
    id.length > 1000 ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 1000 ||
    typeof folder !== "string" ||
    folder.length > 1000 ||
    [id, name, folder].some((value) => /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value))
  )
    throw Error(error);
  return { id, name, folder };
}

function supportedForm(content: string) {
  if (!content.trim() || new TextEncoder().encode(content).length > formLimit)
    throw Error(snapshotError);
  const source = parseSource(content);
  if (
    source.snippets ||
    source.csv ||
    source.append ||
    (source.workflow && source.workflow !== "form") ||
    source.responses.size ||
    source.verification.size ||
    source.recordState ||
    source.outputs.some((output) => output.row || output.delivery.after.size)
  )
    throw Error(snapshotError);
  return source;
}

function usesDefaultComparison(template: Template) {
  return (
    Object.keys(defaultComparison) as (keyof typeof defaultComparison)[]
  ).every((key) => template.comparison[key] === defaultComparison[key]);
}

function isLegacyBoolean(kind: Control["kind"] | undefined) {
  return kind === "checkbox" || kind === "switch";
}

function nativeChoiceId(id: string, legacyBoolean: boolean) {
  if (!legacyBoolean) return id;
  return id === "yes" ? "true" : "false";
}

function nativeOutput(
  parts: {
    text: string;
    name?: string;
    choices?: ReadonlyMap<string, string>;
    legacyBoolean?: boolean;
    when?: Control["when"];
  }[],
  trimChoices = false,
) {
  // Re-escape complete literal spans before switching placeholder grammars.
  const escape = (text: string) =>
    text.replaceAll("\\", "\\\\").replaceAll("{{", "\\{{");
  let literal = "";
  let body = "";
  for (const { text, name, choices, legacyBoolean = false, when } of parts) {
    if (!name) literal += text;
    else {
      const field = JSON.stringify(name);
      body += escape(literal);
      if (choices) {
        for (const [id, value] of choices) {
          const output = JSON.stringify(
            escape(trimChoices ? value.trim() : value),
          );
          const option = nativeChoiceId(id, legacyBoolean);
          body += `{{when ${field}=${option}: ${output}}}`;
        }
      } else {
        const placeholder = `{{${field}}}`;
        body += when
          ? `{{when ${JSON.stringify(when.name)}=${when.value}: ${JSON.stringify(placeholder)}}}`
          : placeholder;
      }
      literal = "";
    }
  }
  return body + escape(literal);
}

function toNativeForm(template: Template): string {
  const comparison = usesDefaultComparison(template)
    ? undefined
    : template.comparison;
  if (template.placeholderStyle === "source") {
    const content = sourceDefinitionText(
      template.content,
      template.name,
      comparison,
    );
    supportedForm(content);
    return content;
  }

  const verify =
    template.verificationEnabled || template.typingVerification === true;
  const sections = emailSections(template).map(({ key, text }) => ({
    key,
    tokens: templateTokens(text, template.placeholderStyle),
  }));
  const controls = templateControls(template);
  if (
    template.extraFields?.length ||
    [...controls.values()].some(
      // Desktop rejects whitespace-only optional text, whereas source accepts it.
      ({ kind, optional }) =>
        optional && (kind === "text" || kind === "textarea"),
    )
  )
    throw Error(snapshotError);

  const compiled = sections.map(({ key, tokens }) => ({
    key,
    text: nativeOutput(
      tokens.map(({ text, directive }) => {
        const control = directive && controls.get(directive.name);
        const legacyBoolean = isLegacyBoolean(control?.kind);
        const when = control?.when;
        return {
          text,
          name: directive?.name,
          choices:
            directive?.choices ??
            (legacyBoolean ? control?.options : undefined),
          legacyBoolean,
          when: when && {
            name: when.name,
            value: nativeChoiceId(
              when.value,
              isLegacyBoolean(controls.get(when.name)?.kind),
            ),
          },
        };
      }),
      key !== "body",
    ),
  }));
  const email = template.email?.enabled;
  const body = email
    ? [
        '{{#output email-draft "Email Draft"}}',
        ...compiled.map(
          ({ key, text }) =>
            `{{#section ${key} "${emailDraftLabels[key]}"}}\n${text}${text.endsWith("\r") ? "\r\n" : "\n"}{{/section}}`,
        ),
        "{{/output}}",
      ].join("\n")
    : compiled[0].text;
  const names = captureFieldNames(template);
  const content = sourceWithHeader(
    {
      title: template.name,
      workflow: "form",
      "verify-by-default": verify,
      ...(comparison && { comparison }),
      fields: Object.fromEntries(
        names.map((name) => {
          const control = controls.get(name);
          if (control && isLegacyBoolean(control.kind))
            return [
              name,
              { type: "boolean", default: control.defaultValue === "yes" },
            ];
          if (control?.options)
            return [
              name,
              {
                type: control.kind,
                default: control.defaultValue,
                options: Array.from(control.options, ([id, label]) => ({
                  id,
                  label,
                })),
              },
            ];
          return [
            name,
            control
              ? {
                  type: control.kind,
                  default: control.defaultValue,
                  optional: control.optional,
                  // Desktop's text validator permits line breaks in stored values.
                  ...(control.kind === "text" && { multiline: true }),
                }
              : { type: "textarea" },
          ];
        }),
      ),
      ...(email && { outputs: { "email-draft": { emailDraft: true } } }),
    },
    body,
  );
  const converted = supportedForm(content);
  if (
    names.length !== converted.fields.length ||
    names.some((name, index) => name !== converted.fields[index])
  )
    throw Error(snapshotError);
  return content;
}

function validateMigratedWorkspace(
  value: unknown,
  error: string,
  clone?: typeof structuredClone,
): Workspace {
  try {
    const workspace = exchangeObject(value, error, [
      "folders",
      "tables",
      "snippets",
    ]);
    return validateWorkspace(workspace, clone);
  } catch {
    throw Error(error);
  }
}

function displayLabel(value: string) {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").trim();
}

function recordLabel(row: DataRow, folder: string): TemplateLabel {
  return { id: row.id, name: displayLabel(row.title) || row.id, folder };
}

function tableLabel(workspace: Workspace, table: Workspace["tables"][number]) {
  const folder = workspace.folders.find((item) => item.id === table.folderId);
  return [folder?.name ?? "", table.name]
    .map(displayLabel)
    .filter(Boolean)
    .join(" / ");
}

function hasWorkspaceEntries(workspace: Workspace) {
  return (
    !!workspace.snippets?.length ||
    workspace.tables.some((table) => table.rows.length > 0)
  );
}

function migrationSummary(
  templates: MigratedTemplate[],
  skipped: number,
  workspace: Workspace,
  preferences: MigratedPreferences,
) {
  return {
    templates: templates.map(({ id, name, folder }) => ({ id, name, folder })),
    records: workspace.tables.flatMap((table) => {
      const folder = tableLabel(workspace, table);
      return table.rows.map((row) => recordLabel(row, folder));
    }),
    snippets: (workspace.snippets ?? []).map(({ id, title, tableId }) => {
      const table = workspace.tables.find((item) => item.id === tableId);
      return {
        id,
        name: displayLabel(title) || id,
        folder: table ? tableLabel(workspace, table) : "",
      };
    }),
    preferences,
    skipped,
  };
}

export function prepareDesktopLibraryMigration(
  text: string,
  clone?: typeof structuredClone,
) {
  const library = exchangeObject(
    readExchangeJSON(text, limit, desktopError),
    desktopError,
    ["version", "templates", "preferences", "workspace"],
  );
  if (
    library.version !== 1 ||
    !Array.isArray(library.templates) ||
    library.templates.length > 1000
  )
    throw Error(desktopError);
  const preferences = supportedPreferences(
    exchangeObject(library.preferences, desktopError),
  );
  const workspace =
    library.workspace == null
      ? emptyWorkspace()
      : validateMigratedWorkspace(
          library.workspace,
          "invalidDesktopWorkspace",
          clone,
        );
  const templates: MigratedTemplate[] = [];
  const ids = new Set<string>();
  for (const entry of library.templates) {
    const label = templateLabel(
      exchangeObject(entry, desktopError),
      desktopError,
    );
    if (ids.has(label.id)) throw Error(desktopError);
    ids.add(label.id);
    try {
      const [template] = parseTemplateArchive(
        JSON.stringify({
          format: "veraflow-templates",
          version: 1,
          templates: [entry],
        }),
      );
      templates.push({ ...label, content: toNativeForm(template) });
    } catch {
      // Leave templates that cannot keep their semantics in the original Desktop library.
    }
  }
  if (
    !templates.length &&
    !hasWorkspaceEntries(workspace) &&
    !Object.keys(preferences).length
  )
    throw Error("desktopLibraryNoCompatibleEntries");
  const skipped = library.templates.length - templates.length;
  const content = JSON.stringify({
    format,
    version: 6,
    templates,
    skipped,
    workspace,
    preferences,
  });
  if (new TextEncoder().encode(content).length > limit)
    throw Error(snapshotError);
  return {
    content,
    migration: migrationSummary(templates, skipped, workspace, preferences),
  };
}

function readMigration(text: string, clone?: typeof structuredClone) {
  const snapshot = exchangeObject(
    readExchangeJSON(text, limit, snapshotError),
    snapshotError,
    ["format", "version", "templates", "skipped", "workspace", "preferences"],
  );
  const { templates, skipped, version } = snapshot;
  if (
    snapshot.format !== format ||
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1 ||
    version > 6 ||
    (version < 4 && snapshot.preferences !== undefined) ||
    !Array.isArray(templates) ||
    (version === 1 &&
      (!templates.length || snapshot.workspace !== undefined)) ||
    typeof skipped !== "number" ||
    !Number.isInteger(skipped) ||
    skipped < 0 ||
    templates.length + skipped > 1000
  )
    throw Error(snapshotError);
  const workspace =
    version === 1
      ? emptyWorkspace()
      : validateMigratedWorkspace(
          version === 2
            ? exchangeObject(snapshot.workspace, snapshotError, [
                "folders",
                "tables",
              ])
            : snapshot.workspace,
          snapshotError,
          clone,
        );
  const preferences =
    version >= 4 ? readSnapshotPreferences(snapshot.preferences) : {};
  if (
    !templates.length &&
    !hasWorkspaceEntries(workspace) &&
    !Object.keys(preferences).length
  )
    throw Error(snapshotError);
  const ids = new Set<string>();
  const checked = templates.map((item): MigratedTemplate => {
    const raw = exchangeObject(item, snapshotError, [
      "id",
      "name",
      "folder",
      "content",
    ]);
    const label = templateLabel(raw, snapshotError);
    if (ids.has(label.id) || typeof raw.content !== "string")
      throw Error(snapshotError);
    const form = supportedForm(raw.content);
    if (version < 5 && form.outputs.some(({ emailDraft }) => emailDraft))
      throw Error(snapshotError);
    if (version < 6 && form.comparison) throw Error(snapshotError);
    ids.add(label.id);
    return { ...label, content: raw.content };
  });
  return { templates: checked, skipped, workspace, preferences };
}

export function browseDesktopLibraryMigration(
  text: string,
  clone?: typeof structuredClone,
) {
  const { templates, skipped, workspace, preferences } = readMigration(
    text,
    clone,
  );
  return {
    migration: migrationSummary(templates, skipped, workspace, preferences),
  };
}

export function openDesktopLibraryTemplate(
  text: string,
  id: string,
  clone?: typeof structuredClone,
) {
  const { templates } = readMigration(text, clone);
  const template = templates.find((entry) => entry.id === id);
  if (!template) throw Error("desktopMigrationTemplateMissing");
  return { content: template.content };
}

export function readDesktopLibrarySnippet(
  text: string,
  id: string,
  clone?: typeof structuredClone,
) {
  const { workspace } = readMigration(text, clone);
  const snippet = workspace.snippets?.find((entry) => entry.id === id);
  if (!snippet) throw Error("desktopMigrationSnippetMissing");
  return { content: snippet.content };
}

export function openDesktopLibraryRecord(
  text: string,
  id: string,
  clone?: typeof structuredClone,
) {
  const { workspace } = readMigration(text, clone);
  for (const table of workspace.tables) {
    const row = table.rows.find((item) => item.id === id);
    if (!row) continue;
    const folder = tableLabel(workspace, table);
    const label = recordLabel(row, folder);
    const values = new Map(
      table.fields.map((name) => [
        name,
        Object.hasOwn(row.values, name) ? row.values[name] : null,
      ]),
    );
    const output = scannerTemplateParts(table.output);
    const compatible = output.every(({ name }) => !name || values.has(name));
    const instructions = [
      `${folder} · ${table.id}`,
      row.id,
      ...table.externalIds.map(
        ({ label, value }) => `${label} (${table.name}): ${value}`,
      ),
      ...row.externalIds.map(({ label, value }) => `${label}: ${value}`),
    ].join("\n");
    return {
      content: recordFormSource(
        label.name.slice(0, 250),
        values,
        compatible ? nativeOutput(output) : "",
        { instructions, limit: formLimit },
      ),
    };
  }
  throw Error("desktopMigrationRecordMissing");
}
