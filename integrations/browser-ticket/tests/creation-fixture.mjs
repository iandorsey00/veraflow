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
  const bridge = await installChromeHarness(panel, ticket);
  const { bind } = bridge;
  const lookup = (caseId, ticketNumber, pathId, reuseTab) => ({
    requestId: randomUUID(),
    caseId,
    ticketNumber,
    pathId,
    targetId: profile.id,
    issuedAt: Date.now(),
    reuseTab,
  });
  const search = ticket.getByRole("searchbox", { name: "Ticket number" });
  const searchFor = async (number) => {
    await search.fill(number);
    await ticket.getByRole("button", { name: "Search", exact: true }).click();
    await expect(ticket.locator("[data-ticket-results]")).toHaveAttribute(
      "data-ticket-search-for",
      number,
    );
  };
  const message = panel.locator("#existing-message");
  const importPortableDraft = async (draft) => {
    await panel.locator("#draft").setInputFiles({
      name: "reviewed-draft.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(draft)),
    });
    await expect(panel.locator("#native-status")).toContainText(
      "Choose Use connected drafts",
    );
  };
  let portableDraft;
  for (const [usa, serial, number, pathId] of [
    [true, "DEMO-0147", "DEMO-TK-7401", "fixture-created-k6p8d"],
    [false, "DEMO-CA-0228", "DEMO-TK-7402", "fixture-created-v3m2q"],
    [true, "DEMO-0316", "DEMO-TK-7403", "fixture-created-n7h5q"],
  ]) {
    const caseId = randomUUID();
    bridge.draft = {
      format: "veraflow-ticket-draft",
      version: 1,
      binding: {
        caseId,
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
    bridge.sale = null;
    await ticket.goto(profile.url);
    if (usa) await bind();
    if (!usa)
      await panel.getByRole("button", { name: "Use connected drafts" }).click();
    await ticket.bringToFront();
    const apply = ticket.locator("[data-veraflow-ticket-apply]");
    await expect(apply).toBeVisible();
    await apply.click({ position: { x: 65, y: 49 } });
    await expect
      .poll(() => bridge.sale?.salesModel)
      .toBe(usa ? "Juniper J-42" : "Juniper C-28");
    assert.equal(
      await ticket.evaluate(() => window.fixtureMetrics.submissions),
      0,
    );
    assert.equal(
      await ticket.evaluate(() => window.fixtureMetrics.trustedBlur),
      1,
    );
    const offeredDraft = bridge.draft;
    bridge.draft = null;
    if (usa) {
      // Importing a portable draft leaves this panel in file-exchange mode.
      // A later paired lookup must still be able to read the selected ticket.
      portableDraft = offeredDraft;
      await importPortableDraft(portableDraft);
    }
    await ticket.bringToFront();
    await ticket.getByRole("button", { name: "Submit fixture" }).click();
    await expect(ticket).toHaveURL(origin + "/ticket-list.html");
    await expect(panel.locator("#existing-title")).toHaveText(
      "Verify new ticket",
    );
    await expect(ticket.locator("#ticket-list-notice")).toHaveText(
      `Created ticket ${number}.`,
    );
    await expect(search).toHaveValue(number);
    await expect(
      ticket.getByRole("link", { name: number, exact: true }),
    ).toBeVisible();

    bridge.lookup = lookup(caseId, number, undefined, usa ? undefined : true);
    bridge.received = null;
    if (usa) {
      await ticket.goto(`${origin}/service-access/${pathId}`);
      await expect(message).toContainText("Return to the list");
      assert.equal(bridge.received, null);
      await ticket.goto(origin + "/ticket-list.html");
      await expect(
        ticket.getByRole("link", { name: number, exact: true }),
      ).toBeVisible();
      await expect(message).toContainText("Exact match verified");
    } else {
      await expect
        .poll(() => bridge.readyRequestID)
        .toBe(bridge.lookup.requestId);
      await expect(message).toContainText("Exact match verified");
    }
    await searchFor(number + "0");
    await expect(ticket.locator("[data-ticket-results]")).toHaveAttribute(
      "data-ticket-search-for",
      number + "0",
    );
    await expect(ticket.locator("#ticket-search-status")).toHaveText(
      "No fictional tickets match that number.",
    );
    assert.equal(bridge.received, null);
    await searchFor(number.slice(0, -1));
    await expect(
      ticket.getByRole("link", { name: number, exact: true }),
    ).toBeVisible();
    await expect(message).toContainText(`Search for ${number}`);
    assert.equal(bridge.received, null);

    await searchFor(number);
    const results = ticket.locator("[data-ticket-results]");
    await expect(results).toHaveAttribute("data-ticket-search-for", number);
    await expect(message).toContainText("Exact match verified");
    if (usa) {
      await results
        .locator("li")
        .evaluate((row) => row.after(row.cloneNode(true)));
      await expect(message).toContainText(`Search for ${number}`);
      assert.equal(bridge.received, null);
      await searchFor(number);
      await expect(message).toContainText("Exact match verified");
      bridge.lookup = null;
      await ticket.goto(`${origin}/service-access/${pathId}`);
      assert.equal(bridge.received, null);
      // A new attempt for the same saved Access number must verify the list again.
      bridge.lookup = lookup(caseId, number);
      await expect(message).toContainText("Return to the list");
      await ticket.goto(origin + "/ticket-list.html");
      await searchFor(number);
      await expect(message).toContainText("Exact match verified");
    }
    // Render a conflicting visible number before the worker reads the detail.
    if (usa) {
      await expect.poll(bridge.hasListProof).toBe(true);
      const wrong = `${origin}/service-access/${pathId}`;
      await ticket.route(
        origin + "/creation-fixture.js",
        async (route) => {
          const response = await route.fetch();
          const body =
            (await response.text()) +
            '\ndocument.getElementById("detail-ticket-number").textContent = "DEMO-TK-9999";';
          await route.fulfill({ response, body });
        },
        { times: 1 },
      );
      await ticket.goto(wrong);
      await expect(message).toContainText(
        "The ticket identity could not be verified",
      );
      assert.equal(bridge.received, null);
      await ticket.goto(origin + "/ticket-list.html");
      await searchFor(number);
      await expect(message).toContainText("Exact match verified");
    }
    await ticket.getByRole("link", { name: number, exact: true }).click();
    await expect(ticket.locator("#detail-ticket-number")).toHaveText(number);
    await expect.poll(() => bridge.received?.ticketNumber).toBe(number);
    assert.equal(bridge.received.pathId, pathId);
    assert.equal(bridge.received.lookup.request.caseId, caseId);
    assert.equal(bridge.received.lookup.list.ticketNumber, number);
    assert.deepEqual(
      bridge.received.details.map((row) => row.serial),
      [serial],
    );
    bridge.lookup = null;
  }

  const linkedFresh = bridge.received;
  assert.equal(linkedFresh.ticketNumber, "DEMO-TK-7403");
  const serialEditor = ticket.locator(".ticket-serial-editor");
  const additionalSerial = serialEditor.getByRole("textbox", {
    name: "Serial number",
  });
  const addSerial = serialEditor.getByRole("button", { name: "Add serial" });
  const serialStatus = serialEditor.getByRole("status");
  const productRows = ticket.locator("[data-ticket-details] tbody tr");
  await serialEditor.locator("summary").click();
  await additionalSerial.fill("DEMO-UNKNOWN");
  await addSerial.click();
  await expect(serialStatus).toHaveText(
    "Enter a serial number from this fictional fixture.",
  );
  await additionalSerial.fill("DEMO-0316");
  await addSerial.click();
  await expect(serialStatus).toHaveText("DEMO-0316 is already on this ticket.");
  await additionalSerial.fill("demo-0148");
  await expect(serialEditor.locator(".ticket-serial-model")).toHaveText(
    "Sales Model · Cedar Q-19",
  );
  await serialEditor.locator("form").dispatchEvent("submit");
  await expect(productRows).toHaveCount(1);
  await addSerial.click();
  await expect(serialStatus).toHaveText("Added DEMO-0148 · Cedar Q-19");
  await expect(productRows).toHaveCount(2);
  await ticket.reload();
  await expect(productRows).toHaveCount(2);
  await serialEditor.locator("summary").click();
  await additionalSerial.fill("DEMO-0148");
  await addSerial.click();
  await expect(serialStatus).toHaveText("DEMO-0148 is already on this ticket.");
  await expect(productRows).toHaveCount(2);

  const noteBody = "Fictional follow-up complete.\nBoth Sales Models verified.";
  const noteEditor = ticket.locator(".ticket-note-editor");
  const noteInput = noteEditor.getByRole("textbox", {
    name: "Note",
    exact: true,
  });
  const saveNote = noteEditor.getByRole("button", { name: "Save note" });
  const noteRows = noteEditor.locator("[data-ticket-note]");
  await noteEditor.locator("summary").click();
  await noteInput.fill("  ");
  await saveNote.click();
  await expect(noteEditor.getByRole("status")).toHaveText(
    "Enter a note of up to 500 characters.",
  );
  await noteInput.fill(noteBody);
  await noteEditor.locator("form").dispatchEvent("submit");
  await expect(noteRows).toHaveCount(0);
  await saveNote.click();
  await expect(noteEditor.getByRole("status")).toHaveText("Note saved.");
  await expect(noteRows).toHaveCount(1);
  const savedNote = {
    id: await noteRows.getAttribute("data-ticket-note"),
    body: noteBody,
    createdAt: Number(await noteRows.getAttribute("data-created-at")),
  };
  await ticket.reload();
  await expect(noteRows).toHaveAttribute("data-ticket-note", savedNote.id);
  assert.equal(await noteRows.textContent(), noteBody);

  const email = {
    to: "customer@example.test",
    subject: "Fictional follow-up",
    body: "We verified both fictional Sales Models.\nThank you.",
  };
  const emailEditor = ticket.locator(".ticket-email-editor");
  const emailRows = emailEditor.locator("[data-ticket-email]");
  const to = emailEditor.getByRole("textbox", { name: "To", exact: true });
  const sendEmail = emailEditor.getByRole("button", { name: "Send email" });
  await emailEditor.locator("summary").click();
  await emailEditor
    .getByRole("textbox", { name: "Subject" })
    .fill(email.subject);
  await emailEditor.getByRole("textbox", { name: "Message" }).fill(email.body);
  await to.fill("recipient@public.invalid");
  await sendEmail.click();
  await expect(emailEditor.getByRole("status")).toHaveText(
    "Use a fictional address ending in .example or .test.",
  );
  await to.fill(email.to);
  await sendEmail.evaluate((button) => {
    button.click();
    button.form.requestSubmit(button);
  });
  await expect(emailRows).toHaveCount(0);
  await sendEmail.click();
  await expect(emailEditor.getByRole("status")).toHaveText(
    "Fictional email sent to this ticket.",
  );
  await expect(emailRows).toHaveCount(1);
  const savedEmail = {
    ...email,
    id: await emailRows.getAttribute("data-ticket-email"),
    sentAt: Number(await emailRows.getAttribute("data-sent-at")),
  };
  await ticket.reload();
  await expect(emailRows).toHaveAttribute("data-ticket-email", savedEmail.id);
  assert.equal(
    await emailRows.locator("[data-ticket-email-body]").textContent(),
    email.body,
  );

  bridge.received = null;
  bridge.lookup = lookup(
    linkedFresh.lookup.request.caseId,
    linkedFresh.ticketNumber,
    linkedFresh.pathId,
    true,
  );
  await expect.poll(() => bridge.received?.ticketNumber).toBe("DEMO-TK-7403");
  assert.equal(bridge.received.pathId, linkedFresh.pathId);
  assert.deepEqual(bridge.received.notes, [savedNote]);
  assert.deepEqual(bridge.received.emails, [savedEmail]);
  assert.deepEqual(
    bridge.received.details.map(({ serial, salesModel }) => [
      serial,
      salesModel,
    ]),
    [
      ["DEMO-0316", "Juniper J-42"],
      ["DEMO-0148", "Cedar Q-19"],
    ],
  );
  const openReadback = bridge.received;
  assert.equal(openReadback.status, "Open");
  bridge.lookup = null;

  const ticketStatus = ticket.locator("[data-ticket-status]");
  const closeEditor = ticket.locator(".ticket-close-editor");
  const closeTicket = closeEditor.getByRole("button", {
    name: "Close ticket",
    exact: true,
  });
  const secondTicketTab = await context.newPage();
  try {
    await secondTicketTab.goto(ticket.url());
    await expect(secondTicketTab.locator("[data-ticket-status]")).toHaveText(
      "Open",
    );
    await closeEditor.locator("summary").click();
    await closeTicket.evaluate((button) => button.click());
    await expect(ticketStatus).toHaveText("Open");
    await closeTicket.click();
    await expect(ticketStatus).toHaveText("Closed");
    await expect(closeEditor.getByRole("status")).toHaveText(
      "Fictional ticket closed.",
    );
    await expect(secondTicketTab.locator("[data-ticket-status]")).toHaveText(
      "Closed",
    );
    await expect(
      secondTicketTab.getByText("Add Ticket Email", { exact: true }),
    ).toBeHidden();
  } finally {
    await secondTicketTab.close();
  }
  await ticket.reload();
  await expect(ticketStatus).toHaveText("Closed");
  await expect(closeTicket).toBeHidden();
  await expect(productRows).toHaveCount(2);
  await expect(noteRows).toBeVisible();
  await expect(emailRows).toBeVisible();

  bridge.received = null;
  bridge.lookup = lookup(
    openReadback.lookup.request.caseId,
    openReadback.ticketNumber,
    openReadback.pathId,
    true,
  );
  await expect.poll(() => bridge.received?.status).toBe("Closed");
  assert.equal(bridge.received.ticketNumber, "DEMO-TK-7403");
  assert.equal(bridge.received.pathId, openReadback.pathId);
  assert.equal(bridge.received.assignee, openReadback.assignee);
  assert.deepEqual(bridge.received.details, openReadback.details);
  assert.deepEqual(bridge.received.notes, openReadback.notes);
  assert.deepEqual(bridge.received.emails, openReadback.emails);
  bridge.lookup = null;

  const originalPath = "fixture-us-0147";
  const originalNumber = "DEMO-TK-0147";
  const existingCase = randomUUID();
  bridge.lookup = lookup(existingCase);
  bridge.received = null;
  await ticket.goto(`${origin}/service-access/${originalPath}`);
  await expect(message).toContainText(`Confirm ${originalNumber}`);
  assert.equal(bridge.received, null);
  await panel.getByRole("button", { name: "Use This Ticket" }).click();
  await expect.poll(() => bridge.received?.ticketNumber).toBe(originalNumber);
  assert.equal(bridge.received.status, "Open");
  assert.equal(bridge.received.lookup.request.caseId, existingCase);
  assert.equal(bridge.received.lookup.list, undefined);
  assert.deepEqual(bridge.received.notes, []);
  assert.deepEqual(bridge.received.emails, []);
  assert.deepEqual(
    bridge.received.details.map((row) => row.serial),
    ["DEMO-0147", "DEMO-0148"],
  );

  bridge.lookup = null;
  await ticket.goto(profile.url);
  await expect(panel.locator("#connection")).toContainText(
    "Connected to the fictional ticket fixture",
  );
  bridge.lookup = lookup(randomUUID(), "DEMO-TK-0228", undefined, true);
  bridge.received = null;
  await expect(ticket).toHaveURL(origin + "/ticket-list.html");
  await expect.poll(() => bridge.readyRequestID).toBe(bridge.lookup.requestId);
  await searchFor("DEMO-TK-0228");
  await expect(message).toContainText("Exact match verified");
  await ticket.getByRole("link", { name: "DEMO-TK-0228", exact: true }).click();
  await expect(
    ticket.locator("main[data-veraflow-existing-ticket]"),
  ).toBeVisible();
  await expect(ticket.locator(".ticket-serial-editor")).toHaveCount(0);
  await expect.poll(() => bridge.received?.pathId).toBe("fixture-ca-0228");

  // Closing the side panel must not cancel an Access-number lookup. Open the
  // exact row before a background poll has had a chance to verify its result.
  bridge.lookup = null;
  await ticket.goto(profile.url);
  await expect(panel.locator("#connection")).toContainText(
    "Connected to the fictional ticket fixture",
  );
  bridge.disconnectPanel();
  bridge.hideTabURL = true;
  bridge.holdListPoll = true;
  bridge.received = null;
  bridge.lookup = lookup(randomUUID(), originalNumber, undefined, true);
  await expect(ticket).toHaveURL(origin + "/ticket-list.html");
  await expect.poll(() => bridge.readyRequestID).toBe(bridge.lookup.requestId);
  await expect
    .poll(() =>
      ticket.evaluate(() => Boolean(globalThis.veraflowTicketResultListener)),
    )
    .toBe(true);
  // The built-in ticket is already visible in the complete list.
  bridge.reportOldURLDuringDetailLoad = true;
  await ticket.getByRole("link", { name: originalNumber, exact: true }).click();
  await expect.poll(() => bridge.received?.pathId).toBe(originalPath);
  assert.equal(bridge.received.lookup.list.ticketNumber, originalNumber);
  bridge.reportOldURLDuringDetailLoad = false;
  bridge.holdListPoll = false;
  bridge.lookup = null;
  await panel.reload();
  await expect(panel.locator("#existing-number")).toHaveText(originalNumber);
  bridge.hideTabURL = false;

  bridge.lookup = null;
  await ticket.goto(profile.url);
  await importPortableDraft(portableDraft);
  bridge.lookup = lookup(existingCase, originalNumber, originalPath);
  bridge.received = null;
  await ticket.goto(origin + "/service-access/fixture-ca-0228");
  await expect(message).toContainText("This detail was not selected");
  assert.equal(bridge.received, null);
  await ticket.goto(`${origin}/service-access/${originalPath}`);
  await expect.poll(() => bridge.received?.pathId).toBe(originalPath);
  bridge.lookup = null;
  await ticket.goto(profile.url);
  await ticket.getByRole("button", { name: "Submit fixture" }).click();
  await expect(ticket).toHaveURL(profile.url);
  await expect(ticket.locator("#ticket-notices")).toHaveText(
    "Enter a fictional serial number before submitting.",
  );
  await ticket.locator("#serial").fill("DEMO-CA-0228");
  await ticket.getByRole("button", { name: "Submit fixture" }).click();
  await expect(ticket).toHaveURL(origin + "/ticket-list.html");
  await expect(ticket.locator("#ticket-list-notice")).toHaveText(
    "Ticket DEMO-TK-7402 already exists. No duplicate was created.",
  );
  await expect(
    ticket.getByRole("link", { name: "DEMO-TK-7402", exact: true }),
  ).toHaveCount(1);
  const outside = origin + "/outside-fixture";
  await ticket.route(outside, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Outside Review</title>",
    }),
  );
  await ticket.goto(outside);
  await expect(panel.locator("#existing-ticket")).toBeHidden();
  await ticket.goto(`${origin}/service-access/${originalPath}`);
  await expect(panel.locator("#connection")).toContainText("toolbar icon");
  await expect(panel.locator("#existing-ticket")).toBeHidden();
  await bind();
  await expect(panel.locator("#existing-number")).toHaveText(originalNumber);
  await ticket
    .locator("[data-ticket-header] div")
    .last()
    .locator("span")
    .last()
    .evaluate((name) => {
      name.textContent = "Reload.Example";
    });
  await panel.getByRole("button", { name: "Refresh ticket" }).click();
  await expect(panel.locator("#existing-assignee")).toHaveText(
    "Reload.Example",
  );
  await ticket.reload();
  await expect(panel.locator("#existing-number")).toHaveText(originalNumber);
  await expect(panel.locator("#existing-assignee")).toHaveText("Robin.Example");
  bridge.switchTab(false);
  await expect(panel.locator("#existing-ticket")).toBeHidden();
  bridge.switchTab(true);
  await expect(panel.locator("#existing-number")).toHaveText(originalNumber);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(unexpected, []);
  process.stdout.write(
    "PASS: Manual U.S. and Canadian submission, Access-number search, interruption, and synchronization of the manually closed DEMO-TK-7403 with its product rows, note, and fictional email.\n",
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
  const bridge = {
    draft: null,
    sale: null,
    lookup: null,
    received: null,
    readyRequestID: null,
  };
  const worker = {
    onConnect: event(),
    onMessage: event(),
    onUpdated: event(),
    onActivated: event(),
  };
  const tab = { id: 1, active: true, windowId: 1, status: "complete" };
  const id = "fictional-extension";
  const panelURL = origin + "/fixture-sidepanel.html";
  let portMessage;
  let portDisconnect;
  const session = {};
  bridge.hasListProof = () => {
    const evidence = session[`ticket-lookup-${tab.id}`];
    return (
      !!evidence?.list &&
      evidence.requestId === bridge.lookup?.requestId &&
      evidence.list.ticketNumber === bridge.lookup?.ticketNumber
    );
  };
  let documentId = randomUUID();
  let operationPort;

  await panel.exposeFunction("fixtureConnectPanel", () => {
    portMessage = event();
    portDisconnect = event();
    worker.onConnect.fire({
      name: "veraflow-ticket-panel",
      sender: { id, url: panelURL },
      onMessage: portMessage,
      onDisconnect: portDisconnect,
      postMessage: (message) =>
        void panel
          .evaluate((data) => globalThis.receiveFixturePort(data), message)
          .catch((error) => {
            if (!panel.isClosed()) throw error;
          }),
    });
  });
  await panel.exposeFunction("fixturePanelMessage", (message) => {
    portMessage?.fire(message);
  });
  await panel.addInitScript(() => {
    chrome.windows = { getCurrent: async () => ({ id: 1 }) };
    let connected;
    chrome.runtime = {
      getManifest: () => ({ permissions: ["nativeMessaging"] }),
      connect: () => {
        connected = globalThis.fixtureConnectPanel();
        return {
          postMessage: (message) =>
            void connected.then(() => globalThis.fixturePanelMessage(message)),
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
      getManifest: () => ({ permissions: ["nativeMessaging"] }),
      getURL: () => panelURL,
      onConnect: worker.onConnect,
      onMessage: worker.onMessage,
      connectNative: () => {
        const onMessage = event();
        let document;
        return {
          onMessage,
          onDisconnect: event(),
          disconnect: () => {},
          postMessage: ({ seq, command }) => {
            const reply = { seq, version: 1, status: "stale_operation" };
            if (command.type === "poll") {
              document = command.lookupDocument;
              if (document && bridge.lookup && !bridge.received) {
                Object.assign(reply, {
                  status: "lookup_available",
                  lookup: bridge.lookup,
                });
              } else if (command.document && bridge.draft && !bridge.sale) {
                Object.assign(reply, {
                  status: "draft_available",
                  draft: bridge.draft,
                  canApply: true,
                });
              } else
                reply.status = command.document
                  ? "connected"
                  : "bind_ticket_tab";
            } else if (
              command.type === "acknowledgeLookupTab" &&
              command.document === document &&
              command.requestId === bridge.lookup?.requestId &&
              bridge.lookup.reuseTab
            ) {
              bridge.readyRequestID = command.requestId;
              reply.status = "lookup_tab_ready";
            } else if (["claim", "check"].includes(command.type)) {
              reply.status = "claimed";
            } else if (command.type === "return") {
              bridge.sale = structuredClone(command.observation);
              reply.status = "received";
            } else if (
              command.type === "returnLookup" &&
              command.document === document &&
              document === documentId &&
              command.readback.lookup.request.requestId ===
                bridge.lookup?.requestId
            ) {
              bridge.received = structuredClone(command.readback);
              reply.status = "received";
            }
            queueMicrotask(() => onMessage.fire(reply));
          },
        };
      },
    },
    permissions: { contains: async () => true },
    windows: { update: async () => {} },
    action: { onClicked: event() },
    tabs: {
      get: async () => ({
        ...tab,
        url: bridge.hideTabURL ? undefined : ticket.url(),
      }),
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
      onActivated: worker.onActivated,
    },
    storage: {
      local: {
        setAccessLevel: async () => {},
        get: async (key) => ({ [key]: "a".repeat(64) }),
      },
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
        return [
          {
            documentId: current,
            result:
              bridge.holdListPoll &&
              args?.length === 4 &&
              args[0] === origin + "/ticket-list.html"
                ? null
                : result,
          },
        ];
      },
    },
  };
  const timers = [];
  const scope = {
    chrome,
    URL,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval: (...args) => {
      const timer = setInterval(...args);
      timers.push(timer);
      timer.unref();
      return timer;
    },
    clearInterval,
  };
  runInNewContext(await readFile(join(extension, "worker.js"), "utf8"), scope);
  ticket.on("framenavigated", (frame) => {
    if (frame !== ticket.mainFrame()) return;
    documentId = randomUUID();
    tab.status = "loading";
    if (
      bridge.reportOldURLDuringDetailLoad &&
      frame.url().startsWith(origin + "/service-access/")
    ) {
      worker.onUpdated.fire(
        tab.id,
        { status: "loading" },
        {
          ...tab,
          url: profile.url,
        },
      );
    }
    worker.onUpdated.fire(
      tab.id,
      {
        status: "loading",
        ...(bridge.hideTabURL ? {} : { url: frame.url() }),
      },
      tab,
    );
  });
  ticket.on("load", () => {
    tab.status = "complete";
    worker.onUpdated.fire(tab.id, { status: "complete" }, tab);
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
  bridge.disconnectPanel = () => portDisconnect.fire();
  bridge.bind = async () => {
    await ticket.bringToFront();
    await scope.captureFixtureTab();
  };
  bridge.switchTab = (active) => {
    tab.active = active;
    worker.onActivated.fire({
      tabId: active ? tab.id : 2,
      windowId: tab.windowId,
    });
  };
  panel.on("close", () => timers.forEach(clearInterval));
  return bridge;
}
