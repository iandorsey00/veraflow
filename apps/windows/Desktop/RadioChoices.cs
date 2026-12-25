using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using VeraFlow.Windows.Engine;

namespace VeraFlow.Windows.Desktop;

internal sealed class RadioChoices : ItemsControl
{
    private readonly RadioButton[] buttons;
    private RadioButton? Selected => buttons.FirstOrDefault(button => button.IsChecked == true);
    private RadioButton? EntryPoint => Selected ?? buttons.FirstOrDefault();
    public string? Value => Selected?.Tag is Choice { Id.Length: > 0 } choice ? choice.Id : null;
    public event RoutedEventHandler? SelectionChanged;

    public RadioChoices(Field field)
    {
        Focusable = true;
        IsTabStop = false;
        var group = Guid.NewGuid().ToString("N");
        var choices = field.Optional
            ? field.Options.Prepend(new Choice("", Ui.T("No selection", "无选择")))
            : field.Options;
        buttons = choices.Select(choice =>
        {
            var button = new RadioButton
            {
                Content = new TextBlock { Text = choice.Label, TextWrapping = TextWrapping.Wrap },
                GroupName = group,
                IsChecked = choice.Id == (field.Value ?? ""),
                Tag = choice,
                Margin = new Thickness(0, 0, 0, 5),
            };
            AutomationProperties.SetName(button, $"{field.Label} — {choice.Label}");
            if (!string.IsNullOrWhiteSpace(field.Instructions))
                AutomationProperties.SetHelpText(button, field.Instructions);
            return button;
        }).ToArray();
        foreach (var button in buttons)
        {
            Items.Add(button);
            button.Checked += (_, e) =>
            {
                UpdateTabStop();
                SelectionChanged?.Invoke(this, e);
            };
        }
        UpdateTabStop();
    }

    protected override void OnGotKeyboardFocus(KeyboardFocusChangedEventArgs e)
    {
        base.OnGotKeyboardFocus(e);
        if (e.NewFocus == this) EntryPoint?.Focus();
    }

    protected override void OnPreviewKeyDown(KeyEventArgs e)
    {
        base.OnPreviewKeyDown(e);
        if (!IsEnabled || e.Handled || e.KeyboardDevice.Modifiers != ModifierKeys.None) return;
        var direction = e.Key switch
        {
            Key.Left or Key.Up => -1,
            Key.Right or Key.Down => 1,
            _ => 0,
        };
        if (direction == 0 || e.OriginalSource is not RadioButton current) return;
        var index = Array.IndexOf(buttons, current);
        if (index < 0) return;
        var next = buttons[(index + direction + buttons.Length) % buttons.Length];
        next.IsChecked = true;
        next.Focus();
        e.Handled = true;
    }

    private void UpdateTabStop()
    {
        var entry = EntryPoint;
        foreach (var button in buttons) button.IsTabStop = button == entry;
    }
}
