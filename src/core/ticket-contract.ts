import { exchangeObject, readExchangeJSON } from "./exchange-json";

export const ticketFileLimit = 128 * 1024;
export const ticketLifetimeMs = 24 * 60 * 60 * 1000;
export const ticketCreationWatchMs = 2 * 60 * 1000;
export const ticketCreationReviewMs = 15 * 60 * 1000;
export const ticketLookupLifetimeMs = 10 * 60 * 1000;
export const ticketTextKeys = [
  "customerName",
  "customerPhone",
  "customerEmail",
  "companyName",
  "customerAddress",
  "remark",
  "shippingName",
  "shippingCompany",
  "shippingPhone",
  "shippingEmail",
  "zipCode",
  "shippingAddress",
  "problemDescription",
] as const;
export const ticketChoiceKeys = [
  "ticketSource",
  "brand",
  "serviceType",
  "serviceMode",
  "region",
  "country",
  "customerState",
  "assignee",
] as const;
export const multilineTicketKeys = new Set<string>([
  "customerAddress",
  "remark",
  "shippingAddress",
  "problemDescription",
]);
export const ticketFieldKeys = [
  ...ticketTextKeys,
  ...ticketChoiceKeys,
] as const;

const error = "invalidTicketExchange";
const bindingKeys = [
  "caseId",
  "detailId",
  "requestId",
  "targetId",
  "serial",
  "issuedAt",
];
const id = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
export const ticketTargetId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z][a-z0-9-]{0,63}$/u.test(value);
export const validSerial = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 128 &&
  value === value.trim() &&
  !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
const timestamp = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
export const validTicketText = (
  value: unknown,
  max: number,
  multiline = false,
): value is string =>
  typeof value === "string" &&
  !!value.trim() &&
  value.length <= max &&
  !(
    multiline ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u : /[\p{Cc}\p{Zl}\p{Zp}]/u
  ).test(value);

export type TicketBinding = {
  caseId: string;
  detailId: string;
  requestId: string;
  targetId: string;
  serial: string;
  issuedAt: number;
};
export type TicketDraft = {
  format: "veraflow-ticket-draft";
  version: 1;
  binding: TicketBinding;
  fields: Partial<Record<(typeof ticketFieldKeys)[number], string>>;
};
export type TicketObservation = {
  format: "veraflow-ticket-observation";
  version: 1;
  binding: TicketBinding;
  operationId: string;
  observedAt: number;
  source: "visible-ticket-field";
  salesModel: string;
};

type TicketNote = { id: string; body: string; createdAt: number };
type TicketEmail = {
  id: string;
  to: string;
  subject: string;
  body: string;
  sentAt: number;
};

export type ExistingTicketReadback = {
  format: "veraflow-existing-ticket-readback";
  version: 1;
  observationId: string;
  observedAt: number;
  targetId: string;
  pathId: string;
  ticketNumber: string;
  status: string;
  assignee: string;
  details: { serial: string; salesModel?: string; status: string }[];
  notes?: TicketNote[];
  emails?: TicketEmail[];
  creation?: TicketCreationEvidence;
  lookup?: TicketLookupEvidence;
};

export type TicketLookupRequest = {
  requestId: string;
  caseId: string;
  targetId: string;
  issuedAt: number;
  ticketNumber?: string;
  pathId?: string;
  reuseTab?: boolean;
};

type TicketLookupEvidence = {
  request: TicketLookupRequest;
  list?: { ticketNumber: string; pathId: string; observedAt: number };
};

export const validAccessNumber = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/u.test(value) &&
  value.length <= 64;
const validPathId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/u.test(value);

export function validateTicketLookupRequest(
  value: unknown,
): TicketLookupRequest {
  const request = exchangeObject(value, error, [
    "requestId",
    "caseId",
    "targetId",
    "issuedAt",
    "ticketNumber",
    "pathId",
    "reuseTab",
  ]);
  if (
    !id(request.requestId) ||
    !id(request.caseId) ||
    !ticketTargetId(request.targetId) ||
    !timestamp(request.issuedAt) ||
    (request.ticketNumber !== undefined &&
      !validAccessNumber(request.ticketNumber)) ||
    (request.pathId !== undefined &&
      (!validPathId(request.pathId) || !request.ticketNumber)) ||
    (request.reuseTab !== undefined &&
      (typeof request.reuseTab !== "boolean" ||
        (request.reuseTab && !request.ticketNumber)))
  )
    throw Error(error);
  return request as TicketLookupRequest;
}

export type TicketCreationEvidence = {
  binding: TicketBinding;
  operationId: string;
  notice: { ticketNumber: string; observedAt: number };
  list: { ticketNumber: string; pathId: string; observedAt: number };
};

