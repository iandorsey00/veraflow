import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { serveFixture } from "../serve.mjs";

const here = fileURLToPath(new URL("..", import.meta.url));
const veraflow = resolve(process.argv[2] ?? resolve(here, "../.."));
const require = createRequire(resolve(veraflow, "package.json"));
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");
const profile = JSON.parse(
  await readFile(resolve(here, "fixture/profile.json"), "utf8"),
);
const server = serveFixture(resolve(here, "fixture/site")).listen(
  0,
  "127.0.0.1",
);
await once(server, "listening");
profile.url = `http://127.0.0.1:${server.address().port}/ticket.html`;

const { outputFiles } = await build({
  stdin: {
    contents: `import { operateTicketDropdowns } from './src/dropdowns.js';
    globalThis.runFictionalTicketRouting = (request) => {
      const root = document.getElementById('ticket');
      return operateTicketDropdowns(request, root, () => location.href === request.expectedUrl && root.isConnected);
    };`,
    resolveDir: here,
  },
  bundle: true,
  write: false,
  format: "iife",
});
const pageBundle = await build({
  entryPoints: [resolve(here, "src/page.js")],
  alias: {
    "ticket-contract": resolve(veraflow, "src/core/ticket-contract.ts"),
  },
  bundle: true,
  write: false,
  format: "iife",
});

const usa = {
  ticketSource: "Voice",
  brand: "Juniper Labs",
  serviceType: "Assistance",
  serviceMode: "General support",
  region: "Northern zone",
  country: "Fictional United States",
  customerState: "California (CA)",
  assignee: "Robin.Example",
};
const {
  customerState: _state,
  assignee: _assignee,
  ...canada
} = { ...usa, country: "Fictional Canada" };
const applyOrder = ["channel", "brand", "type", "mode", "region", "country"];

