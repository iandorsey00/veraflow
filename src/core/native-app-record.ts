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
