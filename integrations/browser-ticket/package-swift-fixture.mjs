import { execFileSync } from "node:child_process";
import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
const root = resolve(here, "../..");
const [, , target, contractCheckout = root] = process.argv;
if (!target) throw Error("Supply a new Chrome fixture output directory.");
const output = resolve(target);
await mkdir(output);
execFileSync(
  process.execPath,
  [
    resolve(here, "build.mjs"),
    resolve(contractCheckout),
    resolve(output, "Extension"),
    resolve(here, "native/profile.json"),
  ],
  { cwd: root, stdio: "inherit" },
);
await mkdir(resolve(output, "native"));
for (const file of [
  "serve.mjs",
  "native/check-swift-bridge.mjs",
  "native/development.json",
  "native/register-macos.mjs",
  "native/start-swift-review.mjs",
]) {
  await cp(resolve(here, file), resolve(output, file));
}
await cp(
  resolve(here, "SWIFT-ACCEPTANCE.md"),
  resolve(output, "ACCEPTANCE.md"),
);
await cp(resolve(root, "LICENSE"), resolve(output, "LICENSE"));
