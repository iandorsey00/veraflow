import { exchangeObject, readExchangeJSON } from "./exchange-json";

export const ticketFileLimit = 128 * 1024;
export const ticketLifetimeMs = 24 * 60 * 60 * 1000;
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
    !validTicketText(observation.salesModel, 500) ||
    observation.salesModel !== observation.salesModel.trim() ||
    /^[-–—?\s]+$|^(?:n\/?a|unknown|null|undefined|not found)$/iu.test(
      observation.salesModel,
    )
  )
    throw Error(error);
  return observation as TicketObservation;
}

export function readTicketObservation(text: string) {
  return validateTicketObservation(
    readExchangeJSON(text, ticketFileLimit, error),
  );
}
