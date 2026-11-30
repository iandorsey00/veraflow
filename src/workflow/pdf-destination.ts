import {
  checkOverlay,
  drawPlacement,
  visualPage,
  type OverlayProof,
} from "./pdf-overlay";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, unlink } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  EncryptedPDFError,
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFField,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFRawStream,
  PDFSignature,
  PDFStream,
  PDFString,
  PDFTextField,
  StandardFonts,
  TextAlignment,
  layoutMultilineText,
  layoutSinglelineText,
  type PDFFont,
} from "pdf-lib";
import {
  pdfDigest,
  pdfFileLimit,
  type PdfConfig,
  type PdfDestination,
} from "./pdf-destination-spec";
import {
  verifyDestinationPin,
  type DestinationProgress,
} from "./destination-spec";
import type { Attempt, Claim, Outcome } from "./engine";

const name = PDFName.of;
const passiveKeys = new Set([
  "AA",
  "A",
  "OpenAction",
  "JS",
  "JavaScript",
  "EmbeddedFiles",
  "EF",
  "RichMedia",
  "RichMediaContent",
  "Collection",
]);
const externalStreamKeys = ["F", "FFilter", "FDecodeParms"];

type PdfControl = {
  name: string;
  label: string;
  kind:
    | "text"
    | "multiline"
    | "checkbox"
    | "radio"
    | "dropdown"
    | "list"
    | "unsupported";
  choices?: { id: string; label: string }[];
};

function choices(field: PDFDropdown | PDFOptionList) {
  return field.acroField.getOptions().map(({ value, display }) => ({
    id: value.decodeText(),
    label: (display ?? value).decodeText(),
  }));
}

function control(field: PDFField): PdfControl {
  const fieldName = field.getName();
  const tooltip = field.acroField.dict.lookupMaybe(
    name("TU"),
    PDFString,
    PDFHexString,
  );
  const entry: PdfControl = {
    name: fieldName,
    label: tooltip?.decodeText() || fieldName,
    kind: "unsupported",
  };
  const widgets = field.acroField.getWidgets();
  if (
    field.isReadOnly() ||
    !widgets.length ||
    widgets.some(
      (widget) => widget.hasFlag(1) || widget.hasFlag(2) || widget.hasFlag(32),
    )
  )
    return entry;
  if (
    field instanceof PDFTextField &&
    !field.isPassword() &&
    !field.isFileSelector() &&
    !field.isRichFormatted() &&
    !field.isCombed()
  )
    entry.kind = field.isMultiline() ? "multiline" : "text";
  if (
    field instanceof PDFCheckBox &&
    widgets[0].getOnValue() &&
    widgets.every((widget) => widget.getOnValue() === widgets[0].getOnValue())
  ) {
    entry.kind = "checkbox";
    entry.choices = [
      { id: "true", label: "On" },
      { id: "false", label: "Off" },
    ];
  }
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    if (field.isMultiselect()) return entry;
    entry.kind = field instanceof PDFDropdown ? "dropdown" : "list";
    entry.choices = choices(field);
  }
  if (field instanceof PDFRadioGroup) {
    const on = widgets.map((widget) => widget.getOnValue());
    if (on.some((value) => !value) || new Set(on).size !== widgets.length)
      return entry;
    entry.kind = "radio";
    entry.choices = field
      .getOptions()
      .map((option) => ({ id: option, label: option }));
    if (entry.choices.length !== widgets.length)
      return { ...entry, kind: "unsupported", choices: undefined };
  }
  if (
    entry.choices &&
    (!entry.choices.length ||
      entry.choices.length > 100 ||
      new Set(entry.choices.map(({ id }) => id)).size !==
        entry.choices.length ||
      new Set(entry.choices.map(({ label }) => label)).size !==
        entry.choices.length ||
      entry.choices.some(
        ({ id, label }) =>
          !id.trim() ||
          id.length > 250 ||
          !label.trim() ||
          /\p{Cc}/u.test(id + label),
      ))
  )
    return { ...entry, kind: "unsupported", choices: undefined };
  return entry;
}

