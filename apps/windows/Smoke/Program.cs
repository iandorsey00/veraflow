using System.Text.Json;
using VeraFlow.Windows.Engine;

var root = args.Length > 0 ? args[0] : Directory.GetCurrentDirectory();
string Example(string path) => File.ReadAllText(Path.Combine(root, "examples", "source", path));
var engine = new FormEngine();
EngineReply Send(object request) => engine.Send(request);
FormSnapshot Open(string content, string name = "Synthetic form", string? csv = null) =>
    Send(new { action = "open", content, name, csv }).Form!;
static void Check(bool condition, string detail)
{
    if (!condition) throw new InvalidOperationException(detail);
}
void Reject(object request, string detail)
{
    try { Send(request); }
    catch (FormException) { return; }
    throw new InvalidOperationException(detail);
}
static string? FieldValue(FormSnapshot form, string id) => form.Fields.Single(field => field.Id == id).Value;
static string[][] Values(params (string, string)[] fields) => fields.Select(field => new[] { field.Item1, field.Item2 }).ToArray();

const string formSource = """
    --- veraflow 2
    {"fields":{"ID":{"type":"text","verify":true},"Note":{"type":"textarea","optional":true}}}
    ---
    {{#section id "Device identifier"}}
    {{ID}}
    {{/section}}
    {{#section note "Technician note"}}
    {{Note}}
    {{/section}}
    """;
Open(formSource);
var incompletePreview = Send(new { action = "preview-output" });
Check(incompletePreview.Output is null &&
    incompletePreview.OutputPreview?.Sections[0].Tokens.Single() is { Text: "{{ID}}", Missing: true } &&
    incompletePreview.OutputPreview.Sections[1].Tokens.All(token => !token.Missing),
    "The draft preview should mark required placeholders and leave blank optional fields alone.");
Send(new { action = "edit", values = Values(("ID", "001234")) });
Reject(new { action = "prepare-output" }, "An unverified identifier passed output preparation.");
var uncheckedPreview = Send(new { action = "preview-output" });
Check(uncheckedPreview.Output is null &&
    uncheckedPreview.OutputPreview?.Sections[0].Tokens.Single() is { Text: "001234", Missing: false },
    "An unverified answer should be visible as a draft while prepared output remains blocked.");
Check(Send(new { action = "verify", field = "ID", value = "001234" }).Matched == true, "Verification failed.");
var prepared = Send(new { action = "prepare-output" }).Output!;
Check(Send(new { action = "preview-output" }).Output!.ClipboardText == prepared.ClipboardText,
    "The preview differs from the prepared output.");
Check(prepared.Sections[0].Text == "001234" && prepared.IphoneFile!.Text.Contains("Device identifier"), "Text output lost its value or label.");
Check(Send(new { action = "save" }).Content is { } saved &&
    Open(saved).Fields.Single(item => item.Id == "ID").Status == "verified", "Saved copy lost the verified value.");
var replacement = Send(new { action = "labeled", text = "ID: 009876" }).Candidates!;
Check(replacement.Single().Current == "001234", "Candidate review did not show a previous value.");
var applied = Send(new { action = "apply", values = Values(("ID", "009876")) }).Form!;
Check(FieldValue(applied, "ID") == "009876" && applied.Fields.Single(item => item.Id == "ID").NeedsCheck,
    "Applying a changed candidate did not reset verification.");
Check(Send(new { action = "record-file", text = "{ID:null}" }).Candidates!.Single().Clear,
    "A record JSON clear action disappeared.");
var cleared = Send(new { action = "apply", values = new string?[][] { ["ID", null] } }).Form!;
Check(FieldValue(cleared, "ID") is null, "Explicit clearing was not applied.");
Console.WriteLine("PASS review, verification, output, saved copy, and clearing");

Open(Example("profiles/troubleshooting-demo.veraflow"));
var profile = Example("profiles/service-cases-catalog-model.vfsp");
Check(Send(new { action = "profile", definition = profile }).Profile!.Keys.Contains("catalog_model"), "The fictional catalog-model profile did not load.");
Reject(new { action = "profile", definition = profile.Replace("\"version\": 1", "\"version\": 88") }, "An unsupported profile version was accepted.");
var html = "Version:1.0\r\nStartHTML:0000000000\r\n" + Example("profiles/service-cases-demo.html");
var preview = Send(new { action = "profile-paste", definition = profile, text = "Wrapped and unusable", html }).Preview!;
Check(preview.Records.Length == 2 && preview.Records[0].Key == "DEMO-01", "The service-cases table was not matched.");
Check(preview.Records[0].Cells["serial_number"].Quote == "001234" &&
    preview.Records[0].Cells["catalog_model"].Quote == "CATALOG-01" &&
    !preview.Records[1].Cells.ContainsKey("serial_number"), "Cells shifted or the wrong model column was used.");