const unknownFieldValue =
  /^[-–—?\s]+$|^(?:n\/?a|unknown|null|undefined|not found)$/iu;

const observedModel = (value: unknown): value is string =>
  validTicketText(value, 500) &&
  value === value.trim() &&
  !unknownFieldValue.test(value);

export function validateExistingTicketReadback(
  value: unknown,
): ExistingTicketReadback {
  const readback = exchangeObject(value, error, [
    "format",
    "version",
    "observationId",
    "observedAt",
    "targetId",
    "pathId",
    "ticketNumber",
    "status",
    "assignee",
    "details",
    "notes",
    "emails",
    "creation",
    "lookup",
  ]);
  const boundedText = (value: unknown) =>
    validTicketText(value, 128) && value === value.trim();
  if (
    readback.format !== "veraflow-existing-ticket-readback" ||
    readback.version !== 1 ||
    !id(readback.observationId) ||
    !timestamp(readback.observedAt) ||
    !ticketTargetId(readback.targetId) ||
    !validPathId(readback.pathId) ||
    !boundedText(readback.ticketNumber) ||
    !boundedText(readback.status) ||
    !boundedText(readback.assignee) ||
    !Array.isArray(readback.details) ||
    readback.details.length > 100
  )
    throw Error(error);
  const serials = new Set<string>();
  for (const row of readback.details) {
    const detail = exchangeObject(row, error, [
      "serial",
      "salesModel",
      "status",
    ]);
    if (
      !validSerial(detail.serial) ||
      unknownFieldValue.test(detail.serial) ||
      serials.has(detail.serial) ||
      !boundedText(detail.status) ||
      (detail.salesModel !== undefined && !observedModel(detail.salesModel))
    )
      throw Error(error);
    serials.add(detail.serial);
  }
  if (readback.notes !== undefined) {
    if (!Array.isArray(readback.notes) || readback.notes.length > 20)
      throw Error(error);
    const noteIds = new Set<string>();
    for (const entry of readback.notes) {
      const note = exchangeObject(entry, error, ["id", "body", "createdAt"]);
      if (
        !id(note.id) ||
        noteIds.has(note.id) ||
        !validTicketText(note.body, 500, true) ||
        note.body !== note.body.trim() ||
        !timestamp(note.createdAt) ||
        note.createdAt > readback.observedAt
      )
        throw Error(error);
      noteIds.add(note.id);
    }
  }
  if (readback.emails !== undefined) {
    if (!Array.isArray(readback.emails) || readback.emails.length > 10)
      throw Error(error);
    const emailIds = new Set<string>();
    for (const entry of readback.emails) {
      const email = exchangeObject(entry, error, [
        "id",
        "to",
        "subject",
        "body",
        "sentAt",
      ]);
      if (
        !id(email.id) ||
        emailIds.has(email.id) ||
        !validTicketText(email.to, 128) ||
        !/^[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/iu.test(
          email.to,
        ) ||
        !validTicketText(email.subject, 160) ||
        email.subject !== email.subject.trim() ||
        !validTicketText(email.body, 1000, true) ||
        email.body !== email.body.trim() ||
        !timestamp(email.sentAt) ||
        email.sentAt > readback.observedAt
      )
        throw Error(error);
      emailIds.add(email.id);
    }
  }
  if (readback.creation !== undefined) {
    const evidence = exchangeObject(readback.creation, error, [
      "binding",
      "operationId",
      "notice",
      "list",
    ]);
    const binding = readTicketBinding(evidence.binding);
    const notice = exchangeObject(evidence.notice, error, [
      "ticketNumber",
      "observedAt",
    ]);
    const list = exchangeObject(evidence.list, error, [
      "ticketNumber",
      "pathId",
      "observedAt",
    ]);
    if (
      !id(evidence.operationId) ||
      binding.targetId !== readback.targetId ||
      !serials.has(binding.serial) ||
      notice.ticketNumber !== readback.ticketNumber ||
      list.ticketNumber !== readback.ticketNumber ||
      list.pathId !== readback.pathId ||
      !timestamp(notice.observedAt) ||
      !timestamp(list.observedAt) ||
      notice.observedAt < binding.issuedAt ||
      notice.observedAt - binding.issuedAt >= ticketLifetimeMs ||
      list.observedAt < notice.observedAt ||
      readback.observedAt < list.observedAt ||
      readback.observedAt - notice.observedAt >= ticketCreationReviewMs
    )
      throw Error(error);
  }
  if (readback.lookup !== undefined) {
    if (
      readback.creation !== undefined ||
      !validAccessNumber(readback.ticketNumber)
    )
      throw Error(error);
    const lookup = exchangeObject(readback.lookup, error, ["request", "list"]);
    const request = validateTicketLookupRequest(lookup.request);
    if (
      request.targetId !== readback.targetId ||
      readback.observedAt < request.issuedAt ||
      readback.observedAt - request.issuedAt >= ticketLookupLifetimeMs ||
      (request.ticketNumber &&
        request.ticketNumber !== readback.ticketNumber) ||
      (request.pathId && request.pathId !== readback.pathId)
    )
      throw Error(error);
    if (request.ticketNumber && !request.pathId) {
      const list = exchangeObject(lookup.list, error, [
        "ticketNumber",
        "pathId",
        "observedAt",
      ]);
      if (
        list.ticketNumber !== readback.ticketNumber ||
        list.pathId !== readback.pathId ||
        !timestamp(list.observedAt) ||
        list.observedAt < request.issuedAt ||
        list.observedAt > readback.observedAt
      )
        throw Error(error);
    } else if (lookup.list !== undefined) {
      throw Error(error);
    }
  }
  return readback as ExistingTicketReadback;
}

export function readExistingTicketReadback(text: string) {
  return validateExistingTicketReadback(
    readExchangeJSON(text, ticketFileLimit, error),
  );
}

export type ExistingTicketLink = {
  readback: ExistingTicketReadback;
  detailIds: { serial: string; id: string }[];
};

export function validateExistingTicketLink(value: unknown): ExistingTicketLink {
  const link = exchangeObject(value, error, ["readback", "detailIds"]);
  const readback = validateExistingTicketReadback(link.readback);
  if (readback.lookup?.request.reuseTab !== undefined) throw Error(error);
  const serials = new Set(readback.details.map(({ serial }) => serial));
  const ids = new Set<string>();
  if (!Array.isArray(link.detailIds) || link.detailIds.length !== serials.size)
    throw Error(error);
  for (const row of link.detailIds) {
    const detail = exchangeObject(row, error, ["serial", "id"]);
    if (
      !validSerial(detail.serial) ||
      !serials.delete(detail.serial) ||
      !id(detail.id) ||
      ids.has(detail.id)
    )
      throw Error(error);
    ids.add(detail.id);
  }
  return link as ExistingTicketLink;
}

export function readTicketBinding(value: unknown): TicketBinding {
  const binding = exchangeObject(value, error, bindingKeys);
  if (
    !id(binding.caseId) ||
    !id(binding.detailId) ||
    !id(binding.requestId) ||
    !ticketTargetId(binding.targetId) ||
    !validSerial(binding.serial) ||
    !timestamp(binding.issuedAt)
  )
    throw Error(error);
  return binding as TicketBinding;
}

export function sameTicketBinding(a: TicketBinding, b: TicketBinding) {
  return (
    a.caseId === b.caseId &&
    a.detailId === b.detailId &&
    a.requestId === b.requestId &&
    a.targetId === b.targetId &&
    a.serial === b.serial &&
    a.issuedAt === b.issuedAt
  );
}

export function ticketBindingCurrent(binding: TicketBinding, now = Date.now()) {
  return binding.issuedAt <= now && now - binding.issuedAt <= ticketLifetimeMs;
}

export function validateTicketDraft(value: unknown): TicketDraft {
  const draft = exchangeObject(value, error, [
    "format",
    "version",
    "binding",
    "fields",
  ]);
  if (draft.format !== "veraflow-ticket-draft" || draft.version !== 1)
    throw Error(error);
  readTicketBinding(draft.binding);
  const fields = exchangeObject(draft.fields, error, [...ticketFieldKeys]);
  for (const [key, value] of Object.entries(fields)) {
    const multiline = multilineTicketKeys.has(key);
    if (!validTicketText(value, multiline ? 8000 : 500, multiline))
      throw Error(error);
  }
  if (
    Object.hasOwn(fields, "serviceType") !==
    Object.hasOwn(fields, "serviceMode")
  )
    throw Error(error);
  return draft as TicketDraft;
}

export function readTicketDraft(text: string) {
  return validateTicketDraft(readExchangeJSON(text, ticketFileLimit, error));
}

export function validateTicketObservation(value: unknown): TicketObservation {
  const observation = exchangeObject(value, error, [
    "format",
    "version",
    "binding",
    "operationId",
    "observedAt",
    "source",
    "salesModel",
  ]);
  const binding = readTicketBinding(observation.binding);
  if (
    observation.format !== "veraflow-ticket-observation" ||
    observation.version !== 1 ||
    !id(observation.operationId) ||
    !timestamp(observation.observedAt) ||
    !ticketBindingCurrent(binding, observation.observedAt) ||
    observation.source !== "visible-ticket-field" ||
    !observedModel(observation.salesModel)
  )
    throw Error(error);
  return observation as TicketObservation;
}

export function readTicketObservation(text: string) {
  return validateTicketObservation(
    readExchangeJSON(text, ticketFileLimit, error),
  );
}