async function passivePdf(bytes: Uint8Array) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
  } catch (error) {
    throw Error(
      error instanceof EncryptedPDFError ? "pdfProtected" : "pdfInvalid",
    );
  }
  try {
    const tree = doc.catalog.lookupMaybe(name("AcroForm"), PDFDict);
    if (tree?.has(name("XFA"))) throw Error("pdfXfa");
    if (
      doc.catalog.has(name("Perms")) ||
      ((tree?.lookupMaybe(name("SigFlags"), PDFNumber)?.asNumber() ?? 0) &
        2) !==
        0
    )
      throw Error("pdfSigned");

    // Inspect nested direct objects as well as indirect dictionaries and streams.
    // The resulting file remains interactive, so reject active content in the template.
    const visited = new Set<object>();
    const pending = doc.context
      .enumerateIndirectObjects()
      .map(([, value]) => value);
    while (pending.length) {
      const value = pending.pop()!;
      if (visited.has(value)) continue;
      visited.add(value);
      if (value instanceof PDFRawStream) {
        if (externalStreamKeys.some((key) => value.dict.has(name(key))))
          throw Error("pdfActiveContent");
        pending.push(value.dict);
      }
      if (value instanceof PDFArray) pending.push(...value.asArray());
      if (!(value instanceof PDFDict)) continue;
      const type = value.get(name("Type"));
      const subtype = value.get(name("Subtype"));
      if (
        ["Movie", "Sound", "3D", "Screen", "FileAttachment", "RichMedia"].some(
          (kind) => subtype === name(kind),
        ) ||
        (type === name("XObject") && value.has(name("Ref")))
      )
        throw Error("pdfActiveContent");
      if (type === name("Sig") || value.has(name("ByteRange")))
        throw Error("pdfSigned");
      for (const key of value.keys()) {
        // /A under a structure element denotes accessibility attributes.
        if (
          passiveKeys.has(key.decodeText()) &&
          !(key === name("A") && type === name("StructElem"))
        )
          throw Error("pdfActiveContent");
        pending.push(value.get(key)!);
      }
    }

    return doc;
  } catch (error) {
    if (error instanceof Error && /^pdf[A-Z]\w+$/.test(error.message))
      throw error;
    throw Error("pdfInvalid");
  }
}

async function inspect(bytes: Uint8Array) {
  const doc = await passivePdf(bytes);
  try {
    if (!doc.catalog.has(name("AcroForm"))) throw Error("pdfNoForm");
    const form = doc.getForm();
    const fields = form.getFields();
    if (!fields.length) throw Error("pdfNoForm");
    if (fields.length > 500) throw Error("pdfLimit");
    const expected = new Set<PDFDict>();
    const fieldNames = new Set<string>();
    for (const field of fields) {
      if (field instanceof PDFSignature && field.acroField.dict.has(name("V")))
        throw Error("pdfSigned");
      const id = field.getName();
      if (!id || id.length > 250 || /\p{Cc}/u.test(id) || fieldNames.has(id))
        throw Error("pdfAmbiguous");
      fieldNames.add(id);
      for (const widget of field.acroField.getWidgets()) {
        if (
          expected.has(widget.dict) ||
          (widget.dict !== field.acroField.dict &&
            (widget.dict.has(name("V")) ||
              widget.dict.lookupMaybe(name("Parent"), PDFDict) !==
                field.acroField.dict))
        )
          throw Error("pdfAmbiguous");
        expected.add(widget.dict);
      }
    }
    for (const page of doc.getPages()) {
      const annotations = page.node.Annots();
      if (!annotations) continue;
      for (let index = 0; index < annotations.size(); index++) {
        const widget = annotations.lookupMaybe(index, PDFDict);
        if (
          widget?.get(name("Subtype")) === name("Widget") &&
          !expected.delete(widget)
        )
          throw Error("pdfAmbiguous");
      }
    }
    if (expected.size) throw Error("pdfAmbiguous");
    return {
      doc,
      form,
      fields: new Map(fields.map((f) => [f.getName(), f])),
      controls: fields.map(control),
    };
  } catch (error) {
    if (error instanceof Error && /^pdf[A-Z]\w+$/.test(error.message))
      throw error;
    throw Error("pdfInvalid");
  }
}

async function readBounded(path: string, limit: number) {
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw Error("pdfLimit");
    const data = await file.readFile();
    if (data.length > limit) throw Error("pdfLimit");
    return data;
  } finally {
    await file.close();
  }
}

