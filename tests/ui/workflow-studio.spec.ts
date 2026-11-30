import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { createCollectionResponse } from "../../src/core/collection";
import { parseSource } from "../../src/core/source";
import { inspectStudioForm } from "../../src/core/studio-form";
import { startWorker } from "./workflow-worker-fixture";

test.use({
  actionTimeout: 7000,
  browserName:
    process.env.VERAFLOW_AUTHORING_WEBKIT === "1" ? "webkit" : "chromium",
});

const fixture = new URL(
  "../../examples/source/workflow-studio/",
  import.meta.url,
);
const read = (name: string) => readFile(new URL(name, fixture));

test("Desktop Studio authors three outputs, restores the draft and opens the existing form without a worker", async ({
  page,
}) => {
  await page.goto("/");
  const open = page.getByRole("button", {
    name: "Workflow Studio",
    exact: true,
  });
  await open.click();
  const studio = page.getByRole("dialog", { name: "Workflow Studio" });
  const button = (name: string) =>
    studio.getByRole("button", { name, exact: true });
  expect((await studio.boundingBox())!.width).toBeGreaterThan(1000);
  await page.setViewportSize({ width: 360, height: 700 });
  const narrow = (await studio.boundingBox())!;
  expect(narrow.width).toBeGreaterThan(320);
  expect(narrow.x + narrow.width).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1040, height: 740 });
  await studio.getByLabel("Form title").fill("Support triage");
  await studio.getByLabel("Field ID").fill("Ticket");
  await studio.getByLabel("Field label").fill("Ticket ID");
  await studio
    .getByLabel("Independent field verification")
    .selectOption("true");
  await button("Add field").click();
  await studio.getByLabel("Field label").nth(1).fill("Urgent");
  await expect(studio.getByLabel("Field ID").nth(1)).toHaveValue("Urgent");
  await studio.getByLabel("Field type").nth(1).selectOption("boolean");
  await button("Outputs").click();
  await studio.getByLabel("Output name").fill("Ticket documentation");
  await expect(button("Ticket documentation")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const editor = studio.getByLabel("Output template");
  expect((await editor.boundingBox())!.width).toBeGreaterThan(900);
  await editor.fill("Ticket {{Ticket}}");
  await button("Add output").click();
  await studio.getByLabel("Output name").fill("Troubleshooting prompt");
  await studio
    .getByLabel("Output template")
    .fill("Suggest steps for {{Ticket}}.");
  await button("Add output").click();
  await studio.getByLabel("Output name").fill("Engineering escalation");
  await studio
    .getByLabel("Output template")
    .fill("Engineering escalation · {{Ticket}}\n");
  await studio
    .locator("summary")
    .filter({ hasText: "Insert condition" })
    .click();
  await studio.getByLabel("Condition field").selectOption("Urgent");
  await expect(studio.getByLabel("Expected value")).toBeHidden();
  await studio
    .getByRole("combobox", { name: "Condition", exact: true })
    .selectOption("equals");
  await studio.getByLabel("Expected value").fill("true");
  await studio.getByLabel("Text to include").fill("Service is blocked.");
  await button("Insert condition").click();
  await button("Review").click();
  await expect(studio.locator("[data-studio-feedback]")).toHaveText(
    "Definition validated",
  );

  await page.reload();
  await open.click();
  await button("Review").click();
  await expect(studio.locator("[data-studio-feedback]")).toHaveText(
    "Definition validated",
  );
  const pending = page.waitForEvent("download");
  await button("Save VeraFlow form").click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("Support-triage.veraflow");
  const source = parseSource(await readFile((await download.path())!, "utf8"));
  expect(source.outputs.map(({ label }) => label)).toEqual([
    "Ticket documentation",
    "Troubleshooting prompt",
    "Engineering escalation",
  ]);
  expect(source.controls.get("Ticket")?.verify).toBe(true);
  expect(source.fields).toEqual(["Ticket", "Urgent"]);

  await studio
    .locator("footer")
    .getByRole("button", { name: "Use form" })
    .click();
  await expect(studio).toBeHidden();
  await page.getByLabel("Ticket ID", { exact: true }).fill("VF-2048");
  await expect(page.locator("#form-output pre")).toContainText(
    "Ticket VF-2048",
  );
  const output = page.getByLabel("Output", { exact: true });
  await output.selectOption({ label: "Troubleshooting prompt" });
  await expect(page.locator("#form-output pre")).toContainText(
    "Suggest steps for VF-2048.",
  );
  await output.selectOption({ label: "Engineering escalation" });
  await expect(page.locator("#form-output pre")).toContainText(
    "Engineering escalation · VF-2048",
  );
  await expect(
    page.getByRole("region", { name: "Needs attention" }),
  ).toContainText("Needs verification");
});

