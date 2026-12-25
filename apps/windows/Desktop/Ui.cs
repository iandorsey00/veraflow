using System.Globalization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;

namespace VeraFlow.Windows.Desktop;

internal static class Ui
{
    public static bool Chinese => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    public static string T(string english, string chinese) => Chinese ? chinese : english;
    public static string Cancel => T("Cancel", "取消");
    public static string Copy => T("Copy", "复制");

    public static TextBlock Text(string value, bool secondary = false) => new()
    {
        Text = value, TextWrapping = TextWrapping.Wrap, Opacity = secondary ? 0.78 : 1,
        Margin = new Thickness(0, 0, 0, 7)
    };

    public static TextBlock Heading(string value) => new()
    {
        Text = value, TextWrapping = TextWrapping.Wrap, FontSize = 18, FontWeight = FontWeights.SemiBold,
        Margin = new Thickness(0, 0, 0, 8)
    };

    public static Button Button(string name, Action run)
    {
        var button = new Button { Content = name, Margin = new Thickness(0, 0, 7, 6) };
        button.Click += (_, _) => run();
        return button;
    }

    public static TextBox Box(string value = "", bool multiline = false) => new()
    {
        Text = value, AcceptsReturn = multiline, TextWrapping = multiline ? TextWrapping.Wrap : TextWrapping.NoWrap,
        VerticalScrollBarVisibility = multiline ? ScrollBarVisibility.Auto : ScrollBarVisibility.Hidden,
        MinHeight = multiline ? 86 : 30, Margin = new Thickness(0, 0, 0, 5)
    };

    public static void Label(Panel panel, string caption, Control target)
    {
        AutomationProperties.SetName(target, caption);
        panel.Children.Add(new Label { Content = new TextBlock { Text = caption, TextWrapping = TextWrapping.Wrap }, Target = target, Padding = new Thickness(0, 0, 0, 4) });
    }

    public static Window Dialog(Window owner, string title, FrameworkElement body, double width = 590) => new()
    {
        Owner = owner, Title = title, Width = width, MinWidth = 420, SizeToContent = SizeToContent.Height,
        MaxHeight = Math.Min(780, SystemParameters.WorkArea.Height - 40),
        WindowStartupLocation = WindowStartupLocation.CenterOwner, ShowInTaskbar = false,
        Content = body
    };

    public static string? Ask(Window owner, string title, string prompt, string accept, bool multiline = false, string value = "")
    {
        var panel = new StackPanel { Margin = new Thickness(20) };
        var input = Box(value, multiline);
        Ui.Label(panel, prompt, input);
        panel.Children.Add(input);
        var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 10, 0, 0) };
        panel.Children.Add(actions);
        var dialog = Dialog(owner, title, panel);
        var cancel = new Button { Content = Cancel, IsCancel = true, Margin = new Thickness(0, 0, 8, 0) };
        var ok = Button(accept, () => dialog.DialogResult = true);
        ok.IsDefault = true;
        actions.Children.Add(cancel);
        actions.Children.Add(ok);
        dialog.Loaded += (_, _) => { input.Focus(); input.SelectAll(); };
        return dialog.ShowDialog() == true ? input.Text : null;
    }
}
