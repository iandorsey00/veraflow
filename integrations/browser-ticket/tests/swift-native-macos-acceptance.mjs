import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { probeBridge } from "../native/check-swift-bridge.mjs";
import { registerDevelopmentHost } from "../native/register-macos.mjs";
import { prepareDevelopmentHelper } from "../native/start-swift-review.mjs";
import { serveFixture } from "../serve.mjs";

const here = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(here, "../..");
const fixtureProfile = resolve(here, "native/profile.json");
const fixtureURL = "http://127.0.0.1:4176/ticket.html";
const maxFrame = 192 * 1024;

function brokerClient(executable, credentials, env) {
  const child = spawn(executable, [credentials], {
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const output = child.stdout[Symbol.asyncIterator]();
  let failure;
  let buffer = Buffer.alloc(0);
  let seq = 0;
  child.on("error", (error) => {
    failure = error;
  });
  child.stdin.on("error", (error) => {
    failure = error;
  });

  async function readBytes(size) {
    while (buffer.length < size) {
      const { done, value } = await output.next();
      if (done)
        throw failure ?? Error("Fixture broker closed its control pipe.");
      buffer = Buffer.concat([buffer, value]);
    }
    const frame = buffer.subarray(0, size);
    buffer = buffer.subarray(size);
    return frame;
  }
  async function send(command) {
    const request = ++seq;
    const body = Buffer.from(
      JSON.stringify({ version: 1, seq: request, command }),
    );
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    child.stdin.write(Buffer.concat([header, body]));
    const size = (await readBytes(4)).readUInt32LE();
    assert.ok(size > 0 && size <= maxFrame, "valid control frame size");
    const reply = JSON.parse(await readBytes(size));
    assert.equal(reply.version, 1);
    assert.equal(reply.seq, request);
    assert.equal(reply.status, "ok", "fixture broker command succeeded");
    return reply;
  }
  return {
    async call(type, fields = {}) {
      let timer;
      try {
        return await Promise.race([
          send({ type, ...fields }),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(Error("Fixture broker did not respond.")),
              4_000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid)
        return;
      const completion = once(child, "exit");
      child.stdin.end();
      const timer = setTimeout(() => child.kill("SIGKILL"), 2_000);
      try {
        await completion;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

async function buildTestExtension(extension) {
  execFileSync(
    process.execPath,
    [resolve(here, "build.mjs"), root, extension, fixtureProfile],
    {
      cwd: root,
      stdio: "inherit",
    },
  );
  await build({
    entryPoints: [resolve(here, "tests/worker-entry.js")],
    alias: {
      "ticket-contract": resolve(root, "src/core/ticket-contract.ts"),
      "ticket-profile": fixtureProfile,
    },
    bundle: true,
    outfile: resolve(extension, "worker.js"),
    format: "iife",
    target: "chrome116",
  });
  const manifestPath = resolve(extension, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.deepEqual(manifest.permissions, [
    "activeTab",
    "scripting",
    "storage",
    "sidePanel",
    "nativeMessaging",
  ]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.host_permissions, undefined);
  // CI supplies the loopback grant to simulate the toolbar capture. Native
  // Messaging must already be declared by the actual packaged extension.
  await writeFile(
    manifestPath,
    JSON.stringify({
      ...manifest,
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
}

function fixtureDraft(route) {
  const usa = route === "usa";
  return {
    format: "veraflow-ticket-draft",
    version: 1,
    binding: {
      caseId: randomUUID(),
      detailId: randomUUID(),
      requestId: randomUUID(),
      targetId: "fixture-native-ticket-v1",
      serial: usa ? "DEMO-0147" : "DEMO-CA-0228",
      issuedAt: Date.now(),
    },
    fields: {
      customerName: usa ? "Ari US Fixture" : "Sam Canada Fixture",
      problemDescription: "Fictional readback rehearsal",
      ticketSource: "Voice",
      brand: "Juniper Labs",
      serviceType: "Assistance",
      serviceMode: "General support",
      region: "Northern zone",
      country: usa ? "Fictional United States" : "Fictional Canada",
      ...(usa
        ? { customerState: "California (CA)", assignee: "Robin.Example" }
        : {}),
    },
  };
}

async function main(app) {
  const appPath = await realpath(app);
  const resources = resolve(appPath, "Contents/MacOS");
  const scratch = await mkdtemp(join(await realpath(tmpdir()), "vf-swift-"));
  const browserProfile = resolve(scratch, "chrome-native-swift-acceptance");
  const extension = resolve(scratch, "extension");
  const env = {
    ...process.env,
    VERAFLOW_TICKET_DEV_RUNTIME: resolve(scratch, "runtime"),
  };
  let server, registration, broker, context, stagedHost;
  try {
    await buildTestExtension(extension);
    server = serveFixture(resolve(extension, "fixture"));
    server.listen(4176, "127.0.0.1");
    await once(server, "listening");

    context = await chromium.launchPersistentContext(browserProfile, {
      channel: "chromium",
      headless: true,
      env,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        "--disable-background-networking",
        "--disable-sync",
      ],
    });
    const unexpected = [];
    await context.route(/^https?:\/\//u, async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(fixtureURL).origin) return route.continue();
      unexpected.push(url.origin);
      await route.abort();
    });
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker", { timeout: 20_000 }));
    assert.equal(
      await worker.evaluate(() => typeof chrome.runtime.sendNativeMessage),
      "function",
    );
    const panel = await context.newPage();
    let downloads = 0;
    panel.on("download", () => downloads++);
    await panel.goto(new URL("/sidepanel.html", worker.url()).href);
    const ticket = await context.newPage();

    async function boundDocument() {
      return worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        const key = `ticket-window-${tab.windowId}`;
        return (await chrome.storage.session.get(key))[key]?.documentId ?? null;
      });
    }

    async function bindTicket() {
      await ticket.goto(fixtureURL);
      await ticket.bringToFront();
      await worker.evaluate(() => globalThis.captureFixtureTab());
      await expect(panel.locator("#connection")).toHaveText(
        "Connected to the fictional ticket fixture.",
      );
    }

    await bindTicket();
    const codeInput = panel.locator("#native-code");
    const pairButton = panel.locator("#native-pair");
    const pairFeedback = panel.locator("#native-pair-feedback");
    const probeButton = panel.getByRole("button", {
      name: "Check Chrome connection",
    });
    const diagnostic = panel.locator("#native-diagnostic");
    await expect(codeInput).toBeVisible();
    const testCode = "000000000000";
    await codeInput.fill(testCode);
    await pairButton.click();
    await expect(pairFeedback).toContainText("couldn’t find the VeraFlow host");
    await expect(diagnostic).toContainText("Chrome Native Messaging");
    await expect(codeInput).toHaveValue(testCode);

    stagedHost = await prepareDevelopmentHelper(appPath);
    const host = stagedHost.helper;
    assert.notEqual(host, resolve(resources, "veraflow-ticket-host"));
    registration = await registerDevelopmentHost(browserProfile, host);
    assert.equal(probeBridge(host, env), "broker unreachable");
    await pairButton.click();
    await expect(pairFeedback).toContainText("can’t reach the local broker");
    await expect(codeInput).toHaveValue(testCode);

    broker = brokerClient(
      resolve(resources, "veraflow-ticket-broker"),
      resolve(scratch, "credentials"),
      env,
    );
    const { code } = await broker.call("pair");
    assert.equal(probeBridge(host, env), "broker reachable");
    await probeButton.click();
    await expect(diagnostic).toContainText(
      "Chrome reached VeraFlow through the signed helper",
    );
    assert.match(code, /^[a-f0-9]{12}$/u);
    const wrongCode = `${code[0] === "0" ? "1" : "0"}${code.slice(1)}`;
    await codeInput.fill(wrongCode);
    await pairButton.click();
    await expect(pairFeedback).toContainText("VeraFlow rejected the code");
    await expect(codeInput).toHaveValue(wrongCode);

    await codeInput.fill(code);
    await pairButton.click();
    await expect(pairFeedback).toHaveText("Paired with VeraFlow for Mac.");
    await expect(codeInput).toHaveValue("");
    await ticket.bringToFront();
    await worker.evaluate(() => globalThis.captureFixtureTab());
    await expect
      .poll(async () => (await broker.call("status")).view.connected)
      .toBe(true);
    console.log(
      "Pairing reports missing host, unavailable broker and invalid code, and clears the code only on success.",
    );

    const apply = ticket.locator("[data-veraflow-ticket-apply]");
    const withdrawn = fixtureDraft("usa");
    await broker.call("publish", { draft: withdrawn });
    await expect(apply).toBeVisible({ timeout: 12_000 });
    await broker.call("revoke", { requestId: withdrawn.binding.requestId });
    await expect(apply).toHaveCount(0);
    await expect(ticket.locator("#serial")).toHaveValue("");

    for (const route of ["usa", "canada"]) {
      if (route === "canada") {
        const previousDocument = await boundDocument();
        assert.ok(previousDocument);
        await ticket.reload();
        await expect.poll(boundDocument).toEqual(expect.any(String));
        await expect.poll(boundDocument).not.toBe(previousDocument);
        await expect(panel.locator("#connection")).toHaveText(
          "Connected to the fictional ticket fixture.",
        );
      }
      const draft = fixtureDraft(route);
      const usa = route === "usa";
      const expectedModel = usa ? "Juniper J-42" : "Juniper C-28";
      await expect
        .poll(async () => (await broker.call("status")).view.connected)
        .toBe(true);
      await broker.call("publish", { draft });
      await expect(apply).toBeVisible({ timeout: 12_000 });
      await expect(panel.locator("#serial")).toHaveText(draft.binding.serial);
      await expect(panel.locator("#file-authorization")).toBeHidden();
      await expect(panel.locator("#clear")).toBeHidden();
      await ticket.bringToFront();
      const box = await apply.boundingBox();
      assert.ok(box);
      // A trusted pointer gesture enters the existing Apply control’s closed shadow root.
      await ticket.mouse.click(box.x + box.width / 2, box.y + 53);
      await expect(panel.locator("#model")).toHaveText(expectedModel, {
        timeout: 22_000,
      });
      await expect
        .poll(async () => (await broker.call("status")).view.requestId)
        .toBe(draft.binding.requestId);
      const { observation } = (await broker.call("status")).view;
      assert.equal(observation.format, "veraflow-ticket-observation");
      assert.deepEqual(observation.binding, draft.binding);
      assert.equal(observation.salesModel, expectedModel);
      assert.equal(observation.source, "visible-ticket-field");
      const report = JSON.parse(await panel.locator("#report").textContent());
      assert.equal(report.status, "sales_model_observed");
      assert.equal(report.serial.trustedApplyClick, true);
      assert.equal(report.serial.focusDepartures, 1);
      assert.equal(report.submitted, false);
      assert.equal(report.networkRequestsByExtension, false);
      await expect(
        ticket.locator("#country .ant-select-content-value"),
      ).toHaveText(draft.fields.country);
      await expect(
        ticket.locator("#assignee .ant-select-content-value"),
      ).toHaveText(usa ? "Robin.Example" : "Taylor.Example");
      if (usa) {
        await expect(
          ticket.locator("#state .ant-select-content-value"),
        ).toHaveText("California (CA)");
      } else {
        await expect(ticket.locator("#state-input")).toBeDisabled();
      }
      await expect(ticket.locator("#ship-state-input")).toBeDisabled();
      assert.deepEqual(await ticket.evaluate(() => window.fixtureMetrics), {
        serialFocus: 1,
        serialInput: 1,
        serialChange: 1,
        serialBlur: 1,
        trustedBlur: 1,
        lookups: 1,
        submissions: 0,
        selections: [
          "channel",
          "brand",
          "type",
          "mode",
          "region",
          "country",
          ...(usa ? ["state", "assignee"] : []),
        ],
      });
      await broker.call("revoke", { requestId: draft.binding.requestId });
      console.log(
        `${usa ? "U.S." : "Canadian"} fixture passed with one trusted serial blur and zero submissions.`,
      );
    }
    // Reloading the captured exact fixture is allowed. Leaving the fixture
    // invalidates that selection, even if the same tab later returns.
    const outsideFixture = `${fixtureURL}?different-page=1`;
    // The fixture server only serves the exact ticket path. Give the browser
    // a real document at the nonmatching URL so it can commit the navigation.
    await ticket.route(outsideFixture, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<title>Outside ticket</title>",
      }),
    );
    await ticket.goto(outsideFixture);
    await expect.poll(boundDocument).toBeNull();
    await ticket.goto(fixtureURL);
    await expect
      .poll(async () => (await broker.call("status")).view.connected)
      .toBe(false);
    await expect(panel.locator("#connection")).toContainText("toolbar icon");

    await ticket.goto(
      new URL("/service-access/fixture-us-0147", fixtureURL).href,
    );
    await ticket.bringToFront();
    await worker.evaluate(() => globalThis.captureFixtureTab());
    await expect(panel.locator("#existing-number")).toHaveText("DEMO-TK-0147");
    await expect(panel.locator("#existing-path-id")).toHaveText(
      "fixture-us-0147",
    );
    await expect(panel.locator("#existing-status")).toHaveText("Open");
    await expect(
      panel.locator("#existing-products tbody tr:first-child td"),
    ).toHaveText(["DEMO-0147", "Juniper J-42", "Under review"]);
    await expect(
      panel.locator("#existing-products tbody tr:last-child td"),
    ).toHaveText(["DEMO-0148", "Cedar Q-19", "Awaiting details"]);
    await expect(apply).toHaveCount(0);
    await expect(panel.locator("#native-status")).toContainText(
      "Connected to VeraFlow for Mac",
    );

    await ticket
      .locator("[data-ticket-details] tbody tr:first-child td:nth-child(2)")
      .evaluate((cell) => {
        cell.textContent = "Juniper J-42B";
      });
    await panel.locator("#existing-save").evaluate((button) => button.click());
    await expect(panel.locator("#existing-message")).toContainText(
      "changed since your review",
    );
    await expect(
      panel.locator("#existing-products tbody tr:first-child td:nth-child(2)"),
    ).toHaveText("Juniper J-42B");
    assert.equal(downloads, 0);

    await ticket.locator("[data-ticket-details] tbody").evaluate((body) => {
      body.rows[1].cells[0].textContent = body.rows[0].cells[0].textContent;
    });
    await panel
      .locator("#existing-refresh")
      .evaluate((button) => button.click());
    await expect(panel.locator("#existing-summary")).toBeHidden();
    await expect(panel.locator("#existing-message")).toContainText("verify");

    await ticket.goto(
      new URL("/service-access/fixture-ca-0228", fixtureURL).href,
    );
    await expect(panel.locator("#existing-ticket")).toBeHidden();
    await worker.evaluate(() => globalThis.captureFixtureTab());
    await expect(panel.locator("#existing-number")).toHaveText("DEMO-TK-0228");
    await expect(panel.locator("#existing-path-id")).toHaveText(
      "fixture-ca-0228",
    );
    await expect(panel.locator("#existing-status")).toHaveText("Closed");
    await expect(panel.locator("#existing-products tbody td")).toHaveText([
      "DEMO-CA-0228",
      "Juniper C-28",
      "Completed",
    ]);
    await expect(apply).toHaveCount(0);
    console.log(
      "Existing ticket readback verified IDs, status, serial-to-model row mapping and target changes.",
    );
    const lookup = {
      requestId: randomUUID(),
      caseId: randomUUID(),
      targetId: "fixture-native-ticket-v1",
      ticketNumber: "DEMO-TK-0228",
      issuedAt: Date.now(),
    };
    await broker.call("publishLookup", { lookup });
    await ticket.goto(new URL("/ticket-list.html", fixtureURL).href);
    await ticket.bringToFront();
    await worker.evaluate(() => globalThis.captureFixtureTab());
    await ticket
      .getByRole("searchbox", { name: "Ticket number" })
      .fill(lookup.ticketNumber);
    await ticket.getByRole("button", { name: "Search", exact: true }).click();
    await expect(panel.locator("#existing-message")).toContainText(
      "Exact match verified",
    );
    await ticket
      .getByRole("link", { name: lookup.ticketNumber, exact: true })
      .click();
    await expect(
      ticket.locator("main[data-veraflow-existing-ticket]"),
    ).toBeVisible();
    await worker.evaluate(() => globalThis.captureFixtureTab());
    await expect
      .poll(
        async () =>
          (await broker.call("status")).view.linkedReadback?.lookup?.request,
      )
      .toEqual(lookup);
    await broker.call("revoke", { requestId: lookup.requestId });
    assert.equal(downloads, 0);
    assert.deepEqual(unexpected, []);
  } finally {
    try {
      await Promise.allSettled([
        context?.close(),
        broker?.close(),
        registration?.remove(),
        stagedHost?.remove(),
        server && new Promise((done) => server.close(done)),
      ]);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}

const [, , app] = process.argv;
if (!app || process.platform !== "darwin")
  throw Error("Supply the built macOS App with its fixture broker and host.");
await main(app);
