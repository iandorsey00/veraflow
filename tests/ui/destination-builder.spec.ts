import { test, expect, type Page } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { serveDestinations } from "../../examples/source/destinations/serve";
import { BrowserDestination } from "../../src/workflow/destination";
import { DestinationAuthoring } from "../../src/workflow/destination-authoring";
import { WorkflowDatabase } from "../../src/workflow/store";
import { WorkflowWorker } from "../../src/workflow/worker";
import { startDashboard } from "../../src/workflow/dashboard";
import {
  changeExecution,
  findInstance,
  verifyValue,
} from "../../src/workflow/engine";
import { readDestination } from "../../src/workflow/spec";

test.use({
  browserName:
    process.env.VERAFLOW_AUTHORING_WEBKIT === "1" ? "webkit" : "chromium",
});

const demo = new URL("../../examples/source/destinations/", import.meta.url);

class TestBrowser extends BrowserDestination {
  pages: Page[] = [];
  override async inspectionContext() {
    const context = await super.inspectionContext();
    context.on("page", (page) => this.pages.push(page));
    return context;
  }
}

async function setup() {
  const folder = await mkdtemp(join(tmpdir(), "veraflow-authoring-"));
  const db = new WorkflowDatabase(folder);
  const browser = new TestBrowser({ headless: true });
  const worker = new WorkflowWorker(db, undefined, browser, () => {}, 30);
  await worker.start();
  const dashboard = await startDashboard(db, worker, 0);
  const stop = new AbortController();
  const run = worker.run(stop.signal);
  return {
    folder,
    db,
    browser,
    dashboard,
    async close() {
      stop.abort();
      await run;
      await dashboard.close();
      await worker.close();
      db.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

test("interactive builder exports and registers two destinations for the existing worker", async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  const styleErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (entry) => {
    if (/style-src|inline style|apply a stylesheet/i.test(entry.text()))
      styleErrors.push(entry.text());
  });
  await page.addInitScript(() => {
    const violations: string[] = [];
    window.addEventListener("securitypolicyviolation", (event) => {
      if (event.effectiveDirective.startsWith("style"))
        violations.push(event.effectiveDirective + " " + event.blockedURI);
    });
    Object.defineProperty(window, "veraflowStyleViolations", {
      value: violations,
    });
  });
  const local = await setup();
  const site = await serveDestinations(0);
  const { db, browser, dashboard } = local;
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    const auth = dashboard.accessUrl.split("#")[1];
    const localAction = async (action: string, payload: object) => {
      const result = await page.request.post(dashboard.origin + "/api", {
        headers: { Authorization: "Bearer " + auth, Origin: dashboard.origin },
        data: { action, ...payload },
      });
      expect(result.ok()).toBe(true);
      return result.json();
    };
    await page.goto(dashboard.accessUrl);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const button = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    const fill = async (id: string, value: string) => {
      const advanced = builder.locator("#builder-advanced");
      const closed = !(await advanced.evaluate(
        (detail: HTMLDetailsElement) => detail.open,
      ));
      if (id === "id" && closed) await advanced.locator("summary").click();
      await builder.locator("#builder-" + id).fill(value);
      await builder.locator("#builder-" + id).blur();
      if (id === "id" && closed) await advanced.locator("summary").click();
    };
    for (const kind of ["housing", "employment"] as const) {
      const form = await readFile(new URL(kind + ".vf", demo));
      await builder.locator("#builder-form").setInputFiles({
        name: kind + ".vf",
        mimeType: "text/plain",
        buffer: form,
      });
      await expect(builder).toContainText("Native fields available");
      await fill("id", kind + "-interactive");
      await fill("url", site.origin + "/" + kind + ".html");
      await button("Open inspection browser").click();
      await expect(
        builder.getByRole("heading", { name: "Discovered controls" }),
      ).toBeVisible();
      const inspected = browser.pages.at(-1)!;
      if (kind === "housing") {
        const property = inspected.locator("#property");
        const previous = await property.inputValue();
        await property.click();
        await property.press("ArrowDown");
        await expect(property).toHaveValue(previous);
        const furnishings = inspected.getByLabel("Unfurnished", {
          exact: true,
        });
        await expect(furnishings).toBeChecked();
        await inspected.getByLabel("Furnished", { exact: true }).click();
        await expect(furnishings).toBeChecked();
      }
      const fields =
        kind === "housing"
          ? [
              ["Applicant", "full_name"],
              ["Budget", "budget"],
              ["Property", "property"],
              ["Furnishing", "furnishing"],
              ["Pets", "has_pets"],
              ["Pet description", "pet_description"],
              ["Notes", "notes"],
            ]
          : [
              ["Candidate name", "full_name"],
              ["Proposed role", "job_title"],
              ["Profile details", "notes"],
            ];
      for (const [name, id] of fields) {
        if (id === "has_pets") {
          const pets = inspected.getByLabel("Pets", { exact: true });
          await pets.click();
          await expect(pets).not.toBeChecked();
          expect(
            await inspected.locator('div[aria-hidden="true"]').count(),
          ).toBeGreaterThan(0);
          await page.bringToFront();
          await expect(button("Pets")).toHaveAttribute("aria-pressed", "true");
        } else if (id === "pet_description") {
          await button("Interact manually").click();
          await inspected.getByLabel("Pets", { exact: true }).check();
          await expect(inspected.getByLabel("Pet description")).toBeEnabled();
          await button("Return to selection mode").click();
          await button("Pet description").click();
        } else await button(name).click();
        await expect(button(name)).toHaveAttribute("aria-pressed", "true");
        await button("Map selected control").click();
        await builder.locator("#builder-field").selectOption(id);
        if (id === "property") {
          await expect(
            builder.locator('[data-choice="apartment"] option[value="APT"]'),
          ).toContainText("Suggested");
          await button("Save mapping").click();
          await expect(
            builder.locator('[aria-invalid="true"][data-choice]'),
          ).toHaveCount(2);
          await expect(
            builder.locator("#builder-mapping-feedback"),
          ).toContainText("each marked native value");
          await builder
            .locator('[data-choice="apartment"]')
            .selectOption("APT");
          await builder.locator('[data-choice="house"]').selectOption("HOUSE");
        }
        if (id === "furnishing") {
          await expect(
            builder.locator('[data-choice="furnished"]'),
          ).toHaveValue("");
          await builder.locator('[data-choice="furnished"]').selectOption("F");
          await builder
            .locator('[data-choice="unfurnished"]')
            .selectOption("U");
        }
        if (id === "pet_description") {
          await builder.locator("#builder-condition").selectOption("has_pets");
          await builder.locator("#builder-equals").selectOption("true");
          await builder.locator("#builder-dynamic").check();
        }
        if (kind === "housing" && id === "notes") {
          await builder.locator("#builder-field").selectOption("budget");
          await button("Save mapping").click();
          await expect(builder.locator("#builder-mapping-feedback")).toHaveText(
            "This native field already has a mapping.",
          );
          await builder.locator("#builder-field").selectOption("notes");
          await inspected
            .getByLabel("Pet description", { exact: true })
            .click();
          await page.bringToFront();
          await button("Save mapping").click();
          await expect(
            builder.locator("#builder-mapping-feedback"),
          ).toContainText("selected destination control changed");
          await expect(builder.locator("#builder-field")).toHaveValue("notes");
          await expect(builder.locator(".builder-mappings li")).toHaveCount(6);
          await expect(
            builder.locator("#builder-selected-label"),
          ).toContainText("Pet description");
          await button("Cancel").click();
          await button("Map selected control").click();
          await builder.locator("#builder-field").selectOption("notes");
          await button("Save mapping").click();
          await expect(
            builder.locator("#builder-mapping-feedback"),
          ).toContainText(/Notes.*target is also used by.*Pet description/);
          await expect(builder.locator(".builder-mappings li")).toHaveCount(6);
          await button("Cancel").click();
          await button("Notes").click();
          await button("Map selected control").click();
          await builder.locator("#builder-field").selectOption("notes");
        }
        await button("Save mapping").click();
        await expect(builder.locator(".builder-mapping")).toHaveCount(0);
        if (id === "property") {
          await builder
            .locator(".builder-mappings li")
            .filter({ hasText: "Property" })
            .getByRole("button", { name: "Edit", exact: true })
            .click();
          await builder.locator('[data-choice="apartment"]').selectOption("");
          await button("Save mapping").click();
          await expect(
            builder.locator("#builder-mapping-feedback"),
          ).toBeFocused();
          await expect(builder.locator('[data-choice="house"]')).toHaveValue(
            "HOUSE",
          );
          await builder
            .locator('[data-choice="apartment"]')
            .selectOption("APT");
          await button("Save mapping").click();
          await expect(builder.locator(".builder-mapping")).toHaveCount(0);
        }
      }
      const issue = builder.locator("#builder-issues");
      if (kind === "housing") {
        const petDetails = builder.locator(".builder-mappings li").nth(5);
        await petDetails.getByRole("button", { name: "Move up" }).click();
        await button("Validate destination").click();
        await expect(issue).toContainText(/move the controlling field/i);
        await builder
          .locator(".builder-mappings li")
          .nth(4)
          .getByRole("button", { name: "Move down" })
          .click();
      }
      await button("Validate destination").click();
      await expect(builder.locator("#builder-status")).toContainText(
        "Validated for the current page",
      );
      const downloading = page.waitForEvent("download");
      await button("Export destination").click();
      const path = await (await downloading).path();
      const pin = readDestination(await readFile(path!, "utf8"));
      if (pin.config.version !== 1)
        throw Error("Expected a single-page destination");
      expect(pin.config.fields).toHaveLength(fields.length);
      if (kind === "housing") {
        expect(
          pin.config.fields.find(({ fieldId }) => fieldId === "notes")?.locator
            .value,
        ).toBe("#notes");
        expect(
          pin.config.fields.find(({ fieldId }) => fieldId === "pet_description")
            ?.locator.value,
        ).toBe("#pet-details");
      }
      const json5 = "// existing destination\n" + JSON.stringify(pin.config);
      expect(
        (await localAction("builder-import", { source: json5 })).fingerprint,
      ).toBe(pin.fingerprint);
      await builder.locator("#builder-registration > summary").click();
      await button("Register workflow").click();
      await expect(builder.locator("#builder-status")).toContainText(
        "Workflow registered",
      );
      const workflowId = kind + "-interactive";
      expect(
        db.read().definitions.find(({ workflow }) => workflow.id === workflowId)
          ?.destinationAuthorized,
      ).toBeUndefined();
      const source = JSON.parse(
        await readFile(new URL(kind + ".source.json", demo), "utf8"),
      );
      if (kind === "employment") source.job_title = "软件架构师";
      let instanceId: string;
      if (kind === "housing") {
        const editor = page.locator("#editor");
        await page
          .getByRole("button", { name: "New instance", exact: true })
          .click();
        await editor.locator("input[type=file]").setInputFiles({
          name: "housing.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(source)),
        });
        // Submit twice in the same turn as if an operator repeated the action.
        await editor.locator("form").evaluate((form: HTMLFormElement) => {
          form.requestSubmit();
          form.requestSubmit();
        });
        await expect(page.locator("#feedback")).toHaveText("Instance created.");
        const instances = db.read().instances;
        expect(instances).toHaveLength(1);
        instanceId = instances[0].id;
        const article = page.locator("#instance-" + instanceId);
        await expect(article).toBeFocused();
        await expect(article).toContainText("Instance created.");
        await expect(builder.locator(".builder-mappings li")).toHaveCount(7);
        await expect(
          article.getByRole("button", { name: "Queue autofill" }),
        ).toHaveCount(0);
        await article.locator('[data-action="verify"]').click();
        await editor.locator('textarea[name="candidate"]').fill("陈 Example");
        await editor.locator("#save").click();
        await expect(
          article.getByRole("button", { name: "Queue autofill" }),
        ).toHaveCount(0);
        await article
          .getByRole("button", { name: "Authorize destination" })
          .click();
        await editor.getByRole("checkbox").check();
        await editor.locator("#save").click();
        await article.getByRole("button", { name: "Queue autofill" }).click();
      } else {
        const instance = await localAction("create", {
          id: workflowId,
          source: JSON.stringify(source),
        });
        instanceId = instance.id;
        expect(
          findInstance(db.read(), instanceId).issues.map(({ code }) => code),
        ).toContain("verificationRequired");
        await db.update((state) =>
          verifyValue(state, instanceId, "job_title", "软件架构师"),
        );
        await db.update((state) => changeExecution(state, instanceId, "queue"));
        expect(findInstance(db.read(), instanceId).attempts).toEqual([]);
        await localAction("destination-authorization", {
          id: workflowId,
          revision: "1",
          fingerprint: pin.fingerprint,
          enabled: true,
          acknowledge: true,
        });
      }
      const current = () => findInstance(db.read(), instanceId);
      await expect
        .poll(() => Boolean(current().attempts.at(-1)?.finished), {
          timeout: pin.config.timeouts.runMs + 3000,
        })
        .toBe(true);
      expect(current().state).toBe("autofilled");
      expect(current().attempts[0].report).toEqual({
        checked: fields.map(([, id]) => id),
        mismatches: [],
      });
      await expect(
        browser.reviewPage(instanceId)!.locator("#submission"),
      ).toHaveText("Not submitted");
      if (kind === "housing") {
        await expect(
          browser.reviewPage(instanceId)!.locator("#budget"),
        ).toHaveValue("+001.250e2");
        await builder.locator("#builder-workflow").selectOption({
          label: pin.config.name + " · 1",
        });
        await expect(builder.locator("#builder-source-status")).toContainText(
          "Loaded workflow",
        );
        await expect(
          builder.locator("#builder-source-status"),
        ).not.toContainText("housing.vf");
        await fill("name", "Housing revision two");
        await button("Validate destination").click();
        await expect(issue).toContainText(/revision/i);
        await builder.locator("#builder-advanced > summary").click();
        await button("Start a new destination revision").click();
        await button("Close inspection browser").click();
        await button("Validate destination").click();
        await button("Reopen inspection browser").click();
        await button("Validate destination").click();
        await expect(issue).toContainText(
          /Pet description.*Pets = true.*Interact manually/,
        );
        const reopened = browser.pages.at(-1)!;
        await button("Interact manually").click();
        await reopened.getByLabel("Pets", { exact: true }).check();
        await expect(reopened.getByLabel("Pet description")).toBeEnabled();
        await button("Return to selection mode").click();
        await button("Validate destination").click();
        await expect(builder.locator("#builder-status")).toContainText(
          "Validated for the current page",
        );
        await builder.locator("#builder-registration > summary").click();
        await button("Register workflow").click();
        await expect(builder.locator("#builder-status")).toContainText(
          "Workflow registered",
        );
        const revisions = db
          .read()
          .definitions.filter(({ workflow }) => workflow.id === workflowId);
        expect(
          revisions.map(({ workflow, destinationAuthorized }) => ({
            revision: workflow.revision,
            fingerprint: workflow.destination.config
              ? workflow.destination.fingerprint
              : undefined,
            destinationAuthorized,
          })),
        ).toEqual([
          {
            revision: "1",
            fingerprint: pin.fingerprint,
            destinationAuthorized: pin.fingerprint,
          },
          {
            revision: "2",
            fingerprint: expect.not.stringMatching(pin.fingerprint),
            destinationAuthorized: undefined,
          },
        ]);
        expect(current().attempts).toHaveLength(1);
        await button("Open pinned destination").click();
        await expect(builder.locator("#builder-name")).toHaveValue(
          pin.config.name,
        );
        await expect(builder.locator("#builder-revision")).toHaveValue("1");
      }
      const advanced = builder.locator("#builder-advanced");
      if (
        !(await advanced.evaluate(
          (details: HTMLDetailsElement) => details.open,
        ))
      )
        await advanced.locator("summary").click();
      await button("Clear draft").click();
      await expect(builder.locator("#builder-id")).toHaveValue("");
    }
    expect(runtimeErrors).toEqual([]);
    expect(styleErrors).toEqual([]);
    expect(
      await page.evaluate(() => Reflect.get(window, "veraflowStyleViolations")),
    ).toEqual([]);
    await page.evaluate(() => {
      const inline = document.createElement("style");
      inline.textContent = "body { display: none }";
      document.head.append(inline);
    });
    await expect
      .poll(() =>
        page.evaluate(() => Reflect.get(window, "veraflowStyleViolations")),
      )
      .toContain("style-src-elem inline");
  } finally {
    await local.close();
    await site.close();
  }
});

