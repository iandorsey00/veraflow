using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using VeraFlow.Windows.Engine;

namespace VeraFlow.Windows.Desktop;

internal sealed record RecentForm(string Path, string? Title = null)
{
    [JsonIgnore]
    public string DisplayName => string.IsNullOrWhiteSpace(Title)
        ? System.IO.Path.GetFileNameWithoutExtension(Path)
        : Title;

    public string? ReadLocalTitle(FormEngine engine)
    {
        try
        {
            if (System.IO.Path.GetExtension(Path).ToLowerInvariant() is not (".vft" or ".veraflow" or ".vf") ||
                System.IO.Path.GetPathRoot(Path) is not { } root ||
                new DriveInfo(root).DriveType != DriveType.Fixed)
                return null;

            var content = Files.Read(Path);
            return engine.Send(new { action = "inspect", content }).Source?.Title ?? DisplayName;
        }
        catch (Exception error) when (error is FormException or IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }
}

internal sealed class StoredProfile
{
    public string Definition { get; set; } = "";
    public string Name { get; set; } = "";
    public Dictionary<string, Dictionary<string, string>> Forms { get; set; } = new();
    public HashSet<string> PendingReview { get; set; } = new();
}

internal sealed class LocalSettings
{
    public List<RecentForm> Recent { get; set; } = [];
    public Dictionary<string, StoredProfile> Profiles { get; set; } = new();
    public Dictionary<string, string> SelectedProfiles { get; set; } = new();
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Theme { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? HideLivePreview { get; set; }
    internal static readonly string SettingsDirectory = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VeraFlow", "WindowsPreview");
    private static readonly string SettingsPath = Path.Combine(SettingsDirectory, "settings.json");

    public static LocalSettings Load(string? path = null)
    {
        path ??= SettingsPath;
        if (!File.Exists(path)) return new();
        return JsonSerializer.Deserialize<LocalSettings>(Files.Read(path, 4 * 1024 * 1024)) ?? new();
    }

    public void Save(string? path = null)
    {
        path = Path.GetFullPath(path ?? SettingsPath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        Files.Write(path, JsonSerializer.Serialize(this));
    }

    public void Remember(string path, string? title)
    {
        Recent.RemoveAll(document => StringComparer.OrdinalIgnoreCase.Equals(document.Path, path));
        Recent.Insert(0, new(path, title));
        if (Recent.Count > 12) Recent.RemoveRange(12, Recent.Count - 12);
    }

    public static string Identity(string path) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Path.GetFullPath(path).ToUpperInvariant())));
}

internal static class Files
{
    private static readonly UTF8Encoding Utf8 = new(false, true);
    internal const int FormLimit = 16 * 1024 * 1024;
    internal const int CsvLimit = 64 * 1024 * 1024;
    internal const int AppInputLimit = 4 * 1024 * 1024;

    public static string Read(string path, int limit = FormLimit)
    {
        using var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        if (stream.Length > limit) throw new IOException(Ui.T("This file is too large.", "文件过大。"));
        using var reader = new StreamReader(stream, Utf8, false);
        var text = reader.ReadToEnd();
        return text.Length > 0 && text[0] == '\uFEFF' ? text[1..] : text;
    }

    public static void Append(string path, string expected, string suffix)
    {
        using var stream = File.Open(path, FileMode.Open, FileAccess.ReadWrite, FileShare.Read);
        var length = stream.Length;
        using var reader = new StreamReader(stream, Utf8, false, leaveOpen: true);
        if (length > CsvLimit || !string.Equals(reader.ReadToEnd().TrimStart('\uFEFF'), expected, StringComparison.Ordinal))
            throw new IOException(Ui.T("The CSV changed after preview. Open it again to review the latest rows.", "CSV 在预览后发生变化。请重新打开并检查最新记录。"));
        var bytes = Utf8.GetBytes(suffix);
        if (length + bytes.Length > CsvLimit) throw new IOException(Ui.T("This file is too large.", "文件过大。"));
        try
        {
            stream.Write(bytes);
            stream.Flush(flushToDisk: true);
        }
        catch (IOException)
        {
            stream.SetLength(length);
            throw;
        }
    }

    public static void Write(string path, string content, bool overwrite = true)
    {
        var folder = Path.GetDirectoryName(Path.GetFullPath(path))!;
        var pending = Path.Combine(folder, "." + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var stream = File.Open(pending, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                stream.Write(Utf8.GetBytes(content));
                stream.Flush(flushToDisk: true);
            }
            File.Move(pending, path, overwrite: overwrite);
        }
        finally
        {
            if (File.Exists(pending)) File.Delete(pending);
        }
    }
}
