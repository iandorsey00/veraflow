import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function prepareDevelopmentHelper(app) {
  const source = resolve(app, "Contents/MacOS/veraflow-ticket-host");
  const directory = await mkdtemp(
    resolve(await realpath("/tmp"), "vf-chrome-host-"),
  );
  const helper = resolve(directory, "veraflow-ticket-host");
  const remove = () => rm(directory, { recursive: true, force: true });
  try {
    // Chrome starts the helper with its containing directory as the working
    // directory. Keep it in a private session directory even if the kit is in Downloads.
    execFileSync("/usr/bin/codesign", ["--verify", "--strict", source]);
    execFileSync("/usr/bin/ditto", [
      "--rsrc",
      "--extattr",
      "--qtn",
      source,
      helper,
    ]);
    execFileSync("/usr/bin/codesign", ["--verify", "--strict", helper]);
    return { helper, remove };
  } catch (error) {
    await remove();
    throw error;
  }
}

async function launch() {
  if (process.platform !== "darwin")
    throw Error("This launcher requires macOS.");
  const [, , option, kit] = process.argv;
  if (option === "--kit" && !kit)
    throw Error(
      "Pass the path to the extracted acceptance folder after --kit.",
    );
  const chromeKit = await realpath(
    option === "--kit"
      ? resolve(kit, "Chrome")
      : fileURLToPath(new URL("../", import.meta.url)),
  );
  const app = await realpath(
    (option === "--kit" ? undefined : option) ??
      resolve(chromeKit, "../Work/Native/VeraFlow Swift.app"),
  );
  const { registerDevelopmentHost } = await import(
    pathToFileURL(resolve(chromeKit, "native/register-macos.mjs"))
  );
  const { serveFixture } = await import(
    pathToFileURL(resolve(chromeKit, "serve.mjs"))
  );
  const profile = resolve(chromeKit, "../Work/chrome-native-swift-review");
  const fixtureURL = "http://127.0.0.1:4176/ticket.html";
  const server = serveFixture(resolve(chromeKit, "Extension/fixture"));
  let helper, registration, finish;
  const stopped = new Promise((done) => {
    finish = done;
  });
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.once(signal, finish);

  try {
    server.listen(4176, "127.0.0.1");
    await once(server, "listening");
    helper = await prepareDevelopmentHelper(app);
    registration = await registerDevelopmentHost(profile, helper.helper);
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
      `Fictional ticket ${fixtureURL}\nLoad unpacked extension from ${resolve(chromeKit, "Extension")}\nThe signed Chrome helper is ready in its private session directory.\nKeep this terminal open until both cases are checked.\n`,
    );
    await stopped;
  } finally {
    for (const signal of signals) process.off(signal, finish);
    try {
      await registration?.remove();
    } finally {
      await Promise.all([
        helper?.remove(),
        new Promise((done) => server.close(done)),
      ]);
    }
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await launch();
}
