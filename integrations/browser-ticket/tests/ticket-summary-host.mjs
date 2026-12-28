import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const home = await mkdtemp(join(tmpdir(), "veraflow-ticket-summary-"));
const mailbox = join(home, "Library/Application Support/com.veraflow.swift-preview/ticket-summary-bridge");
const host = fileURLToPath(new URL("../native/ticket-summary-host.mjs", import.meta.url));
const requestFile = join(mailbox, "request.json");
const binding = "a".repeat(64);
const issuedAt = Date.now() - 2_000;
const request = {
  id: randomUUID().toUpperCase(), issuedAt, expiresAt: issuedAt + 180_000,
  bindingKey: Buffer.alloc(32, 17).toString("base64"),
};
const report = {
  schema: "veraflow.ticket-summary/1", stage: "existing_ticket_check",
  status: "ok", coverage: "rendered_content_only", capturedAt: new Date().toISOString(),
  readOnly: true, submitted: false, networkRequestsByScanner: false, pageActionsPerformed: false,
  rawValuesIncluded: false, rawIdentifiersIncluded: false, rawPageTextIncluded: false,
  messageContentsIncluded: false, emailSubjectsIncluded: false, renderedChecksComplete: false,
  header: {
    accessNumber: "populated", accessNumberMatch: "exact", urlId: "hex32", status: "populated",
    assignee: "populated", ticketNumber: "DEMO-FICTIONAL-PRIVATE",
  },
  products: { status: "rendered_rows_verified", visibleCount: 1, pairedRows: 1, serial: "PRIVATE-SERIAL" },
  notes: { status: "partial", visibleCount: 4, latestTimestamp: "2026-12-27T09:47:11", body: "PRIVATE-NOTE" },
  emails: { status: "partial", visibleCount: 1, subject: "PRIVATE-SUBJECT", body: "PRIVATE-EMAIL" },
  emailNotifications: { status: "partial", visibleCount: 3 },
  operationLog: { status: "partial", visibleCount: 19, unclassifiedRows: 4 },
};

function send(message) {
  const body = Buffer.from(JSON.stringify(message));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(body.length);
  const processResult = spawnSync(process.execPath, [host], {
    env: { ...process.env, HOME: home }, input: Buffer.concat([length, body]),
  });
  assert.equal(processResult.status, 0);
  assert.equal(processResult.stderr.toString(), "");
  assert.equal(processResult.stdout.readUInt32LE(), processResult.stdout.length - 4);
  return JSON.parse(processResult.stdout.subarray(4));
}

try {
  assert.deepEqual(send({type:"ping"}), {status:"connected", protocol:1});
  await mkdir(mailbox, { recursive: true, mode: 0o700 });
  await writeFile(requestFile, JSON.stringify(request), { mode: 0o600 });
  const delivery = {type: "deliver", id: request.id, summary: {binding, report}};
  const file = join(mailbox, "reply-" + request.id.toLowerCase() + ".json");
  assert.deepEqual(send({type:"request"}), {status:"ready", id:request.id, bindingKey:request.bindingKey});
  assert.equal(send({...delivery, id:randomUUID()}).status, "no_request");
  assert.equal(send({...delivery, summary:{binding, report:{...report, rawIdentifiersIncluded:true}}}).status, "invalid");
  assert.equal(send({...delivery, summary:{binding, report:{...report, capturedAt:new Date(request.issuedAt - 1).toISOString()}}}).status, "invalid");
  await writeFile(requestFile, JSON.stringify({...request, expectedBinding:"b".repeat(64)}));
  assert.equal(send(delivery).status, "wrong_ticket");
  await assert.rejects(readFile(file), {code:"ENOENT"});
  await writeFile(requestFile, JSON.stringify({...request, expectedBinding:binding}));
  assert.equal(send(delivery).status, "received");
  assert.equal(send(delivery).status, "already_received");
  const stored = await readFile(file, "utf8");
  assert.ok(!stored.includes("PRIVATE"));
  assert.ok(!stored.includes(request.bindingKey));
  assert.equal(JSON.parse(stored).report.notes.visibleCount, 4);
  assert.equal(JSON.parse(stored).report.emailNotifications.visibleCount, 3);
  await rm(requestFile);
  assert.equal(send(delivery).status, "no_request");
  console.log("PASS: native framing, active request, stale and wrong ticket rejection, projection, and replay protection.");
} finally {
  await rm(home, { recursive: true, force: true });
}
