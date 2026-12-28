import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inspectStructure, installDiscovery } from "../src/discovery.js";
const browser = await chromium.launch({
  executablePath: process.env.VERAFLOW_CHROMIUM_EXECUTABLE,
});
try {
  const page = await browser.newPage();
  const origin = "https://fiction.invalid";
  await page.route(origin + "/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<fieldset><label>PRIVATE<input value="PRIVATE"></label></fieldset><fieldset><input></fieldset><input type=password value="PRIVATE"><button aria-label="PRIVATE">Show</button><table><tr><th>PRIVATE</th></tr><tr><td>PRIVATE</td></tr></table><div id="tools"></div>`,
    }),
  );
  await page.goto(origin + "/PRIVATE");
  await page.evaluate(
    `window.inspectStructure=${inspectStructure}; window.installDiscovery=${installDiscovery}`,
  );
  const scan = (mode, token = "a") =>
    page.evaluate(
      ([mode, token]) => window.inspectStructure(location.origin, mode, token),
      [mode, token],
    );
  const report = await scan("view");
  assert.equal(report.fields.length, 3);
  assert.equal(report.fields[0].label, "label");
  assert.equal(report.repeated[0].count, 2);
  assert.equal(report.tables[0].rows, 2);
  assert(!JSON.stringify(report).includes("PRIVATE"));
  assert.equal(
    await page.evaluate(() =>
      window.inspectStructure("https://other.invalid", "view", "a"),
    ),
    null,
  );
  const pending = scan("workflow");
  await page.waitForFunction(() => window.__vfStructureObserver);
  assert.equal(await scan("workflow", "b"), null);
  await scan("cancel", "b");
  assert(await page.evaluate(() => !!window.__vfStructureObserver));
  await scan("cancel");
  assert.equal(await pending, null);
  const observed = scan("dropdown");
  await page.waitForFunction(() => window.__vfStructureObserver);
  await page.evaluate(() => {
    history.pushState({}, "", "/PRIVATE2");
    document.querySelector("button").onclick = () =>
      document.body.insertAdjacentHTML(
        "beforeend",
        '<div role="listbox"><div role="option">PRIVATE</div></div>',
      );
  });
  await page.locator("button").click();
  const opened = await observed;
  assert.equal(opened.popups[0].options, 1);
  assert(opened.pathChanged && opened.events.includes("click-button"));
  assert(!JSON.stringify(opened).includes("PRIVATE"));
  await page.evaluate(() => {
    const session = {};
    chrome.storage = {
      session: {
        get: async () => session,
        set: async (values) => Object.assign(session, values),
        remove: async (key) => delete session[key],
      },
    };
    chrome.tabs = { query: async () => [{ id: 1, url: location.href }] };
    chrome.scripting = {
      executeScript: async ({ func, args }) => [
        { frameId: 0, result: await func(...args) },
      ],
    };
    window.installDiscovery(document.querySelector("#tools"), location.href);
  });
  await page.getByText("Start", { exact: true }).click();
  await page.waitForFunction(
    () =>
      JSON.parse(document.querySelector("pre").textContent).captures.length ===
      1,
  );
  assert(!(await page.locator("pre").textContent()).includes("PRIVATE"));
  await page.getByText("Clear session", { exact: true }).click();
  assert.equal(
    JSON.parse(await page.locator("pre").textContent()).captures.length,
    0,
  );
  console.log(
    "PASS discovery, scope, trusted interaction, cancellation, session and redaction",
  );
} finally {
  await browser.close();
}
