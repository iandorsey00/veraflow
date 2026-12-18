using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using Microsoft.Win32;
using VeraFlow.Windows.Engine;
using static VeraFlow.Windows.Desktop.Ui;

namespace VeraFlow.Windows.Desktop;

internal sealed class SourceDialog
{
    private readonly FormEngine engine;
    private readonly LocalSettings settings;
    private readonly string? identity;
    private readonly Window window;
    private readonly ComboBox profiles = new() { DisplayMemberPath = "Label", MinHeight = 30 };
    private readonly TextBox source = Box(multiline: true);
    private readonly StackPanel mappingContent = new();
    private readonly Expander mappingPanel = new() { Margin = new Thickness(0, 7, 0, 8) };
    private readonly TextBlock hint = Text("", true);
    private readonly TextBlock issue = Text("");
    private readonly StackPanel previewContent = new() { Margin = new Thickness(0, 9, 0, 0) };
    private readonly Dictionary<string, ComboBox> mappingControls = new();
    private readonly Choice[] fields;
    private SourcePreview? preview;
    private ComboBox? recordPicker;
    private string? html;
    private bool loading;
    private string?[][]? result;
    private string? SelectedId => (profiles.SelectedItem as Choice)?.Id;
    private StoredProfile? SelectedProfile => SelectedId is { Length: > 0 } id ? settings.Profiles[id] : null;

