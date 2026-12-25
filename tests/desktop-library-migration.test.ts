import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBridge as createWindowsBridge } from "../apps/windows/engine";
import {
  browseDesktopLibraryMigration,
  openDesktopLibraryRecord,
  openDesktopLibraryTemplate,
  prepareDesktopLibraryMigration,
  readDesktopLibrarySnippet,
} from "../src/core/desktop-library-migration";
import { parseSource, sourceWithHeader } from "../src/core/source";
import { renderTemplate } from "../src/core/template";
import { parseTemplateArchive } from "../src/core/transfer";
import { renderTemplateValues, startUnifiedForm } from "../src/core/session";
import { createBridge as createMacBridge } from "../src/macos-bridge";

const library = readFileSync(
  new URL("../examples/migration/desktop-library.json", import.meta.url),
  "utf8",
);
const north = "VF-22222222-2222-4222-8222-222222222222";
const south = "VF-55555555-5555-4555-8555-555555555555";
const gate = "VF-33333333-3333-4333-8333-333333333333";
const handoff = "VF-66666666-6666-4666-8666-666666666666";
const handoffText =
  "Dispatch handoff — keep {{reference}} literal.\nUse bay 4.";
const summary = {
  templates: [
    { id: "legacy-packing-slip", name: "Packing slip", folder: "Dispatch" },
    { id: "dispatch-note", name: "Dispatch note", folder: "Dispatch" },
    { id: "dispatch-email", name: "Dispatch email", folder: "Dispatch" },
    { id: "dock-email", name: "Dock email", folder: "Dispatch" },
    { id: "exact-match-note", name: "Exact-match note", folder: "Dispatch" },
    { id: "dispatch-routing", name: "Dispatch routing", folder: "Dispatch" },
    { id: "dispatch-priority", name: "Dispatch priority", folder: "Dispatch" },
    { id: "dispatch-seal", name: "Dispatch seal", folder: "Dispatch" },
    { id: "dispatch-alert", name: "Dispatch alert", folder: "Dispatch" },
    { id: "dispatch-weight", name: "Dispatch weight", folder: "Dispatch" },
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
  snippets: [
    { id: gate, name: "Gate note", folder: "" },
    {
      id: handoff,
      name: "Dispatch handoff",
      folder: "Fulfillment / Dispatch workspace",
    },
  ],
  preferences: { theme: "DARK", hideLivePreview: true },
  skipped: 0,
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
    /disabled-bcc|disabled-subject|disabled-cc|alwaysOnTop|000099/,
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
    () => openDesktopLibraryTemplate(migration.content, "missing-template"),
    /desktopMigrationTemplateMissing/,
  );
});

test("migrated notes carry the Desktop comparison policy without saved responses", () => {
  const [legacy] = parseTemplateArchive(
    JSON.stringify({
      format: "veraflow-templates",
      version: 1,
      templates: JSON.parse(library).templates.filter(
        ({ id }: { id: string }) => id === "exact-match-note",
      ),
    }),
  );
  const { content: shelf } = prepareDesktopLibraryMigration(library);
  const { content } = openDesktopLibraryTemplate(shelf, legacy.id);
  const form = parseSource(content);
  assert.equal(legacy.comparison.mode, "exact");
  assert.deepEqual(form.comparison, legacy.comparison);
  assert.equal(form.verifyByDefault, true);
  assert.equal(form.responses.size, 0);
  assert.equal(form.verification.size, 0);
  assert.equal(
    renderTemplateValues(legacy, new Map([["label", "DEMO  04"]]))[0].text,
    "Compare the fictional label DEMO  04 exactly.",
  );

  const desktop = JSON.parse(library);
  const sourceTemplate = desktop.templates[1];
  sourceTemplate.comparison = { ...legacy.comparison };
  const { content: sourceShelf } = prepareDesktopLibraryMigration(
    JSON.stringify(desktop),
  );
  const source = parseSource(
    openDesktopLibraryTemplate(sourceShelf, sourceTemplate.id).content,
  );
  assert.deepEqual(source.comparison, legacy.comparison);
  assert.equal(source.responses.size, 0);
  assert.equal(source.verification.size, 0);

  const authoredComparison = { ...legacy.comparison, unicode: false };
  sourceTemplate.content = sourceWithHeader(
    { comparison: authoredComparison },
    "Dispatch {{reference}}.",
  );
  const { content: authoredShelf } = prepareDesktopLibraryMigration(
    JSON.stringify(desktop),
  );
  const authored = openDesktopLibraryTemplate(authoredShelf, sourceTemplate.id);
  assert.deepEqual(
    parseSource(authored.content).comparison,
    authoredComparison,
  );

  assert.throws(
    () =>
      parseSource(
        content.replace('"caseSensitive": true', '"caseSensitive": "true"'),
      ),
    /invalidSource/,
  );
});

