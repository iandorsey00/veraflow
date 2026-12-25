import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import {
  browseDesktopLibraryMigration,
  openDesktopLibraryRecord,
  openDesktopLibraryTemplate,
  prepareDesktopLibraryMigration,
} from "../src/core/desktop-library-migration";
import { parseSource } from "../src/core/source";
import { renderTemplate } from "../src/core/template";
import { renderTemplateValues, startUnifiedForm } from "../src/core/session";
import { createBridge as createMacBridge } from "../src/macos-bridge";

const library = readFileSync(
  new URL("../examples/migration/desktop-library.json", import.meta.url),
  "utf8",
);
const north = "VF-22222222-2222-4222-8222-222222222222";
const south = "VF-55555555-5555-4555-8555-555555555555";
const summary = {
  templates: [
    { id: "legacy-packing-slip", name: "Packing slip", folder: "Dispatch" },
    { id: "dispatch-note", name: "Dispatch note", folder: "Dispatch" },
  ],
  records: [
    {
      id: north,
      name: "North Depot shipment",
      folder: "Fulfillment / Dispatch workspace",
    },
    {
      id: south,
      name: "South Annex shipment",
      folder: "Fulfillment / Dispatch workspace",
    },
  ],
  skipped: 1,
};

test("Desktop migration preserves template order and checks while leaving saved responses and unrelated data in Desktop", () => {
  const migration = prepareDesktopLibraryMigration(library);
  assert.deepEqual(migration.migration, summary);
  assert.deepEqual(
    browseDesktopLibraryMigration(migration.content).migration,
    summary,
  );
  assert.doesNotMatch(
    migration.content,
    /Use the fictional North Depot gate|dispatch@example\.test|alwaysOnTop|000099/,
  );
  const { content } = openDesktopLibraryTemplate(
    migration.content,
    "dispatch-note",
  );
  const form = parseSource(content);
  assert.equal(form.controls.get("reference")?.verify, true);
  assert.equal(form.responses.size, 0);
  assert.equal(form.verification.size, 0);
  assert.throws(
    () => openDesktopLibraryTemplate(migration.content, "dispatch-email"),
    /desktopMigrationTemplateMissing/,
  );
});

test("Workspace record copies preserve identity, refs, exact values, and column order", () => {
  const migration = prepareDesktopLibraryMigration(library);
  const snapshot = JSON.parse(migration.content);
  assert.equal(snapshot.version, 2);
  assert.deepEqual(
    snapshot.workspace.tables,
    JSON.parse(library).workspace.tables,
  );
  assert.equal(snapshot.workspace.snippets, undefined);
  const first = parseSource(
    openDesktopLibraryRecord(migration.content, north).content,
  );
  assert.deepEqual(first.fields, [
    "reference",
    "destination",
    "remarks",
    "other",
  ]);
  assert.deepEqual(
    [...first.responses],
    [
      ["reference", "000042"],
      ["destination", "North Depot"],
      ["remarks", ""],
      ["other", null],
    ],
  );
  assert.equal(first.verification.size, 0);
  assert.ok(first.instructions?.includes(north));
  assert.match(first.instructions ?? "", /Dispatch manifest: MN-0042/);
  assert.match(
    first.instructions ?? "",
    /Register \(Dispatch workspace\): REG-9/,
  );
  const second = parseSource(
    openDesktopLibraryRecord(migration.content, south).content,
  );
  assert.equal(
    second.responses.get("remarks"),
    "Handle with care\nRoute by rail.",
  );
  assert.equal(second.controls.get("remarks")?.kind, "textarea");
  assert.throws(
    () => openDesktopLibraryRecord(migration.content, "legacy-packing-slip"),
    /desktopMigrationRecordMissing/,
  );
});

test("template-only snapshots stay readable and record-only libraries can migrate", () => {
  const { content } = prepareDesktopLibraryMigration(library);
  const { workspace, ...snapshot } = JSON.parse(content);
  const v1 = JSON.stringify({ ...snapshot, version: 1 });
  assert.deepEqual(browseDesktopLibraryMigration(v1).migration, {
    ...summary,
    records: [],
  });
  assert.ok(openDesktopLibraryTemplate(v1, "legacy-packing-slip").content);
  assert.throws(
    () => openDesktopLibraryRecord(v1, north),
    /desktopMigrationRecordMissing/,
  );

  const recordOnly = prepareDesktopLibraryMigration(
    JSON.stringify({
      version: 1,
      preferences: {},
      templates: [],
      workspace,
    }),
  );
  assert.equal(recordOnly.migration.templates.length, 0);
  assert.deepEqual(recordOnly.migration.records, summary.records);

  workspace.tables[0].rows[1].id = north;
  assert.throws(
    () =>
      prepareDesktopLibraryMigration(
        JSON.stringify({
          version: 1,
          preferences: {},
          templates: [],
          workspace,
        }),
      ),
    /invalidDesktopWorkspace/,
  );
  assert.throws(
    () =>
      browseDesktopLibraryMigration(JSON.stringify({ ...snapshot, workspace })),
    /invalidDesktopMigration/,
  );
});

