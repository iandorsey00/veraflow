import { sourceTextLimit, type Evidence } from "./candidates";
import { exchangeObject, readExchangeJSON } from "./exchange-json";

export const profileFileLimit = 64 * 1024;
const richSourceLimit = 1024 * 1024;
const invalidProfile = "invalidSourceProfile";
const tableSelector = 'table, [role="table"], [role="grid"]';
const headingSelector = 'h1, h2, h3, h4, h5, h6, [role="heading"], caption';
const sectionSelector = 'section, article, fieldset, [role="region"]';

type TableSource = {
  kind: "html-table";
  sectionHeading: string;
  requiredHeaders: string[];
  recordKeyColumn: string;
};
type TextSource = {
  kind: "text-records";
  sectionStart: string;
  sectionEnd: string;
  recordStartPrefix: string;
  recordLineCount: number;
};
type TableRule = { column: string; emptyValues?: string[] };
type TextRule = { lineOffset: number };
type Definition =
  | { source: TableSource; fields: Record<string, TableRule> }
  | { source: TextSource; fields: Record<string, TextRule> };
export type SourceProfile = {
  format: "veraflow-source-profile";
  version: 1;
  id: string;
  name: string;
} & Definition;

function string(value: unknown, max = 250): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  )
    throw Error(invalidProfile);
  return value;
}

function identifier(value: unknown) {
  const id = string(value, 120);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) throw Error(invalidProfile);
  return id;
}

function integer(value: unknown, min: number, max: number) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw Error(invalidProfile);
  return value;
}

const object = (value: unknown, keys?: string[]) =>
  exchangeObject(value, invalidProfile, keys);
const normalized = (value: string) =>
  value.trim().replace(/\s+/gu, " ").toLowerCase();

function definition(sourceValue: unknown, fieldValue: unknown): Definition {
  const props = Object.entries(object(fieldValue));
  if (props.length === 0 || props.length > 100) throw Error(invalidProfile);
  const kind = string(object(sourceValue).kind);
  if (kind === "html-table") {
    const { sectionHeading, requiredHeaders, recordKeyColumn } = object(
      sourceValue,
      ["kind", "sectionHeading", "requiredHeaders", "recordKeyColumn"],
    );
    if (
      !Array.isArray(requiredHeaders) ||
      !requiredHeaders.length ||
      requiredHeaders.length > 100
    )
      throw Error(invalidProfile);
    const headers = requiredHeaders.map((header) => string(header));
    const unique = new Set(headers.map(normalized));
    if (unique.size !== headers.length) throw Error(invalidProfile);
    return {
      source: {
        kind,
        sectionHeading: string(sectionHeading),
        requiredHeaders: headers,
        recordKeyColumn: string(recordKeyColumn),
      },
      fields: Object.fromEntries(
        props.map(([key, rule]) => {
          const { column: header, emptyValues } = object(rule, [
            "column",
            "emptyValues",
          ]);
          const column = string(header);
          if (!unique.has(normalized(column))) throw Error(invalidProfile);
          if (emptyValues === undefined) return [identifier(key), { column }];
          if (!Array.isArray(emptyValues)) throw Error(invalidProfile);
          return [
            identifier(key),
            {
              column,
              emptyValues: emptyValues.map((value) => string(value).trim()),
            },
          ];
        }),
      ),
    };
  }
  if (kind === "text-records") {
    const { sectionStart, sectionEnd, recordStartPrefix, recordLineCount } =
      object(sourceValue, [
        "kind",
        "sectionStart",
        "sectionEnd",
        "recordStartPrefix",
        "recordLineCount",
      ]);
    const start = string(sectionStart).trim();
    const end = string(sectionEnd).trim();
    const prefix = string(recordStartPrefix);
    if (start === end || start.startsWith(prefix) || end.startsWith(prefix))
      throw Error(invalidProfile);
    const count = integer(recordLineCount, 1, 1000);
    return {
      source: {
        kind,
        sectionStart: start,
        sectionEnd: end,
        recordStartPrefix: prefix,
        recordLineCount: count,
      },
      fields: Object.fromEntries(
        props.map(([key, rule]) => [
          identifier(key),
          {
            lineOffset: integer(
              object(rule, ["lineOffset"]).lineOffset,
              0,
              count - 1,
            ),
          },
        ]),
      ),
    };
  }
  throw Error("unsupportedSourceProfile");
}

