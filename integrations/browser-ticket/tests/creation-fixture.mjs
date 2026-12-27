import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { expect } from "@playwright/test";
import { chromium } from "playwright";
import { serveFixture } from "../serve.mjs";

const browserTicket = fileURLToPath(new URL("../", import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), "veraflow-creation-"));
const extension = join(scratch, "extension");
const server = serveFixture(join(browserTicket, "fixture/site"));
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = JSON.parse(
  await readFile(join(browserTicket, "native/profile.json"), "utf8"),
);
profile.url = origin + "/ticket.html";
const profileFile = join(scratch, "profile.json");
let context;
try {
  await writeFile(profileFile, JSON.stringify(profile));
  await build({
    absWorkingDir: browserTicket,
    entryPoints: {
      page: "src/page.js",
      sidepanel: "src/sidepanel.js",
      worker: "tests/worker-entry.js",
    },
    alias: {
      "ticket-contract": join(
        browserTicket,
        "../../src/core/ticket-contract.ts",
      ),
      "ticket-profile": profileFile,
    },
    bundle: true,
    format: "iife",
    outdir: extension,
  });
  const browser = await chromium.launch({
    executablePath: process.env.VERAFLOW_CHROMIUM_EXECUTABLE,
  });
  context = await browser.newContext({ bypassCSP: true });
  const unexpected = [];
  await context.route(/^https?:\/\//u, (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  const panel = await context.newPage();
  const ticket = await context.newPage();
  const pageErrors = [];
  for (const page of [panel, ticket])
    page.on("pageerror", (error) => pageErrors.push(error.message));
  const bind = await installChromeHarness(panel, ticket);
  const panelClick = (selector) =>
    panel.locator(selector).evaluate((button) => button.click());
  const submitCount = () =>
    ticket.evaluate(() => window.fixtureMetrics.submissions);

  for (const usa of [true, false]) {
    const serial = usa ? "DEMO-0147" : "DEMO-CA-0228";
    const number = usa ? "DEMO-TK-7401" : "DEMO-TK-7402";
    const pathId = usa ? "fixture-created-k6p8d" : "fixture-created-v3m2q";
    const draft = {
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
      fields: {
        customerName: usa ? "Ari Fiction" : "Sam Fiction",
        problemDescription: "Fictional ticket creation",
        ticketSource: "Voice",
        brand: "Juniper Labs",
        serviceType: "Assistance",
        serviceMode: "General support",
        region: "Northern zone",
        country: usa ? "Fictional United States" : "Fictional Canada",
        ...(usa && {
          customerState: "California (CA)",
          assignee: "Robin.Example",
        }),
      },
    };
    await ticket.goto(profile.url);
    await bind();
    await panel.locator("#draft").setInputFiles({
      name: "fixture-draft.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(draft)),
    });
    await expect(panel.locator("#serial")).toHaveText(serial);
    await panelClick("#auth");
    await expect(panel.locator("#status")).toContainText(
      "Apply to Ticket is ready",
    );
    const apply = ticket.locator("[data-veraflow-ticket-apply]");
    await ticket.bringToFront();
    await apply.click({ position: { x: 65, y: 49 } });
    await expect(panel.locator("#creation-message")).toContainText(
      "Ready to watch",
    );
    assert.equal(await submitCount(), 0);

    if (usa) {
      const wrongTab = await context.newPage();
      await wrongTab.goto(profile.url);
      await wrongTab.locator("#ticket-notices").evaluate((notices) => {
        const other = document.createElement("p");
        other.setAttribute("role", "status");
        other.dataset.createdTicketNotice = "";
        other.textContent = "Created ticket DEMO-TK-7402";
        notices.append(other);
      });
      await wrongTab.close();
      await ticket.bringToFront();
      await ticket.locator("#ticket-notices").evaluate((notices) => {
        const stale = document.createElement("p");
        stale.setAttribute("role", "status");
        stale.dataset.createdTicketNotice = "";
        stale.textContent = "Created ticket DEMO-TK-7402";
        notices.append(stale);
      });
      await expect(panel.locator("#creation-message")).toContainText(
        "Ready to watch",
      );
    }
    await ticket.getByRole("button", { name: "Submit fixture" }).click();
    await expect(ticket).toHaveURL(profile.url);
    await expect(ticket.getByText(`Created ticket ${number}`)).toBeVisible();
    await expect(panel.locator("#creation-message")).toContainText(
      `Chrome saw ${number} created`,
    );
    assert.equal(await submitCount(), 1);

    if (usa) {
      // A correct detail URL cannot bypass the list check.
      await ticket.goto(`${origin}/service-access/${pathId}`);
      await bind();
      await expect(panel.locator("#existing-message")).toContainText(
        "Couldn’t verify",
      );
      await expect(panel.locator("#existing-save")).toBeHidden();
      await ticket
        .getByRole("link", { name: "Return to fictional ticket list" })
        .click();
    } else {
      await ticket
        .getByRole("link", { name: "Open fictional ticket list" })
        .click();
    }
    const search = ticket.getByRole("searchbox", { name: "Ticket number" });
    const runSearch = () =>
      ticket.getByRole("button", { name: "Search", exact: true }).click();
    await search.fill(number + "0");
    await runSearch();
    await bind();
    await expect(panel.locator("#existing-message")).toContainText(
      "Continue only",
    );
    await expect(panel.locator("#existing-save")).toBeHidden();
    await search.fill(number.slice(0, -1));
    await runSearch();
    await expect(
      ticket.getByRole("link", { name: number, exact: true }),
    ).toBeVisible();
    await panelClick("#existing-refresh");
    await expect(panel.locator("#existing-message")).toContainText(
      "Continue only",
    );

    await search.fill(number);
    await runSearch();
    await panelClick("#existing-refresh");
    await expect(panel.locator("#existing-message")).toContainText(
      "Exact match verified",
    );
    if (usa) {
      await ticket
        .locator("[data-ticket-result]")
        .evaluate((item) => item.after(item.cloneNode(true)));
      await panelClick("#existing-refresh");
      await expect(panel.locator("#existing-message")).toContainText(
        "Continue only",
      );
      await runSearch();
      await panelClick("#existing-refresh");
      await expect(panel.locator("#existing-message")).toContainText(
        "Exact match verified",
      );
    }
    await ticket.getByRole("link", { name: number, exact: true }).click();
    await expect(ticket.locator("#detail-ticket-number")).toHaveText(number);
    await bind();
    await expect(panel.locator("#existing-title")).toHaveText(
      "New ticket verified",
    );
    await expect(panel.locator("#existing-assignee")).toHaveText(
      usa ? "Robin.Example" : "Taylor.Example",
    );
    if (usa) {
      await ticket.locator("#detail-serial").evaluate((cell) => {
        cell.textContent = "DEMO-OTHER";
      });
      await panelClick("#existing-save");
      await expect(panel.locator("#existing-save")).toBeHidden();
      await ticket.reload();
      await bind();
      await expect(panel.locator("#existing-title")).toHaveText(
        "New ticket verified",
      );
    }
    const [download] = await Promise.all([
      panel.waitForEvent("download", { timeout: 10_000 }),
      panelClick("#existing-save"),
    ]);
    assert.equal(
      download.suggestedFilename(),
      `veraflow-created-ticket-${number}.json`,
    );
    const observed = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(observed.pathId, pathId);
    assert.equal(observed.ticketNumber, number);
    assert.deepEqual(observed.creation.binding, draft.binding);
    assert.equal(observed.creation.notice.ticketNumber, number);
    assert.equal(observed.creation.list.pathId, pathId);
    assert.deepEqual(
      observed.details.map((detail) => detail.serial),
      [serial],
    );
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(unexpected, []);
  process.stdout.write(
    "PASS: Manual U.S. and Canadian fixture submission, notice, exact list match, detail proof, and reviewed export.\n",
  );
} finally {
  await context?.browser()?.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(scratch, { recursive: true, force: true });
}

async function installChromeHarness(panel, ticket) {
  // Run the real worker, page script and side panel. Only Chrome's extension
  // transport is emulated so this also runs where unpacked extensions are disabled.
  const event = () => {
    const listeners = [];
    return {
      addListener: (listener) => listeners.push(listener),
      fire: (...args) => listeners.map((listener) => listener(...args)),
    };
  };
  const worker = { onConnect: event(), onMessage: event(), onUpdated: event() };
  const tab = { id: 1, active: true, windowId: 1 };
  const id = "fictional-extension";
  const panelURL = origin + "/fixture-sidepanel.html";
  const portMessage = event();
  const session = {};
  let documentId = randomUUID();
  let operationPort;

  await panel.exposeFunction("fixtureConnectPanel", () =>
    worker.onConnect.fire({
      name: "veraflow-ticket-panel",
      sender: { id, url: panelURL },
      onMessage: portMessage,
      onDisconnect: event(),
      postMessage: (message) =>
        void panel.evaluate(
          (data) => globalThis.receiveFixturePort(data),
          message,
        ),
    }),
  );
  await panel.exposeFunction("fixturePanelMessage", (message) => {
    portMessage.fire(message);
  });
  await panel.addInitScript(() => {
    chrome.windows = { getCurrent: async () => ({ id: 1 }) };
    chrome.runtime = {
      getManifest: () => ({}),
      connect: () => {
        void globalThis.fixtureConnectPanel();
        return {
          postMessage: globalThis.fixturePanelMessage,
          onMessage: {
            addListener: (listener) => {
              globalThis.receiveFixturePort = listener;
            },
          },
          onDisconnect: { addListener: () => {} },
        };
      },
    };
  });
  await ticket.exposeFunction(
    "fixtureRuntimeMessage",
    (message) =>
      new Promise((resolve) => {
        const listeners = worker.onMessage.fire(
          message,
          {
            id,
            tab,
            documentId,
            frameId: 0,
            url: ticket.url(),
          },
          resolve,
        );
        if (!listeners.includes(true)) resolve();
      }),
  );
  await ticket.exposeFunction("fixtureOperationResult", (message) => {
    operationPort?.onMessage.fire(message);
  });
  await ticket.addInitScript((runtimeId) => {
    chrome.runtime = {
      id: runtimeId,
      sendMessage: globalThis.fixtureRuntimeMessage,
      onConnect: {
        addListener: (listener) => {
          globalThis.fixtureAttachOperation = (message) => {
            let receive;
            listener({
              name: "veraflow-ticket-operation",
              sender: { id: runtimeId },
              onMessage: {
                addListener: (callback) => {
                  receive = callback;
                },
              },
              onDisconnect: { addListener: () => {} },
              postMessage: globalThis.fixtureOperationResult,
            });
            void receive?.(message);
          };
        },
      },
    };
  }, id);
  const chrome = {
    runtime: {
      id,
      getManifest: () => ({}),
      getURL: () => panelURL,
      onConnect: worker.onConnect,
      onMessage: worker.onMessage,
    },
    action: { onClicked: event() },
    tabs: {
      get: async () => ({ ...tab, url: ticket.url() }),
      query: async () => [tab],
      connect: () => {
        operationPort = {
          onMessage: event(),
          onDisconnect: event(),
          disconnect: () => {},
          postMessage: (message) =>
            void ticket.evaluate(
              (data) => globalThis.fixtureAttachOperation(data),
              message,
            ),
        };
        return operationPort;
      },
      onRemoved: event(),
      onUpdated: worker.onUpdated,
      onActivated: event(),
    },
    storage: {
      session: {
        get: async (key) => ({ [key]: session[key] }),
        set: async (value) => Object.assign(session, structuredClone(value)),
        remove: async (keys) => {
          for (const key of [keys].flat()) delete session[key];
        },
      },
    },
    scripting: {
      executeScript: async ({ target, func, args, files }) => {
        const current = documentId;
        if (target.documentIds && !target.documentIds.includes(current))
          throw Error("Document changed");
        if (files)
          await ticket.addScriptTag({ path: join(extension, files[0]) });
        const result = func
          ? await ticket.evaluate(
              ({ source, args }) =>
                new Function(`return (${source})`)()(...args),
              {
                source: String(func),
                args: args ?? [],
              },
            )
          : undefined;
        return [{ documentId: current, result }];
      },
    },
  };
  const scope = {
    chrome,
    URL,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  runInNewContext(await readFile(join(extension, "worker.js"), "utf8"), scope);
  ticket.on("framenavigated", (frame) => {
    if (frame !== ticket.mainFrame()) return;
    documentId = randomUUID();
    worker.onUpdated.fire(tab.id, { status: "loading", url: frame.url() }, tab);
    // The next explicit capture runs through the worker's navigation queue.
  });
  await panel.route(panelURL, (route) =>
    route.fulfill({
      contentType: "text/html",
      path: join(browserTicket, "src/sidepanel.html"),
    }),
  );
  await panel.route(origin + "/sidepanel.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      path: join(extension, "sidepanel.js"),
    }),
  );
  await panel.goto(panelURL);
  return async () => {
    await ticket.bringToFront();
    await scope.captureFixtureTab();
  };
}
