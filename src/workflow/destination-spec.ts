import { createHash } from "node:crypto";
import { exchangeObject } from "../core/exchange-json";
import { fieldId } from "../core/record-state";

export const invalidDestination = "invalidDestination";
const object = (value: unknown, keys?: string[]) =>
  exchangeObject(value, invalidDestination, keys);
const id = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value);
const string = (value: unknown, limit = 512): value is string =>
  typeof value === "string" &&
  value.length <= limit &&
  !!value.trim() &&
  !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
const css = (value: unknown): value is string =>
  string(value) && !value.includes(">>");

export function destinationUrl(value: unknown) {
  const url = string(value, 2048) ? URL.parse(value) : null;
  return url &&
    url.href === value &&
    !url.username &&
    !url.password &&
    !/[?#]/.test(url.href) &&
    (url.protocol === "https:" ||
      (url.protocol === "http:" && url.hostname === "127.0.0.1"))
    ? url
    : null;
}

type Locator = { by: "css" | "label"; value: string };
export type DestinationField = {
  fieldId: string;
  locator: Locator;
  action: "fill" | "select" | "radio" | "checkbox";
  valueMap?: Record<string, string>;
  when?: { fieldId: string; equals: string };
  optional?: true;
  dynamic?: true;
  onInapplicable?: "empty" | "clear";
};
export type DestinationConfig = {
  format: "veraflow-destination";
  version: 1;
  id: string;
  revision: string;
  name: string;
  url: string;
  identity: { title: string; selector: string };
  ready?: string;
  fields: DestinationField[];
  timeouts: { fieldMs: number; runMs: number };
  policy: {
    readback: "required";
    submission: "manual";
    navigation: "exact";
    sideEffects: "authorization-required";
  };
};
export type LegacyDestination = {
  adapter: string;
  id: string;
  fields: Record<string, string>;
  pages: string[];
  config?: never;
};
export type ConfiguredDestination = {
  adapter: "playwright-form";
  config: DestinationConfig;
  fingerprint: string;
};
export type WorkflowDestinationSpec = LegacyDestination | ConfiguredDestination;

// Keep the established CLI/runtime error code while giving authoring the location.
export class DestinationSchemaError extends Error {
  constructor(
    readonly property: string,
    readonly field?: string,
  ) {
    super(invalidDestination);
  }
}

export function validateDestinationConfig(value: unknown): DestinationConfig {
  const raw = object(value, [
    "format",
    "version",
    "id",
    "revision",
    "name",
    "url",
    "identity",
    "ready",
    "fields",
    "timeouts",
    "policy",
  ]);
  const identity = object(raw.identity, ["title", "selector"]);
  const timeouts = object(raw.timeouts, ["fieldMs", "runMs"]);
  const policy = object(raw.policy, [
    "readback",
    "submission",
    "navigation",
    "sideEffects",
  ]);
  const requireProperty = (
    valid: unknown,
    property: string,
    field?: string,
  ) => {
    if (!valid) throw new DestinationSchemaError(property, field);
  };
  requireProperty(
    raw.format === "veraflow-destination" && raw.version === 1,
    "format/version",
  );
  requireProperty(id(raw.id), "id");
  requireProperty(id(raw.revision), "revision");
  requireProperty(string(raw.name, 250), "name");
  requireProperty(destinationUrl(raw.url), "url");
  requireProperty(string(identity.title), "identity.title");
  requireProperty(css(identity.selector), "identity.selector");
  requireProperty(raw.ready === undefined || css(raw.ready), "ready");
  requireProperty(
    Number.isInteger(timeouts.fieldMs) &&
      Number(timeouts.fieldMs) >= 100 &&
      Number(timeouts.fieldMs) <= 10000,
    "timeouts.fieldMs",
  );
  requireProperty(
    Number.isInteger(timeouts.runMs) &&
      Number(timeouts.runMs) >= Number(timeouts.fieldMs) &&
      Number(timeouts.runMs) <= 120000,
    "timeouts.runMs",
  );
  requireProperty(
    policy.readback === "required" &&
      policy.submission === "manual" &&
      policy.navigation === "exact" &&
      policy.sideEffects === "authorization-required",
    "policy",
  );
  if (
    !Array.isArray(raw.fields) ||
    !raw.fields.length ||
    raw.fields.length > 100
  )
    throw new DestinationSchemaError("fields");
  const prior = new Set<string>();
  const controllers = new Set<string>();
  for (const item of raw.fields) {
    const row = object(item, [
      "fieldId",
      "locator",
      "action",
      "valueMap",
      "when",
      "optional",
      "dynamic",
      "onInapplicable",
    ]);
    const field = row.fieldId;
    if (!fieldId(field)) throw new DestinationSchemaError("fieldId");
    requireProperty(!prior.has(field), "fieldId", field);
    const locator = object(row.locator, ["by", "value"]);
    requireProperty(
      locator.by === "css"
        ? css(locator.value)
        : locator.by === "label" && string(locator.value),
      "locator",
      field,
    );
    requireProperty(
      typeof row.action === "string" &&
        ["fill", "select", "radio", "checkbox"].includes(row.action),
      "action",
      field,
    );
    requireProperty(
      row.optional === undefined || row.optional === true,
      "optional",
      field,
    );
    requireProperty(
      row.dynamic === undefined || (row.dynamic === true && prior.size > 0),
      "dynamic",
      field,
    );
    requireProperty(
      row.onInapplicable === undefined ||
        ((row.when || row.optional) &&
          (row.onInapplicable === "empty" ||
            (row.onInapplicable === "clear" &&
              ["fill", "checkbox"].includes(String(row.action))))),
      "onInapplicable",
      field,
    );
    requireProperty(
      !(row.when || row.optional) || locator.by === "css",
      "locator",
      field,
    );
    if (row.when !== undefined) {
      const rule = object(row.when, ["fieldId", "equals"]);
      requireProperty(
        fieldId(rule.fieldId) && controllers.has(rule.fieldId),
        "when.fieldId",
        field,
      );
      requireProperty(string(rule.equals, 4096), "when.equals", field);
    }
    if (row.valueMap !== undefined) {
      let entries;
      try {
        entries = Object.entries(object(row.valueMap));
      } catch {
        throw new DestinationSchemaError("valueMap", field);
      }
      if (
        !entries.length ||
        entries.length > 100 ||
        entries.some(
          ([key, value]) =>
            !string(key, 4096) ||
            !string(value, 4096) ||
            (row.action === "checkbox" &&
              value !== "true" &&
              value !== "false"),
        )
      )
        throw new DestinationSchemaError("valueMap", field);
    }
    prior.add(field);
    if (!row.when && !row.optional) controllers.add(field);
  }
  return raw as DestinationConfig;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
  );
}