export function validateSourceProfile(value: unknown): SourceProfile {
  const { format, version, id, name, source, fields } = object(value, [
    "format",
    "version",
    "id",
    "name",
    "source",
    "fields",
  ]);
  if (format !== "veraflow-source-profile" || !Number.isInteger(version))
    throw Error(invalidProfile);
  if (version !== 1) throw Error("unsupportedSourceProfile");
  return {
    format,
    version,
    id: identifier(id),
    name: string(name),
    ...definition(source, fields),
  };
}

export function readSourceProfile(text: string) {
  return validateSourceProfile(
    readExchangeJSON(text, profileFileLimit, invalidProfile),
  );
}

export type ProfilePaste = { text: string; html?: string };

export function validProfilePaste({ text, html }: ProfilePaste) {
  return (
    text.length <= sourceTextLimit &&
    !text.includes("\0") &&
    (!html ||
      (html.length <= richSourceLimit &&
        new TextEncoder().encode(html).length <= richSourceLimit))
  );
}
export type ProfileRecord = {
  key?: string;
  line?: number;
  lineCount?: number;
  issue?: "profileRowWidth" | "profileRecordLength";
  cells: Map<string, Evidence>;
};
export type ProfilePreview = {
  section?: string;
  method?: "html" | "tsv" | "text";
  issue?:
    | "profileNoStructure"
    | "profileAmbiguousStructure"
    | "profileNoRecords"
    | "profileAmbiguousColumns";
  records: ProfileRecord[];
};

type Row = {
  cells: string[];
  line?: number;
  header?: boolean;
  unaligned?: boolean;
  spanningRows?: boolean;
};
type Grid = { rows: Row[]; section?: string };

export type ProfileTables = { grids: Grid[]; scoped: boolean };

function headingMatches(value: string, expected: string) {
  const heading = normalized(value);
  const name = normalized(expected);
  return heading === name || heading.replace(/\s*\(\s*\d+\s*\)$/u, "") === name;
}

function cellText(element: Element): string {
  // Nested structures and executable or decorative markup supply no cell text.
  return Array.from(element.childNodes, (child) => {
    if (child.nodeType === 3) return child.nodeValue ?? "";
    if (child.nodeType !== 1) return "";
    const node = child as Element;
    if (
      node.matches(
        `${tableSelector}, script, style, template, noscript, [hidden], [aria-hidden="true"]`,
      )
    )
      return "";
    return node.localName === "br" ? "\n" : cellText(node);
  }).join("");
}

