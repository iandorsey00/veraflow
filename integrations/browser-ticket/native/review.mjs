import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const starter = null; // Embedded in the standalone download.
const extensionId = "hpihlckcmllenepeloickcbcmpkmggel";
const browserProfile = "Work/chrome-native-swift-review";
const extensionManifest = "Chrome/Extension/manifest.json";
const appZip = "Mac/VeraFlow-Mac-arm64.zip";
const appRelativePath = "Work/Native/VeraFlow Swift.app";
const launcher = "Chrome/native/start-swift-review.mjs";
const required = [
  "ACCEPTANCE.md",
  launcher,
  "Chrome/native/register-macos.mjs",
  "Chrome/native/development.json",
  "Chrome/serve.mjs",
  "Chrome/Extension/worker.js",
  "Chrome/Extension/sidepanel.html",
  extensionManifest,
  appZip,
  "Service Desk Chrome Fixture.vfa",
];
const port = 4176;
const fixtureURL = `http://127.0.0.1:${port}/ticket.html`;
const maxArchiveMember = 96 * 1024 * 1024;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );
const readJSON = async (file) => JSON.parse(await readFile(file, "utf8"));
const shellWord = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";
const compareVersions = new Intl.Collator("en", { numeric: true }).compare;

function unzip(args, options = {}) {
  return execFileSync("/usr/bin/unzip", args, {
    maxBuffer: maxArchiveMember,
    ...options,
  });
}

export async function stageReviewBundle(archive, destination) {
  const entries = unzip(["-Z1", archive], { encoding: "utf8" })
    .trimEnd()
    .split("\n");
  const folder = entries[0]?.split("/")[0];
  if (
    !/^VeraFlow-[A-Za-z0-9.-]+$/u.test(folder ?? "") ||
    entries.length > 200 ||
    new Set(entries).size !== entries.length ||
    entries.some(
      (entry) =>
        !entry.startsWith(folder + "/") ||
        !/^[A-Za-z0-9 ._/-]+$/u.test(entry) ||
        entry.split("/").some((part) => part === "." || part === ".."),
    )
  )
    throw Error("Choose a VeraFlow acceptance ZIP with one bundle folder.");

  const manifestEntry = folder + "/SHA256SUMS.txt";
  if (!entries.includes(manifestEntry))
    throw Error("The bundle has no checksum manifest.");
  const manifest = unzip(["-p", archive, manifestEntry]);
  const files = new Map();
  for (const line of manifest.toString("utf8").trimEnd().split("\n")) {
    const match = /^([a-f0-9]{64})  \.\/([A-Za-z0-9 ._/-]+)$/u.exec(line);
    if (!match) throw Error("The bundle checksum manifest is invalid.");
    const [, digest, file] = match;
    if (
      !entries.includes(folder + "/" + file) ||
      files.has(file) ||
      file.endsWith("/")
    )
      throw Error("The bundle checksum manifest is invalid.");
    files.set(file, digest);
  }
  if (
    !required.every((file) => files.has(file)) ||
    entries.some(
      (entry) =>
        !entry.endsWith("/") &&
        entry !== manifestEntry &&
        !files.has(entry.slice(folder.length + 1)),
    )
  )
    throw Error("The acceptance ZIP is incomplete.");

  for (const [file, digest] of files) {
    const bytes = unzip(["-p", archive, folder + "/" + file]);
    if (sha256(bytes) !== digest) throw Error(`Checksum failed for ${file}.`);
    const path = join(destination, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
  }
  await writeFile(join(destination, "SHA256SUMS.txt"), manifest, {
    flag: "wx",
  });
  const extension = await readJSON(join(destination, extensionManifest));
  const digest = sha256(Buffer.from(extension.key ?? "", "base64"));
  const id = digest
    .slice(0, 32)
    .replace(/[0-9a-f]/gu, (hex) =>
      String.fromCharCode(97 + Number.parseInt(hex, 16)),
    );
  if (
    id !== extensionId ||
    !extension.permissions?.includes("nativeMessaging") ||
    extension.host_permissions?.length ||
    extension.optional_host_permissions?.length
  )
    throw Error(
      "The ZIP does not contain the isolated VeraFlow test extension.",
    );
}

function verifyApp(app, run = execFileSync) {
  run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);
  const executable = join(app, "Contents/MacOS/VeraFlowMac");
  if (
    run("/usr/bin/lipo", ["-archs", executable], {
      encoding: "utf8",
    }).trim() !== "arm64"
  )
    throw Error("This launcher expects the Apple Silicon test app.");
}

