import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BrowserDestination } from "../../src/workflow/destination";
import { DestinationAuthoring } from "../../src/workflow/destination-authoring";
import { WorkflowDatabase } from "../../src/workflow/store";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveMultipage } from "../../examples/source/multipage/serve";
import { readDestination } from "../../src/workflow/spec";
import type { MultipageDestination } from "../../src/workflow/destination-spec";
import { startWorker } from "./workflow-worker-fixture";

const root = new URL("../../", import.meta.url);
const file = (path: string) => fileURLToPath(new URL(path, root));
const housing = "examples/source/destinations/";
const fixture = "examples/source/multipage/";
const formPath = file(housing + "housing.vf");
const load = (path: string) => readFile(file(path), "utf8");

async function fixtureConfig(
  origin: string,
  mode = "normal",
): Promise<MultipageDestination> {
  const config = JSON.parse(
    await load(fixture + "housing.destination.json"),
  ) as MultipageDestination;
  config.pages.forEach((page) => {
    page.url = page.url.replace(
      "http://127.0.0.1:8766/normal",
      origin + "/" + mode,
    );
  });
  config.url = config.pages[0].url;
  config.id = "housing-" + mode;
  return config;
}

async function createVerified(
  worker: Awaited<ReturnType<typeof startWorker>>,
  id: string,
  revision = "1",
) {
  const instance = await worker.act("create", {
    id,
    revision,
    source: await load(housing + "housing.source.json"),
  });
  expect((await worker.find(instance.id))?.issues[0].code).toBe(
    "verificationRequired",
  );
  expect(
    await worker.act("verify", {
      id: instance.id,
      field: "full_name",
      candidate: "陈 Example",
    }),
  ).toEqual({ matched: true });
  return instance.id as string;
}

async function authorize(
  worker: Awaited<ReturnType<typeof startWorker>>,
  id: string,
  fingerprint: string,
  revision = "1",
) {
  await worker.act("destination-authorization", {
    id,
    revision,
    fingerprint,
    enabled: true,
    acknowledge: true,
  });
}

test.use({
  actionTimeout: 8000,
  browserName:
    process.env.VERAFLOW_AUTHORING_WEBKIT === "1" ? "webkit" : "chromium",
});

