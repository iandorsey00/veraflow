using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Threading;
using static VeraFlow.Windows.Desktop.Ui;

namespace VeraFlow.Windows.Desktop;

public partial class MainWindow
{
    private void SmokeAssistant(string examples, string folder)
    {
        if (AssistantBox.Visibility != Visibility.Collapsed) throw new InvalidOperationException("Unexpected opt-in.");
        var input = new AppRecordFiles(Path.Combine(examples, "lamp.app.json"), Path.Combine(examples, "lamp.record.json"));
        var package = Files.Read(input.AppPath);
        var original = Files.Read(input.RecordPath!);
        OpenAppRecord(input, package, original, "support");
        UpdateLayout();
        if (!AssistantBox.IsVisible) throw new InvalidOperationException("Missing Assistant panel.");
        void Click(Panel panel, string label) =>
            panel.Children.OfType<Button>().Single(b => Equals(b.Content, label)).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        WrapPanel AskAndWait()
        {
            Click(AssistantItems, T("Ask", "提问"));
            var frame = new DispatcherFrame();
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(25) };
            var deadline = DateTime.UtcNow.AddSeconds(5);
            timer.Tick += (_, _) =>
            {
                if (AssistantItems.Children.OfType<WrapPanel>().Any() || DateTime.UtcNow >= deadline)
                    frame.Continue = false;
            };
            timer.Start();
            try { Dispatcher.PushFrame(frame); }
            finally { timer.Stop(); }
            return AssistantItems.Children.OfType<WrapPanel>().Single();
        }
        Click(AssistantItems, T("Ask", "提问"));
        Click(AssistantItems, Cancel);
        Click(AskAndWait(), T("Dismiss", "忽略"));
        if (dirty) throw new InvalidOperationException("Dismissal changed the Record.");
        _ = AskAndWait();
        ((TextBox)editors["outlet"].Control).Text = "yes";
        if (assistantId != null) throw new InvalidOperationException("Pending review survived a draft edit.");
        Click(AskAndWait(), T("Accept change", "接受更改"));
        var note = editors["notes"].Value();
        if (!dirty || string.IsNullOrWhiteSpace(note)) throw new InvalidOperationException("Acceptance did not stage the note.");
        var target = Path.Combine(folder, "lamp-copy.json");
        smokeSaveCopyPath = target;
        SaveButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        OpenAppRecord(new AppRecordFiles(input.AppPath, target), package, Files.Read(target), "support");
        if (editors["notes"].Value() != note || Files.Read(input.RecordPath!) != original)
            throw new InvalidOperationException("Assisted copy did not round-trip.");
    }
}