function htmlGrids(html: string, expected: string, doc: Document) {
  // Template contents are inert and stay detached for the whole extraction.
  const template = doc.createElement("template");
  template.innerHTML = html;
  const tables = [...template.content.querySelectorAll(tableSelector)];
  const headings = [
    ...template.content.querySelectorAll(headingSelector),
  ].filter(
    (element) => element.matches("caption") || !element.closest(tableSelector),
  );
  // Clipboard fragments sometimes retain a section label in a plain wrapper.
  const labels = [
    ...template.content.querySelectorAll("div, p, span, strong, b, legend"),
  ].filter(
    (element) =>
      !element.closest(`${tableSelector}, ${headingSelector}`) &&
      !element.querySelector(`${tableSelector}, ${headingSelector}`) &&
      headingMatches(element.textContent ?? "", expected),
  );
  const matchesHeading = (element: Element | null | undefined) =>
    headingMatches(element?.textContent ?? "", expected);
  const scoped = [...headings, ...labels].some(matchesHeading);
  const boundaries = [...headings, ...labels].sort((a, b) =>
    a.compareDocumentPosition(b) & 4 ? -1 : 1,
  );
  boundaries.reverse();
  const grids: Grid[] = [];
  for (const table of tables) {
    const caption = table.querySelector(":scope > caption");
    const section = table.closest(sectionSelector);
    const preceding = boundaries.find(
      (heading) =>
        !heading.matches("caption") &&
        (!heading.closest(sectionSelector) ||
          heading.closest(sectionSelector)!.contains(section ?? table)) &&
        !!(heading.compareDocumentPosition(table) & 4),
    );
    const heading = [caption, preceding]
      .find(matchesHeading)
      ?.textContent?.trim();
    if (scoped && !heading) continue;
    const native = table.localName === "table";
    // ARIA indices and spans can indicate omitted cells. Require a physical row
    // with one cell per column before using its position.
    const rows = (
      native
        ? Array.from((table as HTMLTableElement).rows)
        : Array.from(table.querySelectorAll('[role="row"]')).filter(
            (row) => row.closest(tableSelector) === table,
          )
    ).map((row): Row => {
      const elements = native
        ? Array.from((row as HTMLTableRowElement).cells)
        : Array.from(
            row.querySelectorAll(
              '[role="columnheader"], [role="rowheader"], [role="cell"], [role="gridcell"]',
            ),
          ).filter(
            (cell) =>
              cell.closest('[role="row"]') === row &&
              cell.closest(tableSelector) === table,
          );
      return {
        cells: elements.map(cellText),
        header: native
          ? row.parentElement?.localName === "thead" ||
            (elements.length > 0 &&
              elements.every(
                (cell) =>
                  cell.localName === "th" &&
                  cell.getAttribute("scope") !== "row",
              ))
          : elements.length > 0 &&
            elements.every(
              (cell) => cell.getAttribute("role") === "columnheader",
            ),
        unaligned:
          (row.hasAttribute("aria-colindex") &&
            row.getAttribute("aria-colindex") !== "1") ||
          elements.some((cell, index) => {
            const attributes = [
              "colspan",
              "aria-colspan",
              "rowspan",
              "aria-rowspan",
            ];
            return (
              attributes.some(
                (attribute) =>
                  cell.hasAttribute(attribute) &&
                  cell.getAttribute(attribute) !== "1",
              ) ||
              (cell.hasAttribute("aria-colindex") &&
                cell.getAttribute("aria-colindex") !== String(index + 1))
            );
          }),
        spanningRows: elements.some((cell) =>
          ["rowspan", "aria-rowspan"].some(
            (attribute) =>
              cell.hasAttribute(attribute) &&
              cell.getAttribute(attribute) !== "1",
          ),
        ),
      };
    });
    grids.push({ rows, section: heading });
  }
  return { grids, scoped };
}

function splitLines(text: string) {
  return text.split(/\r\n|\r|\n/u);
}

function textGrid(text: string, expected: string): Grid[] {
  const lines = splitLines(text);
  const sections = lines.flatMap((line, index) =>
    headingMatches(line, expected) ? [index] : [],
  );
  if (sections.length > 1)
    return sections.map((start, index) => grid(start, sections[index + 1]));
  return [grid(sections[0] ?? -1)];

  function grid(start: number, end = lines.length): Grid {
    return {
      section: lines[start]?.trim(),
      rows: lines.slice(start + 1, end).map((line, index) => ({
        cells: line.split("\t"),
        line: start + index + 2,
      })),
    };
  }
}

function tablePreview(
  source: TableSource,
  rules: Record<string, TableRule>,
  grids: Grid[],
  method: "html" | "tsv",
): ProfilePreview | undefined {
  const required = source.requiredHeaders.map(normalized);
  const matches = grids.flatMap(({ rows, section }) => {
    const hasHeader = rows.some((row) => row.header);
    return rows.flatMap((row, index) => {
      const labels = row.cells.map(normalized);
      return (method === "html" || row.cells.length > 1) &&
        (!hasHeader || row.header) &&
        required.every((label) => labels.includes(label))
        ? [{ rows, index, row, labels, section }]
        : [];
    });
  });
  if (!matches.length) return;
  if (matches.length !== 1)
    return { method, issue: "profileAmbiguousStructure", records: [] };
  const { index, row, rows, labels, section } = matches[0];
  const column = (name: string) => {
    const label = normalized(name);
    const first = labels.indexOf(label);
    return first === labels.lastIndexOf(label) ? first : -1;
  };
  const keyColumn = column(source.recordKeyColumn);
  const fields = Object.entries(rules).map(([key, rule]) => ({
    key,
    index: column(rule.column),
    emptyValues: rule.emptyValues,
  }));
  const ambiguousColumns =
    keyColumn < 0 || fields.some(({ index }) => index < 0);
  const spans = rows.some((entry) => entry.spanningRows);
  const records: ProfileRecord[] = [];
  for (const entry of rows.slice(index + 1)) {
    if (entry.header) break;
    if (method === "tsv" && entry.cells.length === 1 && !entry.cells[0].trim())
      break;
    const cells = new Map<string, Evidence>();
    if (
      spans ||
      row.unaligned ||
      entry.unaligned ||
      entry.cells.length !== labels.length
    ) {
      records.push({ line: entry.line, issue: "profileRowWidth", cells });
      // Without physical row boundaries, a wrapped TSV record can continue on
      // any later line. Do not assign any remaining lines to independent rows.
      if (method === "tsv") break;
      continue;
    }
    for (const { key, index, emptyValues } of fields) {
      const quote = entry.cells[index];
      const value = quote?.trim();
      if (value && !emptyValues?.includes(value))
        cells.set(key, { quote, line: entry.line });
    }
    records.push({
      key: entry.cells[keyColumn]?.trim(),
      line: entry.line,
      cells,
    });
  }
  return {
    method,
    section,
    records,
    issue: !records.length
      ? "profileNoRecords"
      : ambiguousColumns
        ? "profileAmbiguousColumns"
        : undefined,
  };
}

