import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDocument,
  PDFRawStream,
} from "pdf-lib";
import {
  acquireWorker,
  authorizeDestination,
  changeExecution,
  checkpointDestination,
  claimExecution,
  createInstance,
  findInstance,
  registerWorkflow,
  verifyValue,
} from "../src/workflow/engine";
import {
  executePdf,
  previewVisualPdf,
  storePdfTemplate,
} from "../src/workflow/pdf-destination";
import {
  pdfDigest,
  pinPdf,
  type VisualPdfConfig,
} from "../src/workflow/pdf-destination-spec";
import { placementArea } from "../src/workflow/pdf-overlay";
import { readDestinationExchange, readWorkflow } from "../src/workflow/spec";
import { WorkflowDatabase } from "../src/workflow/store";

const fixture = new URL("../examples/source/visual-pdf/", import.meta.url);
const read = (name: string) => readFile(new URL(name, fixture));
const config = JSON.parse(
  (await read("shipping.pdf-destination.json")).toString(),
) as VisualPdfConfig;
const source = (await read("shipping.source.json")).toString();
const values = { ...JSON.parse(source), envelope: "true" };
const template = await read("shipping.pdf");

test("placement coordinates follow the cropped, rotated viewport at every right angle", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([500, 700]);
  page.setMediaBox(10, 20, 500, 700);
  page.setCropBox(-10, 70, 300, 600);
  const box = { x: 1000, y: 2000, width: 4000, height: 3000 };
  for (const [angle, x, y] of [
    [0, 38, 370],
    [90, 150, 130],
    [180, 262, 370],
    [270, 150, 610],
  ]) {
    page.setRotation(degrees(angle));
    const area = placementArea(page, box);
    assert.deepEqual(area.point(0, 0), { x, y });
    assert.equal(area.rotation, angle);
    assert.equal(area.width, angle % 180 ? 240 : 112);
  }
});