    public SourceDialog(Window owner, FormEngine engine, LocalSettings settings, string? identity)
    {
        this.engine = engine;
        this.settings = settings;
        this.identity = identity;
        using var schema = JsonDocument.Parse(engine.Send(new { action = "extraction-fields" }).Content!);
        fields = schema.RootElement.GetProperty("fields").EnumerateArray().Select(field =>
            new Choice(field.GetProperty("id").GetString()!, field.GetProperty("label").GetString()!)).ToArray();
        var body = new DockPanel { Margin = new Thickness(20) };
        var footer = new StackPanel { Margin = new Thickness(0, 12, 0, 0) };
        DockPanel.SetDock(footer, Dock.Bottom);
        AutomationProperties.SetLiveSetting(issue, AutomationLiveSetting.Polite);
        footer.Children.Add(issue);
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
        actions.Children.Add(new Button { Content = Cancel, IsCancel = true, Margin = new Thickness(0, 0, 8, 0) });
        actions.Children.Add(Button(T("Review candidates", "审阅候选值"), () => Guard(Find)));
        footer.Children.Add(actions);
        body.Children.Add(footer);

        var panel = new StackPanel();
        var scroll = new ScrollViewer { Content = panel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
        body.Children.Add(scroll);
        var pasteTools = new WrapPanel { Margin = new Thickness(0, 4, 0, 4) };
        Label(panel, T("Source profile", "来源配置"), profiles);
        panel.Children.Add(profiles);
        pasteTools.Children.Add(Button(T("Import .vfsp…", "导入 .vfsp…"), () => Guard(ImportProfile)));
        pasteTools.Children.Add(Button(T("Open Text File…", "打开文本文件…"), () => Guard(OpenText)));
        pasteTools.Children.Add(Button(T("Paste from Clipboard", "从剪贴板粘贴"), () => Guard(() =>
        {
            if (Clipboard.GetDataObject() is { } data && ReadClipboard(data) is { } paste)
                SetSource(paste.Text, paste.Html);
        })));
        panel.Children.Add(pasteTools);
        Label(panel, T("Paste source text", "粘贴来源文本"), source);
        AutomationProperties.SetHelpText(source, T("Paste directly from the browser to include table structure.", "直接从浏览器粘贴以保留表格结构。"));
        source.MaxHeight = 250;
        panel.Children.Add(source);
        AutomationProperties.SetLiveSetting(hint, AutomationLiveSetting.Polite);
        panel.Children.Add(hint);
        mappingPanel.Header = T("Configure mapping", "配置映射");
        mappingPanel.Content = mappingContent;
        panel.Children.Add(mappingPanel);
        var test = Button(T("Test Paste", "测试粘贴"), () => Guard(() => ReadPreview()));
        panel.Children.Add(test);
        panel.Children.Add(previewContent);
        var external = new Expander { Header = T("External extraction files", "外部提取文件"), Margin = new Thickness(0, 10, 0, 5) };
        var fileTools = new WrapPanel { Margin = new Thickness(0, 8, 0, 0) };
        fileTools.Children.Add(Button(T("Import Candidates…", "导入候选值…"), () => Guard(ImportCandidates)));
        fileTools.Children.Add(Button(T("Import Record JSON…", "导入工作记录 JSON…"), () => Guard(ImportRecord)));
        fileTools.Children.Add(Button(T("Export Field Descriptions…", "导出字段说明…"), () => Guard(ExportFields)));
        external.Content = fileTools;
        panel.Children.Add(external);

        window = Dialog(owner, T("Extract from source", "从来源提取"), body, 670);
        window.Loaded += (_, _) => source.Focus();
        profiles.SelectionChanged += (_, _) =>
        {
            if (!loading) Guard(() =>
            {
                RenderMapping();
                ClearPreview();
                if (SelectedProfile is not null && (html is not null || !string.IsNullOrWhiteSpace(source.Text)))
                    ReadPreview();
            });
        };
        DataObject.AddPastingHandler(source, OnPaste);
        source.TextChanged += (_, _) =>
        {
            if (loading) return;
            html = null;
            ClearPreview();
            DescribePaste();
        };
        RefreshProfiles(identity is null ? null : settings.SelectedProfiles.GetValueOrDefault(identity));
    }

    public string?[][]? Show() => window.ShowDialog() == true ? result : null;

    private void Guard(Action action)
    {
        issue.Text = "";
        try { action(); }
        catch (Exception error) { issue.Text = error.Message; }
    }

    private void OnPaste(object sender, DataObjectPastingEventArgs e)
    {
        if (e.IsDragDrop || source.SelectionLength != source.Text.Length) return;
        var sourceData = e.SourceDataObject;
        Guard(() =>
        {
            if (ReadClipboard(sourceData) is not { } paste) return;
            e.CancelCommand();
            SetSource(paste.Text, paste.Html);
        });
    }

    private static (string Text, string? Html)? ReadClipboard(IDataObject data)
    {
        var text = data.GetData(DataFormats.UnicodeText) as string ?? data.GetData(DataFormats.Text) as string;
        var markup = data.GetDataPresent(DataFormats.Html) ? data.GetData(DataFormats.Html) as string : null;
        return markup is null && text is null ? null : (text ?? "", markup?.TrimEnd('\0'));
    }

    internal void SmokePaste(string definition, string sample)
    {
        var profile = engine.Send(new { action = "profile", definition }).Profile!;
        settings.Profiles[profile.Id] = new() { Definition = definition, Name = profile.Name };
        RefreshProfiles(profile.Id);
        var data = new DataObject();
        data.SetData(DataFormats.Html, sample);
        data.SetData(DataFormats.UnicodeText, "Unstructured sample clipboard text");
        var paste = ReadClipboard(data)!.Value;
        SetSource(paste.Text, paste.Html);
        if (!hint.Text.Contains("text/html") || recordPicker?.Items.Count != 2 || recordPicker.SelectedIndex != -1)
            throw new InvalidOperationException("The clipboard preview did not render its two records.");
        source.Text = "Changed text";
        if (preview is not null || html is not null)
            throw new InvalidOperationException("Edited clipboard text retained stale markup.");
    }

    private void SetSource(string value, string? markup)
    {
        if (value.Length > 65_536 || markup?.Length > 1024 * 1024 || value.Contains('\0'))
            throw new FormException(T("Use a smaller paste.", "请缩小粘贴内容。"));
        loading = true;
        source.Text = value;
        html = markup;
        source.CaretIndex = value.Length;
        loading = false;
        ClearPreview();
        DescribePaste();
        if (SelectedProfile is not null && (markup is not null || value.Trim().Length > 0)) ReadPreview();
    }

    private void DescribePaste() => hint.Text = html is not null
        ? (source.Text.Length > 0 ? "text/plain · text/html" : "text/html")
        : source.Text.Length > 0 ? "text/plain" : "";

    private void OpenText()
    {
        var picker = new OpenFileDialog { Filter = "Text (*.txt)|*.txt" };
        if (picker.ShowDialog(window) == true) SetSource(Files.Read(picker.FileName, 4 * 65_536), null);
    }

    private void RefreshProfiles(string? selected)
    {
        loading = true;
        var choices = new[] { new Choice("", T("Labeled text", "带标签的文本")) }
            .Concat(settings.Profiles.Select(profile => new Choice(profile.Key, profile.Value.Name))).ToList();
        profiles.ItemsSource = choices;
        profiles.SelectedItem = choices.FirstOrDefault(choice => choice.Id == selected) ?? choices[0];
        loading = false;
        RenderMapping();
    }

    private void ImportProfile()
    {
        var picker = new OpenFileDialog { Filter = "VeraFlow source profile (*.vfsp)|*.vfsp" };
        if (picker.ShowDialog(window) != true) return;
        var definition = Files.Read(picker.FileName, 64 * 1024);
        var incoming = engine.Send(new { action = "profile", definition }).Profile!;
        if (settings.Profiles.TryGetValue(incoming.Id, out var previous) &&
            MessageBox.Show(window, T("Replace this profile and review its mappings again?", "替换此配置并重新检查映射？"),
                window.Title, MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) return;
        settings.Profiles[incoming.Id] = new()
        {
            Name = incoming.Name, Definition = definition,
            Forms = previous?.Forms ?? new(),
            PendingReview = previous?.Forms.Keys.ToHashSet() ?? new()
        };
        settings.Save();
        RefreshProfiles(incoming.Id);
        ClearPreview();
        if (html is not null || !string.IsNullOrWhiteSpace(source.Text)) ReadPreview();
    }

    private void RenderMapping()
    {
        mappingContent.Children.Clear();
        mappingControls.Clear();
        var profile = SelectedProfile;
        mappingPanel.Visibility = profile is null ? Visibility.Collapsed : Visibility.Visible;
        if (profile is null) return;
        var definition = engine.Send(new { action = "profile", profile.Definition }).Profile!;
        var choices = new[] { new Choice("", T("Leave unmapped", "不映射")) }.Concat(fields).ToArray();
        var existing = identity is null ? null : profile.Forms.GetValueOrDefault(identity);
        foreach (var key in definition.Keys)
        {
            var dropDown = new ComboBox
            {
                ItemsSource = choices, DisplayMemberPath = "Label", MinHeight = 30,
                SelectedItem = choices.FirstOrDefault(choice => choice.Id == existing?.GetValueOrDefault(key)) ?? choices[0],
                Margin = new Thickness(0, 0, 0, 7)
            };
            Label(mappingContent, key, dropDown);
            mappingContent.Children.Add(dropDown);
            mappingControls.Add(key, dropDown);
        }
        if (identity is not null)
            mappingContent.Children.Add(Button(T("Save Mapping", "保存映射"), () => Guard(() =>
            {
                SaveMapping();
                mappingPanel.IsExpanded = false;
            })));
        mappingPanel.IsExpanded = existing is null || (identity is not null && profile.PendingReview.Contains(identity)) ||
            existing.Any(item => !definition.Keys.Contains(item.Key) || fields.All(field => field.Id != item.Value));
        if (existing is { Count: > 0 } && mappingPanel.IsExpanded)
            issue.Text = T("Review and save this mapping before applying values.", "应用值之前，请检查并保存映射。");
    }

    private Dictionary<string, string> CurrentMapping()
    {
        var mapping = mappingControls.Where(entry => (entry.Value.SelectedItem as Choice)?.Id is { Length: > 0 })
            .ToDictionary(entry => entry.Key, entry => ((Choice)entry.Value.SelectedItem).Id);
        if (mapping.Count == 0 || mapping.Values.Distinct(StringComparer.Ordinal).Count() != mapping.Count)
            throw new FormException(T("Map at least one source key and use each form field once.", "请至少映射一个来源键，每个表单字段只使用一次。"));
        return mapping;
    }

    private void SaveMapping()
    {
        if (identity is null || SelectedProfile is not { } profile || SelectedId is not { } id) return;
        profile.Forms[identity] = CurrentMapping();
        profile.PendingReview.Remove(identity);
        settings.SelectedProfiles[identity] = id;
        settings.Save();
        issue.Text = T("Mapping saved for this form.", "已保存此表单的映射。");
    }

    private void ClearPreview()
    {
        preview = null;
        recordPicker = null;
        previewContent.Children.Clear();
    }

    private void ReadPreview()
    {
        if (SelectedProfile is not { } profile)
        {
            issue.Text = T("Labeled text goes directly to candidate review.", "带标签文本可直接进入候选值审阅。");
            return;
        }
        var previous = recordPicker?.SelectedIndex ?? -1;
        var parsed = engine.Send(new { action = "profile-paste", profile.Definition, text = source.Text, html }).Preview!;
        ClearPreview();
        preview = parsed;
        if (preview.Section is { } section) previewContent.Children.Add(Heading(section));
        if (preview.Issue is { } warning) previewContent.Children.Add(Text(warning, true));
        if (preview.Records.Length == 0) return;
        var recordPanel = new StackPanel { Margin = new Thickness(0, 6, 0, 0) };
        recordPicker = new ComboBox
        {
            ItemsSource = preview.Records.Select((row, index) => row.Key ?? $"{T("Record", "记录")} {index + 1}").ToArray(),
            SelectedIndex = preview.Records.Length == 1 ? 0 : previous
        };
        Label(previewContent, T("Source record", "来源记录"), recordPicker);
        previewContent.Children.Add(recordPicker);
        previewContent.Children.Add(recordPanel);
        void RenderRecord()
        {
            recordPanel.Children.Clear();
            if (recordPicker.SelectedIndex < 0) return;
            var row = preview.Records[recordPicker.SelectedIndex];
            if (row.Issue is { } error) recordPanel.Children.Add(Text(error));
            foreach (var (key, dropDown) in mappingControls)
            {
                var destination = (dropDown.SelectedItem as Choice)?.Label;
                var label = destination is not null && (dropDown.SelectedItem as Choice)?.Id.Length > 0
                    ? $"{destination} ({key})" : key;
                var value = row.Cells.GetValueOrDefault(key)?.Quote ?? T("Unresolved", "无法确定");
                recordPanel.Children.Add(Text($"{label}  ·  {value}"));
            }
        }
        recordPicker.SelectionChanged += (_, _) => RenderRecord();
        RenderRecord();
    }

    private void Find()
    {
        if (SelectedProfile is null)
        {
            Review(engine.Send(new { action = "labeled", text = source.Text }).Candidates!);
            return;
        }
        if (preview is null) ReadPreview();
        if (recordPicker?.SelectedIndex is not >= 0)
            throw new FormException(preview?.Issue ?? T("Select a source record.", "请选择一条来源记录。"));
        if (identity is not null && SelectedProfile is { } profile && profile.Forms.TryGetValue(identity, out var saved)
            && (profile.PendingReview.Contains(identity) || saved.Any(pair =>
                !mappingControls.ContainsKey(pair.Key) || fields.All(field => field.Id != pair.Value))))
        {
            mappingPanel.IsExpanded = true;
            throw new FormException(T("Review and save this mapping before applying values.", "应用值之前，请检查并保存映射。"));
        }
        var mapping = CurrentMapping().Select(item => new[] { item.Key, item.Value }).ToArray();
        var candidates = engine.Send(new { action = "profile-row", index = recordPicker.SelectedIndex, mapping }).Candidates!;
        if (candidates.Length == 0) throw new FormException(T("No selected fields have resolved values.", "所选字段没有可用值。"));
        SaveMapping();
        Review(candidates);
    }

    private void ImportCandidates()
    {
        var picker = new OpenFileDialog { Filter = "Candidate JSON (*.json)|*.json" };
        if (picker.ShowDialog(window) != true) return;
        var candidates = engine.Send(new { action = "candidate-file", definition = Files.Read(picker.FileName, 1024 * 1024),
            text = string.IsNullOrWhiteSpace(source.Text) ? null : source.Text }).Candidates!;
        Review(candidates);
    }

    private void ImportRecord()
    {
        var picker = new OpenFileDialog { Filter = "Record JSON (*.json;*.json5)|*.json;*.json5" };
        if (picker.ShowDialog(window) != true) return;
        Review(engine.Send(new { action = "record-file", text = Files.Read(picker.FileName, 1024 * 1024) }).Candidates!);
    }

    private void ExportFields()
    {
        var picker = new SaveFileDialog { FileName = "veraflow-extraction-fields.json", Filter = "JSON (*.json)|*.json" };
        if (picker.ShowDialog(window) == true)
            Files.Write(picker.FileName, engine.Send(new { action = "extraction-fields" }).Content!);
    }

    private void Review(Candidate[] candidates)
    {
        if (candidates.Length == 0) throw new FormException(T("No candidate values found.", "未找到候选值。"));
        var body = new DockPanel { Margin = new Thickness(20) };
        var footer = new StackPanel { Margin = new Thickness(0, 9, 0, 0) };
        DockPanel.SetDock(footer, Dock.Bottom);
        body.Children.Add(footer);
        var error = Text("");
        AutomationProperties.SetLiveSetting(error, AutomationLiveSetting.Polite);
        footer.Children.Add(error);
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
        footer.Children.Add(actions);
        var panel = new StackPanel();
        body.Children.Add(new ScrollViewer { Content = panel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        var review = Dialog(window, T("Review candidates", "审阅候选值"), body, 670);
        var choices = new List<(Candidate Candidate, CheckBox Apply, TextBox Value)>();
        foreach (var candidate in candidates.OrderBy(item => item.Current is null && item.Status == "found"))
        {
            var row = new StackPanel { Margin = new Thickness(0, 0, 0, 15) };
            panel.Children.Add(row);
            row.Children.Add(Heading(candidate.Label));
            if (candidate.Current is { } current) row.Children.Add(Text($"{T("Current value", "当前值")}  ·  {current}", true));
            var accept = new CheckBox { Content = T("Apply this value", "应用此值"), IsChecked = candidate.Status == "found" && candidate.Current is null && !candidate.Clear };
            AutomationProperties.SetName(accept, $"{T("Apply", "应用")} {candidate.Label}");
            var value = Box(candidate.Status == "found" ? candidate.Alternatives.FirstOrDefault()?.Value ?? "" : "", true);
            value.MinHeight = 54;
            if (candidate.Alternatives.Length > 0 && candidate.Status != "found")
            {
                var alternatives = new ComboBox { ItemsSource = candidate.Alternatives.Select(item => item.Value).ToArray() };
                Label(row, T("Alternatives", "备选值"), alternatives);
                alternatives.SelectionChanged += (_, _) => { if (alternatives.SelectedItem is string selected) value.Text = selected; };
                row.Children.Add(alternatives);
            }
            if (candidate.Clear) row.Children.Add(Text(T("Proposed action: clear this field", "建议操作：清空此字段")));
            else
            {
                Label(row, T("Proposed value", "建议值"), value);
                row.Children.Add(value);
            }
            row.Children.Add(accept);
            var evidence = candidate.Alternatives.SelectMany(item => item.Evidence).Select(item => item.Line is int line
                ? $"{T("Line", "行")} {line}  ·  {item.Quote}" : item.Quote).Distinct().ToArray();
            if (evidence.Length > 0)
                row.Children.Add(new Expander { Header = T("Source evidence", "来源证据"), Content = Text(string.Join("\n", evidence), true) });
            choices.Add((candidate, accept, value));
        }
        actions.Children.Add(new Button { Content = T("Back", "返回"), IsCancel = true, Margin = new Thickness(0, 0, 7, 0) });
        actions.Children.Add(Button(T("Apply Selected Values", "应用所选值"), () =>
        {
            var selected = choices.Where(row => row.Apply.IsChecked == true).ToArray();
            if (selected.Length == 0 || selected.Any(row => row.Candidate.Status != "found" && string.IsNullOrWhiteSpace(row.Value.Text)))
            {
                error.Text = T("Select at least one nonempty value.", "请至少选择一个非空值。");
                return;
            }
            var values = selected.Select(row => new[] { row.Candidate.Id, row.Candidate.Clear ? null : row.Value.Text }).ToArray();
            try
            {
                engine.Send(new { action = "validate-candidates", values });
                result = values;
                review.DialogResult = true;
            }
            catch (Exception problem)
            {
                error.Text = problem.Message;
            }
        }));
        if (review.ShowDialog() == true) window.DialogResult = true;
    }
}
