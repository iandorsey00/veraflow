import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import preview from "../apps/cli/package.json" with { type: "json" };

const binary = process.argv[2];
assert(binary, "Supply the built veraflow executable.");
const directory = mkdtempSync(join(tmpdir(), "veraflow CLI smoke "));
const executable = join(directory, basename(binary));
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(path|node_)/i.test(name)),
);
env.PATH = "";

function run(args, input, expectedStatus = 0) {
  const result = spawnSync(executable, args, {
    input,
    encoding: "utf8",
    cwd: directory,
    env,
    timeout: 15000,
  });
  if (result.error) throw result.error;
  assert.equal(
    result.status,
    expectedStatus,
    `${args.join(" ")}\n${result.stderr}`,
  );
  if (expectedStatus === 0) assert.equal(result.stderr, "");
  else assert.equal(result.stdout, "");
  return result;
}

try {
  copyFileSync(binary, executable);
  if (process.platform !== "win32") chmodSync(executable, 0o755);
  assert.equal(run(["--version"]).stdout.trim(), preview.version);
  const help = JSON.parse(run(["--help", "--json"]).stdout);
  assert.equal(help.appVersion, preview.version);
  assert(help.commands.some(({ name }) => name === "render"));
  assert(
    !help.commands.some(
      ({ name }) => name === "pdf" || name.startsWith("workflow-"),
    ),
  );
  for (const command of ["pdf", "workflow-doctor"]) {
    const unavailable = run([command, "--json-errors"], undefined, 1);
    assert.equal(
      JSON.parse(unavailable.stderr).error.code,
      "sourceCheckoutRequired",
    );
  }

  const form = "设备 form.vf";
  const checkedForm = "Verified form.vf";
  const prefilled = "Private copy.vf";
  const record = "{Reference:'00042', Contact:'林晓'}";
  const source = `--- veraflow 2
{"title":"Portable preview","workflow":"form","fields":{
  "Reference":{"type":"text","verify":false},
  "Contact":{"type":"text"}
}}
---
Reference {{Reference}} for {{Contact}}.`;
  writeFileSync(join(directory, form), source);
  writeFileSync(
    join(directory, checkedForm),
    source.replace('"verify":false', '"verify":true'),
  );
  writeFileSync(
    join(directory, "data.csv"),
    "Reference,Contact\n00001,Demo\n00042,林晓\n",
  );
  assert.equal(
    JSON.parse(run(["inspect", form]).stdout).title,
    "Portable preview",
  );
  run(["validate", form, "--record", "-"], record);
  assert.equal(
    JSON.parse(run(["csv", "data.csv", "--row", "2"]).stdout).Reference,
    "00042",
  );
  assert.match(
    run(["extract", "-", form], "Reference: 00042\nContact: 林晓").stdout,
    /00042/,
  );
  const rendered = run(["render", "-", form, "--format", "json"], record);
  assert.equal(
    JSON.parse(rendered.stdout).outputs[0].sections[0].text,
    "Reference 00042 for 林晓.",
  );

  assert.equal(
    run(["prefill", "-", form, "--output", prefilled], record).stdout,
    "",
  );
  assert.equal(run(["render", prefilled]).stdout, "Reference 00042 for 林晓.");
  run(["prefill", "-", form, "--output", prefilled], record, 1);
  assert(existsSync(join(directory, prefilled)));
  const blocked = run(["render", "-", checkedForm, "--json-errors"], record, 1);
  assert.equal(JSON.parse(blocked.stderr).error.code, "unverified");

  console.log(
    `Standalone CLI smoke passed on ${process.platform} ${process.arch}.`,
  );
} finally {
  rmSync(directory, { recursive: true, force: true });
}