var mapping = Values(("serial_number", "Serial number"), ("catalog_model", "Model number"));
var selected = Send(new { action = "profile-row", index = 1, mapping }).Candidates!;
Check(selected.Length == 1 && selected[0].Alternatives[0].Value == "CATALOG-02", "Row selection included another record's values.");
Reject(new { action = "profile-row", index = 0, mapping = Values(("catalog_model", "Stale Field")) }, "A stale mapping was accepted.");
var duplicate = Send(new { action = "profile-paste", definition = profile, text = "", html = html.Replace("<th>Hardware Model</th>", "<th>Catalog Model</th>") }).Preview!;
Check(duplicate.Records.All(row => !row.Cells.ContainsKey("catalog_model")), "A duplicate catalog-model header produced a value.");
var grid = """
    <h3>Service Cases (1)</h3>
    <div role="grid"><div role="row"><span role="columnheader">Case Ref</span><span role="columnheader">Device Serial</span><span role="columnheader">Catalog Model</span></div>
    <div role="row"><span role="gridcell">DEMO-10</span><span role="gridcell">000123</span><span role="gridcell">CATALOG-10</span></div></div>
    """;
Check(Send(new { action = "profile-paste", definition = profile, text = "", html = grid }).Preview!
    .Records.Single().Cells["serial_number"].Quote == "000123", "The semantic grid lost its columns.");
var layout = Example("profiles/device-summary.vfsp");
var text = Example("profiles/device-summary-demo.txt").Replace("\r\n", "\n");
var records = Send(new { action = "profile-paste", definition = layout, text }).Preview!.Records;
Check(records.Length == 2 && !records[1].Cells.ContainsKey("serial_number") && records[1].Cells["issue"].Line > 0,
    "Text record slots or line evidence were lost.");
text = text.Replace("PRODUCT-02\n\n", "PRODUCT-02\n");
Check(Send(new { action = "profile-paste", definition = layout, text }).Preview!.Records[1].Issue is not null,
    "A malformed text record produced positional candidates.");
Console.WriteLine("PASS rich clipboard, semantic grids, profile validation, row selection, and headerless records");

var csv = Example("linked-records.csv");
var linked = Open(Example("linked-records.veraflow"), csv: csv);
Check(linked.ReadOnly && linked.Csv!.Count > 1, "The linked CSV did not open as a read-only data source.");
var second = Send(new { action = "csv-row", index = 1 }).Form!;
Check(second.Csv!.Index == 1 && FieldValue(second, "Reference") != FieldValue(linked, "Reference"), "CSV navigation did not load the second record.");
var standalone = Send(new { action = "open-csv", name = "Data", text = "ID,Notes\n000023,Ready\n000024,Next\n" }).Form!;
Check(standalone.ReadOnly && FieldValue(standalone, "ID") == "000023", "Standalone CSV did not preserve the identifier.");
var formJson = Send(new { action = "open-json", name = "Record", text = "{ID:'000025', ready:false}" }).Form!;
Check(FieldValue(formJson, "ID") == "000025" && FieldValue(formJson, "ready") == "false", "Standalone JSON5 lost values.");
Open(Example("shipment-log.veraflow"));
Send(new { action = "edit", values = Values(("Reference", "VF-DEMO"), ("Recipient", "Synthetic recipient")) });
foreach (var field in new[] { ("Reference", "VF-DEMO"), ("Recipient", "Synthetic recipient") })
    Send(new { action = "verify", field = field.Item1, value = field.Item2 });
var append = Send(new { action = "plan-append", text = Example("shipment-log.csv") }).Append!;
Check(append.Suffix.Contains("VF-DEMO"), "The CSV append plan lost the current identifier.");
Open(Example("quick-snippets.veraflow"));
Check(Send(new { action = "snippet", id = "greeting", selection = "Example" }).Content!.Contains("Hi Example"), "The snippet lost its input.");
Check(Send(new { action = "snippet", id = "timestamp" }).Content is { Length: > 10 }, "The timestamp snippet was not rendered.");
var guided = Open(Example("guided-entry/renter-prepared.vf"));
Check(guided.Items.Any(item => item.CanCopy && item.Id == "phone") &&
    guided.Items.Any(item => item.Manual && !item.CanCopy), "Guided Entry treated manual and copyable sections alike.");
var chinese = new FormEngine(chinese: true).Send(new { action = "open", content = formSource, name = "测试" }).Form!;
Check(chinese.Title == "测试", "The localized host lost Unicode text.");
Console.WriteLine("PASS CSV, JSON5, append, snippets, Guided Entry, and Chinese text");

