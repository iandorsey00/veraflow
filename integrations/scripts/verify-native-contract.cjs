const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { existsSync, mkdtempSync, rmSync, symlinkSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { runtime, requestFixture, responseFixture, plain } = require("../tests/helpers/runtime.cjs");
const { mockGoogle } = require("../tests/helpers/google.cjs");

const revision = "8c43c11";

async function verify(snapshot, target) {
  const native = await import(pathToFileURL(join(snapshot, "src/core/collection.ts")).href);
  const adapter = runtime();
  const request = requestFixture();
  const good = JSON.stringify(request);
  const inputs = [
    good, "\uFEFF" + good,
    good.replace('"version":1', '"version":1,"version":1'),
    good.replace('"version":1', '"version":1,"\\u0076ersion":1'),
    good.replace('"version":1', '"version":1e999'),
    good.replace('"version":1', '"version":1,"extra":true'),
    good.replace('"职位"', '"line\\u2028separator"'),
    good.replace('"multiline":false', '"multiline":false,"allowBlankLines":true'),
    good.replace('"employed"', '"seeking"'),
    good + " ".repeat(1024 * 1024),
    "[ ".repeat(12) + "0" + " ]".repeat(12)
  ];
  const evaluate = (read, input) => {
    try { return plain(read(input)); } catch { return "rejected"; }
  };
  for (const input of inputs) {
    assert.deepEqual(evaluate(adapter.readRequest_, input), evaluate(native.readCollectionRequest, input));
  }

  const examples = responseFixture().fields;
  const values = [
    null, "", " ", " a\r\nb", " a\r\n\u0085b\u2028\u2029c", "A\0B", "2025-02-29",
    "0000-01-01", "2024-02-29", "+001.250e2", "-0", "1e999", "A@B", "employed"
  ];
  for (const question of request.questions) {
    for (const answer of [...values, examples[question.id]]) {
      // The native envelope independently rejects null characters.
      const expected = answer?.includes("\0") ? "rejected" :
        evaluate(value => native.normalizeCollectionAnswer(question, value), answer);
      assert.deepEqual(evaluate(value => adapter.normalizeAnswer_(question, value), answer), expected,
        "Answer behavior differs for " + question.type);
    }
  }

  function verifyResponse(payload) {
    const nativeResponse = native.readCollectionResponse(JSON.stringify(payload));
    assert.equal(nativeResponse.requestId, request.requestId);
    assert.deepEqual(Object.fromEntries(nativeResponse.fields), examples);
  }

  verifyResponse(responseFixture());
  const { adapter: integration, world } = mockGoogle();
  const { formId } = integration.ingestRequest(good);
  const form = world.forms.get(formId);
  const raw = request.questions.map(question => question.options
    ? question.options.find(option => option.id === examples[question.id]).label
    : examples[question.id]);
  const response = world.submit(form, raw);
  integration.onCollectionSubmit({ source: form, response, triggerUid: "1" });
  verifyResponse(JSON.parse(world.exported()[0].content));
  console.log("Request validation, 120 answer cases and two response fixtures match " + target + ".");
}

function verifyInCheckout(checkout, target) {
  const child = spawnSync(process.execPath,
    ["--import", "tsx", __filename, "--snapshot", checkout, target],
    { cwd: checkout, stdio: "inherit" });
  process.exitCode = child.status ?? 1;
}

function verifyPinnedCheckout(checkout) {
  const real = resolve(checkout);
  const modules = join(real, "node_modules");
  if (!existsSync(join(modules, "tsx"))) throw Error("Install VeraFlow dependencies with npm ci first.");
  const snapshot = mkdtempSync(join(tmpdir(), "veraflow-contract-"));
  try {
    const archive = spawnSync("git", ["-C", real, "archive", revision, "src", "package.json", "tsconfig.json"],
      { maxBuffer: 32 * 1024 * 1024 });
    if (archive.status !== 0) throw Error("The VeraFlow checkout must contain revision " + revision + ".");
    const extract = spawnSync("tar", ["-xf", "-", "-C", snapshot], { input: archive.stdout });
    if (extract.status !== 0) throw Error("Could not unpack the pinned source.");
    symlinkSync(modules, join(snapshot, "node_modules"), "dir");
    verifyInCheckout(snapshot, "VeraFlow " + revision);
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--snapshot") {
  verify(process.argv[3], process.argv[4]).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
} else if (process.argv[2] === "--current") {
  verifyInCheckout(resolve(__dirname, "../.."), "the current VeraFlow checkout");
} else {
  verifyPinnedCheckout(process.argv[2] || "../veraflow");
}
