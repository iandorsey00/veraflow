import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCollectionResponse } from "../../src/core/collection";
import { serveDestinations } from "../../examples/source/destinations/serve";
import { BrowserDestination } from "../../src/workflow/destination";
import { pinDestination } from "../../src/workflow/destination-spec";
import {
  acquireWorker,
  authorizeDestination,
  checkpointDestination,
  claimExecution,
  closeQuestionnaire,
  createInstance,
  findInstance,
  finishExecution,
  ingestResponse,
  registerWorkflow,
  requestQuestionnaire,
  verifyValue,
} from "../../src/workflow/engine";
import { startDashboard } from "../../src/workflow/dashboard";
import { readWorkflow } from "../../src/workflow/spec";
import { WorkflowDatabase } from "../../src/workflow/store";
import { WorkflowWorker } from "../../src/workflow/worker";

const demo = new URL("../../examples/source/destinations/", import.meta.url);
const load = (file: string) => readFile(new URL(file, demo), "utf8");

async function setup() {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-destination-"));
  const db = new WorkflowDatabase(folder);
  const browser = new BrowserDestination({ headless: true });
  const site = await serveDestinations(0);
  const prepare = async (
    name: "housing" | "employment",
    mode = "",
    edit?: (config: any, source: any) => void,
  ) => {
    const config = JSON.parse(await load(name + ".destination.json"));
    config.url = site.origin + "/" + name + (mode ? "-" + mode : "") + ".html";
    const definition = JSON.parse(await load(name + ".workflow.json"));
    const form = await load(name + ".vf");
    const source = JSON.parse(await load(name + ".source.json"));
    edit?.(config, source);
    definition.id += mode ? "-" + mode : "";
    config.revision = mode || "1";
    definition.destination = config;
    const workflow = readWorkflow(JSON.stringify(definition));
    const destination = pinDestination(config);
    const instance = await db.update(async (state) => {
      registerWorkflow(state, workflow, form);
      return createInstance(
        state,
        workflow.id,
        undefined,
        JSON.stringify(source),
      );
    });
    return { instance, workflow, destination, source };
  };
  return {
    db,
    browser,
    site,
    prepare,
    async close() {
      await browser.close();
      await site.close();
      db.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

test("worker authorizes two pinned destinations and retains browser review", async ({
  page,
}) => {
  // This test starts two browser runs as well as the dashboard.
  test.setTimeout(75_000);
  const executionPoll = { timeout: 20_000 };
  const local = await setup();
  const { db, browser, site, prepare } = local;
  const worker = new WorkflowWorker(db, undefined, browser, () => {}, 30);
  await worker.start();
  const dashboard = await startDashboard(db, worker, 0);
  const otherOrigin = await serveDestinations(0);
  const signal = new AbortController();
  const run = worker.run(signal.signal);
  try {
    const housing = await prepare("housing");
    await db.update((state) =>
      verifyValue(state, housing.instance.id, "full_name", "陈 Example"),
    );
    expect(findInstance(db.read(), housing.instance.id).attempts).toEqual([]);
    expect(site.counts()).toEqual({ visits: 0, autosaves: 0 });
    await page.goto(dashboard.accessUrl);
    await page
      .locator(".instance-actions")
      .getByRole("button", { name: "Authorize destination" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(
      "Autofill can transmit or persist information",
    );
    await expect(dialog).toContainText("Destination fingerprint (SHA-256)");
    await expect(dialog).toContainText(housing.destination.fingerprint);
    await expect(dialog).toContainText(
      "subsequent instances of this exact workflow revision",
    );
    await dialog.getByRole("button", { name: "Authorize destination" }).click();
    expect(site.counts().visits).toBe(0);
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Authorize destination" }).click();
    await expect
      .poll(
        () => findInstance(db.read(), housing.instance.id).state,
        executionPoll,
      )
      .toBe("autofilled");
    const opened = browser.reviewPage(housing.instance.id)!;
    await expect(opened.locator("#tenant")).toHaveValue("陈 Example");
    await expect(opened.locator("#budget")).toHaveValue("+001.250e2");
    await expect(opened.locator("#property")).toHaveValue("APT");
    await expect(opened.getByLabel("Furnished", { exact: true })).toBeChecked();
    await expect(opened.getByLabel("Pets", { exact: true })).toBeChecked();
    await expect(
      opened.getByLabel("Pet description", { exact: true }),
    ).toHaveValue("一只猫");
    await expect(opened.locator("#autosave")).toHaveText("AUTOSAVED");
    await expect(opened.locator("#submission")).toHaveText("Not submitted");
    expect(
      await opened.evaluate(
        async (url) =>
          fetch(url, { mode: "no-cors" }).then(
            () => "allowed",
            () => "blocked",
          ),
        otherOrigin.origin + "/housing.html",
      ),
    ).toBe("blocked");
    expect(otherOrigin.counts().visits).toBe(0);
    expect(
      await opened.evaluate(() =>
        localStorage.getItem("fictional-housing-draft"),
      ),
    ).toEqual("Fictional housing test");
    expect(site.counts().autosaves).toBeGreaterThan(0);
    const attempt = findInstance(db.read(), housing.instance.id).attempts[0];
    expect(
      attempt.operations?.every(
        (field) => field.applied && field.checked && field.result === "matched",
      ),
    ).toBe(true);
    expect(JSON.stringify(attempt)).not.toContain("陈 Example");

    const employment = await prepare("employment", "", (config, source) => {
      delete source.notes;
      config.fields[2].optional = true;
      config.fields[2].onInapplicable = "clear";
    });
    // The native form's record distinguishes an absent optional field from an empty string.
    await db.update((state) => {
      authorizeDestination(
        state,
        employment.workflow.id,
        "1",
        employment.destination.fingerprint,
        true,
      );
    });
    expect(findInstance(db.read(), employment.instance.id).attempts).toEqual(
      [],
    );
    await db.update(async (state) => {
      const request = await requestQuestionnaire(state, employment.instance.id);
      const response = JSON.stringify(
        createCollectionResponse(
          request,
          new Map([["job_title", "软件架构师"]]),
        ),
      );
      expect(
        (
          await ingestResponse(
            state,
            response,
            "Fictional questionnaire",
            "first",
          )
        ).status,
      ).toBe("accepted");
      expect(
        (
          await ingestResponse(
            state,
            response,
            "Recovered questionnaire",
            "repeat",
          )
        ).status,
      ).toBe("duplicate");
    });
    expect(
      findInstance(db.read(), employment.instance.id).issues.map(
        ({ code }) => code,
      ),
    ).toContain("verificationRequired");
    await db.update((state) =>
      verifyValue(state, employment.instance.id, "job_title", "软件架构师"),
    );
    await expect
      .poll(
        () => findInstance(db.read(), employment.instance.id).state,
        executionPoll,
      )
      .toBe("autofilled");
    const second = browser.reviewPage(employment.instance.id)!;
    await expect(second.getByLabel("Proposed role")).toHaveValue("软件架构师");
    await expect(second.getByLabel("Profile details")).toHaveValue("");
    await expect(second.locator("#submission")).toHaveText("Not submitted");
    await browser.reveal(employment.instance.id);
    await second
      .getByRole("button", { name: "Submit fictional profile" })
      .click();
    await expect(second.locator("#submission")).toHaveText(
      "Fictional submission recorded",
    );
    expect(findInstance(db.read(), housing.instance.id).attempts).toHaveLength(
      1,
    );
  } finally {
    signal.abort();
    await run;
    await dashboard.close();
    await worker.close();
    await otherOrigin.close();
    await local.close();
  }
});

test("configured preflight, readback, navigation and interruption report the mutation boundary", async ({
  page,
}) => {
  // The scenarios open independent pages and leave timing limits in the worker unchanged.
  test.setTimeout(90_000);
  const local = await setup();
  const { db, browser, prepare } = local;
  await db.update((state) => acquireWorker(state, "test", () => false));
  const dashboard = await startDashboard(
    db,
    new WorkflowWorker(db, undefined, browser, () => {}),
    0,
  );
  try {
    for (const scenario of [
      { mode: "wrong", code: "destinationPageChanged", risk: false },
      { mode: "ambiguous", code: "destinationLocatorAmbiguous", risk: false },
      { mode: "disabled", code: "destinationControlIncompatible", risk: false },
      { mode: "prefilled", code: undefined, risk: false },
      { mode: "stale", code: "destinationStaleValue", risk: true },
      { mode: "missing", code: "destinationLocatorMissing", risk: true },
      { mode: "immediate", code: "destinationReadbackMismatch", risk: true },
      { mode: "late", code: "destinationReadbackMismatch", risk: true },
      { mode: "navigation", code: "destinationNavigation", risk: true },
      { mode: "browser-closed", code: "destinationBrowserClosed", risk: true },
      { mode: "cancel", code: "executionInterrupted", risk: true },
    ]) {
      const { instance, workflow, destination } = await prepare(
        "housing",
        scenario.mode,
        (config, source) => {
          config.timeouts.fieldMs = 500;
          if (["prefilled", "stale"].includes(scenario.mode))
            source.has_pets = false;
          if (scenario.mode === "wrong") {
            config.url = local.site.origin + "/housing.html";
            config.identity.title = "Wrong identity";
          }
          if (scenario.mode === "cancel")
            config.url = local.site.origin + "/housing-missing.html";
          if (scenario.mode === "browser-closed")
            config.url = local.site.origin + "/housing.html";
        },
      );
      const claim = await db.update(async (state) => {
        authorizeDestination(
          state,
          workflow.id,
          workflow.revision,
          destination.fingerprint,
          true,
        );
        await verifyValue(state, instance.id, "full_name", "陈 Example");
        return claimExecution(state, "test")!;
      });
      const abort = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const outcome = await browser.execute(
        claim,
        () => true,
        abort.signal,
        async (progress) => {
          await db.update((state) =>
            checkpointDestination(state, claim, progress),
          );
          if (
            scenario.mode === "cancel" &&
            !Array.isArray(progress) &&
            "field" in progress &&
            progress.field === "has_pets" &&
            progress.applied
          )
            timer = setTimeout(() => abort.abort(), 45);
          if (
            scenario.mode === "browser-closed" &&
            !Array.isArray(progress) &&
            "field" in progress &&
            progress.field === "full_name" &&
            progress.applied
          )
            await browser.close();
        },
      );
      clearTimeout(timer);
      await db.update((state) => finishExecution(state, claim, outcome));
      expect(outcome.kind, scenario.mode).toBe(
        scenario.risk ? "uncertain" : scenario.code ? "failed" : "autofilled",
      );
      if (scenario.code)
        expect(
          outcome.kind !== "autofilled" && outcome.issue.code,
          scenario.mode,
        ).toBe(scenario.code);
      const attempt = findInstance(db.read(), instance.id).attempts[0];
      if (!scenario.risk && scenario.code)
        expect(
          attempt.operations?.some((field) => field.attempted),
          scenario.mode,
        ).toBe(false);
      if (scenario.risk)
        expect(
          attempt.operations?.some((field) => field.applied),
          scenario.mode,
        ).toBe(true);
      if (scenario.mode === "browser-closed") {
        expect(attempt.report?.checked).toEqual([]);
        await expect(browser.reveal(instance.id)).rejects.toThrow(
          "workflowReviewUnavailable",
        );
      }
      if (scenario.mode === "prefilled") {
        const opened = browser.reviewPage(instance.id)!;
        await expect(opened.locator("#pets")).not.toBeChecked();
        expect(
          attempt.operations?.find(({ field }) => field === "pet_description"),
        ).toMatchObject({ plan: "skip", checked: true, result: "matched" });
      }
      if (["immediate", "late"].includes(scenario.mode))
        expect(attempt.report?.mismatches).toEqual(["budget"]);
    }
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(dashboard.accessUrl);
    const incomplete = page.locator(".instance").first();
    await expect(incomplete).toContainText("Readback incomplete");
    await expect(incomplete.getByText("Readback mismatches")).toHaveCount(0);
    await incomplete
      .getByRole("button", { name: "Review execution status" })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Field operations", { exact: true }).click();
    const operations = dialog.getByRole("region", { name: "Field operations" });
    expect(
      await operations.evaluate((node) => node.scrollWidth > node.clientWidth),
    ).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await expect(
      dialog
        .getByRole("table")
        .getByRole("columnheader", { name: "Applied in browser" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("row").filter({ hasText: "Pet description" }),
    ).toContainText("Uncertain");
    await dialog.getByRole("button", { name: "Review populated page" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "previous browser session is unavailable",
    );
    await dialog.getByRole("button", { name: "Retry autofill" }).click();
    await expect(dialog).toContainText("duplicate side effects");
    await expect(dialog.getByRole("checkbox")).not.toBeChecked();
    await dialog.getByRole("button", { name: "Retry autofill" }).click();
    await expect(dialog.getByRole("checkbox")).toBeVisible();
  } finally {
    await dashboard.close();
    await local.close();
  }
});

test("offline questionnaire downloads the request and imports responses on the instance", async ({
  page,
}) => {
  const local = await setup();
  const { db, browser, prepare } = local;
  const dashboard = await startDashboard(
    db,
    new WorkflowWorker(db, undefined, browser, () => {}),
    0,
  );
  try {
    const { instance } = await prepare("employment");
    await page.goto(dashboard.accessUrl);
    const panel = page.locator(".instance");
    const primary = panel.locator(".instance-actions .primary");
    const dialog = page.getByRole("dialog");
    const initialDownload = page.waitForEvent("download");
    await primary.click();
    const preparedFilename = (await initialDownload).suggestedFilename();
    await expect(dialog.getByRole("status")).toContainText(
      "Questionnaire downloaded · " + preparedFilename,
    );
    await expect(dialog).toContainText("offline questionnaire");
    await dialog.getByRole("button", { name: "Back" }).click();
    await expect(primary).toHaveText("Import response");
    const downloadRequest = panel
      .locator(".questionnaire")
      .getByRole("button", { name: "Download request" });
    const requestDownload = page.waitForEvent("download");
    await downloadRequest.click();
    const filename = (await requestDownload).suggestedFilename();
    await expect(page.locator("#feedback")).toContainText(
      "Questionnaire downloaded · " + filename,
    );
    await expect(panel.locator(".questionnaire")).not.toContainText(
      /\b(?:false|true)\b/,
    );
    await page.getByRole("button", { name: "简体中文" }).click();
    await expect(primary).toHaveText("导入答复");
    await expect(panel.locator(".questionnaire")).not.toContainText(
      /\b(?:false|true)\b/,
    );
    await page.getByRole("button", { name: "English" }).click();
    const native = findInstance(db.read(), instance.id).requests[0].request;
    const response = createCollectionResponse(
      native,
      new Map([["job_title", "软件架构师"]]),
    );
    const submit = async (text: string) => {
      await dialog.getByLabel("Response JSON file").setInputFiles({
        name: "response.json",
        mimeType: "application/json",
        buffer: Buffer.from(text),
      });
      await dialog.getByRole("button", { name: "Continue" }).click();
    };
    await primary.click();
    await submit("{invalid");
    await expect(dialog.getByRole("alert")).toHaveText(
      "Invalid response format",
    );
    await submit(
      JSON.stringify({ ...response, requestId: crypto.randomUUID() }),
    );
    await expect(dialog.getByRole("alert")).toContainText(
      "different questionnaire",
    );
    await submit(JSON.stringify(response));
    await expect(page.locator("#feedback")).toContainText("Response imported");
    await expect(primary).toHaveText("Verify field");
    const globalImport = page
      .locator("#inbox-actions")
      .getByRole("button", { name: "Import response" });
    await globalImport.click();
    await submit(JSON.stringify(response));
    await expect(page.locator("#feedback")).toContainText("already received");
    await expect(primary).toHaveText("Verify field");
    await globalImport.click();
    await submit(
      JSON.stringify(
        createCollectionResponse(
          native,
          new Map([["job_title", "Conflicting example"]]),
        ),
      ),
    );
    await expect(page.locator("#feedback")).toContainText("with a conflict");
    await expect(primary).toHaveText("Review conflict");
    await primary.click();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await db.update((state) =>
      closeQuestionnaire(state, instance.id, native.requestId),
    );
    await globalImport.click();
    await submit(
      JSON.stringify(
        createCollectionResponse(
          native,
          new Map([["job_title", "Closed example"]]),
        ),
      ),
    );
    await expect(dialog.getByRole("alert")).toHaveText(
      "The local request is closed",
    );
    expect(findInstance(db.read(), instance.id).attempts).toHaveLength(0);
  } finally {
    await dashboard.close();
    await local.close();
  }
});