test("Workspace record copies preserve identity, refs, exact values, and column order", () => {
  const migration = prepareDesktopLibraryMigration(library);
  const snapshot = JSON.parse(migration.content);
  assert.equal(snapshot.version, 6);
  assert.deepEqual(
    snapshot.workspace.tables,
    JSON.parse(library).workspace.tables,
  );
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

test("versions 1 through 5 stay readable and record-only libraries can migrate", () => {
  const { content } = prepareDesktopLibraryMigration(library);
  const {
    workspace: { snippets, ...workspace },
    preferences,
    templates,
    ...metadata
  } = JSON.parse(content);
  const snapshot = {
    ...metadata,
    templates: templates.slice(0, 2),
    skipped: 1,
  };
  const olderSummary = {
    ...summary,
    templates: summary.templates.slice(0, 2),
    skipped: 1,
  };
  const v1 = JSON.stringify({ ...snapshot, version: 1 });
  assert.deepEqual(browseDesktopLibraryMigration(v1).migration, {
    ...olderSummary,
    records: [],
    snippets: [],
    preferences: {},
  });
  assert.ok(openDesktopLibraryTemplate(v1, "legacy-packing-slip").content);
  assert.throws(
    () => openDesktopLibraryRecord(v1, north),
    /desktopMigrationRecordMissing/,
  );
  const v2 = JSON.stringify({ ...snapshot, version: 2, workspace });
  assert.deepEqual(browseDesktopLibraryMigration(v2).migration, {
    ...olderSummary,
    snippets: [],
    preferences: {},
  });
  assert.ok(openDesktopLibraryRecord(v2, north).content);
  const v3 = { ...snapshot, version: 3, workspace: { ...workspace, snippets } };
  assert.deepEqual(
    browseDesktopLibraryMigration(JSON.stringify(v3)).migration,
    {
      ...olderSummary,
      preferences: {},
    },
  );
  assert.equal(
    readDesktopLibrarySnippet(JSON.stringify(v3), handoff).content,
    handoffText,
  );
  const v4 = { ...v3, version: 4, preferences };
  assert.deepEqual(
    browseDesktopLibraryMigration(JSON.stringify(v4)).migration,
    olderSummary,
  );
  assert.throws(
    () => browseDesktopLibraryMigration(JSON.stringify({ ...v4, templates })),
    /invalidDesktopMigration/,
  );
  const v5 = { ...v4, version: 5, templates: templates.slice(0, 4) };
  assert.deepEqual(
    browseDesktopLibraryMigration(JSON.stringify(v5)).migration,
    {
      ...summary,
      templates: summary.templates.slice(0, 4),
      skipped: 1,
    },
  );
  assert.throws(
    () => browseDesktopLibraryMigration(JSON.stringify({ ...v5, templates })),
    /invalidDesktopMigration/,
  );
  assert.throws(
    () => browseDesktopLibraryMigration(JSON.stringify({ ...v3, preferences })),
    /invalidDesktopMigration/,
  );
  for (const older of [v1, v2])
    assert.throws(
      () => readDesktopLibrarySnippet(older, gate),
      /desktopMigrationSnippetMissing/,
    );
  assert.throws(
    () =>
      browseDesktopLibraryMigration(
        JSON.stringify({
          ...snapshot,
          version: 2,
          workspace: { ...workspace, snippets },
        }),
      ),
    /invalidDesktopMigration/,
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
  assert.deepEqual(recordOnly.migration.snippets, []);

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
      browseDesktopLibraryMigration(
        JSON.stringify({ ...snapshot, workspace, preferences }),
      ),
    /invalidDesktopMigration/,
  );
});

test("Workspace snippets retain linked and unlinked text and can migrate alone", () => {
  const { content } = prepareDesktopLibraryMigration(library);
  const snippets = JSON.parse(library).workspace.snippets;
  assert.deepEqual(JSON.parse(content).workspace.snippets, snippets);
  assert.deepEqual(readDesktopLibrarySnippet(content, handoff), {
    content: handoffText,
  });
  assert.deepEqual(readDesktopLibrarySnippet(content, gate), {
    content: "Use the fictional North Depot gate.",
  });
  assert.throws(
    () => readDesktopLibrarySnippet(content, north),
    /desktopMigrationSnippetMissing/,
  );

  const only = prepareDesktopLibraryMigration(
    JSON.stringify({
      version: 1,
      preferences: {},
      templates: [],
      workspace: { folders: [], tables: [], snippets: snippets.slice(0, 1) },
    }),
  );
  const expected = {
    templates: [],
    records: [],
    snippets: summary.snippets.slice(0, 1),
    preferences: {},
    skipped: 0,
  };
  assert.deepEqual(only.migration, expected);
  assert.deepEqual(
    browseDesktopLibraryMigration(only.content).migration,
    expected,
  );
});

test("supported Desktop preferences can migrate alone and preserve explicit false and system choices", () => {
  for (const [preferences, expected] of [
    [
      { theme: "SYSTEM", hideLivePreview: false, globalShortcuts: true },
      { theme: "SYSTEM", hideLivePreview: false },
    ],
    [
      { theme: "LIGHT", hideLivePreview: "true", language: "zh-CN" },
      { theme: "LIGHT" },
    ],
    [
      { theme: "automatic", hideLivePreview: true, launchAtLogin: true },
      { hideLivePreview: true },
    ],
  ]) {
    const only = prepareDesktopLibraryMigration(
      JSON.stringify({
        version: 1,
        templates: [],
        preferences,
      }),
    );
    assert.deepEqual(only.migration, {
      templates: [],
      records: [],
      snippets: [],
      preferences: expected,
      skipped: 0,
    });
    assert.deepEqual(JSON.parse(only.content).preferences, expected);
    assert.deepEqual(
      browseDesktopLibraryMigration(only.content).migration,
      only.migration,
    );
  }
});

test("invalid preference values and unknown keys in a stored snapshot are rejected", () => {
  const snapshot = JSON.parse(prepareDesktopLibraryMigration(library).content);
  for (const preferences of [
    undefined,
    null,
    { theme: "AUTOMATIC" },
    { hideLivePreview: 0 },
    { language: "en" },
  ])
    assert.throws(
      () =>
        browseDesktopLibraryMigration(
          JSON.stringify({ ...snapshot, preferences }),
        ),
      /invalidDesktopMigration/,
    );
});

test("Workspace snippet validation rejects duplicate IDs, dangling links, and invalid text", () => {
  for (const change of [
    { id: north },
    { tableId: north },
    { content: "invalid\0text" },
  ]) {
    const original = JSON.parse(library);
    Object.assign(original.workspace.snippets[1], change);
    assert.throws(
      () => prepareDesktopLibraryMigration(JSON.stringify(original)),
      /invalidDesktopWorkspace/,
    );
    const snapshot = JSON.parse(
      prepareDesktopLibraryMigration(library).content,
    );
    Object.assign(snapshot.workspace.snippets[1], change);
    assert.throws(
      () => readDesktopLibrarySnippet(JSON.stringify(snapshot), gate),
      /invalidDesktopMigration/,
    );
  }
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

test("dropdown conversion preserves legacy output mappings and their literal text", () => {
  const desktop = JSON.parse(library);
  const template = desktop.templates.find(
    ({ id }: { id: string }) => id === "dispatch-routing",
  );
  const literal =
    'Use \\ staging, "desk", and {{reference}}.\nKeep {{{text}}}.';
  template.content =
    `{{dropdown route: local="Local courier" | freight="Regional freight"}} ` +
    `{{choice route: local=${JSON.stringify(literal)}}}`;
  template.fieldOrder = ["route"];
  desktop.templates = [template];
  const shelf = prepareDesktopLibraryMigration(JSON.stringify(desktop));
  const { content } = openDesktopLibraryTemplate(shelf.content, template.id);
  const source = parseSource(content);
  const dropdown = source.controls.get("route");
  assert.equal(dropdown?.kind, "dropdown");
  assert.equal(dropdown?.defaultValue, "local");
  assert.deepEqual(
    [...dropdown!.optionLabels!],
    [
      ["local", "Local courier"],
      ["freight", "Regional freight"],
    ],
  );
  const converted = startUnifiedForm(
    template.id,
    template.name,
    content,
  ).template;
  for (const route of ["local", "freight"]) {
    const values = new Map([["route", route]]);
    assert.equal(
      renderTemplateValues(converted, values)[0].text,
      renderTemplateValues(template, values)[0].text,
    );
  }
  assert.equal(
    renderTemplateValues(converted, new Map())[0].text,
    `Local courier ${literal}`,
  );

  const email = {
    ...template,
    content: "Route {{route}}.",
    email: {
      enabled: true,
      subject:
        'Route: {{dropdown route: local=" Local courier " | freight="Regional freight"}}/{{choice route: local=" North "}}/dispatch',
      to: "dispatch@example.test",
      cc: "",
      bcc: "",
      ccEnabled: false,
      bccEnabled: false,
    },
  };
  desktop.templates = [email];
  const emailShelf = prepareDesktopLibraryMigration(JSON.stringify(desktop));
  const emailForm = openDesktopLibraryTemplate(emailShelf.content, email.id);
  const importedEmail = startUnifiedForm(
    email.id,
    email.name,
    emailForm.content,
  ).template;
  const subject = renderTemplateValues(importedEmail, new Map())[0].text;
  assert.equal(subject, "Route: Local courier/North/dispatch");
  assert.equal(subject, renderTemplateValues(email, new Map())[0].text);

  const conditional = {
    ...template,
    id: "legacy-conditional-number",
    content:
      '{{dropdown route: local="Local courier" | freight="Regional freight"}} {{number parcels: "1" when route=freight}}',
    fieldOrder: ["route", "parcels"],
  };
  desktop.templates = [conditional];
  const mixed = prepareDesktopLibraryMigration(JSON.stringify(desktop));
  assert.equal(mixed.migration.skipped, 0);
  const numberForm = openDesktopLibraryTemplate(mixed.content, conditional.id);
  const importedNumber = startUnifiedForm(
    conditional.id,
    conditional.name,
    numberForm.content,
  ).template;
  for (const [route, expected] of [
    ["local", "Local courier "],
    ["freight", "Regional freight 1"],
  ]) {
    const values = new Map([["route", route]]);
    assert.equal(renderTemplateValues(conditional, values)[0].text, expected);
    assert.equal(
      renderTemplateValues(importedNumber, values)[0].text,
      expected,
    );
  }
});

test("legacy radio and select declarations preserve the authored radio control", () => {
  const desktop = JSON.parse(library);
  const radio = desktop.templates.find(
    ({ id }: { id: string }) => id === "dispatch-priority",
  );
  desktop.templates = [
    radio,
    {
      ...radio,
      id: "legacy-select",
      content: radio.content.replace("{{radio priority:", "{{select priority:"),
    },
  ];
  const { content: shelf, migration } = prepareDesktopLibraryMigration(
    JSON.stringify(desktop),
  );
  assert.equal(migration.skipped, 0);
  for (const { id } of migration.templates) {
    const { content } = openDesktopLibraryTemplate(shelf, id);
    const control = parseSource(content).controls.get("priority");
    assert.equal(control?.kind, "radio");
    assert.equal(control?.defaultValue, "routine");
    assert.deepEqual(
      [...control!.optionLabels!],
      [
        ["routine", "Routine dispatch"],
        ["urgent", "Urgent dispatch"],
      ],
    );
  }
});

test("legacy checkbox and switch output survives conversion, including empty and literal branches", () => {
  const desktop = JSON.parse(library);
  const literal = "Copy {{label}} without treating it as a field.";
  desktop.templates = [
    ["checkbox", "dispatch-seal"],
    ["switch", "dispatch-alert"],
  ].map(([kind, templateId]) => {
    const template = desktop.templates.find(
      ({ id }: { id: string }) => id === templateId,
    );
    template.content =
      `State: {{${kind} enabled: yes=${JSON.stringify(literal)} | no=""}}` +
      '{{when enabled=yes: " Confirmed."}}';
    template.fieldOrder = ["enabled"];
    return template;
  });
  const { content: shelf } = prepareDesktopLibraryMigration(
    JSON.stringify(desktop),
  );
  for (const template of desktop.templates) {
    const { content } = openDesktopLibraryTemplate(shelf, template.id);
    const converted = startUnifiedForm(
      template.id,
      template.name,
      content,
    ).template;
    const control = parseSource(content).controls.get("enabled");
    assert.equal(control?.kind, "boolean");
    assert.equal(control?.defaultValue, "false");
    const off = renderTemplateValues(converted, new Map())[0].text;
    const on = renderTemplateValues(
      converted,
      new Map([["enabled", "true"]]),
    )[0].text;
    assert.equal(off, "State: ");
    assert.equal(on, `State: ${literal} Confirmed.`);
    assert.equal(off, renderTemplateValues(template, new Map())[0].text);
    assert.equal(
      on,
      renderTemplateValues(template, new Map([["enabled", "yes"]]))[0].text,
    );
  }
});

test("migrated number fields preserve Desktop validation, optional values, and exact spelling", () => {
  const id = "dispatch-weight";
  const [original] = parseTemplateArchive(
    JSON.stringify({
      format: "veraflow-templates",
      version: 1,
      templates: JSON.parse(library).templates.filter(
        (template: { id: string }) => template.id === id,
      ),
    }),
  );
  const { content: shelf } = prepareDesktopLibraryMigration(library);
  const { content } = openDesktopLibraryTemplate(shelf, id);
  const converted = startUnifiedForm(id, original.name, content).template;
  const { controls, fields, responses } = parseSource(content);
  assert.deepEqual(fields, ["weight", "allowance", "reference"]);
  assert.deepEqual(responses, new Map());
  assert.equal(controls.get("weight")?.kind, "number");
  assert.equal(controls.get("weight")?.optional, false);
  assert.equal(controls.get("weight")?.defaultValue, undefined);
  assert.equal(controls.get("allowance")?.kind, "number");
  assert.equal(controls.get("allowance")?.optional, true);
  assert.equal(controls.get("allowance")?.defaultValue, "0.50");

  const values = new Map([["reference", "000153"]]);
  for (const template of [original, converted]) {
    assert.throws(() => renderTemplateValues(template, values), /missingValue/);
    for (const weight of ["12kg", "1e309", "1,2"]) {
      assert.throws(
        () =>
          renderTemplateValues(
            template,
            new Map([...values, ["weight", weight]]),
          ),
        /invalidControlValue/,
      );
    }
    assert.equal(
      renderTemplateValues(
        template,
        new Map([...values, ["weight", "0012.50"]]),
      )[0].text,
      "Reference 000153\nWeight: 0012.50 kg\nAllowance: 0.50 kg",
    );
    assert.equal(
      renderTemplateValues(
        template,
        new Map([...values, ["weight", "+1.20e1"], ["allowance", ""]]),
      )[0].text,
      "Reference 000153\nWeight: +1.20e1 kg\nAllowance:  kg",
    );
  }
});

const typedDispatch = (() => {
  const id = "typed-dispatch";
  const [packingSlip] = JSON.parse(library).templates;
  const template = {
    ...packingSlip,
    id,
    name: "Typed dispatch",
    placeholderStyle: "braces",
    fieldOrder: [
      "route",
      "weight",
      "allowance",
      "notify",
      "contact",
      "inspection",
      "parcel",
      "notes",
    ],
    content: [
      '{{dropdown route: road="Road" | rail="Rail"}}',
      "Weight: [{{number weight: when route=rail}}] {{weight}}",
      'Allowance: {{number allowance?: "0.50" when route=rail}} kg',
      '{{checkbox notify: yes="Notify" | no="Do not notify"}}',
      "Contact: {{email contact: when notify=yes}}",
      'Inspection: {{date inspection?: "2028-02-29" when notify=no}}',
      'Parcel: {{text parcel: "  BX-04  "}}',
      'Notes: {{textarea notes: "Line one\\n\\nLine three"}}',
    ].join("\n"),
  };
  const [desktop] = parseTemplateArchive(
    JSON.stringify({
      format: "veraflow-templates",
      version: 1,
      templates: [template],
    }),
  );
  return {
    desktop,
    library: JSON.stringify({
      version: 1,
      preferences: {},
      templates: [
        template,
        ...["text", "textarea"].map((kind) => ({
          ...template,
          id: `optional-${kind}`,
          content: `{{${kind} optional-note?:}}`,
          fieldOrder: [],
        })),
      ],
    }),
    on: [
      "Rail",
      "Weight: [0012.50] 0012.50",
      "Allowance: 0.50 kg",
      "Notify",
      "Contact: rail@example.test",
      "Inspection: ",
      "Parcel:   BX-04  ",
      "Notes: Line one\n\nLine three",
    ].join("\n"),
    off: [
      "Road",
      "Weight: [] ",
      "Allowance:  kg",
      "Do not notify",
      "Contact: ",
      "Inspection: 2028-02-29",
      "Parcel:   BX-04  ",
      "Notes: Line one\n\nLine three",
    ].join("\n"),
  };
})();

test("migrated typed inputs preserve Desktop rendering, validation, and visibility", () => {
  const { content: shelf, migration } = prepareDesktopLibraryMigration(
    typedDispatch.library,
  );
  const { desktop, on, off } = typedDispatch;
  assert.deepEqual(
    migration.templates.map(({ id }) => id),
    [desktop.id],
  );
  assert.equal(migration.skipped, 2);
  const { content } = openDesktopLibraryTemplate(shelf, desktop.id);
  const converted = startUnifiedForm(
    desktop.id,
    desktop.name,
    content,
  ).template;
  const { controls, fields } = parseSource(content);
  assert.deepEqual(fields, desktop.fieldOrder);
  assert.equal(controls.get("weight")?.kind, "number");
  assert.equal(controls.get("weight")?.optional, false);
  assert.equal(controls.get("allowance")?.optional, true);
  assert.equal(controls.get("allowance")?.defaultValue, "0.50");
  assert.equal(controls.get("contact")?.kind, "email");
  assert.equal(controls.get("inspection")?.kind, "date");
  assert.equal(controls.get("inspection")?.optional, true);
  assert.equal(controls.get("inspection")?.defaultValue, "2028-02-29");
  assert.equal(controls.get("parcel")?.kind, "text");
  assert.equal(controls.get("notes")?.kind, "textarea");

  for (const [template, yes] of [
    [desktop, "yes"],
    [converted, "true"],
  ] as const) {
    const render = (input: [string, string][] = []) =>
      renderTemplateValues(template, new Map(input))[0].text;
    const rail: [string, string] = ["route", "rail"];
    const notify: [string, string] = ["notify", yes];
    const weight: [string, string] = ["weight", "0012.50"];
    const contact: [string, string] = ["contact", "rail@example.test"];
    assert.equal(render(), off);
    assert.equal(
      render([
        ["weight", "12kg"],
        ["contact", "invalid"],
      ]),
      off,
    );
    assert.throws(() => render([rail]), /missingValue/);
    assert.throws(
      () => render([rail, ["weight", "12kg"]]),
      /invalidControlValue/,
    );
    assert.throws(
      () => render([rail, ["weight", "1e309"]]),
      /invalidControlValue/,
    );
    assert.throws(() => render([notify]), /missingValue/);
    assert.throws(
      () => render([notify, ["contact", "invalid"]]),
      /invalidControlValue/,
    );
    assert.throws(
      () => render([["inspection", "2027-02-29"]]),
      /invalidControlValue/,
    );
    assert.equal(render([rail, weight, notify, contact]), on);
    assert.equal(
      render([rail, weight, notify, contact, ["allowance", ""]]),
      on.replace("0.50 kg", " kg"),
    );
    assert.equal(
      render([
        ["inspection", ""],
        ["parcel", "BX-04\n\nOverflow"],
      ]),
      off.replace("2028-02-29", "").replace("  BX-04  ", "BX-04\n\nOverflow"),
    );
  }
});

test("migrated email drafts match Desktop rendering, including literal tags and line endings", () => {
  const desktop = JSON.parse(library);
  const email = desktop.templates.find(
    ({ id }: { id: string }) => id === "dispatch-email",
  );
  email.content = `  Route {{reference}}.\n\\{{#section extra "Literal"}}\n\\{{/section}}\r`;
  const values = new Map([["reference", " 000042 "]]);
  const migration = prepareDesktopLibraryMigration(JSON.stringify(desktop));
  const { content } = openDesktopLibraryTemplate(migration.content, email.id);
  const draft = startUnifiedForm(email.id, email.name, content).template;
  assert.deepEqual(
    renderTemplateValues(draft, values).map((part) => part.text),
    renderTemplateValues(email, values).map((part) => part.text),
  );
  assert.match(
    renderTemplateValues(draft, values).at(-1)!.text,
    /\{\{#section extra "Literal"\}\}\n\{\{\/section\}\}\r$/,
  );

  assert.throws(
    () =>
      renderTemplateValues(
        draft,
        new Map([["reference", "000042\nBcc: injected@example.test"]]),
      ),
    /emailHeaderInvalid/,
  );
  email.email.to = " ";
  const withoutRecipient = prepareDesktopLibraryMigration(
    JSON.stringify(desktop),
  );
  const missingTo = openDesktopLibraryTemplate(
    withoutRecipient.content,
    email.id,
  );
  assert.throws(
    () =>
      renderTemplateValues(
        startUnifiedForm(email.id, email.name, missingTo.content).template,
        values,
      ),
    /emailRequired/,
  );
  assert.throws(
    () =>
      parseSource(
        content.replace('{{#section to "To"}}', '{{#section recipient "To"}}'),
      ),
    /invalidSource/,
  );
  assert.throws(
    () =>
      parseSource(
        content.replace(
          '"emailDraft": true',
          '"emailDraft": true, "delivery": {"after": {"to": ["Tab"]}}',
        ),
      ),
    /invalidSource/,
  );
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
  desktop.templates[0].extraFields = ["Capture-only note"];
  desktop.preferences = { globalShortcuts: true };
  delete desktop.workspace;
  assert.throws(
    () => prepareDesktopLibraryMigration(JSON.stringify(desktop)),
    /desktopLibraryNoCompatibleEntries/,
  );
  const prepared = JSON.parse(prepareDesktopLibraryMigration(library).content);
  prepared.templates[0].content =
    '--- veraflow 2\n{workflow: "csv", csv: {file: "unrelated.csv"}}\n---\n{{reference}}';
  assert.throws(
    () => browseDesktopLibraryMigration(JSON.stringify(prepared)),
    /invalidDesktopMigration/,
  );
});

test("both native bridges open migrated forms and read snippets beside an active Workspace record", async () => {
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
    const beforeSnippet = (await send("save")).content;
    const snippet = await send("desktop-library-snippet", {
      content: copied.content,
      id: handoff,
    });
    assert.equal(snippet.error, undefined);
    assert.equal(snippet.content, handoffText);
    const { content: afterSnippet } = await send("save");
    assert.equal(afterSnippet, beforeSnippet);
    const saved = parseSource(afterSnippet);
    assert.equal(saved.responses.get("reference"), "000042");
    assert.match(saved.instructions ?? "", /Dispatch manifest: MN-0042/);
  }
});

test("both native bridges retain exact comparison and verification in a saved migrated form", async () => {
  const { content: shelf } = prepareDesktopLibraryMigration(library);
  const { content } = openDesktopLibraryTemplate(shelf, "exact-match-note");
  for (const [createBridge, mac] of [
    [createWindowsBridge, false],
    [createMacBridge, true],
  ] as const) {
    const bridge = createBridge();
    const send = async (action: string, fields: Record<string, unknown> = {}) =>
      JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
    const edit = (value: string) =>
      send(
        "edit",
        mac ? { field: "label", value } : { values: [["label", value]] },
      );
    const verify = (value: string) => send("verify", { field: "label", value });
    const opened = await send("open", { name: "Exact-match note", content });
    assert.equal(opened.form.fields[0].value, null);
    assert.equal((await edit("DEMO  04")).changed, true);
    for (const variant of ["DEMO 04", "demo  04", "DEMO  04!"]) {
      const mismatch = await verify(variant);
      assert.equal(mismatch.matched, false);
      assert.equal(mismatch.form.fields[0].status, "mismatch");
      assert.equal(mismatch.form.fields[0].value, "DEMO  04");
      assert.ok((await send("prepare-output")).error);
    }
    assert.equal((await verify("DEMO  04")).matched, true);
    const rendered = "Compare the fictional label DEMO  04 exactly.";
    assert.equal((await send("prepare-output")).output.clipboardText, rendered);
    const saved = await send("save");
    assert.deepEqual(
      parseSource(saved.content).comparison,
      parseSource(content).comparison,
    );
    const reopened = await send("open", {
      name: "Saved exact note",
      content: saved.content,
    });
    assert.equal(reopened.form.fields[0].status, "verified");
    assert.equal((await send("prepare-output")).output.clipboardText, rendered);

    // Desktop's exact mode still honors the configured NFC and newline normalization.
    assert.equal((await edit("DE\u0301MO  05\r\nNorth")).changed, true);
    assert.equal((await verify("DÉMO 05\nNorth")).matched, false);
    assert.equal((await verify("DÉMO  05\nNorth")).matched, true);
  }
});

for (const fixture of [
  {
    id: "dispatch-routing",
    kind: "dropdown",
    field: "route",
    reference: "000147",
    options: [
      { id: "local", label: "Local courier" },
      { id: "freight", label: "Regional freight" },
    ],
    defaultOutput:
      "Reference 000147\nRoute: Local courier\nHandoff: Stage at bay 1.",
    updatedOutput:
      "Reference 000147\nRoute: Regional freight\nHandoff: Stage at bay 4.",
  },
  {
    id: "dispatch-priority",
    kind: "radio",
    field: "priority",
    reference: "000148",
    options: [
      { id: "routine", label: "Routine dispatch" },
      { id: "urgent", label: "Urgent dispatch" },
    ],
    defaultOutput:
      "Reference 000148\nPriority: Routine dispatch\nQueue: Standard lane.",
    updatedOutput:
      "Reference 000148\nPriority: Urgent dispatch\nQueue: Expedited lane.",
  },
]) {
  test(`both native bridges preserve ${fixture.kind} defaults, selection, rendering, and saved copies`, async () => {
    const { content: shelf } = prepareDesktopLibraryMigration(library);
    const { content } = openDesktopLibraryTemplate(shelf, fixture.id);
    const [initial, selected] = fixture.options;
    for (const [createBridge, mac] of [
      [createWindowsBridge, false],
      [createMacBridge, true],
    ] as const) {
      const bridge = createBridge();
      const send = async (
        action: string,
        fields: Record<string, unknown> = {},
      ) => JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
      const edit = (field: string, value: string | null) =>
        send("edit", mac ? { field, value } : { values: [[field, value]] });
      const opened = await send("open", { content, name: fixture.id });
      assert.deepEqual(
        opened.form.fields.map(({ id }: { id: string }) => id),
        [fixture.field, "reference"],
      );
      assert.equal(opened.form.fields[0].kind, fixture.kind);
      assert.equal(opened.form.fields[0].value, initial.id);
      assert.deepEqual(opened.form.fields[0].options, fixture.options);
      assert.equal((await edit("reference", fixture.reference)).changed, true);
      assert.equal(
        (await send("prepare-output")).output.clipboardText,
        fixture.defaultOutput,
      );
      assert.ok((await edit(fixture.field, selected.label)).error);
      assert.equal((await edit(fixture.field, selected.id)).changed, true);
      assert.equal(
        (await send("prepare-output")).output.clipboardText,
        fixture.updatedOutput,
      );
      const saved = await send("save");
      assert.equal(
        parseSource(saved.content).responses.get(fixture.field),
        selected.id,
      );
      assert.equal((await edit(fixture.field, null)).changed, true);
      assert.ok((await send("prepare-output")).error);
      const restored = await send("open", {
        content: saved.content,
        name: `Saved ${fixture.id}`,
      });
      assert.equal(restored.form.fields[0].value, selected.id);
      assert.equal(
        (await send("prepare-output")).output.clipboardText,
        fixture.updatedOutput,
      );
      const original = await send("open", { content, name: fixture.id });
      assert.equal(original.form.fields[0].value, initial.id);
      assert.equal(original.form.fields[1].value, null);
    }
  });
}

for (const fixture of [
  {
    id: "dispatch-seal",
    name: "Dispatch seal",
    field: "sealed",
    reference: "000149",
    off: "Reference 000149\nSeal: Seal pending\nRelease: Hold for sealing.",
    on: "Reference 000149\nSeal: Seal applied\nRelease: Ready for dispatch.",
  },
  {
    id: "dispatch-alert",
    name: "Dispatch alert",
    field: "alerts",
    reference: "000152",
    off: "Reference 000152\nAlerts: Quiet mode\nHandoff: Log dispatch locally.",
    on: "Reference 000152\nAlerts: Dispatch alerts enabled\nHandoff: Notify the next shift.",
  },
]) {
  test(`both native bridges preserve both states and saved output for ${fixture.name}`, async () => {
    const { content: shelf } = prepareDesktopLibraryMigration(library);
    const { content } = openDesktopLibraryTemplate(shelf, fixture.id);
    for (const [createBridge, mac] of [
      [createWindowsBridge, false],
      [createMacBridge, true],
    ] as const) {
      const bridge = createBridge();
      const send = async (
        action: string,
        fields: Record<string, unknown> = {},
      ) => JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
      const edit = (field: string, value: string | null) =>
        send("edit", mac ? { field, value } : { values: [[field, value]] });
      const open = (content: string) =>
        send("open", { content, name: fixture.name });
      const opened = await open(content);
      const field = opened.form.fields[0];
      assert.equal(field.id, fixture.field);
      assert.equal(field.kind, "boolean");
      assert.equal(field.value, "false");
      assert.equal(mac ? field.booleanDefault : field.defaultValue, "false");
      assert.equal(field.needsValue, false);
      assert.equal((await edit("reference", fixture.reference)).changed, true);
      assert.equal(
        (await send("prepare-output")).output.clipboardText,
        fixture.off,
      );
      assert.ok((await edit(fixture.field, "yes")).error);
      for (const [state, expected] of [
        ["true", fixture.on],
        ["false", fixture.off],
        ["true", fixture.on],
      ]) {
        assert.equal(
          (await edit(fixture.field, state)).form.fields[0].value,
          state,
        );
        assert.equal(
          (await send("prepare-output")).output.clipboardText,
          expected,
        );
      }
      const saved = await send("save");
      assert.equal(
        parseSource(saved.content).responses.get(fixture.field),
        "true",
      );
      assert.equal((await edit(fixture.field, null)).changed, true);
      assert.ok((await send("prepare-output")).error);
      const restored = await open(saved.content);
      assert.equal(restored.form.fields[0].value, "true");
      assert.equal(
        (await send("prepare-output")).output.clipboardText,
        fixture.on,
      );
      const original = await open(content);
      assert.equal(original.form.fields[0].value, "false");
      assert.equal(original.form.fields[1].value, null);
    }
  });
}

test("both native bridges block invalid migrated numbers and reopen a valid saved copy", async () => {
  const { content: shelf } = prepareDesktopLibraryMigration(library);
  const id = "dispatch-weight";
  const expected = "Reference 000153\nWeight: 0012.50 kg\nAllowance: 0.50 kg";
  for (const [createBridge, mac] of [
    [createWindowsBridge, false],
    [createMacBridge, true],
  ] as const) {
    const bridge = createBridge();
    const send = async (action: string, fields: Record<string, unknown> = {}) =>
      JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
    const edit = (field: string, value: string) =>
      send("edit", mac ? { field, value } : { values: [[field, value]] });
    const { content } = await send("desktop-library-template", {
      content: shelf,
      id,
    });
    const open = (content: string) => send("open", { content, name: id });
    const { form } = await open(content);
    const [weight, allowance] = form.fields;
    assert.equal(weight.id, "weight");
    assert.equal(weight.kind, "number");
    assert.equal(weight.value, null);
    assert.equal(weight.needsValue, true);
    assert.equal(allowance.id, "allowance");
    assert.equal(allowance.kind, "number");
    assert.equal(allowance.optional, true);
    assert.equal(allowance.value, "0.50");
    assert.equal((await edit("reference", "000153")).changed, true);
    assert.ok((await send("prepare-output")).error);
    for (const input of ["12kg", "1e309"]) {
      assert.ok((await edit("weight", input)).error);
      assert.ok((await send("prepare-output")).error);
    }
    assert.equal((await edit("weight", "0012.50")).changed, true);
    assert.equal((await send("prepare-output")).output.clipboardText, expected);

    const saved = await send("save");
    assert.equal(parseSource(saved.content).responses.get("weight"), "0012.50");
    const reopened = await open(saved.content);
    assert.equal(reopened.form.fields[0].value, "0012.50");
    assert.equal((await send("prepare-output")).output.clipboardText, expected);
    const fresh = await open(content);
    assert.deepEqual(
      fresh.form.fields.map(({ value }: { value: string | null }) => value),
      [null, "0.50", null],
    );
  }
});

test("both native bridges preserve typed conditional fields through Save Copy", async () => {
  for (const [createBridge, mac] of [
    [createWindowsBridge, false],
    [createMacBridge, true],
  ] as const) {
    const bridge = createBridge();
    const send = async (action: string, fields: Record<string, unknown> = {}) =>
      JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
    const edit = (field: string, value: string) =>
      send("edit", mac ? { field, value } : { values: [[field, value]] });
    const { desktop, on, off } = typedDispatch;
    const { content: shelf, migration } = await send(
      "desktop-library-prepare",
      {
        content: typedDispatch.library,
      },
    );
    assert.equal(migration.skipped, 2);
    const { content } = await send("desktop-library-template", {
      content: shelf,
      id: desktop.id,
    });
    const open = (content: string) =>
      send("open", { content, name: desktop.id });
    const { form } = await open(content);
    assert.deepEqual(
      form.fields.map(({ id, kind }: { id: string; kind: string }) => [
        id,
        kind,
      ]),
      [
        ["route", "dropdown"],
        ["notify", "boolean"],
        ["inspection", "date"],
        ["parcel", "text"],
        ["notes", "textarea"],
      ],
    );
    const output = () => send("prepare-output");
    assert.equal((await output()).output.clipboardText, off);
    assert.ok((await edit("inspection", "2027-02-29")).error);

    const rail = await edit("route", "rail");
    const weight = rail.form.fields[1];
    assert.equal(weight.id, "weight");
    assert.equal(weight.kind, "number");
    assert.equal(weight.value, null);
    assert.equal(weight.needsValue, true);
    assert.equal(rail.form.fields[2].value, "0.50");
    assert.ok((await output()).error);
    assert.ok((await edit("weight", "12kg")).error);
    assert.ok((await edit("weight", "1e309")).error);
    assert.equal((await edit("weight", "0012.50")).changed, true);
    const notified = await edit("notify", "true");
    const contact = notified.form.fields[4];
    assert.equal(contact.id, "contact");
    assert.equal(contact.kind, "email");
    assert.equal(contact.needsValue, true);
    assert.equal(
      notified.form.fields.some(
        ({ id }: { id: string }) => id === "inspection",
      ),
      false,
    );
    assert.ok((await output()).error);
    assert.ok((await edit("contact", "invalid")).error);
    assert.equal((await edit("contact", "rail@example.test")).changed, true);
    assert.equal((await output()).output.clipboardText, on);

    assert.equal((await edit("route", "road")).changed, true);
    assert.equal((await edit("notify", "false")).changed, true);
    assert.equal((await output()).output.clipboardText, off);
    const saved = await send("save");
    const { responses } = parseSource(saved.content);
    assert.equal(responses.get("weight"), "0012.50");
    assert.equal(responses.get("contact"), "rail@example.test");
    await open(saved.content);
    assert.equal((await output()).output.clipboardText, off);
    assert.equal((await edit("route", "rail")).changed, true);
    assert.equal((await edit("notify", "true")).changed, true);
    assert.equal((await output()).output.clipboardText, on);
  }
});

test("both native bridges copy and export verified email drafts and reopen saved form copies", async () => {
  const { content: shelf } = prepareDesktopLibraryMigration(library);
  const dispatchText =
    "To: dispatch@example.test\nCc: audit@example.test\nSubject: Dispatch 000042\n\nYour package 000042 has shipped.\nUse the north entrance.";
  const dockText =
    "Bcc: archive@example.test\nTo: warehouse@example.test\n\nBay 4 is ready.\nUse the north entrance.";
  for (const [createBridge, mac] of [
    [createWindowsBridge, false],
    [createMacBridge, true],
  ] as const) {
    const bridge = createBridge();
    const send = async (action: string, fields: Record<string, unknown> = {}) =>
      JSON.parse(await bridge(JSON.stringify({ action, ...fields })));
    const edit = (field: string, value: string) =>
      send("edit", mac ? { field, value } : { values: [[field, value]] });
    const openDraft = async (id: string) => {
      const { content } = await send("desktop-library-template", {
        id,
        content: shelf,
      });
      return send("open", { content, name: id });
    };
    const dispatch = await openDraft("dispatch-email");
    assert.deepEqual(
      dispatch.form.fields.map(({ id }: { id: string }) => id),
      ["reference"],
    );
    assert.equal((await edit("reference", "000042")).changed, true);
    assert.ok((await send("prepare-output")).error);
    assert.equal(
      (await send("verify", { field: "reference", value: "000042" })).matched,
      true,
    );
    const { output } = await send("prepare-output");
    assert.deepEqual(
      output.sections.map(({ id }: { id: string }) => id),
      ["to", "cc", "subject", "body"],
    );
    assert.equal(output.clipboardText, dispatchText);
    assert.equal(output.textFile.text, dispatchText);
    assert.equal(output.iphoneFile.text, dispatchText);
    const { content: saved } = await send("save");

    const dock = await openDraft("dock-email");
    assert.deepEqual(
      dock.form.fields.map(({ id }: { id: string }) => id),
      ["bay"],
    );
    assert.equal((await edit("bay", "4")).changed, true);
    const { output: dockOutput } = await send("prepare-output");
    assert.deepEqual(
      dockOutput.sections.map(({ id }: { id: string }) => id),
      ["bcc", "to", "body"],
    );
    assert.equal(dockOutput.clipboardText, dockText);

    await send("open", { content: saved, name: "Saved email form" });
    assert.equal(
      (await send("prepare-output")).output.clipboardText,
      dispatchText,
    );
  }
});