let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.VERAFLOW_CHROMIUM_EXECUTABLE,
  });
  const context = await browser.newContext({ bypassCSP: true });
  const unexpected = [];
  await context.route(/^https?:\/\//u, (route) => {
    if (new URL(route.request().url()).origin === new URL(profile.url).origin)
      return route.continue();
    unexpected.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  async function open() {
    await page.goto(profile.url);
    await page.addScriptTag({ content: outputFiles[0].text });
  }
  const run = (record, phase) =>
    page.evaluate((request) => globalThis.runFictionalTicketRouting(request), {
      record,
      phase,
      profile,
      expectedUrl: profile.url,
      choiceKeys: Object.keys(profile.options),
      target: "fixture",
      token: "fictional-routing",
    });
  const metrics = () => page.evaluate(() => window.fixtureMetrics);
  async function apply(record) {
    const preview = await run(record, "preview");
    assert.equal(
      preview.status,
      "preview_ready",
      JSON.stringify(preview.fields),
    );
    return run(record, "apply");
  }

  await open();
  await expect(page.locator("#state-input")).toBeDisabled();
  const usReport = await apply(usa);
  assert.equal(
    usReport.status,
    "dropdowns_verified",
    JSON.stringify(usReport.fields),
  );
  await expect(page.locator("#state .ant-select-content-value")).toHaveText(
    "California (CA)",
  );
  await expect(page.locator("#assignee .ant-select-content-value")).toHaveText(
    "Robin.Example",
  );
  assert.deepEqual((await metrics()).selections, [
    ...applyOrder,
    "state",
    "assignee",
  ]);
  await expect(page.locator("#ship-state-input")).toBeDisabled();
  assert.equal(
    (await run(usa, "preview")).fields.every(
      ({ status }) => status === "already_matches",
    ),
    true,
  );
  assert.equal((await apply(usa)).status, "dropdowns_verified");
  assert.deepEqual((await metrics()).selections, [
    ...applyOrder,
    "state",
    "assignee",
  ]);

  await open();
  const caReport = await apply(canada);
  assert.equal(
    caReport.status,
    "dropdowns_verified",
    JSON.stringify(caReport.fields),
  );
  await expect(page.locator("#assignee .ant-select-content-value")).toHaveText(
    "Taylor.Example",
  );
  await expect(page.locator("#state-input")).toBeDisabled();
  await expect(page.locator("#ship-state-input")).toBeDisabled();
  assert.deepEqual((await metrics()).selections, applyOrder);
  assert.equal((await apply(canada)).status, "dropdowns_verified");
  assert.deepEqual((await metrics()).selections, applyOrder);
  const conflict = await run(usa, "preview");
  assert.equal(conflict.status, "preview_blocked");
  assert.equal(
    conflict.fields.find(({ fieldKey }) => fieldKey === "country").status,
    "nonempty_conflict",
  );
  assert.equal((await run(usa, "apply")).status, "preview_missing_or_expired");
  assert.deepEqual((await metrics()).selections, applyOrder);
  assert.equal(
    (await run({ ...canada, assignee: "Robin.Example" }, "preview")).status,
    "invalid_routing",
  );

  for (const problem of ["unavailableState", "duplicateState"]) {
    await open();
    await page.evaluate((key) => {
      window.fixtureSettings[key] = true;
    }, problem);
    const result = await apply(usa);
    assert.equal(result.status, "review_required");
    assert.equal(
      result.fields.find(({ fieldKey }) => fieldKey === "customerState").status,
      "exact_linked_option_unavailable",
    );
    assert.equal(
      result.fields.find(({ fieldKey }) => fieldKey === "assignee").status,
      "not_attempted",
    );
    assert.deepEqual((await metrics()).selections, applyOrder);
    assert.equal((await metrics()).submissions, 0);
    await expect(page.locator("#serial")).toHaveValue("");
  }

  async function pageOperation(fields, stateWrites, serial, model) {
    await page.goto(profile.url);
    const token = randomUUID();
    const request = {
      token,
      action: "apply",
      draft: {
        format: "veraflow-ticket-draft",
        version: 1,
        binding: {
          caseId: randomUUID(),
          detailId: randomUUID(),
          requestId: randomUUID(),
          targetId: profile.id,
          serial,
          issuedAt: Date.now(),
        },
        fields: { customerName: "Ari Example", ...fields },
      },
      textKeys: ["customerName"],
      choiceKeys: Object.keys(profile.options),
      multilineKeys: [],
    };
    await page.evaluate((message) => {
      let connect;
      globalThis.chrome.runtime = {
        id: "fictional-extension-port",
        onConnect: {
          addListener: (listener) => {
            connect = listener;
          },
        },
        sendMessage: (click) =>
          new Promise((resolve) => {
            if (
              click.type !== "trusted_ticket_apply_click" ||
              click.token !== message.token
            ) {
              resolve({ status: "control_not_authorized" });
              return;
            }
            let receive;
            connect({
              name: "veraflow-ticket-operation",
              sender: { id: "fictional-extension-port" },
              onDisconnect: { addListener() {} },
              onMessage: {
                addListener: (listener) => {
                  receive = listener;
                },
              },
              postMessage: (result) => {
                globalThis.fixturePageResult = result;
                resolve({ status: result.report.status });
              },
            });
            void receive(message);
          }),
      };
    }, request);
    await page.addScriptTag({ content: pageBundle.outputFiles[0].text });
    const setup = await page.evaluate(
      (request) => globalThis.veraflowTicketSetup(request),
      {
        action: "install",
        token,
        profile,
        expectedUrl: profile.url,
      },
    );
    assert.equal(setup.status, "control_ready");
    const host = await page
      .locator("[data-veraflow-ticket-apply]")
      .boundingBox();
    assert.ok(host);
    await page.mouse.click(host.x + host.width / 2, host.y + 53);
    await expect
      .poll(
        () => page.evaluate(() => globalThis.fixturePageResult?.report.status),
        {
          timeout: 15_000,
        },
      )
      .toBe("sales_model_observed");
    const result = await page.evaluate(() => globalThis.fixturePageResult);
    assert.equal(result.localSalesModel, model);
    assert.equal(result.report.serial.focusDepartures, 1);
    assert.deepEqual(await metrics(), {
      serialFocus: 1,
      serialInput: 1,
      serialChange: 1,
      serialBlur: 1,
      trustedBlur: 1,
      lookups: 1,
      submissions: 0,
      selections: [...applyOrder, ...stateWrites],
    });
  }
  await pageOperation(usa, ["state", "assignee"], "DEMO-0147", "Juniper J-42");
  await pageOperation(canada, [], "DEMO-CA-0228", "Juniper C-28");
  assert.deepEqual(unexpected, []);
  console.log(
    "PASS: Scoped browser routing adapter covers US virtualized search, configured assignee, Canadian no-write controls, exact-option conflict/missing/duplicate, and zero submissions.",
  );
  console.log(
    "PASS: Recovered page transaction consumes a trusted fixture click and performs one trusted serial blur for each route, using a mocked extension port.",
  );
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
