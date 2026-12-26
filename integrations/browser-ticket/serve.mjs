import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function serveFixture(folder) {
  const paths = new Map([
    ["/ticket.html", "text/html; charset=utf-8"],
    ["/ticket.css", "text/css; charset=utf-8"],
    ["/ticket.js", "text/javascript; charset=utf-8"],
  ]);
  return createServer(async (request, response) => {
    const type = paths.get(request.url);
    if (request.method !== "GET" || !type) return response.writeHead(404).end();
    try {
      const contents = await readFile(resolve(folder, request.url.slice(1)));
      response
        .writeHead(200, {
          "Content-Type": type,
          "Content-Security-Policy":
            "default-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'",
          "Cache-Control": "no-store",
        })
        .end(contents);
    } catch {
      response.writeHead(404).end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder =
    process.argv[2] ??
    fileURLToPath(new URL("./fixture/site", import.meta.url));
  serveFixture(folder).listen(4174, "127.0.0.1", () => {
    process.stdout.write(
      "Fictional ticket fixture: http://127.0.0.1:4174/ticket.html\n",
    );
  });
}
