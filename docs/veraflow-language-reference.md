# VeraFlow Language Reference

English · [简体中文](veraflow-language-reference.zh-CN.md)

This reference describes the implemented VeraFlow source language for UTF-8 `.veraflow` and `.vf` files, including plain templates and version 2 source files. It follows the current implementation and will evolve with future releases. Source-language versions are independent of application releases and record exchange formats. Check the reference for your installed release to confirm which features it supports.

Double-click a UTF-8 `.veraflow` or `.vf` file to launch VeraFlow and start a session. Install the desktop bundle first. If your system already uses another app for that extension, choose VeraFlow once in **Open With** and set it as the default if desired. You can also select **Open file…** on the **Recently opened forms** page.

When closing a filled form, choose **Save to recent forms** to reopen its editable responses later from the launcher, tray, or menu bar. VeraFlow keeps up to 12 saved sessions locally, including separate records from the same template. Resaving a resumed session updates its entry. **Close without saving** discards the current changes. **Clear recent forms** removes these local copies. Responses are stored in plain text in `recent-sessions.json` in the app data directory.

**Settings → Legacy template library → Templates → Import template file** creates a library copy for editing. This picker also accepts `.txt`. **Export .veraflow** saves the definition. Responses stay separate.

Open a CSV from Finder or File Explorer with **Open With → VeraFlow**, or use **Open file…** on the launcher. Use the first row for column names. Search all columns or enter a data row number. Use Previous and Next to browse groups of rows. The preview shows the selected row’s columns before you open it in a custom form or use it to fill another form. Use **Verify field** for any imported value that needs checking. CSV columns match template fields by exact name. Values stay in the session unless you explicitly save them.