// A completed temp file becomes visible through an atomic no-replace link.
async function publish(
  folder: string,
  filename: string,
  bytes: Uint8Array,
  beforeLink?: () => Promise<void>,
) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temp = join(folder, "." + crypto.randomUUID() + ".tmp");
  const file = await open(temp, "wx", 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    await beforeLink?.();
    await link(temp, join(folder, filename));
  } finally {
    await unlink(temp).catch(() => {});
  }
}

const assetFolder = (folder: string) => join(folder, "pdf-assets");
const outputFolder = (folder: string) => join(folder, "pdf-output");
const outputName = (id: string) => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("pdfOutputUnavailable");
  return id + ".pdf";
};

async function asset(folder: string, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error("pdfTemplateChanged");
  const data = await readBounded(
    join(assetFolder(folder), digest),
    pdfFileLimit,
  ).catch(() => {
    throw Error("pdfTemplateChanged");
  });
  if (pdfDigest(data) !== digest) throw Error("pdfTemplateChanged");
  return data;
}

async function storeAsset(folder: string, data: Uint8Array) {
  const digest = pdfDigest(data);
  try {
    await publish(assetFolder(folder), digest, data);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST")
      throw Error("pdfStorageFailed");
    await asset(folder, digest);
  }
  return digest;
}

async function inspectVisualPdf(bytes: Uint8Array) {
  const doc = await passivePdf(bytes);
  const pages = doc.getPages();
  if (!pages.length || pages.length > 100) throw Error("pdfPageGeometry");
  // AcroForms belong in the fillable-PDF adapter. An orphan widget is not a
  // safe visual overlay target either, since it could obscure a placement.
  if (
    (doc.catalog.has(name("AcroForm")) && doc.getForm().getFields().length) ||
    pages.some((page) =>
      page.node
        .Annots()
        ?.asArray()
        .some(
          (item) =>
            doc.context.lookupMaybe(item, PDFDict)?.get(name("Subtype")) ===
            name("Widget"),
        ),
    )
  )
    throw Error("pdfVisualNeedsFlat");
  return { doc, pages: pages.map(visualPage) };
}

export async function storePdfTemplate(
  folder: string,
  bytes: Uint8Array,
  visual = false,
) {
  if (!bytes.length || bytes.length > pdfFileLimit) throw Error("pdfLimit");
  if (visual) {
    const { pages } = await inspectVisualPdf(bytes);
    return { template: await storeAsset(folder, bytes), pages, controls: [] };
  }
  const { controls } = await inspect(bytes);
  if (!controls.some(({ kind }) => kind !== "unsupported"))
    throw Error("pdfNoSupportedFields");
  return { template: await storeAsset(folder, bytes), controls };
}

export async function visualPdfTemplate(folder: string, digest: string) {
  const bytes = await asset(folder, digest);
  await inspectVisualPdf(bytes);
  return bytes;
}

export async function storePdfFont(folder: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > pdfFileLimit) throw Error("pdfLimit");
  // Restrict optional fonts to individual TrueType/OpenType faces.
  const magic = Buffer.from(bytes.subarray(0, 4)).toString("hex");
  if (!["00010000", "4f54544f"].includes(magic)) throw Error("pdfFontInvalid");
  await appearanceFont(await PDFDocument.create(), bytes);
  return { font: await storeAsset(folder, bytes) };
}

async function appearanceFont(doc: PDFDocument, font?: Uint8Array) {
  try {
    if (!font) return doc.embedFont(StandardFonts.Helvetica);
    doc.registerFontkit(fontkit);
    return await doc.embedFont(font, { subset: true });
  } catch {
    throw Error("pdfFontInvalid");
  }
}

export async function validatePdf(folder: string, destination: PdfDestination) {
  verifyDestinationPin(destination);
  const bytes = await asset(folder, destination.pdf.template);
  const fontBytes = destination.pdf.font
    ? await asset(folder, destination.pdf.font)
    : undefined;
  if (destination.adapter === "pdf-overlay") {
    const result = await inspectVisualPdf(bytes);
    if (destination.pdf.fields.some(({ page }) => page > result.pages.length))
      throw Error("pdfPlacementInvalid");
    return {
      ...result,
      font: await appearanceFont(result.doc, fontBytes),
      controls: [],
      version: 2 as const,
    };
  }
  const { pdf } = destination;
  const result = await inspect(bytes);
  const controls = new Map(result.controls.map((item) => [item.name, item]));
  for (const { target, choices } of pdf.fields) {
    const spec = controls.get(target);
    if (!spec || spec.kind === "unsupported")
      throw Error("pdfUnsupportedField");
    if (
      spec.choices
        ? !choices ||
          Object.values(choices).some(
            (value) => !spec.choices!.some(({ id }) => id === value),
          )
        : choices !== undefined
    )
      throw Error("pdfChoiceMapping");
  }
  return {
    ...result,
    font: await appearanceFont(result.doc, fontBytes),
    version: 1 as const,
  };
}

