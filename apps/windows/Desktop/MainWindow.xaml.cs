using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Threading;
using Microsoft.Win32;
using VeraFlow.Windows.Engine;
using static VeraFlow.Windows.Desktop.Ui;
using WpfThemeMode = System.Windows.ThemeMode;

namespace VeraFlow.Windows.Desktop;

public partial class MainWindow : Window
{
    private const double SideBySideWidth = 900;
    private sealed record Editor(Control Control, Func<string?> Value, TextBlock State, Button? Verify);
    private sealed record AppRecordFiles(string AppPath, string? RecordPath);
    private readonly LocalSettings settings;
    private readonly FormEngine engine = new(Chinese);
    private readonly Dictionary<string, Editor> editors = new(StringComparer.Ordinal);
    private readonly ContextMenu recentMenu = new() { Placement = PlacementMode.Bottom };
    private readonly bool smoke;
    private DesktopLibraryImport? desktopImport;
    private (DateTime LastWriteTime, DateTime CreationTime, long Length)? desktopImportStamp;
    private DesktopLibraryPreferences? importedPreferences;
    private FormSnapshot? form;
    private PreparedOutput? output;
    private OutputPreview? outputPreview;
    private bool? reviewPreviewPreference;
    private bool previewNeedsCommit;
    private string? previewProblem;
    private string? path;
    private AppRecordFiles? appRecordFiles;
    private bool importedDesktopRecord;
    private bool dirty;
    private bool updating;
    private bool closingConfirmed;
    private int guidedIndex;
    private string? smokeClipboard;
    private string? smokeSaveCopyPath;

    public MainWindow(bool smoke = false) : this(smoke, null, null) { }

    private MainWindow(bool smoke, string? settingsPath, string? shelfPath)
    {
        this.smoke = smoke;
        if (!smoke || shelfPath is not null)
            desktopImport = new(shelfPath ?? Path.Combine(LocalSettings.SettingsDirectory, "desktop-library-import.json"), engine);
        InitializeComponent();
        string? loadError = null;
        try { settings = smoke && settingsPath is null ? new() : LocalSettings.Load(settingsPath); }
        catch (Exception error)
        {
            settings = new();
            loadError = error.Message;
        }
        FilePalette.Apply(Resources);
        Translate();
        SetupAppMenu();
        UpdateRecentButtons();
        UpdateDesktopImportMenu();
        var importError = ReloadDesktopAppearance(force: true);
        FileMenu.SubmenuOpened += (_, _) => UpdateDesktopImportMenu();
        OpenRecentButton.ContextMenu = recentMenu;
        OpenRecentButton.ContextMenuOpening += (_, _) => PopulateRecentMenu();
        Render();
        if ((loadError ?? importError) is { } errorMessage) Feedback(errorMessage);
        Shortcut(Key.O, ModifierKeys.Control, PickForm);
        Shortcut(Key.S, ModifierKeys.Control, () => SaveCopy());
        Shortcut(Key.W, ModifierKeys.Control, CloseForm);
        Shortcut(Key.Enter, ModifierKeys.Control, PrimaryAction);
        Shortcut(Key.E, ModifierKeys.Control | ModifierKeys.Shift, Extract);
        Loaded += async (_, _) =>
        {
            if (form is null) OpenWelcome.Focus();
            if (!smoke) await RestoreRecentTitles();
        };
        Activated += (_, _) => Run(() =>
        {
            UpdateDesktopImportMenu();
            if (ReloadDesktopAppearance() is { } error) Feedback(error);
        });
    }

    private void Translate()
    {
        Title = T("VeraFlow for Windows", "Windows 版核流");
        FileMenu.Header = T("_File", "文件");
        OpenMenu.Header = T("_Open Form…", "打开表单…");
        OpenAppRecordMenu.Header = T("Open _App Record…", "打开 App 记录…");
        NewAppRecordMenu.Header = T("New App _Record…", "新建 App 记录…");
        NewMenu.Header = T("_New Form…", "新建表单…");
        OpenJsonMenu.Header = T("Open _JSON / JSON5…", "打开 JSON / JSON5…");
        SaveMenu.Header = T("_Save Copy…", "保存副本…");
        CloseMenu.Header = T("_Close Form", "关闭表单");
        DesktopMenu.Header = T("Open in VeraFlow Desktop…", "在核流桌面版中打开…");
        ImportDesktopMenu.Header = T("_Import Desktop Library…", "导入桌面版资料库…");
        OpenImportedTemplateMenu.Header = T("Open Imported _Template…", "打开已导入的模板…");
        OpenImportedRecordMenu.Header = T("Open Imported Re_cord…", "打开已导入的记录…");
        CopyImportedSnippetMenu.Header = T("Copy Imported _Snippet…", "复制已导入的片段…");
        RollBackDesktopImportMenu.Header = T("_Roll Back Desktop Import…", "回退桌面版导入…");
        ToolsMenu.Header = T("_Tools", "工具");
        ExtractMenu.Header = T("_Extract from source…", "从来源提取…");
        ExportMenu.Header = T("Save record as _JSON…", "将记录保存为 JSON…");
        SpreadsheetMenu.Header = T("Copy _spreadsheet row", "复制电子表格行");
        AppendMenu.Header = T("_Append to CSV…", "追加到 CSV…");
        CollectionMenu.Header = T("Collect missing _information…", "收集缺失信息…");
        ResponseMenu.Header = T("Import collection _response…", "导入收集回复…");
        RequestsMenu.Header = T("Manage open requests…", "管理开放请求…");
        ViewMenu.Header = T("_View", "视图");
        SystemThemeMenu.Header = T("_System", "跟随系统");
        LightThemeMenu.Header = T("_Light", "浅色");
        DarkThemeMenu.Header = T("_Dark", "深色");
        AdaptivePreviewMenu.Header = T("_Adaptive", "随窗口宽度调整");
        ShowPreviewMenu.Header = T("_Show", "显示");
        HidePreviewMenu.Header = T("_Hide", "隐藏");
        ClearRecentsMenu.Header = T("Clear recent forms…", "清除最近打开的表单…");
        HelpMenu.Header = T("_Help", "帮助");
        AboutMenu.Header = T("_About VeraFlow…", "关于核流…");
        OpenButton.Content = T("Open Form…", "打开表单…");
        OpenRecentButton.Content = OpenRecentWelcome.Content = T("Open Recent", "打开最近使用的表单");
        WelcomeTitle.Text = T("Forms & files", "表单与文件");
        WelcomeHelp.Text = T("Open a file, start something new, or drop a file here.", "打开文件、新建项目或将文件拖到此处。");
        FormsHeading.Text = T("Forms", "表单");
        RecordsHeading.Text = T("App Records", "应用记录");
        RecentHeading.Text = T("Recent forms", "最近使用的表单");
        FileTile(OpenWelcome, "\uE8E5", T("Open Form", "打开表单"), T("Fill out an existing form", "填写已有表单"));
        FileTile(NewWelcome, "\uE710", T("New Form", "新建表单"), T("Design a form from scratch", "从头设计表单"));
        FileTile(OpenAppRecordWelcome, "\uE8B7", T("Open App Record", "打开应用记录"), T("Continue a saved record", "继续处理已保存的记录"));
        FileTile(NewAppRecordWelcome, "\uE8A5", T("New App Record", "新建应用记录"), T("Choose an App to start a record", "选择应用以创建记录"));
        ExtractButton.Content = T("Extract from source…", "从来源提取…");
        SaveButton.Content = T("Save Copy…", "保存副本…");
        AutomationProperties.SetName(OutputPicker, T("Output", "输出"));
        ReviewTab.Header = T("Review", "审阅");
        OutputTab.Header = T("Output", "输出");
        GuidedTab.Header = T("Guided Entry", "引导式填写");
        CopyOutputButton.Content = T("Copy Output", "复制输出");
        CopyOutputButton.ToolTip = T("Copy the selected output (Ctrl+Enter)", "复制所选输出（Ctrl+Enter）");
        AutomationProperties.SetAcceleratorKey(CopyOutputButton, "Ctrl+Enter");
        Previous.Content = T("Previous", "上一步");
        Next.Content = T("Next", "下一步");
    }

    private void Shortcut(Key key, ModifierKeys modifiers, Action action)
    {
        var command = new RoutedCommand();
        CommandBindings.Add(new CommandBinding(command, (_, _) => Run(action)));
        InputBindings.Add(new KeyBinding(command, key, modifiers));
    }

    private void Run(Action action)
    {
        try { action(); }
        catch (Exception error) { Feedback(error.Message); }
    }

    private void Feedback(string message) => Status.Text = message;

    internal void OpenPath(string path) => Run(() => LoadPath(path));

    private void LoadPath(string requestedPath)
    {
        if (!CanLeave()) return;
        var target = Path.GetFullPath(requestedPath);
        var extension = Path.GetExtension(target);
        var name = Path.GetFileNameWithoutExtension(target);
        EngineReply reply;
        if (extension.Equals(".csv", StringComparison.OrdinalIgnoreCase))
            reply = engine.Send(new { action = "open-csv", name, text = Files.Read(target, Files.CsvLimit) });
        else if (extension.Equals(".json", StringComparison.OrdinalIgnoreCase) || extension.Equals(".json5", StringComparison.OrdinalIgnoreCase))
            reply = engine.Send(new { action = "open-json", name, text = Files.Read(target, 1024 * 1024) });
        else
        {
            if (!extension.Equals(".vft", StringComparison.OrdinalIgnoreCase) &&
                !extension.Equals(".vf", StringComparison.OrdinalIgnoreCase) &&
                !extension.Equals(".veraflow", StringComparison.OrdinalIgnoreCase))
                throw new FormException(T("Choose a .vft, .veraflow, .vf, .csv, .json, or .json5 file.", "请选择 .vft、.veraflow、.vf、.csv、.json 或 .json5 文件。"));
            var content = Files.Read(target);
            var info = engine.Send(new { action = "inspect", content }).Source!;
            string? csv = null;
            if (info.Workflow == "csv")
            {
                var selectedCsv = ConfirmedLinkedCsv(target, info.Csv);
                if (selectedCsv is null) return;
                csv = Files.Read(selectedCsv, Files.CsvLimit);
            }
            reply = engine.Send(new { action = "open", name, content, csv });
        }
        ShowForm(reply.Form!, target);
    }

    private string? ConfirmedLinkedCsv(string formPath, string? attached)
    {
        if (attached is not null)
        {
            var directory = Path.GetDirectoryName(formPath)!;
            var linked = Path.GetFullPath(Path.Combine(directory, attached));
            var relative = Path.GetRelativePath(directory, linked);
            if (!Path.IsPathRooted(relative) && relative != ".." && !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                && Path.GetExtension(linked).Equals(".csv", StringComparison.OrdinalIgnoreCase)
                && File.Exists(linked) && MessageBox.Show(this,
                    T("Read the linked CSV file?", "读取关联的 CSV 文件？") + "\n" + linked,
                    Title, MessageBoxButton.YesNo, MessageBoxImage.Question) == MessageBoxResult.Yes)
                return linked;
        }
        var picker = new OpenFileDialog { Filter = "CSV (*.csv)|*.csv" };
        return picker.ShowDialog(this) == true ? picker.FileName : null;
    }

    private void PickForm()
    {
        var picker = new OpenFileDialog
        {
            Filter = T("Supported files", "支持的文件") + "|*.vft;*.veraflow;*.vf;*.csv;*.json;*.json5|VeraFlow (*.vft;*.veraflow;*.vf)|*.vft;*.veraflow;*.vf|CSV (*.csv)|*.csv|JSON (*.json;*.json5)|*.json;*.json5"
        };
        if (picker.ShowDialog(this) == true) LoadPath(picker.FileName);
    }

    private string? PickAppPackage()
    {
        var package = new OpenFileDialog
        {
            Filter = T("VeraFlow App packages", "VeraFlow App 软件包") + "|*.vfa;*.veraflowapp;*.json",
            Title = T("Choose an App package", "选择 App 软件包")
        };
        return package.ShowDialog(this) == true ? Path.GetFullPath(package.FileName) : null;
    }

    private void PickAppRecord()
    {
        var appPath = PickAppPackage();
        if (appPath is not null) OpenRecordFor(appPath);
    }

    private void OpenRecordFor(string appPath)
    {
        var picker = new OpenFileDialog
        {
            Filter = "JSON (*.json)|*.json",
            Title = T("Choose an App Record", "选择 App 记录")
        };
        if (picker.ShowDialog(this) != true) return;
        var recordPath = Path.GetFullPath(picker.FileName);
        var input = new AppRecordFiles(appPath, recordPath);
        var app = Files.Read(input.AppPath, Files.AppInputLimit);
        var record = Files.Read(recordPath, Files.AppInputLimit);
        var workspaces = engine.Send(new { action = "inspect-app-record", app, record }).AppWorkspaces!;
        var selected = SelectAppWorkspace(workspaces);
        if (selected is null || !CanLeave()) return;
        OpenAppRecord(input, app, record, selected);
    }

    private void PickNewAppRecord()
    {
        var appPath = PickAppPackage();
        if (appPath is not null) NewRecordFor(appPath);
    }

    private void NewRecordFor(string appPath)
    {
        var app = Files.Read(appPath, Files.AppInputLimit);
        var workspaces = engine.Send(new { action = "inspect-app-package", app }).AppWorkspaces!;
        var selected = SelectAppWorkspace(workspaces, T("Create Record", "创建记录"));
        if (selected is null || !CanLeave()) return;
        CreateAppRecord(appPath, app, selected);
    }

    private string? SelectAppWorkspace(Choice[] workspaces, string? accept = null) =>
        workspaces.Length == 1 ? workspaces[0].Id :
        ChooseItem(workspaces, T("Choose a workspace", "选择工作区"), T("Workspace", "工作区"), accept ?? T("Open Record", "打开记录"));