test("visual PDF copies original streams, writes overlays, and rejects overflowing or unsupported data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "veraflow-overlay-"));
  try {
    assert.equal(
      (await storePdfTemplate(dir, template, true)).template,
      config.template,
    );
    assert.equal(pdfDigest(template), config.template);
    assert.notEqual(
      pinPdf({ ...config, template: "a".repeat(64) }).fingerprint,
      pinPdf(config).fingerprint,
    );
    const output = await previewVisualPdf(dir, pinPdf(config), values);
    const before = await PDFDocument.load(template);
    const after = await PDFDocument.load(output);
    assert.equal(after.getPageCount(), 2);
    const content = (doc: PDFDocument, index: number) => {
      const contents = doc.getPage(index).node.Contents();
      const refs =
        contents instanceof PDFArray ? contents.asArray() : [contents];
      return refs.map((ref) => {
        const stream = doc.context.lookup(ref);
        assert.ok(stream instanceof PDFRawStream);
        return new TextDecoder().decode(decodePDFRawStream(stream).decode());
      });
    };
    for (let index = 0; index < 2; index++) {
      assert.equal(
        after.getPage(index).getRotation().angle,
        before.getPage(index).getRotation().angle,
      );
      assert.deepEqual(
        after.getPage(index).getCropBox(),
        before.getPage(index).getCropBox(),
      );
      for (const stream of content(before, index))
        assert.ok(content(after, index).includes(stream));
    }
    const front = content(after, 0).join("\n");
    for (const value of [
      "Zoë Chen",
      "+001.250e2",
      "Ship to the north desk.",
      "Retain the reference exactly.",
    ]) {
      const hex = Buffer.from(value, "latin1").toString("hex").toUpperCase();
      assert.ok(front.includes("<" + hex + "> Tj"), value);
    }
    // The populated rotated page adds one mark and one text stream; Standard is blank.
    const rotated = content(after, 1).filter(
      (stream) => !content(before, 1).includes(stream),
    );
    assert.equal(rotated.filter((stream) => /\bl\n/.test(stream)).length, 1);
    const matrix = rotated
      .flatMap((stream) => stream.split("\n"))
      .find((line) => line.endsWith(" Tm"));
    assert.ok(matrix);
    const [a, b, c, d] = matrix.split(" ").map(Number);
    assert.ok(Math.abs(a) < 1e-9 && Math.abs(d) < 1e-9 && b === 1 && c === -1);

    await assert.rejects(
      previewVisualPdf(dir, pinPdf(config), { ...values, applicant: "陈" }),
      /pdfUnsupportedText/,
    );
    await assert.rejects(
      previewVisualPdf(dir, pinPdf(config), {
        ...values,
        applicant: "wide ".repeat(300),
      }),
      /pdfTextOverflow/,
    );
    const small = structuredClone(config);
    const item = small.fields[0];
    assert.notEqual(item.kind, "mark");
    if (item.kind === "mark") return;
    item.box.width = 1800;
    await assert.rejects(
      previewVisualPdf(dir, pinPdf(small), {
        ...values,
        applicant: "Longer example",
      }),
      /pdfTextOverflow/,
    );
    item.fit = "shrink";
    await previewVisualPdf(dir, pinPdf(small), {
      ...values,
      applicant: "Longer example",
    });
    item.page = 3;
    await assert.rejects(
      previewVisualPdf(dir, pinPdf(small), values),
      /pdfPlacementInvalid/,
    );
    item.box.x = 9999;
    assert.throws(() => pinPdf(small), /pdfPlacementInvalid/);
    assert.equal((await readdir(dir)).includes("pdf-output"), false);
    const pinnedFile = join(dir, "pdf-assets", config.template);
    assert.deepEqual(await readFile(pinnedFile), template);
    await writeFile(
      pinnedFile,
      Buffer.concat([template, Buffer.from("modified")]),
    );
    await assert.rejects(
      previewVisualPdf(dir, pinPdf(config), values),
      /pdfTemplateChanged/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("visual placement revisions require a new authorization and interrupted publication is durable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "veraflow-overlay-recovery-"));
  const form = (await read("shipping.vf")).toString();
  const db = new WorkflowDatabase(dir);
  try {
    await storePdfTemplate(dir, template, true);
    const first = pinPdf(config);
    assert.equal(
      readDestinationExchange(JSON.stringify(config)).fingerprint,
      first.fingerprint,
    );
    const workflow = {
      format: "veraflow-workflow",
      version: 1,
      id: "fictional-overlay",
      revision: "1",
      title: "Fictional overlay",
      scope: { step: null },
      collection: { provider: "native-file" },
      policy: {
        autofill: "manual",
        defaults: "confirm",
        maxAttempts: 2,
        completion: "human-review",
      },
      destination: config,
    };
    const changed = structuredClone(config);
    changed.fields[0].box.x++;
    assert.notEqual(pinPdf(changed).fingerprint, first.fingerprint);
    await db.update((state) => {
      acquireWorker(state, "test-worker", () => false);
      registerWorkflow(state, readWorkflow(JSON.stringify(workflow)), form);
      authorizeDestination(state, workflow.id, "1", first.fingerprint, true);
    });
    await assert.rejects(
      db.update((state) =>
        registerWorkflow(
          state,
          readWorkflow(
            JSON.stringify({
              ...workflow,
              revision: "2",
              destination: changed,
            }),
          ),
          form,
        ),
      ),
      /destinationRevisionExists/,
    );
    changed.revision = "2";
    const second = pinPdf(changed);
    const id = await db.update(async (state) => {
      registerWorkflow(
        state,
        readWorkflow(
          JSON.stringify({ ...workflow, revision: "2", destination: changed }),
        ),
        form,
      );
      const instance = await createInstance(state, workflow.id, "2", source);
      await verifyValue(state, instance.id, "applicant", "Zoë Chen");
      changeExecution(state, instance.id, "queue");
      assert.equal(claimExecution(state, "test-worker"), null);
      assert.throws(
        () =>
          authorizeDestination(
            state,
            workflow.id,
            "2",
            first.fingerprint,
            true,
          ),
        /destinationPinMismatch/,
      );
      authorizeDestination(state, workflow.id, "2", second.fingerprint, true);
      return instance.id;
    });
    const claim = (await db.update((state) =>
      claimExecution(state, "test-worker"),
    ))!;
    const run = (checkpoint: Parameters<typeof executePdf>[5]) =>
      executePdf(
        dir,
        second,
        claim,
        () => true,
        new AbortController().signal,
        checkpoint,
      );
    const blocked = await run(async (progress) => {
      if (!Array.isArray(progress) && "attempted" in progress)
        throw Error("executionPaused");
    });
    assert.equal(blocked.kind, "failed");
    assert.deepEqual(await readdir(join(dir, "pdf-output")), []);
    const interrupted = await run(async (progress) => {
      if (!Array.isArray(progress) && "applied" in progress)
        throw Error("workflowAttemptStale");
      await db.update((state) => checkpointDestination(state, claim, progress));
    });
    assert.equal(interrupted.kind, "uncertain");
    const output = join(dir, "pdf-output", id + ".pdf");
    const bytes = await readFile(output);
    // Simulate the worker dying before it can persist an outcome.
    await db.update((state) => {
      acquireWorker(state, "replacement", () => false);
      assert.equal(findInstance(state, id).state, "uncertain");
      assert.equal(claimExecution(state, "replacement"), null);
      changeExecution(state, id, "retry", true);
    });
    const retry = (await db.update((state) =>
      claimExecution(state, "replacement"),
    ))!;
    const result = await executePdf(
      dir,
      second,
      retry,
      () => true,
      new AbortController().signal,
      async () => {},
    );
    assert.equal(result.kind, "failed");
    if (result.kind === "failed")
      assert.equal(result.issue.code, "pdfOutputExists");
    assert.deepEqual(await readFile(output), bytes);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