test("inspection filters sensitive data and blocks navigation; durable drafts reopen", async ({
  page,
}) => {
  const local = await setup();
  let requests = 0;
  const site = createServer((req, res) => {
    if (req.url !== "/form") {
      requests++;
      return res.writeHead(204).end();
    }
    res.writeHead(200, {
      "Content-Type": "text/html",
      "Content-Security-Policy": "style-src 'self'",
    });
    res.end(`<title>Inspection test</title><main id="main"><form>
      <label for="a">Duplicate</label><input id="a" value="current-private-text">
      <label for="b">Duplicate</label><input id="b" disabled>
      <label for="memo">&lt;img src=x&gt;</label><textarea id="memo" readonly>private note</textarea>
      <label>Wrapped note <textarea name="wrapped">wrapped-secret</textarea></label>
      <input aria-label="Named only" name="semantic">
      <input hidden id="invisible" aria-label="Invisible" name="hidden-control">
      <input type="password" aria-label="Password">
      <input autocomplete="cc-number" aria-label="Card">
      <input type="hidden" value="private token">
      <input type="number" aria-label="Unsupported numeric input">
      <button type="submit">Submit</button></form>
      <a href="/elsewhere">Leave page</a></main>`);
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = site.address() as import("node:net").AddressInfo;
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await page.goto(local.dashboard.accessUrl);
    const builder = page.locator("#destination-builder");
    await page.getByRole("button", { name: "Destination builder" }).click();
    await builder
      .locator("#builder-url")
      .fill("http://127.0.0.1:" + address.port + "/form");
    await builder
      .getByRole("button", { name: "Open inspection browser" })
      .click();
    await expect(
      builder.getByText("Unsupported controls omitted", { exact: false }),
    ).toBeVisible();
    await expect(
      builder.getByRole("button", { name: "<img src=x>", exact: true }),
    ).toBeVisible();
    expect(await builder.locator("img").count()).toBe(0);
    await expect(builder).not.toContainText(
      /Password|private|wrapped-secret|Card/,
    );
    const inspected = local.browser.pages[0];
    const inspectionStyles: string[] = [];
    inspected.on("console", (entry) => {
      if (/style-src|inline style|apply a stylesheet/i.test(entry.text()))
        inspectionStyles.push(entry.text());
    });
    await builder.getByRole("button", { name: "Named only" }).click();
    await expect(inspected.locator('div[aria-hidden="true"]')).toBeVisible();
    expect(inspectionStyles).toEqual([]);
    await inspected.getByRole("button", { name: "Submit" }).click();
    await expect(inspected.locator("#a")).toHaveValue("current-private-text");
    expect(requests).toBe(0);
    await builder.getByRole("button", { name: "Interact manually" }).click();
    await inspected.getByRole("link", { name: "Leave page" }).click();
    await builder
      .getByRole("button", { name: "Return to selection mode" })
      .click();
    await expect(builder.locator("#builder-status")).toContainText(
      /navigation|closed/i,
    );
    expect(requests).toBe(0);
    await builder.locator("#builder-advanced > summary").click();
    await builder.locator("#builder-id").fill("recover-local");
    await builder.locator("#builder-id").blur();
    await builder.locator("#builder-raw").fill("// Unfinished JSON5 edit");
    await page.reload();
    await page.getByRole("button", { name: "Destination builder" }).click();
    await expect(builder.locator("#builder-id")).toHaveValue("recover-local");
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.evaluate(() => {
      const heading = document.querySelector<HTMLElement>("#builder-heading")!;
      heading.focus();
      Object.defineProperty(heading, "dataset", { value: undefined });
      document.getElementById("language")!.click();
    });
    await expect(builder.locator("#builder-heading")).toBeFocused();
    await expect(builder.locator("#builder-heading")).toHaveText(
      "目标配置向导",
    );
    expect(errors).toEqual([]);
    await page.getByRole("button", { name: "English" }).click();

    await expect(builder.locator("#builder-source-status")).toContainText(
      "Choose a blank form or registered workflow",
    );
    await builder.locator("#builder-advanced > summary").click();
    await expect(builder.locator("#builder-raw")).toHaveValue(
      "// Unfinished JSON5 edit",
    );
    await page.getByRole("button", { name: "简体中文" }).click();
    await expect(
      builder.getByRole("heading", { name: "目标配置向导" }),
    ).toBeVisible();
  } finally {
    await local.close();
    await new Promise<void>((resolve) => site.close(() => resolve()));
  }
});

test("inspection preflight identifies invalid locators, identity, controls and choices", async ({
  request,
}) => {
  const local = await setup();
  const site = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<title>Validation fixture</title><form id="fixture">
      <label for="first">Applicant</label><input id="first" required>
      <label for="second">Applicant</label><input id="second" disabled>
      <label>Property <select data-qa="property"><option value="APT">Apartment</option><option value="HOUSE" disabled>House</option></select></label>
      <label>Notes <textarea name="notes" readonly></textarea></label>
      <label>Hidden <input name="concealed" hidden></label>
      <input type="email" id="email" aria-label="Email">
      <input type="url" id="website" aria-label="Website">
      <input type="tel" id="phone" aria-label="Phone">
      <input type="search" id="search" aria-label="Search">
      </form>`);
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = site.address() as import("node:net").AddressInfo;
  const url = "http://127.0.0.1:" + address.port + "/form";
  const route = local.dashboard.origin + "/api";
  const headers = {
    Authorization: "Bearer " + local.dashboard.accessUrl.split("#")[1],
    Origin: local.dashboard.origin,
  };
  const action = (action: string, data: object) =>
    request.post(route, { headers, data: { action, ...data } });
  try {
    expect(
      (
        await request.post(route, {
          headers: { Origin: local.dashboard.origin },
          data: { action: "builder-open", url, approved: true },
        })
      ).ok(),
    ).toBe(false);
    expect((await action("builder-open", { url })).ok()).toBe(false);
    expect(
      (
        await action("builder-open", {
          url: local.dashboard.origin,
          approved: true,
        })
      ).ok(),
    ).toBe(false);
    const opened = await action("builder-open", { url, approved: true });
    expect(opened.ok()).toBe(true);
    const pageInfo = await opened.json();
    const { session, controls } = pageInfo;
    expect(controls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Applicant",
          elementId: "first",
          required: true,
          candidates: [{ by: "css", value: "#first" }],
        }),
        expect.objectContaining({
          label: "Applicant",
          elementId: "second",
          enabled: false,
        }),
        expect.objectContaining({
          label: "Notes",
          readOnly: true,
          name: "notes",
        }),
        expect.objectContaining({ label: "Hidden", visible: false }),
        expect.objectContaining({
          label: "Property",
          attributes: [{ name: "data-qa", value: "property" }],
        }),
        ...["email", "url", "tel", "search"].map((type) =>
          expect.objectContaining({ type, action: "fill" }),
        ),
      ]),
    );
    const form = await readFile(new URL("housing.vf", demo), "utf8");
    const config = {
      format: "veraflow-destination",
      version: 1,
      id: "fixture",
      name: "Fixture",
      revision: "1",
      url,
      identity: { title: "Validation fixture", selector: "#fixture" },
      policy: {
        readback: "required",
        submission: "manual",
        navigation: "exact",
        sideEffects: "authorization-required",
      },
      timeouts: { fieldMs: 2500, runMs: 30000 },
      fields: [
        {
          fieldId: "full_name",
          action: "fill",
          locator: { by: "css", value: "#first" },
        },
      ],
    };
    const validate = async (overrides: object) => {
      const response = await action("builder-validate", {
        session,
        form,
        config: { ...config, ...overrides },
      });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    expect((await validate({})).issues).toEqual([]);
    expect(
      (
        await validate({
          fields: [
            {
              fieldId: "property",
              action: "select",
              locator: { by: "css", value: "[data-qa=property]" },
              valueMap: {},
            },
          ],
        })
      ).issues,
    ).toEqual([
      {
        code: "inspectionSchemaProperty",
        field: "property",
        property: "valueMap",
      },
    ]);
    expect(
      (await validate({ identity: { ...config.identity, selector: "#first" } }))
        .issues,
    ).toContainEqual({ code: "destinationPageChanged" });
    const invalid = await validate({
      fields: [
        {
          fieldId: "full_name",
          action: "fill",
          locator: { by: "label", value: "Applicant" },
        },
        {
          fieldId: "has_pets",
          action: "checkbox",
          locator: { by: "css", value: "#first" },
        },
        {
          fieldId: "budget",
          action: "fill",
          locator: { by: "css", value: "#first" },
        },
        {
          fieldId: "notes",
          action: "fill",
          locator: { by: "css", value: "[name=notes]" },
        },
        {
          fieldId: "property",
          action: "select",
          locator: { by: "css", value: "[data-qa=property]" },
          valueMap: { apartment: "APT", house: "HOUSE" },
        },
      ],
    });
    expect(invalid.pinned).toBeUndefined();
    expect(invalid.issues).toEqual(
      expect.arrayContaining([
        { field: "full_name", code: "inspectionLocator" },
        {
          field: "budget",
          code: "inspectionDuplicateControl",
          otherField: "has_pets",
        },
        { field: "has_pets", code: "destinationControlIncompatible" },
        { field: "notes", code: "destinationControlIncompatible" },
        {
          field: "property",
          code: "inspectionChoiceMapping",
          optionId: "house",
          property: "valueMap",
        },
      ]),
    );
    expect((await action("builder-close", { session })).ok()).toBe(true);
    expect((await action("builder-refresh", { session })).ok()).toBe(false);
  } finally {
    await local.close();
    await new Promise<void>((resolve) => site.close(() => resolve()));
  }
});

test("inspection startup, navigation, initialization and discovery report safe diagnostics", async () => {
  const folder = await mkdtemp(
    join(tmpdir(), "veraflow-inspection-diagnostics-"),
  );
  const db = new WorkflowDatabase(folder);
  const browser = new TestBrowser({ headless: true });
  const diagnostics: string[] = [];
  let failure = "";
  const secret = "fictional-private-diagnostic";
  const authoring = new DestinationAuthoring(
    db,
    async () => {
      if (failure === "startup") throw Error(secret);
      const context = await browser.inspectionContext();
      if (failure === "initialization") {
        const addInitScript = context.addInitScript.bind(context);
        context.addInitScript = () =>
          addInitScript({ content: `throw new ReferenceError("${secret}");` });
      }
      return context;
    },
    (diagnostic) => diagnostics.push(diagnostic),
  );
  const site = createServer((_req, res) => {
    if (failure === "navigation")
      return res.writeHead(302, { Location: "/elsewhere" }).end();
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<title>Diagnostic fixture</title><form><input id="example"></form>
      ${failure === "discovery" ? `<script>document.querySelectorAll = () => { throw new TypeError("${secret}"); };</script>` : ""}`);
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = site.address() as import("node:net").AddressInfo;
  const origin = "http://127.0.0.1:" + address.port;
  try {
    const scenarios = [
      ["startup", "destinationBrowserUnavailable"],
      ["navigation", "destinationNavigation"],
      ["initialization", "inspectionInitializationFailed"],
      ["discovery", "inspectionDiscoveryFailed"],
    ];
    for (const [stage, code] of scenarios) {
      failure = stage;
      await expect(
        authoring.handle(
          "builder-open",
          {
            url: origin + "/form",
            approved: true,
          },
          "",
        ),
      ).rejects.toThrow(code);
      expect(diagnostics.at(-1)).toContain(`${stage}: ${code}`);
      if (stage === "initialization")
        expect(diagnostics.at(-1)).toContain("(ReferenceError)");
      expect(diagnostics.at(-1)).not.toContain(secret);
      expect(diagnostics.at(-1)).not.toContain(origin);
    }
  } finally {
    await authoring.close();
    await browser.close();
    db.close();
    await new Promise<void>((resolve) => site.close(() => resolve()));
    await rm(folder, { recursive: true, force: true });
  }
});