    private string? ChooseItem(Choice[] choices, string title, string label, string accept, string? summary = null)
    {
        var panel = new StackPanel { Margin = new Thickness(20) };
        if (summary is not null) panel.Children.Add(Text(summary, secondary: true));
        var picker = new ComboBox { ItemsSource = choices, DisplayMemberPath = nameof(Choice.Label) };
        Label(panel, label, picker);
        panel.Children.Add(picker);
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 10, 0, 0) };
        panel.Children.Add(actions);
        var dialog = Dialog(this, title, panel);
        var open = Button(accept, () => dialog.DialogResult = true);
        open.IsDefault = true;
        open.IsEnabled = false;
        picker.SelectionChanged += (_, _) => open.IsEnabled = picker.SelectedItem is Choice;
        actions.Children.Add(new Button { Content = Cancel, IsCancel = true, Margin = new Thickness(0, 0, 8, 6) });
        actions.Children.Add(open);
        dialog.Loaded += (_, _) => picker.Focus();
        return dialog.ShowDialog() == true && picker.SelectedItem is Choice choice ? choice.Id : null;
    }

    private void OpenAppRecord(AppRecordFiles input, string app, string record, string workspace)
    {
        var snapshot = engine.Send(new { action = "open-app-record", app, record, workspace }).Form!;
        ShowForm(snapshot, input.RecordPath, appFiles: input);
        ShowAppCredit(app, input.AppPath);
    }

    private void CreateAppRecord(string appPath, string app, string workspace)
    {
        var snapshot = engine.Send(new { action = "create-app-record", app, workspace }).Form!;
        ShowForm(snapshot, sourcePath: null, appFiles: new(appPath, RecordPath: null));
        ShowAppCredit(app, appPath);
    }

    private void ShowAppCredit(string package, string file)
    {
        var name = Path.GetFileNameWithoutExtension(file);
        try
        {
            using var json = System.Text.Json.JsonDocument.Parse(package);
            if (json.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object &&
                json.RootElement.TryGetProperty("experience", out var info) &&
                info.ValueKind == System.Text.Json.JsonValueKind.Object &&
                info.TryGetProperty("name", out var title) && title.ValueKind == System.Text.Json.JsonValueKind.String &&
                !string.IsNullOrWhiteSpace(title.GetString()))
                name = title.GetString();
        }
        catch (System.Text.Json.JsonException) { /* Use the filename for nonstandard JSON. */ }
        var version = typeof(MainWindow).Assembly.GetName().Version!.ToString(3);
        AppCreditPrefix.Text = name + T(" was built with ", " 使用 ");
        AppCreditVersion.Text = " " + version + T(".", " 构建。");
    }

    private void OpenRepository(object sender, System.Windows.Navigation.RequestNavigateEventArgs e)
    {
        e.Handled = true;
        Run(() => Process.Start(new ProcessStartInfo(e.Uri.AbsoluteUri) { UseShellExecute = true }));
    }

    private void UpdateDesktopImportMenu()
    {
        ImportDesktopMenu.IsEnabled = desktopImport is { Exists: false };
        OpenImportedTemplateMenu.IsEnabled = OpenImportedRecordMenu.IsEnabled =
            CopyImportedSnippetMenu.IsEnabled = RollBackDesktopImportMenu.IsEnabled = desktopImport is { Exists: true };
    }

    private static string ImportSummary(DesktopLibraryMigration migration)
    {
        var summary = T($"Imported {migration.Templates.Length} templates, {migration.Records?.Length ?? 0} records, and {migration.Snippets?.Length ?? 0} snippets. Skipped {migration.Skipped} templates.",
            $"已导入 {migration.Templates.Length} 个模板、{migration.Records?.Length ?? 0} 条记录及 {migration.Snippets?.Length ?? 0} 个片段，已跳过 {migration.Skipped} 个模板。");
        var preferences = (migration.Preferences?.Theme is null ? 0 : 1) + (migration.Preferences?.HideLivePreview is null ? 0 : 1);
        return preferences == 0 ? summary : summary + " " +
            T($"Applied {preferences} appearance preferences.", $"已应用 {preferences} 项外观设置。");
    }

    private bool? EffectiveHideLivePreview => importedPreferences?.HideLivePreview ?? settings.HideLivePreview;

#pragma warning disable WPF0001 // This .NET 10 preview uses WPF's Fluent theme API.
    private static WpfThemeMode ApplicationTheme
    {
        get => Application.Current.ThemeMode;
        set => Application.Current.ThemeMode = value;
    }
