import { studioAction } from "./studio";
import { readPdfOutput, visualPdfTemplate } from "./pdf-destination";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { definition, findInstance } from "./engine";
import { workflowAction, workflowStatus } from "./actions";
import {
  dashboardFieldLabels,
  inspectDashboardRecord,
} from "./dashboard-record";
import type { WorkflowDatabase } from "./store";
import type { WorkflowWorker } from "./worker";
import { DestinationAuthoring } from "./destination-authoring";
import { en } from "../locales/en";
import { SourceSyntaxError } from "../core/source";

import { googleFormsProvider } from "./google-forms";
import { Questionnaires } from "./questionnaires";
import type { ConnectedCollectionProvider } from "./provider";

import { dashboardPort } from "./dashboard-port";
export { dashboardPort } from "./dashboard-port";
const assets = new Map([
  ["/", ["dashboard.html", "text/html; charset=utf-8"]],
  ["/dashboard.js", ["dashboard-client.js", "text/javascript; charset=utf-8"]],
  [
    "/destination-builder.js",
    ["destination-builder.js", "text/javascript; charset=utf-8"],
  ],
  ["/visual-pdf.js", ["visual-pdf.js", "text/javascript; charset=utf-8"]],
  ["/studio.js", ["../studio.js", "text/javascript; charset=utf-8"]],
  ["/studio.css", ["../studio.css", "text/css; charset=utf-8"]],
  ["/dashboard.css", ["dashboard.css", "text/css; charset=utf-8"]],
]);

const pdfjs = dirname(
  createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
);
const pdfjsModules = new Set(["pdf", "pdf.worker", "pdf.renderer"]);

async function pdfPreviewAsset(path: string) {
  const match =
    /^\/pdfjs\/([a-zA-Z0-9_.-]+)(?:\/([a-zA-Z0-9_-]+\.(?:pfb|ttf|bcmap)))?$/.exec(
      path,
    );
  if (!match) return;
  const [, item, file] = match;
  if (!file && pdfjsModules.has(item))
    return {
      type: "text/javascript; charset=utf-8",
      bytes: await readFile(join(pdfjs, "legacy", "build", item + ".min.mjs")),
    };
  if (file && (item === "cmaps" || item === "standard_fonts")) {
    const bytes = await readFile(join(pdfjs, item, file)).catch(
      () => undefined,
    );
    if (bytes) return { type: "application/octet-stream", bytes };
  }
}

async function body(request: IncomingMessage) {
  if (request.headers["content-type"] !== "application/json")
    throw Error("workflowInvalidRequest");
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 8 * 1024 * 1024) throw Error("workflowInputTooLarge");
    chunks.push(chunk);
  }
  const value: unknown = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
  );
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("workflowInvalidRequest");
  return value as Record<string, unknown>;
}

