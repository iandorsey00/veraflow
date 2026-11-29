import { createHash } from "node:crypto";
import { exchangeObject } from "../core/exchange-json";
import { fieldId } from "../core/record-state";

export const pdfFormat = "veraflow-pdf-destination";
export const pdfFileLimit = 4 * 1024 * 1024;
const invalid = "invalidPdfDestination";
const object = (value: unknown, keys?: string[]) =>
  exchangeObject(value, invalid, keys);
const hash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const key = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value);
const label = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= 250 &&
  !!value.trim() &&
  !/\p{Cc}/u.test(value);
export const pdfDigest = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

export type PdfMapping = {
  fieldId: string;
  target: string;
  choices?: Record<string, string>;
};
type PdfIdentity = {
  format: typeof pdfFormat;
  id: string;
  revision: string;
  name: string;
  template: string;
  font?: string;
};

export const pdfPlacementScale = 10000;
export type PdfPlacementBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type PdfPlacement = Pick<PdfMapping, "fieldId" | "target"> & {
  page: number;
  box: PdfPlacementBox;
} & (
    | { kind: "mark"; equals: string }
    | {
        kind: "text" | "multiline";
        fontSize: number;
        align: "left" | "center" | "right";
        wrap: boolean;
        fit: "reject" | "shrink";
      }
  );

export type AcroFormConfig = PdfIdentity & { version: 1; fields: PdfMapping[] };
export type VisualPdfConfig = PdfIdentity & {
  version: 2;
  fields: PdfPlacement[];
};
export type PdfConfig = AcroFormConfig | VisualPdfConfig;
export type PdfDestination = {
  fingerprint: string;
  config?: never;
} & (
  | { adapter: "acroform"; pdf: AcroFormConfig }
  | { adapter: "pdf-overlay"; pdf: VisualPdfConfig }
);

function placement(value: unknown): PdfPlacement {
  const raw = object(value);
  const common = ["fieldId", "target", "page", "box", "kind"];
  object(
    value,
    raw.kind === "mark"
      ? [...common, "equals"]
      : [...common, "fontSize", "align", "wrap", "fit"],
  );
  const box = object(raw.box, ["x", "y", "width", "height"]);
  const { x, y, width, height } = box;
  const coordinate = (n: unknown): n is number =>
    typeof n === "number" &&
    Number.isSafeInteger(n) &&
    n >= 0 &&
    n <= pdfPlacementScale;
  if (
    !fieldId(raw.fieldId) ||
    !key(raw.target) ||
    typeof raw.page !== "number" ||
    !Number.isSafeInteger(raw.page) ||
    raw.page < 1 ||
    raw.page > 100 ||
    !coordinate(x) ||
    !coordinate(y) ||
    !coordinate(width) ||
    !coordinate(height) ||
    width < 10 ||
    height < 10 ||
    x + width > pdfPlacementScale ||
    y + height > pdfPlacementScale
  )
    throw Error("pdfPlacementInvalid");
  const location = {
    fieldId: raw.fieldId,
    target: raw.target,
    page: raw.page,
    box: { x, y, width, height },
  };
  if (raw.kind === "mark") {
    if (!label(raw.equals)) throw Error("pdfChoiceMapping");
    return { ...location, kind: "mark", equals: raw.equals };
  }
  const {
    kind,
    fontSize = 12,
    align = "left",
    wrap = kind === "multiline",
    fit = "reject",
  } = raw;
  if (
    (kind !== "text" && kind !== "multiline") ||
    typeof fontSize !== "number" ||
    !Number.isFinite(fontSize) ||
    fontSize < 6 ||
    fontSize > 72 ||
    (align !== "left" && align !== "center" && align !== "right") ||
    typeof wrap !== "boolean" ||
    (kind === "text" && wrap) ||
    (fit !== "reject" && fit !== "shrink")
  )
    throw Error("pdfPlacementInvalid");
  return { ...location, kind, fontSize, align, wrap, fit };
}

export function pinPdf(value: unknown): PdfDestination {
  const raw = object(value, [
    "format",
    "version",
    "id",
    "revision",
    "name",
    "template",
    "font",
    "fields",
  ]);
  if (
    raw.format !== pdfFormat ||
    (raw.version !== 1 && raw.version !== 2) ||
    !key(raw.id) ||
    !key(raw.revision) ||
    !label(raw.name) ||
    !hash(raw.template) ||
    (raw.font !== undefined && !hash(raw.font)) ||
    !Array.isArray(raw.fields) ||
    !raw.fields.length ||
    raw.fields.length > 100
  )
    throw Error(invalid);
  const identity: PdfIdentity = {
    format: pdfFormat,
    id: raw.id,
    revision: raw.revision,
    name: raw.name,
    template: raw.template,
    ...(raw.font === undefined ? {} : { font: raw.font }),
  };
  if (raw.version === 2) {
    const fields = raw.fields.map(placement);
    if (new Set(fields.map(({ target }) => target)).size !== fields.length)
      throw Error("pdfPlacementInvalid");
    const pdf: VisualPdfConfig = { ...identity, version: 2, fields };
    return {
      adapter: "pdf-overlay",
      pdf,
      fingerprint: pdfDigest(JSON.stringify(pdf)),
    };
  }
  const targets = new Set<string>();
  const fields = raw.fields.map((value): PdfMapping => {
    const {
      fieldId: source,
      target,
      choices,
    } = object(value, ["fieldId", "target", "choices"]);
    if (!fieldId(source) || !label(target) || targets.has(target))
      throw Error(invalid);
    targets.add(target);
    const mapping: PdfMapping = { fieldId: source, target };
    if (choices !== undefined) {
      const entries = Object.entries(object(choices));
      if (!entries.length) throw Error("pdfChoiceMapping");
      if (
        entries.length > 100 ||
        entries.some(([key, value]) => !label(key) || !label(value))
      )
        throw Error(invalid);
      mapping.choices = Object.fromEntries(
        entries.sort(([a], [b]) => (a < b ? -1 : a === b ? 0 : 1)),
      ) as Record<string, string>;
    }
    return mapping;
  });
  const pdf: AcroFormConfig = {
    format: pdfFormat,
    version: 1,
    id: raw.id,
    revision: raw.revision,
    name: raw.name,
    template: raw.template,
    ...(raw.font === undefined ? {} : { font: raw.font }),
    fields,
  };
  return {
    adapter: "acroform",
    pdf,
    fingerprint: pdfDigest(JSON.stringify(pdf)),
  };
}
