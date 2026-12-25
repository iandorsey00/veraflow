import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const app = path("../examples/apps/dispatch.app.json");
const cli = (...args) =>
  execFileSync(process.execPath, [path("./veraflow"), ...args], {
    encoding: "utf8",
  });
const render = (record, workspace, action) =>
  cli("app-action", app, workspace, action, "--record", record);

const [command, seed, copy, ...extra] = process.argv.slice(2);
if (
  !seed ||
  extra.length ||
  !["seed", "check"].includes(command) ||
  (command === "seed" ? copy !== undefined : !copy)
)
  throw new Error(
    "Use seed <record-path> or check <cli-record-path> <native-copy-path>.",
  );

if (command === "seed") {
  const fixture = path("../examples/source/dispatch-record.json5");
  process.stdout.write(
    cli(
      "app-create-record",
      app,
      "outbound",
      "--record",
      fixture,
      "--output",
      seed,
    ),
  );
} else {
  const original = JSON.parse(readFileSync(seed, "utf8"));
  const saved = JSON.parse(readFileSync(copy, "utf8"));
  for (const key of [
    "format",
    "version",
    "id",
    "app",
    "appRevision",
    "definition",
  ])
    assert.equal(saved[key], original[key], `Save Copy changed ${key}`);

  assert.equal(
    render(seed, "outbound", "prepare-note"),
    "Dispatch 000184 to North Depot for 林晓 / Alex Lin (3 packages).",
  );
  assert.equal(
    render(copy, "outbound", "prepare-note"),
    "Dispatch 000184 to North Depot for 林晓 / Alex Lin (6 packages).",
  );
  assert.equal(
    render(copy, "front-desk", "prepare-desk-copy"),
    "Expect 6 packages for 林晓 / Alex Lin.",
  );
  console.log(
    "PASS CLI reopens the native Save Copy in both workspaces with the original Record ID and the edited count.",
  );
}
