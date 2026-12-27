import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const contract = resolve(
  process.argv[2] ?? "../veraflow",
  "src/core/ticket-contract.ts",
);
const outdir = resolve(process.argv[3] ?? "browser-ticket/dist");
const profile = resolve(
  process.argv[4] ?? resolve(here, "fixture/profile.json"),
);

await mkdir(outdir, { recursive: true });
await build({
  absWorkingDir: here,
  entryPoints: ["src/page.js", "src/worker.js", "src/sidepanel.js"],
  alias: { "ticket-contract": contract, "ticket-profile": profile },
  bundle: true,
  format: "iife",
  outdir,
  target: "chrome116",
  legalComments: "linked",
});
for (const file of ["manifest.json", "sidepanel.html", "sidepanel.css"]) {
  await cp(resolve(here, "src", file), resolve(outdir, file));
}
const fixture = JSON.parse(await readFile(profile, "utf8"));
if (fixture.id === "fixture-native-ticket-v1") {
  if (
    fixture.kind !== "fixture" ||
    fixture.url !== "http://127.0.0.1:4176/ticket.html"
  )
    throw Error(
      "The development native host is limited to the fictional ticket.",
    );
  const key = await readFile(
    resolve(here, "native/development-public-key.txt"),
    "utf8",
  );
  const manifestPath = resolve(outdir, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        ...manifest,
        key: key.trim(),
        version: "0.1.10",
        permissions: [...manifest.permissions, "nativeMessaging"],
        name: "VeraFlow Ticket Exchange (Native Dev)",
      },
      null,
      2,
    ) + "\n",
  );
}
if (fixture.kind === "fixture")
  await cp(resolve(here, "fixture/site"), resolve(outdir, "fixture"), {
    recursive: true,
  });
