import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PDFDict, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import {
  executePdf,
  readPdfOutput,
  storePdfFont,
  storePdfTemplate,
} from "../src/workflow/pdf-destination";
import {
  pdfDigest,
  pdfFormat,
  pinPdf,
} from "../src/workflow/pdf-destination-spec";

const fixture = new URL(
  "../examples/source/pdf-destination/housing.pdf",
  import.meta.url,
);
const sha = (char: string) => char.repeat(64);
const config = (template: string, font?: string) => ({
  format: pdfFormat,
  version: 1,
  name: "Fictional PDF",
  id: "fictional",
  revision: "1",
  template,
  font,
  fields: [{ fieldId: "applicant", target: "Personal.Applicant" }],
});

test("template and appearance font hashes scope the exact PDF revision", () => {
  const first = pinPdf(config(sha("a")));
  assert.notEqual(first.fingerprint, pinPdf(config(sha("b"))).fingerprint);
  assert.notEqual(
    first.fingerprint,
    pinPdf(config(sha("a"), sha("b"))).fingerprint,
  );
  assert.throws(
    () => pinPdf({ ...first.pdf, template: "../fixture.pdf" }),
    /invalidPdfDestination/,
  );
  assert.throws(
    () =>
      pinPdf({
        ...first.pdf,
        fields: [...first.pdf.fields, ...first.pdf.fields],
      }),
    /invalidPdfDestination/,
  );
});

test("discovery rejects malformed, non-fillable, active, signed, XFA and ambiguous documents", async () => {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-pdf-discovery-"));
  try {
    const bytes = await readFile(fixture);
    const baseline = await storePdfTemplate(folder, bytes);
    assert.equal(baseline.template, pdfDigest(bytes));
    assert.deepEqual(
      baseline.controls.map(({ kind }) => kind),
      ["text", "text", "dropdown", "radio", "checkbox", "list", "multiline"],
    );
    await assert.rejects(
      storePdfTemplate(folder, Buffer.from("not a PDF")),
      /pdfInvalid/,
    );
    const blank = await PDFDocument.create();
    blank.addPage();
    await assert.rejects(
      storePdfTemplate(folder, await blank.save()),
      /pdfNoForm/,
    );

    const active = await PDFDocument.load(bytes);
    active.addJavaScript("test-only", "throw new Error('must never execute')");
    await assert.rejects(
      storePdfTemplate(folder, await active.save()),
      /pdfActiveContent/,
    );

    const certified = await PDFDocument.load(bytes);
    certified
      .getForm()
      .acroForm.dict.set(PDFName.of("SigFlags"), PDFNumber.of(3));
    await assert.rejects(
      storePdfTemplate(folder, await certified.save()),
      /pdfSigned/,
    );

    const xfa = await PDFDocument.load(bytes);
    xfa.catalog
      .lookup(PDFName.of("AcroForm"), PDFDict)
      .set(PDFName.of("XFA"), xfa.context.obj([]));
    await assert.rejects(
      storePdfTemplate(
        folder,
        await xfa.save({ updateFieldAppearances: false }),
      ),
      /pdfXfa/,
    );

    const ambiguous = await PDFDocument.load(bytes);
    const widget = ambiguous
      .getForm()
      .getTextField("Personal.Applicant")
      .acroField.getWidgets()[0];
    const annots = ambiguous.getPages()[0].node.Annots()!;
    annots.push(widget.dict);
    await assert.rejects(
      storePdfTemplate(folder, await ambiguous.save()),
      /pdfAmbiguous/,
    );
    await assert.rejects(
      storePdfFont(folder, Buffer.from("not a font")),
      /pdfFontInvalid/,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("PDF publication follows permission checkpoint and never replaces a completed output", async () => {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-pdf-output-"));
  try {
    const original = await readFile(fixture);
    const { template } = await storePdfTemplate(folder, original);
    const destination = pinPdf(config(template));
    const instanceId = crypto.randomUUID();
    const claim = {
      destination,
      instanceId,
      authorizedFingerprint: destination.fingerprint,
      record: { fields: { applicant: "Zoë Exemple" } },
    };
    const run = (options: { deny?: boolean; value?: string } = {}) =>
      executePdf(
        folder,
        destination,
        {
          ...claim,
          record: {
            ...claim.record,
            fields: { applicant: options.value ?? "Zoë Exemple" },
          },
        },
        () => true,
        new AbortController().signal,
        async (change) => {
          if (!Array.isArray(change) && "attempted" in change && options.deny)
            throw Error("executionPaused");
        },
      );
    assert.deepEqual((await run({ value: "陈" })).kind, "failed");
    assert.deepEqual(
      (await run({ value: "Too long ".repeat(200) })).kind,
      "failed",
    );
    assert.equal((await run({ deny: true })).kind, "failed");
    assert.deepEqual(await readdir(join(folder, "pdf-output")), []);
    const result = await run();
    assert.equal(result.kind, "autofilled");
    if (result.kind !== "autofilled") return;
    const { buffer } = await readPdfOutput(
      folder,
      instanceId,
      result.report.pdf!.digest,
    );
    const filled = (await PDFDocument.load(buffer)).getForm();
    assert.equal(
      filled.getTextField("Personal.Applicant").getText(),
      "Zoë Exemple",
    );
    assert.equal(
      filled.getDropdown("Housing.Property").getSelected()[0],
      "HOUSE",
    );
    assert.deepEqual(result.report.pdf?.skipped.length, 6);
    assert.equal((await run()).kind, "failed");
    assert.deepEqual(await readFile(result.report.pdf!.output), buffer);
    assert.deepEqual(
      await readFile(join(folder, "pdf-assets", template)),
      original,
    );
    const another = { ...claim, instanceId: crypto.randomUUID() };
    const interrupted = await executePdf(
      folder,
      destination,
      another,
      () => true,
      new AbortController().signal,
      async (progress) => {
        if (!Array.isArray(progress) && "applied" in progress)
          throw Error("workflowAttemptStale");
      },
    );
    assert.equal(interrupted.kind, "uncertain");
    assert.ok(
      (await readdir(join(folder, "pdf-output"))).includes(
        another.instanceId + ".pdf",
      ),
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
