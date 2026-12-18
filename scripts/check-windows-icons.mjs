import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const icon = readFileSync(
  new URL("../src-tauri/icons/icon.ico", import.meta.url),
);
assert.equal(icon.readUInt16LE(2), 1, "expected an ICO file");
const frames = new Map();
for (let offset = 6; offset < 6 + icon.readUInt16LE(4) * 16; offset += 16) {
  const width = icon[offset] || 256;
  const height = icon[offset + 1] || 256;
  const start = icon.readUInt32LE(offset + 12);
  const length = icon.readUInt32LE(offset + 8);
  assert.equal(height, width, "expected a square icon frame");
  assert.ok(length && start + length <= icon.length, "invalid icon frame");
  frames.set(width, icon.subarray(start, start + length));
}

const [application, installer] = process.argv.slice(2);
assert.ok(
  application && installer,
  "usage: check-windows-icons.mjs APPLICATION INSTALLER",
);
assert.deepEqual(
  [...frames.keys()].sort((a, b) => a - b),
  [16, 24, 32, 48, 64, 256],
);

// The Windows resource compiler stores each ICO frame as a separate resource.
for (const file of [application, installer]) {
  const binary = readFileSync(file);
  assert.equal(
    binary.toString("ascii", 0, 2),
    "MZ",
    "expected a Windows executable",
  );
  for (const [size, frame] of frames)
    assert.ok(
      binary.includes(frame),
      `${basename(file)} is missing the supplied ${size} px icon frame`,
    );
  console.log(`${basename(file)} embeds all supplied icon frames`);
}