A header-free file uses the [plain brace rules](portable-templates.md#plain-text) and produces one Body section. Field names are case-sensitive; surrounding whitespace in a placeholder is ignored. Repeated references use the same value, and inserted values are never parsed again. Write `\{{` for literal opening braces and `\\` for a literal backslash:

```text
Hello {{name}},
```

## Advanced source

Start with the exact first line `--- veraflow 2`, followed by a JSON5 object and a line containing only `---`. Use LF or CRLF header lines. This is a source-language version, separate from the JSON exchange envelope version. An unsupported explicit version yields an error.

Headers accept strict JSON and JSON5. Use comments, trailing commas, single quotes, and identifier keys. Quote field IDs that contain spaces or punctuation. Duplicate keys, including keys that decode to the same name, and non-finite numbers are errors. The parser accepts up to 64 levels of metadata. Unknown header and field properties are errors. A source file supports up to 1,048,576 UTF-16 code units (no null characters), 1,000 fields, and 100 sections across all outputs. The template body keeps its existing syntax. Record exports and JSON archives use strict JSON; incoming flat records can also use JSON5.

Existing source files keep their original text when a definition export needs no changes. Generated prefilled copies and exports that rewrite the header use strict JSON, without source-header comments. JSON5-authored files require an implementation with JSON5 header support. Converting a header to JSON can help older readers if they support all the features the file uses.

Set the optional top-level `"workflow"` property to `"form"` (the default), `"csv"` for [linked CSV](#linked-csv), or `"append"` for [Append row](#append-row). Older files with `"workflow": "scanner"` open as forms with the app’s existing verification preference unless they declare a default. This property controls how VeraFlow obtains input. Renderers that already have values can ignore it.

```text
--- veraflow 2
{"title": "Customer greeting", "workflow": "form"}
---
Hello {{name}},
```

Set `title` to a readable name for the session and Recent list. It takes up to 250 characters on one line. Files without a title use the filename. When a template fails to open, the notice identifies the invalid setting or reports a source line for malformed JSON and block tags.

Add an optional `"instructions"` string to show guidance below the form title. Use `\n` for a line break. Instructions are displayed as plain text and stay out of the rendered output.

```json
{
  "instructions": "Confirm the recipient before copying.\nUse the tracking number exactly as shown."
}
```

Declare fields under `fields`. Declarations emit no text. Field names are case-sensitive and can contain spaces, Unicode, and punctuation. For names with braces or other characters that would be interpreted as syntax, use a JSON-quoted reference such as `{{"Location {code}"}}`. Conditions accept quoted field names too, as in `{{when "Location {code}" is not blank: 'Ready'}}`. Undeclared references are inferred as text fields.

| Field property    | Meaning                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`            | `boolean`, `text`, `textarea`, `email`, `date`, `number`, `radio`, or `dropdown`                                                                                                      |
| `label`           | Optional display label in the form. Accepts Unicode and punctuation                                                                                                                   |
| `instructions`    | Optional plain-text guidance shown directly below the field. Use `\n` for a line break. This text stays out of the output.                                                            |
| `multiline`       | Text only. Defaults to `false` for `text` and `true` for `textarea`                                                                                                                   |
| `allowBlankLines` | Text only. Defaults to `true` for multiline fields. Set to `false` to remove empty or whitespace-only lines automatically                                                             |
| `aliases`         | Optional list of alternative labels for [labeled-text extraction](#bulk-extraction-and-candidate-files)                                                                               |
| `verify`          | Optional Boolean override of the form verification default                                                                                                                            |
| `optional`        | Boolean flag. An unset optional field contributes empty text                                                                                                                          |
| `default`         | JSON Boolean for a Boolean field. Other field defaults are strings. A selection default is its option ID                                                                              |
| `options`         | Radio/dropdown only. Array of objects with a unique string `id`, string `label`, and optional string `output`. A direct reference emits the selected option's `output` or its `label` |

Boolean fields accept `true` and `false` as values, represented as the strings `true` and `false` in CSV and VeraFlow's value-map API. They have no implicit default. Selections require 1–100 options and default to their first option when the header supplies no default. Option IDs, like output, section, and action IDs, use ASCII letters, digits, underscores, or hyphens. Typed fields reuse the portable format checks. A present blank optional text value can pass a blank test.

Labels are literal text. Keep the field ID in placeholders, conditions, and CSV headers. An inferred field uses a single-line editor initially. Declare the field to enforce its line rules for captured, pasted, or imported values as well. With `allowBlankLines: false`, VeraFlow strips blank lines from defaults, saved responses, CSV values, and text accepted in the form. This includes leading and trailing blank lines. A form editor cleans up the visible text when you leave the field. VeraFlow applies the same cleanup when comparing original text. Single-line fields still reject line breaks.

Set `"verify-by-default": true` to require checks for populated fields used by the selected output. New forms default to `false`. Set a field's `"verify"` to `true` or `false` to override the form setting. You can still verify a field manually when a check is optional. Editing a checked value clears its verification.

```json
{
  "verify-by-default": true,
  "fields": {
    "Reference": { "type": "text", "instructions": "Include the VF- prefix." },
    "Notes": { "type": "textarea", "optional": true, "verify": false }
  }
}
```

**Needs attention** links to missing values and required checks. **Alt+Shift+N** (**Option+Shift+N** on macOS) moves to the next item. Unfilled optional fields start under **Optional details**.

Use `default` for reusable values. Save case-specific responses in a prefilled copy or supply them from a CSV row.

```text
--- veraflow 2
{
  "fields": {
    "ticket_id": {"type": "text", "label": "Ticket #"},
    "address": {
      "type": "text",
      "label": "Ship to · full address",
      "multiline": true,
      "allowBlankLines": false
    },
    "country": {"type": "text", "label": "Country", "default": "United States"}
  }
}
---
Ticket {{ticket_id}}
{{address}}
{{country}}
```

### Text verification comparison

An optional `comparison` object in the header supplies the form's text verification rules. Include `mode` (`exact` or `whitespace`) and the Boolean settings `caseSensitive`, `unicode`, `punctuation`, and `collapseLines`. Imported forms carry over the Desktop policy through **Save Copy**. Forms without the object use the client's existing default. Choice fields verify by option ID.

With `mode: "exact"`, spacing stays significant. Line endings normalize to LF. Enable `unicode` to compare canonically equivalent Unicode text, disable `caseSensitive` to ignore case, or enable `punctuation` to ignore punctuation. The `collapseLines` setting applies in whitespace mode.

### Conditions

Use `{{when condition: 'text' else: 'other text'}}` for a phrase within a line. Either single or double ASCII quotes can enclose a branch. Placeholders inside a branch are expanded only when that branch is selected. Spaces and line breaks outside the quotes, inside the statement, are formatting. Put `\n` inside a string when the output needs a line break. Omit `else` to emit nothing when the condition is false.

```text
Hello{{when Name is not blank:
  ' {{Name}}'
}}, your order is ready.

{{when doa: '"Joe Sample" <joe.sample@example.com>'
  else: 'dispatch@example.com'}}
```

Only a declared Boolean can be used as a bare condition. Quote a field name with double quotes if it contains characters other than ASCII letters, digits, underscores, or hyphens. Use `route=review` to match a stable option ID. Use `Name is blank` or `Name is not blank` to test missing, empty, or whitespace-only text. Strings support JSON escapes, plus `\'` inside single quotes. In a quoted branch, write `\\{{field}}` to display the placeholder literally. Values inserted by a placeholder stay literal even if they contain template markers. The metadata header uses JSON5 rules; the quoted operands and branches in the body use their own escape rules.

Use block tags when a branch spans multiple output lines. Put each `{{#when …}}`, `{{else}}`, and `{{/when}}` on a line of its own. VeraFlow consumes the tag lines and preserves the line breaks in the selected branch.

```text
{{#when attn is not blank}}
Attn: {{attn}}
{{/when}}
```

Use `{{when Route equals "Express": 'Priority'}}` to compare the whole field and `{{when Address contains 'Suite': 'Check access'}}` to find a substring. Both comparisons are case-sensitive and use the raw value, including an option ID when comparing a choice. A missing value fails either comparison. An explicitly empty value matches `equals ""`. These operators also work in block tags and `else if`.

The form preserves the declaration order of fields in the header. Inferred fields follow the declared fields, with inferred condition drivers first. Condition-driving choices with up to five options use radio buttons. When verification is required, choose the value again to compare it. Legacy template archives have a separate directive grammar.

### Comments and loops

In an advanced source file, use `{{! This note is for template authors }}`. An inline comment emits nothing. A line containing only a comment and optional whitespace is removed with its line break. Comments end at the first `}}` and stay on one line. The metadata header supports JSON5 comments; body comments use the syntax above.

Use a loop for a fixed list or a numbered sequence. Put both tags on their own lines.

```text
{{#for task in ["Check label", "Confirm destination"]}}
- {{task}}
{{/for}}
{{#for n in range(1, 4)}}
Copy {{n}}
{{/for}}
```

Lists accept JSON strings, numbers, and Booleans and preserve their order. Ranges use an exclusive end. `range(7)` gives 0 through 6, and `range(1, 8)` gives 1 through 7. A loop name is local to its body, so it does not create a form field. It can be used in a condition inside the loop. Each loop has up to 100 items. Ranges must ascend (an empty range is allowed) and use safe integers. Loop variable names start with an ASCII letter or underscore and may also contain digits and hyphens. Conditional and loop blocks can nest up to 16 levels; total expansion is limited to 250,000 operations. Loops repeat text within a section.

### Built-in variables

Built-ins begin with `@`. In an advanced template, use `{{@date "%Y-%m-%d"}}` for a date or `{{@timestamp}}` for an ISO 8601 timestamp. These use UTC by default and stay fixed while a form session is open. Add `local` after a date format to use the device’s local time zone. The date format supports `%Y`, `%m`, `%d`, `%H`, `%M`, `%S`, `%z` (numeric time zone offset), and `%%` (a literal percent). Open a new session to use a new timestamp. A renderer supplying its own context can use a fixed timestamp to reproduce the result.

- `{{@template}}` gives the template name and `{{@output}}` the selected output label.
- In linked CSV mode, `{{@row}}` starts at 1 for the first data row, `{{@rows}}` counts all data rows, and `{{@csv_file}}` gives the template's relative CSV path. These variables are empty outside linked CSV mode.
- Built-ins also work in filename patterns and the CSV row label. Row labels use each entry's own row number.

Try the [dispatch note example](../examples/source/dispatch-note.veraflow).

### Snippet collections

A snippet collection is an advanced `.veraflow` file with a title and one or more action blocks. Each block has a stable ID and a quoted button label. Clicking the button renders the body and copies the result to the clipboard.

```text
--- veraflow 2
{"title": "Quick snippets"}
---
{{#action timestamp "Copy timestamp"}}
{{@date "%Y-%m-%d %H:%M:%S %z" local}}
{{/action}}

{{#action greeting "Copy greeting"}}
{{! Select the name in another app before clicking this button. }}
Hi {{@selection}}
{{/action}}
```

Use distinct IDs. Put the opening and closing tags on their own lines. The body supports literal text, comments, and the built-in variables. Snippets have no form fields. Date variables use the time of the click. Add `local` for the device's local time zone. The default is UTC, and `%z` prints a numeric offset such as `+0000`.

A snippet collection, a form from a file, and a custom form can stay open together. Use **Home** to start a different kind of task and the **Open sessions** bar to switch back. Each keeps its own working state. Opening another task of a kind already in use asks before replacing it. Save filled forms to the recent forms list if you need them after quitting.

For selection snippets, select text in another app first. VeraFlow captures the selection on the desktop, so the same OS permissions apply.

- `{{@selection}}` uses selected text and offers manual input if capture fails.
- `{{@clipboard}}` reads plain text from the clipboard when the button is clicked.
- `{{@selection-or-clipboard}}` tries the selection first. If capture fails, **Use clipboard** explicitly reads the current clipboard. You can also enter text manually or cancel.

If a clipboard read is blocked or empty, VeraFlow offers a text box. If it cannot copy the result, it shows the generated text for manual copying. Inserted data stays literal. Snippet clicks do not add entries to recent forms or recent outputs.

Try the [Quick snippets example](../examples/source/quick-snippets.veraflow).

### Sections and delivery

Use `{{#section address "Address"}}` and `{{/section}}` on separate lines. A section has a unique ID, display label, and rendered text. Output follows source order. Once you use a section, put all output inside flat sections. Whitespace and standalone comments between sections are ignored. Text outside the sections is an error. The wrapper lines and the line break immediately before each closing tag are structural. To preserve a trailing break, add a blank line before the close.

Try the [RMA template](../examples/source/rma.veraflow). Its Boolean controls the To and Subject text. An empty Attention field omits the entire attention line. A whole address captured as one field stays literal, including any existing `ATTN:` spelling.

1. Fill the form and choose **Prepare output sections**. Widen the window to keep the preview beside the fields while scrolling. **Settings → Hide live output preview** turns off live rendering in the form. **Focused view** adds a progress line.
2. Focus the destination and press the output shortcut. The Windows default is **Ctrl+Alt+X**. VeraFlow pastes one section at a time. **Press Tab where the template has no keys** is opt-in. **Paste sections together** joins section text with one newline by default. To use a blank line or another separator, set `"delivery": {"separator": "\n\n"}` in the header. This separator applies to the grouped block, including when you save it as text.
3. A failed paste keeps the section selected. Check the destination before retrying, or use **Copy current section** and paste manually. Previous and next move within the prepared output. **Save output as text** saves plain text, with section labels when exporting several separate sections. **Return to Form** takes you back to your filled responses. Prepared output stays in memory until you close, replace, or edit the session.

### Change the paste order for a session

Open **Paste options → Reorder sections…** on the output screen. Use the up and down buttons to match the destination's field order. Moving a section restarts at the first section. While the custom order is active, VeraFlow pastes one section per shortcut and sends no navigation keys. Put the cursor in each destination field before pasting.

**Reset to template order** restores the original order and the paste settings you had before reordering. The override affects delivery and manual section navigation. Text exports, saved templates, and recent output retain the template order. The next session starts with template order.

### Keystrokes between sections

Use the optional top-level `delivery` object. `mode` defaults to `"step"`. In step mode, one shortcut pastes the current section, issues its keys, and waits for the next shortcut. Set `"mode": "sequence"` to paste all remaining sections from the current position with one shortcut. **Paste options → Paste mode** overrides this preference for the current session.

```json
{
  "delivery": {
    "mode": "step",
    "after": {
      "recipient": ["Tab", "Tab"],
      "subject": ["Tab"]
    }
  }
}
```

`after` maps section IDs to ordered lists of up to 16 `"Tab"` or `"Shift+Tab"` keys. An empty list explicitly skips navigation. Omitted entries send no keys unless the Tab fallback is enabled. Set the fallback for new sessions in **Settings → Press Tab where the template has no keys**, or change it for the current session on the delivery screen. The last section sends no navigation, and grouping sections pastes one block. Navigation keys and paste mode affect desktop delivery. A custom separator (up to 1,024 characters) affects only grouped output.

Try both modes with the [example files and local test form](../examples/source/README.md). In sequence mode, VeraFlow checks that the foreground window on Windows or application on macOS remains the same. If a paste or navigation step fails, the pending section stays selected. Inspect the destination before retrying.

## Save and reopen a session

Choose **Close session** and select **Save prefilled form**, **Save output as text**, or **Close without saving**. **Keep working** and canceling the save picker leave your session open. From prepared output, **Return to Form** brings you back to your responses.

A prefilled `.veraflow` copy opens in the workflow you used. It includes the template and the responses you entered, even if required fields remain unanswered. Checked fields reopen as verified in the workflow that checked them. Editing a field clears its check, and you can reverify at any time. The suggested filename uses the template title and a UTC timestamp. The file contains your responses in plain text. Use **Open file…** or double-click it to resume. **Import template file** and standard template exports carry the reusable definition and omit the saved responses and checks. **Save output as text** is available once the required fields and checks are complete and writes the rendered output.

Prefilled files use a top-level `responses` object keyed by field ID. String values use the same representation as CSV cells, including stable option IDs and `"true"` or `"false"` for Booleans. A `null` entry stores an unanswered field and suppresses its template default. An empty string stores an explicit empty response. Missing keys fall back to field defaults. A plain template saved with responses uses `"syntax": "plain"` to preserve the original brace rules. An optional top-level `verification` object maps checked fields to `"form"` or `"scanner"`. Each entry requires a nonblank saved response. It records the source session’s check, so reopen copies you trust.

## Recent outputs

Find **Recent outputs** on the launcher or in the tray menu. The desktop app keeps five rendered template results locally by default as soon as you prepare source output. Legacy template results enter the list on copy, paste, or export. Recent outputs hold rendered text. Save a prefilled template to reopen the editable responses. Select an entry to copy it again or save it as text. A rendered result with several sections is saved as one history entry. The history contains prepared output.

Set **Settings → Number of recent outputs to keep** from 0 to 20. Setting it to 0 clears the history and turns it off. **Clear output history** removes saved entries while keeping the current setting. Outputs are stored in plain text. The history has a 32 MiB storage limit and removes older entries first.

## CSV and existing libraries

Open a comma-separated UTF-8 file with headers and pick a row. Choose a template from the library or open a source template from disk. Columns match field IDs exactly. Try the [RMA CSV](../examples/source/rma.csv). The selected row supplies responses for this session.

### Linked CSV

Add `workflow` and `csv` to the template’s JSON header to open directly on the Output page. VeraFlow reads the CSV next to the template or in one of its subfolders. Use `/` between path components on every platform.

```veraflow
--- veraflow 2
{
  "title": "Service visits",
  "workflow": "csv",
  "csv": {
    "file": "data/visits.csv",
    "rowLabel": "{{Reference}} · {{Contact name}}"
  }
}
---
Hello {{Contact name}}, your reference is {{Reference}}.
```

The CSV uses UTF-8 and nonblank, unique column headers. Headers match field names exactly, including case and spaces. An empty cell supplies an empty string. A field with no matching column uses the template’s default if it has one. The optional `rowLabel` uses literal text, placeholders for CSV columns, and built-in variables. Every label starts with the row number. Without `rowLabel`, VeraFlow summarizes the first few cells. The CSV limit is 64 MiB and 100,000 data rows. The row dropdown groups large files into pages of 500 rows.

Use the **Row** dropdown above **Output** to select any combination. The row arrows move through rows for the current output and cross into the next or previous output at the ends. The output arrows keep the current row. Use Tab to focus the selectors or buttons, then use the dropdown’s native keyboard controls or press Enter or Space on an arrow button. In Form, the output selector has the same output arrows when multiple outputs exist. Try the [linked template](../examples/source/linked-records.veraflow) with its [companion CSV](../examples/source/linked-records.csv).

Use **Open folder…** to browse and search a directory of `.veraflow` and `.vf` files, including subfolders. Relative paths distinguish templates with the same name. Put CSV files alongside templates if useful, then open them with **Open file…**. Use **Refresh folder** to pick up changes made outside VeraFlow.

Existing Email Mode templates retain their separate workflow and email-specific validation. Source sections are generic text. JSON export preserves a source template using `placeholderStyle: "source"`. Older builds can reject this style. Keep a compatible library backup before using it with an existing installation. The independent Python reader currently covers the earlier portable profile.

### Append row

Choose **Append row** from Form or CSV mode. Review the destination and cells, then write to the end of the file. The desktop app accepts an existing UTF-8 CSV with unique headers, including a file with only a header. If the file was changed or locked by another app, your record stays open. Use **Change or reload CSV…** and review the row again. Use one writer at a time for shared logs.

Use `outputs.<id>.row` to map 1–1,000 destination column headers to cell templates. Use `main` for the implicit output. Each cell supports placeholders, conditions, variables, and block loops. A loop builds text in one cell. When the mapping is omitted, fields match headers by exact name. With a mapping, VeraFlow requires every named destination column. Additional columns are left empty. Written cells follow the destination's column order.

```json
{
  "append": {
    "file": "shipment-log.csv",
    "duplicateKey": "Reference",
    "carryForward": ["Carrier"]
  },
  "outputs": {
    "main": {
      "row": {
        "Reference": "{{Reference}}",
        "Carrier": "{{Carrier}}",
        "Logged": "{{@date '%Y-%m-%d'}}"
      }
    }
  }
}
```

All three `append` settings are optional. `file` is relative to the template and points to a CSV in the same folder or a subfolder. `duplicateKey` names a destination column for exact matches. Review the matching row and confirm if you want to append anyway. `carryForward` lists fields whose current values survive **Append and start next**. Other fields reset to defaults or empty, and verification starts fresh. A successful write shows the file and data row number.

**Copy as spreadsheet row** prepares a tab-delimited row for pasting into Excel. It works without a destination and uses the mapping order in that case. If the mapping fits the selected CSV, copy follows the destination order. Text that looks like a spreadsheet formula gets a leading apostrophe, shown in the preview.

Form and Append share the working record. CSV browsing keeps the draft and remembers the selected row. **Use this row in Form** asks before it replaces an existing draft. If a session starts in CSV with no draft, switching away loads the selected row as unverified. A `csv` link can appear regardless of the startup workflow.

Try the [shipment log template](../examples/source/shipment-log.veraflow) with a copy of the [sample CSV](../examples/source/shipment-log.csv).

## VS Code

The [VeraFlow extension](../editors/vscode/README.md) adds highlighting, folding, paired brackets, and snippets to both file extensions. Type `vf-` in the editor to find snippets for a header, field reference, output section, or conditional.

## One record with multiple outputs

Place each independent output between `{{#output id "Label"}}` and `{{/output}}` on their own lines. Use unique output IDs and put all rendered text inside the blocks. Each output can contain ordinary text or its own `section` blocks. Declare shared fields once in the header. A declared field can exist solely in the record.

Choose an output in the form to preview and prepare it. Changing the selection keeps the record and shows just the chosen output. In the output view, copy one paste section or use **Copy entire output**. Switch outputs directly on the Output screen. Switching starts at the first section. If an output has missing or unverified fields, VeraFlow keeps the current output available and shows an error. Use literal tabs in a body to make a row that can be pasted into a spreadsheet. Keep each value on one line when the destination treats a newline as a new row. See the [shared-record example](../examples/source/shared-record.veraflow).

Set the optional top-level `"defaultOutput"` to an existing output ID to select it initially. In a staged form it is preferred on its own step. The CLI selects it automatically. When several named outputs exist and this property is omitted, pass `--output-id` to the CLI.

An optional `"outputs"` object keys settings by output ID. Use an `"instructions"` string for guidance shown in the preview and above the output. Use `\n` for a line break. This plain text stays out of the generated sections. Put paste settings under that output’s `"delivery"` object. Omitted delivery properties inherit the top-level defaults. If specified, `after` replaces the default navigation map. Section IDs and navigation apply within one output.

```json
{
  "delivery": { "mode": "step" },
  "outputs": {
    "email": {
      "instructions": "Paste these sections into a new dispatch email.",
      "delivery": { "mode": "sequence", "after": { "subject": ["Tab"] } }
    }
  }
}
```

Existing files with delivery properties directly under an output ID continue to work. For an implicit output, use the ID `main`.

To mark a composed choice or checkpoint as a manual item in [Guided Entry](guided-entry.md), set `outputs.<id>.manualSections` to an array of unique named section IDs within that output, for example `"outputs": {"rental": {"manualSections": ["lease", "verify_contact"]}}`. These sections display instructions without a copy action in the Desktop answer sheet. This setting does not change ordinary rendering or transfer. See the [bilingual renter example](../examples/source/guided-entry/renter.vf).

Use **Form tools → Save record as JSON…** to store a strict JSON object of stable field IDs and string or `null` values. Use **Form tools → Import JSON / JSON5…** on an open source form to review the before and after values, then apply the changes together. Missing keys leave the current record alone. A supplied `null` clears the response and suppresses its default in saved copies. An empty string is explicit where the field allows it. Unknown fields and invalid values prevent import. Unchanged values retain their verification. Changed values need a fresh check when the field requires one. These records are plain text and contain entered values.

Use **Use with form file…** in a custom form to seed a reusable source form by exact field ID. The custom form stays open in its own session. The chosen file provides the named outputs and verification rules. **Save prefilled form** saves the source and values together for reopening. The optional header property `"filename"` sets the suggested filename stem for saves. It can use `{{timestamp}}`, `{{template_name}}`, `{{workflow_name}}`, `{{output_name}}`, and `{{field.Reference}}`. It also accepts built-ins such as `{{@date "%Y-%m-%d"}}` and `{{@row}}`. An unanswered field inserts nothing. The app sanitizes the stem, adds the extension, and lets you choose whether to replace an existing file in the native save dialog.

## Form steps

Add a top-level `"steps"` list when information arrives in stages. Each step collects its own fields and can prepare zero, one, or several named text outputs. Earlier values and checks remain in the same record. A step can reference its own fields and any fields assigned to earlier steps.

```json
{
  "steps": [
    {
      "title": "Prepare shipment",
      "fields": ["Reference", "Recipient"],
      "outputs": ["dispatch"]
    },
    { "title": "Record pickup", "fields": ["Tracking"], "outputs": ["pickup"] }
  ]
}
```

Use 2–100 steps. Give each step a nonblank, single-line title of up to 250 characters and list exact field names in `fields`. An empty field list is allowed for a step that reuses earlier values. Use `"outputs": []` for a collection-only step. List output IDs in the order they should appear in the picker. The singular `"output"` still works for existing files. Providing both properties is an error. Assign each field and each named output to exactly one step. References to later fields are rejected, including references in conditional branches. A field assigned early for a later output is available on its assigned step. Mark it optional if it can be left blank. Steps are for forms with text outputs.

Choose **Prepare output sections** for the selected output, or **Prepare all step outputs** to validate the entire step’s set and open it for review. A collection-only step checks its fields when you advance. Each output is reviewed and transferred separately. Copying and **Next step** are separate actions. Use **Previous step** to return to earlier fields. If an edit affects a prepared output, VeraFlow flags its step for review. If sections were copied or a paste was requested, reprepare and transfer those sections again to clear the warning.

**Save to recent forms** resumes the selected step with the saved values and checks. **Save prefilled form** opens at the first step with the saved values and checks. Transfer warnings are tracked during the open session.

[Try the shipment follow-up example](../examples/source/shipment-steps.veraflow) or the [bilingual housing example](../examples/source/housing-application.vf).

## Working records and external converters

A working record is the set of responses in a form. Stable field IDs connect inputs to all the outputs that use those values. Enter, capture, or import values into the same record, review changes, and verify the fields that require a check. Named outputs can then format the same values for different destinations.

You can start with data on Home. Choose **Open JSON / JSON5…**, then open a UTF-8 `.json` or `.json5` file or paste its contents. Review the data and choose **Open filled form** for a summary of the fields. Expand **Write your own output** to enter text such as `Ticket {{reference}} for {{contact}}`, or choose **Use a form file…** for a reusable definition with named outputs and verification rules. The input is one flat object of up to 1,000 unique field names and 1 MiB. Strings stay as entered, numbers and booleans become text, and `null` leaves a field unanswered. Quote identifiers with leading zeroes. When using an existing form, keys must match its field IDs and values must pass its field rules. [Try it with sample data](../examples/source/json-demo.md).

Use VeraFlow's built-in workflow for manual input, selection capture, labeled text, CSV, and [candidate JSON](#candidate-exchange-v1). For XML, YAML, nested JSON, or an application-specific export, convert the fields externally using exact field IDs. For example, a converter can turn a ticket export into `{"serial_number":"ABC123458"}`. Choose candidate JSON if a person needs to resolve conflicting values or review supporting quotations.

Outputs can be copied or pasted as named text sections, saved as text, or copied or appended as a spreadsheet row. **Save record as JSON…** exports the field values for another tool. A converter or destination app can handle formats and delivery specific to its system.

## Bulk extraction and candidate files

Use **Extract from source…** in a source form or custom form. Paste a source block, read the clipboard explicitly, open or drop one UTF-8 `.txt` file, or capture selected text in the desktop version. Source text is limited to 65,536 characters and is held for the review. Accepted values can later appear in saved forms, record exports, or output history.

The local extractor reads one label and value per line, separated by `:`, `：`, or Tab. A label can be the exact field ID, its display label, or an optional entry in `fields.<id>.aliases`. It compares labels after trimming and lowercasing them. A field can declare up to 32 aliases, each 1–250 characters after trimming and unique ignoring case. Aliases cannot contain line breaks, colons (ASCII or Chinese), or tabs. Repeated identical canonical values combine their evidence; different values or a label shared by multiple fields require a choice. Selection fields accept the exact stable ID or the exact display label. A display label shared by multiple options is ambiguous.

**Review candidates** shows decisions first, followed by new values and matches. Review each proposed value with its evidence. Single candidates for unanswered fields start selected. Replacements, ambiguous matches, and invalid values require you to select or correct them. Applying values uses the normal record merge, clears any checks on changed fields, and leaves unchanged values and missing candidates alone. Verify required fields separately.

### Reusable source profiles

A `.vfsp` file describes a recurring source layout. In an open form, choose **Extract from source… → Import .vfsp…**. Select the profile, open **Configure mapping**, and choose the form field for each source key you want to use. **Test paste** shows the matched structure, individual records, quoted values, and unresolved fields. **Save mapping** stores the chosen field IDs for this profile and form on this installation. Opening extraction again starts with the last profile or labeled-text mode used on that form. Other forms can use different mappings. Review and save the mapping again if a target field disappears or you replace a profile with the same ID. Copying a form to a different path gives it a separate mapping.

Open the [troubleshooting demo form](../examples/source/profiles/troubleshooting-demo.veraflow). Import the [device model profile](../examples/source/profiles/service-cases-device-model.vfsp) and map `issue` to **Issue**, `serial_number` to **Serial number**, and `device_model` to **Model number**. In a browser, open the [fictional service desk](../examples/source/profiles/service-cases-demo.html) and copy the **Service Cases** heading and table. Paste normally into the extractor to include any HTML the clipboard supplies. **Use clipboard** reads plain text. Click **Find candidates**, select a record, and review the proposed values before applying them.

To try a different model column on the same table, import the [catalog model profile](../examples/source/profiles/service-cases-catalog-model.vfsp) and map `catalog_model` to **Model number** and `serial_number` to **Serial number**. This profile leaves **Issue** for manual entry from the case notes.

Profile version 1 uses strict UTF-8 JSON with `format: "veraflow-source-profile"`, `version: 1`, a stable `id`, a display `name`, `source`, and `fields`. Profile IDs and portable source field keys use letters, digits, periods, underscores, and hyphens and begin with a letter or digit. VeraFlow supports two rule shapes.

- `html-table` declares `sectionHeading`, `requiredHeaders`, and `recordKeyColumn`. Each rule's `column` refers to a required header. The optional `emptyValues` array lists exact placeholders to treat as empty after trimming. The device model profile uses it for `—` in **Reported Fault**. VeraFlow matches headers and section headings after trimming, collapsing whitespace, and ignoring case. It accepts a trailing section count such as `Service Cases (2)`. An HTML table or semantic grid is matched within the named section when that heading is present. Plain text needs an intact tab-separated table with empty cells preserved and matching row widths. Empty and ambiguous cells remain unresolved. The device model profile reads only **Hardware Model** for the model and preserves serial numbers as strings. [Table profile](../examples/source/profiles/service-cases-device-model.vfsp)
- `text-records` declares literal `sectionStart`, `sectionEnd`, `recordStartPrefix`, and `recordLineCount`. Each rule contains a zero-based `lineOffset`, with the record start line at offset 0. Blank lines count as slots inside the record. If a blank line disappears or a line wraps and changes the count, the preview identifies the malformed record and leaves its fields unresolved. [Text profile](../examples/source/profiles/device-summary.vfsp) · [Synthetic text paste](../examples/source/profiles/device-summary-demo.txt)

Profile settings contain definitions and field IDs. Clipboard text and HTML stay in memory for the extraction session. Editing or replacing the paste clears previously captured HTML. Values you apply become part of the working record. [Windows clipboard test procedure](windows-testing.md#source-profile-clipboard-acceptance)

### Candidate exchange v1

Use **External extraction files → Export field descriptions…** to describe the form to an external extractor. The strict JSON export contains field IDs, labels, types, aliases, instructions, and option IDs and labels. It contains no current responses. An external extractor may use the source text to produce a strict JSON candidate file:

```json
{
  "format": "veraflow-candidates",
  "version": 1,
  "candidates": {
    "quantity_affected": {
      "status": "found",
      "alternatives": [
        {
          "value": "1",
          "origin": "inferred",
          "evidence": [
            { "quote": "One stopped turning on yesterday.", "line": 1 }
          ]
        }
      ]
    },
    "shipping_address": { "status": "not_found", "alternatives": [] }
  }
}
```

Field keys are exact canonical IDs. `found` carries one valid canonical string. `ambiguous` carries one or more distinct alternatives for explicit review and requires manual choice even when a single value has uncertain attribution. `invalid` carries one value that needs correction. `not_found` carries no alternatives. An omitted field has no proposal. All alternatives declare `origin` as `direct` or `inferred` and include an evidence list, which may be empty. An evidence item has an exact `quote` and optional one-based `line` and `source_id`. When original text is provided at import, each quote must occur in that text and, when a line is supplied, start on that line. A quote is supporting evidence for human review.

Limit files to 1 MiB UTF-8, 20 alternatives per field, and 5 evidence items per alternative. Values and quotes are at most 8,192 characters each; source IDs are at most 250. Invalid shape, duplicate keys, unknown fields, and bad evidence are reported before review. Candidate files carry no trusted verification. They can contain private text and quotations. **Save candidates…** exports the proposals and evidence shown for review. **Save record as JSON…** exports the accepted working values.

An extractor should treat source text as data and emit canonical option IDs. Desktop can import prerecorded candidates for narrative email or transcript text. The local extractor handles labeled lines. [Try the display replacement demo](../examples/source/service-demo.md).

## Conditions and source evidence

Use `not ready` with a declared Boolean to test explicitly for false. An unanswered Boolean stays unresolved. Add `else if` before the final `else` to test alternatives in order, with up to 16 tested branches before an optional fallback. For a block use `{{else if review}}` on its own line. For inline output write `{{when not ready: 'Hold' else if review: 'Review' else: 'Ready'}}`.

**Compare source text…** in a form compares filled fields with a pasted block. It checks lines such as `Reference: VF-104` against the field ID or label. A whole matching line without a label is weaker evidence. Multiple candidates, conflicts, and missing lines are reported separately. Batch comparison leaves verification status unchanged. Use the individual source check to verify a field. A requested paste is separate from proof of accurate transfer or completion in the destination app.

## Selective collection and working records

Gap analysis uses native field declarations and output conditions. Use authored field `label` and `instructions` for collection questions. Unknown controlling values defer the fields in those branches. Review the answer to the controlling question before generating the next request. Prefilled files may contain a private `recordState` v1. It preserves request correlation and field history and is removed from reusable definition exports. See the [record interoperability specification](record-interoperability.md).
