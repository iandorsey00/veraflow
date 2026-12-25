import { sha256 } from "./collection";
import { exchangeObject, readExchangeJSON } from "./exchange-json";
import { parseSource, sourceDefinitionText } from "./source";
import { recordInputLimit, workingDefinition } from "./source-record";
import { startUnifiedForm } from "./session";

export const appInputLimit = 4 * recordInputLimit;
const invalid = "invalidAppPackage";

function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z][a-z0-9._-]{0,127}$/.test(value))
    throw Error(invalid);
  return value;
}

function entries<T extends { id: string }>(
  items: unknown,
  read: (item: unknown) => T,
): Map<string, T> {
  if (!Array.isArray(items) || !items.length || items.length > 128)
    throw Error(invalid);
  const result = new Map<string, T>();
  for (const raw of items) {
    const item = read(raw);
    if (result.has(item.id)) throw Error(invalid);
    result.set(item.id, item);
  }
  return result;
}

function presentationEntries<T extends { id: string }>(
  items: unknown,
  read: (item: unknown) => T,
) {
  return Array.isArray(items) && !items.length
    ? []
    : [...entries(items, read).values()];
}

function displayText(value: unknown, limit = 250) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > limit ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  )
    throw Error(invalid);
  return value;
}

function displayIcon(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(value))
    throw Error(invalid);
  return value;
}

function readExperience(
  value: unknown,
  workspaceSources: ReadonlyMap<string, string>,
) {
  const experience = exchangeObject(value, invalid, [
    "name",
    "summary",
    "icon",
    "home",
    "workspaces",
  ]);
  const home = exchangeObject(experience.home, invalid, [
    "id",
    "title",
    "summary",
    "cards",
  ]);
  const workspaceID = (value: unknown) => {
    const id = identifier(value);
    if (!workspaceSources.has(id)) throw Error(invalid);
    return id;
  };

  return {
    name: displayText(experience.name),
    summary: displayText(experience.summary, 1000),
    icon: displayIcon(experience.icon),
    home: {
      id: identifier(home.id),
      title: displayText(home.title),
      summary: displayText(home.summary, 1000),
      cards: presentationEntries(home.cards, (raw) => {
        const card = exchangeObject(raw, invalid, [
          "id",
          "title",
          "summary",
          "icon",
          "kind",
          "workspace",
        ]);
        if (card.kind !== "create" && card.kind !== "browse")
          throw Error(invalid);
        return {
          id: identifier(card.id),
          title: displayText(card.title),
          summary: displayText(card.summary, 1000),
          icon: displayIcon(card.icon),
          kind: card.kind,
          workspace: workspaceID(card.workspace),
        };
      }),
    },
    workspaces: presentationEntries(experience.workspaces, (raw) => {
      const workspace = exchangeObject(raw, invalid, [
        "id",
        "icon",
        "summary",
        "titleField",
        "subtitleField",
        "sections",
        "links",
      ]);
      const id = workspaceID(workspace.id);
      const fields = new Set(parseSource(workspaceSources.get(id)!).fields);
      const fieldID = (value: unknown) => {
        if (typeof value !== "string" || !fields.has(value))
          throw Error(invalid);
        return value;
      };
      return {
        id,
        icon: displayIcon(workspace.icon),
        summary: displayText(workspace.summary, 1000),
        titleField:
          workspace.titleField === undefined
            ? undefined
            : fieldID(workspace.titleField),
        subtitleField:
          workspace.subtitleField === undefined
            ? undefined
            : fieldID(workspace.subtitleField),
        sections: presentationEntries(workspace.sections, (raw) => {
          const section = exchangeObject(raw, invalid, [
            "id",
            "title",
            "summary",
            "fields",
          ]);
          if (
            !Array.isArray(section.fields) ||
            section.fields.length > fields.size
          )
            throw Error(invalid);
          const ids = section.fields.map(fieldID);
          if (new Set(ids).size !== ids.length) throw Error(invalid);
          return {
            id: identifier(section.id),
            title: displayText(section.title),
            summary:
              section.summary === undefined
                ? undefined
                : displayText(section.summary, 1000),
            fields: ids,
          };
        }),
        links: presentationEntries(workspace.links, (raw) => {
          const link = exchangeObject(raw, invalid, [
            "id",
            "title",
            "icon",
            "workspace",
          ]);
          return {
            id: identifier(link.id),
            title: displayText(link.title),
            icon: displayIcon(link.icon),
            workspace: workspaceID(link.workspace),
          };
        }),
      };
    }),
  };
}

