using System.Windows;
using System.Windows.Controls;
using static VeraFlow.Windows.Desktop.Ui;

namespace VeraFlow.Windows.Desktop;

internal static class CollectionDialog
{
    internal record Item(string Id, string Label, string? Detail = null, bool Required = false, bool Selected = false);

    public static string[]? Select(Window owner, string title, string description, IEnumerable<Item> items, string action, bool allowEmpty = false)
    {
        var panel = new DockPanel { Margin = new Thickness(20) };
        var instructions = Text(description, true);
        DockPanel.SetDock(instructions, Dock.Top);
        panel.Children.Add(instructions);
        var controls = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 12, 0, 0) };
        DockPanel.SetDock(controls, Dock.Bottom);
        panel.Children.Add(controls);
        var list = new StackPanel();
        panel.Children.Add(new ScrollViewer { Content = list, MaxHeight = 425, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        var dialog = Dialog(owner, title, panel);
        var checks = new List<(string Id, CheckBox Control)>();
        foreach (var item in items)
        {
            var group = new StackPanel { Margin = new Thickness(0, 5, 0, 6) };
            var check = new CheckBox
            {
                Content = new TextBlock { Text = item.Label, TextWrapping = TextWrapping.Wrap },
                IsChecked = item.Selected || item.Required,
                IsEnabled = !item.Required
            };
            checks.Add((item.Id, check));
            group.Children.Add(check);
            if (item.Detail is { } detail) group.Children.Add(Text(detail, true));
            list.Children.Add(group);
        }

        controls.Children.Add(new Button { Content = Cancel, IsCancel = true, Margin = new Thickness(0, 0, 8, 0) });
        var accept = Button(action, () => dialog.DialogResult = true);
        controls.Children.Add(accept);
        void Update() => accept.IsEnabled = allowEmpty || checks.Any(item => item.Control.IsChecked == true);
        foreach (var item in checks)
        {
            item.Control.Checked += (_, _) => Update();
            item.Control.Unchecked += (_, _) => Update();
        }
        Update();
        return dialog.ShowDialog() == true
            ? checks.Where(item => item.Control.IsChecked == true).Select(item => item.Id).ToArray()
            : null;
    }

    public static bool Preview(Window owner, string content)
    {
        var panel = new StackPanel { Margin = new Thickness(20) };
        panel.Children.Add(Text(T("Share the request JSON with your recipient. Keep the working copy on this computer.", "将请求 JSON 发给对方，并在此电脑上保留工作副本。"), true));
        var preview = Box(content, true);
        preview.IsReadOnly = true;
        preview.MaxHeight = 370;
        Label(panel, T("Request JSON", "请求 JSON"), preview);
        panel.Children.Add(preview);
        var buttons = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 10, 0, 0) };
        panel.Children.Add(buttons);
        var dialog = Dialog(owner, T("Preview collection request", "预览收集请求"), panel);
        buttons.Children.Add(new Button { Content = Cancel, IsCancel = true, Margin = new Thickness(0, 0, 8, 0) });
        buttons.Children.Add(Button(T("Save working copy and request…", "保存工作副本和请求…"), () => dialog.DialogResult = true));
        return dialog.ShowDialog() == true;
    }
}
