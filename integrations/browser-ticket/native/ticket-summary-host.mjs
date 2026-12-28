import { constants, readSync } from "node:fs";
import { link, lstat, open, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const maxFrame = 131072;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const digest = /^[a-f0-9]{64}$/u;
const captureTime = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/u;
const historyTime = /^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]{1,3})?)?(?:Z|[+-][0-9]{2}:[0-9]{2})?)?$/u;
const affirmative = {
  schema: "veraflow.ticket-summary/1", stage: "existing_ticket_check", status: "ok",
  coverage: "rendered_content_only", readOnly: true, submitted: false,
  networkRequestsByScanner: false, pageActionsPerformed: false, rawValuesIncluded: false,
  rawIdentifiersIncluded: false, rawPageTextIncluded: false, messageContentsIncluded: false,
  emailSubjectsIncluded: false,
};
const headerStates = new Set(["populated", "placeholder", "unverified", "ambiguous"]);
const coverage = new Set([
  "partial", "ambiguous", "unverified", "rendered_rows_verified", "rendered_history_verified",
  "rendered_log_verified", "visible_empty",
]);

function projectCollection(source, fields) {
  if (!coverage.has(source?.status)) throw Error("invalid collection");
  const result = { status: source.status };
  for (const field of fields) {
    const val = source[field];
    if (val == null) continue;
    if (!Number.isSafeInteger(val) || val < 0 || val > 100_000) throw Error("invalid count");
    result[field] = val;
  }
  if (source.latestTimestamp != null && fields.includes("visibleCount")) {
    if (typeof source.latestTimestamp !== "string" || !historyTime.test(source.latestTimestamp)) {
      throw Error("invalid history timestamp");
    }
    result.latestTimestamp = source.latestTimestamp;
  }
  return result;
}

// Keep business values out of the redacted report. Only an explicit import
// request may carry these allowlisted fields across the local mailbox.
function projectTicket(ticket,report) {
  const clean=(v,limit=160)=>{
    if(typeof v!=="string" || !v.trim() || v.length>limit || /[\u0000-\u0008\u000b-\u001f\u007f]/u.test(v))throw Error("bad field");
    return v.trim();
  };
  const optional=v=>v==null?null:clean(v);
  if(!ticket || !/^[A-Z0-9][A-Z0-9-]{1,83}$/.test(clean(ticket.number)) ||
      !/^[a-f0-9]{32}$/.test(clean(ticket.urlID)) ||
      report.header.status!=="populated" || !["populated","placeholder"].includes(report.header.assignee) ||
      (report.header.assignee==="populated")!==(ticket.assignee!=null) ||
      report.products.status!=="rendered_rows_verified" || !Array.isArray(ticket.products) ||
      !ticket.products.length || ticket.products.length>100 || ticket.products.length!==report.products.visibleCount ||
      ticket.products.length!==report.products.pairedRows || !Array.isArray(ticket.activity) ||
      ticket.activity.length>500) throw Error("bad ticket");
  const products=ticket.products.map(p=>({serial:clean(p.serial),salesModel:clean(p.salesModel),status:optional(p.status)}));
  if(new Set(products.map(p=>p.serial.toUpperCase())).size!==products.length)throw Error("duplicate");
  const customer={};
  for(const key of ["name","organization","phone","email","address","issue","country","state","region"]){
    if(ticket.customer?.[key]!=null)customer[key]=clean(ticket.customer[key],key==="issue"?2048:320);
  }
  const activity=ticket.activity.map(({kind,time})=>{
    if(!["notes","emails","emailNotifications"].includes(kind) ||
       (time!=null && (typeof time!=="string" || !historyTime.test(time))))throw Error("invalid history");
    return {kind,time:time??null};
  });
  return {number:ticket.number,urlID:ticket.urlID,status:clean(ticket.status),assignee:optional(ticket.assignee),customer,products,activity};
}

