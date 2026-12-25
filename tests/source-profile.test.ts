import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { candidateFromEvidence } from "../src/core/candidates";
import { previewProfile, readSourceProfile } from "../src/core/source-profile";
import { mappedFields } from "../src/source-profile-storage";

const fixture = (name: string) =>
  readFileSync(
    new URL(`../examples/source/profiles/${name}`, import.meta.url),
    "utf8",
  );
const tableText = fixture("service-cases-device-model.vfsp");
const textProfile = readSourceProfile(fixture("device-summary.vfsp"));
const tableProfile = readSourceProfile(tableText);
const sample = fixture("device-summary-demo.txt");

test("profile import validates strict JSON, versions, fields and references", () => {
  assert.equal(tableProfile.id, "example.service-cases.device-model");
  assert.equal(textProfile.source.kind, "text-records");
  for (const text of [
    tableText.replace('"version": 1', '"version": 1, "version": 1'),
    tableText.replace(
      '"column": "Reported Fault"',
      '"column": "Reported Fault", "column": "Device Serial"',
    ),
    tableText.replace(
      '"column": "Reported Fault"',
      '"column": "Catalog Model"',
    ),
    tableText.replace(
      '"Reported Fault"]',
      '"Reported Fault", " device serial "]',
    ),
    tableText.replace(
      '"column": "Reported Fault"',
      '"match": "Reported Fault"',
    ),
    tableText.replace(
      '"column": "Reported Fault"',
      '"column": "Reported Fault", "script": "bad"',
    ),
    tableText.replace('"emptyValues": ["—"]', '"emptyValues": "—"'),
    tableText.replace('"emptyValues": ["—"]', '"emptyValues": [42]'),
    tableText.replace('"name":', '"ignored":'),
    fixture("device-summary.vfsp").replace(
      '"lineOffset": 3',
      '"lineOffset": 4',
    ),
    fixture("device-summary.vfsp").replace(
      '"lineOffset": 3',
      '"lineOffset": -1',
    ),
    "{}",
    "// json5\n" + tableText,
    tableText + "{}",
  ])
    assert.throws(() => readSourceProfile(text), /invalidSourceProfile/);
  assert.throws(
    () => readSourceProfile(tableText.replace('"version": 1', '"version": 2')),
    /unsupportedSourceProfile/,
  );
  assert.throws(
    () =>
      readSourceProfile(tableText.replace('"html-table"', '"external-script"')),
    /unsupportedSourceProfile/,
  );
});

test("headerless records preserve blank slots, bound the section and carry exact evidence", () => {
  const preview = previewProfile(textProfile, {
    text: sample.replace("Screen flickers.", "  Screen flickers.  "),
  });
  assert.equal(preview.section, "Device Details");
  assert.equal(preview.records.length, 2);
  assert.deepEqual(preview.records[0].cells.get("issue"), {
    quote: "  Screen flickers.  ",
    line: 6,
  });
  assert.equal(preview.records[0].cells.get("serial_number")?.quote, "001234");
  assert.equal(preview.records[1].cells.get("serial_number"), undefined);
  assert.equal(
    preview.records[1].cells.get("issue")?.quote,
    "Remote disconnects.",
  );
});

test("headerless records with missing or wrapped lines cannot shift values", () => {
  for (const mutation of [
    sample.replace("PRODUCT-02\n\n", "PRODUCT-02\n"),
    sample.replace("PRODUCT-02", "PRODUCT-02\ncontinued"),
  ]) {
    const preview = previewProfile(textProfile, { text: mutation });
    assert.equal(
      preview.records[0].cells.get("serial_number")?.quote,
      "001234",
    );
    assert.equal(preview.records[1].issue, "profileRecordLength");
    assert.equal(preview.records[1].cells.size, 0);
  }
  assert.equal(
    previewProfile(textProfile, { text: sample + sample }).issue,
    "profileAmbiguousStructure",
  );
  assert.equal(
    previewProfile(textProfile, {
      text: sample.replace("End Device Details", ""),
    }).issue,
    "profileNoStructure",
  );
});

