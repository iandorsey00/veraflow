import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readAppPackage } from "../src/core/app-package";

const app = JSON.parse(
  readFileSync(
    new URL("../examples/apps/dispatch.app.json", import.meta.url),
    "utf8",
  ),
);
const tinyPNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC";

function artwork(iconPNG?: string) {
  return JSON.stringify({
    ...app,
    experience: {
      name: "Dispatch desk",
      summary: "Fictional dispatch desk.",
      icon: "shippingbox.fill",
      iconPNG,
      home: {
        id: "start",
        title: "Dispatch desk",
        summary: "Choose a Workspace.",
        cards: [],
      },
      workspaces: [],
    },
  });
}

test("App artwork is optional and uses a bounded PNG", async () => {
  const original = await readAppPackage(artwork());
  assert.equal(original.experience?.icon, "shippingbox.fill");
  assert.equal(original.experience?.iconPNG, undefined);

  const branded = await readAppPackage(artwork(tinyPNG));
  assert.equal(branded.experience?.iconPNG, tinyPNG);
  assert.notEqual(branded.revision, original.revision);

  const oversizedDimensions = Buffer.from(tinyPNG, "base64");
  oversizedDimensions.writeUInt32BE(513, 16);
  for (const value of [
    "data:image/png;base64," + tinyPNG,
    Buffer.from("<svg/>").toString("base64"),
    oversizedDimensions.toString("base64"),
    "A".repeat(128 * 1024 + 4),
  ]) {
    await assert.rejects(
      () => readAppPackage(artwork(value)),
      /invalidAppPackage/,
    );
  }
});
