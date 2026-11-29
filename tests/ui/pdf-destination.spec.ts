import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { pdfDigest } from "../../src/workflow/pdf-destination-spec";
import { startWorker } from "./workflow-worker-fixture";

const fixture = new URL(
  "../../examples/source/pdf-destination/",
  import.meta.url,
);
const read = (name: string) => readFile(new URL(name, fixture));

test.use({
  browserName:
    process.env.VERAFLOW_AUTHORING_WEBKIT === "1" ? "webkit" : "chromium",
});

test("author, authorize and generate a fillable PDF without launching a worker browser", async ({
  page,
  request,
}) => {
  test.setTimeout(45000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-pdf-destination-"));
  const worker = await startWorker(state, request, {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: join(state, "no-browsers"),
  });
  try {
    const original = await read("housing.pdf");
    await page.goto(worker.dashboard);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const button = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    await button("Fillable PDF").click();
    await builder.locator("#builder-form").setInputFiles({
      name: "housing.vf",
      mimeType: "text/plain",
      buffer: await read("housing.vf"),
    });
    await expect(builder.locator("#builder-source-status")).toContainText(
      "housing.vf",
    );
    await builder.getByLabel("PDF template", { exact: true }).setInputFiles({
      name: "housing.pdf",
      mimeType: "application/pdf",
      buffer: original,
    });
    const mappings = [
      ["Personal.Applicant", "full_name"],
      ["Housing.Budget", "budget"],
      ["Housing.Property", "property"],
      ["Housing.Furnishing", "furnishing"],
      ["Housing.Pets", "has_pets"],
      ["Review.Queue", "queue"],
      ["Review.Notes", "notes"],
    ];
    for (const [target, source] of mappings)
      await builder
        .getByRole("listitem")
        .filter({ hasText: target })
        .getByRole("combobox", { name: "Map native field" })
        .selectOption(source);
    await button("Review destination").click();
    await expect(
      builder.getByRole("status").filter({ hasText: "Choose a PDF option" }),
    ).toBeVisible();
    const furnishings = builder
      .getByRole("listitem")
      .filter({ hasText: "Housing.Furnishing" });
    await furnishings
      .getByRole("combobox", { name: "Furnished", exact: true })
      .selectOption("F");
    await furnishings
      .getByRole("combobox", { name: "Unfurnished", exact: true })
      .selectOption("U");
    await button("Review destination").click();
    await expect(builder.locator("#builder-pdf-review")).toContainText(
      pdfDigest(original),
    );
    const pendingExport = page.waitForEvent("download");
    await button("Export destination").click();
    const exported = JSON.parse(
      await readFile((await (await pendingExport).path())!, "utf8"),
    );
    expect(exported.template).toBe(pdfDigest(original));
    expect(exported.fields).toHaveLength(7);

    page.once("dialog", (dialog) => void dialog.accept());
    await builder.locator("#builder-pdf-advanced > summary").click();
    await builder.getByLabel("Import PDF destination settings").setInputFiles({
      name: "housing.pdf-destination.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await expect(builder.locator("#builder-pdf-review")).toHaveCount(0);
    await button("Review destination").click();
    await expect(builder.locator("#builder-pdf-review")).toContainText(
      pdfDigest(original),
    );

    await button("Register workflow").click();
    await expect(builder.locator("#builder-pdf-status")).toHaveText(
      "PDF destination registered",
    );
    await button("Close builder").click();
    const { id } = await worker.act("create", {
      id: exported.id,
      revision: "1",
      source: (await read("housing.source.json")).toString(),
    });
    expect((await worker.find(id))?.issues[0].code).toBe(
      "verificationRequired",
    );
    await worker.act("verify", {
      id,
      field: "full_name",
      candidate: "Zoë Exemple",
    });
    await worker.act("execution", { id, transition: "queue" });
    expect((await worker.find(id))?.attempts).toEqual([]);
    const { fingerprint } = await worker.act("destination-inspect", {
      id: exported.id,
      revision: "1",
    });
    await worker.act("destination-authorization", {
      id: exported.id,
      revision: "1",
      fingerprint,
      enabled: true,
      acknowledge: true,
    });
    await expect
      .poll(async () => (await worker.find(id))?.attempts[0]?.finished, {
        timeout: 12000,
      })
      .toBeTruthy();
    const complete = (await worker.find(id))!;
    const attempt = complete.attempts[0];
    expect(complete.state, JSON.stringify(attempt.issue)).toBe("autofilled");
    expect(attempt.report).toMatchObject({
      mismatches: [],
      pdf: {
        attempted: expect.arrayContaining(mappings.map(([target]) => target)),
        populated: expect.arrayContaining(mappings.map(([target]) => target)),
        skipped: [],
      },
    });
    expect(attempt.report?.checked).toHaveLength(7);
    const reviewDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF for review" }).click();
    const result = await readFile((await (await reviewDownload).path())!);
    const form = (await PDFDocument.load(result)).getForm();
    expect(form.getTextField("Personal.Applicant").getText()).toBe(
      "Zoë Exemple",
    );
    expect(form.getTextField("Housing.Budget").getText()).toBe("+001.250e2");
    expect(form.getDropdown("Housing.Property").getSelected()).toEqual(["APT"]);
    expect(form.getRadioGroup("Housing.Furnishing").getSelected()).toBe("F");
    expect(form.getCheckBox("Housing.Pets").isChecked()).toBe(false);
    expect(form.getOptionList("Review.Queue").getSelected()).toEqual([
      "Priority",
    ]);
    expect(form.getTextField("Review.Notes").getText()).toBe(
      "Fictional application\nAlready reviewed",
    );
    expect(await read("housing.pdf")).toEqual(original);

    // Keep a fixed output per instance, even after an acknowledged retry.
    await worker.act("execution", {
      id,
      transition: "retry",
      acknowledge: true,
    });
    await expect
      .poll(async () => (await worker.find(id))?.attempts.at(-1)?.issue?.code, {
        timeout: 12000,
      })
      .toBe("pdfOutputExists");
    expect(await readFile(attempt.report!.pdf!.output)).toEqual(result);

    const template = join(state, "pdf-assets", exported.template);
    await writeFile(
      template,
      Buffer.concat([original, Buffer.from("Changed")]),
    );
    const second = await worker.act("create", {
      id: exported.id,
      revision: "1",
      source: (await read("housing.source.json")).toString(),
    });
    await worker.act("verify", {
      id: second.id,
      field: "full_name",
      candidate: "Zoë Exemple",
    });
    await worker.act("execution", { id: second.id, transition: "queue" });
    await expect
      .poll(
        async () => (await worker.find(second.id))?.attempts[0]?.issue?.code,
        { timeout: 12000 },
      )
      .toBe("pdfTemplateChanged");
  } finally {
    await worker.stop();
    await rm(state, { recursive: true, force: true });
  }
});