export async function storedPdfSetup(folder: string, config: PdfConfig) {
  const bytes = await asset(folder, config.template);
  if (config.version === 2)
    return { controls: [], pages: (await inspectVisualPdf(bytes)).pages };
  return { controls: (await inspect(bytes)).controls };
}

function fontText(covered: Set<number>, value: string) {
  if (
    [...value].some(
      (char) => char !== "\n" && !covered.has(char.codePointAt(0)!),
    )
  )
    throw Error("pdfUnsupportedText");
}

function fit(field: PDFField, text: string, font: PDFFont) {
  fontText(new Set(font.getCharacterSet()), text);
  for (const widget of field.acroField.getWidgets()) {
    const rect = widget.getRectangle();
    const margin = 2 * ((widget.getBorderStyle()?.getWidth() ?? 0) + 1);
    const rotated =
      (widget.getAppearanceCharacteristics()?.getRotation() ?? 0) % 180 !== 0;
    const width = (rotated ? rect.height : rect.width) - margin;
    const height = (rotated ? rect.width : rect.height) - margin;
    if (width <= 0 || height <= 0) throw Error("pdfTextOverflow");
    const bounds = { x: 0, y: 0, width, height };
    const da =
      widget.getDefaultAppearance() ||
      field.acroField.getDefaultAppearance() ||
      "";
    const fontSize = Number(da.match(/([\d.]+)\s+Tf/)?.[1]) || undefined;
    const options = { font, bounds, fontSize, alignment: TextAlignment.Left };
    const multi =
      field instanceof PDFOptionList ||
      (field instanceof PDFTextField && field.isMultiline());
    const layout = multi
      ? layoutMultilineText(text, options)
      : layoutSinglelineText(text, options);
    if (
      multi && "lines" in layout
        ? layout.lines.some((line) => line.width > width) ||
          layout.lines.length * layout.lineHeight > height ||
          (field instanceof PDFOptionList &&
            layout.lines.length !== text.split("\n").length)
        : layout.bounds.width > width || layout.bounds.height > height
    )
      throw Error("pdfTextOverflow");
  }
}

function fill(field: PDFField, value: string, font: PDFFont) {
  if (field instanceof PDFTextField) {
    if (
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value.replaceAll("\n", "")) ||
      (!field.isMultiline() && value.includes("\n"))
    )
      throw Error("pdfUnsupportedText");
    if (value.length > (field.getMaxLength() ?? Infinity))
      throw Error("pdfTextOverflow");
    if (value) fit(field, value, font);
    field.setText(value);
    field.updateAppearances(font);
  } else if (field instanceof PDFCheckBox) {
    if (value === "true") field.check();
    else field.uncheck();
    field.updateAppearances();
  } else if (field instanceof PDFRadioGroup) {
    field.select(value);
    field.updateAppearances();
  } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    const options = choices(field);
    const index = options.findIndex(({ id }) => id === value);
    const display = options[index].label;
    if (field instanceof PDFDropdown) fit(field, display, font);
    else fit(field, options.map(({ label }) => label).join("\n"), font);
    // Appearance providers use display strings. Restore the canonical export
    // value and selection index after painting the label.
    const { dict } = field.acroField;
    dict.set(name("V"), PDFHexString.fromText(display));
    field.updateAppearances(font);
    dict.set(name("V"), PDFHexString.fromText(value));
    dict.set(name("I"), field.doc.context.obj([index]));
  }
}

function readField(field: PDFField) {
  if (field instanceof PDFTextField) return field.getText() ?? "";
  if (field instanceof PDFCheckBox) return String(field.isChecked());
  if (field instanceof PDFRadioGroup) return field.getSelected();
  if (field instanceof PDFDropdown || field instanceof PDFOptionList)
    return field.getSelected().length === 1
      ? field.getSelected()[0]
      : undefined;
}