function textPreview(
  source: TextSource,
  rules: Record<string, TextRule>,
  text: string,
): ProfilePreview {
  const lines = splitLines(text);
  const starts = lines.flatMap((line, i) =>
    line.trim() === source.sectionStart ? [i] : [],
  );
  const ends = lines.flatMap((line, i) =>
    line.trim() === source.sectionEnd ? [i] : [],
  );
  if (starts.length > 1 || ends.length > 1)
    return { method: "text", issue: "profileAmbiguousStructure", records: [] };
  const [start] = starts;
  const [end] = ends;
  if (start === undefined || end === undefined || start >= end)
    return { method: "text", issue: "profileNoStructure", records: [] };
  const offsets = lines
    .slice(start + 1, end)
    .flatMap((line, i) =>
      line.startsWith(source.recordStartPrefix) ? [start + 1 + i] : [],
    );
  const records = offsets.map((offset, index): ProfileRecord => {
    const lineCount = (offsets[index + 1] ?? end) - offset;
    const cells = new Map<string, Evidence>();
    const record = {
      key: lines[offset].trim(),
      line: offset + 1,
      lineCount,
      cells,
    };
    if (lineCount !== source.recordLineCount)
      return { ...record, issue: "profileRecordLength" };
    for (const [key, { lineOffset }] of Object.entries(rules)) {
      const position = offset + lineOffset;
      const quote = lines[position];
      if (quote.trim()) cells.set(key, { quote, line: position + 1 });
    }
    return record;
  });
  return {
    method: "text",
    section: source.sectionStart,
    records,
    issue: records.length ? undefined : "profileNoRecords",
  };
}

export function previewProfile(
  profile: SourceProfile,
  paste: ProfilePaste,
  doc?: Document,
): ProfilePreview {
  return previewStructuredProfile(
    profile,
    paste,
    doc ? (html, heading) => htmlGrids(html, heading, doc) : undefined,
  );
}

export function previewStructuredProfile(
  profile: SourceProfile,
  paste: ProfilePaste,
  readTables?: (html: string, heading: string) => ProfileTables,
): ProfilePreview {
  if (!validProfilePaste(paste)) throw Error("profilePasteLimit");
  // Source and field rules are validated together at import.
  if (profile.source.kind === "text-records")
    return textPreview(
      profile.source,
      profile.fields as Record<string, TextRule>,
      paste.text,
    );
  const source = profile.source;
  const fields = profile.fields as Record<string, TableRule>;
  const rich = paste.html
    ? readTables?.(paste.html, source.sectionHeading)
    : undefined;
  const html = rich && tablePreview(source, fields, rich.grids, "html");
  if (html) return html;
  const plain = textGrid(paste.text, source.sectionHeading);
  const eligible = rich?.scoped
    ? plain.filter(({ section }) => section !== undefined)
    : plain;
  return (
    tablePreview(source, fields, eligible, "tsv") || {
      issue: "profileNoStructure",
      records: [],
    }
  );
}
