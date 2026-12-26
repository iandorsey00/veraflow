import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  installReviewBundle,
  returnToReview,
  reviewChromePID,
  stageReviewBundle,
} from "../native/review.mjs";

const key = await readFile(
  new URL("../native/development-public-key.txt", import.meta.url),
  "utf8",
);
const profileDir = "Work/chrome-native-swift-review/Default";
const app = "Work/Native/VeraFlow Swift.app";

async function scratch(t) {
  const root = await mkdtemp(join(tmpdir(), "veraflow-review-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function bundle(root, version, macContent, badChecksum = false) {
  const folder = "VeraFlow-Test-" + version;
  const files = {
    "ACCEPTANCE.md": "Fictional test instructions",
    "Chrome/native/start-swift-review.mjs": "// local fixture",
    "Chrome/native/register-macos.mjs": "// local host registration",
    "Chrome/native/development.json": "{}",
    "Chrome/serve.mjs": "// local fixture server",
    "Chrome/Extension/sidepanel.html": "<title>Fictional fixture</title>",
    "Chrome/Extension/manifest.json": JSON.stringify({
      key: key.trim(),
      version,
      permissions: ["nativeMessaging"],
    }),
    "Chrome/Extension/worker.js": "// version " + version,
    "Mac/VeraFlow-Mac-arm64.zip": macContent,
    "Service Desk Chrome Fixture.vfa": "{}",
  };
  const sums = Object.entries(files)
    .map(([file, bytes]) => {
      const digest = createHash("sha256").update(bytes).digest("hex");
      return (
        (badChecksum && file.endsWith("worker.js") ? "0".repeat(64) : digest) +
        "  ./" +
        file +
        "\n"
      );
    })
    .join("");
  for (const [file, bytes] of Object.entries({
    ...files,
    "SHA256SUMS.txt": sums,
  })) {
    const path = join(root, folder, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  const archive = join(root, folder + ".zip");
  execFileSync("/usr/bin/zip", ["-qr", archive, folder], { cwd: root });
  return archive;
}

test("updates the extension in place and preserves the profile and unchanged Mac app", async (t) => {
  const root = await scratch(t);
  const workspace = join(root, "Workspace");
  await mkdir(join(workspace, profileDir), { recursive: true });
  const profileMarker = join(workspace, profileDir, "fictional-pairing-marker");
  await writeFile(profileMarker, "same isolated test profile");
  let unpacks = 0,
    verifies = 0;
  const system = {
    unpackApp: (_, output) => {
      unpacks++;
      execFileSync("/bin/mkdir", ["-p", join(output, "VeraFlow Swift.app")]);
    },
    verify: (path) => {
      assert.ok(path.endsWith("/" + app));
      verifies++;
    },
  };
  await installReviewBundle(
    workspace,
    await bundle(root, "0.1.5", "same signed archive"),
    system,
  );
  const appMarker = join(workspace, app, "keep");
  await writeFile(appMarker, "same app");
  const alias = join(root, "Workspace alias");
  await symlink(workspace, alias);

  await installReviewBundle(
    alias,
    await bundle(root, "0.1.6", "same signed archive"),
    system,
  );
  assert.equal(
    await readFile(join(workspace, "Chrome/Extension/worker.js"), "utf8"),
    "// version 0.1.6",
  );
  assert.equal(
    await readFile(profileMarker, "utf8"),
    "same isolated test profile",
  );
  assert.equal(await readFile(appMarker, "utf8"), "same app");
  assert.equal(unpacks, 1);
  assert.equal(verifies, 2);

  await assert.rejects(
    installReviewBundle(
      workspace,
      await bundle(root, "0.1.7", "same signed archive", true),
      system,
    ),
    /Checksum failed for Chrome\/Extension\/worker\.js/u,
  );
  assert.equal(
    await readFile(join(workspace, "Chrome/Extension/worker.js"), "utf8"),
    "// version 0.1.6",
  );
  const newMac = await bundle(root, "0.1.8", "different signed archive");
  await assert.rejects(
    installReviewBundle(workspace, newMac, {
      ...system,
      verify: () => {
        throw Error("simulated invalid signature");
      },
    }),
    /invalid signature/u,
  );
  assert.equal(await readFile(appMarker, "utf8"), "same app");
  assert.equal(
    await readFile(profileMarker, "utf8"),
    "same isolated test profile",
  );
  await installReviewBundle(workspace, newMac, system);
  assert.equal(
    await readFile(join(workspace, "Mac/VeraFlow-Mac-arm64.zip"), "utf8"),
    "different signed archive",
  );
  await assert.rejects(readFile(appMarker), { code: "ENOENT" });
  assert.equal(
    await readFile(profileMarker, "utf8"),
    "same isolated test profile",
  );
});

test("checks the archive root before extracting any payload", async (t) => {
  const root = await scratch(t);
  const foreign = join(root, "other.zip");
  await writeFile(join(root, "wrong.txt"), "unrelated");
  execFileSync("/usr/bin/zip", ["-q", foreign, "wrong.txt"], { cwd: root });
  await assert.rejects(
    stageReviewBundle(foreign, join(root, "stage")),
    /acceptance ZIP/u,
  );
});

test("recognizes only the isolated Chrome browser process for the selected workspace", () => {
  const root =
    "/Users/Fictional/Library/Application Support/VeraFlow Review/Workspace";
  const browser =
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const args = `--user-data-dir=${root}/Work/chrome-native-swift-review`;
  assert.equal(
    reviewChromePID(
      root,
      [
        ` 111 ${browser} --flag-switches-begin`,
        ` 222 ${browser} ${args}-other`,
        ` 333 /Applications/Other.app/Contents/MacOS/Test ${args}`,
        ` 444 ${browser} ${args} --disable-sync`,
      ].join("\n"),
    ),
    444,
  );
  assert.equal(reviewChromePID(root, ` 555 ${browser}`), undefined);
});

test("reopening a healthy Review session activates its Chrome and opens the installed Mac app", async () => {
  const workspace =
    "/Users/Fictional/Library/Application Support/VeraFlow Review/Workspace";
  const commands = [];
  assert.equal(
    await returnToReview(workspace, 444, {
      fetchFixture: async (url) => {
        assert.equal(url, "http://127.0.0.1:4176/ticket.html");
        return new Response('<body data-veraflow-ticket-fixture="1"></body>');
      },
      run: (command, args) => {
        commands.push([command, args]);
        return command === "/usr/bin/lipo" ? "arm64\n" : "";
      },
    }),
    true,
  );
  assert.deepEqual(
    commands.map(([command]) => command),
    [
      "/usr/bin/codesign",
      "/usr/bin/lipo",
      "/usr/bin/osascript",
      "/usr/bin/open",
    ],
  );
  assert.equal(commands[2][1].at(-1), "444");
  assert.deepEqual(commands[3][1], ["-a", join(workspace, app)]);
});

test("reopening leaves unrelated loopback pages alone", async () => {
  assert.equal(
    await returnToReview("/fictional/workspace", 444, {
      fetchFixture: async () => new Response("Other local application"),
      run: () =>
        assert.fail("No application should open for an unrelated page"),
    }),
    false,
  );
});
