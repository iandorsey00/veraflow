import {
  appWorkspace,
  readAppPackageWithDigest,
  readAppRecord,
  saveAppRecord,
} from "./app-package";
import { prefilledContent } from "./source-record";

type Digest = (text: string) => string;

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
  const outputIds: ReadonlySet<string> = new Set(
    workspace.actions.map((action) => app.actions.get(action)!.output),
  );
  return {
    session,
    binding: {
      appId: app.id,
      recordId: id,
      workspaceId,
      workspaceLabel: workspace.label,
    },
    outputIds,
    save() {
      const { text: content } = saveAppRecord(
        app,
        definition,
        prefilledContent(session),
        id,
      );
      return { content, filename: `veraflow-record-${id}.json` };
    },
  };
}
