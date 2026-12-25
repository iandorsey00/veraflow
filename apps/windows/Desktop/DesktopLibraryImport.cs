using System.IO;
using VeraFlow.Windows.Engine;

namespace VeraFlow.Windows.Desktop;

internal sealed class DesktopLibraryImport(string path, FormEngine engine)
{
    public bool Exists => File.Exists(path);

    public (DateTime LastWriteTime, DateTime CreationTime, long Length)? FileStamp()
    {
        var info = new FileInfo(path);
        return info.Exists ? (info.LastWriteTimeUtc, info.CreationTimeUtc, info.Length) : null;
    }

    public DesktopLibraryMigration Import(string source)
    {
        using var gate = Lock();
        try
        {
            if (Exists)
                throw new IOException(Ui.T("Roll back the active Desktop import before importing another library.",
                    "请先回退当前桌面版导入，再导入其他资料库。"));
            var result = engine.Send(new { action = "desktop-library-prepare", content = Files.Read(source) });
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            Files.Write(path, result.Content!, overwrite: false);
            return result.Migration!;
        }
        finally { gate.ReleaseMutex(); }
    }

    public (string Content, DesktopLibraryMigration Migration) Browse()
    {
        var content = Files.Read(path);
        return (content, engine.Send(new { action = "desktop-library-browse", content }).Migration!);
    }

    public void RollBack(string expected)
    {
        using var gate = Lock();
        try
        {
            if (!string.Equals(Browse().Content, expected, StringComparison.Ordinal))
                throw new IOException(Ui.T("The Desktop import changed. Review the current shelf before rolling it back.",
                    "桌面版导入已更改。回退前请检查当前模板库。"));
            File.Delete(path);
        }
        finally { gate.ReleaseMutex(); }
    }

    private Mutex Lock()
    {
        var gate = new Mutex(false, "VeraFlow.WindowsPreview.DesktopImport." + LocalSettings.Identity(path));
        try
        {
            if (gate.WaitOne(TimeSpan.FromSeconds(15))) return gate;
        }
        catch (AbandonedMutexException) { return gate; }
        catch
        {
            gate.Dispose();
            throw;
        }
        gate.Dispose();
        throw new IOException(Ui.T("The Desktop import is busy. Try again.", "桌面版资料库导入正在使用中，请重试。"));
    }
}