function confirmNativeAppClosed(app) {
  const executable = join(app, "Contents/MacOS/VeraFlowMac");
  const commands = execFileSync("/bin/ps", ["-axo", "command="], {
    encoding: "utf8",
  });
  if (
    commands.split("\n").some((line) => {
      const command = line.trimStart();
      return command === executable || command.startsWith(executable + " ");
    })
  )
    throw Error(
      "Quit VeraFlow for Mac before updating the installed test app.",
    );
}

export async function installReviewBundle(
  workspace,
  archive,
  {
    unpackApp = (zip, output) =>
      execFileSync("/usr/bin/ditto", ["-x", "-k", zip, output]),
    verify = verifyApp,
  } = {},
) {
  workspace = await realpath(workspace);
  const stage = await mkdtemp(join(workspace, ".review-stage-"));
  const backup = join(stage, "backup");
  const changed = [];
  try {
    const payload = join(stage, "payload");
    await stageReviewBundle(archive, payload);
    const work = join(workspace, "Work");
    await mkdir(work, { recursive: true, mode: 0o700 });
    if ((await realpath(work)) !== work)
      throw Error("The acceptance Work folder must be a real directory.");
    const expectedApp = join(workspace, appRelativePath);
    const oldZip = await readFile(join(workspace, appZip)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    const sameApp =
      oldZip &&
      sha256(oldZip) === sha256(await readFile(join(payload, appZip))) &&
      (await exists(expectedApp));
    if (sameApp) {
      verify(expectedApp);
    } else {
      if (await exists(expectedApp)) confirmNativeAppClosed(expectedApp);
      const native = join(payload, "Work/Native");
      await mkdir(native, { recursive: true });
      unpackApp(join(payload, appZip), native);
      verify(join(payload, appRelativePath));
    }

    await mkdir(backup);
    for (const entry of [
      "Chrome",
      "Fixtures",
      "Mac",
      "ACCEPTANCE.md",
      "REVIEW.md",
      "BUILD.txt",
      "LICENSE",
      "SHA256SUMS.txt",
      "Service Desk Chrome Fixture.vfa",
      ...(!sameApp ? ["Work/Native"] : []),
    ]) {
      const incoming = join(payload, entry);
      if (!(await exists(incoming))) continue;
      const current = join(workspace, entry);
      const previous = join(backup, entry);
      await mkdir(dirname(previous), { recursive: true });
      let hadPrevious = true;
      try {
        await rename(current, previous);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        hadPrevious = false;
      }
      changed.push({ current, previous, hadPrevious, installed: false });
      await rename(incoming, current);
      changed.at(-1).installed = true;
    }
  } catch (error) {
    try {
      for (const {
        current,
        previous,
        hadPrevious,
        installed,
      } of changed.reverse()) {
        if (installed) await rm(current, { recursive: true, force: true });
        if (hadPrevious) await rename(previous, current);
      }
    } catch {
      throw Error(
        `The update could not be restored automatically. Previous files are in ${backup}.`,
        { cause: error },
      );
    }
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
  await rm(stage, { recursive: true, force: true });
}

export function reviewChromePID(workspace, listing) {
  const profileArg = "--user-data-dir=" + join(workspace, browserProfile);
  for (const line of listing.split("\n")) {
    const match =
      /^\s*(\d+)\s+(\/.*?\/Google Chrome\.app\/Contents\/MacOS\/Google Chrome)(?:\s+(.*))$/u.exec(
        line,
      );
    if (!match) continue;
    const args = " " + match[3] + " ";
    if (args.includes(" " + profileArg + " ")) return Number(match[1]);
  }
}

export async function returnToReview(
  workspace,
  pid,
  { fetchFixture = fetch, run = execFileSync } = {},
) {
  const response = await fetchFixture(fixtureURL, {
    redirect: "error",
    signal: AbortSignal.timeout(1500),
  }).catch(() => null);
  if (
    !response?.ok ||
    !(await response.text()).includes('data-veraflow-ticket-fixture="1"')
  )
    return false;
  const appleApp = join(workspace, appRelativePath);
  verifyApp(appleApp, run);
  run("/usr/bin/osascript", [
    "-l",
    "JavaScript",
    "-e",
    `
    ObjC.import('AppKit');
    function run(args) {
      const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(args[0]));
      if (!app.activateWithOptions(2)) throw Error('Could not activate the isolated Chrome window.');
    }
  `,
    String(pid),
  ]);
  run("/usr/bin/open", ["-a", appleApp]);
  return true;
}

async function confirmFixturePortFree() {
  const socket = createServer();
  socket.listen(port, "127.0.0.1");
  try {
    await once(socket, "listening");
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    throw Error(
      "The fictional ticket server is already running. Stop the previous launcher with Control-C.",
    );
  }
  await new Promise((done) => socket.close(done));
}

async function chromeHasExtension(profile) {
  for (const name of ["Preferences", "Secure Preferences"]) {
    const prefs = await readJSON(join(profile, "Default", name)).catch(
      () => null,
    );
    if (prefs?.extensions?.settings?.[extensionId]) return true;
  }
  return false;
}

async function startReview(workspace) {
  const chromeBundle =
    "Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const systemChrome = "/" + chromeBundle;
  const chrome = (await exists(systemChrome))
    ? systemChrome
    : join(homedir(), chromeBundle);
  if (!(await exists(chrome)))
    throw Error("Install Google Chrome in Applications first.");
  const appleApp = join(workspace, appRelativePath);
  verifyApp(appleApp);
  const load = (name) => import(pathToFileURL(join(workspace, name)).href);
  const [
    { prepareDevelopmentHelper },
    { registerDevelopmentHost },
    { serveFixture },
  ] = await Promise.all([
    load(launcher),
    load("Chrome/native/register-macos.mjs"),
    load("Chrome/serve.mjs"),
  ]);
  const profile = join(workspace, browserProfile);
  const server = serveFixture(join(workspace, "Chrome/Extension/fixture"));
  let helper, registration;
  try {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    helper = await prepareDevelopmentHelper(appleApp);
    registration = await registerDevelopmentHost(profile, helper.helper);
    const loaded = await chromeHasExtension(profile);
    execFileSync("/usr/bin/open", ["-a", appleApp]);
    const child = spawn(
      chrome,
      [
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--disable-background-networking",
        "--disable-background-mode",
        fixtureURL,
        ...(!loaded ? ["chrome://extensions/"] : []),
      ],
      { detached: true, stdio: "ignore" },
    );
    const quit = () => child.kill("SIGTERM");
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
    for (const signal of signals) process.on(signal, quit);
    try {
      const exit = once(child, "exit");
      if (!loaded)
        console.log(
          "First run: enable Developer mode, then Load unpacked this folder:\n" +
            join(workspace, "Chrome/Extension"),
        );
      console.log(
        `Fictional ticket: ${fixtureURL}\nChecklist: ${join(workspace, "ACCEPTANCE.md")}`,
      );
      const [code, signal] = await exit;
      if (code && !signal)
        throw Error(`Isolated Chrome exited with code ${code}.`);
    } finally {
      for (const signal of signals) process.off(signal, quit);
    }
  } finally {
    try {
      await registration?.remove();
    } finally {
      await helper?.remove();
      if (server.listening) await new Promise((done) => server.close(done));
    }
  }
}

async function saveLauncher(home) {
  const installed = join(home, "VeraFlow-Review.mjs");
  const source = fileURLToPath(import.meta.url);
  const stage = await mkdtemp(join(home, ".review-launcher-"));
  const shortcut = join(home, "VeraFlow Review.command");
  try {
    if (source !== installed) {
      const temporary = join(stage, "VeraFlow-Review.mjs");
      await copyFile(source, temporary);
      await rename(temporary, installed);
    }
    const temporary = join(stage, "VeraFlow Review.command");
    await writeFile(
      temporary,
      `#!/bin/sh\nexec ${shellWord(process.execPath)} ${shellWord(installed)} "$@"\n`,
      { mode: 0o700 },
    );
    await rename(temporary, shortcut);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  return shortcut;
}

async function main(args) {
  if (args.includes("--help")) {
    console.log(
      "Usage: node VeraFlow-Review.mjs [--reuse EXTRACTED_ACCEPTANCE_FOLDER] [--update [ACCEPTANCE.zip]]",
    );
    return;
  }
  if (process.platform !== "darwin" || process.arch !== "arm64")
    throw Error(
      "Run VeraFlow Review with Apple Silicon Node.js on the test Mac.",
    );
  let reuse,
    archive,
    update = false;
  for (let index = 0; index < args.length; index++) {
    const option = args[index];
    const value = args[index + 1];
    if (option === "--reuse" && !reuse && value && !value.startsWith("--")) {
      reuse = resolve(value);
      index++;
    } else if (option === "--update" && !update) {
      update = true;
      if (value && !value.startsWith("--")) {
        archive = resolve(value);
        index++;
      }
    } else throw Error("Run with --help for usage.");
  }
  if (update && !archive && !starter)
    throw Error("Pass a VeraFlow acceptance ZIP after --update.");

  const home = join(homedir(), "Library/Application Support/VeraFlow Review");
  await mkdir(home, { recursive: true, mode: 0o700 });
  const config = join(home, "workspace.json");
  let workspace = join(home, "Workspace");
  if (reuse) {
    workspace = await realpath(reuse);
    if (
      !(await exists(join(workspace, launcher))) ||
      !(await exists(join(workspace, extensionManifest)))
    )
      throw Error(
        "--reuse needs the existing extracted VeraFlow acceptance folder.",
      );
  } else if (await exists(config)) {
    workspace = await realpath((await readJSON(config)).workspace);
  } else {
    await mkdir(workspace, { mode: 0o700, recursive: true });
    workspace = await realpath(workspace);
  }
  const pid = reviewChromePID(
    workspace,
    execFileSync("/bin/ps", ["-axo", "pid=,command="], {
      encoding: "utf8",
    }),
  );
  if (pid) {
    if (!update && !reuse && (await returnToReview(workspace, pid))) {
      if (fileURLToPath(import.meta.url) !== join(home, "VeraFlow-Review.mjs"))
        await saveLauncher(home);
      console.log(
        "Opened VeraFlow and returned to the running Review Chrome window.",
      );
      return;
    }
    throw Error(
      "Quit the isolated VeraFlow Review Chrome instance with Command-Q first.",
    );
  }
  await confirmFixturePortFree();
  const lock = join(home, ".review-running");
  await mkdir(lock, { mode: 0o700 }).catch((error) => {
    if (error.code !== "EEXIST") throw error;
    throw Error("A VeraFlow Review launch is already in progress.");
  });
  try {
    let incoming = archive;
    const existing = await readJSON(join(workspace, extensionManifest)).catch(
      () => null,
    );
    if (
      !incoming &&
      starter &&
      (update ||
        (!(await exists(config)) &&
          (!existing?.version ||
            compareVersions(existing.version, starter.version) < 0 ||
            !(await exists(join(workspace, appRelativePath))))))
    ) {
      const bytes = Buffer.from(starter.zip, "base64");
      if (sha256(bytes) !== starter.sha256)
        throw Error("The bundled ZIP is damaged.");
      incoming = join(lock, "starter.zip");
      await writeFile(incoming, bytes, { flag: "wx" });
    }
    if (incoming) {
      if ((await stat(incoming)).size > maxArchiveMember)
        throw Error("The acceptance ZIP is too large.");
      await installReviewBundle(workspace, incoming);
    }
    if (!(await exists(join(workspace, launcher))))
      throw Error("Pass a VeraFlow kit with --update.");
    const nextConfig = join(lock, "workspace.json");
    await writeFile(nextConfig, JSON.stringify({ workspace }) + "\n");
    await rename(nextConfig, config);
    const shortcut = await saveLauncher(home);
    const manifest = await readJSON(join(workspace, extensionManifest));
    console.log(`VeraFlow Review · Chrome extension ${manifest.version}`);
    console.log(`Open again with ${shortcut}`);
    await startReview(workspace);
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
