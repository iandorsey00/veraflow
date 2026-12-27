import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function serveFixture(folder) {
  const paths = new Map([
    ["/ticket.html", ["ticket.html", "text/html"]],
    ["/ticket.css", ["ticket.css", "text/css"]],
    ["/ticket.js", ["ticket.js", "text/javascript"]],
    ["/ticket-list.html", ["ticket-list.html", "text/html"]],
    ["/creation-fixture.js", ["creation-fixture.js", "text/javascript"]],
    [
      "/service-access/fixture-created-k6p8d",
      ["created-ticket.html", "text/html"],
    ],
    [
      "/service-access/fixture-created-v3m2q",
      ["created-ticket.html", "text/html"],
    ],
    [
      "/service-access/fixture-created-n7h5q",
      ["created-ticket.html", "text/html"],
    ],
    ["/service-access/fixture-us-0147", ["existing-us.html", "text/html"]],
    ["/service-access/fixture-ca-0228", ["existing-ca.html", "text/html"]],
  ]);
  return createServer(async (request, response) => {
    const file = paths.get(request.url);
    if (request.method !== "GET" || !file) return response.writeHead(404).end();
    const [name, type] = file;
    try {
      const contents = await readFile(resolve(folder, name));
      response
        .writeHead(200, {
          "Content-Type": `${type}; charset=utf-8`,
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
