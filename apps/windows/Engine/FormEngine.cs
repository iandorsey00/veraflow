using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Jint;
using Jint.Native;

namespace VeraFlow.Windows.Engine;

public sealed class FormEngine
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
    private readonly Jint.Engine runtime;
    private readonly JsValue bridge;

    public FormEngine(bool chinese = false)
    {
        runtime = new Jint.Engine(options => options
            .LimitRecursion(400)
            .TimeoutInterval(TimeSpan.FromSeconds(12)));
        runtime.SetValue("hostUtf8Length", (Func<string, int>)Encoding.UTF8.GetByteCount);
        runtime.SetValue("hostReadTables", (Func<string, string, string>)ClipboardTables.Read);
        runtime.SetValue("hostUuid", () => Guid.NewGuid().ToString("D"));
        // The shared form engine uses structuredClone only for JSON form definitions and record metadata.
        runtime.Execute("""
            globalThis.TextEncoder = class { encode(text) { return { length: hostUtf8Length(String(text)) }; } };
            globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));
            globalThis.crypto = { randomUUID: () => hostUuid() };
            """);
        using var resource = typeof(FormEngine).GetTypeInfo().Assembly
            .GetManifestResourceStream("VeraFlowNative.js")
            ?? throw new InvalidOperationException("The shared form engine is missing.");
        using var reader = new StreamReader(resource);
        runtime.Execute(reader.ReadToEnd());
        bridge = runtime.Evaluate(chinese
            ? "VeraFlowNative.createBridge(true)"
            : "VeraFlowNative.createBridge(false)");
    }

    public EngineReply Send(object request)
    {
        // Never compile clipboard or document contents as JavaScript.
        var result = runtime.Invoke(bridge, JsonSerializer.Serialize(request, Json)).AsString();
        var reply = JsonSerializer.Deserialize<EngineReply>(result, Json)
            ?? throw new InvalidOperationException("The form engine returned an empty reply.");
        if (reply.Error is { } error) throw new FormException(error);
        return reply;
    }
}

public sealed class FormException(string message) : Exception(message);
public sealed record Choice(string Id, string Label)
{
    public override string ToString() => Label;
}

public sealed record Field(
    string Id, string Label, string? Instructions, string Kind, bool Multiline, bool Optional,
    Choice[] Options, string? Value, string Status, bool NeedsValue, bool NeedsCheck);
public sealed record FormStep(string Title, int Index, int Count, bool Ready);
public sealed record CsvPosition(int Index, int Count);
public sealed record GuidedItem(
    string Id, string Label, string Status, string StatusLabel, string? Text, bool? Boolean, bool Manual)
{
    public bool CanCopy => !Manual && (Status is "prepared" or "verified") && !string.IsNullOrWhiteSpace(Text);
}

public sealed record FormSnapshot(
    string Title, string? Instructions, string Workflow, bool Snippets, bool ReadOnly,
    Field[] Fields, Choice[] Outputs, string? OutputId, string? OutputInstructions,
    GuidedItem[] Items, FormStep? Step, CsvPosition? Csv);
public sealed record SourceInfo(string? Workflow, string? Csv, string? Append);
public sealed record OutputFile(string Text, string Filename);
public sealed record OutputSection(string Id, string Label, string Text);
public sealed record PreparedOutput(
    string Id, string Label, OutputSection[] Sections, string ClipboardText, OutputFile TextFile, OutputFile? IphoneFile);
public sealed record Profile(string Id, string Name, string[] Keys);
public sealed record Evidence(string Quote, int? Line);
public sealed record SourceRow(string? Key, int? Line, string? Issue, Dictionary<string, Evidence> Cells);
public sealed record SourcePreview(string? Method, string? Section, string? Issue, SourceRow[] Records);
public sealed record Alternative(string Value, string Origin, Evidence[] Evidence);
public sealed record Candidate(string Id, string Label, string? Current, string Status, Alternative[] Alternatives, bool Clear);
public sealed record AppendPlan(string[] Headers, string[] Cells, string Suffix, int? Duplicate, int Row);
public sealed record EngineReply(
    string? Error, FormSnapshot? Form, SourceInfo? Source, bool? Changed, bool? Matched,
    PreparedOutput? Output, string? Content, string? Filename, Profile? Profile, SourcePreview? Preview,
    Candidate[]? Candidates, AppendPlan? Append, string[]? Required);
