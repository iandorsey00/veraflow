import { exchangeObject, readExchangeJSON } from "./exchange-json";
import { defaultComparison, type Template } from "./model";
import { parseSource, sourceDefinitionText, sourceWithHeader } from "./source";
import { captureFieldNames, templateTokens } from "./template";
import { parseTemplateArchive } from "./transfer";

const limit = 16 * 1024 * 1024;
const formLimit = 4 * 1024 * 1024;
const desktopError = "invalidDesktopLibrary";
const snapshotError = "invalidDesktopMigration";
const format = "veraflow-desktop-template-migration";

type TemplateLabel = { id: string; name: string; folder: string };
type MigratedTemplate = TemplateLabel & { content: string };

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

function toNativeForm(template: Template): string {
  if (template.email?.enabled) throw Error(snapshotError);
  if (template.placeholderStyle === "source") {
    const content = sourceDefinitionText(template.content, template.name);
    const source = supportedForm(content);
    const verify = source.fields.some(
      (name) => source.controls.get(name)?.verify ?? source.verifyByDefault,
    );
    if (verify && !usesDefaultComparison(template)) throw Error(snapshotError);
    return content;
  }

  const verify =
    template.verificationEnabled || template.typingVerification === true;
  const tokens = templateTokens(template.content, template.placeholderStyle);
  if (
    template.extraFields?.length ||
    (verify && !usesDefaultComparison(template)) ||
    tokens.some(({ directive }) => directive?.control || directive?.choices)
  )
    throw Error(snapshotError);

  // Re-escape complete literal spans before switching placeholder grammars.
  const escape = (text: string) =>
    text.replaceAll("\\", "\\\\").replaceAll("{{", "\\{{");
  let literal = "";
  let body = "";
  for (const { text, directive } of tokens) {
    if (!directive) literal += text;
    else {
      body += escape(literal) + `{{${JSON.stringify(directive.name)}}}`;
      literal = "";
    }
  }
  body += escape(literal);
  const names = captureFieldNames(template);
  const content = sourceWithHeader(
    {
      title: template.name,
      workflow: "form",
      "verify-by-default": verify,
      fields: Object.fromEntries(
        names.map((name) => [name, { type: "textarea" }]),
      ),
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

function migrationSummary(templates: MigratedTemplate[], skipped: number) {
  return {
    templates: templates.map(({ id, name, folder }) => ({ id, name, folder })),
    skipped,
  };
}

export function prepareDesktopLibraryMigration(text: string) {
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
  exchangeObject(library.preferences, desktopError);
  if (library.workspace !== undefined && library.workspace !== null)
    exchangeObject(library.workspace, desktopError);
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
  if (!templates.length) throw Error("desktopLibraryNoTemplates");
  const skipped = library.templates.length - templates.length;
  const content = JSON.stringify({ format, version: 1, templates, skipped });
  if (new TextEncoder().encode(content).length > limit)
    throw Error(snapshotError);
  return { content, migration: migrationSummary(templates, skipped) };
}

function readMigration(text: string) {
  const snapshot = exchangeObject(
    readExchangeJSON(text, limit, snapshotError),
    snapshotError,
    ["format", "version", "templates", "skipped"],
  );
  const { templates, skipped } = snapshot;
  if (
    snapshot.format !== format ||
    snapshot.version !== 1 ||
    !Array.isArray(templates) ||
    !templates.length ||
    typeof skipped !== "number" ||
    !Number.isInteger(skipped) ||
    skipped < 0 ||
    templates.length + skipped > 1000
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
    supportedForm(raw.content);
    ids.add(label.id);
    return { ...label, content: raw.content };
  });
  return { templates: checked, skipped };
}

export function browseDesktopLibraryMigration(text: string) {
  const { templates, skipped } = readMigration(text);
  return { migration: migrationSummary(templates, skipped) };
}

export function openDesktopLibraryTemplate(text: string, id: string) {
  const { templates } = readMigration(text);
  const template = templates.find((entry) => entry.id === id);
  if (!template) throw Error("desktopMigrationTemplateMissing");
  return { content: template.content };
}