function projectSummary(summary, request, now) {
  const { binding, report } = summary ?? {};
  if (typeof binding !== "string" || !digest.test(binding) ||
      !Object.entries(affirmative).every(([name, expected]) => report?.[name] === expected) ||
      report.header?.accessNumber !== "populated" || report.header?.accessNumberMatch !== "exact" ||
      report.header?.urlId !== "hex32" || !headerStates.has(report.header?.status) ||
      !headerStates.has(report.header?.assignee) || typeof report.renderedChecksComplete !== "boolean" ||
      typeof report.capturedAt !== "string" || !captureTime.test(report.capturedAt)) {
    throw Error("invalid summary");
  }
  const captured = Date.parse(report.capturedAt);
  if (!Number.isSafeInteger(captured) || captured < request.issuedAt || captured > now || captured > request.expiresAt) {
    throw Error("out-of-window summary");
  }
  if ((request.importTicket===true)!==(summary.ticket!=null))throw Error("wrong mode");
  if (request.expectedBinding && request.expectedBinding !== binding) return null;
  return {
    binding,
    ...(request.importTicket===true && {ticket:projectTicket(summary.ticket,report)}),
    report: {
      ...affirmative, capturedAt: report.capturedAt, renderedChecksComplete: report.renderedChecksComplete,
      header: {
        accessNumber: "populated", accessNumberMatch: "exact", urlId: "hex32",
        status: report.header.status, assignee: report.header.assignee,
      },
      products: projectCollection(report.products, ["visibleCount", "pairedRows"]),
      notes: projectCollection(report.notes, ["visibleCount"]),
      emails: projectCollection(report.emails, ["visibleCount"]),
      ...(report.emailNotifications && { emailNotifications: projectCollection(report.emailNotifications, ["visibleCount"]) }),
      operationLog: projectCollection(report.operationLog, ["visibleCount", "unclassifiedRows"]),
    },
  };
}

async function readRequest(directory, now) {
  const identity = await lstat(directory);
  if (!identity.isDirectory() || identity.uid !== process.getuid() || (identity.mode & 0o077)) {
    throw Error("invalid mailbox");
  }
  const file = await open(join(directory, "request.json"), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.uid !== process.getuid() || (stats.mode & 0o077) || stats.size > 2048) {
      throw Error("invalid request file");
    }
    const request = JSON.parse(await file.readFile("utf8"));
    if (typeof request.id !== "string" || !uuid.test(request.id) ||
        !Number.isSafeInteger(request.issuedAt) || !Number.isSafeInteger(request.expiresAt) ||
        request.issuedAt > now || request.expiresAt <= now || request.expiresAt - request.issuedAt !== 180_000 ||
        typeof request.bindingKey !== "string" || !/^[A-Za-z0-9+/]{43}=$/u.test(request.bindingKey) ||
        (request.expectedBinding != null &&
         (typeof request.expectedBinding !== "string" || !digest.test(request.expectedBinding)))) {
      throw Error("invalid request");
    }
    return request;
  } finally {
    await file.close();
  }
}

export async function exchange(message, directory, now = Date.now()) {
  if (message?.type === "ping") return { status: "connected", protocol: 1 };
  if (!["request", "deliver"].includes(message?.type)) return { status: "invalid" };
  const request = await readRequest(directory, now).catch(() => null);
  if (!request) return { status: "no_request" };
  if (message.type === "request") {
    if (request.addSerial != null && (!request.expectedBinding || request.importTicket !== true ||
        typeof request.addSerial !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u.test(request.addSerial))) return {status:"invalid"};
    return { status: "ready", ...(request.addSerial && {addSerial: request.addSerial}), ...(request.importTicket===true && {importTicket:true}), id: request.id, bindingKey: request.bindingKey,
      ...(request.expectedBinding && { expectedBinding: request.expectedBinding }) };
  }
  if (message.id !== request.id) return { status: "no_request" };
  const summary = projectSummary(message.summary, request, now);
  if (!summary) return { status: "wrong_ticket" };
  const reply = join(directory, "reply-" + request.id.toLowerCase() + ".json");
  const staged = join(directory, ".reply-" + randomUUID());
  await writeFile(staged, JSON.stringify(summary), { flag: "wx", mode: 0o600 });
  try {
    if ((await readRequest(directory, now)).id !== request.id) return { status: "no_request" };
    await link(staged, reply);
    return { status: "received" };
  } catch (error) {
    if (error.code === "EEXIST") return { status: "already_received" };
    throw error;
  } finally {
    await rm(staged);
  }
}

function readExactly(length) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const count = readSync(0, buffer, offset, length - offset, null);
    if (count === 0) throw Error("incomplete native message");
    offset += count;
  }
  return buffer;
}

async function main() {
  const directory = join(homedir(), "Library/Application Support/com.veraflow.swift-preview/ticket-summary-bridge");
  let reply;
  try {
    const length = readExactly(4).readUInt32LE();
    if (length === 0 || length > maxFrame) throw Error("invalid message length");
    reply = await exchange(JSON.parse(readExactly(length).toString("utf8")), directory);
  } catch {
    reply = { status: "invalid" };
  }
  const body = Buffer.from(JSON.stringify(reply));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([length, body]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