Open(formSource);
var questions = Send(new { action = "collection-questions" }).Questions!;
Check(questions.Any(question => question.Id == "ID" && question.Required), "The required collection question was omitted.");
var request = Send(new { action = "collection-export", selected = Array.Empty<string>() });
using var requestJson = JsonDocument.Parse(request.CollectionFile!.Text);
var requestId = requestJson.RootElement.GetProperty("requestId").GetString()!;
Check(requestJson.RootElement.GetProperty("questions").GetArrayLength() == 1 &&
    !request.CollectionFile.Text.Contains("revision"), "The exported request leaked local state or included an unselected optional question.");
Check(Send(new { action = "collection-requests" }).CollectionRequests!.Length == 0,
    "Preparing an export changed the active working record before saving.");
Open(request.Content!);
Check(Send(new { action = "collection-requests" }).CollectionRequests!.Single().Id == requestId, "Reopening lost the local request link.");
string Response() => JsonSerializer.Serialize(new {
    format = "veraflow-collection-response", version = 1, requestId, responseId = Guid.NewGuid().ToString("D"),
    submittedAt = "2027-01-15T13:30:00.000Z", fields = new { ID = "000042" },
});
var response = Response();
var responseReview = Send(new { action = "collection-review", text = response }).CollectionChanges!.Single();
Check(responseReview.Value == "000042" && responseReview.Previous is null, "The response preview lost the submitted identifier.");
var responseDraft = Send(new { action = "collection-apply", selected = new[] { "ID" } });
var committed = Send(new { action = "commit-draft" }).Form!;
Check(FieldValue(committed, "ID") == "000042" && committed.Fields.Single(field => field.Id == "ID").NeedsCheck,
    "The accepted response did not go through ordinary verification.");
Open(responseDraft.Content!);
Reject(new { action = "collection-review", text = response }, "A duplicate response was accepted.");
var closed = Send(new { action = "collection-close", selected = new[] { requestId } });
Open(closed.Content!);
Reject(new { action = "collection-review", text = Response() }, "A closed request accepted another response.");
Console.WriteLine("PASS local collection requests, private working copies, response review, duplicate detection, and closure");

string AppExample(string name) => File.ReadAllText(Path.Combine(root, "examples", "apps", name));
var dispatchApp = AppExample("dispatch.app.json");
var dispatchRecord = AppExample("dispatch.record.json");
EngineReply OpenApp(string workspace, string record) =>
    Send(new { action = "open-app-record", app = dispatchApp, record, workspace });
var workspaces = Send(new { action = "inspect-app-record", app = dispatchApp, record = dispatchRecord }).AppWorkspaces!;
Check(workspaces.Select(item => item.Id).SequenceEqual(new[] { "outbound", "front-desk" }),
    "The eligible workspaces are missing or reordered.");
var frontDesk = OpenApp("front-desk", dispatchRecord).Form!;
Check(frontDesk.AppRecord is { AppId: "example.dispatch", WorkspaceId: "front-desk", WorkspaceLabel: "Front desk" } &&
    frontDesk.Outputs.Single().Id == "desk" && frontDesk.OutputId == "desk" && FieldValue(frontDesk, "reference") == "000184",
    "The App binding, scoped default output, or record values were lost.");
Reject(new { action = "output", id = "note" }, "An output outside the workspace was selected.");
Reject(new { action = "plan-append", text = "reference\n" }, "An App Record opened a legacy CSV action.");
Reject(new { action = "collection-questions" }, "An App Record opened a legacy collection action.");
Reject(new { action = "open-app-record", app = dispatchApp, record = dispatchRecord, workspace = "missing" },
    "An unknown workspace was opened.");
Reject(new { action = "inspect-app-record", app = dispatchApp, record = "{}" }, "An invalid Record passed inspection.");
Reject(new { action = "open-json", text = dispatchRecord, name = "Record" }, "An App Record flattened into an ordinary form.");
Reject(new { action = "open-json", text = dispatchApp, name = "App" }, "An App package flattened into an ordinary form.");
Reject(new { action = "open", content = "--- veraflow 99\n{}\n---\n", name = "Bad template" },
    "An unsupported ordinary template was opened.");
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText is { } deskText &&
    deskText.Contains("Expect 3 packages") && !deskText.Contains("North Depot"),
    "A failed open disturbed App scope or an excluded output rendered.");
var appEdit = Send(new { action = "edit", values = Values(("packages", "5")) }).Form!;
Check(appEdit.AppRecord == frontDesk.AppRecord &&
    appEdit.Items.Select(item => item.Id).SequenceEqual(new[] { "contact", "packages" }),
    "An edit lost the App context or guided material exceeded the workspace scope.");
var appSave = Send(new { action = "save" });
using var originalRecord = JsonDocument.Parse(dispatchRecord);
using var savedRecord = JsonDocument.Parse(appSave.Content!);
Check(appSave.Filename!.EndsWith(".json") &&
    new[] { "format", "version", "id", "app", "appRevision", "definition" }.All(key =>
        savedRecord.RootElement.GetProperty(key).GetRawText() == originalRecord.RootElement.GetProperty(key).GetRawText()),
    "Save Copy changed the version or App Record identity.");
