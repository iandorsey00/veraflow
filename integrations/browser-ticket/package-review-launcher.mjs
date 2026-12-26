import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { stageReviewBundle } from "./native/review.mjs";

const [, , archive, output] = process.argv;
if (!archive || !output)
  throw Error(
    "Usage: node package-review-launcher.mjs ACCEPTANCE.zip VeraFlow-Review.mjs",
  );

const staging = await mkdtemp(join(tmpdir(), "veraflow-package-review-"));
try {
  await stageReviewBundle(resolve(archive), staging);
  const source = await readFile(
    new URL("./native/review.mjs", import.meta.url),
    "utf8",
  );
  const bytes = await readFile(archive);
  const { version } = JSON.parse(
    await readFile(join(staging, "Chrome/Extension/manifest.json"), "utf8"),
  );
  const payload = {
    version,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    zip: bytes.toString("base64"),
  };
  const marker =
    "const starter = null; // Embedded in the standalone download.";
  if (!source.includes(marker))
    throw Error("Launcher payload marker is missing.");
  await writeFile(
    output,
    source.replace(marker, `const starter = ${JSON.stringify(payload)};`),
    {
      flag: "wx",
    },
  );
} finally {
  await rm(staging, { recursive: true, force: true });
}
