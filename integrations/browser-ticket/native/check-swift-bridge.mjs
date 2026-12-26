import { spawnSync } from "node:child_process";
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hostName = "com.veraflow.ticket_exchange_dev";
const chromeOrigin = "chrome-extension://hpihlckcmllenepeloickcbcmpkmggel/";

export function probeBridge(helper, env = process.env) {
  // An empty credential cannot authorize a poll. This checks transport without
  // reading any pairing code, displacing an offer, or attempting to pair.
  const request = Buffer.from(
    JSON.stringify({
      version: 1,
      seq: 1,
      command: {
        type: "poll",
        credential: "",
        targetId: "fixture-native-ticket-v1",
        document: null,
      },
    }),
  );
  const header = Buffer.alloc(4);
  header.writeUInt32LE(request.length);
  const result = spawnSync(helper, [chromeOrigin], {
    cwd: dirname(helper),
    env,
    input: Buffer.concat([header, request]),
    timeout: 3000,
    maxBuffer: 192 * 1024,
  });
  if (result.error?.code === "ETIMEDOUT") return "helper timed out";
  if (result.error || result.signal || result.status !== 0)
    return "helper could not run";
  if (
    result.stdout.length < 4 ||
    result.stdout.readUInt32LE() !== result.stdout.length - 4
  )
    return "helper returned no valid reply";
  try {
    const reply = JSON.parse(result.stdout.subarray(4).toString());
    if (reply?.version === 1 && reply.seq === 1) {
      if (reply.status === "pairing_required") return "broker reachable";
      if (reply.status === "desktop_unavailable") return "broker unreachable";
    }
  } catch {
    // Only a fixed diagnostic label is printed, never raw process output.
  }
  return "helper returned no valid reply";
}

async function inspectKit(kit) {
  const app = resolve(kit, "Work/Native/VeraFlow Swift.app");
  const helper = await realpath(
    resolve(app, "Contents/MacOS/veraflow-ticket-host"),
  );
  let chosenHelper = helper;
  const manifestPath = resolve(
    kit,
    `Work/chrome-native-swift-review/NativeMessagingHosts/${hostName}.json`,
  );
  try {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const matches =
      manifest.name === hostName &&
      manifest.type === "stdio" &&
      manifest.allowed_origins?.length === 1 &&
      manifest.allowed_origins[0] === chromeOrigin;
    if (
      matches &&
      manifest.path !== helper &&
      (await isPrivateCopy(manifest.path, helper))
    )
      chosenHelper = manifest.path;
    console.log(
      `Chrome registration — ${matches && manifest.path === chosenHelper ? (chosenHelper === helper ? "points to this kit's helper" : "points to a private copy of this kit's helper") : "points elsewhere or has unexpected settings"}`,
    );
  } catch (error) {
    console.log(
      `Chrome registration — ${error.code === "ENOENT" ? "not found for this kit" : "could not read"}`,
    );
  }

  const signature = spawnSync(
    "/usr/bin/codesign",
    ["--verify", "--strict", chosenHelper],
    { timeout: 3000 },
  );
  console.log(
    `Helper signature — ${signature.status === 0 ? "valid" : "verification failed"}`,
  );

  const env = { ...process.env };
  delete env.VERAFLOW_TICKET_DEV_RUNTIME;
  const runtime = `/tmp/vf-ticket-native-dev-${process.getuid()}`;
  try {
    const entry = await lstat(runtime);
    const privateDirectory =
      entry.isDirectory() &&
      entry.uid === process.getuid() &&
      (entry.mode & 0o077) === 0;
    console.log(
      `Broker socket — ${privateDirectory && (await lstat(resolve(runtime, "bridge.sock"))).isSocket() ? "present" : "unexpected permissions or type"}`,
    );
  } catch (error) {
    console.log(
      `Broker socket — ${error.code === "ENOENT" ? "not found" : "could not inspect"}`,
    );
  }
  console.log(`Direct relay probe — ${probeBridge(chosenHelper, env)}`);
}

async function isPrivateCopy(candidate, original) {
  if (
    typeof candidate !== "string" ||
    basename(candidate) !== "veraflow-ticket-host"
  )
    return false;
  const folder = dirname(candidate);
  if (
    !/^vf-chrome-host-[A-Za-z0-9]+$/u.test(basename(folder)) ||
    dirname(folder) !== (await realpath("/tmp"))
  )
    return false;
  const [directory, file] = await Promise.all([
    lstat(folder),
    lstat(candidate),
  ]);
  const uid = process.getuid();
  return (
    directory.isDirectory() &&
    directory.uid === uid &&
    (directory.mode & 0o077) === 0 &&
    file.isFile() &&
    file.uid === uid &&
    (file.mode & 0o022) === 0 &&
    (await readFile(original)).equals(await readFile(candidate))
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.platform !== "darwin") {
    console.error("Run this check on the Mac running the acceptance preview.");
    process.exitCode = 1;
  } else {
    try {
      await inspectKit(resolve(process.argv[2] ?? "."));
    } catch {
      console.error(
        "Run this from the extracted acceptance folder containing Work/Native/VeraFlow Swift.app.",
      );
      process.exitCode = 1;
    }
  }
}
