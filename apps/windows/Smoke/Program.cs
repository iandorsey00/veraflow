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
var profile = Example("profiles/maxhub-access-order-detail-sales-model.vfsp");
Check(Send(new { action = "profile", definition = profile }).Profile!.Keys.Contains("sales_model"), "The MAXHUB profile did not load.");
Reject(new { action = "profile", definition = profile.Replace("\"version\": 1", "\"version\": 88") }, "An unsupported profile version was accepted.");
var html = "Version:1.0\r\nStartHTML:0000000000\r\n" + Example("profiles/access-order-detail-demo.html");
var preview = Send(new { action = "profile-paste", definition = profile, text = "Wrapped and unusable", html }).Preview!;
Check(preview.Records.Length == 2 && preview.Records[0].Key == "DEMO-01", "The Access Details table was not matched.");
Check(preview.Records[0].Cells["serial_number"].Quote == "001234" &&
    preview.Records[0].Cells["sales_model"].Quote == "SALES-01" &&
    !preview.Records[1].Cells.ContainsKey("serial_number"), "Cells shifted or the wrong model column was used.");
var mapping = Values(("serial_number", "Serial number"), ("sales_model", "Model number"));
var selected = Send(new { action = "profile-row", index = 1, mapping }).Candidates!;
Check(selected.Length == 1 && selected[0].Alternatives[0].Value == "SALES-02", "Row selection included another record's values.");
Reject(new { action = "profile-row", index = 0, mapping = Values(("sales_model", "Stale Field")) }, "A stale mapping was accepted.");
var duplicate = Send(new { action = "profile-paste", definition = profile, text = "", html = html.Replace("<th>Product Model</th>", "<th>Sales Model</th>") }).Preview!;
Check(duplicate.Records.All(row => !row.Cells.ContainsKey("sales_model")), "A duplicate Sales Model header produced a value.");
var grid = """
    <h3>Access Details (1)</h3>
    <div role="grid"><div role="row"><span role="columnheader">Detail #</span><span role="columnheader">SN</span><span role="columnheader">Sales Model</span></div>
    <div role="row"><span role="gridcell">DEMO-10</span><span role="gridcell">000123</span><span role="gridcell">SALES-10</span></div></div>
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
