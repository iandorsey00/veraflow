import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const fixture = (name: string) =>
  readFile(
    new URL(`../../examples/source/profiles/${name}`, import.meta.url),
    "utf8",
  );

const tableId = "example.service-cases.device-model";
const textId = "example.device-summary";
const extraction = (page: Page) =>
  page.getByRole("dialog", { name: "Extract from source…" });
const review = (page: Page) =>
  page.getByRole("dialog", { name: "Review candidates" });

async function openForm(page: Page, name: string, source: string) {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#open-document").click();
  await (
    await chooser
  ).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
  await page.getByRole("button", { name: "Extract from source…" }).click();
}

async function importProfile(
  page: Page,
  name: string,
  contents: string | Buffer,
) {
  const chooser = page.waitForEvent("filechooser");
  await extraction(page).getByRole("button", { name: "Import .vfsp…" }).click();
  await (
    await chooser
  ).setFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from(contents),
  });
}

async function paste(page: Page, text: string, html?: string) {
  await extraction(page)
    .getByLabel("Paste source text")
    .evaluate(
      (element: HTMLTextAreaElement, { text, html }) => {
        element.focus();
        element.select();
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", text);
        if (html) clipboardData.setData("text/html", html);
        element.dispatchEvent(
          new ClipboardEvent("paste", {
            clipboardData,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      { text, html },
    );
}

async function map(page: Page, mapping: Record<string, string>) {
  for (const [key, value] of Object.entries(mapping))
    await extraction(page).getByLabel(key, { exact: true }).selectOption(value);
  await extraction(page).getByRole("button", { name: "Save mapping" }).click();
  await expect(
    extraction(page).getByText("Mapping saved for this form."),
  ).toBeVisible();
}

const textMapping = {
  issue: "Issue",
  serial_number: "Serial number",
  product_model: "Model number",
};
const deviceMapping = {
  issue: "Issue",
  serial_number: "Serial number",
  device_model: "Model number",
};
const find = (page: Page) =>
  extraction(page).getByRole("button", { name: "Find candidates" }).click();
const testPaste = (page: Page) =>
  extraction(page).getByRole("button", { name: "Test paste" }).click();
const alert = (page: Page) => extraction(page).getByRole("alert");
const apply = (page: Page) =>
  review(page).getByRole("button", { name: "Apply selected values" }).click();

test("rich paste requires choosing one row and persists separate mappings for two forms", async ({
  page,
}) => {
  const form = await fixture("troubleshooting-demo.veraflow");
  const profile = await fixture("service-cases-device-model.vfsp");
  const html = await fixture("service-cases-demo.html");
  await openForm(page, "troubleshooting.veraflow", form);
  await importProfile(page, "service-cases-device-model.vfsp", profile);
  await expect(extraction(page).getByLabel("Source profile")).toHaveValue(
    tableId,
  );
  await paste(page, "Clipboard text with no surviving columns", html);
  await expect(
    extraction(page).getByText(/text\/plain, text\/html/),
  ).toBeVisible();
  await expect(
    extraction(page).getByText("HTML table · Service Cases (2)"),
  ).toBeVisible();
  await find(page);
  await expect(alert(page)).toHaveText(
    "Configure and save a mapping for this form.",
  );
  await map(page, deviceMapping);
  await find(page);
  await expect(alert(page)).toHaveText("Select a source record.");
  await expect(extraction(page).getByLabel("Source record")).toBeFocused();
  await extraction(page).getByLabel("Source record").selectOption("0");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("001234");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("DEVICE-01");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).not.toContainText("CATALOG-01");
  await testPaste(page);
  await expect(extraction(page).getByLabel("Source record")).toHaveValue("0");
  await expect(
    extraction(page).getByRole("region", { name: "Paste preview" }),
  ).toContainText("Model number");
  await extraction(page).getByLabel("Source record").selectOption("1");
  await page.setViewportSize({ width: 360, height: 700 });
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("Unresolved");
  expect(
    await extraction(page).evaluate(
      (dialog) => dialog.scrollWidth <= dialog.clientWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1040, height: 740 });
  await find(page);
  await expect(review(page)).toBeVisible();
  await apply(page);
  await expect(page.getByLabel("Serial number", { exact: true })).toHaveValue(
    "",
  );
  await expect(page.getByLabel("Model number", { exact: true })).toHaveValue(
    "DEVICE-02",
  );
  await expect(page.getByLabel("Issue", { exact: true })).toHaveValue(
    "Remote disconnects.",
  );

  await page
    .getByRole("button", { name: "Verify field · Model number" })
    .click();
  await page.getByRole("dialog").locator("#dialog-original").fill("DEVICE-02");
  await page.getByRole("button", { name: "Compare value" }).click();
  await expect(
    page.getByRole("button", { name: "Verify again · Model number" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Extract from source…" }).click();
  await extraction(page).getByLabel("Source profile").selectOption(tableId);
  await paste(page, "Clipboard text with no surviving columns", html);
  await find(page);
  await extraction(page).getByLabel("Source record").selectOption("0");
  await find(page);
  const model = review(page).getByRole("group", {
    name: "Model number",
    exact: true,
  });
  await expect(model).toContainText("Differs from the current value.");
  const replace = model.getByRole("checkbox");
  await expect(replace).not.toBeChecked();
  await replace.check();
  await apply(page);
  await expect(
    page.getByRole("button", { name: "Verify field · Model number" }),
  ).toBeVisible();
  await expect(page.getByLabel("Issue", { exact: true })).toHaveValue(
    "Remote disconnects.",
  );

  await openForm(
    page,
    "other.veraflow",
    form
      .replaceAll("Model number", "device")
      .replaceAll("Serial number", "serial")
      .replaceAll("Issue", "fault"),
  );
  await extraction(page).getByLabel("Source profile").selectOption(tableId);
  await expect(
    extraction(page).getByText("Configure and save a mapping for this form."),
  ).toBeVisible();
  await map(page, {
    issue: "fault",
    serial_number: "serial",
    device_model: "device",
  });
  await paste(page, "Clipboard text with no surviving columns", html);
  await find(page);
  await extraction(page).getByLabel("Source record").selectOption("0");
  await find(page);
  await apply(page);
  await expect(page.getByLabel("serial", { exact: true })).toHaveValue(
    "001234",
  );
  await expect(page.getByLabel("device", { exact: true })).toHaveValue(
    "DEVICE-01",
  );

  await openForm(page, "troubleshooting.veraflow", form);
  await expect(extraction(page).getByLabel("Source profile")).toHaveValue(
    tableId,
  );
  await expect(
    extraction(page).getByText("Mapping saved for this form."),
  ).toBeVisible();
  await paste(page, "Clipboard text with no surviving columns", html);
  await find(page);
  await extraction(page).getByLabel("Source record").selectOption("0");
  await find(page);
  await apply(page);
  await expect(page.getByLabel("Serial number", { exact: true })).toHaveValue(
    "001234",
  );
  const stored = await page.evaluate(() =>
    localStorage.getItem("veraflow.source-profiles.v1"),
  );
  expect(stored).not.toMatch(
    /001234|DEVICE-01|Remote disconnects|Clipboard text/,
  );
});

test("semantic grids scope to the named section, reject duplicate columns and discard edited rich data", async ({
  page,
}) => {
  await openForm(
    page,
    "troubleshooting.veraflow",
    await fixture("troubleshooting-demo.veraflow"),
  );
  await importProfile(
    page,
    "service-cases-device-model.vfsp",
    await fixture("service-cases-device-model.vfsp"),
  );
  await map(page, deviceMapping);
  const grid = (key: string, serial: string) => `<div role="grid">
    <div role="row"><div role="columnheader">Case Ref</div><div role="columnheader">Device Serial</div><div role="columnheader">device serial</div><div role="columnheader">Hardware Model</div><div role="columnheader">Reported Fault</div></div>
    <div role="row"><div role="cell">${key}</div><div role="cell">${serial}</div><div role="cell">test</div><div role="cell">DEVICE-SAFE</div><div role="cell">Demo issue</div></div>
  </div>`;
  const previous = `<h2>Previous details</h2>${grid("NOT-OURS", "123")}`;
  const target = `<h2> SERVICE    Cases (1) </h2>${grid("OURS", "001234")}`;
  await paste(page, "wrapped", previous + target);
  await testPaste(page);
  await expect(
    extraction(page).getByText(/headers are missing or repeated/),
  ).toBeVisible();
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("OURS");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).not.toContainText("001234");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("DEVICE-SAFE");

  await paste(
    page,
    "Case Ref\tDevice Serial\tHardware Model\tReported Fault\nFOREIGN\t0010\tFOREIGN-PRODUCT\tUnrelated issue",
    target.replaceAll("Hardware Model", "Different header") + previous,
  );
  await testPaste(page);
  await expect(
    extraction(page).getByText(/No matching source structure/),
  ).toBeVisible();

  await paste(page, "wrapped", target + grid("AMBIGUOUS", "000"));
  await testPaste(page);
  await expect(
    extraction(page).getByText(/More than one source structure matches/),
  ).toBeVisible();
  await paste(page, "wrapped", target);
  await testPaste(page);
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("DEVICE-SAFE");
  await extraction(page)
    .getByLabel("Paste source text")
    .fill("edited and wrapped");
  await find(page);
  await expect(alert(page)).toContainText("No matching source structure");
  await expect(review(page)).toHaveCount(0);

  await extraction(page).getByLabel("Source profile").selectOption("");
  await extraction(page)
    .getByLabel("Paste source text")
    .fill("Issue: Labeled text works.");
  await find(page);
  await apply(page);
  await expect(page.getByLabel("Issue", { exact: true })).toHaveValue(
    "Labeled text works.",
  );
});

test("table profiles use the chosen model column and leave missing issues unresolved", async ({
  page,
}) => {
  await openForm(
    page,
    "troubleshooting.veraflow",
    await fixture("troubleshooting-demo.veraflow"),
  );
  await importProfile(
    page,
    "service-cases-device-model.vfsp",
    await fixture("service-cases-device-model.vfsp"),
  );
  await map(page, deviceMapping);
  await paste(
    page,
    "wrapped",
    `
    <h2>Service Cases (1)</h2>
    <table>
      <tr><th>Case Ref</th><th>Device Serial</th><th>Catalog Model</th><th>Hardware Model</th><th>Reported Fault</th></tr>
      <tr><td>DEMO-01</td><td>001234</td><td>CATALOG-01</td><td></td><td> &mdash; </td></tr>
    </table>`,
  );
  await testPaste(page);
  const preview = extraction(page).locator("#extract-record-preview");
  await expect(preview.getByText("Unresolved", { exact: true })).toHaveCount(2);
  await expect(preview).toContainText("001234");
  await expect(preview).not.toContainText("CATALOG-01");
  await find(page);
  await expect(
    review(page).getByRole("group", { name: "Serial number", exact: true }),
  ).toBeVisible();
  await expect(
    review(page).getByRole("group", { name: "Issue", exact: true }),
  ).toHaveCount(0);
  await expect(
    review(page).getByRole("group", { name: "Model number", exact: true }),
  ).toHaveCount(0);
  await review(page)
    .getByRole("button", { name: "Cancel", exact: true })
    .click();

  await page.getByRole("button", { name: "Extract from source…" }).click();
  await importProfile(
    page,
    "service-cases-catalog-model.vfsp",
    await fixture("service-cases-catalog-model.vfsp"),
  );
  await map(page, {
    catalog_model: "Model number",
    serial_number: "Serial number",
  });
  await paste(
    page,
    "wrapped",
    `
    <h2>Service Cases (2)</h2>
    <table>
      <tr><th>Case Ref</th><th>Device Serial</th><th>Catalog Model</th><th>Hardware Model</th><th>Reported Fault</th></tr>
      <tr><td>DEMO-01</td><td>001234</td><td>CATALOG-01</td><td></td><td> &mdash; </td></tr>
      <tr><td>DEMO-02</td><td>001235</td><td>CATALOG-02</td><td>DEVICE-02</td><td>Flickers</td></tr>
    </table>`,
  );
  await testPaste(page);
  await extraction(page).getByLabel("Source record").selectOption("1");
  await expect(preview).toContainText("CATALOG-02");
  await expect(preview).not.toContainText("DEVICE-02");
  await extraction(page).getByLabel("Source record").selectOption("0");
  await expect(preview).toContainText("CATALOG-01");
  await find(page);
  await expect(
    review(page).getByRole("group", { name: "Issue", exact: true }),
  ).toHaveCount(0);
  await apply(page);
  await expect(page.getByLabel("Model number", { exact: true })).toHaveValue(
    "CATALOG-01",
  );
  await expect(page.getByLabel("Serial number", { exact: true })).toHaveValue(
    "001234",
  );
  await expect(page.getByLabel("Issue", { exact: true })).toHaveValue("");
});

test("text records preview malformed rows and bindings survive reopen with missing targets flagged", async ({
  page,
}) => {
  const form = await fixture("troubleshooting-demo.veraflow");
  const sample = await fixture("device-summary-demo.txt");
  await openForm(page, "troubleshooting.veraflow", form);
  await importProfile(
    page,
    "device.vfsp",
    await fixture("device-summary.vfsp"),
  );
  await map(page, textMapping);
  await paste(page, sample.replace("PRODUCT-02\n\n", "PRODUCT-02\n"));
  await testPaste(page);
  await expect(
    extraction(page).getByText("Text records · Device Details"),
  ).toBeVisible();
  await extraction(page).getByLabel("Source record").selectOption("1");
  await expect(
    extraction(page).locator("#extract-record-preview"),
  ).toContainText("(3 / 4)");
  await find(page);
  await expect(alert(page)).toContainText("Record line count differs");
  await extraction(page).getByLabel("Source record").selectOption("0");
  await find(page);
  await expect(review(page).locator(".candidate-field").first()).toBeVisible();
  await apply(page);
  await expect(page.getByLabel("Serial number", { exact: true })).toHaveValue(
    "001234",
  );

  await openForm(
    page,
    "troubleshooting.veraflow",
    form.replaceAll("Serial number", "Device serial"),
  );
  await extraction(page).getByLabel("Source profile").selectOption(textId);
  await expect(
    extraction(page).getByText("serial_number → Serial number"),
  ).toBeVisible();
  await paste(page, sample);
  await find(page);
  await expect(alert(page)).toContainText("Review and save the mapping again");
  await map(page, { serial_number: "Device serial" });
  await extraction(page).getByLabel("Source record").selectOption("0");
  await find(page);
  await apply(page);
  await expect(page.getByLabel("Device serial", { exact: true })).toHaveValue(
    "001234",
  );
});

test("malformed imports fail and profile replacement requires an explicit decision and mapping review", async ({
  page,
}) => {
  const file = await fixture("device-summary.vfsp");
  await openForm(
    page,
    "troubleshooting.veraflow",
    await fixture("troubleshooting-demo.veraflow"),
  );
  await importProfile(page, "device.vfsp", Buffer.from([0xff]));
  await expect(alert(page)).toContainText("valid UTF-8");
  await importProfile(
    page,
    "device.vfsp",
    file.replace('"version": 1', '"version": 9'),
  );
  await expect(alert(page)).toContainText("unsupported");
  await importProfile(page, "device.vfsp", file);
  await map(page, textMapping);
  const replacement = file
    .replace("Device summary text", "Replacement")
    .replace("serial_number", "device_serial");
  await importProfile(page, "device.vfsp", replacement);
  await extraction(page)
    .getByRole("button", { name: "Keep existing profile", exact: true })
    .click();
  await expect(
    extraction(page).getByLabel("Source profile").locator("option:checked"),
  ).toHaveText("Device summary text");
  await importProfile(page, "device.vfsp", replacement);
  await extraction(page)
    .getByRole("button", { name: "Replace profile" })
    .click();
  await expect(
    extraction(page).getByText("serial_number → Serial number"),
  ).toBeVisible();
  await expect(
    extraction(page).getByLabel("Source profile").locator("option:checked"),
  ).toHaveText("Replacement");
  await paste(page, await fixture("device-summary-demo.txt"));
  await find(page);
  await expect(alert(page)).toContainText("Review and save the mapping again");
  await map(page, { device_serial: "Serial number" });
  await expect(
    extraction(page).getByText("serial_number → Serial number"),
  ).toHaveCount(0);
});