var outbound = OpenApp("outbound", appSave.Content!).Form!;
Check(outbound.Outputs.Single().Id == "note" && FieldValue(outbound, "packages") == "5" &&
    Send(new { action = "prepare-output" }).Output!.ClipboardText.Contains("(5 packages)"),
    "The saved Record did not reopen with the updated values and new workspace scope.");
Check(Open(formSource).AppRecord is null && Send(new { action = "save" }).Filename!.EndsWith(".veraflow"),
    "Opening an ordinary form kept the App context.");
OpenApp("front-desk", dispatchRecord);
Send(new { action = "close" });
Reject(new { action = "save" }, "Closing an App Record left it available for saving.");
Console.WriteLine("PASS explicit App Record open, workspace scope, retained state, Save Copy, and ordinary form reset");

var desktopLibrary = File.ReadAllText(Path.Combine(root, "examples", "migration", "desktop-library.json"));
var migration = Send(new { action = "desktop-library-prepare", content = desktopLibrary });
const string shipmentId = "VF-22222222-2222-4222-8222-222222222222";
const string gateSnippetId = "VF-33333333-3333-4333-8333-333333333333";
const string handoffSnippetId = "VF-66666666-6666-4666-8666-666666666666";
Check(migration.Migration!.Skipped == 0 && migration.Migration.Records is { Length: 2 } &&
    migration.Migration.Records.Any(item => item.Id == shipmentId && item is
        { Name: "North Depot shipment", Folder: "Fulfillment / Dispatch workspace" }) &&
    migration.Migration.Templates.Select(template => template.Id)
    .SequenceEqual(new[] { "legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email", "exact-match-note",
        "dispatch-routing", "dispatch-priority", "dispatch-seal", "dispatch-alert", "dispatch-weight" }),
    "Desktop import lost a compatible template, email draft, or Workspace record.");
Check(migration.Migration.Snippets?.SequenceEqual(new DesktopLibraryItem[] {
    new(gateSnippetId, "Gate note", ""),
    new(handoffSnippetId, "Dispatch handoff", "Fulfillment / Dispatch workspace"),
}) == true, "Desktop import lost an independent or table-linked snippet.");
Check(migration.Migration.Preferences is { Theme: "DARK", HideLivePreview: true },
    "Desktop import lost its supported appearance preferences.");
var shelf = migration.Content!;
var restored = Send(new { action = "desktop-library-browse", content = shelf }).Migration!;
Check(restored.Skipped == 0 && restored.Templates.SequenceEqual(migration.Migration.Templates) &&
    restored.Records!.SequenceEqual(migration.Migration.Records!) &&
    restored.Snippets!.SequenceEqual(migration.Migration.Snippets!) && restored.Preferences == migration.Migration.Preferences &&
    !shelf.Contains("000099"),
    "The shelf changed its inventory or retained saved template responses.");
using var shelfJson = JsonDocument.Parse(shelf);
Check(shelfJson.RootElement.GetProperty("version").GetInt32() == 6, "A comparison import used the wrong shelf version.");
var olderTemplates = shelfJson.RootElement.GetProperty("templates").EnumerateArray().Where(template =>
    template.GetProperty("id").GetString() is "legacy-packing-slip" or "dispatch-note").ToArray();
var legacySummaries = restored.Templates.Where(template => template.Id is "legacy-packing-slip" or "dispatch-note");
var v1Shelf = JsonSerializer.Serialize(new {
    format = shelfJson.RootElement.GetProperty("format").GetString(),
    version = 1,
    templates = olderTemplates,
    skipped = 1,
});
var v1 = Send(new { action = "desktop-library-browse", content = v1Shelf }).Migration!;
Check(v1.Templates.SequenceEqual(legacySummaries) && (v1.Records?.Length ?? 0) == 0 &&
    (v1.Snippets?.Length ?? 0) == 0 && v1.Preferences is { Theme: null, HideLivePreview: null },
    "A version 1 shelf stopped opening or supplied appearance preferences.");
var workspace = shelfJson.RootElement.GetProperty("workspace");
var v2Shelf = JsonSerializer.Serialize(new {
    format = shelfJson.RootElement.GetProperty("format").GetString(),
    version = 2,
    templates = olderTemplates,
    skipped = 1,
    workspace = new { folders = workspace.GetProperty("folders"), tables = workspace.GetProperty("tables") },
});
var v2 = Send(new { action = "desktop-library-browse", content = v2Shelf }).Migration!;
Check(v2.Templates.SequenceEqual(legacySummaries) && v2.Records!.SequenceEqual(restored.Records!) &&
    (v2.Snippets?.Length ?? 0) == 0 && v2.Preferences is { Theme: null, HideLivePreview: null },
    "A version 2 shelf stopped opening or supplied appearance preferences.");
