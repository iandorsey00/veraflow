import {
  appRecordSession,
  appWorkspace,
  isAppRecordId,
  readAppPackageWithDigest,
  readAppRecord,
  saveAppRecord,
  type AppPackage,
} from "./app-package";
import type { Session } from "./model";
import { prefilledContent } from "./source-record";

type Digest = (text: string) => string;

function managedAppSummary(app: AppPackage) {
  if (!app.experience) throw Error("invalidAppPackage");
  return {
    id: app.id,
    release: app.release,
    revision: app.revision,
    experience: app.experience,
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

  for (const { id, template } of previous.records.values()) {
    if (
      app.records.get(id)?.template !== template ||
      app.templates.get(template)?.source !==
        previous.templates.get(template)?.source
    )
      throw Error("appRecordBinding");
  }

  if (!Array.isArray(records)) throw Error("invalidAppRecord");
  const seen = new Set<string>();
  const migratedRecords = records.map((text) => {
    if (typeof text !== "string") throw Error("invalidAppRecord");
    const { id, definition, form } = readAppRecord(previous, text, clone);
    if (seen.has(id)) throw Error("invalidAppRecord");
    seen.add(id);
    return saveAppRecord(app, definition, form, id).text;
  });
  return { managedApp, migratedRecords };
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
  const { definition } = readAppRecord(app, recordText, clone);
  const workspaces = [...app.workspaces.values()]
    .filter((workspace) => workspace.record === definition)
    .map(({ id, label }) => ({ id, label }));
  if (!workspaces.length) throw Error("appRecordBinding");
  return { workspaces };
}

export function openNativeAppRecord(
  appText: string,
  recordText: string,
  workspaceId: string,
  digest: Digest,
  clone?: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const { id, definition, session } = readAppRecord(app, recordText, clone);
  const workspace = appWorkspace(app, workspaceId);
  if (workspace.record !== definition) throw Error("appRecordBinding");
  return linkAppRecord(app, workspace, id, session);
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
) {
  const outputIds: ReadonlySet<string> = new Set(
    workspace.actions.map((action) => app.actions.get(action)!.output),
  );
  return {
    session,
    binding: {
      appId: app.id,
      recordId: id,
      workspaceId: workspace.id,
      workspaceLabel: workspace.label,
    },
    outputIds,
    save() {
      const { text: content } = saveAppRecord(
        app,
        workspace.record,
        prefilledContent(session),
        id,
      );
      return { content, filename: `veraflow-record-${id}.json` };
    },
  };
}
