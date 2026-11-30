import { expect, test, type TestInfo } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  createCollectionResponse,
  type CollectionRequest,
} from "../../src/core/collection";
import { startDashboard } from "../../src/workflow/dashboard";
import type { ConnectedCollectionProvider } from "../../src/workflow/provider";
import { EmploymentDestination } from "../../src/workflow/destination";
import {
  claimExecution,
  changeExecution,
  createInstance,
  findInstance,
  finishExecution,
  ingestResponse,
  registerWorkflow,
  requestQuestionnaire,
  supplyValues,
  verifyValue,
} from "../../src/workflow/engine";
import { readWorkflow } from "../../src/workflow/spec";
import { WorkflowDatabase } from "../../src/workflow/store";
import { WorkflowWorker } from "../../src/workflow/worker";

const demo = new URL("../../examples/source/collection/", import.meta.url);
const formFile = new URL("employment.vf", demo);
const specFile = new URL("employment-workflow.json5", demo);
const source = JSON.stringify({
  full_name: "Chen Example",
  employment_status: "employed",
  employer: "Fictional Lab",
});
const answers = new Map([
  ["job_title", "软件架构师"],
  ["comments", "可以远程办公。"],
]);

test("latest attempt follows claim order and full diagnostic JSON can be copied", async ({
  page,
}, testInfo) => {
  const local = await demoSetup(testInfo, undefined, undefined, true);
  const { db, dashboard } = local;
  const id = await db.update(async (state) => {
    registerWorkflow(state, local.workflow, local.form);
    const { id } = await createInstance(
      state,
      local.workflow.id,
      undefined,
      source,
    );
    await supplyValues(state, id, '{"job_title":"Software Architect"}');
    await verifyValue(state, id, "job_title", "Software Architect");
    const first = claimExecution(
      state,
      state.worker!.id,
      "2026-11-28T12:00:00.000Z",
    )!;
    finishExecution(
      state,
      first,
      {
        kind: "autofilled",
        report: { checked: ["job_title"], mismatches: [] },
      },
      "2026-11-28T12:00:01.000Z",
    );
    changeExecution(state, id, "retry", true);
    state.collectionConnection = { id: crypto.randomUUID() };
    return id;
  });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          async writeText(text: string) {
            if (sessionStorage.getItem("fictional-diagnostic"))
              throw Error("Denied");
            sessionStorage.setItem("fictional-diagnostic", text);
          },
        },
      });
    });
    await page.goto(dashboard.accessUrl);
    await expect(
      page
        .locator("#controls")
        .getByText("Saved connection · not checked yet", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Workflow revision 1", { exact: true }),
    ).toBeVisible();
    const summary = page.locator(".execution-summary");
    await expect(summary).toContainText("another run is queued");
    // Simulate the system clock moving back. The new claim is still the latest.
    const claim = await db.update((state) =>
      claimExecution(state, state.worker!.id, "2026-11-28T11:00:00.000Z")!,
    );
    await expect(summary).toContainText("Filling destination");
    await expect(summary.locator("time")).toHaveAttribute(
      "datetime",
      "2026-11-28T11:00:00.000Z",
    );
    await db.update((state) =>
      finishExecution(
        state,
        claim,
        { kind: "uncertain", issue: { code: "executionInterrupted" } },
        "2026-11-28T11:00:01.000Z",
      ),
    );
    await expect(summary).toContainText("Autofill result is uncertain.");
    await expect(
      summary.getByText("Destination autofill completed."),
    ).toHaveCount(0);
    await page.getByText("Activity", { exact: true }).click();
    await expect(page.locator(".instance details .attempt")).toContainText(
      "Destination autofill completed.",
    );
    await page.getByText("Diagnostic JSON", { exact: true }).click();
    const json = page.getByRole("region", { name: "Diagnostic JSON" });
    await json.focus();
    await expect(json).toBeFocused();
    const payload = await json.textContent();
    await page.getByRole("button", { name: "Copy JSON" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Diagnostic JSON copied.",
    );
    const copied = await page.evaluate(() =>
      sessionStorage.getItem("fictional-diagnostic"),
    );
    expect(copied).toBe(payload);
    expect(copied).not.toContain(dashboard.accessUrl.split("#")[1]);
    expect(
      JSON.parse(copied!).attempts.map(
        ({ result }: { result: string }) => result,
      ),
    ).toEqual(["autofilled", "uncertain"]);
    await page.getByRole("button", { name: "简体中文" }).click();
    await expect(
      page.getByText("工作流修订版 1", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "复制 JSON" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("诊断 JSON")).toHaveValue(copied!);
    await expect(
      dialog.getByText("无法访问剪贴板。请手动复制选中的 JSON。"),
    ).toBeVisible();
  } finally {
    await local.cleanup();
  }
});