export function pinDestination(value: unknown): ConfiguredDestination {
  const config = validateDestinationConfig(value);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(canonical(config)))
    .digest("hex");
  return { adapter: "playwright-form", config, fingerprint };
}

export function verifyDestinationPin(destination: ConfiguredDestination) {
  if (
    pinDestination(destination.config).fingerprint !== destination.fingerprint
  )
    throw Error("destinationPinMismatch");
}

export function destinationInfo(destination: ConfiguredDestination) {
  return {
    id: destination.config.id,
    revision: destination.config.revision,
    name: destination.config.name,
    url: destination.config.url,
    fingerprint: destination.fingerprint,
  };
}

export function destinationSources(destination: WorkflowDestinationSpec) {
  return destination.config
    ? destination.config.fields.map(({ fieldId }) => fieldId)
    : Object.values(destination.fields);
}

export type DestinationOperation = {
  field: string;
  plan: "fill" | "clear" | "skip";
  attempted?: true;
  applied?: true;
  checked?: true;
  result?: "matched" | "mismatched" | "failed" | "uncertain";
};
export type DestinationProgress = DestinationOperation[] | DestinationOperation;

export function planDestination(
  config: DestinationConfig,
  fields: Record<string, string | null>,
) {
  return config.fields.map((field) => {
    if (
      field.when &&
      (!Object.hasOwn(fields, field.when.fieldId) ||
        fields[field.when.fieldId] === null)
    )
      throw Error("destinationMissingInput");
    const matches =
      !field.when || fields[field.when.fieldId] === field.when.equals;
    const present =
      Object.hasOwn(fields, field.fieldId) && fields[field.fieldId] !== null;
    if (!matches || (!present && field.optional))
      return {
        field,
        plan:
          field.onInapplicable === "clear"
            ? ("clear" as const)
            : ("skip" as const),
      };
    if (!present) throw Error("destinationMissingInput");
    const value = fields[field.fieldId]!;
    const mapped = field.valueMap
      ? Object.hasOwn(field.valueMap, value)
        ? field.valueMap[value]
        : undefined
      : value;
    if (
      typeof mapped !== "string" ||
      (field.action === "checkbox" && mapped !== "true" && mapped !== "false")
    )
      throw Error("destinationMappingMissing");
    return { field, plan: "fill" as const, value: mapped };
  });
}