test("visual multipage authoring exports and executes through the source-checkout worker", async ({
  page,
  request,
}) => {
  test.setTimeout(75000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-sequence-"));
  const site = await serveMultipage(0);
  const worker = await startWorker(state, request);
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await page.goto(worker.dashboard);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const button = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    const input = (id: string) => builder.locator("#builder-" + id);
    const fill = async (id: string, value: string) => {
      await input(id).fill(value);
      await input(id).blur();
    };
    const editPage = async (index: number) => {
      const entry = builder
        .locator(".builder-page-list li")
        .nth(index)
        .getByRole("button");
      await entry.click();
      await expect(entry).toHaveAttribute("aria-current", "step");
    };
    const expose = async (id: string) => {
      const details = input(id);
      if (
        !(await details.evaluate((detail: HTMLDetailsElement) => detail.open))
      )
        await details.locator(":scope > summary").click();
    };
    const titles = [
      "Personal information",
      "Housing information",
      "Final review",
    ];
    const paths = ["personal", "housing", "review"];
    const mappings = [
      [["Applicant", "full_name"]],
      [
        ["Budget", "budget"],
        ["Property", "property"],
        ["Furnishing", "furnishing"],
        ["Pets", "has_pets"],
        ["Pet description", "pet_description"],
      ],
      [["Notes", "notes"]],
    ];
    const mapFields = async (index: number) => {
      for (const [label, id] of mappings[index]) {
        await button(label).click();
        await button("Map selected control").click();
        await input("field").selectOption(id);
        if (id === "property" || id === "furnishing") {
          const options =
            id === "property"
              ? [
                  ["apartment", "APT"],
                  ["house", "HOUSE"],
                ]
              : [
                  ["furnished", "F"],
                  ["unfurnished", "U"],
                ];
          for (const [native, destination] of options)
            await builder
              .locator('[data-choice="' + native + '"]')
              .selectOption(destination);
        }
        if (id === "pet_description") {
          await input("condition").selectOption("has_pets");
          await input("dynamic").check();
          await button("Save mapping").click();
          await expect(input("mapping-feedback")).toHaveText(
            "Choose the expected value for the controlling field.",
          );
          await expect(input("condition")).toHaveValue("has_pets");
          await input("equals").selectOption("true");
        }
        await button("Save mapping").click();
        await expect(builder.locator(".builder-mapping")).toHaveCount(0);
      }
    };
    const approve = async (index: number) => {
      await expose("continuation");
      await input("transitionChoice").selectOption(
        index ? "#review-link" : "#next",
      );
      await input("transitionApproved").check();
    };
    await input("form").setInputFiles(formPath);
    await expect(input("source-status")).toContainText("housing.vf");
    await expose("advanced");
    await fill("id", "visual-housing");
    await input("advanced").locator("summary").click();
    await fill("name", "Visual housing");
    await fill("url", site.origin + "/visual/personal");
    await button("Open inspection browser").click();
    await mapFields(0);
    for (const index of [0, 1]) {
      await button("Add page").click();
      await approve(index);
      await expect(input("transition-hint")).toContainText(
        "next page’s exact URL",
      );
      await expect(
        button("Inspect next page through this control"),
      ).toBeDisabled();
      await expose("prepare-next");
      await fill("nextUrl", site.origin + "/visual/" + paths[index + 1]);
      await expect(input("transition-hint")).toContainText(
        "expected next page title",
      );
      await fill("nextTitle", titles[index + 1]);
      await fill("nextMarker", "#" + paths[index + 1]);
      await input("transitionApproved").check();
      await fill("pageName", titles[index]);
      await expect(input("page-heading")).toContainText(titles[index]);
      await button("Validate page").click();
      await expect(input("status")).toContainText("Live check passed");
      await button(
        index === 0
          ? "Inspect next page through this control"
          : "Open the next page directly",
      ).click();
      await expect(input("url")).toHaveValue(
        site.origin + "/visual/" + paths[index + 1],
      );
      await mapFields(index + 1);
    }
    await fill("pageName", titles[2]);
    await expect(input("page-heading")).toContainText("3 / 3 · Final review");
    await button("Add page").click();
    await expect(builder.locator(".builder-page-list li")).toHaveCount(4);
    await editPage(3);
    await expose("manage");
    await button("Remove page").click();
    await expect(builder.locator(".builder-page-list li")).toHaveCount(3);
    await expect(input("status")).toContainText("Page removed");
    await editPage(1);
    await expose("manage");
    await button("Move page earlier").click();
    await expect(input("page-heading")).toContainText(
      "1 / 3 · Housing information",
    );
    await button("Move page later").click();
    await expect(input("page-heading")).toContainText(
      "2 / 3 · Housing information",
    );
    await expose("continuation");
    await expect(input("transitionApproved")).not.toBeChecked();
    for (const index of [0, 1, 2]) {
      await editPage(index);
      if (!(await button("Close inspection browser").isVisible()))
        await button("Open inspection browser").click();
      if (index < 2) await approve(index);
      await button("Validate page").click();
      await expect(input("status")).toContainText("Live check passed");
    }
    await page.reload();
    await page.getByRole("button", { name: "Destination builder" }).click();
    await input("form").setInputFiles(formPath);
    await expect(input("source-status")).toContainText("housing.vf");
    await button("Review destination").click();
    await expect(input("review-summary")).toContainText("Final review");
    await expect(
      builder
        .locator(".builder-page-list li")
        .filter({ hasText: "Live check passed" }),
    ).toHaveCount(3);
    await expect(input("status")).toContainText(
      "Validated all configured pages",
    );
    const download = page.waitForEvent("download");
    await button("Export destination").click();
    const pin = readDestination(
      await readFile((await (await download).path())!, "utf8"),
    );
    expect(pin.config.version).toBe(2);
    await builder.locator("#builder-registration > summary").click();
    await button("Register workflow").click();
    await expect(input("status")).toContainText("Workflow registered");
    const id = await createVerified(worker, "visual-housing");
    await worker.act("execution", { id, transition: "queue" });
    expect((await worker.find(id))?.attempts).toEqual([]);
    await authorize(worker, "visual-housing", pin.fingerprint);
    await expect
      .poll(
        async () => Boolean((await worker.find(id))?.attempts.at(-1)?.finished),
        { timeout: pin.config.timeouts.runMs + 3000 },
      )
      .toBe(true);
    expect((await worker.find(id))?.state).toBe("autofilled");
    const attempt = (await worker.find(id))!.attempts[0];
    expect(attempt.destination?.fingerprint).toBe(pin.fingerprint);
    expect(attempt.report).toEqual({
      checked: mappings.flat().map(([, name]) => name),
      mismatches: [],
    });
    expect(attempt.pages?.map(({ stage }) => stage)).toEqual([
      "verified",
      "verified",
      "checked",
    ]);
    expect(attempt.pages?.map(({ transition }) => transition)).toEqual([
      "verified",
      "verified",
      undefined,
    ]);
    expect(site.counts()).toMatchObject({ saves: 1, submissions: 0 });
    await expect(page.locator("#instance-" + id)).toContainText("Final review");

    const next = structuredClone(pin.config);
    next.revision = "2";
    const workflow = JSON.parse(await load(fixture + "housing.workflow.json"));
    await worker.act("add", {
      workflow: JSON.stringify({
        ...workflow,
        id: "visual-housing",
        revision: "2",
        destination: next,
      }),
      form: await readFile(formPath, "utf8"),
    });
    const second = await createVerified(worker, "visual-housing", "2");
    await worker.act("execution", { id: second, transition: "queue" });
    expect((await worker.find(second))?.attempts).toEqual([]);
    expect((await worker.find(id))?.attempts[0].destination?.fingerprint).toBe(
      pin.fingerprint,
    );
  } finally {
    await worker.stop();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});

async function register(
  worker: Awaited<ReturnType<typeof startWorker>>,
  config: MultipageDestination,
) {
  const workflow = JSON.parse(await load(fixture + "housing.workflow.json"));
  await worker.act("add", {
    workflow: JSON.stringify({
      ...workflow,
      id: config.id,
      destination: config,
    }),
    form: await readFile(formPath, "utf8"),
  });
  const id = await createVerified(worker, config.id);
  await authorize(
    worker,
    config.id,
    readDestination(JSON.stringify(config)).fingerprint,
  );
  return id;
}

test("same-address steps change identity; faulty transitions stop on the affected page", async ({
  request,
}) => {
  test.setTimeout(75000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-sequence-faults-"));
  const site = await serveMultipage(0);
  const worker = await startWorker(state, request);
  try {
    const normal = await fixtureConfig(site.origin);
    // These fixtures share a run limit. Allow a worker polling cycle and time
    // to observe the persisted result after the execution deadline.
    const executionPoll = { timeout: normal.timeouts.runMs + 3000 };
    const successful = await register(worker, normal);
    await worker.act("execution", { id: successful, transition: "queue" });
    await expect
      .poll(async () => (await worker.find(successful))?.state, executionPoll)
      .toBe("autofilled");
    expect(
      (await worker.find(successful))?.attempts[0].report?.mismatches,
    ).toEqual([]);
    const same = await fixtureConfig(site.origin, "same");
    same.url = site.origin + "/same/steps";
    same.pages = [same.pages[0], same.pages[2]];
    same.pages.forEach((page, index) => {
      page.url = same.url;
      page.identity = {
        title: "Same-address application",
        selector: index ? "#last" : "#first",
      };
    });
    const inspected = await worker.act("builder-open", {
      url: same.url,
      approved: true,
    });
    const next = await worker.act("builder-transition", {
      session: inspected.session,
      approved: true,
      current: same.pages[0],
      next: same.pages[1],
      locator: same.pages[0].transition!.locator,
    });
    expect(next.controls.map(({ label }: { label: string }) => label)).toEqual([
      "Notes",
    ]);
    await worker.act("builder-close", { session: inspected.session });
    const id = await register(worker, same);
    await worker.act("execution", { id, transition: "queue" });
    await expect
      .poll(async () => (await worker.find(id))?.state, executionPoll)
      .toBe("autofilled");
    expect((await worker.find(id))?.attempts[0].report?.checked).toEqual([
      "full_name",
      "notes",
    ]);
    for (const [mode, code, saves] of [
      ["identity", "destinationPageChanged", 1],
      ["navigation", "destinationNavigation", 1],
      ["missing", "destinationLocatorMissing", 0],
      ["disabled", "destinationTransitionUnavailable", 0],
      ["ambiguous", "destinationLocatorAmbiguous", 0],
      ["submit-control", "destinationTransitionUnavailable", 0],
      ["timeout", "destinationTransitionTimedOut", 1],
      ["mismatch", "destinationReadbackMismatch", 0],
    ] as const) {
      const config = await fixtureConfig(site.origin, mode);
      config.pages[0].transition!.timeoutMs = 900;
      const before = site.counts().saves;
      const id = await register(worker, config);
      await worker.act("execution", { id, transition: "queue" });
      await expect
        .poll(async () => (await worker.find(id))?.state, executionPoll)
        .toBe("uncertain");
      const issued = (await worker.find(id))!.attempts[0];
      expect(issued.issue).toMatchObject({ code, page: "personal" });
      expect(issued.pages).toHaveLength(1);
      expect(site.counts().saves - before).toBe(saves);
    }
    expect(site.counts()).toMatchObject({ submissions: 0, unsafeRequests: [] });
  } finally {
    await worker.stop();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});

test("abrupt worker stop after an intermediate save leaves the transition uncertain without replay", async ({
  request,
}) => {
  test.setTimeout(45000);
  const state = await mkdtemp(
    join(tmpdir(), "veraflow-sequence-interruption-"),
  );
  const site = await serveMultipage(0);
  let worker = await startWorker(state, request);
  try {
    const config = await fixtureConfig(site.origin, "interrupt");
    config.timeouts.runMs = 45000;
    config.pages[0].timeoutMs = 30000;
    config.pages[0].transition!.timeoutMs = 25000;
    const id = await register(worker, config);
    await worker.act("execution", { id, transition: "queue" });
    await expect.poll(() => site.counts().saves).toBe(1);
    const attempt = (await worker.find(id))!.attempts[0];
    expect(attempt.finished).toBeUndefined();
    expect(attempt.pages).toEqual([
      { page: "personal", stage: "checked", transition: "attempted" },
    ]);
    await worker.stop("SIGKILL");
    worker = await startWorker(state, request);
    await expect
      .poll(async () => (await worker.find(id))?.state)
      .toBe("uncertain");
    await worker.act("stop", { enabled: true });
    await worker.act("stop", { enabled: false });
    const after = (await worker.find(id))!.attempts;
    expect(after).toHaveLength(1);
    expect(after[0].pages).toEqual([
      { page: "personal", stage: "checked", transition: "uncertain" },
    ]);
    expect(site.counts()).toMatchObject({ saves: 1, submissions: 0 });
  } finally {
    await worker.stop();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});

test("visual multipage draft recovery keeps earlier mappings and repairs incomplete conditions", async ({
  page,
  request,
}) => {
  const state = await mkdtemp(join(tmpdir(), "veraflow-draft-recovery-"));
  const site = await serveMultipage(0);
  const worker = await startWorker(state, request);
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    const draft = await fixtureConfig(site.origin);
    draft.pages[1].fields.at(-1)!.when!.equals = "";
    draft.pages[2].fields = [];
    draft.pages[2].transition = {
      locator: { by: "css", value: "" },
      timeoutMs: 5000,
      approved: true,
    };
    draft.pages.push({
      id: "page-4",
      name: "",
      url: "",
      identity: { title: "", selector: "" },
      fields: [],
      timeoutMs: 10000,
    });
    await page.goto(worker.dashboard);
    await page.evaluate((draft) => {
      localStorage.setItem(
        "veraflow-destination-builder-draft-v1",
        JSON.stringify({ config: draft, pageIndex: 3 }),
      );
    }, draft);
    await page.reload();
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const nav = builder.locator(".builder-page-list li");
    await expect(builder.locator("#builder-page-heading")).toHaveText(
      "4 / 4 · Page 4",
    );
    await expect(nav.nth(0)).toContainText("Mappings 1");
    await expect(nav.nth(1)).toContainText("Mappings 5");
    await expect(nav.nth(1)).not.toContainText("Live check passed");
    await builder.locator("#builder-manage > summary").click();
    await builder.getByRole("button", { name: "Remove page" }).click();
    await expect(builder.locator("#builder-page-heading")).toHaveText(
      "3 / 3 · Final review",
    );
    await expect(nav).toHaveCount(3);
    await expect(
      builder
        .getByText("Final page · stop for human review", { exact: true })
        .first(),
    ).toBeVisible();
    await builder.locator("#builder-form").setInputFiles(formPath);
    await expect(builder.locator("#builder-source-status")).toContainText(
      "housing.vf",
    );
    await nav.nth(1).getByRole("button").click();
    await builder
      .locator(".builder-mappings li")
      .filter({ hasText: "Pet description" })
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    await builder.getByRole("button", { name: "Save mapping" }).click();
    await expect(builder.locator("#builder-mapping-feedback")).toContainText(
      "Choose the expected value",
    );
    await builder.locator("#builder-equals").selectOption("true");
    await builder.getByRole("button", { name: "Save mapping" }).click();
    await expect(builder.locator(".builder-mappings li").last()).toContainText(
      "Pets = true",
    );
    await page.reload();
    await page.getByRole("button", { name: "Destination builder" }).click();
    await expect(builder.locator("#builder-page-heading")).toHaveText(
      "2 / 3 · Housing information",
    );
    await expect(nav.nth(1)).toContainText("Mappings 5");
    await expect(nav).toHaveCount(3);
  } finally {
    await worker.stop();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});

test("CLI observes delayed modal controls after approved navigation-only steps; worker fills and retains the page", async ({
  request,
}) => {
  test.setTimeout(45000);
  const state = await mkdtemp(join(tmpdir(), "veraflow-tour-"));
  const site = await serveMultipage(0);
  const worker = await startWorker(state, request);
  try {
    const config = await fixtureConfig(site.origin);
    config.id = "fictional-tour";
    config.url = site.origin + "/normal/tour";
    config.pages = [
      {
        ...config.pages[0],
        url: config.url,
        identity: { title: "Fictional tour request", selector: "#listing" },
        fields: [],
        transition: {
          approved: true,
          locator: { by: "css", value: "#open-tour" },
          timeoutMs: 5000,
        },
      },
      {
        ...config.pages[2],
        url: config.url,
        identity: { title: "Fictional tour request", selector: "#tour" },
        ready: "#notes",
      },
    ];
    const draft = structuredClone(config);
    draft.pages[1].fields = [];
    expect(() => readDestination(JSON.stringify(draft))).toThrow(
      "invalidDestination",
    );
    const definitionPath = join(state, "tour-draft.json");
    await writeFile(definitionPath, JSON.stringify(draft));
    const args = [
      file("scripts/veraflow"),
      "workflow-discover",
      config.url,
      "--destination",
      definitionPath,
      "--acknowledge",
      "--state",
      state,
    ];
    const { stdout } = await promisify(execFile)(process.execPath, args);
    const result = JSON.parse(stdout);
    expect(result.format).toBe("veraflow-destination-discovery");
    expect(
      result.pages.map(({ controls }: { controls: { label: string }[] }) =>
        controls.map(({ label }) => label),
      ),
    ).toEqual([[], ["Notes"]]);
    expect(result.pages[0].transitions).toContainEqual({
      selector: "#open-tour",
      label: "Open tour form",
    });
    expect(stdout).not.toContain("Previous notes");
    const wrongDraft = structuredClone(draft);
    wrongDraft.pages[0].transition!.locator.value = "#missing";
    await writeFile(definitionPath, JSON.stringify(wrongDraft));
    await expect(
      promisify(execFile)(process.execPath, [...args, "--json-errors"]),
    ).rejects.toMatchObject({
      stderr: expect.stringContaining("destinationLocatorMissing"),
    });

    const id = await register(worker, config);
    await worker.act("execution", { id, transition: "queue" });
    await expect
      .poll(async () => (await worker.find(id))?.state, {
        timeout: config.timeouts.runMs + 3000,
      })
      .toBe("autofilled");
    const attempt = (await worker.find(id))!.attempts[0];
    expect(attempt.report).toEqual({ checked: ["notes"], mismatches: [] });
    expect(attempt.pages?.[0]).toMatchObject({ transition: "verified" });
    await worker.act("reveal", { id });
    expect(site.counts()).toMatchObject({
      saves: 0,
      submissions: 0,
      unsafeRequests: [],
    });
  } finally {
    await worker.stop();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});

test("closing the Chromium inspection page reports closure and allows a fresh inspection", async () => {
  const site = await serveMultipage(0);
  const state = await mkdtemp(join(tmpdir(), "veraflow-inspection-closed-"));
  const db = new WorkflowDatabase(state);
  const adapter = new BrowserDestination({ headless: true });
  let closePage: (() => Promise<void>) | undefined;
  const inspection = new DestinationAuthoring(db, async () => {
    const context = await adapter.inspectionContext();
    context.once("page", (page) => {
      closePage = () => page.close();
    });
    return context;
  });
  try {
    const url = site.origin + "/normal/tour";
    const origin = "http://127.0.0.1:49337";
    const first = await inspection.open(url, origin, true);
    await closePage!();
    await expect(
      inspection.handle("builder-refresh", { session: first.session }, origin),
    ).rejects.toThrow("inspectionClosed");
    const second = await inspection.open(url, origin, true);
    expect(second.session).not.toBe(first.session);
    expect(second.transitions).toContainEqual({
      selector: "#open-tour",
      label: "Open tour form",
    });
  } finally {
    await inspection.close();
    await adapter.close();
    db.close();
    await site.close();
    await rm(state, { recursive: true, force: true });
  }
});