test("converting legacy placeholders preserves literal syntax and authored field order", () => {
  const desktop = JSON.parse(library);
  const stored = desktop.templates[0];
  const values = new Map([
    ["reference", "000184"],
    ["destination", "Depot 林"],
  ]);
  for (const [style, body] of [
    [
      "angle",
      String.raw`Print \<literal> and <destination> for <reference>; keep {{display text}} and \\.`,
    ],
    [
      "braces",
      String.raw`Print <literal> and {{destination}} for {{reference}}; keep \{{display text}} and \\.`,
    ],
  ] as const) {
    stored.placeholderStyle = style;
    stored.content = body;
    const converted = prepareDesktopLibraryMigration(JSON.stringify(desktop));
    const { content } = openDesktopLibraryTemplate(
      converted.content,
      stored.id,
    );
    const session = startUnifiedForm(stored.id, stored.name, content);
    assert.deepEqual(
      session.fields.map(({ name }) => name),
      ["reference", "destination"],
    );
    assert.equal(
      renderTemplateValues(session.template, values)[0].text,
      renderTemplate(body, values, style),
    );
  }
});

test("Desktop migration rejects unknown versions, duplicate IDs, empty plans, and invalid snapshots", () => {
  const duplicate = JSON.parse(library);
  duplicate.templates.push(duplicate.templates[0]);
  assert.throws(
    () => prepareDesktopLibraryMigration(JSON.stringify(duplicate)),
    /invalidDesktopLibrary/,
  );
  assert.throws(
    () =>
      prepareDesktopLibraryMigration(
        library.replace('"version": 1', '"version": 2'),
      ),
    /invalidDesktopLibrary/,
  );
  assert.throws(
    () =>
      prepareDesktopLibraryMigration(
        library.replace('"version": 1', '"version": 2, "version": 1'),
      ),
    /invalidDesktopLibrary/,
  );
  const desktop = JSON.parse(library);
  desktop.templates = [desktop.templates[2]];
  delete desktop.workspace;
  assert.throws(
    () => prepareDesktopLibraryMigration(JSON.stringify(desktop)),
    /desktopLibraryNoTemplates/,
  );
  const prepared = JSON.parse(prepareDesktopLibraryMigration(library).content);
  prepared.templates[0].content =
    '--- veraflow 2\n{workflow: "csv", csv: {file: "unrelated.csv"}}\n---\n{{reference}}';
  assert.throws(
    () => browseDesktopLibraryMigration(JSON.stringify(prepared)),
    /invalidDesktopMigration/,
  );
});

test("both native bridges open migrated templates and prefilled Workspace records", async () => {
  for (const [createBridge, mac] of [
    [createWindowsBridge, false],
    [createMacBridge, true],
  ] as const) {
    const bridge = createBridge();
    const send = async (action: string, fields: Record<string, unknown> = {}) =>
      JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
    const copied = await send("desktop-library-prepare", { content: library });
    assert.deepEqual(copied.migration, summary);
    assert.deepEqual(
      (await send("desktop-library-browse", { content: copied.content }))
        .migration,
      summary,
    );
    const imported = await send("desktop-library-template", {
      content: copied.content,
      id: "legacy-packing-slip",
    });
    const opened = await send("open", {
      content: imported.content,
      name: "Packing slip",
    });
    assert.equal(opened.form.title, "Packing slip");
    const values = [
      ["reference", "000184"],
      ["destination", "North Depot"],
    ];
    if (mac) {
      for (const [field, value] of values)
        assert.equal((await send("edit", { field, value })).changed, true);
    } else assert.equal((await send("edit", { values })).changed, true);
    const rendered = await send("prepare-output");
    assert.equal(rendered.output.clipboardText, "Pack 000184 for North Depot.");

    const checked = await send("desktop-library-template", {
      content: copied.content,
      id: "dispatch-note",
    });
    await send("open", { content: checked.content, name: "Dispatch note" });
    if (mac) {
      for (const [field, value] of values) await send("edit", { field, value });
    } else await send("edit", { values });
    assert.ok((await send("prepare-output")).error);
    assert.equal(
      (await send("verify", { field: "reference", value: "000184" })).matched,
      true,
    );
    assert.equal(
      (await send("prepare-output")).output.clipboardText,
      "Dispatch 000184 to North Depot.",
    );

    const record = await send("desktop-library-record", {
      content: copied.content,
      id: north,
    });
    const loaded = await send("open", { content: record.content, name: north });
    assert.equal(loaded.form.title, "North Depot shipment");
    assert.ok(loaded.form.instructions.includes(north));
    assert.equal(
      (await send("prepare-output")).output.clipboardText,
      "Dispatch 000042 to North Depot.",
    );
    const saved = parseSource((await send("save")).content);
    assert.equal(saved.responses.get("reference"), "000042");
    assert.match(saved.instructions ?? "", /Dispatch manifest: MN-0042/);
  }
});
