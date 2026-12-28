import { exchangeObject } from "./exchange-json";
import {
  multilineTicketKeys,
  ticketFieldKeys,
  validSerial,
  validTicketText,
  type ExistingTicketReadback,
} from "./ticket-contract";

const invalid = "invalidAppPackage";
export const ticketFixtureTarget = "fixture-native-ticket-v1";
const fixtureTickets = new Map([
  ["fixture-us-0147", "DEMO-TK-0147"],
  ["fixture-ca-0228", "DEMO-TK-0228"],
]);
const createdFixtureTickets = new Map([
  ["fixture-created-k6p8d", "DEMO-TK-7401"],
  ["fixture-created-v3m2q", "DEMO-TK-7402"],
  ["fixture-created-n7h5q", "DEMO-TK-7403"],
]);

export function existingTicketFixtureURL({
  targetId,
  pathId,
  ticketNumber,
  creation,
  lookup,
}: ExistingTicketReadback) {
  if (
    targetId !== ticketFixtureTarget ||
    (fixtureTickets.get(pathId) !== ticketNumber &&
      (!(creation || lookup) ||
        createdFixtureTickets.get(pathId) !== ticketNumber))
  )
    throw Error("existingTicketMismatch");
  return `http://127.0.0.1:4176/service-access/${pathId}`;
}

export function readManagedTicketProfile(value: unknown, fields: Set<string>) {
  const profile = exchangeObject(value, invalid, [
    "target",
    "serialField",
    "salesModelField",
    "serials",
    "writes",
  ]);
  const field = (id: unknown) => {
    if (typeof id !== "string" || !fields.has(id)) throw Error(invalid);
    return id;
  };
  if (
    profile.target !== ticketFixtureTarget ||
    !Array.isArray(profile.serials) ||
    !profile.serials.length ||
    profile.serials.length > 24 ||
    !profile.serials.every(validSerial) ||
    new Set(profile.serials).size !== profile.serials.length ||
    !Array.isArray(profile.writes) ||
    profile.writes.length > ticketFieldKeys.length
  )
    throw Error(invalid);
  const serialField = field(profile.serialField);
  const salesModelField = field(profile.salesModelField);
  if (serialField === salesModelField) throw Error(invalid);
  const seen = new Set<string>();
  const writes = profile.writes.map((entry) => {
    const spec = exchangeObject(entry, invalid, [
      "key",
      "field",
      "constant",
      "fallback",
      "labels",
      "when",
      "required",
    ]);
    const key = spec.key;
    if (
      typeof key !== "string" ||
      !ticketFieldKeys.some((name) => key === name) ||
      seen.has(key) ||
      (spec.field === undefined) === (spec.constant === undefined) ||
      (spec.constant !== undefined &&
        (spec.fallback !== undefined || spec.labels !== undefined)) ||
      (spec.required !== undefined && typeof spec.required !== "boolean")
    )
      throw Error(invalid);
    seen.add(key);
    const literal = (text: unknown) => {
      const multiline = multilineTicketKeys.has(key);
      if (!validTicketText(text, multiline ? 8000 : 500, multiline))
        throw Error(invalid);
      return text;
    };
    const labels =
      spec.labels === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(exchangeObject(spec.labels, invalid)).map(
              ([id, label]) => {
                if (!id || id.length > 128) throw Error(invalid);
                return [id, literal(label)];
              },
            ),
          );
    const condition =
      spec.when === undefined
        ? undefined
        : exchangeObject(spec.when, invalid, ["field", "equals"]);
    if (condition && !validTicketText(condition.equals, 500))
      throw Error(invalid);
    return {
      key,
      field: spec.field === undefined ? undefined : field(spec.field),
      constant:
        spec.constant === undefined ? undefined : literal(spec.constant),
      fallback:
        spec.fallback === undefined ? undefined : literal(spec.fallback),
      labels,
      when: condition
        ? { field: field(condition.field), equals: condition.equals }
        : undefined,
      required: spec.required,
    };
  });
  return {
    target: profile.target,
    serialField,
    salesModelField,
    serials: profile.serials,
    writes,
  };
}
