import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFArray, PDFDocument } from "pdf-lib";
import { startWorker } from "./workflow-worker-fixture";

const folder = new URL("../../examples/source/visual-pdf/", import.meta.url);
const read = (name: string) => readFile(new URL(name, folder));
test.use({
  actionTimeout: 8000,
  viewport: { width: 1100, height: 1320 },
  browserName:
    process.env.VERAFLOW_AUTHORING_WEBKIT === "1" ? "webkit" : "chromium",
});

test("draw, edit, preview and register a visual PDF and generate it with the real worker", async ({
  page,
  request,
}) => {
  test.setTimeout(55000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-visual-pdf-"));
  const worker = await startWorker(state, request, {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: join(state, "no-browsers"),
  });
  const external: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (
      /^https?:/.test(url) &&
      new URL(url).origin !== new URL(worker.dashboard).origin
    )
      external.push(url);
  });
  try {
    const template = await read("shipping.pdf");
    const form = await read("shipping.vf");
    const source = await read("shipping.source.json");
    await page.goto(worker.dashboard);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const editor = builder.getByRole("region", { name: "Visual PDF" });
    const button = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    await button("Visual PDF").click();
    await builder.locator("#builder-form").setInputFiles({
      name: "shipping.vf",
      mimeType: "text/plain",
      buffer: form,
    });
    await expect(builder.locator("#builder-source-status")).toContainText(
      "shipping.vf",
    );
    await builder.getByLabel("PDF template", { exact: true }).setInputFiles({
      name: "shipping.pdf",
      mimeType: "application/pdf",
      buffer: template,
    });
    await expect(
      editor.locator("[data-visual-page]"),
      (await editor.textContent()) ?? "",
    ).toHaveText("1 / 2");
    await expect(editor.locator("canvas")).toBeVisible();
    const overlay = editor.locator("[data-visual-overlay]");
    const field = () => editor.getByLabel("Field to place");
    const drag = async (x: number, y: number, dx: number, dy: number) => {
      await overlay.scrollIntoViewIfNeeded();
      const bounds = (await overlay.boundingBox())!;
      const pixels = (a: number, b: number) =>
        [
          bounds.x + (bounds.width * a) / 100,
          bounds.y + (bounds.height * b) / 100,
        ] as const;
      await page.mouse.move(...pixels(x, y));
      await page.mouse.down();
      await page.mouse.move(...pixels(x + dx, y + dy), { steps: 3 });
      await page.mouse.up();
    };
    await field().selectOption("applicant");
    await drag(9, 19, 71, 6);
    await expect(overlay.locator("rect")).toHaveCount(1);
    await drag(25, 22, 1, 1);
    expect(
      Math.abs(Number(await overlay.locator("rect").getAttribute("x")) - 1000),
    ).toBeLessThan(40);
    const resize = overlay.locator("[data-resize]");
    const x = Number(await resize.getAttribute("cx")) / 100;
    const y = Number(await resize.getAttribute("cy")) / 100;
    await drag(x, y, 8, 1);
    expect(
      Math.abs(
        Number(await overlay.locator("rect").getAttribute("width")) - 7900,
      ),
    ).toBeLessThan(40);
    // Responsive scaling changes the canvas bounds, not the stored coordinates.
    await page.setViewportSize({ width: 735, height: 1150 });
    expect(
      Math.abs(Number(await overlay.locator("rect").getAttribute("x")) - 1000),
    ).toBeLessThan(40);
    await field().selectOption("reference");
    await drag(10, 35, 80, 7);
    await field().selectOption("notes");
    await drag(10, 50, 80, 16);
    await editor.getByLabel("Placement type").selectOption("multiline");
    await field().selectOption("envelope");
    await drag(10, 73, 8, 6);
    await editor.getByLabel("Placement type").selectOption("mark");
    await editor.getByLabel("Mark when the value is").selectOption("true");
    await button("Add placement").click();
    await expect(overlay.locator("rect")).toHaveCount(5);
    await button("Remove placement").click();
    await expect(overlay.locator("rect")).toHaveCount(4);
    await button("Next page").click();
    await expect(editor.locator("[data-visual-page]")).toHaveText("2 / 2");
    for (const [y, value] of [
      [30, "priority"],
      [50, "standard"],
    ] as const) {
      await field().selectOption("routing");
      await drag(10, y, 6, 10);
      await editor.getByLabel("Placement type").selectOption("mark");
      await editor.getByLabel("Mark when the value is").selectOption(value);
    }
    await field().selectOption("route_note");
    await drag(10, 75, 80, 12);
    await editor.getByLabel("Alignment").selectOption("center");

    await builder.getByLabel("Sample record (optional)").setInputFiles({
      name: "shipping.source.json",
      mimeType: "application/json",
      buffer: source,
    });
    const preview = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.request().postDataJSON()?.action === "pdf-visual-preview",
    );
    await button("Preview populated PDF").click();
    const previewResponse = await preview;
    expect(
      previewResponse.ok(),
      await previewResponse
        .text()
        .then((text) => (text.startsWith("{") ? text : "PDF")),
    ).toBe(true);
    const previewPdf = await PDFDocument.load(await previewResponse.body());
    expect(previewPdf.getPageCount()).toBe(2);
    await expect(editor.getByRole("status")).toHaveText(
      "Populated sample preview",
    );
    await button("Back to placements").click();
    await expect(overlay.locator("rect")).toHaveCount(3);
    await button("Review destination").click();
    await expect(builder.locator("#builder-pdf-review")).toContainText(
      "Page 2",
    );
    const exported = page.waitForEvent("download");
    await button("Export destination").click();
    const config = JSON.parse(
      await readFile((await (await exported).path())!, "utf8"),
    );
    expect(config.fields.map(({ page }: { page: number }) => page)).toEqual([
      1, 1, 1, 1, 2, 2, 2,
    ]);
    await builder
      .getByText("Advanced settings and JSON", { exact: true })
      .click();
    page.once("dialog", (dialog) => void dialog.accept());
    await builder.getByLabel("Import PDF destination settings").setInputFiles({
      name: "shipping.destination.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ ...config, name: "Fictional shipping overlay" }),
      ),
    });
    await expect(
      builder.getByText("Loaded template · shipping.pdf", { exact: true }),
    ).toBeVisible();
    await expect(builder.locator("#builder-pdf-name")).toHaveValue(
      "Fictional shipping overlay",
    );
    await button("Review destination").click();
    await button("Register workflow").click();
    await expect(builder.locator("#builder-pdf-status")).toHaveText(
      "PDF destination registered",
    );
    await button("Close builder").click();
    const { id } = await worker.act("create", {
      id: config.id,
      revision: "1",
      source: source.toString(),
    });
    expect((await worker.find(id))?.issues[0].code).toBe(
      "verificationRequired",
    );
    await worker.act("verify", {
      id,
      field: "applicant",
      candidate: "Zoë Chen",
    });
    await worker.act("execution", { id, transition: "queue" });
    expect((await worker.find(id))?.attempts).toEqual([]);
    const { fingerprint } = await worker.act("destination-inspect", {
      id: config.id,
      revision: "1",
    });
    await worker.act("destination-authorization", {
      id: config.id,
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
    const instance = (await worker.find(id))!;
    const attempt = instance.attempts[0];
    expect(instance.state, JSON.stringify(attempt.issue)).toBe("autofilled");
    expect(attempt.report?.checked).toHaveLength(6);
    expect(attempt.report?.mismatches).toEqual([]);
    expect(attempt.report?.pdf?.evaluated).toHaveLength(7);
    expect(attempt.report?.pdf?.attempted).toHaveLength(6);
    expect(attempt.report?.pdf?.skipped).toEqual([config.fields[5].target]);
    expect(attempt.report?.pdf?.placements).toContainEqual({
      target: config.fields[5].target,
      field: config.fields[5].fieldId,
      page: config.fields[5].page,
      equals: "standard",
    });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF for review" }).click();
    const result = await PDFDocument.load(
      await readFile((await (await download).path())!),
    );
    expect(result.getPage(1).getRotation().angle).toBe(90);
    expect(result.getPage(1).getCropBox()).toEqual(
      previewPdf.getPage(1).getCropBox(),
    );
    for (const index of [0, 1]) {
      const contents = result.getPage(index).node.Contents() as PDFArray;
      const previewContents = previewPdf
        .getPage(index)
        .node.Contents() as PDFArray;
      expect(contents.size()).toBe(previewContents.size());
    }
    expect(await read("shipping.pdf")).toEqual(template);

    // Reload the dashboard, select the durable revision and reopen the same placements.
    await page.reload();
    await page.getByRole("button", { name: "Destination builder" }).click();
    if ((await button("Visual PDF").getAttribute("aria-pressed")) !== "true")
      await button("Visual PDF").click();
    await builder
      .getByLabel("Or use a registered workflow")
      .selectOption({ index: 1 });
    await button("Open pinned destination").click();
    await expect(editor.locator("[data-visual-page]")).toHaveText("1 / 2");
    await expect(overlay.locator("rect")).toHaveCount(4);
    expect(external).toEqual([]);
  } finally {
    await worker.stop();
    await rm(state, { recursive: true, force: true });
  }
});