var v4Shelf = JsonSerializer.Serialize(new {
    format = shelfJson.RootElement.GetProperty("format").GetString(),
    version = 4,
    templates = olderTemplates,
    skipped = 1,
    workspace,
    preferences = shelfJson.RootElement.GetProperty("preferences"),
});
var v4 = Send(new { action = "desktop-library-browse", content = v4Shelf }).Migration!;
Check(v4.Templates.SequenceEqual(legacySummaries) && v4.Records!.SequenceEqual(restored.Records!) &&
    v4.Snippets!.SequenceEqual(restored.Snippets!) && v4.Preferences == restored.Preferences,
    "A version 4 shelf lost its templates, records, snippets, or appearance preferences.");
string[] v5Ids = ["legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email"];
var v5Shelf = JsonSerializer.Serialize(new {
    format = shelfJson.RootElement.GetProperty("format").GetString(),
    version = 5,
    templates = shelfJson.RootElement.GetProperty("templates").EnumerateArray().Where(template =>
        v5Ids.Contains(template.GetProperty("id").GetString())).ToArray(),
    skipped = 1,
    workspace,
    preferences = shelfJson.RootElement.GetProperty("preferences"),
});
var v5 = Send(new { action = "desktop-library-browse", content = v5Shelf }).Migration!;
Check(v5.Skipped == 1 &&
    v5.Templates.SequenceEqual(restored.Templates.Where(template => v5Ids.Contains(template.Id))) &&
    v5.Records!.SequenceEqual(restored.Records!) && v5.Snippets!.SequenceEqual(restored.Snippets!) &&
    v5.Preferences == restored.Preferences, "A version 5 shelf lost its migrated library entries.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "exact-match-note" },
    "A version 5 shelf exposed the previously skipped comparison template.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "dispatch-routing" },
    "A version 5 shelf exposed the newly supported dropdown template.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "dispatch-priority" },
    "A version 5 shelf exposed the newly supported radio template.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "dispatch-seal" },
    "A version 5 shelf exposed the newly supported checkbox template.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "dispatch-alert" },
    "A version 5 shelf exposed the newly supported switch template.");
Reject(new { action = "desktop-library-template", content = v5Shelf, id = "dispatch-weight" },
    "A version 5 shelf exposed the newly supported number template.");
var appearanceOnly = Send(new {
    action = "desktop-library-prepare",
    content = """{"version":1,"templates":[],"preferences":{"theme":"SYSTEM","hideLivePreview":false}}""",
}).Migration!;
Check(appearanceOnly.Templates.Length == 0 && appearanceOnly.Preferences is { Theme: "SYSTEM", HideLivePreview: false },
    "A supported preferences-only library did not import.");
Reject(new { action = "desktop-library-prepare", content = """{"version":1,"templates":[],"preferences":{}}""" },
    "A Desktop library with no compatible entries produced a shelf.");
Reject(new { action = "desktop-library-template", content = v4Shelf, id = "dispatch-email" },
    "A pre-email shelf exposed an email template.");
var packing = Send(new { action = "desktop-library-template", content = shelf, id = "legacy-packing-slip" });
Check(Open(packing.Content!).Fields.All(field => field.Value is null), "The packing slip reopened with values.");
Send(new { action = "edit", values = Values(("reference", "000184"), ("destination", "North Depot")) });
Check(Send(new { action = "prepare-output" }).Output!.ClipboardText == "Pack 000184 for North Depot.",
    "The migrated packing slip rendered differently.");
var dispatch = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-email" });
Check(Open(dispatch.Content!).Fields.Single() is { Id: "reference", Value: null }, "The migrated Dispatch email was not a blank form.");
Check(Send(new { action = "edit", values = Values(("reference", "000042")) }).Form!.Fields.Single().NeedsCheck,
    "The migrated Dispatch email lost its reference verification requirement.");
Reject(new { action = "prepare-output" }, "An unverified imported email could be prepared.");
Check(Send(new { action = "verify", field = "reference", value = "000042" }).Matched == true,
    "The migrated Dispatch email could not be verified.");
const string dispatchDraft = "To: dispatch@example.test\nCc: audit@example.test\nSubject: Dispatch 000042\n\n" +
    "Your package 000042 has shipped.\nUse the north entrance.";
var dispatchOutput = Send(new { action = "prepare-output" }).Output!;
Check(dispatchOutput.ClipboardText == dispatchDraft && dispatchOutput.TextFile.Text == dispatchDraft &&
    dispatchOutput.Sections.Select(section => section.Id).SequenceEqual(new[] { "to", "cc", "subject", "body" }) &&
    dispatchOutput.Sections.Select(section => section.Label).SequenceEqual(new[] { "To", "Cc", "Subject", "Body" }),
    "The migrated Dispatch email lost header order, address text, or body formatting.");
