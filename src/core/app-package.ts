import { sha256 } from "./collection";
import { exchangeObject, readExchangeJSON } from "./exchange-json";
import {
  existingTicketFixtureURL,
  readManagedTicketProfile,
} from "./managed-ticket-profile";
import { parseSource, sourceDefinitionText } from "./source";
import { recordInputLimit, workingDefinition } from "./source-record";
import { startUnifiedForm } from "./session";
import type { Session } from "./model";
import {
  validateExistingTicketLink,
  type ExistingTicketLink,
} from "./ticket-contract";

export const appInputLimit = 4 * recordInputLimit;
const invalid = "invalidAppPackage";

type RecordReference = { prefix: string; minimumWidth: number };

function readRecordReference(value: unknown): RecordReference {
  const { prefix, minimumWidth } = exchangeObject(value, invalid, [
    "prefix",
    "minimumWidth",
  ]);
  if (
    typeof prefix !== "string" ||
    !/^[A-Z]/.test(prefix) ||
    /[^A-Z0-9]/.test(prefix) ||
    typeof minimumWidth !== "number" ||
    !Number.isInteger(minimumWidth) ||
    minimumWidth < 1 ||
    minimumWidth > 12
  )
    throw Error(invalid);
  return { prefix, minimumWidth };
}

export function formatAppRecordReference(
  rule: RecordReference | undefined,
  namespace: string,
  number: number,
) {
  if (
    !rule ||
    typeof namespace !== "string" ||
    namespace.length !== 8 ||
    /[^0123456789ABCDEFGHJKMNPQRSTVWXYZ]/.test(namespace)
  )
    throw Error("invalidAppRecord");
  const sequence = formatReferenceSequence(
    number,
    Math.max(6, rule.minimumWidth),
  );
  return `${rule.prefix}-${namespace}-${sequence}`;
}

function formatReferenceSequence(number: number, minimumWidth: number) {
  if (!Number.isSafeInteger(number) || number < 1)
    throw Error("invalidAppRecord");
  return String(number).padStart(minimumWidth, "0");
}

function validateAppRecordReference(
  rule: RecordReference | undefined,
  value: unknown,
) {
  if (value === undefined) return;
  if (
    !rule ||
    typeof value !== "string" ||
    !value.startsWith(`${rule.prefix}-`)
  )
    throw Error("invalidAppRecord");
  const suffix = value.slice(rule.prefix.length + 1);
  const separator = suffix.indexOf("-");
  const digits = suffix.slice(separator + 1);
  if (!/^\d{1,16}$/.test(digits)) throw Error("invalidAppRecord");
  const number = Number(digits);
  // References assigned before namespaces retain their original width.
  const canonical =
    separator === -1
      ? `${rule.prefix}-${formatReferenceSequence(number, rule.minimumWidth)}`
      : formatAppRecordReference(rule, suffix.slice(0, separator), number);
  if (canonical !== value) throw Error("invalidAppRecord");
  return value;
}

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

const base64Alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const pngHeader = [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
];

