import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { registerDevelopmentHost } from "./register-macos.mjs";
import { serveFixture } from "../serve.mjs";

if (process.platform !== "darwin") throw Error("This launcher requires macOS.");
const chromeKit = await realpath(
  fileURLToPath(new URL("../", import.meta.url)),
);
const app = await realpath(
  process.argv[2] ?? resolve(chromeKit, "../Work/Native/VeraFlow Swift.app"),
);
const profile = resolve(chromeKit, "../Work/chrome-native-swift-review");
const helper = resolve(app, "Contents/MacOS/veraflow-ticket-host");
const fixtureURL = "http://127.0.0.1:4176/ticket.html";
const server = serveFixture(resolve(chromeKit, "Extension/fixture"));
let registration;
let finish;
const stopped = new Promise((done) => {
  finish = done;
});
const signals = ["SIGINT", "SIGTERM"];
for (const signal of signals) process.once(signal, finish);

try {
  server.listen(4176, "127.0.0.1");
  await once(server, "listening");
  registration = await registerDevelopmentHost(profile, helper);
  execFileSync("/usr/bin/open", ["-na", app]);
  execFileSync("/usr/bin/open", [
    "-na",
    "Google Chrome",
    "--args",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    "--disable-background-networking",
    fixtureURL,
    "chrome://extensions/",
  ]);
  process.stdout.write(
    `Fictional ticket ${fixtureURL}\nLoad unpacked extension from ${resolve(chromeKit, "Extension")}\nKeep this terminal open until both cases are checked.\n`,
  );
  await stopped;
} finally {
  for (const signal of signals) process.off(signal, finish);
  await Promise.all([
    registration?.remove(),
    new Promise((done) => server.close(done)),
  ]);
}