function hasAppearance(field: PDFField) {
  return (
    field.acroField.getWidgets().every((widget) => {
      if (!widget.AP()?.has(name("N"))) return false;
      const normal = widget.getNormalAppearance();
      if (normal instanceof PDFDict) {
        const state = widget.getAppearanceState();
        const stream = state && normal.lookupMaybe(state, PDFStream);
        const current = field.acroField.dict.get(name("V"));
        const expected =
          widget.getOnValue() === current ? current : name("Off");
        return state === expected && !!stream?.getContentsSize();
      }
      return !!field.doc.context
        .lookupMaybe(normal, PDFStream)
        ?.getContentsSize();
    }) &&
    (!(field instanceof PDFCheckBox || field instanceof PDFRadioGroup) ||
      field.acroField.getValue() === name("Off") ||
      field.acroField
        .getWidgets()
        .some(
          (widget) =>
            widget.getAppearanceState() === field.acroField.getValue(),
        ))
  );
}

type PdfReport = NonNullable<Attempt["report"]>;
type LoadedPdf = Awaited<ReturnType<typeof validatePdf>>;

function newReport(destination: PdfDestination, loaded: LoadedPdf): PdfReport {
  const targets = new Set(destination.pdf.fields.map(({ target }) => target));
  return {
    checked: [],
    mismatches: [],
    pdf: {
      output: "",
      digest: "",
      attempted: [],
      ...(loaded.version === 2
        ? {
            evaluated: [],
            placements: destination.pdf.fields.flatMap((row) =>
              "page" in row
                ? [
                    {
                      target: row.target,
                      field: row.fieldId,
                      page: row.page,
                      ...(row.kind === "mark" ? { equals: row.equals } : {}),
                    },
                  ]
                : [],
            ),
          }
        : {}),
      populated: [],
      skipped: loaded.controls
        .filter(({ name }) => !targets.has(name))
        .map(({ name }) => name),
      unsupported: loaded.controls
        .filter(({ kind }) => kind === "unsupported")
        .map(({ name }) => name),
    },
  };
}

async function renderPdf(
  destination: PdfDestination,
  loaded: LoadedPdf,
  values: Record<string, unknown>,
  report: PdfReport,
  beforeField: (id: string) => void,
) {
  const { doc, font } = loaded;
  const pdf = report.pdf!;
  const expected = new Map<string, string>();
  const proofs = new Map<string, OverlayProof>();
  const covered = new Set(font.getCharacterSet());
  const pages = loaded.version === 2 ? doc.getPages() : [];
  for (const mapping of destination.pdf.fields) {
    const { fieldId, target } = mapping;
    beforeField(target);
    pdf.evaluated?.push(target);
    const value = Object.hasOwn(values, fieldId) ? values[fieldId] : undefined;
    if (typeof value !== "string") throw Error("destinationMissingInput");
    if ("kind" in mapping) {
      if (mapping.kind === "mark" && value !== mapping.equals) {
        pdf.skipped.push(target);
        continue;
      }
      pdf.attempted.push(target);
      const proof = drawPlacement(
        pages[mapping.page - 1],
        mapping,
        value,
        font,
        (text) => fontText(covered, text),
      );
      if (!proof) throw Error("pdfGenerationFailed");
      proofs.set(target, proof);
    } else if (loaded.version === 1) {
      const mapped = mapping.choices
        ? Object.hasOwn(mapping.choices, value)
          ? mapping.choices[value]
          : undefined
        : value;
      if (mapped === undefined) throw Error("pdfChoiceMapping");
      pdf.attempted.push(target);
      fill(loaded.fields.get(target)!, mapped, font);
      expected.set(target, mapped);
    }
    pdf.populated.push(target);
  }
  if (loaded.version === 1)
    loaded.form.acroForm.dict.set(
      name("NeedAppearances"),
      doc.context.obj(false),
    );
  const output = await doc.save({ updateFieldAppearances: false });
  if (output.length > 32 * 1024 * 1024) throw Error("pdfLimit");
  if (loaded.version === 2) {
    const reopened = await inspectVisualPdf(output);
    report.checked = [...proofs.keys()];
    report.mismatches = report.checked.filter(
      (target) => !checkOverlay(reopened.doc, proofs.get(target)!),
    );
  } else {
    const reopened = await inspect(output);
    report.checked = [...expected.keys()];
    report.mismatches = report.checked.filter((target) => {
      const field = reopened.fields.get(target);
      return (
        !field ||
        readField(field) !== expected.get(target) ||
        !hasAppearance(field)
      );
    });
  }
  pdf.digest = pdfDigest(output);
  return output;
}

