import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import {
  browseDesktopLibraryMigration,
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
const summary = {
  templates: [
    { id: "legacy-packing-slip", name: "Packing slip", folder: "Dispatch" },
    { id: "dispatch-note", name: "Dispatch note", folder: "Dispatch" },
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
    /DESKTOP-ONLY-000042|dispatch@example\.test|alwaysOnTop|000099/,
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

test("the native bridges migrate and reopen the same packing slip through the normal form engine", async () => {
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
  }
});
