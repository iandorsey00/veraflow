import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const fixture = (name: string) =>
  readFile(
    new URL("../../examples/source/guided-entry/" + name, import.meta.url),
  );

test("Guided Entry copies on request, retains position on failure and pauses at the current answer", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:1420/"))
      external.push(request.url());
  });
  await page.route("**/src/platform.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
        platform.copy = async (text) => {
          if (document.body.dataset.clipboardBlocked) throw Error("clipboardBusy");
          document.body.dataset.guidedCopied = text;
        };
        platform.deliver = async () => { document.body.dataset.guidedDelivered = "yes"; };
      `,
    });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open file…", exact: true }).click();
  await (
    await picker
  ).setFiles({
    name: "renter-prepared.vf",
    mimeType: "text/plain",
    buffer: await fixture("renter-prepared.vf"),
  });
  await page.getByRole("button", { name: "Guided Entry", exact: true }).click();
  const guide = page.getByRole("main", { name: "Guided Entry" });
  const heading = guide.locator("#guided-item-title");
  const pick = guide.getByLabel("Answer sheet");
  const press = (name: string) =>
    guide.getByRole("button", { name, exact: true });
  const copied = () => page.locator("body").getAttribute("data-guided-copied");
  await expect(heading).toHaveText("Full name");
  await expect(guide.getByText("Source independently verified")).toBeVisible();
  await expect(press("Previous")).toBeDisabled();
  await expect(press("Back to first item")).toBeDisabled();
  await press("Copy").click();
  await expect(heading).toHaveText("Full name");
  expect(await copied()).toBe("Alex 林 Morgan");

  await page.evaluate(() => {
    document.body.dataset.clipboardBlocked = "1";
  });
  await press("Copy & advance").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(heading).toHaveText("Full name");
  expect(await copied()).toBe("Alex 林 Morgan");
  await page.evaluate(() => {
    delete document.body.dataset.clipboardBlocked;
  });
  await press("Copy & advance").click();
  await expect(heading).toHaveText("Phone");
  await press("Copy & advance").click();
  expect(await copied()).toBe("001 202 555 0148");
  await expect(heading).toHaveText("Email");
  await expect(guide.getByText("Copied to clipboard · Phone")).toBeVisible();
  await press("Previous").click();
  await expect(heading).toHaveText("Phone");
  await press("Next").click();
  await press("Skip").click();
  await expect(heading).toHaveText("Continue to renter details");
  await expect(press("Copy")).toHaveCount(0);

  await pick.selectOption({ label: "6. Lease duration" });
  await expect(guide.locator("pre")).toHaveText("12 months");
  await expect(guide.getByText("Enter or select this manually")).toBeVisible();
  await press("Pause").click();
  await page.locator("#resume-task").click();
  await expect(heading).toHaveText("Lease duration");
  await pick.selectOption({ label: "13. Parking preference" });
  await expect(guide.locator("pre")).toHaveText("Covered parking preferred");
  await press("Next").click();
  await expect(guide.getByText("Optional · no value supplied")).toBeVisible();
  await expect(press("Next")).toBeDisabled();
  await expect(press("Skip")).toBeDisabled();
  await expect(
    pick.locator("option").filter({ hasText: "Pet details" }),
  ).toHaveCount(0);
  await press("Back to first item").click();
  await expect(heading).toHaveText("Full name");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  expect(
    await page.locator("body").getAttribute("data-guided-delivered"),
  ).toBeNull();
  expect(external).toEqual([]);
  await press("Back to form or output").click();
  await page.getByRole("button", { name: "Prepare output sections" }).click();
  await page.getByRole("button", { name: "Guided Entry", exact: true }).click();
  await expect(heading).toHaveText("Full name");
  await page.keyboard.press("Control+Enter");
  await expect(heading).toHaveText("Phone");
});

test("missing values are visible in Guided Entry without exposing a copy action", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open file…", exact: true }).click();
  await (
    await picker
  ).setFiles({
    name: "renter.vf",
    mimeType: "text/plain",
    buffer: await fixture("renter.vf"),
  });
  await page.getByRole("button", { name: "Guided Entry", exact: true }).click();
  const guide = page.getByRole("main", { name: "Guided Entry" });
  await expect(guide.getByText("Required value is missing")).toBeVisible();
  await expect(guide.locator("pre")).toHaveCount(0);
  await expect(guide.getByRole("button", { name: /^Copy/ })).toHaveCount(0);
});
