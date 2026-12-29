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
import { namedBlocks, parseSource, prefillSource } from "./source";
import { parseSourceMetadata, sourceHeader } from "./source-header";
import { prefilledContent } from "./source-record";
import {
  readExistingTicketReadback,
  ticketLifetimeMs,
  ticketLookupLifetimeMs,
  validateExistingTicketLink,
  type ExistingTicketLink,
} from "./ticket-contract";
import {
  existingTicketFixtureURL,
  ticketFixtureTarget,
} from "./managed-ticket-profile";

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

function preservesControl(previous: unknown, candidate: unknown) {
  if (JSON.stringify(previous) === JSON.stringify(candidate)) return true;
  if (
    !previous ||
    !candidate ||
    typeof previous !== "object" ||
    typeof candidate !== "object"
  )
    return false;
  const { optional: before, ...original } = previous as Record<string, unknown>;
  const { optional: after, ...next } = candidate as Record<string, unknown>;
  return (
    before !== true &&
    after === true &&
    JSON.stringify(original) === JSON.stringify(next)
  );
}

function addsOptionalFieldsOrOutputs(previous: string, candidate: string) {
  const oldHeader = sourceHeader(previous);
  const newHeader = sourceHeader(candidate);
  if (!oldHeader || !newHeader) return false;
  const parseHeader = (metadata: string) =>
    parseSourceMetadata(metadata, () => {
      throw Error("appRecordBinding");
    }) as Record<string, unknown>;
  const { fields: oldControls, ...oldMetadata } = parseHeader(
    oldHeader.metadata,
  );
  const { fields: newControls, ...newMetadata } = parseHeader(
    newHeader.metadata,
  );
  if (JSON.stringify(oldMetadata) !== JSON.stringify(newMetadata)) return false;
  const originalControls = (oldControls ?? {}) as Record<string, unknown>;
  const candidateControls = (newControls ?? {}) as Record<string, unknown>;
  if (
    !Object.entries(originalControls).every(
      ([id, definition]) =>
        Object.hasOwn(candidateControls, id) &&
        preservesControl(definition, candidateControls[id]),
    )
  )
    return false;

  const before = namedBlocks(oldHeader.body, "output", 1);
  const after = namedBlocks(newHeader.body, "output", 1);
  if (!before?.length || !after || after.length < before.length) return false;
  const existingIDs = new Set(before.map(({ id }) => id));
  const retained = after.filter(({ id }) => existingIDs.has(id));
  const existingFields = new Set(parseSource(previous).fields);
  const next = parseSource(candidate);
  const addedFields = next.fields.filter((field) => !existingFields.has(field));
  // Keep existing output IDs and allow their text to incorporate newly added fields.
  return (
    (after.length > before.length || addedFields.length > 0) &&
    after[0].id === before[0].id &&
    retained.length === before.length &&
    before.every(({ id, label, text }, index) => {
      const output = retained[index];
      return (
        output.id === id &&
        output.label === label &&
        (output.text === text ||
          addedFields.some((field) =>
            next.outputs
              .find((entry) => entry.id === id)
              ?.references.has(field),
          ))
      );
    }) &&
    addedFields.every((field) => next.controls.get(field)?.optional)
  );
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
      if (adoptingNumbering) validateNumberingUpgrade(oldSource, newSource);
      else if (!addsOptionalFieldsOrOutputs(oldSource, newSource))
        throw Error("appRecordBinding");
      rebased.set(id, newSource);
    }
  }

  if (!Array.isArray(records)) throw Error("invalidAppRecord");
  const seen = new Set<string>();
  const migratedRecords = records.map((text) => {
    if (typeof text !== "string") throw Error("invalidAppRecord");
    const { id, definition, form, reference, ticketLink } = readAppRecord(
      previous,
      text,
      clone,
    );
    if (seen.has(id)) throw Error("invalidAppRecord");
    seen.add(id);
    const newSource = rebased.get(definition);
    if (newSource === undefined)
      return saveAppRecord(app, definition, form, id, reference, ticketLink)
        .text;
    const state = parseSource(form);
    const next = appRecordSession(app, definition, clone);
    const responses = new Map(state.responses);
    const previousFields = new Set(state.fields);
    // New template defaults belong to new Records. Keep those fields blank during migration.
    for (const [field, control] of parseSource(newSource).controls) {
      if (!previousFields.has(field) && control.defaultValue)
        responses.set(field, null);
    }
    const migrated = prefillSource(
      newSource,
      responses,
      "form",
      next.template.name,
      state.verification,
      undefined,
      state.recordState,
    );
    return saveAppRecord(app, definition, migrated, id, reference, ticketLink)
      .text;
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
  const { id, definition, form, reference, ticketLink } = readAppRecord(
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
  return {
    content: saveAppRecord(app, definition, form, id, assigned, ticketLink)
      .text,
  };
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
  const { id, definition, session, reference, ticketLink } = readAppRecord(
    app,
    recordText,
    clone,
  );
  const workspace = appWorkspace(app, workspaceId);
  if (workspace.record !== definition) throw Error("appRecordBinding");
  return linkAppRecord(app, workspace, id, session, reference, ticketLink);
}

export function reviewNativeExistingTicket(
  appText: string,
  recordText: string,
  workspaceId: string,
  readbackText: string,
  digest: Digest,
  clone: typeof structuredClone,
  {
    makeDetailId,
    replace = false,
  }: { makeDetailId?: () => string; replace?: boolean } = {},
  now = Date.now(),
) {
  const app = readAppPackageWithDigest(appText, digest);
  const record = readAppRecord(app, recordText, clone);
  const workspace = appWorkspace(app, workspaceId);
  const design = app.experience?.workspaces.find(
    ({ id }) => id === workspaceId,
  );
  const profile = design?.ticketProfile;
  if (
    workspace.record !== record.definition ||
    profile?.target !== ticketFixtureTarget
  )
    throw Error("appRecordBinding");
  const readback = readExistingTicketReadback(readbackText);
  const lookup = readback.lookup?.request;
  const prior = record.ticketLink;
  const syncing = !!lookup?.pathId;
  if (prior && !syncing && !replace) throw Error("existingTicketAlreadyLinked");
  if (replace) {
    if (!prior || !lookup?.ticketNumber || syncing)
      throw Error("existingTicketMismatch");
    if (
      prior.readback.ticketNumber === readback.ticketNumber ||
      prior.readback.pathId === readback.pathId
    )
      throw Error("existingTicketSameTarget");
  }
  if (
    readback.observedAt > now ||
    now - readback.observedAt >= ticketLifetimeMs ||
    (lookup && now - lookup.issuedAt >= ticketLookupLifetimeMs)
  )
    throw Error("existingTicketStale");
  const value = (field: string | undefined) =>
    record.session.fields.find(({ name }) => name === field)?.value?.trim();
  const serial = value(profile.serialField);
  const officialNumber = value(design?.titleField);
  existingTicketFixtureURL(readback);
  if (
    readback.targetId !== profile.target ||
    (lookup && lookup.caseId !== record.id) ||
    (!lookup && !serial) ||
    (serial && !readback.details.some((detail) => detail.serial === serial)) ||
    (syncing &&
      (!prior ||
        prior.readback.pathId !== readback.pathId ||
        prior.readback.ticketNumber !== readback.ticketNumber ||
        prior.readback.targetId !== readback.targetId ||
        readback.observedAt < prior.readback.observedAt ||
        prior.detailIds.some(
          ({ serial }) =>
            !readback.details.some((detail) => detail.serial === serial),
        ))) ||
    (readback.creation &&
      (readback.creation.binding.caseId !== record.id ||
        readback.creation.binding.serial !== serial)) ||
    (officialNumber &&
      officialNumber !== readback.ticketNumber &&
      !(replace && officialNumber === prior?.readback.ticketNumber))
  )
    throw Error("existingTicketMismatch");
  if (syncing && prior?.readback.notes) {
    if (!readback.notes) {
      readback.notes = prior.readback.notes;
    } else if (
      prior.readback.notes.some(
        (saved) =>
          !readback.notes?.some(
            (note) =>
              note.id === saved.id &&
              note.createdAt === saved.createdAt &&
              note.body === saved.body,
          ),
      )
    ) {
      throw Error("existingTicketMismatch");
    }
  }
  if (syncing && prior?.readback.emails) {
    if (!readback.emails) {
      readback.emails = prior.readback.emails;
    } else if (
      prior.readback.emails.some(
        (saved) =>
          !readback.emails?.some(
            (email) =>
              email.id === saved.id &&
              email.to === saved.to &&
              email.subject === saved.subject &&
              email.body === saved.body &&
              email.sentAt === saved.sentAt,
          ),
      )
    ) {
      throw Error("existingTicketMismatch");
    }
  }
  if (!makeDetailId) return { ticketReadback: readback };

  // Browser navigation is part of the live handoff, not part of the saved link.
  if (readback.lookup) delete readback.lookup.request.reuseTab;
  const ticketLink = validateExistingTicketLink({
    readback,
    detailIds: readback.details.map(({ serial }) => ({
      serial,
      id:
        (syncing &&
          prior?.detailIds.find((detail) => detail.serial === serial)?.id) ||
        makeDetailId(),
    })),
  });
  let form = record.form;
  if (lookup) {
    const primary = serial
      ? readback.details.find((detail) => detail.serial === serial)
      : readback.details.length === 1
        ? readback.details[0]
        : undefined;
    const state = parseSource(form);
    const responses = new Map(state.responses);
    const verification = new Map(state.verification);
    const writeObserved = (field: string, answer: string) => {
      if (value(field) === answer) return;
      responses.set(field, answer);
      verification.delete(field);
    };
    const writeBlank = (
      field: string | undefined,
      answer: string | undefined,
    ) => {
      if (field && answer && !value(field)) writeObserved(field, answer);
    };
    writeBlank(profile.serialField, primary?.serial);
    const previousModel = prior?.readback.details.find(
      (detail) => detail.serial === primary?.serial,
    )?.salesModel;
    if (
      primary?.salesModel &&
      previousModel &&
      value(profile.salesModelField) === previousModel
    )
      writeObserved(profile.salesModelField, primary.salesModel);
    else writeBlank(profile.salesModelField, primary?.salesModel);
    if (
      replace &&
      design?.titleField &&
      officialNumber === prior?.readback.ticketNumber
    )
      writeObserved(design.titleField, readback.ticketNumber);
    else writeBlank(design?.titleField, readback.ticketNumber);
    form = prefillSource(
      form,
      responses,
      "form",
      undefined,
      verification,
      undefined,
      state.recordState,
    );
  }
  return {
    content: saveAppRecord(
      app,
      record.definition,
      form,
      record.id,
      record.reference,
      ticketLink,
    ).text,
  };
}

export function unlinkNativeExistingTicket(
  appText: string,
  recordText: string,
  workspaceId: string,
  digest: Digest,
  clone: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const record = readAppRecord(app, recordText, clone);
  const workspace = appWorkspace(app, workspaceId);
  const design = app.experience?.workspaces.find(
    ({ id }) => id === workspaceId,
  );
  const linked = record.ticketLink?.readback;
  if (
    workspace.record !== record.definition ||
    !linked ||
    design?.ticketProfile?.target !== linked.targetId
  )
    throw Error("appRecordBinding");
  const field = design.titleField;
  let title = record.session.fields
    .find(({ name }) => name === field)
    ?.value?.trim();
  let form = record.form;
  if (field && title === linked.ticketNumber) {
    const state = parseSource(form);
    const responses = new Map(state.responses);
    const verification = new Map(state.verification);
    responses.set(field, null);
    verification.delete(field);
    form = prefillSource(
      form,
      responses,
      "form",
      undefined,
      verification,
      undefined,
      state.recordState,
    );
    title = undefined;
  }
  return {
    content: saveAppRecord(
      app,
      record.definition,
      form,
      record.id,
      record.reference,
    ).text,
    recordTitle: title || record.reference || record.session.template.name,
  };
}

export function openNativeLinkedTicket(
  appText: string,
  recordText: string,
  digest: Digest,
  clone: typeof structuredClone,
) {
  const app = readAppPackageWithDigest(appText, digest);
  const { ticketLink } = readAppRecord(app, recordText, clone);
  if (!ticketLink) throw Error("appRecordBinding");
  return { ticketURL: existingTicketFixtureURL(ticketLink.readback) };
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
  ticketLink?: ExistingTicketLink,
) {
  const actions = workspace.actions.map((action) => app.actions.get(action)!);
  const outputIds: ReadonlySet<string> = new Set(
    actions.map(({ output }) => output),
  );
  const requirements = new Map(
    actions.map((action) => [action.output, action]),
  );
  return {
    session,
    packageRevision: app.revision,
    ticketProfile: app.experience?.workspaces.find(
      ({ id }) => id === workspace.id,
    )?.ticketProfile,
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
        ticketLink,
      );
      return { content, filename: `veraflow-record-${id}.json` };
    },
  };
}