#pragma warning restore WPF0001

    private void ApplyAppearance()
    {
        var mode = (importedPreferences?.Theme ?? settings.Theme) switch
        {
            "LIGHT" => WpfThemeMode.Light,
            "DARK" => WpfThemeMode.Dark,
            _ => WpfThemeMode.System
        };
        if (ApplicationTheme != mode) ApplicationTheme = mode;
        FilePalette.Apply(Resources, mode == WpfThemeMode.System ? null : mode == WpfThemeMode.Dark);
        SystemThemeMenu.IsChecked = mode == WpfThemeMode.System;
        LightThemeMenu.IsChecked = mode == WpfThemeMode.Light;
        DarkThemeMenu.IsChecked = mode == WpfThemeMode.Dark;
        ThemeMenu.IsEnabled = importedPreferences?.Theme is null;
        var themeLabel = mode == WpfThemeMode.Light ? T("Light", "浅色") :
            mode == WpfThemeMode.Dark ? T("Dark", "深色") : T("System", "跟随系统");
        ThemeMenu.Header = T("_Theme", "主题") + (ThemeMenu.IsEnabled ? "" : $" ({themeLabel})");
        ThemeMenu.ToolTip = ThemeMenu.IsEnabled ? null : T("Using the imported Desktop theme.", "正在使用导入的桌面版主题。");

        var hide = EffectiveHideLivePreview;
        AdaptivePreviewMenu.IsChecked = hide is null;
        ShowPreviewMenu.IsChecked = hide is false;
        HidePreviewMenu.IsChecked = hide is true;
        PreviewDefaultMenu.IsEnabled = importedPreferences?.HideLivePreview is null;
        var previewLabel = hide is true ? T("Hide", "隐藏") : T("Show", "显示");
        PreviewDefaultMenu.Header = T("Review _Preview by Default", "审阅预览默认设置") +
            (PreviewDefaultMenu.IsEnabled ? "" : $" ({previewLabel})");
        PreviewDefaultMenu.ToolTip = PreviewDefaultMenu.IsEnabled ? null :
            T("Using the imported Desktop preview preference.", "正在使用导入的桌面版预览设置。");
        if (form is not null) RenderReviewPreview();
    }

    private string? ReloadDesktopAppearance(bool force = false)
    {
        string? error = null;
        try
        {
            var stamp = desktopImport?.FileStamp();
            if (!force && stamp == desktopImportStamp) return null;
            importedPreferences = stamp is null ? null : desktopImport!.Browse().Migration.Preferences;
            desktopImportStamp = stamp;
        }
        catch (Exception)
        {
            desktopImportStamp = null;
            importedPreferences = null;
            error = T("The Desktop import could not be read. Showing Windows appearance preferences.",
                "无法读取桌面版导入。正在使用 Windows 版外观设置。");
        }
        ApplyAppearance();
        return error;
    }

    private void ImportDesktopLibrary(string source)
    {
        var migration = desktopImport!.Import(source);
        UpdateDesktopImportMenu();
        Feedback(ReloadDesktopAppearance(force: true) ?? ImportSummary(migration));
    }

    private void PickDesktopLibrary()
    {
        var picker = new OpenFileDialog { Filter = "JSON (*.json)|*.json", Title = T("Choose a Desktop library", "选择桌面版资料库") };
        if (picker.ShowDialog(this) == true) ImportDesktopLibrary(picker.FileName);
    }

    private (string Content, DesktopLibraryMigration Migration)? BrowseDesktopImport()
    {
        if (desktopImport is { Exists: true } shelf) return shelf.Browse();
        UpdateDesktopImportMenu();
        Feedback(T("Import a Desktop library first.", "请先导入桌面版资料库。"));
        return null;
    }

    private static Choice[] DesktopLibraryChoices(DesktopLibraryItem[] items)
    {
        var groups = items.ToLookup(item => (item.Folder, item.Name));
        return items.Select(item =>
        {
            var label = string.IsNullOrWhiteSpace(item.Folder) ? item.Name : $"{item.Folder} / {item.Name}";
            if (groups[(item.Folder, item.Name)].Count() > 1) label += $" ({item.Id})";
            return new Choice(item.Id, label);
        }).ToArray();
    }

    private void OpenImportedForm(bool record)
    {
        if (BrowseDesktopImport() is not { } current) return;
        var (snapshot, migration) = current;
        var items = record ? migration.Records ?? [] : migration.Templates;
        if (items.Length == 0)
        {
            Feedback(record ? T("There are no records in this import.", "此次导入没有记录。") :
                T("There are no templates in this import.", "此次导入没有模板。"));
            return;
        }
        var choices = DesktopLibraryChoices(items);
        var id = record
            ? ChooseItem(choices, T("Open Imported Record", "打开已导入的记录"), T("Record", "记录"),
                T("Open Record", "打开记录"), ImportSummary(migration))
            : ChooseItem(choices, T("Open Imported Template", "打开已导入的模板"), T("Template", "模板"),
                T("Open Template", "打开模板"), ImportSummary(migration));
        if (id is null || !CanLeave()) return;
        var action = record ? "desktop-library-record" : "desktop-library-template";
        var content = engine.Send(new { action, content = snapshot, id }).Content!;
        var name = items.Single(item => item.Id == id).Name;
        ShowForm(engine.Send(new { action = "open", content, name }).Form!, null, importedRecord: record);
    }

    private void CopyImportedSnippet()
    {
        if (BrowseDesktopImport() is not { } current) return;
        var (snapshot, migration) = current;
        if (migration.Snippets is not { Length: > 0 } snippets)
        {
            Feedback(T("There are no snippets in this import.", "此次导入没有片段。"));
            return;
        }
        var id = ChooseItem(DesktopLibraryChoices(snippets), T("Copy Imported Snippet", "复制已导入的片段"),
            T("Snippet", "片段"), T("Copy Snippet", "复制片段"), ImportSummary(migration));
        if (id is null) return;
        var result = engine.Send(new { action = "desktop-library-snippet", content = snapshot, id });
        CopyText(result.Content!);
    }

    private void ConfirmDesktopImportRollback()
    {
        var shelf = desktopImport!;
        var (snapshot, migration) = shelf.Browse();
        var panel = new StackPanel { Margin = new Thickness(20) };
        panel.Children.Add(Text(T("Remove the imported templates, records, and snippets? You can continue editing the open form after rollback.",
            "移除已导入的模板、记录和片段？回退后仍可继续编辑当前表单。")));
        panel.Children.Add(Text(ImportSummary(migration), secondary: true));
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 10, 0, 0) };
        panel.Children.Add(actions);
        var dialog = Dialog(this, T("Roll Back Desktop Import", "回退桌面版导入"), panel, 460);
        var cancel = Button(Cancel, () => dialog.DialogResult = false);
        cancel.IsCancel = cancel.IsDefault = true;
        actions.Children.Add(cancel);
        actions.Children.Add(Button(T("Roll Back", "回退"), () => dialog.DialogResult = true));
        if (dialog.ShowDialog() != true) return;
        shelf.RollBack(snapshot);
        UpdateDesktopImportMenu();
        Feedback(ReloadDesktopAppearance(force: true) ?? T("Desktop import rolled back.", "已回退桌面版导入。"));
    }

    private void ShowForm(FormSnapshot snapshot, string? sourcePath, bool newForm = false,
        AppRecordFiles? appFiles = null, bool importedRecord = false)
    {
        path = sourcePath;
        appRecordFiles = appFiles;
        importedDesktopRecord = importedRecord;
        form = snapshot;
        output = null;
        outputPreview = null;
        reviewPreviewPreference = null;
        previewNeedsCommit = false;
        guidedIndex = 0;
        dirty = newForm;
        editors.Clear();
        Render();
        if (sourcePath is not null && appFiles is null)
        {
            settings.Remember(sourcePath, snapshot.Title);
            SaveSettings();
        }
        Tabs.SelectedItem = ReviewTab;
        Feedback("");
        editors.Values.FirstOrDefault()?.Control.Focus();
    }

    private bool HasPendingEdits() => dirty || form is not null &&
        form.Fields.Any(field => editors.TryGetValue(field.Id, out var editor) && field.Value != editor.Value());

    private bool CanLeave()
    {
        if (!HasPendingEdits()) return true;
        var dialog = new StackPanel { Margin = new Thickness(20) };
        dialog.Children.Add(Text(T("Save a copy before closing this form?", "关闭表单前保存副本？")));
        var buttons = new WrapPanel { Margin = new Thickness(0, 10, 0, 0) };
        dialog.Children.Add(buttons);
        var window = Dialog(this, Title, dialog, 460);
        var save = false;
        var discard = false;
        buttons.Children.Add(Button(T("Save Copy…", "保存副本…"), () => { save = true; window.DialogResult = true; }));
        buttons.Children.Add(Button(T("Discard changes", "放弃更改"), () => { discard = true; window.DialogResult = true; }));
        var cancel = Button(Cancel, () => window.DialogResult = false);
        cancel.IsCancel = true;
        buttons.Children.Add(cancel);
        return window.ShowDialog() == true && (discard || save && SaveCopy());
    }

    private void CloseForm()
    {
        if (form is null || !CanLeave()) return;
        engine.Send(new { action = "close" });
        form = null;
        path = null;
        appRecordFiles = null;
        importedDesktopRecord = false;
        dirty = false;
        output = null;
        outputPreview = null;
        previewNeedsCommit = false;
        editors.Clear();
        Feedback("");
        Render();
        OpenWelcome.Focus();
    }

    private bool SaveCopy()
    {
        if (form is null || form.Snippets) return false;
        CommitEditors();
        var result = engine.Send(new { action = "save" });
        var linked = form.AppRecord is not null;
        var picker = new SaveFileDialog
        {
            Filter = linked ? "JSON (*.json)|*.json" : "VeraFlow (*.veraflow)|*.veraflow",
            FileName = result.Filename,
            DefaultExt = linked ? ".json" : ".veraflow",
            OverwritePrompt = !linked && !importedDesktopRecord
        };
        var selectedPath = smokeSaveCopyPath ?? (picker.ShowDialog(this) == true ? picker.FileName : null);
        if (string.IsNullOrEmpty(selectedPath)) return false;
        SaveCopyTo(selectedPath, result);
        return true;
    }

    private void SaveCopyTo(string selectedPath, EngineReply result)
    {
        var target = Path.GetFullPath(selectedPath);
        if (appRecordFiles is { } inputs)
        {
            if (!Path.GetExtension(target).Equals(".json", StringComparison.OrdinalIgnoreCase))
                throw new IOException(T("Save the App Record as a .json file.", "请将 App 记录保存为 .json 文件。"));
            if (StringComparer.OrdinalIgnoreCase.Equals(target, inputs.AppPath) ||
                StringComparer.OrdinalIgnoreCase.Equals(target, inputs.RecordPath))
                throw new IOException(T("Choose a new file for the App Record copy.", "请选择新文件保存 App 记录副本。"));
        }
        if (importedDesktopRecord && !Path.GetExtension(target).Equals(".veraflow", StringComparison.OrdinalIgnoreCase))
            throw new IOException(T("Save the imported record as a .veraflow file.", "请将已导入的记录保存为 .veraflow 文件。"));
        if (path is not null && StringComparer.OrdinalIgnoreCase.Equals(target, path))
            throw new IOException(T("Choose a different file for the copy.", "请选择不同的文件保存副本。"));
        Files.Write(target, result.Content!, overwrite: appRecordFiles is null && !importedDesktopRecord);
        RememberCopy(target);
        Feedback(form?.AppRecord is null
            ? T("Saved a prefilled copy.", "已保存预填副本。")
            : T("Saved an App Record copy.", "已保存 App 记录副本。"));
    }

    private void RememberCopy(string selectedPath)
    {
        var oldIdentity = path is null ? null : LocalSettings.Identity(path);
        path = Path.GetFullPath(selectedPath);
        var identity = LocalSettings.Identity(path);
        if (oldIdentity is not null)
        {
            foreach (var profile in settings.Profiles.Values)
            {
                if (profile.Forms.TryGetValue(oldIdentity, out var binding))
                    profile.Forms[identity] = new(binding);
                if (profile.PendingReview.Contains(oldIdentity)) profile.PendingReview.Add(identity);
            }
            if (settings.SelectedProfiles.TryGetValue(oldIdentity, out var selected))
                settings.SelectedProfiles[identity] = selected;
        }
        if (form?.AppRecord is null) settings.Remember(path, form?.Title);
        dirty = false;
        SaveSettings();
    }

    internal bool HasDraft => HasPendingEdits();
    internal void ConfigureReturn(Window owner, string app)
    {
        if (Owner != owner || string.IsNullOrWhiteSpace(app)) return;
        ReturnLabel.Text = T("Back to ", "返回") + app;
        AutomationProperties.SetName(ReturnButton, ReturnLabel.Text);
        ReturnBar.Visibility = Visibility.Visible;
    }
    private void ReturnToApp(object sender, RoutedEventArgs e)
    {
        if (Owner is not { } owner) return;
        Hide();
        if (owner.WindowState == WindowState.Minimized) owner.WindowState = WindowState.Normal;
        owner.Activate();
    }
    private void FileTile(Button button, string glyph, string title, string detail)
    {
        var line = new DockPanel();
        var icon = new TextBlock { Text = glyph, FontFamily = new System.Windows.Media.FontFamily("Segoe MDL2 Assets"),
            FontSize = 19, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center };
        icon.SetResourceReference(ForegroundProperty, "Blue");
        var badge = new Border { Child = icon, Width = 40, Height = 40, CornerRadius = new CornerRadius(11),
            Margin = new Thickness(0,0,14,0), VerticalAlignment = VerticalAlignment.Center };
        badge.SetResourceReference(BackgroundProperty, "Tint");
        line.Children.Add(badge);
        var labels = new StackPanel();
        labels.Children.Add(new TextBlock { Text = title, TextWrapping = TextWrapping.Wrap, FontSize = 16, FontWeight = FontWeights.SemiBold });
        var hint = new TextBlock { Text = detail, FontSize = 13, Margin = new Thickness(0,3,0,0), TextTrimming = TextTrimming.CharacterEllipsis };
        hint.SetResourceReference(ForegroundProperty, "Muted");
        labels.Children.Add(hint);
        line.Children.Add(labels);
        button.Content = line;
        AutomationProperties.SetName(button, title);
        AutomationProperties.SetHelpText(button, detail);
    }
    private void UpdateRecentButtons()
    {
        OpenRecentButton.IsEnabled = OpenRecentWelcome.IsEnabled = settings.Recent.Count > 0;
        ClearRecentsMenu.IsEnabled = settings.Recent.Count > 0;
        RecentRows.Children.Clear();
        if (settings.Recent.Count == 0)
        {
            var empty = new TextBlock { Text = T("Forms you open will appear here.", "打开的表单将显示在这里。"),
                Margin = new Thickness(0,6,0,0), TextWrapping = TextWrapping.Wrap };
            empty.SetResourceReference(ForegroundProperty, "Muted");
            RecentRows.Children.Add(empty);
        }
        foreach (var recent in settings.Recent.Take(5))
        {
            var row = new Button { Style = (Style)FindResource("Tile"), ToolTip = recent.Path,
                Padding = new Thickness(14,10,14,10), Margin = new Thickness(0,0,0,7) };
            FileTile(row, "\uE81C", recent.DisplayName, recent.Path);
            row.Click += (_, _) => OpenPath(recent.Path);
            RecentRows.Children.Add(row);
        }
    }

    private void SaveSettings()
    {
        UpdateRecentButtons();
        try { if (!smoke) settings.Save(); }
        catch (Exception error) { Feedback(error.Message); }
    }

    private async Task RestoreRecentTitles()
    {
        var missing = settings.Recent.Where(document => document.Title is null).ToArray();
        if (missing.Length == 0) return;
        var chinese = Chinese;
        var titles = await Task.Run(() =>
        {
            var reader = new FormEngine(chinese);
            return missing.Select(document => (document.Path, Title: document.ReadLocalTitle(reader)))
                .Where(document => document.Title is not null)
                .ToDictionary(document => document.Path, document => document.Title, StringComparer.OrdinalIgnoreCase);
        });
        if (!IsLoaded) return;
        var changed = false;
        for (var i = 0; i < settings.Recent.Count; i++)
        {
            var document = settings.Recent[i];
            if (document.Title is not null || !titles.TryGetValue(document.Path, out var title)) continue;
            settings.Recent[i] = document with { Title = title };
            changed = true;
        }
        if (changed) SaveSettings();
    }

    private void NewClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        var response = Ask(this, T("New Form", "新建表单"),
            T("Field names, one per line", "每行输入一个字段名称"), T("Create", "创建"), true);
        if (response is null) return;
        var names = response.Split('\n').Select(line => line.Trim()).Where(line => line.Length > 0).ToArray();
        if (names.Length is < 1 or > 1000 || names.Distinct(StringComparer.Ordinal).Count() != names.Length)
            throw new FormException(T("Enter unique field names.", "请输入不重复的字段名称。"));
        if (!CanLeave()) return;
        ShowForm(engine.Send(new { action = "new-form", fields = names, name = T("Untitled form", "未命名表单") }).Form!, null, true);
    });

    private void Render(bool rebuildFields = true)
    {
        updating = true;
        try
        {
            AppCredit.Visibility = form?.AppRecord is null ? Visibility.Collapsed : Visibility.Visible;
            Welcome.Visibility = form is null ? Visibility.Visible : Visibility.Collapsed;
            Workspace.Visibility = form is null ? Visibility.Collapsed : Visibility.Visible;
            SaveMenu.IsEnabled = form is { Snippets: false };
            CloseMenu.IsEnabled = form is not null;
            DesktopMenu.IsEnabled = form?.AppRecord is null;
            ToolsMenu.IsEnabled = form is { Snippets: false };
            if (form is null) return;
            FormTitle.Text = form.Title;
            AppWorkspace.Text = form.AppRecord?.WorkspaceLabel ?? "";
            AppWorkspace.Visibility = form.AppRecord is null ? Visibility.Collapsed : Visibility.Visible;
            FormInstructions.Text = form.Instructions ?? "";
            FormInstructions.Visibility = string.IsNullOrWhiteSpace(form.Instructions) ? Visibility.Collapsed : Visibility.Visible;
            ExtractButton.Visibility = form.ReadOnly || form.Snippets ? Visibility.Collapsed : Visibility.Visible;
            ExtractMenu.IsEnabled = !form.ReadOnly;
            SaveButton.Visibility = form.Snippets ? Visibility.Collapsed : Visibility.Visible;
            OutputPicker.Visibility = !form.Snippets && form.Outputs.Length > 1 ? Visibility.Visible : Visibility.Collapsed;
            OutputPicker.ItemsSource = form.Outputs;
            OutputPicker.SelectedItem = form.Outputs.FirstOrDefault(choice => choice.Id == form.OutputId);
            OutputTab.Visibility = GuidedTab.Visibility = form.Snippets ? Visibility.Collapsed : Visibility.Visible;
            ReviewOutputActions.Visibility = form is { Snippets: false, OutputId: not null }
                ? Visibility.Visible : Visibility.Collapsed;
            ExportMenu.IsEnabled = SpreadsheetMenu.IsEnabled = form.AppRecord is null;
            AppendMenu.IsEnabled = CollectionMenu.IsEnabled = ResponseMenu.IsEnabled = RequestsMenu.IsEnabled =
                !form.ReadOnly && form.AppRecord is null;
            var index = form.Csv?.Index ?? form.Step?.Index;
            var count = form.Csv?.Count ?? form.Step?.Count;
            Navigation.Visibility = index is null ? Visibility.Collapsed : Visibility.Visible;
            if (index is { } i)
            {
                Position.Text = form.Step is { } step ? $"{step.Title}  ·  {i + 1} / {count}"
                    : $"{T("CSV row", "CSV 行")} {i + 1} / {count}";
                Previous.IsEnabled = i > 0;
                Next.IsEnabled = i + 1 < count;
            }
            if (rebuildFields) BuildFields();
            else UpdateFieldStates();
            RenderReviewPreview();
            RenderOutput();
            RenderGuided();
        }
        finally { updating = false; }
    }

    private void BuildFields()
    {
        FieldsPanel.Children.Clear();
        editors.Clear();
        if (form is null) return;
        if (form.Snippets)
        {
            FieldsPanel.Children.Add(Text(T("Choose a snippet to copy.", "选择要复制的片段。"), true));
            foreach (var snippet in form.Outputs)
                FieldsPanel.Children.Add(Button(snippet.Label, () => Run(() => CopySnippet(snippet.Id))));
            return;
        }
        if (form.Fields.Length == 0)
            FieldsPanel.Children.Add(Text(T("This step has no fields to fill.", "此步骤无须填写字段。"), true));
        foreach (var field in form.Fields)
        {
            var row = new StackPanel { Margin = new Thickness(0, 0, 0, 13) };
            var (control, value) = BuildEditor(field);
            if (form.ReadOnly)
            {
                if (control is TextBox text) text.IsReadOnly = true;
                else control.IsEnabled = false;
            }
            Label(row, field.Label, control);
            if (!string.IsNullOrWhiteSpace(field.Instructions))
            {
                row.Children.Add(Text(field.Instructions, true));
                AutomationProperties.SetHelpText(control, field.Instructions);
            }
            row.Children.Add(control);
            var footer = new WrapPanel { VerticalAlignment = VerticalAlignment.Center };
            var state = Text(FieldState(field), true);
            state.Margin = new Thickness(0, 4, 12, 3);
            AutomationProperties.SetLiveSetting(state, AutomationLiveSetting.Polite);
            footer.Children.Add(state);
            Button? verifyButton = null;
            if (!form.ReadOnly)
            {
                verifyButton = Button(T("Verify…", "核对…"), () => Run(() => Verify(field.Id)));
                AutomationProperties.SetName(verifyButton, $"{T("Verify", "核对")} {field.Label}");
                footer.Children.Add(verifyButton);
            }
            row.Children.Add(footer);
            FieldsPanel.Children.Add(row);
            editors.Add(field.Id, new(control, value, state, verifyButton));
            void InvalidatePreview()
            {
                if (updating || previewNeedsCommit) return;
                output = null;
                previewNeedsCommit = true;
                RenderReviewPreview();
            }
            switch (control)
            {
                case TextBox text: text.TextChanged += (_, _) => InvalidatePreview(); break;
                case ComboBox choices: choices.SelectionChanged += (_, _) => InvalidatePreview(); break;
                case RadioChoices radios: radios.SelectionChanged += (_, _) => InvalidatePreview(); break;
                case CheckBox check:
                    check.Checked += (_, _) => InvalidatePreview();
                    check.Unchecked += (_, _) => InvalidatePreview();
                    check.Indeterminate += (_, _) => InvalidatePreview();
                    break;
            }
            control.LostKeyboardFocus += (_, _) =>
            {
                Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(() =>
                {
                    if (!updating && (control is not RadioChoices || !control.IsKeyboardFocusWithin) &&
                        editors.TryGetValue(field.Id, out var current) && current.Control == control)
                        Run(() => CommitEditors());
                }));
            };
        }
    }

    private static (Control Control, Func<string?> Value) BuildEditor(Field field)
    {
        if (field.Kind == "radio")
        {
            var radios = new RadioChoices(field);
            return (radios, () => radios.Value);
        }
        var explicitBoolean = field.Kind == "boolean" && !field.Optional &&
            field.DefaultValue is ("true" or "false") && field.Value is ("true" or "false");
        switch (!explicitBoolean && field.Options.Length > 0 ? "choice" : field.Kind)
        {
            case "choice":
                var choices = field.Options.ToList();
                if (field.Optional || field.Value is null)
                    choices.Insert(0, new("", T("Choose…", "请选择…")));
                var combo = new ComboBox { ItemsSource = choices, DisplayMemberPath = "Label", MinHeight = 30,
                    SelectedItem = choices.FirstOrDefault(choice => choice.Id == (field.Value ?? "")) };
                return (combo, () => combo.SelectedItem is Choice { Id.Length: > 0 } choice ? choice.Id : null);
            case "boolean":
                var check = new CheckBox { IsThreeState = field.Optional || field.Value is null,
                    IsChecked = field.Value == null ? null : field.Value == "true",
                    Content = T("Yes", "是") };
                return (check, () => check.IsChecked is { } state ? state ? "true" : "false" : null);
            default:
                var box = Box(field.Value ?? "", field.Multiline || field.Kind == "textarea");
                return (box, () => box.Text.Length > 0 ? box.Text : field.Value == "" ? "" : null);
        }
    }

    private static string FieldState(Field field) =>
        field.Status == "verified" ? T("Verified", "已核对") :
        field.Status == "mismatch" ? T("Values differ", "值不一致") :
        field.NeedsValue ? T("Required", "必填") :
        field.NeedsCheck ? T("Needs verification", "待核对") : "";

    private void UpdateFieldStates()
    {
        foreach (var field in form!.Fields)
            if (editors.TryGetValue(field.Id, out var editor))
                editor.State.Text = FieldState(field);
    }

    private void CommitEditors()
    {
        if (form is not { ReadOnly: false, Snippets: false }) return;
        var changes = form.Fields
            .Where(field => editors.TryGetValue(field.Id, out var editor) && editor.Value() != field.Value)
            .Select(field => new string?[] { field.Id, editors[field.Id].Value() })
            .ToArray();
        if (changes.Length == 0)
        {
            if (previewNeedsCommit)
            {
                previewNeedsCommit = false;
                RenderReviewPreview();
            }
            return;
        }
        var next = engine.Send(new { action = "edit", values = changes });
        previewNeedsCommit = false;
        output = null;
        var currentFocus = editors.FirstOrDefault(entry => entry.Value.Control.IsKeyboardFocusWithin).Key;
        var rebuild = !next.Form!.Fields.Select(field => field.Id).SequenceEqual(form.Fields.Select(field => field.Id));
        form = next.Form;
        dirty |= next.Changed == true;
        Render(rebuild);
        if (rebuild && currentFocus is not null && editors.TryGetValue(currentFocus, out var editor))
            editor.Control.Focus();
    }

    private void Verify(string id)
    {
        CommitEditors();
        var field = form!.Fields.FirstOrDefault(item => item.Id == id);
        if (string.IsNullOrWhiteSpace(field?.Value))
            throw new FormException(T("Enter a value before comparing it.", "请先填写内容，再进行核对。"));
        var value = Ask(this, T("Verify field", "核对字段"), field.Label,
            T("Compare value", "比较值"), field.Multiline);
        if (value is null) return;
        var reply = engine.Send(new { action = "verify", field = id, value });
        form = reply.Form;
        dirty = true;
        output = null;
        Feedback(reply.Matched == true ? T("Verified.", "核对通过。") : T("The two values differ.", "两次输入的值不一致。"));
        Render(false);
    }

    private void Extract()
    {
        if (form is not { ReadOnly: false, Snippets: false }) return;
        CommitEditors();
        var identity = path is null ? null : LocalSettings.Identity(path);
        var extracted = new SourceDialog(this, engine, settings, identity).Show();
        if (extracted is null) return;
        var result = engine.Send(new { action = "apply", values = extracted });
        form = result.Form;
        dirty |= result.Changed == true;
        output = null;
        Render();
        Feedback(T("Applied reviewed values.", "已应用审阅后的值。"));
    }

    private void Navigate(int offset)
    {
        if (form is null) return;
        CommitEditors();
        var reply = form.Csv is { } csv
            ? engine.Send(new { action = "csv-row", index = csv.Index + offset })
            : engine.Send(new { action = "step", offset });
        form = reply.Form;
        output = null;
        guidedIndex = 0;
        Render();
        Feedback("");
        if (Tabs.SelectedItem == ReviewTab) editors.Values.FirstOrDefault()?.Control.Focus();
    }

    private void OutputChanged(object sender, SelectionChangedEventArgs e)
    {
        if (updating || form is null || OutputPicker.SelectedItem is not Choice choice || choice.Id == form.OutputId) return;
        var previous = form.OutputId;
        try
        {
            CommitEditors();
            form = engine.Send(new { action = "output", id = choice.Id }).Form;
            output = null;
            guidedIndex = 0;
            Render(false);
        }
        catch (Exception error)
        {
            updating = true;
            OutputPicker.SelectedItem = form?.Outputs.FirstOrDefault(item => item.Id == previous);
            updating = false;
            Feedback(error.Message);
        }
    }

    private void TabChanged(object sender, SelectionChangedEventArgs e)
    {
        if (updating || e.Source != Tabs || form is null) return;
        Run(() =>
        {
            CommitEditors();
            if (Tabs.SelectedItem == ReviewTab) RenderReviewPreview();
            RenderOutput();
            RenderGuided();
        });
    }

    private void RenderOutput()
    {
        if (Tabs.SelectedItem == OutputTab) RefreshOutputPreview();
        RenderOutput(OutputPanel, inReview: false);
    }

    private void RenderReviewPreview()
    {
        var sideBySide = ActualWidth >= SideBySideWidth;
        var defaultVisible = EffectiveHideLivePreview is bool hide ? !hide : sideBySide;
        var visible = form is { Snippets: false, OutputId: not null } && (reviewPreviewPreference ?? defaultVisible);
        PreviewOutputButton.Content = visible ? T("Hide Preview", "隐藏预览") : T("Show Preview", "显示预览");
        ReviewPreviewHost.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        Grid.SetColumn(ReviewPreviewHost, sideBySide ? 1 : 0);
        Grid.SetRow(ReviewPreviewHost, sideBySide ? 0 : 1);
        PreviewColumn.Width = visible && sideBySide ? new GridLength(0.7, GridUnitType.Star) : new GridLength(0);
        PreviewRow.Height = visible && !sideBySide ? new GridLength(0.65, GridUnitType.Star) : new GridLength(0);
        ReviewPreviewHost.BorderThickness = sideBySide ? new Thickness(1, 0, 0, 0) : new Thickness(0, 1, 0, 0);
        if (!visible)
        {
            ReviewPreviewPanel.Children.Clear();
            return;
        }
        if (Tabs.SelectedItem == ReviewTab) RefreshOutputPreview();
        RenderOutput(ReviewPreviewPanel, inReview: true);
    }

    private void RefreshOutputPreview()
    {
        if (form is not { Snippets: false, OutputId: not null } || previewNeedsCommit) return;
        previewProblem = null;
        if (output is null)
        {
            outputPreview = null;
            try
            {
                var reply = engine.Send(new { action = "preview-output" });
                output = reply.Output;
                outputPreview = reply.OutputPreview;
            }
            catch (FormException error) { previewProblem = error.Message; }
        }
        if (output is { } ready)
            outputPreview = new(ready.Sections.Select(section =>
                new OutputPreviewSection(section.Label, [new(section.Text, false)])).ToArray());
    }

    private void RenderOutput(StackPanel panel, bool inReview)
    {
        panel.Children.Clear();
        if (form is null) return;
        if (inReview) panel.Children.Add(Heading(T("Output Preview", "输出预览")));
        if (!string.IsNullOrWhiteSpace(form.OutputInstructions)) panel.Children.Add(Text(form.OutputInstructions, true));
        if (form.OutputId is null)
        {
            panel.Children.Add(Text(T("This step has no output.", "此步骤没有输出。"), true));
            return;
        }
        if (output is not { } ready)
        {
            var state = previewNeedsCommit ? T("Finish editing the field to refresh the preview.", "完成字段编辑以刷新预览。")
                : outputPreview?.Notice ?? previewProblem ?? T("Fill in the form to see its output.", "填写表单以查看输出。");
            var hint = Text(state, true);
            AutomationProperties.SetLiveSetting(hint, AutomationLiveSetting.Polite);
            panel.Children.Add(hint);
            if (!inReview)
                panel.Children.Add(Button(T("Prepare Output", "准备输出"), () => Run(PrepareOnOutputTab)));
            if (outputPreview is { } draft)
                RenderOutputPlaceholders(panel, draft);
            return;
        }
        var actions = new WrapPanel { Margin = new Thickness(0, 0, 0, 12) };
        panel.Children.Add(actions);
        if (!inReview) actions.Children.Add(Button(T("Prepare Output", "准备输出"), () => Run(PrepareOnOutputTab)));
        if (!inReview) actions.Children.Add(Button(T("Copy Entire Output", "复制全部输出"), () => Run(() => CopyOutput(ready, null))));
        actions.Children.Add(Button(T("Save Output as Text…", "以文本保存输出…"), () => Run(() => SaveOutput(ready, ready.TextFile))));
        if (ready.IphoneFile is { } phone)
            actions.Children.Add(Button(T("Save for iPhone…", "保存供 iPhone 使用…"), () => Run(() => SaveOutput(ready, phone))));
        foreach (var part in ready.Sections)
        {
            var row = new StackPanel { Margin = new Thickness(0, 0, 0, 14) };
            row.Children.Add(Heading(part.Label));
            var preview = Box(part.Text, true);
            preview.IsReadOnly = true;
            preview.MinHeight = 44;
            preview.MaxHeight = 240;
            AutomationProperties.SetName(preview, part.Label);
            row.Children.Add(preview);
            var copy = Button(Copy, () => Run(() => CopyOutput(ready, part)));
            copy.HorizontalAlignment = HorizontalAlignment.Left;
            copy.IsEnabled = !string.IsNullOrWhiteSpace(part.Text);
            AutomationProperties.SetName(copy, $"{Copy} {part.Label}");
            row.Children.Add(copy);
            panel.Children.Add(row);
        }
    }

    private static void RenderOutputPlaceholders(StackPanel panel, OutputPreview draft)
    {
        foreach (var section in draft.Sections)
        {
            panel.Children.Add(Heading(section.Label));
            var text = Text("");
            text.Margin = new Thickness(0, 0, 0, 14);
            foreach (var token in section.Tokens)
            {
                var run = new Run(token.Text);
                if (token.Missing)
                {
                    run.SetResourceReference(TextElement.BackgroundProperty, SystemColors.InfoBrushKey);
                    run.SetResourceReference(TextElement.ForegroundProperty, SystemColors.InfoTextBrushKey);
                    run.FontWeight = FontWeights.SemiBold;
                }
                text.Inlines.Add(run);
            }
            panel.Children.Add(text);
        }
    }

    private PreparedOutput? PrepareOutput()
    {
        CommitEditors();
        if (form is not { Snippets: false, OutputId: not null }) return null;
        output = engine.Send(new { action = "prepare-output" }).Output;
        return output;
    }

    private void PrepareOnOutputTab()
    {
        if (PrepareOutput() is null) return;
        RenderOutput();
        Feedback(T("Output prepared.", "输出已准备。"));
    }

    private void CopyFromReview()
    {
        PreparedOutput? prepared;
        try
        {
            prepared = PrepareOutput();
        }
        catch (FormException)
        {
            // Leave the form in place and help the user reach an outstanding field.
            var field = form?.Fields.FirstOrDefault(candidate => candidate.NeedsValue)
                ?? form?.Fields.FirstOrDefault(candidate => candidate.NeedsCheck);
            if (field is not null && editors.TryGetValue(field.Id, out var editor))
            {
                var target = field.NeedsCheck ? (Control?)editor.Verify ?? editor.Control : editor.Control;
                target.BringIntoView();
                target.Focus();
            }
            throw;
        }

        if (prepared is null) return;
        RenderReviewPreview();
        TransferOutput(prepared, null);
    }

    private void CopyOutput(PreparedOutput ready, OutputSection? section)
    {
        CommitEditors();
        if (ready != output) throw new FormException(T("Prepare the updated output first.", "请先准备更新后的输出。"));
        TransferOutput(ready, section);
    }

    private void TransferOutput(PreparedOutput ready, OutputSection? section)
    {
        CopyText(section?.Text ?? ready.ClipboardText);
        engine.Send(new { action = "transfer", id = section?.Id });
    }

    private void SaveOutput(PreparedOutput ready, OutputFile file)
    {
        CommitEditors();
        if (ready != output) throw new FormException(T("Prepare the updated output first.", "请先准备更新后的输出。"));
        if (WriteExport(file.Filename, file.Text, "Text (*.txt)|*.txt")) engine.Send(new { action = "transfer" });
    }

    private void RenderGuided()
    {
        GuidedPanel.Children.Clear();
        if (form?.Items is not { Length: > 0 } items)
        {
            GuidedPanel.Children.Add(Text(T("No applicable answers for this output.", "此输出没有适用回答。"), true));
            return;
        }
        guidedIndex = Math.Clamp(guidedIndex, 0, items.Length - 1);
        var item = items[guidedIndex];
        GuidedPanel.Children.Add(Text($"{guidedIndex + 1} / {items.Length}", true));
        GuidedPanel.Children.Add(Heading(item.Label));
        GuidedPanel.Children.Add(Text(item.Manual ? T("Enter or select this manually.", "请手动输入或选择。") : item.StatusLabel, true));
        if (!string.IsNullOrEmpty(item.Text) && (item.CanCopy || (item.Manual && (item.Status is "prepared" or "verified"))))
            GuidedPanel.Children.Add(Text(item.Text));
        var actions = new WrapPanel { Margin = new Thickness(0, 12, 0, 0) };
        var previous = Button(T("Previous", "上一项"), () => ChangeGuided(-1));
        previous.IsEnabled = guidedIndex > 0;
        actions.Children.Add(previous);
        var copy = Button(T("Copy & advance", "复制并继续"), () => Run(CopyGuided));
        copy.IsEnabled = item.CanCopy;
        actions.Children.Add(copy);
        var next = Button(T("Next", "下一项"), () => ChangeGuided(1));
        next.IsEnabled = guidedIndex + 1 < items.Length;
        actions.Children.Add(next);
        GuidedPanel.Children.Add(actions);
    }

    private void ChangeGuided(int offset) { guidedIndex += offset; RenderGuided(); }

    private void CopyGuided()
    {
        CommitEditors();
        if (form?.Items.ElementAtOrDefault(guidedIndex) is not { CanCopy: true, Text: { } text }) return;
        CopyText(text);
        ChangeGuided(1);
    }

    private void CopyText(string text)
    {
        if (smoke) smokeClipboard = text;
        else Clipboard.SetText(text, TextDataFormat.UnicodeText);
        Feedback(T("Copied to clipboard.", "已复制到剪贴板。"));
    }

    private void CopySnippet(string id)
    {
        string? selection = null;
        string? clipboard = null;
        var result = engine.Send(new { action = "snippet", id });
        if (result.Required is { Length: > 0 } required)
        {
            if (required.Contains("{{@selection}}") || required.Contains("{{@selection-or-clipboard}}"))
            {
                selection = Ask(this, T("Snippet input", "片段输入"), T("Paste the selected text", "粘贴选中的文本"), T("Copy Snippet", "复制片段"), true,
                    required.Contains("{{@selection-or-clipboard}}") ? Clipboard.GetText() : "");
                if (selection is null) return;
            }
            if (required.Contains("{{@clipboard}}"))
            {
                clipboard = Ask(this, T("Snippet input", "片段输入"), T("Confirm clipboard text", "确认剪贴板文本"), T("Copy Snippet", "复制片段"), true, Clipboard.GetText());
                if (clipboard is null) return;
            }
            result = engine.Send(new { action = "snippet", id, selection, clipboard });
        }
        if (result.Content is { Length: > 0 } text) CopyText(text);
    }

    private bool WriteExport(string name, string text, string filter)
    {
        var picker = new SaveFileDialog { FileName = name, Filter = filter };
        if (picker.ShowDialog(this) != true) return false;
        Files.Write(picker.FileName, text);
        Feedback(T("File saved.", "文件已保存。"));
        return true;
    }

    private void Append()
    {
        CommitEditors();
        var dialog = new OpenFileDialog { Filter = "CSV (*.csv)|*.csv" };
        if (dialog.ShowDialog(this) != true) return;
        var csv = Files.Read(dialog.FileName, Files.CsvLimit);
        var append = engine.Send(new { action = "plan-append", text = csv }).Append!;
        var text = string.Join("\n", append.Headers.Zip(append.Cells, (header, cell) => $"{header}  ·  {cell}"));
        if (append.Duplicate > 0) text = T("The key already exists in row ", "此键已存在于第 ") + append.Duplicate + "\n\n" + text;
        if (MessageBox.Show(this, $"{T("Append row", "追加行")} {append.Row}?\n\n{text}", Path.GetFileName(dialog.FileName),
                MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) return;
        Files.Append(dialog.FileName, csv, append.Suffix);
        Feedback($"{T("Appended row", "已追加行")} {append.Row}.");
    }

    private void CollectClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        CommitEditors();
        var reply = engine.Send(new { action = "collection-questions" });
        var selected = CollectionDialog.Select(this, T("Collect missing information", "收集缺失信息"),
            T("Required questions are included. Choose the optional questions to send.", "必填问题会自动加入。请选择要发送的选填问题。"),
            reply.Questions!.Select(question => new CollectionDialog.Item(question.Id, question.Label,
                question.Required ? T("Required", "必填") : T("Optional", "选填"), question.Required, true)),
            T("Preview Request", "预览请求"));
        if (selected is null) return;
        var draft = engine.Send(new { action = "collection-export", selected });
        if (draft.CollectionFile is not { } request || !CollectionDialog.Preview(this, request.Text)) return;
        var publicFile = new SaveFileDialog { FileName = request.Filename, Filter = "JSON (*.json)|*.json",
            Title = T("Save collection request", "保存收集请求") };
        if (publicFile.ShowDialog(this) != true || publicFile.FileName is not { Length: > 0 } requestPath) return;
        requestPath = Path.GetFullPath(requestPath);
        if (!Path.GetExtension(requestPath).Equals(".json", StringComparison.OrdinalIgnoreCase))
            throw new IOException(T("Save the request as a .json file.", "请将请求保存为 .json 文件。"));
        if (StringComparer.OrdinalIgnoreCase.Equals(path, requestPath))
            throw new IOException(T("Choose a different file for the request.", "请选择不同的文件保存请求。"));
        if (!CommitCollectionDraft(draft)) return;
        Files.Write(requestPath, request.Text);
        Feedback(T("Saved the working copy and the request.", "已保存工作副本和请求。"));
    });

    private void ResponseClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        CommitEditors();
        var picker = new OpenFileDialog { Filter = "JSON (*.json)|*.json", Title = T("Open collection response", "打开收集回复") };
        if (picker.ShowDialog(this) != true) return;
        var review = engine.Send(new { action = "collection-review", text = Files.Read(picker.FileName, 1024 * 1024) });
        var rows = review.CollectionChanges!.Select(change => new CollectionDialog.Item(change.Id, change.Label,
            change.Value is null ? T("Clear this field", "清空此字段")
            : change.Previous is null ? change.Value
            : $"{T("Current", "当前值")}  ·  {change.Previous}\n{T("Proposed", "建议值")}  ·  {change.Value}",
            false, change.Previous is null && change.Value is not null));
        var selected = CollectionDialog.Select(this, T("Review collection response", "审阅收集回复"),
            T("Choose the changes to apply, then save a new working copy.", "请选择要应用的更改，然后保存新的工作副本。"),
            rows, T("Save Working Copy…", "保存工作副本…"), review.CollectionChanges!.Length == 0);
        if (selected is null) return;
        if (CommitCollectionDraft(engine.Send(new { action = "collection-apply", selected })))
            Feedback(T("Saved the reviewed response.", "已保存审阅后的回复。"));
    });

    private void RequestsClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        CommitEditors();
        var reply = engine.Send(new { action = "collection-requests" });
        if (reply.CollectionRequests is not { Length: > 0 } requests)
        {
            Feedback(T("There are no open requests in this form.", "此表单没有开放请求。"));
            return;
        }
        var selected = CollectionDialog.Select(this, T("Manage open requests", "管理开放请求"),
            T("Choose the requests to close. A closed request no longer accepts responses.", "请选择要关闭的请求。关闭后将无法接受回复。"),
            requests.Select(request => new CollectionDialog.Item(request.Id, request.Id,
                $"{T("Responses processed", "已处理的回复")}  ·  {request.Responses}")),
            T("Close Selected Requests…", "关闭选中的请求…"));
        if (selected is null) return;
        if (CommitCollectionDraft(engine.Send(new { action = "collection-close", selected })))
            Feedback(T("Saved the selected requests as closed.", "已关闭选中的请求并保存。"));
    });

    private bool CommitCollectionDraft(EngineReply draft)
    {
        var picker = new SaveFileDialog
        {
            Filter = "VeraFlow (*.veraflow)|*.veraflow", FileName = draft.Filename, DefaultExt = ".veraflow",
            Title = T("Save local working copy", "保存本地工作副本")
        };
        if (picker.ShowDialog(this) != true || picker.FileName is not { Length: > 0 } selected) return false;
        var target = Path.GetFullPath(selected);
        if (!Path.GetExtension(target).Equals(".veraflow", StringComparison.OrdinalIgnoreCase))
            throw new IOException(T("Save the working copy as a .veraflow file.", "请将工作副本保存为 .veraflow 文件。"));
        if (StringComparer.OrdinalIgnoreCase.Equals(path, target))
            throw new IOException(T("Choose a different file for the working copy.", "请选择不同的文件保存工作副本。"));
        Files.Write(target, draft.Content!);
        form = engine.Send(new { action = "commit-draft" }).Form!;
        RememberCopy(target);
        output = null;
        Render();
        return true;
    }

    private void PrimaryAction()
    {
        if (Tabs.SelectedItem == GuidedTab) CopyGuided();
        else if (Tabs.SelectedItem == ReviewTab) CopyFromReview();
        else PrepareOnOutputTab();
    }

    private void ReviewCopyClick(object sender, RoutedEventArgs e) => Run(CopyFromReview);
    private void ReviewPreviewClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        reviewPreviewPreference = ReviewPreviewHost.Visibility != Visibility.Visible;
        RenderReviewPreview();
    });

    private void ThemeClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        if (importedPreferences?.Theme is not null) return;
        settings.Theme = (string)((MenuItem)sender).Tag;
        SaveSettings();
        ApplyAppearance();
    });

    private void PreviewDefaultClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        if (importedPreferences?.HideLivePreview is not null) return;
        settings.HideLivePreview = sender == HidePreviewMenu ? true : sender == ShowPreviewMenu ? false : null;
        SaveSettings();
        ApplyAppearance();
    });

    private void OnResize(object sender, SizeChangedEventArgs e)
    {
        if (FileGroups != null) FileGroups.Columns = e.NewSize.Width < 740 ? 1 : 2;
        if (ReviewPreviewHost is not null && form is not null &&
            (e.PreviousSize.Width >= SideBySideWidth) != (e.NewSize.Width >= SideBySideWidth))
            Run(RenderReviewPreview);
    }
    private void OnDrop(object sender, DragEventArgs e)
    {
        if (e.Data.GetData(DataFormats.FileDrop) is string[] { Length: 1 } files) OpenPath(files[0]);
    }
    private void OnClosing(object? sender, CancelEventArgs e)
    {
        if (closingConfirmed || smoke) return;
        try { e.Cancel = !CanLeave(); closingConfirmed = !e.Cancel; }
        catch (Exception error) { e.Cancel = true; Feedback(error.Message); }
    }
    private void OpenClick(object sender, RoutedEventArgs e) => Run(PickForm);
    private void OpenAppRecordClick(object sender, RoutedEventArgs e) => Run(PickAppRecord);
    private void NewAppRecordClick(object sender, RoutedEventArgs e) => Run(PickNewAppRecord);
    private void ImportDesktopClick(object sender, RoutedEventArgs e) => Run(PickDesktopLibrary);
    private void OpenImportedTemplateClick(object sender, RoutedEventArgs e) => Run(() => OpenImportedForm(record: false));
    private void OpenImportedRecordClick(object sender, RoutedEventArgs e) => Run(() => OpenImportedForm(record: true));
    private void CopyImportedSnippetClick(object sender, RoutedEventArgs e) => Run(CopyImportedSnippet);
    private void RollBackDesktopImportClick(object sender, RoutedEventArgs e) => Run(ConfirmDesktopImportRollback);
    private void OpenRecentClick(object sender, RoutedEventArgs e)
    {
        PopulateRecentMenu();
        recentMenu.PlacementTarget = (Button)sender;
        recentMenu.IsOpen = true;
    }

    private void PopulateRecentMenu()
    {
        recentMenu.Items.Clear();
        foreach (var recent in settings.Recent)
        {
            var title = new TextBlock { Text = recent.DisplayName, MaxWidth = 340, TextTrimming = TextTrimming.CharacterEllipsis };
            var item = new MenuItem { Header = title, ToolTip = recent.Path };
            AutomationProperties.SetName(item, recent.DisplayName);
            item.Click += (_, _) => OpenPath(recent.Path);
            recentMenu.Items.Add(item);
        }
    }
    private void SaveClick(object sender, RoutedEventArgs e) => Run(() => SaveCopy());
    private void CloseClick(object sender, RoutedEventArgs e) => Run(CloseForm);
    private void ExtractClick(object sender, RoutedEventArgs e) => Run(Extract);
    private void PreviousClick(object sender, RoutedEventArgs e) => Run(() => Navigate(-1));
    private void NextClick(object sender, RoutedEventArgs e) => Run(() => Navigate(1));
    private void AppendClick(object sender, RoutedEventArgs e) => Run(Append);
    private void JsonClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        var picker = new OpenFileDialog { Filter = "JSON / JSON5 (*.json;*.json5)|*.json;*.json5" };
        if (picker.ShowDialog(this) == true) LoadPath(picker.FileName);
    });
    private void ExportClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        CommitEditors();
        var result = engine.Send(new { action = "export-record" });
        WriteExport(result.Filename!, result.Content!, "JSON (*.json)|*.json");
    });
    private void SpreadsheetClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        CommitEditors();
        CopyText(engine.Send(new { action = "spreadsheet" }).Content!);
    });
    private void AboutClick(object sender, RoutedEventArgs e)
    {
        var version = typeof(MainWindow).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion.Split('+', 2);
        var details = $"{T("Preview", "预览版")} {version?[0]}";
        if (version is { Length: 2 })
            details += $"\n{T("Build", "构建")} {version[1][..Math.Min(version[1].Length, 8)]}";
        MessageBox.Show(this, details, Title, MessageBoxButton.OK, MessageBoxImage.Information);
    }
    private void ClearRecentsClick(object sender, RoutedEventArgs e)
    {
        if (MessageBox.Show(this, T("Clear the list of recently opened forms?", "清除最近打开的表单列表？"), Title,
                MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) return;
        settings.Recent.Clear();
        SaveSettings();
    }

    private void DesktopClick(object sender, RoutedEventArgs e) => Run(() =>
    {
        var executable = new[] { Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 }
            .Select(folder => Path.Combine(Environment.GetFolderPath(folder), "VeraFlow", "veraflow.exe"))
            .FirstOrDefault(File.Exists);
        if (executable is null)
        {
            var picker = new OpenFileDialog { Filter = "VeraFlow (veraflow.exe)|veraflow.exe", Title = T("Locate the installed VeraFlow Desktop app", "选择已安装的核流桌面版") };
            if (picker.ShowDialog(this) != true) return;
            executable = picker.FileName;
        }
        var launch = new ProcessStartInfo(executable) { UseShellExecute = false };
        if (path is not null) launch.ArgumentList.Add(path);
        Process.Start(launch);
    });

    internal void Smoke(string source, string? dispatchInput, string? dispatchOutput)
    {
        LoadPath(source);
        UpdateLayout();
        if (form is null || editors.Count == 0) throw new InvalidOperationException("The window did not render the form.");
        var recent = settings.Recent.Single();
        if (recent.DisplayName != "Troubleshooting demo" || new RecentForm(source).ReadLocalTitle(engine) != recent.DisplayName)
            throw new InvalidOperationException("Recent forms should use their declared titles.");
        CloseForm();
        UpdateLayout();
        if (ReturnBar.Visibility != Visibility.Collapsed || RecentRows.Children.Count != 1 ||
            RecentRows.Children[0] is not Button recentTile || AutomationProperties.GetName(recentTile) != recent.DisplayName)
            throw new InvalidOperationException("Standalone forms must show the recent tile without an App return link.");
        recentTile.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        if (form == null) throw new InvalidOperationException("Recent tile failed to open the form.");
        CloseForm();
        UpdateLayout();
        OpenRecentWelcome.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        if (!Welcome.IsVisible || !recentMenu.IsOpen || recentMenu.PlacementTarget != OpenRecentWelcome)
            throw new InvalidOperationException("Open Recent should open a popup from the welcome screen.");
        recentMenu.IsOpen = false;
        recentMenu.Items.OfType<MenuItem>().Single().RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        UpdateLayout();
        OpenRecentButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        if (!recentMenu.IsOpen || recentMenu.PlacementTarget != OpenRecentButton ||
            recentMenu.Items.OfType<MenuItem>().SingleOrDefault()?.Header is not TextBlock { Text: "Troubleshooting demo" })
            throw new InvalidOperationException("Open Recent should show the title in a popup while the form is open.");
        recentMenu.IsOpen = false;
        if (!ReviewPreviewHost.IsVisible || Grid.GetColumn(ReviewPreviewHost) != 1 ||
            PreviewColumn.ActualWidth <= 0 || output is not null ||
            !ReviewPreviewPanel.Children.OfType<TextBlock>().SelectMany(text => text.Inlines.OfType<Run>())
                .Any(run => run.Text == "{{Issue}}" && run.FontWeight == FontWeights.SemiBold))
            throw new InvalidOperationException("A wide Review should show a highlighted placeholder beside the incomplete form.");
        var directory = Path.GetDirectoryName(Path.GetFullPath(source))!;
        new SourceDialog(this, engine, settings, null).SmokePaste(
            Files.Read(Path.Combine(directory, "service-cases-catalog-model.vfsp")),
            Files.Read(Path.Combine(directory, "service-cases-demo.html")));
        CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        if (smokeClipboard is not null || Tabs.SelectedItem != ReviewTab || Status.Text.Length == 0)
            throw new InvalidOperationException("Copy Output should stay on Review when a required value is missing.");
        ((TextBox)editors["Issue"].Control).Text = "Synthetic device issue";
        CommitEditors();
        if (output is not null || outputPreview?.Sections.SelectMany(section => section.Tokens)
            .Count(token => token.Missing) != 2 || ReviewPreviewPanel.Children.OfType<WrapPanel>().Any())
            throw new InvalidOperationException("A partially completed form should show its remaining placeholders without export actions.");

        foreach (var editor in editors.Values)
            if (editor.Control is TextBox box) box.Text = "Synthetic device issue";
        CommitEditors();
        if (form?.Fields.Any(field => field.Value == "Synthetic device issue") != true ||
            output?.ClipboardText.Contains("Synthetic device issue") != true || smokeClipboard is not null)
            throw new InvalidOperationException("Review should render the committed edit without copying it.");
        if (!IsLoaded || Workspace.Visibility != Visibility.Visible || !Tabs.IsVisible)
            throw new InvalidOperationException("The native window did not load.");
        foreach (var field in form.Fields.Where(field => field.NeedsCheck))
            form = engine.Send(new { action = "verify", field = field.Id, value = field.Value }).Form!;

        CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        if (!ReviewOutputActions.IsVisible)
            throw new InvalidOperationException("Review did not show its output actions.");
        if (Tabs.SelectedItem != ReviewTab)
            throw new InvalidOperationException("Copy Output navigated away from Review.");
        if (smokeClipboard?.Contains("Synthetic device issue") != true)
            throw new InvalidOperationException($"Copy Output did not copy the synthetic record. Status: {Status.Text}");

        ((TextBox)editors.Values.First(editor => editor.Control is TextBox).Control).Text = "Updated synthetic issue";
        var copyShortcut = InputBindings.OfType<KeyBinding>().Single(binding =>
            binding.Key == Key.Enter && binding.Modifiers == ModifierKeys.Control);
        ((RoutedCommand)copyShortcut.Command).Execute(null, this);
        if (Tabs.SelectedItem != ReviewTab || smokeClipboard?.Contains("Updated synthetic issue") != true)
            throw new InvalidOperationException("The Review shortcut should copy current edits without switching tabs.");

        if (Tabs.SelectedItem != ReviewTab || !ReviewPreviewHost.IsVisible ||
            output?.ClipboardText.Contains("Updated synthetic issue") != true ||
            ReviewPreviewPanel.Children.Count < 3)
            throw new InvalidOperationException("The preview should render the updated output in Review.");
        ((TextBox)editors.Values.First(editor => editor.Control is TextBox).Control).Text = "Another synthetic issue";
        if (output is not null || ReviewPreviewPanel.Children.OfType<WrapPanel>().Any() ||
            ReviewPreviewPanel.Children.Count < 3)
            throw new InvalidOperationException("An edit should keep the draft visible and pause the export actions.");
        CommitEditors();
        if (output?.ClipboardText.Contains("Another synthetic issue") != true ||
            smokeClipboard?.Contains("Updated synthetic issue") != true)
            throw new InvalidOperationException("Committing an edit should refresh the preview and leave the clipboard alone.");

        Width = 740;
        UpdateLayout();
        if (ReviewPreviewHost.Visibility != Visibility.Collapsed)
            throw new InvalidOperationException("The preview should start collapsed in a narrow window.");
        PreviewOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        UpdateLayout();
        if (!ReviewPreviewHost.IsVisible || Grid.GetColumn(ReviewPreviewHost) != 0 ||
            Grid.GetRow(ReviewPreviewHost) != 1 || PreviewRow.ActualHeight <= 0)
            throw new InvalidOperationException("Show Preview should open a pane below the form in a narrow window.");

        Tabs.SelectedItem = OutputTab;
        PrepareOnOutputTab();
        if (Icon is null || output?.ClipboardText.Contains("Another synthetic issue") != true ||
            OutputPanel.Children.Count < 2)
            throw new InvalidOperationException("The icon or dedicated Output view did not render.");
        Tabs.SelectedItem = GuidedTab;
        if (GuidedPanel.Children.Count == 0)
            throw new InvalidOperationException("Guided Entry did not render.");

        var cancelAligned = false;
        Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(() =>
        {
            var prompt = OwnedWindows.OfType<Window>().Single(window => window.IsVisible);
            try
            {
                prompt.UpdateLayout();
                var actions = ((StackPanel)prompt.Content).Children.OfType<WrapPanel>().Single();
                var buttons = actions.Children.OfType<Button>().ToArray();
                var cancel = buttons.Single(button => button.IsCancel);
                var top = cancel.TranslatePoint(new Point(), actions).Y;
                cancelAligned = buttons.Length == 3 && buttons.All(button =>
                    Math.Abs(button.TranslatePoint(new Point(), actions).Y - top) < 0.5 &&
                    Math.Abs(button.ActualHeight - cancel.ActualHeight) < 0.5);
                cancel.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            }
            finally { if (prompt.IsVisible) prompt.DialogResult = false; }
        }));
        CloseForm();
        if (!cancelAligned || form is null || !HasPendingEdits())
            throw new InvalidOperationException("Cancel should align with the save actions and keep the edited form open.");

        var examples = Path.GetFullPath(Path.Combine(directory, "..", ".."));
        SmokeAppRecord(Path.Combine(examples, "apps"), dispatchInput, dispatchOutput);
        SmokeDesktopLibrary(Path.Combine(examples, "migration", "desktop-library.json"), source);
    }

    private void SmokeAppRecord(string examples, string? dispatchInput, string? dispatchOutput)
    {
        var input = string.IsNullOrEmpty(dispatchInput) ? Path.Combine(examples, "dispatch.record.json") : Path.GetFullPath(dispatchInput);
        var inputs = new AppRecordFiles(Path.Combine(examples, "dispatch.app.json"), input);
        var app = Files.Read(inputs.AppPath, Files.AppInputLimit);
        var record = Files.Read(input, Files.AppInputLimit);
        var workspaces = engine.Send(new { action = "inspect-app-record", app, record }).AppWorkspaces!;
        var requiredSelection = false;
        Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(() =>
        {
            var dialog = OwnedWindows.OfType<Window>().Single(window => window.IsVisible);
            try
            {
                var panel = (StackPanel)dialog.Content;
                var picker = panel.Children.OfType<ComboBox>().Single();
                var open = panel.Children.OfType<WrapPanel>().Single().Children.OfType<Button>().Single(button => button.IsDefault);
                requiredSelection = !open.IsEnabled && picker.SelectedItem is null && picker.Items.Count == 2;
                picker.SelectedItem = workspaces.Single(workspace => workspace.Id == "front-desk");
                open.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            }
            finally { if (dialog.IsVisible) dialog.DialogResult = false; }
        }));
        var selected = SelectAppWorkspace(workspaces);
        if (!requiredSelection || selected != "front-desk" || SelectAppWorkspace([workspaces[0]]) != "outbound")
            throw new InvalidOperationException("App workspace selection did not require a choice when both were eligible.");

        OpenAppRecord(inputs, app, record, selected);
        UpdateLayout();
        if (AppCredit.Visibility != Visibility.Visible || !AppCreditPrefix.Text.Contains("dispatch") ||
            form?.AppRecord is not { WorkspaceId: "front-desk" } ||
            form.Outputs.Single().Id != "desk" || AppWorkspace.Text != "Front desk" ||
            Tabs.SelectedItem != ReviewTab || ExportMenu.IsEnabled || DesktopMenu.IsEnabled)
            throw new InvalidOperationException("The App Record did not appear in its selected Review workspace.");
        Run(() => OpenAppRecord(inputs, app, "{}", selected));
        if (form?.AppRecord?.WorkspaceId != "front-desk" || !editors.ContainsKey("packages"))
            throw new InvalidOperationException("A rejected App Record replaced the working record.");
        var recordId = form.AppRecord.RecordId;

        var temp = Directory.CreateTempSubdirectory("veraflow-app-record-smoke-");
        try
        {
            var originalLibrary = libraryPath;
            try
            {
                libraryPath = Path.Combine(temp.FullName, "apps.json");
                AddPackage(inputs.AppPath);
                AddPackage(inputs.AppPath);
                if (ReadApps() is not [var saved] || saved != inputs.AppPath)
                    throw new InvalidOperationException("Adding a package twice must keep one shortcut.");
                RemovePackage(inputs.AppPath);
                if (ReadApps().Length != 0 || Files.Read(inputs.AppPath, Files.AppInputLimit) != app ||
                    Files.Read(input, Files.AppInputLimit) != record)
                    throw new InvalidOperationException("Removing a shortcut changed an App or record.");
            }
            finally { libraryPath = originalLibrary; }
            var packages = (TextBox)editors["packages"].Control;
            var rejectedCount = packages.Text == "5" ? "7" : "5";
            packages.Text = rejectedCount;
            var existing = Path.Combine(temp.FullName, "existing-record.json");
            Files.Write(existing, "Existing fictional file");
            smokeSaveCopyPath = existing;
            Feedback("");
            SaveButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (Files.Read(existing) != "Existing fictional file" || !HasPendingEdits() || Status.Text.Length == 0 ||
                form.Fields.Single(field => field.Id == "packages").Value != rejectedCount)
                throw new InvalidOperationException("An existing file was overwritten or saving cleared pending edits on failure.");

            packages.Text = "6";
            if (form.Fields.Single(field => field.Id == "packages").Value == "6")
                throw new InvalidOperationException("The package count committed before Save Copy.");
            var target = string.IsNullOrEmpty(dispatchOutput)
                ? Path.Combine(temp.FullName, "app-record-copy.json")
                : Path.GetFullPath(dispatchOutput);
            smokeSaveCopyPath = target;
            SaveButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (HasPendingEdits() || !File.Exists(target))
                throw new InvalidOperationException($"Save Copy did not write the edited App Record. Status: {Status.Text}");

            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard?.StartsWith("Expect 6 packages", StringComparison.Ordinal) != true)
                throw new InvalidOperationException("Review copied the wrong workspace output.");

            OpenAppRecord(new AppRecordFiles(inputs.AppPath, target), app, Files.Read(target), "outbound");
            UpdateLayout();
            if (form?.AppRecord?.WorkspaceId != "outbound" || form.Outputs.Single().Id != "note" ||
                form.AppRecord.RecordId != recordId || editors["packages"].Value() != "6" || Files.Read(input) != record ||
                settings.Recent.Any(recent => recent.Path == inputs.RecordPath || recent.Path == target))
                throw new InvalidOperationException("The App Record copy lost edits, changed its source, or entered the ordinary recent forms list.");
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard?.StartsWith("Dispatch ", StringComparison.Ordinal) != true || !smokeClipboard.Contains("(6 packages)"))
                throw new InvalidOperationException("The reopened Record did not copy its edited outbound dispatch output.");

            var workspacesForNew = engine.Send(new { action = "inspect-app-package", app }).AppWorkspaces!;
            if (!workspacesForNew.SequenceEqual(workspaces))
                throw new InvalidOperationException("The fictional App did not offer its workspaces for Record creation.");
            Run(() => CreateAppRecord(inputs.AppPath, app, "missing"));
            if (form?.AppRecord?.RecordId != recordId || path != target)
                throw new InvalidOperationException("A rejected workspace replaced the current App Record.");

            CreateAppRecord(inputs.AppPath, app, "front-desk");
            var createdId = form?.AppRecord?.RecordId;
            if (!Guid.TryParse(createdId, out _) || createdId == recordId || path is not null ||
                form?.AppRecord?.WorkspaceId != "front-desk" || form.Outputs.Single().Id != "desk" ||
                editors["packages"].Value() is not null || editors["contact"].Value() is not null)
                throw new InvalidOperationException("Creating a Record did not open a fresh draft in the selected workspace.");
            var clipboardBeforeIncomplete = smokeClipboard;
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (output is not null || smokeClipboard != clipboardBeforeIncomplete)
                throw new InvalidOperationException("The new Record prepared output before its required fields were supplied.");

            ((TextBox)editors["packages"].Control).Text = "3";
            ((TextBox)editors["contact"].Control).Text = "Fictional Dispatch";
            var created = Path.Combine(temp.FullName, "native-created-record.json");
            smokeSaveCopyPath = created;
            SaveButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (HasPendingEdits() || !File.Exists(created) ||
                settings.Recent.Any(recent => recent.Path == created))
                throw new InvalidOperationException("The new App Record was not saved as a separate JSON file.");
            OpenAppRecord(new AppRecordFiles(inputs.AppPath, created), app, Files.Read(created), "front-desk");
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (form?.AppRecord?.RecordId != createdId || smokeClipboard != "Expect 3 packages for Fictional Dispatch.")
                throw new InvalidOperationException("The new App Record lost its ID or workspace output after reopening.");
        }
        finally
        {
            smokeSaveCopyPath = null;
            temp.Delete(recursive: true);
        }
    }

    private void SmokeDesktopLibrary(string fixture, string formFixture)
    {
        const string shipmentId = "VF-22222222-2222-4222-8222-222222222222";
        const string southShipmentId = "VF-55555555-5555-4555-8555-555555555555";
        const string gateSnippetId = "VF-33333333-3333-4333-8333-333333333333";
        const string handoffSnippetId = "VF-66666666-6666-4666-8666-666666666666";
        const string handoffText = "Dispatch handoff — keep {{reference}} literal.\nUse bay 4.";
        const string dispatchEmail = "To: dispatch@example.test\nCc: audit@example.test\nSubject: Dispatch 000042\n\n" +
            "Your package 000042 has shipped.\nUse the north entrance.";
        const string dockEmail = "Bcc: archive@example.test\nTo: warehouse@example.test\n\nBay 4 is ready.\nUse the north entrance.";
        const string exactLabel = "DEMO  04";
        const string exactLabelOutput = "Compare the fictional label DEMO  04 exactly.";
        const string localRoutingOutput = "Reference 000147\nRoute: Local courier\nHandoff: Stage at bay 1.";
        const string freightRoutingOutput = "Reference 000147\nRoute: Regional freight\nHandoff: Stage at bay 4.";
        const string routineOutput = "Reference 000148\nPriority: Routine dispatch\nQueue: Standard lane.";
        const string urgentOutput = "Reference 000148\nPriority: Urgent dispatch\nQueue: Expedited lane.";
        const string sealPendingOutput = "Reference 000149\nSeal: Seal pending\nRelease: Hold for sealing.";
        const string sealAppliedOutput = "Reference 000149\nSeal: Seal applied\nRelease: Ready for dispatch.";
        const string alertsOffOutput = "Reference 000152\nAlerts: Quiet mode\nHandoff: Log dispatch locally.";
        const string alertsOnOutput = "Reference 000152\nAlerts: Dispatch alerts enabled\nHandoff: Notify the next shift.";
        const string weightOutput = "Reference 000153\nWeight: 0012.50 kg\nAllowance: 0.50 kg";
        string[] compatibleTemplates =
            ["legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email", "exact-match-note", "dispatch-routing",
                "dispatch-priority", "dispatch-seal", "dispatch-alert", "dispatch-weight"];
        void InteractWithNextDialog(Action<Window> interact)
        {
            Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(() =>
            {
                var dialog = OwnedWindows.OfType<Window>().Single(window => window.IsVisible);
                try { interact(dialog); }
                finally { if (dialog.IsVisible) dialog.DialogResult = false; }
            }));
        }

        void ChooseFromShelf(MenuItem menu, string? id)
        {
            InteractWithNextDialog(dialog =>
            {
                if (id is null)
                {
                    dialog.DialogResult = false;
                    return;
                }
                var panel = (StackPanel)dialog.Content;
                var picker = panel.Children.OfType<ComboBox>().Single();
                if (menu == OpenImportedTemplateMenu &&
                    !picker.Items.OfType<Choice>().Select(item => item.Id).SequenceEqual(compatibleTemplates))
                    throw new InvalidOperationException("The template picker did not match the compatible shelf entries.");
                picker.SelectedItem = picker.Items.OfType<Choice>().Single(item => item.Id == id);
                panel.Children.OfType<WrapPanel>().Single().Children.OfType<Button>().Single(button => button.IsDefault)
                    .RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            });
            menu.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        }

        void VerifyField(string id, string value, bool matches = true)
        {
            InteractWithNextDialog(dialog =>
            {
                var panel = (StackPanel)dialog.Content;
                panel.Children.OfType<TextBox>().Single().Text = value;
                panel.Children.OfType<WrapPanel>().Single().Children.OfType<Button>().Single(button => button.IsDefault)
                    .RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            });
            editors[id].Verify!.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            var feedback = matches ? T("Verified.", "核对通过。") : T("The two values differ.", "两次输入的值不一致。");
            if (form?.Fields.Single(field => field.Id == id).Status != (matches ? "verified" : "mismatch") ||
                Status.Text != feedback)
                throw new InvalidOperationException("Verification of an imported template did not produce the expected result.");
        }

        void CopyReview(string expected)
        {
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard != expected)
                throw new InvalidOperationException("The imported form did not copy its expected output.");
        }

        ComboBox CheckRouting(string route, string? reference)
        {
            var choices = new[] { new Choice("local", "Local courier"), new Choice("freight", "Regional freight") };
            if (form?.Title != "Dispatch routing" || editors["route"].Control is not ComboBox picker ||
                editors["reference"].Control is not TextBox || editors["reference"].Value() != reference ||
                !picker.Items.OfType<Choice>().Where(choice => choice.Id.Length > 0).SequenceEqual(choices) ||
                picker.SelectedItem is not Choice selection || selection != choices.Single(choice => choice.Id == route))
                throw new InvalidOperationException("The migrated routing form lost its dropdown order, selected route, or reference.");
            return picker;
        }

        RadioChoices CheckPriority(string priority, string? reference)
        {
            var choices = new[] { new Choice("routine", "Routine dispatch"), new Choice("urgent", "Urgent dispatch") };
            if (form?.Title != "Dispatch priority" || editors["priority"].Control is not RadioChoices radios ||
                editors["reference"].Control is not TextBox || editors["reference"].Value() != reference)
                throw new InvalidOperationException("The migrated priority form did not show radio choices and its expected reference.");
            var buttons = radios.Items.OfType<RadioButton>().ToArray();
            if (!buttons.Select(button => button.Tag).SequenceEqual(choices) ||
                !buttons.Select(button => (button.Content as TextBlock)?.Text).SequenceEqual(choices.Select(choice => choice.Label)) ||
                radios.Value != priority || buttons.Count(button => button.IsChecked == true) != 1 ||
                buttons.Single(button => button.IsTabStop).Tag is not Choice entry || entry.Id != priority)
                throw new InvalidOperationException("The radio labels, selection, or keyboard entry point did not match the priority field.");
            return radios;
        }

        static CheckBox CheckBoolean(MainWindow window, string title, string field, bool selected, string? reference)
        {
            if (window.form?.Title != title || window.editors[field].Control is not CheckBox check ||
                check.IsThreeState || check.IsChecked != selected ||
                window.editors[field].Value() != (selected ? "true" : "false") ||
                window.editors["reference"].Control is not TextBox || window.editors["reference"].Value() != reference)
                throw new InvalidOperationException($"{title} lost its checkbox state or reference.");
            return check;
        }

        CheckBox CheckSeal(bool applied, string? reference) =>
            CheckBoolean(this, "Dispatch seal", "sealed", applied, reference);

        CheckBox CheckAlert(bool enabled, string? reference) =>
            CheckBoolean(this, "Dispatch alert", "alerts", enabled, reference);

        void ToggleCheckbox(CheckBox check)
        {
            var peer = new CheckBoxAutomationPeer(check);
            if (peer.GetPattern(PatternInterface.Toggle) is not IToggleProvider toggle)
                throw new InvalidOperationException("The checkbox did not expose a native toggle.");
            toggle.Toggle();
            if (!previewNeedsCommit || output is not null)
                throw new InvalidOperationException("Toggling the checkbox kept stale output available.");
        }

        void ToggleSeal(bool current)
        {
            ToggleCheckbox(CheckSeal(current, "000149"));
            CheckSeal(!current, "000149");
        }

        void ToggleAlert(bool current)
        {
            ToggleCheckbox(CheckAlert(current, "000152"));
            CheckAlert(!current, "000152");
        }

        static void CheckWeight(MainWindow window, string? weight, string? reference)
        {
            if (window.form is not { Title: "Dispatch weight" } draft ||
                !draft.Fields.Select(field => field.Id).SequenceEqual(new[] { "weight", "allowance", "reference" }) ||
                draft.Fields[0] is not { Kind: "number", Optional: false } || draft.Fields[0].Value != weight ||
                draft.Fields[1] is not { Kind: "number", Optional: true, Value: "0.50" } ||
                draft.Fields[2].Value != reference ||
                window.editors["weight"].Control is not TextBox || window.editors["weight"].Value() != weight ||
                window.editors["allowance"].Control is not TextBox || window.editors["allowance"].Value() != "0.50" ||
                window.editors["reference"].Control is not TextBox || window.editors["reference"].Value() != reference)
                throw new InvalidOperationException("Dispatch weight lost its editor types, field order, reference or exact number values.");
        }

        void ClickOutputAction(string label)
        {
            OutputPanel.Children.OfType<Button>().Concat(
                OutputPanel.Children.OfType<WrapPanel>().SelectMany(panel => panel.Children.OfType<Button>()))
                .Single(button => Equals(button.Content, label)).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        }

        void DiscardDraft()
        {
            if (!HasPendingEdits()) throw new InvalidOperationException("Expected the fictional draft to have unsaved changes.");
            InteractWithNextDialog(dialog =>
            {
                var actions = ((StackPanel)dialog.Content).Children.OfType<WrapPanel>().Single();
                actions.Children.OfType<Button>().Single(button => Equals(button.Content, T("Discard changes", "放弃更改")))
                    .RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            });
            CloseMenu.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
            if (form is not null) throw new InvalidOperationException("Discard did not close the fictional draft.");
        }

        static void CheckShelfMenus(MainWindow window, bool available)
        {
            if (window.ImportDesktopMenu.IsEnabled == available || window.OpenImportedTemplateMenu.IsEnabled != available ||
                window.OpenImportedRecordMenu.IsEnabled != available || window.CopyImportedSnippetMenu.IsEnabled != available ||
                window.RollBackDesktopImportMenu.IsEnabled != available)
                throw new InvalidOperationException("The File menu did not reflect the availability of the Desktop import.");
        }

        static void CheckAppearance(MainWindow window, bool imported)
        {
            window.UpdateLayout();
            if (ApplicationTheme != (imported ? WpfThemeMode.Dark : WpfThemeMode.Light) ||
                window.ThemeMenu.IsEnabled == imported || window.PreviewDefaultMenu.IsEnabled == imported ||
                window.DarkThemeMenu.IsChecked != imported || window.LightThemeMenu.IsChecked == imported ||
                window.HidePreviewMenu.IsChecked != imported || window.ShowPreviewMenu.IsChecked == imported ||
                (imported && (!(window.ThemeMenu.Header as string ?? "").EndsWith($" ({T("Dark", "深色")})") ||
                    !(window.PreviewDefaultMenu.Header as string ?? "").EndsWith($" ({T("Hide", "隐藏")})"))) ||
                window.ReviewPreviewHost.Visibility != (imported ? Visibility.Collapsed : Visibility.Visible))
                throw new InvalidOperationException("The effective theme or Review preview did not match the expected appearance.");
        }

        LightThemeMenu.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        ShowPreviewMenu.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        CheckAppearance(this, imported: false);

        var original = File.ReadAllBytes(fixture);
        var originalSettings = System.Text.Json.JsonSerializer.Serialize(settings);
        var originalRecents = settings.Recent.ToArray();
        var temp = Directory.CreateTempSubdirectory("veraflow-desktop-import-smoke-");
        try
        {
            var libraryPath = Path.Combine(temp.FullName, "library.json");
            File.WriteAllBytes(libraryPath, original);
            var shelfPath = Path.Combine(temp.FullName, "desktop-library-import.json");
            var baselinePath = Path.Combine(temp.FullName, "settings.json");
            settings.Save(baselinePath);
            var baselineBytes = File.ReadAllBytes(baselinePath);
            void CheckReopenedAppearance(string path, bool imported, string? formPath = null, Action<MainWindow>? checkForm = null)
            {
                var reopened = new MainWindow(true, baselinePath, path);
                try
                {
                    reopened.LoadPath(formPath ?? formFixture);
                    CheckAppearance(reopened, imported);
                    CheckShelfMenus(reopened, available: File.Exists(path));
                    checkForm?.Invoke(reopened);
                }
                finally { reopened.Close(); }
            }

            var corruptPath = Path.Combine(temp.FullName, "corrupt-shelf.json");
            Files.Write(corruptPath, "{");
            CheckReopenedAppearance(corruptPath, imported: false);
            if (Files.Read(corruptPath) != "{")
                throw new InvalidOperationException("Opening a corrupt shelf changed it.");

            desktopImport = new(shelfPath, engine);
            var savedCopy = Path.Combine(temp.FullName, "saved-copy.veraflow");
            var savedEmailCopy = Path.Combine(temp.FullName, "dispatch-email.veraflow");
            var savedExactCopy = Path.Combine(temp.FullName, "exact-match-note.veraflow");
            var savedRoutingCopy = Path.Combine(temp.FullName, "dispatch-routing.veraflow");
            var savedPriorityCopy = Path.Combine(temp.FullName, "dispatch-priority.veraflow");
            var savedSealCopy = Path.Combine(temp.FullName, "dispatch-seal.veraflow");
            var savedAlertCopy = Path.Combine(temp.FullName, "dispatch-alert.veraflow");
            var savedWeightCopy = Path.Combine(temp.FullName, "dispatch-weight.veraflow");
            void AttemptSave(string target)
            {
                smokeSaveCopyPath = target;
                Feedback("");
                SaveButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                smokeSaveCopyPath = null;
            }
            ImportDesktopLibrary(libraryPath);
            var (_, migration) = new DesktopLibraryImport(shelfPath, engine).Browse();
            if (!migration.Templates.Select(item => item.Id).SequenceEqual(compatibleTemplates) ||
                migration.Records is not { Length: 2 } records ||
                !records.Any(item => item.Id == shipmentId && item.Name == "North Depot shipment") ||
                !records.Any(item => item.Id == southShipmentId && item.Name == "South Annex shipment") ||
                migration.Snippets is not { Length: 2 } snippets ||
                !snippets.Any(item => item.Id == gateSnippetId && item.Name == "Gate note" && item.Folder == "") ||
                !snippets.Any(item => item.Id == handoffSnippetId && item.Name == "Dispatch handoff" &&
                    item.Folder == "Fulfillment / Dispatch workspace") ||
                migration.Skipped != 0 || Status.Text != ImportSummary(migration))
                throw new InvalidOperationException("Desktop import did not persist the expected shelf and counts.");
            CheckShelfMenus(this, available: true);
            CheckAppearance(this, imported: true);
            CheckReopenedAppearance(shelfPath, imported: true);
            PreviewOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (ReviewPreviewHost.Visibility != Visibility.Visible || !HidePreviewMenu.IsChecked)
                throw new InvalidOperationException("The per-form preview control could not override the imported default.");
            Tabs.SelectedItem = OutputTab;
            if (OutputPanel.Children.Count < 2)
                throw new InvalidOperationException("The imported review preference hid the Output tab's content.");
            Tabs.SelectedItem = ReviewTab;

            var shelfBefore = File.ReadAllBytes(shelfPath);
            var replacement = Path.Combine(temp.FullName, "replacement.json");
            Files.Write(replacement, Files.Read(libraryPath).Replace("Packing slip", "Replacement packing slip"));
            Feedback("");
            Run(() => ImportDesktopLibrary(replacement));
            if (Status.Text.Length == 0 || !File.ReadAllBytes(shelfPath).SequenceEqual(shelfBefore))
                throw new InvalidOperationException("Import over an active shelf was not rejected.");

            ChooseFromShelf(OpenImportedTemplateMenu, "legacy-packing-slip");
            if (form?.Title != "Packing slip" || !form.Fields.Select(field => field.Id).SequenceEqual(new[] { "reference", "destination" }) ||
                form.Fields.Any(field => field.Value is not null) || path is not null)
                throw new InvalidOperationException("Opening an imported template did not start a clean local draft.");
            ((TextBox)editors["reference"].Control).Text = "000184";
            ((TextBox)editors["destination"].Control).Text = "North Depot";
            CopyReview("Pack 000184 for North Depot.");
            DiscardDraft();

            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-note");
            if (form?.Title != "Dispatch note" || form.Fields.Any(field => field.Value is not null || field.Status == "verified"))
                throw new InvalidOperationException("The imported source template retained its saved responses or verification.");
            ((TextBox)editors["reference"].Control).Text = "000184";
            ((TextBox)editors["destination"].Control).Text = "North Depot";
            VerifyField("reference", "000184");
            CopyReview("Dispatch 000184 to North Depot.");
            DiscardDraft();

            ChooseFromShelf(OpenImportedTemplateMenu, "dock-email");
            if (form?.Title != "Dock email" || form.Fields.Single() is not { Id: "bay", Value: null })
                throw new InvalidOperationException("The subjectless imported email did not open as a blank form.");
            ((TextBox)editors["bay"].Control).Text = "4";
            CopyReview(dockEmail);
            DiscardDraft();

            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-email");
            if (form?.Title != "Dispatch email" || form.Fields.Single() is not { Id: "reference", Value: null } ||
                System.Text.Json.JsonSerializer.Serialize(settings) != originalSettings)
                throw new InvalidOperationException("Opening the imported email did not start a clean independent draft.");
            var previousClipboard = smokeClipboard;
            ((TextBox)editors["reference"].Control).Text = "000042";
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard != previousClipboard || !form.Fields.Single().NeedsCheck)
                throw new InvalidOperationException("An unverified imported email could be copied.");
            VerifyField("reference", "000042");
            Tabs.SelectedItem = OutputTab;
            ClickOutputAction(T("Prepare Output", "准备输出"));
            if (output?.ClipboardText != dispatchEmail || output.TextFile.Text != dispatchEmail ||
                !output.Sections.Select(section => section.Id).SequenceEqual(new[] { "to", "cc", "subject", "body" }))
                throw new InvalidOperationException("The imported email prepared unexpected headers or draft text.");
            ClickOutputAction(T("Copy Entire Output", "复制全部输出"));
            if (smokeClipboard != dispatchEmail)
                throw new InvalidOperationException("The full imported email draft did not copy as prepared.");
            AttemptSave(savedEmailCopy);
            if (HasPendingEdits() || !File.Exists(savedEmailCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedEmailCopy).SequenceEqual(originalRecents))
                throw new InvalidOperationException("Saving the imported email changed previous recents or lost edits.");
            var savedEmailBytes = File.ReadAllBytes(savedEmailCopy);
            LoadPath(savedEmailCopy);
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (form?.Fields.Single() is not { Value: "000042", Status: "verified" } || smokeClipboard != dispatchEmail)
                throw new InvalidOperationException("Reopening the saved email lost its verification or draft text.");
            var recentsWithEmailCopy = settings.Recent.ToArray();

            ChooseFromShelf(OpenImportedTemplateMenu, "exact-match-note");
            if (form?.Title != "Exact-match note" || form.Fields.Single() is not { Id: "label", Value: null })
                throw new InvalidOperationException("The exact-match template did not open as a blank form.");
            ((TextBox)editors["label"].Control).Text = exactLabel;
            VerifyField("label", "demo  04", matches: false);
            VerifyField("label", "DEMO 04", matches: false);
            previousClipboard = smokeClipboard;
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            Tabs.SelectedItem = OutputTab;
            ClickOutputAction(T("Prepare Output", "准备输出"));
            if (smokeClipboard != previousClipboard || output is not null ||
                form?.Fields.Single() is not { Value: exactLabel, Status: "mismatch" })
                throw new InvalidOperationException("A spacing mismatch changed the captured label or allowed output.");
            Tabs.SelectedItem = ReviewTab;
            VerifyField("label", exactLabel);
            CopyReview(exactLabelOutput);
            AttemptSave(savedExactCopy);
            if (HasPendingEdits() || !File.Exists(savedExactCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedExactCopy).SequenceEqual(recentsWithEmailCopy))
                throw new InvalidOperationException("Saving the exact-match note changed prior recents or lost its verified value.");
            var savedExactBytes = File.ReadAllBytes(savedExactCopy);
            LoadPath(savedExactCopy);
            if (form?.Fields.Single() is not { Value: exactLabel, Status: "verified" })
                throw new InvalidOperationException("Reopening the exact-match note lost the verified label.");
            smokeClipboard = null;
            CopyReview(exactLabelOutput);

            var recentsBeforeRoutingCopy = settings.Recent.ToArray();
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-routing");
            CheckRouting("local", reference: null);
            ((TextBox)editors["reference"].Control).Text = "000147";
            CopyReview(localRoutingOutput);
            var routes = CheckRouting("local", "000147");
            routes.SelectedItem = routes.Items.OfType<Choice>().Single(choice => choice.Id == "freight");
            CopyReview(freightRoutingOutput);
            CheckRouting("freight", "000147");
            AttemptSave(savedRoutingCopy);
            if (HasPendingEdits() || !File.Exists(savedRoutingCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedRoutingCopy).SequenceEqual(recentsBeforeRoutingCopy))
                throw new InvalidOperationException("Saving Dispatch routing changed prior recents or lost its selected route.");
            var savedRoutingBytes = File.ReadAllBytes(savedRoutingCopy);
            LoadPath(savedRoutingCopy);
            CheckRouting("freight", "000147");
            smokeClipboard = null;
            CopyReview(freightRoutingOutput);

            var recentsBeforePriorityCopy = settings.Recent.ToArray();
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-priority");
            CheckPriority("routine", reference: null);
            ((TextBox)editors["reference"].Control).Text = "000148";
            CopyReview(routineOutput);
            var priority = CheckPriority("routine", "000148");
            UpdateLayout();
            var routine = priority.Items.OfType<RadioButton>().Single(button => button.IsChecked == true);
            var other = new RadioChoices(form!.Fields.Single(field => field.Id == "priority"));
            if (other.Items.OfType<RadioButton>().First().GroupName == routine.GroupName)
                throw new InvalidOperationException("Independent radio fields shared a group.");
            priority.IsEnabled = false;
            if (priority.Items.OfType<RadioButton>().Any(button => button.IsEnabled))
                throw new InvalidOperationException("Disabling the radio field left an option editable.");
            priority.IsEnabled = true;
            var source = PresentationSource.FromVisual(routine) ?? throw new InvalidOperationException("The radio buttons were not rendered.");
            var nextChoice = new KeyEventArgs(Keyboard.PrimaryDevice, source, Environment.TickCount, Key.Right)
            {
                RoutedEvent = Keyboard.PreviewKeyDownEvent,
            };
            routine.RaiseEvent(nextChoice);
            if (!nextChoice.Handled || other.Value != "routine")
                throw new InvalidOperationException("The radio arrow action failed or selected another field.");
            CheckPriority("urgent", "000148");
            CopyReview(urgentOutput);
            AttemptSave(savedPriorityCopy);
            if (HasPendingEdits() || !File.Exists(savedPriorityCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedPriorityCopy).SequenceEqual(recentsBeforePriorityCopy))
                throw new InvalidOperationException("Saving Dispatch priority changed prior recents or lost its selection.");
            var savedPriorityBytes = File.ReadAllBytes(savedPriorityCopy);
            LoadPath(savedPriorityCopy);
            CheckPriority("urgent", "000148");
            smokeClipboard = null;
            CopyReview(urgentOutput);

            var recentsBeforeSealCopy = settings.Recent.ToArray();
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-seal");
            CheckSeal(applied: false, reference: null);
            var seal = form!.Fields.Single(field => field.Id == "sealed");
            if (BuildEditor(seal with { Optional = true }).Control is not ComboBox ||
                BuildEditor(seal with { Value = null }).Control is not ComboBox ||
                BuildEditor(seal with { DefaultValue = null }).Control is not ComboBox)
                throw new InvalidOperationException("Optional, unanswered, or default-free Booleans lost their picker.");
            ((TextBox)editors["reference"].Control).Text = "000149";
            CopyReview(sealPendingOutput);
            ToggleSeal(current: false);
            CopyReview(sealAppliedOutput);
            ToggleSeal(current: true);
            CopyReview(sealPendingOutput);
            ToggleSeal(current: false);
            CopyReview(sealAppliedOutput);
            AttemptSave(savedSealCopy);
            if (HasPendingEdits() || !File.Exists(savedSealCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedSealCopy).SequenceEqual(recentsBeforeSealCopy))
                throw new InvalidOperationException("Saving Dispatch seal changed prior recents or lost its checked state.");
            var savedSealBytes = File.ReadAllBytes(savedSealCopy);
            LoadPath(savedSealCopy);
            CheckSeal(applied: true, reference: "000149");
            smokeClipboard = null;
            CopyReview(sealAppliedOutput);

            var recentsBeforeAlertCopy = settings.Recent.ToArray();
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-alert");
            CheckAlert(enabled: false, reference: null);
            var alert = form!.Fields.Single(field => field.Id == "alerts");
            if (alert is not { Kind: "boolean", DefaultValue: "false", Optional: false })
                throw new InvalidOperationException("The migrated Dispatch alert lost its explicit off default.");
            ((TextBox)editors["reference"].Control).Text = "000152";
            CopyReview(alertsOffOutput);
            ToggleAlert(current: false);
            CopyReview(alertsOnOutput);
            ToggleAlert(current: true);
            CopyReview(alertsOffOutput);
            ToggleAlert(current: false);
            CopyReview(alertsOnOutput);
            AttemptSave(savedAlertCopy);
            if (HasPendingEdits() || !File.Exists(savedAlertCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedAlertCopy).SequenceEqual(recentsBeforeAlertCopy))
                throw new InvalidOperationException("Saving Dispatch alert changed prior recents or lost its on state.");
            var savedAlertBytes = File.ReadAllBytes(savedAlertCopy);

            var recentsBeforeWeightCopy = settings.Recent.ToArray();
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-weight");
            CheckWeight(this, weight: null, reference: null);
            ((TextBox)editors["reference"].Control).Text = "000153";
            var clipboardBeforeInvalidWeight = smokeClipboard;
            foreach (var invalidWeight in new[] { "", "12kg" })
            {
                ((TextBox)editors["weight"].Control).Text = invalidWeight;
                Feedback("");
                CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                if (output is not null || smokeClipboard != clipboardBeforeInvalidWeight || Status.Text.Length == 0 ||
                    form!.Fields[0].Value is not null || ((TextBox)editors["weight"].Control).Text != invalidWeight)
                    throw new InvalidOperationException("A missing or malformed weight was accepted, copied, or lost from the editor.");
            }
            ((TextBox)editors["weight"].Control).Text = "0012.50";
            CopyReview(weightOutput);
            CheckWeight(this, weight: "0012.50", reference: "000153");
            AttemptSave(savedWeightCopy);
            if (HasPendingEdits() || !File.Exists(savedWeightCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedWeightCopy).SequenceEqual(recentsBeforeWeightCopy))
                throw new InvalidOperationException("Saving Dispatch weight changed prior recents or lost its values.");
            var savedWeightBytes = File.ReadAllBytes(savedWeightCopy);

            var settingsWithTemplateCopies = System.Text.Json.JsonSerializer.Serialize(settings);
            var recentsWithTemplateCopies = settings.Recent.ToArray();

            ChooseFromShelf(OpenImportedRecordMenu, southShipmentId);
            if (form?.Title != "South Annex shipment" || editors["reference"].Value() != "000043" ||
                editors["destination"].Value() != "South Annex" ||
                editors["remarks"].Value()?.Replace("\r\n", "\n") != "Handle with care\nRoute by rail." ||
                editors["other"].Value() is not null || path is not null)
                throw new InvalidOperationException("The second imported record lost its multiline or missing values.");
            CopyReview("Dispatch 000043 to South Annex.");
            if (HasPendingEdits()) throw new InvalidOperationException("Opening and copying the second record changed its values.");

            ChooseFromShelf(OpenImportedRecordMenu, shipmentId);
            CheckAppearance(this, imported: true);
            if (form?.Title != "North Depot shipment" || editors["reference"].Value() != "000042" ||
                editors["destination"].Value() != "North Depot" || path is not null ||
                form.Instructions?.Contains("Dispatch manifest") != true || !form.Instructions.Contains("MN-0042") ||
                System.Text.Json.JsonSerializer.Serialize(settings) != settingsWithTemplateCopies)
                throw new InvalidOperationException("Opening the imported record lost its values or changed the native settings.");
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard != "Dispatch 000042 to North Depot.")
                throw new InvalidOperationException("The migrated record did not prepare its expected output.");

            ((TextBox)editors["destination"].Control).Text = "Fictional saved depot";
            AttemptSave(libraryPath);
            if (Status.Text.Length == 0 || !HasPendingEdits() || !File.ReadAllBytes(libraryPath).SequenceEqual(original))
                throw new InvalidOperationException("Save Copy accepted the original Desktop library path.");
            var existingCopy = Path.Combine(temp.FullName, "existing-copy.veraflow");
            Files.Write(existingCopy, "Existing fictional copy");
            AttemptSave(existingCopy);
            if (Status.Text.Length == 0 || !HasPendingEdits() || Files.Read(existingCopy) != "Existing fictional copy")
                throw new InvalidOperationException("Save Copy overwrote an existing file.");
            AttemptSave(savedCopy);
            if (HasPendingEdits() || !File.Exists(savedCopy) ||
                !settings.Recent.Where(recent => recent.Path != savedCopy).SequenceEqual(recentsWithTemplateCopies))
                throw new InvalidOperationException("Saving an imported record copy changed the previous recent forms or lost edits.");
            var savedBytes = File.ReadAllBytes(savedCopy);
            var settingsBeforeRollback = System.Text.Json.JsonSerializer.Serialize(settings);

            ((TextBox)editors["destination"].Control).Text = "Pending fictional depot";
            var clipboardBeforeCancel = smokeClipboard;
            ChooseFromShelf(CopyImportedSnippetMenu, null);
            if (smokeClipboard != clipboardBeforeCancel)
                throw new InvalidOperationException("Canceling imported snippet selection changed the clipboard.");
            ChooseFromShelf(CopyImportedSnippetMenu, gateSnippetId);
            if (smokeClipboard != "Use the fictional North Depot gate.")
                throw new InvalidOperationException("The unlinked snippet did not copy as stored.");
            ChooseFromShelf(CopyImportedSnippetMenu, handoffSnippetId);
            if (smokeClipboard != handoffText || form?.Title != "North Depot shipment" || path != savedCopy ||
                !HasPendingEdits() || editors["destination"].Value() != "Pending fictional depot" ||
                System.Text.Json.JsonSerializer.Serialize(settings) != settingsBeforeRollback)
                throw new InvalidOperationException("Copying the linked snippet changed its text or disturbed the open draft or native settings.");

            void RollBack(bool confirm, bool stale = false)
            {
                InteractWithNextDialog(dialog =>
                {
                    if (stale) Files.Write(shelfPath, Files.Read(shelfPath) + "\n");
                    var buttons = ((StackPanel)dialog.Content).Children.OfType<WrapPanel>().Single().Children.OfType<Button>();
                    buttons.Single(button => button.IsCancel == !confirm).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                });
                RollBackDesktopImportMenu.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
            }
            RollBack(confirm: false);
            if (!desktopImport.Exists || !HasPendingEdits())
                throw new InvalidOperationException("Canceling rollback changed the shelf or open draft.");
            CheckAppearance(this, imported: true);
            RollBack(confirm: true, stale: true);
            if (!desktopImport.Exists || !HasPendingEdits() || Status.Text.Length == 0)
                throw new InvalidOperationException("A stale rollback changed the shelf, appearance, or open draft.");
            CheckAppearance(this, imported: true);
            RollBack(confirm: true);
            CheckAppearance(this, imported: false);
            CheckReopenedAppearance(shelfPath, imported: false, formPath: savedAlertCopy, checkForm: reopened =>
            {
                CheckBoolean(reopened, "Dispatch alert", "alerts", selected: true, reference: "000152");
                reopened.CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                if (reopened.smokeClipboard != alertsOnOutput)
                    throw new InvalidOperationException("The standalone Dispatch alert copy lost its output after rollback.");

                reopened.LoadPath(savedWeightCopy);
                CheckWeight(reopened, weight: "0012.50", reference: "000153");
                reopened.CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                if (reopened.smokeClipboard != weightOutput)
                    throw new InvalidOperationException("The standalone Dispatch weight copy lost its output after rollback.");
            });
            CheckShelfMenus(this, available: false);
            if (desktopImport.Exists ||
                !File.ReadAllBytes(libraryPath).SequenceEqual(original) || !File.ReadAllBytes(savedCopy).SequenceEqual(savedBytes) ||
                !File.ReadAllBytes(savedEmailCopy).SequenceEqual(savedEmailBytes) ||
                !File.ReadAllBytes(savedExactCopy).SequenceEqual(savedExactBytes) ||
                !File.ReadAllBytes(savedRoutingCopy).SequenceEqual(savedRoutingBytes) ||
                !File.ReadAllBytes(savedPriorityCopy).SequenceEqual(savedPriorityBytes) ||
                !File.ReadAllBytes(savedSealCopy).SequenceEqual(savedSealBytes) ||
                !File.ReadAllBytes(savedAlertCopy).SequenceEqual(savedAlertBytes) ||
                !File.ReadAllBytes(savedWeightCopy).SequenceEqual(savedWeightBytes) ||
                !File.ReadAllBytes(baselinePath).SequenceEqual(baselineBytes) ||
                System.Text.Json.JsonSerializer.Serialize(settings) != settingsBeforeRollback)
                throw new InvalidOperationException("Rollback changed the original library, native settings or recents, or the saved copy.");
            OpenImportedForm(record: true);
            CopyImportedSnippet();
            if (smokeClipboard != handoffText)
                throw new InvalidOperationException("Copying a snippet after rollback changed the clipboard.");
            if (form?.Title != "North Depot shipment" || !HasPendingEdits() || editors["destination"].Value() != "Pending fictional depot")
                throw new InvalidOperationException("The rolled-back shelf could open a record again or disrupted the active draft.");
            CopyOutputButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            if (smokeClipboard != "Dispatch 000042 to Pending fictional depot.")
                throw new InvalidOperationException("The active record lost its pending edit after rollback.");
            var savedEmailEngine = new FormEngine(Chinese);
            savedEmailEngine.Send(new { action = "open", content = Files.Read(savedEmailCopy), name = "Dispatch email" });
            if (savedEmailEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != dispatchEmail)
                throw new InvalidOperationException("The saved email draft could not be prepared after rollback.");
            var savedExactEngine = new FormEngine(Chinese);
            var savedLabel = savedExactEngine.Send(new { action = "open", content = Files.Read(savedExactCopy), name = "Exact-match note" }).Form;
            if (savedLabel?.Fields.Single() is not { Value: exactLabel, Status: "verified" } ||
                savedExactEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != exactLabelOutput ||
                savedExactEngine.Send(new { action = "verify", field = "label", value = "demo  04" }).Matched != false ||
                savedExactEngine.Send(new { action = "verify", field = "label", value = "DEMO 04" }).Matched != false ||
                savedExactEngine.Send(new { action = "verify", field = "label", value = exactLabel }).Matched != true ||
                savedExactEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != exactLabelOutput)
                throw new InvalidOperationException("The saved note lost its verified label or exact rule after rollback.");
            var savedRoutingEngine = new FormEngine(Chinese);
            var savedRouting = savedRoutingEngine.Send(new { action = "open", content = Files.Read(savedRoutingCopy), name = "Dispatch routing" }).Form;
            if (savedRouting?.Fields.Single(field => field.Id == "route").Value != "freight" ||
                savedRouting.Fields.Single(field => field.Id == "reference").Value != "000147" ||
                savedRoutingEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != freightRoutingOutput)
                throw new InvalidOperationException("The standalone routing copy lost its values or output after rollback.");
            var savedPriorityEngine = new FormEngine(Chinese);
            var savedPriority = savedPriorityEngine.Send(new { action = "open", content = Files.Read(savedPriorityCopy), name = "Dispatch priority" }).Form;
            if (savedPriority?.Fields.Single(field => field.Id == "priority") is not { Kind: "radio", Value: "urgent" } ||
                savedPriority.Fields.Single(field => field.Id == "reference").Value != "000148" ||
                savedPriorityEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != urgentOutput)
                throw new InvalidOperationException("The standalone priority copy lost its values or output after rollback.");
            var savedSealEngine = new FormEngine(Chinese);
            var savedSeal = savedSealEngine.Send(new { action = "open", content = Files.Read(savedSealCopy), name = "Dispatch seal" }).Form;
            if (savedSeal?.Fields.Single(field => field.Id == "sealed") is not { Kind: "boolean", Value: "true", DefaultValue: "false" } ||
                savedSeal.Fields.Single(field => field.Id == "reference").Value != "000149" ||
                savedSealEngine.Send(new { action = "prepare-output" }).Output?.ClipboardText != sealAppliedOutput)
                throw new InvalidOperationException("The standalone seal copy lost its checked state or output after rollback.");

            ImportDesktopLibrary(libraryPath);
            CheckAppearance(this, imported: true);
            CheckShelfMenus(this, available: true);
            if (!File.ReadAllBytes(shelfPath).SequenceEqual(shelfBefore) ||
                !File.ReadAllBytes(libraryPath).SequenceEqual(original) ||
                System.Text.Json.JsonSerializer.Serialize(settings) != settingsBeforeRollback ||
                !HasPendingEdits() || editors["destination"].Value() != "Pending fictional depot")
                throw new InvalidOperationException("Re-import did not restore the original shelf or disturbed the active draft.");
            DiscardDraft();
            ChooseFromShelf(OpenImportedRecordMenu, shipmentId);
            if (form?.Title != "North Depot shipment" || editors["reference"].Value() != "000042" ||
                editors["destination"].Value() != "North Depot" || path is not null)
                throw new InvalidOperationException("Re-import opened an edited record instead of the original values.");
            CopyReview("Dispatch 000042 to North Depot.");
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-routing");
            CheckRouting("local", reference: null);
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-priority");
            CheckPriority("routine", reference: null);
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-seal");
            CheckSeal(applied: false, reference: null);
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-alert");
            CheckAlert(enabled: false, reference: null);
            ChooseFromShelf(OpenImportedTemplateMenu, "dispatch-weight");
            CheckWeight(this, weight: null, reference: null);
        }
        finally
        {
            smokeSaveCopyPath = null;
            desktopImport = null;
            UpdateDesktopImportMenu();
            ReloadDesktopAppearance(force: true);
            temp.Delete(recursive: true);
        }
    }
}
