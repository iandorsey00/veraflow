using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using static VeraFlow.Windows.Desktop.Ui;

namespace VeraFlow.Windows.Desktop;

public partial class MainWindow
{
    private readonly MenuItem appsMenu = new();
    private string libraryPath = Path.Combine(LocalSettings.SettingsDirectory, "apps.json");

    private void SetupAppMenu()
    {
        appsMenu.Header = T("_Apps", "应用");
        ((Menu)FileMenu.Parent).Items.Insert(1, appsMenu);
        appsMenu.SubmenuOpened += (_, e) =>
        {
            if (e.OriginalSource != appsMenu) return;
            appsMenu.Items.Clear();
            Run(PopulateApps);
        };
    }

    private void AppCommand(ItemsControl parent, string title, Action action, string? detail = null)
    {
        var item = new MenuItem { Header = title.Replace("_", "__"), ToolTip = detail };
        item.Click += (_, _) => Run(action);
        parent.Items.Add(item);
    }

    partial void AddBundledApps(MenuItem menu);

    private string[] ReadApps() => File.Exists(libraryPath)
        ? JsonSerializer.Deserialize<string[]>(Files.Read(libraryPath, Files.AppInputLimit)) ?? []
        : [];

    private void SaveApps(IEnumerable<string> paths)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(libraryPath)!);
        Files.Write(libraryPath, JsonSerializer.Serialize(paths.ToArray()));
    }

    private void AddPackage(string file)
    {
        var app = Files.Read(file, Files.AppInputLimit);
        engine.Send(new { action = "inspect-app-package", app });
        var current = ReadApps();
        if (!current.Contains(file, StringComparer.OrdinalIgnoreCase)) SaveApps(current.Append(file));
    }

    private void RemovePackage(string file) =>
        SaveApps(ReadApps().Where(p => !StringComparer.OrdinalIgnoreCase.Equals(p, file)));

    private void PopulateApps()
    {
        AddBundledApps(appsMenu);
        AppCommand(appsMenu, T("Add App…", "添加应用…"), () =>
        {
            var file = PickAppPackage();
            if (file is null) return;
            AddPackage(file);
            Feedback(T("Available in Apps", "应用菜单中可用") + " · " + Path.GetFileName(file));
        });
        var paths = ReadApps();
        if (paths.Length == 0) return;
        appsMenu.Items.Add(new Separator());
        foreach (var file in paths)
        {
            var entry = new MenuItem { Header = Path.GetFileNameWithoutExtension(file).Replace("_", "__"), ToolTip = file };
            appsMenu.Items.Add(entry);
            AppCommand(entry, T("New record…", "新建记录…"), () => NewRecordFor(file));
            AppCommand(entry, T("Open record…", "打开记录…"), () => OpenRecordFor(file));
            AppCommand(entry, T("Remove from VeraFlow…", "从核流中移除…"), () =>
            {
                if (MessageBox.Show(this, file + "\n\n" + T("Remove this shortcut? The package and records will be kept.", "移除此快捷方式？应用包和记录将保留。"),
                    Title, MessageBoxButton.YesNo, MessageBoxImage.Question, MessageBoxResult.No) == MessageBoxResult.Yes)
                    RemovePackage(file);
            });
        }
    }
}