function exportedResponse(request: CollectionRequest) {
  const checkout = process.env.VERAFLOW_INTEGRATIONS_TEST_CHECKOUT;
  if (!checkout)
    return JSON.stringify(createCollectionResponse(request, answers));
  // Optional contract run through the separately maintained Apps Script adapter.
  const require = createRequire(import.meta.url);
  const { mockGoogle } = require(resolve(checkout, "tests/helpers/google.cjs"));
  const { adapter, world } = mockGoogle();
  const result = adapter.ingestRequest(JSON.stringify(request));
  const form = world.forms.get(result.formId);
  form.setPublished(true);
  const response = world.submit(
    form,
    request.questions.map(({ id }) => answers.get(id)),
  );
  adapter.onCollectionSubmit({ source: form, response, triggerUid: "1" });
  return world.exported()[0].content as string;
}

async function demoSetup(
  testInfo: TestInfo,
  fixtureHtml?: string,
  provider?: ConnectedCollectionProvider,
  restOnly = false,
) {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-browser-workflow-"));
  const db = new WorkflowDatabase(folder);
  const adapter = new EmploymentDestination({ headless: true, fixtureHtml });
  const errors: string[] = [];
  const worker = new WorkflowWorker(
    db,
    restOnly ? undefined : folder,
    adapter,
    (code) => errors.push(code),
    150,
  );
  const workflow = readWorkflow(await readFile(specFile, "utf8"), true);
  const form = await readFile(formFile, "utf8");
  await worker.start();
  const dashboard = await startDashboard(db, worker, 0, provider);
  const signal = new AbortController();
  await testInfo.attach("local-workflow-mode", {
    body: process.env.VERAFLOW_INTEGRATIONS_TEST_CHECKOUT
      ? "Apps Script adapter with mocked Google services"
      : "Native response fixture",
    contentType: "text/plain",
  });
  return {
    db,
    adapter,
    worker,
    dashboard,
    workflow,
    form,
    signal,
    folder,
    errors,
    async cleanup(run?: Promise<void>) {
      signal.abort();
      await run;
      await dashboard.close();
      await worker.close();
      db.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

test("worker dashboard, inbox, verification and five-field readback leave the page for manual review", async ({
  page,
  request,
}, testInfo) => {
  const local = await demoSetup(testInfo);
  const { db, adapter, worker, dashboard, signal, folder, errors } = local;
  const run = worker.run(signal.signal);
  try {
    expect((await request.get(dashboard.origin + "/api/status")).status()).toBe(
      401,
    );
    const token = dashboard.accessUrl.split("#")[1];
    expect(
      (
        await request.post(dashboard.origin + "/api", {
          headers: {
            Authorization: `Bearer ${token}`,
            Origin: "https://external.example",
          },
          data: { action: "stop", enabled: true },
        })
      ).status(),
    ).toBe(403);
    await page.goto(dashboard.accessUrl);
    await expect(
      page.getByText("Worker running on this computer.", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Add definition" }).click();
    await page.getByLabel("Workflow JSON or JSON5").setInputFiles({
      name: "employment-workflow.json5",
      mimeType: "text/plain",
      buffer: await readFile(specFile),
    });
    await page.getByLabel("Blank VeraFlow form").setInputFiles({
      name: "employment.vf",
      mimeType: "text/plain",
      buffer: await readFile(formFile),
    });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "New instance" }).click();
    await page.getByLabel("Optional source JSON or JSON5").setInputFiles({
      name: "fictional.json",
      mimeType: "application/json",
      buffer: Buffer.from(source),
    });
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByRole("button", { name: "Prepare questionnaire", exact: true })
      .click();
    const guidance = page.getByRole("dialog");
    await expect(
      guidance.getByText("Upload the request", { exact: false }),
    ).toBeVisible();
    await guidance.getByRole("button", { name: "Back" }).click();
    const { id, requests } = db.read().instances[0];
    await expect(
      page.getByText("Awaiting response", { exact: true }),
    ).toBeVisible();
    await writeFile(
      join(folder, "provider-response.json"),
      exportedResponse(requests[0].request),
    );
    await expect
      .poll(() => findInstance(db.read(), id).issues.map(({ code }) => code))
      .toEqual(["verificationRequired"]);
    expect(findInstance(db.read(), id).attempts).toHaveLength(0);
    const record = page.getByRole("dialog");
    await page.getByRole("button", { name: "Inspect record" }).click();
    await expect(
      record
        .locator("span.record-value")
        .getByText("Software Architect", { exact: true }),
    ).toBeVisible();
    await expect(record.getByText("职位", { exact: true })).toBeVisible();
    const title = record
      .locator(".record-fields > div")
      .filter({ has: page.getByText("职位", { exact: true }) });
    await title.getByText("Source and changes").click();
    await expect(title.getByText("软件架构师", { exact: true })).toBeVisible();
    await expect(
      title.getByText("Original collected value", { exact: true }),
    ).toBeVisible();
    await record.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Verify field" }).click();
    await expect(record.getByText("职位", { exact: true })).toBeVisible();
    await expect(page.locator("main")).toBeHidden();
    await expect(record.getByText("Software Architect")).toHaveCount(0);
    await expect(
      record.getByLabel("Enter the value from an independent source"),
    ).toHaveValue("");
    await record
      .getByLabel("Enter the value from an independent source")
      .fill("Wrong value");
    await record.getByRole("button", { name: "Continue" }).click();
    await expect(record.getByRole("alert")).toContainText("did not match");
    await page
      .getByLabel("Enter the value from an independent source")
      .fill("Software Architect");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect
      .poll(() => findInstance(db.read(), id).state)
      .toBe("autofilled");
    const review = await adapter.reviewPage(id);
    expect(review).toBeTruthy();
    await expect(review!.getByLabel("Full name", { exact: true })).toHaveValue(
      "Chen Example",
    );
    await expect(review!.getByLabel("Employment", { exact: true })).toHaveValue(
      "employed",
    );
    await expect(review!.getByLabel("Employer", { exact: true })).toHaveValue(
      "Fictional Lab",
    );
    await expect(review!.getByLabel("Job title", { exact: true })).toHaveValue(
      "Software Architect",
    );
    await expect(review!.getByLabel("Comments", { exact: true })).toHaveValue(
      "Available to work remotely.",
    );
    await expect(review!.locator("#submission")).toBeEmpty();
    expect(findInstance(db.read(), id).attempts.at(-1)?.report).toEqual({
      checked: [
        "full_name",
        "employment_status",
        "employer",
        "job_title",
        "comments",
      ],
      mismatches: [],
    });
    await expect(page.locator("#feedback")).toHaveText(
      "Value matched. Field verified.",
    );
    await expect(page.locator(".instance-actions .primary")).toHaveText(
      "Review populated page",
    );
    const execution = page.locator(".execution-summary");
    await expect(
      execution
        .locator(".metrics > div")
        .filter({ hasText: "Fields checked" })
        .locator("dd"),
    ).toHaveText("5");
    await expect(
      execution
        .locator(".metrics > div")
        .filter({ hasText: "Readback mismatches" })
        .locator("dd"),
    ).toHaveText("0");
    await page.getByText("Activity", { exact: true }).click();
    await expect(
      page.getByText("Response received and applied.", { exact: true }),
    ).toBeVisible();
    await page.getByText("Diagnostic JSON", { exact: true }).click();
    await expect(page.locator(".instance pre")).toContainText(
      '"executionStarted"',
    );
    await page.getByRole("button", { name: "简体中文" }).click();
    await expect(
      page.getByText("已填写 · 请在浏览器复核", { exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await local.cleanup(run);
  }
});

test("browser preflight and readback report page changes and altered values", async ({}, testInfo) => {
  const html = await readFile(new URL("destination.html", demo), "utf8");
  for (const mismatch of [false, true]) {
    const fixture = mismatch
      ? html.replace(
          'const form = document.getElementById("intake");',
          `
        const form = document.getElementById("intake");
        form.elements.name.addEventListener("input", (event) => { event.target.value = "Altered"; });
      `,
        )
      : html.replace(
          "<h1>Fictional employment intake</h1>",
          "<h1>Changed page</h1>",
        );
    const local = await demoSetup(testInfo, fixture);
    try {
      const { db, adapter, workflow, form } = local;
      await db.update((state) => registerWorkflow(state, workflow, form));
      const path = await db.update(async (state) => {
        const instance = await createInstance(
          state,
          workflow.id,
          undefined,
          source,
        );
        await supplyValues(state, instance.id, '{"job_title":"软件架构师"}');
        await verifyValue(
          state,
          instance.id,
          "job_title",
          "Software Architect",
        );
        return claimExecution(state, state.worker!.id)!;
      });
      const outcome = await adapter.execute(
        path,
        () => true,
        new AbortController().signal,
      );
      expect(outcome).toMatchObject({
        kind: mismatch ? "uncertain" : "failed",
        issue: {
          code: mismatch
            ? "destinationReadbackMismatch"
            : "destinationPageChanged",
        },
        ...(mismatch ? { report: { mismatches: ["full_name"] } } : {}),
      });
      if (mismatch)
        await expect(
          (await adapter.reviewPage(path.instanceId))!.locator("#submission"),
        ).toBeEmpty();
    } finally {
      await local.cleanup();
    }
  }
});

test("REST dashboard publishes only after explicit approval and polls without Drive", async ({
  page,
}, testInfo) => {
  let approved = false;
  let closeApproved = false;
  let response: unknown;
  const provider: ConnectedCollectionProvider = {
    configure() {},
    forget() {},
    disconnect() {},
    async test() {},
    async connect() {
      return "https://accounts.google.com/o/oauth2/v2/auth";
    },
    async operate(
      _account,
      operation,
      native,
      authorization,
      _prior,
      _checkpoint,
      workflowTitle,
    ) {
      expect(workflowTitle).toBe(
        "Fictional employment intake / 就业信息采集示例",
      );
      if (operation === "publish") approved = authorization;
      if (operation === "close") closeApproved = authorization;
      const state =
        operation === "close" ? "closed" : approved ? "active" : "draft";
      return {
        state,
        formId: "fixture",
        mapping: native.questions.map(({ id }) => ({ id, field: id })),
        ...(state === "active"
          ? {
              respondentUrl:
                "https://docs.google.com/forms/d/e/fixture/viewform",
            }
          : {}),
      };
    },
    async *responses() {
      if (response) yield { response };
    },
  };
  const local = await demoSetup(testInfo, undefined, provider, true);
  const { db, dashboard, worker, signal } = local;
  const instance = await db.update(async (state) => {
    registerWorkflow(state, local.workflow, local.form);
    return createInstance(state, local.workflow.id, undefined, source);
  });
  const run = worker.run(signal.signal);
  try {
    await page.goto(dashboard.accessUrl);
    await page.getByText("Google Forms connection", { exact: true }).click();
    await page.getByRole("button", { name: "Configure connection" }).click();
    await page.getByLabel("Desktop OAuth client JSON file").setInputFiles({
      name: "fictional-client.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Connect Google account" }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("link", { name: "Continue to Google in your browser" }),
    ).toHaveAttribute("href", "https://accounts.google.com/o/oauth2/v2/auth");
    await dialog.getByRole("button", { name: "Back" }).click();
    await page
      .getByRole("button", { name: "Create questionnaire", exact: true })
      .click();
    await expect(page.getByText("Draft ready for review")).toBeVisible();
    await expect(page.locator(".instance-actions .primary")).toHaveText(
      "Review in Google Forms",
    );
    expect(approved).toBe(false);
    const native = findInstance(db.read(), instance.id).requests[0].request;
    response = createCollectionResponse(native, answers);
    await page
      .getByRole("button", { name: "Publish questionnaire", exact: true })
      .click();
    expect(approved).toBe(false);
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Publish questionnaire" }).click();
    await expect(
      page.getByRole("link", { name: "Open questionnaire" }),
    ).toBeVisible();
    expect(approved).toBe(true);
    await expect(
      page.getByText("Response received", { exact: true }),
    ).toBeVisible();
    expect(findInstance(db.read(), instance.id).attempts).toHaveLength(0);
    await page.getByRole("button", { name: "Verify field" }).click();
    await page
      .getByLabel("Enter the value from an independent source")
      .fill("Software Architect");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect
      .poll(() => findInstance(db.read(), instance.id).state)
      .toBe("autofilled");
    expect(
      findInstance(db.read(), instance.id).attempts.at(-1)?.report?.mismatches,
    ).toEqual([]);
    await page.getByText("Questionnaire controls", { exact: true }).click();
    await page
      .getByRole("button", { name: "Close questionnaire", exact: true })
      .click();
    expect(closeApproved).toBe(false);
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Close questionnaire" }).click();
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    expect(closeApproved).toBe(true);
    await expect(
      page.getByRole("link", { name: "View original Google Form" }),
    ).toHaveAttribute("href", "https://docs.google.com/forms/d/fixture/edit");
    await expect(
      page.getByRole("link", { name: "Open questionnaire" }),
    ).toHaveCount(0);
    await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath("wide-closed-questionnaire.png"),
    });
  } finally {
    await local.cleanup(run);
  }
});

test("narrow dashboard supports labeled corrections and renders inspected values as text", async ({
  page,
  request,
}, testInfo) => {
  const local = await demoSetup(testInfo, undefined, undefined, true);
  const { db, dashboard } = local;
  const literal = '<img src=x onerror="alert(1)">';
  const instance = await db.update(async (state) => {
    registerWorkflow(state, local.workflow, local.form);
    return createInstance(
      state,
      local.workflow.id,
      undefined,
      JSON.stringify({
        full_name: literal,
        employment_status: "employed",
      }),
    );
  });
  try {
    const denied = await request.post(dashboard.origin + "/api", {
      headers: { Origin: dashboard.origin },
      data: { action: "record-inspect", id: instance.id },
    });
    expect(denied.status()).toBe(401);
    await page.setViewportSize({ width: 360, height: 760 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(dashboard.accessUrl);
    await expect(page.locator(".instance-actions .primary")).toHaveText(
      "Prepare questionnaire",
    );
    await expect(page.locator(".blockers")).toContainText("用人单位");
    await expect(
      page.getByRole("button", { name: "Stop all autofill" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Stop all autofill" })
      .press("Enter");
    await expect(
      page.getByRole("button", { name: "Enable autofill" }),
    ).toBeFocused();
    expect(db.read().stopped).toBe(true);
    await page
      .locator(".blockers")
      .getByRole("button", { name: "Supply values" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("用人单位").fill("Example Workshop");
    await dialog.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Inspect record" }).click();
    await expect(dialog.getByText(literal, { exact: true })).toBeVisible();
    await expect(
      dialog.getByText("Example Workshop", { exact: true }),
    ).toBeVisible();
    await expect(dialog.locator("img")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    expect(
      await dialog.evaluate((node) => node.scrollWidth),
    ).toBeLessThanOrEqual(332);
    await page.screenshot({ path: testInfo.outputPath("narrow-record.png") });
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await db.update(async (state) => {
      const native = await requestQuestionnaire(state, instance.id);
      await supplyValues(
        state,
        instance.id,
        JSON.stringify({ job_title: "Existing title" }),
      );
      await ingestResponse(
        state,
        JSON.stringify(
          createCollectionResponse(
            native,
            new Map([["job_title", "Incoming title"]]),
          ),
        ),
        "Fictional response",
        "narrow-conflict",
      );
    });
    await expect(page.locator(".instance-actions .primary")).toHaveText(
      "Review conflict",
    );
    await page.getByRole("button", { name: "Review conflict" }).click();
    await expect(dialog.getByText("职位", { exact: true })).toBeVisible();
    await expect(
      dialog.getByText("Existing title", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText("Incoming title", { exact: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator(".instance-actions .primary")).toHaveText(
      "Verify field",
    );
    await page.getByRole("button", { name: "简体中文" }).click();
    await expect(page.getByRole("button", { name: "查看记录" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "后台进程与连接" }),
    ).toBeVisible();
  } finally {
    await local.cleanup();
  }
});
