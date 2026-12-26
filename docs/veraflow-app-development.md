# Develop a VeraFlow App

A VeraFlow App packages blank form templates, Record definitions, Workspaces, and local output Actions in one UTF-8 JSON file. The managed macOS launcher uses an optional experience definition to give the App its own Home, navigation, and artwork. The portable App and Record formats also work with the VeraFlow CLI.

| File    | Purpose                                                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.vfa`  | VeraFlow App package. VeraFlow for Mac also opens earlier `.veraflowapp` packages.                                                                            |
| `.vft`  | Standalone VeraFlow template source. Earlier `.vf` and `.veraflow` form files remain readable. A package embeds the source text in its template entries.      |
| `.json` | Portable App Record exported from a particular App revision.                                                                                                  |
| `.vfsp` | Reusable source extraction profile. Import it through the source extraction tools. [Source profiles](veraflow-language-reference.md#reusable-source-profiles) |

Use fictional data while authoring and rehearsing an App. Keep the blank App package in source control and working Record exports in private storage.

## Build a fictional dispatch App

The example uses one shipment Record definition in two Workspaces. Outbound dispatch prepares an instruction. Front desk opens the same saved Record and prepares a handoff after its checklist box is checked.

From the repository root, install the CLI dependencies and create a new working directory.

```sh
npm ci
mkdir -p scratch/app-guide
```

Save the following text as `scratch/app-guide/dispatch.vft`. The header declares stable field IDs. A dropdown stores its option ID and prints its label. The conditional block includes the tracking number only for priority shipments. The reference variable uses the full managed Record reference when available.

```text
--- veraflow 2
{
  "title": "Dispatch",
  "workflow": "form",
  "fields": {
    "recipient": { "type": "text", "label": "Recipient" },
    "route": {
      "type": "dropdown",
      "label": "Route",
      "default": "standard",
      "options": [
        { "id": "standard", "label": "Standard" },
        { "id": "priority", "label": "Priority" }
      ]
    },
    "tracking": { "type": "text", "label": "Tracking number", "optional": true },
    "packed": { "type": "boolean", "label": "Shipment checked", "default": false },
    "carrierRef": { "type": "text", "label": "Carrier reference", "optional": true }
  }
}
---
{{#output dispatch "Dispatch instruction"}}
Dispatch {{recipient}} by {{route}}.
{{#when route=priority}}
Tracking {{tracking}}
{{/when}}
{{#when carrierRef is not blank}}
Carrier reference {{carrierRef}}
{{/when}}
{{/output}}

{{#output handoff "Front desk handoff"}}
Shipment for {{recipient}} is checked.
{{@record_reference}}
{{/output}}
```

Run the following generator to embed the template. The top-level Workspace entries define which Actions each Workspace can use. The experience entries define the layout and navigate between Workspaces by ID.

```sh
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs";

const folder = "scratch/app-guide";
const source = readFileSync(`${folder}/dispatch.vft`, "utf8");

const app = {
  format: "veraflow-app",
  version: 1,
  id: "example.dispatch-guide",
  release: "1.0.0",
  recordReference: { prefix: "DSP", minimumWidth: 6 },
  templates: [{ id: "dispatch-form", source }],
  records: [{ id: "shipment", template: "dispatch-form" }],
  actions: [
    {
      id: "prepare-dispatch",
      record: "shipment",
      output: "dispatch",
      effect: "local",
      kind: "render",
    },
    {
      id: "prepare-handoff",
      record: "shipment",
      output: "handoff",
      effect: "local",
      kind: "render",
      requires: ["recipient"],
      requiresChecked: ["packed"],
    },
  ],
  workspaces: [
    { id: "outbound", label: "Outbound dispatch", record: "shipment", actions: ["prepare-dispatch"] },
    { id: "front-desk", label: "Front desk", record: "shipment", actions: ["prepare-handoff"] },
  ],
  experience: {
    name: "Dispatch Workshop",
    summary: "Fictional shipments for App development.",
    icon: "shippingbox",
    home: {
      id: "home",
      title: "Dispatch Workshop",
      summary: "Create a shipment or review the saved queue.",
      cards: [
        { id: "new", title: "New shipment", summary: "Prepare a dispatch instruction.", icon: "plus", kind: "create", workspace: "outbound" },
        { id: "queue", title: "Shipment queue", summary: "Review saved shipments.", icon: "tray", kind: "browse", workspace: "front-desk" },
      ],
    },
    workspaces: [
      {
        id: "outbound",
        icon: "truck.box",
        summary: "Capture the recipient and routing details.",
        titleField: "carrierRef",
        subtitleField: "recipient",
        libraryDefaults: ["route"],
        sections: [
          { id: "shipment", title: "Shipment", fields: ["recipient", "route", "tracking", "carrierRef"] },
        ],
        links: [
          { id: "open-handoff", title: "Open handoff", icon: "tray", workspace: "front-desk" },
        ],
      },
      {
        id: "front-desk",
        icon: "tray",
        summary: "Check the shipment before preparing a handoff.",
        subtitleField: "recipient",
        sections: [
          { id: "checklist", title: "Checklist", fields: ["recipient", "packed"] },
        ],
        links: [
          { id: "open-dispatch", title: "Open dispatch", icon: "truck.box", workspace: "outbound" },
        ],
      },
    ],
  },
};

writeFileSync(`${folder}/Dispatch Workshop.vfa`, JSON.stringify(app, null, 2) + "\n", { flag: "wx" });
JS

scripts/veraflow app-validate "scratch/app-guide/Dispatch Workshop.vfa"
```

Open `Dispatch Workshop.vfa` with **Open App Package…** in VeraFlow for Mac. Start **New shipment**, enter a fictional recipient, and switch the route to **Priority**. Check that the tracking field becomes available. Open **Front desk** through the link on the same Record. Prepare the handoff after marking **Shipment checked**.

To exercise the portable workflow, create a flat input file and run the CLI.

```sh
cat > scratch/app-guide/fictional-values.json <<'JSON'
{
  "recipient": "Ari Example",
  "route": "priority",
  "tracking": "DEMO-0084",
  "packed": "true"
}
JSON

app="scratch/app-guide/Dispatch Workshop.vfa"
record="scratch/app-guide/fictional-record.json"
scripts/veraflow app-create-record "$app" outbound \
  --record scratch/app-guide/fictional-values.json --output "$record"
scripts/veraflow app-action "$app" outbound prepare-dispatch --record "$record"
scripts/veraflow app-action "$app" front-desk prepare-handoff --record "$record"
```

The CLI refers to Workspace and Action IDs. It renders the selected output to standard output unless you pass `--output`. The CLI creates a portable Record with a UUID. The managed Mac library allocates the human-facing sequence when it creates a numbered Record. To exercise numbered output in the CLI, export a numbered Record from the App and pass that file to `app-action`.

## Package reference

The package envelope uses strict JSON and admits up to 4 MiB. `version` describes the package format. `release` is the App's three-part release string. App, template, definition, Workspace, and Action IDs begin with a lowercase ASCII letter and may contain lowercase letters, digits, dots, hyphens, and underscores. Keep identity keys stable across releases. The other references use the IDs defined by their specific format, such as field IDs in template source.

| Top-level key     | Shape and purpose                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`          | Required literal `veraflow-app`.                                                                                                                                       |
| `version`         | Required integer `1`.                                                                                                                                                  |
| `id`              | Required persistent App ID, such as `example.dispatch-guide`.                                                                                                          |
| `release`         | Required numeric version string, such as `1.0.0`.                                                                                                                      |
| `templates`       | Required array of `{ id, source }`. Embed a blank template with `workflow: "form"`. Remove saved responses, verification, and Record history from the embedded source. |
| `records`         | Required array of `{ id, template }`. Each entry defines a kind of working Record and references one template.                                                         |
| `actions`         | Required array of `{ id, record, output, effect, kind, requires?, requiresChecked? }`. The output must exist on the linked Record template.                            |
| `workspaces`      | Required array of `{ id, label, record, actions }`. Assign at least one Action for the same Record definition.                                                         |
| `recordReference` | Optional `{ prefix, minimumWidth }` for references managed by the Mac library.                                                                                         |
| `experience`      | Required for installation in the managed Mac launcher. Optional for portable App validation and CLI workflows.                                                         |

The required arrays each contain 1–128 entries with unique IDs. App Actions use `effect: "local"` and `kind: "render"`. `requires` lists fields whose values must be filled before the Action runs. `requiresChecked` lists Boolean controls whose value must be true. When multiple Actions in one Workspace share an output, give them the same requirements so native output selection remains unambiguous. Use [the language reference](veraflow-language-reference.md) for field syntax, named outputs, and conditions.

### Managed experience

| Location                  | Keys                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `experience`              | `name`, `summary`, `icon`, optional `iconPNG`, `home`, `workspaces`                                                                  |
| `experience.home`         | `id`, `title`, `summary`, `cards`                                                                                                    |
| Each Home card            | `id`, `title`, `summary`, `icon`, `kind`, `workspace`                                                                                |
| Each experience Workspace | `id`, `icon`, `summary`, optional `titleField`, `subtitleField`, `libraryDefaults`, and `ticketProfile`, plus `sections` and `links` |
| Each section              | `id`, `title`, optional `summary`, and an ordered `fields` array                                                                     |
| Each Workspace link       | `id`, `title`, `icon`, `workspace`                                                                                                   |

Set a card's `kind` to `create` to begin a Record or `browse` to open the Workspace list. Supply a layout for each Workspace reachable from a card or link, using the same Workspace ID in both places. Use SF Symbols names such as `shippingbox` for App, Workspace, card, and link icons. Workspace sections reference fields in the Workspace's template. The engine resolves which fields are visible for the current values.

Use `titleField` for an identifier operators already use, such as a carrier or ticket reference. VeraFlow can show the generated reference as the title while that field is blank. Set `subtitleField` to something descriptive, such as the recipient. The Record keeps its VeraFlow reference when the external identifier becomes available.

`libraryDefaults` accepts a list of eligible field IDs. A field must be a dropdown with options or an optional single-line text field. Use **Library Defaults…** in VeraFlow to set the values for that Workspace. The Mac App applies them in list order when the fields are visible. An edit that reveals a blank field can also apply its configured default. Put a dropdown that controls visibility before the fields it reveals. Individual Records can override the defaults. Set dropdown defaults to an option ID and keep those IDs stable when editing friendly labels.

### App artwork

`experience.iconPNG` accepts the base64 contents of a PNG. Use a square image for the best fit. Keep the image within 512 × 512 pixels and 96 KiB of binary data. Use standard base64 without a data URL prefix or line breaks. If the package supplies artwork, the managed Mac launcher, sidebar, and Home can display it. The running Mac client uses the active App’s artwork in the Dock and restores the VeraFlow icon in the launcher and Forms & Files. Keep a valid `experience.icon` for the symbol fallback.

Add the following before writing the package if you have approved artwork.

```js
app.experience.iconPNG = readFileSync(`${folder}/app-icon.png`).toString(
  "base64",
);
```

The installed file associations use VeraFlow document artwork. A writable `.vfa` with custom App artwork can receive the matching Finder icon when imported. Keep the base64 PNG in the package so artwork also travels with the package content.

## Record identity, portability, and updates

A portable Record is a `veraflow-app-record` version 1 JSON envelope. It contains a Record UUID in `id`, the App ID in `app`, the exact App revision digest in `appRevision`, the Record definition ID in `definition`, and a prefilled template source string in `form`. It can also include `reference`. Workspaces that use the same `record` definition can open the same Record. Use **Export Record…** and **Import Record…** to move Records between libraries with a matching App revision.

Opt in to a reference by setting `recordReference`. The prefix begins with an uppercase ASCII letter and uses uppercase letters and digits. `minimumWidth` accepts 1–12. New namespaced references use at least six sequence digits. A reference such as `DSP-7K3X9P2W-000001` combines the prefix, a library namespace, and a sequence. VeraFlow can shorten it in a list when the short form is unambiguous. The exact reference travels with exports. Keep it separate from the external ID stored in a field and from the Record UUID. Reserving a reference and then abandoning a blank draft can leave a sequence gap.

For a compatible package update, keep the App ID, Record definitions, template bindings, and Workspace IDs used by existing Records. Increment the release when shipping a new package. VeraFlow computes the revision from the validated package, so a change to its experience or artwork can change the revision. A renamed file with identical contents preserves it.

Keep these rules in mind when designing an update.

- Presentation changes and new layout metadata can accompany an unchanged template.
- Preserve existing output IDs, labels, order, and default output. A compatible template update can append or add named outputs without altering existing definitions. It can also add optional fields and incorporate those new fields into existing output text.
- Keep existing field IDs, types, options, defaults, and verification behavior. The compatibility check permits loosening an existing field to optional as part of a compatible extension.
- Template defaults introduced in a new release are for new Records. The migration preserves earlier Records' answers and leaves newly added fields blank there.
- Once reference numbering is configured, keep its prefix and width. An App can adopt numbering for existing unnumbered Records when the rest of its update is compatible.
- Install the replacement package in the existing library and test opening, editing, exporting, and reopening an earlier Record. VeraFlow checks migration before committing the update. Exports already outside that library retain their original revision, so keep the matching older package for those files.

## Fictional Chrome Native Messaging profile

The Native Messaging fixture can read a Sales Model from a fictional browser ticket and return it as a candidate for the original App Record. Add `ticketProfile` to one experience Workspace to expose the fixture controls on a bridge-enabled Mac build. The normal App can use the same form and routing fields without declaring a fixture profile.

| Profile key       | Meaning                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `target`          | Use the fixture ID `fixture-native-ticket-v1`.                                                                                 |
| `serialField`     | The template field containing the serial that binds the case to Chrome.                                                        |
| `salesModelField` | The template field that receives the confirmed Sales Model. Use a different field from the serial.                             |
| `serials`         | A nonempty list of up to 24 allowed fictional serial strings.                                                                  |
| `writes`          | An array of mappings into the [ticket exchange fields](../src/core/ticket-contract.ts). Use each destination key at most once. |

Each write has a destination `key` and exactly one value source, `field` or `constant`. A field mapping can declare `labels` to convert a saved value ID to the exact browser label. It can provide a literal `fallback` for a missing field, or set `required: true` to block an incomplete draft. Use `when: { "field": "route", "equals": "priority" }` to include a mapping only for that case. Pair `serviceType` and `serviceMode` when using those exchange keys. Keep the profile synchronized with the fixture's labels.

The Mac App starts the bundled broker and maintains a private control channel. Chrome's extension reaches the broker through the registered Native Messaging host. The operator pairs the isolated Chrome profile, offers a case, reviews that draft in Chrome, and clicks **Apply to Ticket** in the fixture. The broker binds the offer to the selected document and the draft's fixture target, Record ID, request, and serial. The Mac client shows readback for review and persists the Sales Model only after confirmation. Ticket submission remains a separate manual action. [Fixture rehearsal and packaging](../integrations/browser-ticket/SWIFT-ACCEPTANCE.md)

## Verify and distribute

1. Run `scripts/veraflow app-validate path/to/Your.vfa` from the repository root. Check the App ID, release, revision, and expected Workspace bindings.
2. Run `app-create-record` and `app-action` with fictional input for every Action. Include missing required values and unchecked Boolean gates. Check that a Record with the wrong package revision or definition is rejected.
3. On macOS with Node.js 24 and a supported Xcode CLI toolchain, run `./apps/macos/test.sh` and `./apps/macos/build.sh`. Open the resulting preview, import the App, and check Home, icons, library defaults, conditional fields, navigation, search by reference, and Record export and import. [macOS build and verification](../apps/macos/README.md)
4. If developing the fictional Chrome exchange, build with `VERAFLOW_BUILD_TICKET_BRIDGE=1 ./apps/macos/build.sh` using the Rust toolchain. Package the matching test fixture with `node integrations/browser-ticket/package-swift-fixture.mjs /path/to/kit/Chrome`. Use the dedicated Chrome profile and test both routes, one serial lookup on each Apply, the model returned to each original Record, withdrawal, and zero submissions.
5. Distribute the blank `.vfa`, its release notes, and any fictional Record examples as separate files. Check a compatible update against retained Records before shipping it.
