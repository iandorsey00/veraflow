import { execFileSync } from "node:child_process";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import preview from "../apps/cli/package.json" with { type: "json" };

const { engines, version } = preview;
const root = fileURLToPath(new URL("../", import.meta.url));
const cli = join(root, "apps", "cli");
const scratch = join(cli, ".build");
const dist = join(scratch, "package");
const binary = join(
  dist,
  process.platform === "win32" ? "veraflow.exe" : "veraflow",
);
const runtimeDirectory = dirname(process.execPath);
const nodeLicense = [
  join(runtimeDirectory, "LICENSE"),
  resolve(runtimeDirectory, "..", "LICENSE"),
].find(existsSync);

if (process.version !== `v${engines.node}`)
  throw Error(`Building the CLI preview requires Node.js ${engines.node}.`);
if (!nodeLicense)
  throw Error(
    "Install a Node.js distribution that includes the runtime LICENSE.",
  );

await rm(dist, { recursive: true, force: true });
await mkdir(join(dist, "licenses"), { recursive: true });

const main = join(scratch, "veraflow.cjs");
const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/cli.ts"],
  outfile: main,
  platform: "node",
  format: "cjs",
  target: "node26",
  bundle: true,
  metafile: true,
  define: { __VERAFLOW_CLI_PREVIEW_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});
const inputs = Object.keys(result.metafile.inputs);
if (
  inputs.some((file) => /(?:^|\/)src\/(?:workflow\/|cli-pdf\.ts$)/.test(file))
)
  throw Error(
    "The CLI preview bundle unexpectedly includes source-only tools.",
  );
for (const output of Object.values(result.metafile.outputs)) {
  for (const dependency of output.imports)
    if (dependency.external && !dependency.path.startsWith("node:"))
      throw Error(
        `The CLI preview has an external dependency · ${dependency.path}`,
      );
}

const config = join(scratch, "sea.json");
await writeFile(
  config,
  JSON.stringify({
    main,
    output: binary,
    useSnapshot: false,
    useCodeCache: false,
    // Keep the embedded runtime's SEA warning out of machine-readable stderr.
    execArgv: ["--disable-warning=ExperimentalWarning"],
    execArgvExtension: "none",
  }),
);
execFileSync(process.execPath, ["--build-sea", config], { stdio: "inherit" });
if (process.platform === "darwin") {
  execFileSync("codesign", ["--force", "--sign", "-", binary], {
    stdio: "inherit",
  });
  execFileSync("codesign", ["--verify", "--strict", binary], {
    stdio: "inherit",
  });
}

await Promise.all([
  copyFile(join(cli, "README.md"), join(dist, "README.md")),
  copyFile(
    join(root, "LICENSE"),
    join(dist, "licenses", "VeraFlow-LICENSE.txt"),
  ),
  copyFile(nodeLicense, join(dist, "licenses", "Node-LICENSE.txt")),
  copyFile(
    join(cli, "licenses", "Momoa-LICENSE.txt"),
    join(dist, "licenses", "Momoa-LICENSE.txt"),
  ),
]);
console.log(binary);