export async function previewVisualPdf(
  folder: string,
  destination: PdfDestination,
  values: Record<string, unknown>,
) {
  if (destination.adapter !== "pdf-overlay")
    throw Error("invalidPdfDestination");
  const loaded = await validatePdf(folder, destination);
  const report = newReport(destination, loaded);
  const output = await renderPdf(destination, loaded, values, report, () => {});
  if (report.mismatches.length) throw Error("destinationReadbackMismatch");
  return output;
}

export async function executePdf(
  folder: string,
  destination: PdfDestination,
  claim: Pick<Claim, "instanceId" | "authorizedFingerprint"> & {
    record: Pick<Claim["record"], "fields">;
  },
  mayContinue: () => boolean,
  signal: AbortSignal,
  checkpoint?: (progress: DestinationProgress) => Promise<void>,
): Promise<Outcome> {
  if (!checkpoint || claim.authorizedFingerprint !== destination.fingerprint)
    return {
      kind: "failed",
      issue: { code: "destinationAuthorizationRequired" },
    };
  const check = () => {
    if (signal.aborted || !mayContinue()) throw Error("executionInterrupted");
  };
  let publishing = false;
  let active: string | undefined;
  let report: NonNullable<Attempt["report"]> | undefined;
  try {
    check();
    const filename = outputName(claim.instanceId);
    const outputPath = join(outputFolder(folder), filename);
    const exists = await lstat(outputPath).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    );
    if (exists) throw Error("pdfOutputExists");
    const loaded = await validatePdf(folder, destination);
    report = newReport(destination, loaded);
    const pdf = report.pdf!;
    const mappings = destination.pdf.fields;
    await checkpoint(
      mappings.map(({ target }) => ({ field: target, plan: "fill" })),
    );
    const output = await renderPdf(
      destination,
      loaded,
      claim.record.fields,
      report,
      (target) => {
        check();
        active = target;
      },
    );
    active = undefined;
    const { checked, mismatches } = report;
    for (const field of mappings
      .map(({ target }) => target)
      .filter((target) => !checked.includes(target)))
      await checkpoint({ field, plan: "skip" });
    if (mismatches.length)
      return {
        kind: "failed",
        issue: { code: "destinationReadbackMismatch", fields: mismatches },
        report,
      };
    await publish(outputFolder(folder), filename, output, async () => {
      check();
      // No externally visible mutation occurs until this durable permission check.
      if (checked.length) {
        for (const field of checked)
          await checkpoint({ field, plan: "fill", attempted: true });
      } else {
        // Even an all-blank set of marks can create a file. Record durable
        // publication intent separately from the skipped field operations.
        await checkpoint({
          field: mappings[0].target,
          plan: "skip",
          attempted: true,
        });
      }
      check();
      publishing = true;
    });
    for (const field of checked)
      await checkpoint({
        field,
        plan: "fill",
        applied: true,
        checked: true,
        result: "matched",
      });
    pdf.output = outputPath;
    return { kind: "autofilled", report };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const code =
      (error as NodeJS.ErrnoException).code === "EEXIST"
        ? "pdfOutputExists"
        : /^(pdf[A-Z]\w+|executionInterrupted|executionPaused|destinationMissingInput)$/.test(
              reason,
            )
          ? reason
          : "pdfGenerationFailed";
    return {
      kind: publishing ? "uncertain" : "failed",
      ...(report ? { report } : {}),
      issue: {
        code,
        ...(active ? { fields: [active] } : {}),
      },
    };
  }
}

export async function readPdfOutput(
  folder: string,
  id: string,
  digest: string,
) {
  const filename = outputName(id);
  const buffer = await readBounded(
    join(outputFolder(folder), filename),
    32 * 1024 * 1024,
  ).catch(() => {
    throw Error("pdfOutputUnavailable");
  });
  if (pdfDigest(buffer) !== digest) throw Error("pdfOutputUnavailable");
  return { filename, buffer };
}