var savedDispatch = Send(new { action = "save" });
Check(Open(savedDispatch.Content!).Fields.Single() is { Value: "000042", Status: "verified" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == dispatchDraft,
    "The saved Dispatch email lost the verified value or email draft formatting.");
var dock = Send(new { action = "desktop-library-template", content = shelf, id = "dock-email" });
Check(Open(dock.Content!).Fields.Single() is { Id: "bay", Value: null }, "The migrated Dock email was not a blank form.");
Check(Send(new { action = "edit", values = Values(("bay", "4")) }).Form!.Fields.Single().NeedsCheck == false,
    "The Dock email gained an unexpected verification requirement.");
const string dockDraft = "Bcc: archive@example.test\nTo: warehouse@example.test\n\nBay 4 is ready.\nUse the north entrance.";
var dockOutput = Send(new { action = "prepare-output" }).Output!;
Check(dockOutput.ClipboardText == dockDraft && dockOutput.TextFile.Text == dockDraft &&
    dockOutput.Sections.Select(section => section.Id).SequenceEqual(new[] { "bcc", "to", "body" }) &&
    dockOutput.Sections.Select(section => section.Label).SequenceEqual(new[] { "Bcc", "To", "Body" }),
    "The Dock email lost its addresses, custom header order, or subjectless draft text.");
const string label = "DEMO  04";
const string labelOutput = "Compare the fictional label DEMO  04 exactly.";
var exact = Send(new { action = "desktop-library-template", content = shelf, id = "exact-match-note" });
Check(Open(exact.Content!).Fields.Single() is { Id: "label", Value: null }, "The exact comparison template did not open as a blank form.");
Send(new { action = "edit", values = Values(("label", label)) });
var spacingMismatch = Send(new { action = "verify", field = "label", value = "DEMO 04" });
Check(spacingMismatch.Matched == false && spacingMismatch.Form!.Fields.Single() is { Value: label, Status: "mismatch" },
    "An inexact comparison was accepted or modified the captured value.");
Reject(new { action = "prepare-output" }, "An exact comparison mismatch could prepare output.");
Check(Send(new { action = "verify", field = "label", value = label }).Matched == true &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == labelOutput,
    "Exact verification failed or lost the double space in the rendered output.");
var savedExact = Send(new { action = "save" });
Check(Open(savedExact.Content!).Fields.Single() is { Value: label, Status: "verified" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == labelOutput &&
    Send(new { action = "verify", field = "label", value = "demo  04" }).Matched == false &&
    Send(new { action = "verify", field = "label", value = "DEMO 04" }).Matched == false,
    "The saved exact comparison template lost its verification or comparison policy.");
const string localRoutingOutput = "Reference 000147\nRoute: Local courier\nHandoff: Stage at bay 1.";
const string freightRoutingOutput = "Reference 000147\nRoute: Regional freight\nHandoff: Stage at bay 4.";
var routing = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-routing" });
var routingForm = Open(routing.Content!);
Check(routingForm.Title == "Dispatch routing" && FieldValue(routingForm, "reference") is null &&
    routingForm.Fields.Single(field => field.Id == "route") is { Kind: "dropdown", Value: "local" } route &&
    route.Options.SequenceEqual(new[] { new Choice("local", "Local courier"), new Choice("freight", "Regional freight") }),
    "The imported routing form lost the route default, IDs, labels, or order.");
Send(new { action = "edit", values = Values(("reference", "000147")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == localRoutingOutput,
    "The default routing choice did not render its label and handoff.");
Send(new { action = "edit", values = Values(("route", "freight")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == freightRoutingOutput,
    "The changed routing choice did not render its label and handoff.");
var savedRouting = Open(Send(new { action = "save" }).Content!);
Check(FieldValue(savedRouting, "reference") == "000147" && FieldValue(savedRouting, "route") == "freight" &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == freightRoutingOutput,
    "The standalone routing copy lost its reference, route, or output.");
const string routineOutput = "Reference 000148\nPriority: Routine dispatch\nQueue: Standard lane.";
const string urgentOutput = "Reference 000148\nPriority: Urgent dispatch\nQueue: Expedited lane.";
var priority = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-priority" });
var priorityForm = Open(priority.Content!);
Check(priorityForm.Title == "Dispatch priority" && FieldValue(priorityForm, "reference") is null &&
    priorityForm.Fields.Single(field => field.Id == "priority") is { Kind: "radio", Value: "routine" } priorityChoice &&
    priorityChoice.Options.SequenceEqual(new[] { new Choice("routine", "Routine dispatch"), new Choice("urgent", "Urgent dispatch") }),
    "The imported priority form lost the radio default, IDs, labels, or order.");
Send(new { action = "edit", values = Values(("reference", "000148")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == routineOutput,
    "The default priority choice did not render its label and queue.");
Send(new { action = "edit", values = Values(("priority", "urgent")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == urgentOutput,
    "The changed priority choice did not render its label and queue.");
var savedPriority = Open(Send(new { action = "save" }).Content!);
Check(FieldValue(savedPriority, "reference") == "000148" &&
    savedPriority.Fields.Single(field => field.Id == "priority") is { Kind: "radio", Value: "urgent" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == urgentOutput,
    "The standalone priority copy lost its reference, choice, or output.");
const string sealPendingOutput = "Reference 000149\nSeal: Seal pending\nRelease: Hold for sealing.";
const string sealAppliedOutput = "Reference 000149\nSeal: Seal applied\nRelease: Ready for dispatch.";
var seal = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-seal" });
var sealForm = Open(seal.Content!);
Check(sealForm.Title == "Dispatch seal" && FieldValue(sealForm, "reference") is null &&
    sealForm.Fields.Single(field => field.Id == "sealed") is { Kind: "boolean", Value: "false", DefaultValue: "false", Optional: false },
    "The imported seal form lost its explicit unchecked default.");
Send(new { action = "edit", values = Values(("reference", "000149")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == sealPendingOutput,
    "The unchecked seal did not render its label and release instruction.");
Send(new { action = "edit", values = Values(("sealed", "true")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == sealAppliedOutput,
    "The checked seal did not render its label and release instruction.");
Send(new { action = "edit", values = Values(("sealed", "false")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == sealPendingOutput,
    "Turning the seal off lost its explicit false value.");
Send(new { action = "edit", values = Values(("sealed", "true")) });
var savedSeal = Open(Send(new { action = "save" }).Content!);
Check(FieldValue(savedSeal, "reference") == "000149" &&
    savedSeal.Fields.Single(field => field.Id == "sealed") is { Kind: "boolean", Value: "true", DefaultValue: "false" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == sealAppliedOutput,
    "The standalone seal copy lost its reference, checked state, default, or output.");
const string alertsOffOutput = "Reference 000152\nAlerts: Quiet mode\nHandoff: Log dispatch locally.";
const string alertsOnOutput = "Reference 000152\nAlerts: Dispatch alerts enabled\nHandoff: Notify the next shift.";
var alert = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-alert" });
var alertForm = Open(alert.Content!);
Check(alertForm.Title == "Dispatch alert" && FieldValue(alertForm, "reference") is null &&
    alertForm.Fields.Select(field => field.Id).SequenceEqual(new[] { "alerts", "reference" }) &&
    alertForm.Fields.Single(field => field.Id == "alerts") is { Kind: "boolean", Value: "false", DefaultValue: "false", Optional: false },
    "The imported alert form lost its explicit off default.");
Send(new { action = "edit", values = Values(("reference", "000152")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == alertsOffOutput,
    "The off switch did not render its label and handoff.");
Send(new { action = "edit", values = Values(("alerts", "true")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == alertsOnOutput,
    "The on switch did not render its label and handoff.");
Send(new { action = "edit", values = Values(("alerts", "false")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == alertsOffOutput,
    "Turning the switch off lost its explicit false value.");
Send(new { action = "edit", values = Values(("alerts", "true")) });
var savedAlert = Open(Send(new { action = "save" }).Content!);
Check(FieldValue(savedAlert, "reference") == "000152" &&
    savedAlert.Fields.Single(field => field.Id == "alerts") is { Kind: "boolean", Value: "true", DefaultValue: "false" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == alertsOnOutput,
    "The standalone alert copy lost its reference, on state, default, or output.");
const string weightOutput = "Reference 000153\nWeight: 0012.50 kg\nAllowance: 0.50 kg";
var weight = Send(new { action = "desktop-library-template", content = shelf, id = "dispatch-weight" });
var weightForm = Open(weight.Content!);
Check(weightForm.Title == "Dispatch weight" &&
    weightForm.Fields.Select(field => field.Id).SequenceEqual(new[] { "weight", "allowance", "reference" }) &&
    weightForm.Fields[0] is { Kind: "number", Optional: false, Value: null } &&
    weightForm.Fields[1] is { Kind: "number", Optional: true, Value: "0.50" } &&
    weightForm.Fields[2].Value is null,
    "The imported weight form lost its field order, blank answers, or exact numeric default.");
Send(new { action = "edit", values = Values(("reference", "000153")) });
Reject(new { action = "prepare-output" }, "A missing required weight allowed output.");
foreach (var invalidWeight in new[] { "12kg", "1e309" })
{
    Reject(new { action = "edit", values = Values(("weight", invalidWeight)) },
        $"The migrated number field accepted {invalidWeight}.");
    Reject(new { action = "prepare-output" }, "Rejecting an invalid weight left usable output.");
}
Send(new { action = "edit", values = Values(("weight", "0012.50")) });
Check(Send(new { action = "prepare-output" }).Output?.ClipboardText == weightOutput,
    "The migrated number form normalized the entered weight or its default allowance.");
var savedWeight = Open(Send(new { action = "save" }).Content!);
Check(FieldValue(savedWeight, "reference") == "000153" &&
    savedWeight.Fields[0] is { Kind: "number", Value: "0012.50" } &&
    savedWeight.Fields[1] is { Kind: "number", Optional: true, Value: "0.50" } &&
    Send(new { action = "prepare-output" }).Output?.ClipboardText == weightOutput,
    "The standalone weight copy lost its exact numbers, reference, or output.");
var shipment = Send(new { action = "desktop-library-record", content = shelf, id = shipmentId });
var shipmentForm = Open(shipment.Content!);
Check(shipmentForm.Title == "North Depot shipment" && FieldValue(shipmentForm, "reference") == "000042" &&
    FieldValue(shipmentForm, "destination") == "North Depot" && FieldValue(shipmentForm, "remarks") == "" &&
    FieldValue(shipmentForm, "other") is null && shipmentForm.Instructions?.Contains("Dispatch manifest: MN-0042") == true &&
    Send(new { action = "prepare-output" }).Output!.ClipboardText == "Dispatch 000042 to North Depot.",
    "The imported shipment lost its title, exact values, external reference, or output.");
Reject(new { action = "desktop-library-record", content = v1Shelf, id = shipmentId }, "A version 1 shelf exposed records.");
var workingDraft = Send(new { action = "save" }).Content;
Check(Send(new { action = "desktop-library-snippet", content = shelf, id = gateSnippetId }).Content ==
    "Use the fictional North Depot gate." &&
    Send(new { action = "desktop-library-snippet", content = shelf, id = handoffSnippetId }).Content ==
    "Dispatch handoff — keep {{reference}} literal.\nUse bay 4." &&
    Send(new { action = "save" }).Content == workingDraft,
    "Migrated snippets changed their raw text or the working draft.");
Reject(new { action = "desktop-library-snippet", content = v1Shelf, id = gateSnippetId }, "A version 1 shelf exposed snippets.");
Reject(new { action = "desktop-library-snippet", content = v2Shelf, id = handoffSnippetId }, "A version 2 shelf exposed snippets.");
Reject(new { action = "desktop-library-snippet", content = shelf, id = shipmentId }, "The snippet action returned a Workspace record.");
Send(new { action = "close" });
Check(Send(new { action = "desktop-library-snippet", content = shelf, id = gateSnippetId }).Content ==
    "Use the fictional North Depot gate.", "The snippet needed an open record.");
Reject(new { action = "save" }, "Copying an imported snippet opened a draft.");
Console.WriteLine("PASS Desktop template dropdowns, radios, checkboxes, switches, and numbers, exact comparison, email drafts, records, snippets, appearance, and older shelves");

var lampApp = File.ReadAllText(Path.Combine(root, "examples/apps/lamp.app.json"));
var lampInput = File.ReadAllText(Path.Combine(root, "examples/apps/lamp.record.json"));
FormSnapshot Lamp(string content) =>
    Send(new { action = "open-app-record", app = lampApp, record = content, workspace = "support" }).Form!;
Check(!frontDesk.AssistantEnabled && Lamp(lampInput).AssistantEnabled, "Assistant scope");
AssistanceReview AskLamp()
{
    var requestId = Guid.NewGuid().ToString();
    Send(new { action = "assistant-start", requestId });
    return Send(new { action = "assistant-answer", requestId }).Assistance!;
}
var initialLamp = AskLamp();
Check(initialLamp.Questions.Single() == "Was another outlet tested?" && initialLamp.Evidence.Single().ArticleId == "lamp-7", "Lamp evidence");
Send(new { action = "assistant-cancel", requestId = initialLamp.RequestId });
Reject(new { action = "assistant-accept", requestId = initialLamp.RequestId }, "Dismissed edit");
var pendingLamp = AskLamp();
Send(new { action = "edit", values = Values(("outlet","yes")) });
Reject(new { action = "assistant-accept", requestId = pendingLamp.RequestId }, "Stale edit");
var updatedLamp = AskLamp();
Check(updatedLamp.Questions.Single() == "Did the flicker persist?", "Follow-up");
Send(new { action = "assistant-accept", requestId = updatedLamp.RequestId });
Check(FieldValue(Lamp(Send(new { action = "save" }).Content!), "notes") == updatedLamp.Edit!.Value, "Reopen assisted note");
Send(new { action = "edit", values = Values(("model","Unknown")) });
Check(AskLamp() is { Edit: null, Evidence.Length: 0 }, "Missing evidence");
Console.WriteLine("PASS offline assistance");