test("Studio keeps the native form when attaching a PDF and the worker gates offline responses", async ({
  page,
  request,
}) => {
  test.setTimeout(45000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-studio-"));
  const worker = await startWorker(state, request, {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: join(state, "no-browsers"),
  });
  try {
    await page.goto(worker.dashboard);
    const open = page.getByRole("button", {
      name: "Workflow Studio",
      exact: true,
    });
    await open.click();
    const studio = page.getByRole("dialog", { name: "Workflow Studio" });
    const button = (name: string) =>
      studio.getByRole("button", { name, exact: true });
    const form = await read("support-triage.vf");
    await studio.getByLabel("Open blank VeraFlow form").setInputFiles({
      name: "support-triage.vf",
      mimeType: "text/plain",
      buffer: form,
    });
    await expect(studio.getByLabel("Form title")).toHaveValue("Support triage");
    await expect(
      studio.getByText("Loaded form · support-triage.vf", { exact: true }),
    ).toBeVisible();
    await expect(studio.getByLabel("Open blank VeraFlow form")).toBeHidden();
    await button("Automation").click();
    await studio
      .getByLabel("Workflow ID", { exact: true })
      .fill("support-studio");
    await studio
      .locator("summary")
      .filter({ hasText: "Exact-match replacements" })
      .click();
    await studio.getByLabel("Field to transform").selectOption("Summary");
    await button("Add replacement").click();
    await studio
      .getByLabel("When value is exactly")
      .fill("Screen sharing drops after reconnect.");
    await studio
      .getByLabel("Replace with")
      .fill("Screen sharing disconnects after reconnect.");
    await button("Review").click();
    const sent = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        request.postDataJSON()?.action === "studio-register",
    );
    await button("Register revision").click();
    const submitted = (await sent).postDataJSON().model;
    expect(submitted).toEqual(inspectStudioForm(form.toString()));
    await expect(studio.locator("[data-studio-feedback]")).toHaveText(
      "Registered revision 1",
    );
    const checked = await worker.act("studio-open", {
      id: "support-studio",
      revision: "1",
    });
    expect(checked.form).toBe(form.toString());
    expect(checked.workflow.destination).toBeNull();

    await expect(studio.locator("footer .primary")).toHaveText("New instance");
    await button("New instance").click();
    const create = page.getByRole("dialog", { name: "New instance" });
    await create.getByLabel("Optional source JSON or JSON5").setInputFiles({
      name: "wrong-source.vf",
      mimeType: "text/plain",
      buffer: form,
    });
    await create.getByRole("button", { name: "Continue" }).click();
    await expect(create.getByRole("alert")).toContainText(
      "Choose a JSON or JSON5 record",
    );
    await expect(create.getByRole("alert")).toContainText("Line 1");
    await create.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "简体中文" }).click();
    await page.getByRole("button", { name: "创建实例", exact: true }).click();
    const localized = page.getByRole("dialog", { name: "创建实例" });
    await localized.getByLabel("可选的来源 JSON 或 JSON5").setInputFiles({
      name: "wrong-source.vf",
      mimeType: "text/plain",
      buffer: form,
    });
    await localized.getByRole("button", { name: "继续" }).click();
    await expect(localized.getByRole("alert")).toContainText(
      "请选择包含字段值的 JSON 或 JSON5 记录",
    );
    await localized.getByRole("button", { name: "返回" }).click();
    await page.getByRole("button", { name: "English" }).click();
    await open.click();
    await expect(
      studio.getByRole("status").filter({ hasText: "Loaded form" }),
    ).toContainText("support-triage.vf");
    await button("Choose destination").click();
    await expect(studio).toBeHidden();
    const builder = page.locator("#destination-builder");
    const build = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    await expect(builder.locator("#builder-source-status")).toContainText(
      "Support triage",
    );
    await build("Fillable PDF").click();
    await builder.getByLabel("PDF template", { exact: true }).setInputFiles({
      name: "support-intake.pdf",
      mimeType: "application/pdf",
      buffer: await read("support-intake.pdf"),
    });
    for (const [target, source] of [
      ["Ticket", "Ticket"],
      ["Summary", "Summary"],
      ["Blocked", "Urgent"],
    ]) {
      await builder
        .getByRole("listitem")
        .filter({ has: page.getByText(target, { exact: true }) })
        .getByRole("combobox", { name: "Map native field" })
        .selectOption(source);
    }
    await build("Review destination").click();
    await expect(builder.locator("#builder-pdf-review")).toBeVisible();
    await expect(builder.locator("#builder-pdf-workflow-revision")).toHaveValue(
      "2",
    );
    await build("Register workflow").click();
    await expect(builder.locator("#builder-pdf-status")).toHaveText(
      "PDF destination registered",
    );
    await build("Return to Studio").click();
    await expect(studio.locator("[data-studio-feedback]")).toHaveText(
      "Registered revision 2",
    );
    await expect(studio).toContainText("Engineering escalation");
    await button("Close Studio").click();

    const original = await worker.act("studio-open", {
      id: "support-studio",
      revision: "1",
    });
    const extended = await worker.act("studio-open", {
      id: "support-studio",
      revision: "2",
    });
    expect(original.workflow.destination).toBeNull();
    expect(extended.form).toBe(form.toString());
    expect(extended.workflow.collection.provider).toBe("native-file");
    expect(extended.workflow.transformations).toEqual(
      original.workflow.transformations,
    );

    const { id } = await worker.act("create", {
      id: "support-studio",
      revision: "2",
    });
    const { request: questionnaire } = await worker.act("request", { id });
    const fields = new Map<string, string>([
      ["Ticket", "VF-2048"],
      ["Summary", "Screen sharing drops after reconnect."],
      ["Urgent", "true"],
    ]);
    const response = createCollectionResponse(questionnaire, fields);
    await worker.act("import", { response: JSON.stringify(response) });
    expect((await worker.find(id))?.issues[0].code).toBe(
      "verificationRequired",
    );
    await worker.act("verify", { id, field: "Ticket", candidate: "VF-2048" });
    await worker.act("execution", { id, transition: "queue" });
    expect((await worker.find(id))?.attempts).toEqual([]);
    const { fingerprint } = await worker.act("destination-inspect", {
      id: "support-studio",
      revision: "2",
    });
    await worker.act("destination-authorization", {
      id: "support-studio",
      revision: "2",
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
    expect(instance.state, JSON.stringify(instance.attempts[0].issue)).toBe(
      "autofilled",
    );
    const pdf = (
      await PDFDocument.load(
        await readFile(instance.attempts[0].report!.pdf!.output),
      )
    ).getForm();
    expect(pdf.getTextField("Ticket").getText()).toBe("VF-2048");
    expect(pdf.getTextField("Summary").getText()).toBe(
      "Screen sharing disconnects after reconnect.",
    );
    expect(pdf.getCheckBox("Blocked").isChecked()).toBe(true);

    await page.reload();
    await open.click();
    await button("Review").click();
    await expect(studio.locator("[data-studio-feedback]")).toHaveText(
      "Registered revision 2",
    );
    await expect(studio).toContainText("Engineering escalation");
  } finally {
    await worker.stop();
    await rm(state, { recursive: true, force: true });
  }
});