test("interactive discovery captures a modal without mappings and shares only observed metadata", async ({
  page,
}) => {
  const local = await setup();
  const site = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html");
    if (req.url === "/denied")
      return res
        .writeHead(403)
        .end("<title>Unavailable</title><main>For this fixture</main>");
    if (req.url?.startsWith("/denied-title"))
      return res.end("<title>Access to this page has been denied</title>");
    res.end(`<title>Fictional listing</title><main id="listing">
      <button id="tour" type="button">Open tour form</button>
      <script>
        document.querySelector("#tour").onclick = () => {
          document.querySelector("main").insertAdjacentHTML("beforeend", \`
            <section id="tour-form" role="dialog">
              <label>Notes <textarea required id="notes">fictional-private-value</textarea></label>
              <label>Time <select id="time"><option value="am">Morning</option></select></label>
              <input type="hidden" value="fictional-hidden-token">
              <input aria-label="API key" value="fictional-api-key">
            </section>\`);
        };
      </script>
    </main>`);
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const { port } = site.address() as import("node:net").AddressInfo;
  const origin = "http://127.0.0.1:" + port;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text: string) {
          if (document.body.dataset.clipboardBlocked) throw Error("Blocked");
          document.body.dataset.copiedDiscovery = text;
        },
      },
    });
  });
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await page.goto(local.dashboard.accessUrl);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    const button = (name: string) =>
      builder.getByRole("button", { name, exact: true });
    const url = builder.locator("#builder-url");
    await url.fill(origin + "/listing");
    await button("Open inspection browser").click();
    await expect(builder.locator("#builder-source-status")).toContainText(
      "Choose a blank form",
    );
    await button("Capture current state").click();
    await expect(builder).toContainText("Captured states · 1");
    await button("Interact manually").click();
    await local.browser.pages[0]
      .getByRole("button", { name: "Open tour form" })
      .click();
    await button("Capture current state").click();
    await expect(builder).toContainText("Captured states · 2");
    await button("Copy discovery JSON").click();
    await expect(builder.locator("#builder-discovery-feedback")).toHaveText(
      "Discovery JSON copied to the clipboard.",
    );
    const copied = (await page
      .locator("body")
      .getAttribute("data-copied-discovery"))!;
    const report = JSON.parse(copied);
    expect(report).toMatchObject({
      format: "veraflow-destination-discovery",
      version: 1,
      kind: "observations",
    });
    expect(report.pages.map(({ url }: { url: string }) => url)).toEqual([
      origin + "/listing",
      origin + "/listing",
    ]);
    expect(report.pages[0].controls).toEqual([]);
    expect(report.pages[0].transitions).toContainEqual({
      selector: "#tour",
      label: "Open tour form",
    });
    expect(report.pages[1].controls).toEqual([
      expect.objectContaining({
        label: "Notes",
        type: "textarea",
        required: true,
        candidates: expect.arrayContaining([{ by: "css", value: "#notes" }]),
      }),
      expect.objectContaining({
        label: "Time",
        choices: [{ label: "Morning", value: "am", enabled: true }],
      }),
    ]);
    expect(report.pages[1].markers).toContainEqual({
      selector: "#tour-form",
      tag: "section",
    });
    expect(copied).not.toMatch(
      /fictional-(?:private-value|hidden-token|api-key|url-token)|"session"|"approved"|"selected"/,
    );
    await page.evaluate(() => {
      document.body.dataset.clipboardBlocked = "1";
    });
    await button("Copy discovery JSON").click();
    await expect(builder.locator("#builder-discovery-feedback")).toContainText(
      "Clipboard unavailable",
    );
    const download = page.waitForEvent("download");
    await button("Download discovery JSON").click();
    expect(
      JSON.parse(await readFile((await (await download).path())!, "utf8")),
    ).toEqual(report);
    await button("Close inspection browser").click();
    await expect(button("Copy discovery JSON")).toBeVisible();
    await button("Clear captured states").click();

    await url.fill(origin + "/denied-title");
    await button("Open inspection browser").click();
    await expect(builder.locator("#builder-status")).toContainText(
      "The destination refused or limited access",
    );
    await expect(button("Copy discovery JSON")).toHaveCount(0);
    const cli = fileURLToPath(
      new URL("../../scripts/veraflow", import.meta.url),
    );
    // Playwright sets FORCE_COLOR while the calling environment can set
    // NO_COLOR. Keep Node's conflicting color warning out of this CLI check.
    const env = { ...process.env };
    delete env.FORCE_COLOR;
    delete env.NO_COLOR;
    const denied = await promisify(execFile)(
      process.execPath,
      [
        cli,
        "workflow-discover",
        origin + "/denied",
        "--acknowledge",
        "--state",
        local.folder,
        "--json-errors",
      ],
      { env },
    ).catch((error: { stdout: string; stderr: string; code: number }) => error);
    expect(denied.stdout).toBe("");
    expect(denied).toMatchObject({ code: 1 });
    expect(JSON.parse(denied.stderr)).toMatchObject({
      format: "veraflow-error",
      error: { code: "inspectionAccessDenied" },
    });
  } finally {
    await local.close();
    await new Promise<void>((resolve) => site.close(() => resolve()));
  }
});
