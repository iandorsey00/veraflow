import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveDestinations } from "../../examples/source/destinations/serve";

const root = new URL("../../", import.meta.url);

test("source-checkout worker initializes and keeps a live destination inspection", async ({
  page,
}) => {
  const state = await mkdtemp(join(tmpdir(), "veraflow-inspection-runtime-"));
  const site = await serveDestinations(0);
  // Run the supported CLI loader in a separate process. The test runner must
  // not transpile the worker or provide its inspection browser.
  const worker = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("scripts/veraflow", root)),
      "workflow-worker",
      "--state",
      state,
      "--dashboard-port",
      "0",
      "--headless",
    ],
    { cwd: fileURLToPath(root), stdio: ["ignore", "pipe", "pipe"] },
  );
  let startup = "";
  let diagnostic = "";
  let launchError = false;
  worker.stdout.setEncoding("utf8").on("data", (chunk) => {
    startup += chunk;
  });
  worker.stderr.setEncoding("utf8").on("data", (chunk) => {
    diagnostic += chunk;
  });
  worker.on("error", () => {
    launchError = true;
  });
  const exited = new Promise<void>((resolve) =>
    worker.once("close", () => resolve()),
  );
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    let dashboard = "";
    await expect
      .poll(
        () => {
          if (launchError || worker.exitCode !== null) return "worker exited";
          try {
            const ready = JSON.parse(startup);
            dashboard = ready.dashboard;
            return ready.format;
          } catch {
            return "starting";
          }
        },
        { timeout: 10000 },
      )
      .toBe("veraflow-workflow-worker");

    await page.goto(dashboard);
    await page.getByRole("button", { name: "Destination builder" }).click();
    const builder = page.locator("#destination-builder");
    await builder
      .locator("#builder-form")
      .setInputFiles(
        fileURLToPath(new URL("examples/source/destinations/housing.vf", root)),
      );
    const source = builder.locator("#builder-source-status");
    await expect(source).toContainText("housing.vf");
    await expect(source).toContainText("Native fields available · 7");
    await page
      .getByLabel("Replace form", { exact: true })
      .setInputFiles(
        fileURLToPath(
          new URL("examples/source/destinations/employment.vf", root),
        ),
      );
    await expect(source).toContainText("employment.vf");
    await expect(source).toContainText("Native fields available · 3");
    await builder
      .locator("#builder-form")
      .setInputFiles(
        fileURLToPath(new URL("examples/source/destinations/housing.vf", root)),
      );
    await expect(source).toContainText("housing.vf");
    await builder.locator("#builder-advanced > summary").click();
    await builder.locator("#builder-id").fill("runtime-housing");
    await builder.locator("#builder-advanced > summary").click();
    await builder.locator("#builder-url").fill(site.origin + "/housing.html");
    await builder
      .getByRole("button", { name: "Open inspection browser" })
      .click();

    const controls = builder.locator(".builder-controls button");
    await expect(controls).toHaveText([
      "Applicant",
      "Budget",
      "Property",
      "Pets",
      "Notes",
      "Furnishing",
    ]);
    const pets = builder.getByRole("button", { name: "Pets", exact: true });
    await pets.click();
    await expect(pets).toHaveAttribute("aria-pressed", "true");
    await expect(
      builder.getByRole("button", { name: "Map selected control" }),
    ).toBeVisible();
    await builder.getByRole("button", { name: "Refresh controls" }).click();
    await expect(pets).toHaveAttribute("aria-pressed", "true");
    await expect(source).toContainText("housing.vf");
    await builder
      .getByRole("button", { name: "Close inspection browser" })
      .click();
    await expect(controls).toHaveCount(0);
    expect(diagnostic).not.toContain("destination inspection");
  } finally {
    const stop = setTimeout(() => worker.kill("SIGKILL"), 3000);
    worker.kill("SIGTERM");
    try {
      await exited;
    } finally {
      clearTimeout(stop);
      await site.close();
      await rm(state, { recursive: true, force: true });
    }
  }
});