function readIconPNG(value: unknown) {
  if (value === undefined) return;
  if (
    typeof value !== "string" ||
    value.length < 44 ||
    value.length > 128 * 1024 ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    throw Error(invalid);

  // Decode the signature and IHDR dimensions without a platform-specific Base64 API.
  const bytes: number[] = [];
  for (let index = 0; index < 32; index += 4) {
    const [a, b, c, d] = [...value.slice(index, index + 4)].map((character) =>
      base64Alphabet.indexOf(character),
    );
    bytes.push(
      (a << 2) | (b >> 4),
      ((b & 15) << 4) | (c >> 2),
      ((c & 3) << 6) | d,
    );
  }
  const dimension = (offset: number) =>
    bytes
      .slice(offset, offset + 4)
      .reduce((size, byte) => size * 256 + byte, 0);
  const width = dimension(16);
  const height = dimension(20);
  if (
    !pngHeader.every((byte, index) => bytes[index] === byte) ||
    width < 1 ||
    width > 512 ||
    height < 1 ||
    height > 512
  )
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
    "iconPNG",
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
    iconPNG: readIconPNG(experience.iconPNG),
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
        "libraryDefaults",
        "ticketProfile",
        "sections",
        "links",
      ]);
      const id = workspaceID(workspace.id);
      const source = parseSource(workspaceSources.get(id)!);
      const fields = new Set(source.fields);
      const fieldID = (value: unknown) => {
        if (typeof value !== "string" || !fields.has(value))
          throw Error(invalid);
        return value;
      };
      let libraryDefaults:
        | {
            id: string;
            label: string;
            options?: { id: string; label: string }[];
            templateDefault?: string;
          }[]
        | undefined;
      if (workspace.libraryDefaults !== undefined) {
        const list = workspace.libraryDefaults;
        if (
          !Array.isArray(list) ||
          list.length > fields.size ||
          new Set(list).size !== list.length
        )
          throw Error(invalid);
        libraryDefaults = list.map((value) => {
          const field = fieldID(value);
          const control = source.controls.get(field);
          if (!control || control.when) throw Error(invalid);
          const label = control.label ?? field;
          if (control.kind === "text" && control.optional && !control.multiline)
            return { id: field, label };
          if (control.kind === "dropdown" && control.options?.size) {
            return {
              id: field,
              label,
              options: Array.from(control.options, ([id, output]) => ({
                id,
                label: control.optionLabels?.get(id) ?? output,
              })),
              templateDefault: control.defaultValue,
            };
          }
          throw Error(invalid);
        });
      }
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
        libraryDefaults,
        ticketProfile:
          workspace.ticketProfile === undefined
            ? undefined
            : readManagedTicketProfile(workspace.ticketProfile, fields),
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
      "recordReference",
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
    const { id, record, effect, kind, output, requires, requiresChecked } =
      exchangeObject(entry, invalid, [
        "id",
        "record",
        "effect",
        "kind",
        "output",
        "requires",
        "requiresChecked",
      ]);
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
    const fields = new Set(form.fields);
    const required = (
      value: unknown,
      accepts: (id: string) => boolean,
    ): string[] | undefined => {
      if (value === undefined) return;
      if (
        !Array.isArray(value) ||
        value.length > fields.size ||
        new Set(value).size !== value.length ||
        value.some((field) => typeof field !== "string" || !accepts(field))
      )
        throw Error(invalid);
      return value;
    };
    return {
      id: identifier(id),
      record: recordId,
      effect,
      kind,
      output,
      requires: required(requires, (field) => fields.has(field)),
      requiresChecked: required(requiresChecked, (field) => {
        const kind = form.controls.get(field)?.kind;
        return (
          fields.has(field) &&
          (kind === "boolean" || kind === "checkbox" || kind === "switch")
        );
      }),
    };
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
    // Native clients select an Action by output, while the CLI names it directly.
    const requiresByOutput = new Map<string, string>();
    for (const id of ids) {
      const action = actions.get(id)!;
      const requirements = JSON.stringify([
        [...(action.requires ?? [])].sort(),
        [...(action.requiresChecked ?? [])].sort(),
      ]);
      if (
        requiresByOutput.has(action.output) &&
        requiresByOutput.get(action.output) !== requirements
      )
        throw Error(invalid);
      requiresByOutput.set(action.output, requirements);
    }
    return { id: identifier(id), label, record: recordId, actions: ids };
  });

  const release = raw.release;
  const recordReference =
    raw.recordReference === undefined
      ? undefined
      : readRecordReference(raw.recordReference);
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
    recordReference,
  });
  return {
    app: {
      id,
      release,
      workspaces,
      actions,
      records,
      templates,
      experience,
      recordReference,
    },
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
  reference?: string;
  ticketLink?: ExistingTicketLink;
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
  reference?: string,
  ticketLink?: ExistingTicketLink,
) {
  const data: AppRecord = {
    format: "veraflow-app-record",
    version: 1,
    id,
    app: app.id,
    appRevision: app.revision,
    definition,
    form,
    reference: validateAppRecordReference(app.recordReference, reference),
    ticketLink:
      ticketLink === undefined
        ? undefined
        : validateExistingTicketLink(ticketLink),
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
    reference: rawReference,
    ticketLink: rawTicketLink,
  } = exchangeObject(readExchangeJSON(text, appInputLimit, invalid), invalid, [
    "format",
    "version",
    "id",
    "app",
    "appRevision",
    "definition",
    "form",
    "reference",
    "ticketLink",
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
  const reference = validateAppRecordReference(
    app.recordReference,
    rawReference,
  );
  const ticketLink =
    rawTicketLink === undefined
      ? undefined
      : validateExistingTicketLink(rawTicketLink);
  if (ticketLink) {
    existingTicketFixtureURL(ticketLink.readback);
    if (
      (ticketLink.readback.creation &&
        ticketLink.readback.creation.binding.caseId !== id) ||
      (ticketLink.readback.lookup &&
        ticketLink.readback.lookup.request.caseId !== id) ||
      !app.experience?.workspaces.some(
        (workspace) =>
          workspace.ticketProfile?.target === ticketLink.readback.targetId &&
          app.workspaces.get(workspace.id)?.record === definition,
      )
    )
      throw Error("appRecordBinding");
  }
  const session = startUnifiedForm(
    blank.template.id,
    blank.template.name,
    form,
    clone,
  );
  if (reference)
    session.sourceContext = {
      ...session.sourceContext,
      recordReference: reference,
    };
  return {
    id,
    definition,
    form,
    reference,
    ticketLink,
    session,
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

export function checkAppActionRequirements(
  s: Session,
  action?: {
    requires?: readonly string[];
    requiresChecked?: readonly string[];
  },
) {
  if (
    action?.requires?.some(
      (id) => !s.fields.find(({ name }) => name === id)?.value?.trim(),
    ) ||
    action?.requiresChecked?.some(
      (id) => s.fields.find(({ name }) => name === id)?.value !== "true",
    )
  )
    throw Error("missingValue");
}