export async function startDashboard(
  db: WorkflowDatabase,
  worker: WorkflowWorker,
  port = dashboardPort,
  provider: ConnectedCollectionProvider = googleFormsProvider(),
) {
  const authoring = new DestinationAuthoring(db, () => {
    if (!worker.adapter.inspectionContext)
      throw Error("destinationBrowserUnavailable");
    return worker.adapter.inspectionContext();
  });
  const questionnaires = new Questionnaires(
    db,
    provider,
    worker.responseDirectory,
  );
  worker.pollProvider = (signal) => questionnaires.poll(signal);
  const key = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${key}`);
  let origin = "";
  const requests = new Set<Promise<unknown>>();
  const server = createServer(
    {
      requestTimeout: 10000,
      headersTimeout: 5000,
      maxHeaderSize: 8192,
    },
    (request, response) => {
      const task = handle(request, response).catch((error) => {
        if (response.headersSent || response.destroyed) return;
        // Exclude paths, form content, browser errors and tokens from UI errors.
        const code =
          error instanceof SourceSyntaxError
            ? "invalidSource"
            : error instanceof Error
              ? error.message.split(":")[0]
              : "";
        const field =
          (code === "recordUnknownField" || code === "workflowUnknownField") &&
          error instanceof Error &&
          error.message.startsWith(code + ":")
            ? error.message.slice(code.length + 1)
            : undefined;
        const line =
          code === "recordInputSyntax" && error instanceof Error
            ? Number(error.message.slice(code.length + 1))
            : undefined;
        json(response, 400, {
          ...(line && Number.isSafeInteger(line) && line > 0 ? { line } : {}),
          ...(field &&
          field.length <= 1024 &&
          !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(field)
            ? { field }
            : {}),
          code: Object.hasOwn(en, code) ? code : "unexpectedError",
        });
      });
      requests.add(task);
      const finish = () => requests.delete(task);
      void task.then(finish, finish);
    },
  );
  const assetsContent = new Map(
    await Promise.all(
      [...assets].map(
        async ([route, [file, type]]) =>
          [
            route,
            { bytes: await readFile(new URL(file, import.meta.url)), type },
          ] as const,
      ),
    ),
  );

  function json(response: ServerResponse, status: number, value: unknown) {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify(value));
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    // Validate the literal host to prevent DNS-rebinding access to local data.
    if (request.headers.host !== origin.slice("http://".length))
      return json(response, 403, { code: "workflowHostRejected" });
    const path = (request.url ?? "").split("?")[0];
    const asset =
      assetsContent.get(path) ??
      (request.method === "GET" && path.startsWith("/pdfjs/")
        ? await pdfPreviewAsset(path)
        : undefined);
    if (request.method === "GET" && asset) {
      response.writeHead(200, { "Content-Type": asset.type });
      return response.end(asset.bytes);
    }
    if (path !== "/api" && path !== "/api/status")
      return json(response, 404, { code: "workflowUnknownAction" });
    const supplied = Buffer.from(request.headers.authorization ?? "");
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return json(response, 401, { code: "workflowUnlockRequired" });
    if (request.method === "GET" && path === "/api/status")
      return json(response, 200, {
        ...workflowStatus(db),
        fieldLabels: dashboardFieldLabels(db.read()),
        collectionConnection: questionnaires.status(),
      });
    if (
      request.method !== "POST" ||
      path !== "/api" ||
      request.headers.origin !== origin
    )
      return json(response, 403, { code: "workflowOriginRejected" });
    const args = await body(request);
    let result;
    if (typeof args.action === "string" && args.action.startsWith("studio-"))
      return json(response, 200, await studioAction(db, args.action, args));
    if (typeof args.action === "string" && args.action.startsWith("builder-")) {
      return json(
        response,
        200,
        await authoring.handle(args.action, args, origin),
      );
    }
    switch (args.action) {
      case "pdf-visual-template":
      case "pdf-visual-preview": {
        const bytes =
          args.action === "pdf-visual-template"
            ? await visualPdfTemplate(db.folder, String(args.template))
            : await authoring.visualPreview(args);
        response.writeHead(200, { "Content-Type": "application/pdf" });
        return response.end(bytes);
      }
      case "record-inspect":
        result = { fields: inspectDashboardRecord(db.read(), String(args.id)) };
        break;
      case "collection-provider":
        result = await questionnaires.configure(
          String(args.operation),
          typeof args.credentials === "string" ? args.credentials : undefined,
        );
        break;
      case "questionnaire":
        result = await questionnaires.operate(
          String(args.id),
          String(args.operation),
          typeof args.requestId === "string" ? args.requestId : undefined,
          args.approved === true,
        );
        break;
      case "rescan":
        result = { entries: await worker.scan(true) };
        break;
      case "test":
        await worker.adapter.test(
          definition(db.read(), String(args.id), String(args.revision)).workflow
            .destination,
        );
        result = { ok: true };
        break;
      case "pdf-output": {
        const instance = findInstance(db.read(), String(args.id));
        const pdf = instance.attempts.at(-1)?.report?.pdf;
        if (
          !pdf?.output ||
          !["autofilled", "completed"].includes(instance.state)
        )
          throw Error("pdfOutputUnavailable");
        const { filename, buffer } = await readPdfOutput(
          db.folder,
          instance.id,
          pdf.digest,
        );
        response.writeHead(200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
        });
        return response.end(buffer);
      }
      case "reveal":
        await worker.adapter.reveal(
          findInstance(db.read(), String(args.id)).id,
        );
        result = { ok: true };
        break;
      default:
        result = await workflowAction(db, String(args.action), args);
        if (
          args.action === "execution" &&
          ["complete", "cancel"].includes(String(args.transition))
        )
          await worker.adapter.release(String(args.id));
    }
    worker.reconsider();
    json(response, 200, result);
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("workflowDashboardUnavailable");
  origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    accessUrl: `${origin}/#${key}`,
    close: async () => {
      const stopped = new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      await authoring.close();
      await questionnaires.disconnect();
      await Promise.allSettled(requests);
      await stopped;
    },
  };
}