test("TSV preserves cell position, string identifiers and line evidence", () => {
  const text = [
    "Whole page",
    "  Service   Cases (2) ",
    "Case Ref\t device serial \tCatalog Model\tHARDWARE  MODEL\tReported Fault",
    "DEMO-01\t000123\tCATALOG-A\tMODEL A\tScreen flickers.",
    "DEMO-02\t\tCATALOG-B\tMODEL B\tRemote drops.",
  ].join("\r\n");
  const preview = previewProfile(tableProfile, { text });
  assert.equal(preview.section, "Service   Cases (2)");
  assert.equal(preview.method, "tsv");
  const [first, second] = preview.records;
  assert.equal(first.key, "DEMO-01");
  assert.deepEqual(first.cells.get("serial_number"), {
    quote: "000123",
    line: 4,
  });
  assert.deepEqual(second.cells.get("device_model"), {
    quote: "MODEL B",
    line: 5,
  });
  assert.equal(second.cells.get("serial_number"), undefined);
  const shortRow = previewProfile(tableProfile, {
    text: text.replace("\t\tCATALOG-B", "\tCATALOG-B"),
  });
  assert.equal(shortRow.records[1].issue, "profileRowWidth");
  assert.equal(shortRow.records[1].cells.size, 0);

  const duplicate = previewProfile(tableProfile, {
    text: "Case Ref\tDevice Serial\tDevice Serial\tHardware Model\tReported Fault\nDEMO\t0001\t0002\tP\tflickers",
  });
  assert.equal(duplicate.issue, "profileAmbiguousColumns");
  assert.equal(duplicate.records[0].cells.get("serial_number"), undefined);
  assert.equal(duplicate.records[0].cells.get("device_model")?.quote, "P");
});

test("table placeholders are exact, trimmed and scoped to one field", () => {
  const text = [
    "Case Ref\tDevice Serial\tCatalog Model\tHardware Model\tReported Fault",
    "DEMO-01\t000123\tCATALOG-A\t\t — ",
    "DEMO-02\t000124\tCATALOG-B\t—\tDisplay — no power",
  ].join("\n");
  const [first, second] = previewProfile(tableProfile, { text }).records;
  assert.equal(first.cells.get("serial_number")?.quote, "000123");
  assert.equal(first.cells.get("device_model"), undefined);
  assert.equal(first.cells.get("issue"), undefined);
  assert.equal(second.cells.get("device_model")?.quote, "—");
  assert.equal(second.cells.get("issue")?.quote, "Display — no power");
  const original = readSourceProfile(
    tableText.replace(', "emptyValues": ["—"]', ""),
  );
  assert.equal(
    previewProfile(original, { text }).records[0].cells.get("issue")?.quote,
    " — ",
  );
});

test("a separate profile selects the catalog model and leaves issue unresolved", () => {
  const catalogProfile = readSourceProfile(
    fixture("service-cases-catalog-model.vfsp"),
  );
  assert.notEqual(catalogProfile.id, tableProfile.id);
  const text = [
    "Service Cases (2)",
    "Case Ref\tDevice Serial\tCatalog Model\tHardware Model\tReported Fault",
    "DEMO-01\t001234\tCATALOG-01\tDEVICE-01\tScreen flickers.",
    "DEMO-02\t001235\tCATALOG-02\t\tPower indicator blinks.",
  ].join("\n");
  const [first, second] = previewProfile(catalogProfile, { text }).records;
  assert.equal(first.cells.get("catalog_model")?.quote, "CATALOG-01");
  assert.equal(second.cells.get("catalog_model")?.quote, "CATALOG-02");
  assert.equal(second.cells.get("serial_number")?.quote, "001235");
  assert.equal(first.cells.get("issue"), undefined);
  assert.equal(second.cells.get("issue"), undefined);
  const [device] = previewProfile(tableProfile, { text }).records;
  assert.equal(device.cells.get("device_model")?.quote, "DEVICE-01");
});

test("wrapped plain text does not invent column associations", () => {
  const text =
    "Service Cases (1)\nCase Ref  Device Serial  Catalog Model  Hardware Model  Reported Fault\n\nDEMO-01\nDEMO VALUE A\nDEMO VALUE B";
  assert.deepEqual(previewProfile(tableProfile, { text }), {
    issue: "profileNoStructure",
    records: [],
  });
});

test("profile bindings use exact existing field IDs and candidate conversion keeps evidence", () => {
  const ids = new Set(["Issue", "Serial number"]);
  assert.deepEqual(
    mappedFields(tableProfile, { issue: "Issue" }, ids),
    new Map([["issue", "Issue"]]),
  );
  assert.equal(mappedFields(tableProfile, { issue: "issue" }, ids), undefined);
  assert.equal(
    mappedFields(tableProfile, { removed: "Issue" }, ids),
    undefined,
  );
  assert.equal(
    mappedFields(tableProfile, { issue: "Issue", serial_number: "Issue" }, ids),
    undefined,
  );
  const evidence = { quote: " 000123 ", line: 7 };
  const candidate = candidateFromEvidence(undefined, evidence);
  assert.equal(candidate.status, "found");
  assert.equal(
    candidateFromEvidence({ kind: "email" }, evidence).status,
    "invalid",
  );
  assert.deepEqual(candidate.alternatives, [
    { value: "000123", origin: "direct", evidence: [evidence] },
  ]);
});