function parseAppPackage(text: string) {
  const raw = exchangeObject(
    readExchangeJSON(text, appInputLimit, invalid),
    invalid,
    [
      "format",
      "version",
      "id",
      "release",
      "templates",
      "records",
      "actions",
      "workspaces",
      "experience",
    ],
  );
  const id = identifier(raw.id);
  if (
    raw.format !== "veraflow-app" ||
    raw.version !== 1 ||
    typeof raw.release !== "string" ||
    !/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(raw.release)
  )
    throw Error(invalid);

  const templates = entries(raw.templates, (entry) => {
    const { id, source } = exchangeObject(entry, invalid, ["id", "source"]);
    if (typeof source !== "string" || !source.trim()) throw Error(invalid);
    const form = parseSource(source);
    if (
      form.workflow !== "form" ||
      form.snippets ||
      sourceDefinitionText(source) !== source
    )
      throw Error("appNeedsBlankForm");
    return { id: identifier(id), source };
  });
  const records = entries(raw.records, (entry) => {
    const { id, template } = exchangeObject(entry, invalid, ["id", "template"]);
    const templateId = identifier(template);
    if (!templates.has(templateId)) throw Error(invalid);
    return { id: identifier(id), template: templateId };
  });
  const actions = entries(raw.actions, (entry) => {
    const { id, record, effect, kind, output } = exchangeObject(
      entry,
      invalid,
      ["id", "record", "effect", "kind", "output"],
    );
    if (effect !== "local" || kind !== "render")
      throw Error("appUnsupportedAction");
    const recordId = identifier(record);
    const definition = records.get(recordId);
    if (!definition || typeof output !== "string") throw Error(invalid);
    const form = parseSource(templates.get(definition.template)!.source);
    if (
      !form.outputs.some(
        (candidate) => candidate.id === output && candidate.sections.length,
      )
    )
      throw Error(invalid);
    return { id: identifier(id), record: recordId, effect, kind, output };
  });
  const workspaces = entries(raw.workspaces, (entry) => {
    const {
      id,
      label,
      record,
      actions: refs,
    } = exchangeObject(entry, invalid, ["id", "label", "record", "actions"]);
    const recordId = identifier(record);
    if (
      !records.has(recordId) ||
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 250 ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(label) ||
      !Array.isArray(refs) ||
      !refs.length ||
      refs.length > actions.size
    )
      throw Error(invalid);
    const ids = refs.map(identifier);
    if (
      new Set(ids).size !== ids.length ||
      ids.some((id) => actions.get(id)?.record !== recordId)
    )
      throw Error(invalid);
    return { id: identifier(id), label, record: recordId, actions: ids };
  });

  const release = raw.release;
  const experience =
    raw.experience === undefined
      ? undefined
      : readExperience(
          raw.experience,
          new Map(
            [...workspaces.values()].map(({ id, record }) => [
              id,
              templates.get(records.get(record)!.template)!.source,
            ]),
          ),
        );
  const revisionInput = JSON.stringify({
    version: 1,
    id,
    release,
    templates: [...templates.values()],
    records: [...records.values()],
    actions: [...actions.values()],
    workspaces: [...workspaces.values()],
    experience,
  });
  return {
    app: { id, release, workspaces, actions, records, templates, experience },
    revisionInput,
  };
}

export async function readAppPackage(text: string) {
  const { app, revisionInput } = parseAppPackage(text);
  return { ...app, revision: await sha256(revisionInput) };
}

export function readAppPackageWithDigest(
  text: string,
  digest: (text: string) => string,
) {
  const { app, revisionInput } = parseAppPackage(text);
  return { ...app, revision: digest(revisionInput).toLowerCase() };
}

export type AppPackage = Awaited<ReturnType<typeof readAppPackage>>;

export function appWorkspace(app: AppPackage, id: string) {
  const workspace = app.workspaces.get(id);
  if (!workspace) throw Error("appUnknownWorkspace");
  return workspace;
}

export function appRecordSession(
  app: AppPackage,
  definition: string,
  clone?: typeof structuredClone,
) {
  const record = app.records.get(definition);
  if (!record) throw Error("appRecordBinding");
  const { id, source } = app.templates.get(record.template)!;
  return startUnifiedForm(id, parseSource(source).title ?? id, source, clone);
}

type AppRecord = {
  format: "veraflow-app-record";
  version: 1;
  id: string;
  app: string;
  appRevision: string;
  definition: string;
  form: string;
};

export function isAppRecordId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      id,
    )
  );
}

export function saveAppRecord(
  app: AppPackage,
  definition: string,
  form: string,
  id: string = crypto.randomUUID(),
) {
  const data: AppRecord = {
    format: "veraflow-app-record",
    version: 1,
    id,
    app: app.id,
    appRevision: app.revision,
    definition,
    form,
  };
  const text = JSON.stringify(data, null, 2) + "\n";
  if (new TextEncoder().encode(text).length > appInputLimit)
    throw Error("appRecordLimit");
  return { id, text };
}

export function readAppRecord(
  app: AppPackage,
  text: string,
  clone?: typeof structuredClone,
) {
  const invalid = "invalidAppRecord";
  const {
    format,
    version,
    id,
    app: appId,
    appRevision,
    definition,
    form,
  } = exchangeObject(readExchangeJSON(text, appInputLimit, invalid), invalid, [
    "format",
    "version",
    "id",
    "app",
    "appRevision",
    "definition",
    "form",
  ]);
  if (
    format !== "veraflow-app-record" ||
    version !== 1 ||
    !isAppRecordId(id) ||
    typeof appId !== "string" ||
    typeof appRevision !== "string" ||
    typeof definition !== "string" ||
    typeof form !== "string"
  )
    throw Error(invalid);
  if (appId !== app.id || appRevision !== app.revision)
    throw Error("appRecordBinding");
  const blank = appRecordSession(app, definition, clone);
  if (sourceDefinitionText(form) !== workingDefinition(blank))
    throw Error("appRecordBinding");
  return {
    id,
    definition,
    form,
    session: startUnifiedForm(
      blank.template.id,
      blank.template.name,
      form,
      clone,
    ),
  };
}

export function appAction(
  app: AppPackage,
  workspaceId: string,
  actionId: string,
  definition: string,
) {
  const workspace = appWorkspace(app, workspaceId);
  if (workspace.record !== definition) throw Error("appRecordBinding");
  if (!workspace.actions.includes(actionId))
    throw Error("appActionUnavailable");
  return app.actions.get(actionId)!;
}
