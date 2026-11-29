import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function serveDestinations(port = 8765) {
  const housing = await readFile(
    new URL("housing.html", import.meta.url),
    "utf8",
  );
  const employment = await readFile(
    new URL("employment.html", import.meta.url),
    "utf8",
  );
  const modes = new Set([
    "normal",
    "prefilled",
    "stale",
    "disabled",
    "ambiguous",
    "missing",
    "navigation",
    "immediate",
    "late",
  ]);
  let visits = 0;
  let autosaves = 0;
  const server = createServer((request, response) => {
    const path = request.url ?? "";
    response.setHeader("Cache-Control", "no-store");
    if (request.method === "POST" && path === "/autosave") {
      request.resume();
      autosaves++;
      return response.writeHead(204).end();
    }
    if (request.method !== "GET") return response.writeHead(405).end();
    if (path === "/counts")
      return response
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ visits, autosaves }));
    const mode = /^\/housing-([a-z]+)\.html$/.exec(path)?.[1];
    const html =
      path === "/employment.html"
        ? employment
        : path === "/housing.html" || modes.has(mode ?? "")
          ? housing.replace("__FIXTURE_MODE__", mode ?? "normal")
          : undefined;
    if (html) {
      visits++;
      return response
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(html);
    }
    response.writeHead(404).end("Fixture route not found");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Fixture server did not bind");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    counts: () => ({ visits, autosaves }),
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const fixture = await serveDestinations();
  console.log(fixture.origin);
}
