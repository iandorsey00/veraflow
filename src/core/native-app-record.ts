import {
  appRecordSession,
  appWorkspace,
  formatAppRecordReference,
  isAppRecordId,
  readAppPackageWithDigest,
  readAppRecord,
  saveAppRecord,
  type AppPackage,
} from "./app-package";
import type { Control } from "./form";
import type { Session } from "./model";
import { parseSource, prefillSource } from "./source";
import { prefilledContent } from "./source-record";

type Digest = (text: string) => string;

function managedAppSummary(app: AppPackage) {
  if (!app.experience) throw Error("invalidAppPackage");
  return {
    id: app.id,
    release: app.release,
    revision: app.revision,
    experience: app.experience,
    recordReference: app.recordReference,
    workspaces: [...app.workspaces.values()].map(({ id, label, record }) => ({
      id,
      label,
      record,
    })),
  };
}

export function inspectManagedApp(appText: string, digest: Digest) {
  return {
    managedApp: managedAppSummary(readAppPackageWithDigest(appText, digest)),
  };
}

function controlContract(control?: Control) {
  return JSON.stringify([
    control?.kind ?? "text",
    control?.defaultValue,
    !!control?.multiline,
    control?.allowBlankLines !== false,
    control?.verify,
    control?.when?.name,
    control?.when?.value,
    control?.options && [...control.options.keys()].sort(),
  ]);
}

function validateNumberingUpgrade(previous: string, candidate: string) {
  const old = parseSource(previous);
  const next = parseSource(candidate);
  const fields = new Set(next.fields);
  if (
    old.verifyByDefault !== next.verifyByDefault ||
    JSON.stringify(old.comparison) !== JSON.stringify(next.comparison)
  )
    throw Error("appRecordBinding");
  for (const name of old.fields) {
    const prior = old.controls.get(name);
    const current = next.controls.get(name);
    if (
      !fields.has(name) ||
      (prior && !current) ||
      (prior?.optional && !current?.optional) ||
      controlContract(prior) !== controlContract(current)
    )
      throw Error("appRecordBinding");
  }
}

export function updateManagedApp(
  previousText: string,
  appText: string,
  records: readonly string[],
  digest: Digest,
  clone?: typeof structuredClone,
) {
  const previous = readAppPackageWithDigest(previousText, digest);
  const app = readAppPackageWithDigest(appText, digest);
  const managedApp = managedAppSummary(app);
  if (!previous.experience || app.id !== previous.id)
    throw Error("invalidAppPackage");

  const before = previous.recordReference;
  const after = app.recordReference;
  if (
    before &&
    (before.prefix !== after?.prefix ||
      before.minimumWidth !== after.minimumWidth)
  )
    throw Error("appRecordBinding");
  const adoptingNumbering = !before && !!after;
  const rebased = new Map<string, string>();

  for (const { id, template } of previous.records.values()) {
    const oldSource = previous.templates.get(template)!.source;
    const newSource = app.templates.get(template)?.source;
    if (app.records.get(id)?.template !== template || newSource === undefined)
      throw Error("appRecordBinding");
    if (oldSource !== newSource) {
      if (!adoptingNumbering) throw Error("appRecordBinding");
      validateNumberingUpgrade(oldSource, newSource);
      rebased.set(id, newSource);
    }
  }

  if (!Array.isArray(records)) throw Error("invalidAppRecord");
  const seen = new Set<string>();
  const migratedRecords = records.map((text) => {
    if (typeof text !== "string") throw Error("invalidAppRecord");
    const { id, definition, form, reference } = readAppRecord(
      previous,
      text,
      clone,
    );
    if (seen.has(id)) throw Error("invalidAppRecord");
    seen.add(id);
    const newSource = rebased.get(definition);
    if (newSource === undefined)
      return saveAppRecord(app, definition, form, id, reference).text;
    const state = parseSource(form);
    const next = appRecordSession(app, definition, clone);
    const migrated = prefillSource(
      newSource,
      state.responses,
      "form",
      next.template.name,
      state.verification,
      undefined,
      state.recordState,
    );
    return saveAppRecord(app, definition, migrated, id, reference).text;
  });
  return { managedApp, migratedRecords };
}

export function assignNativeAppRecordReference(
  appText: string,
  recordText: string,
  namespace: string,
  number: number,
  digest: Digest,
  clone?: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const { id, definition, form, reference } = readAppRecord(
    app,
    recordText,
    clone,
  );
  if (reference) throw Error("invalidAppRecord");
  const assigned = formatAppRecordReference(
    app.recordReference,
    namespace,
    number,
  );
  return { content: saveAppRecord(app, definition, form, id, assigned).text };
}

export function inspectNativeAppPackage(appText: string, digest: Digest) {
  const app = readAppPackageWithDigest(appText, digest);
  return {
    workspaces: [...app.workspaces.values()].map(({ id, label }) => ({
      id,
      label,
    })),
  };
}

export function inspectNativeAppRecord(
  appText: string,
  recordText: string,
  digest: Digest,
  clone?: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const { definition, reference } = readAppRecord(app, recordText, clone);
  const workspaces = [...app.workspaces.values()]
    .filter((workspace) => workspace.record === definition)
    .map(({ id, label }) => ({ id, label }));
  if (!workspaces.length) throw Error("appRecordBinding");
  return { workspaces, reference };
}

export function openNativeAppRecord(
  appText: string,
  recordText: string,
  workspaceId: string,
  digest: Digest,
  clone?: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const { id, definition, session, reference } = readAppRecord(
    app,
    recordText,
    clone,
  );
  const workspace = appWorkspace(app, workspaceId);
  if (workspace.record !== definition) throw Error("appRecordBinding");
  return linkAppRecord(app, workspace, id, session, reference);
}

export function createNativeAppRecord(
  appText: string,
  workspaceId: string,
  digest: Digest,
  makeId: () => string = () => crypto.randomUUID(),
  clone?: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const workspace = appWorkspace(app, workspaceId);
  const session = appRecordSession(app, workspace.record, clone);
  const id = makeId();
  if (!isAppRecordId(id)) throw Error("invalidAppRecord");
  return linkAppRecord(app, workspace, id, session);
}

function linkAppRecord(
  app: AppPackage,
  workspace: ReturnType<typeof appWorkspace>,
  id: string,
  session: Session,
  reference?: string,
) {
  const actions = workspace.actions.map((action) => app.actions.get(action)!);
  const outputIds: ReadonlySet<string> = new Set(
    actions.map(({ output }) => output),
  );
  const requirements: ReadonlyMap<string, readonly string[]> = new Map(
    actions.flatMap(({ output, requires }) =>
      requires?.length ? [[output, requires]] : [],
    ),
  );
  return {
    session,
    binding: {
      appId: app.id,
      recordId: id,
      workspaceId: workspace.id,
      workspaceLabel: workspace.label,
      reference,
    },
    outputIds,
    requirements,
    save() {
      const { text: content } = saveAppRecord(
        app,
        workspace.record,
        prefilledContent(session),
        id,
        reference,
      );
      return { content, filename: `veraflow-record-${id}.json` };
    },
  };
}
