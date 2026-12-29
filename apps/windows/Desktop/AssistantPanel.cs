using System.Windows;
using System.Windows.Controls;
using VeraFlow.Windows.Engine;
using static VeraFlow.Windows.Desktop.Ui;

namespace VeraFlow.Windows.Desktop;

public partial class MainWindow
{
    string? assistantId;

    void ResetAssistant(bool failed = false)
    {
        if (assistantId is { } requestId)
        {
            assistantId = null;
            try { engine.Send(new { action = "assistant-cancel", requestId }); }
            catch (FormException) { /* Already consumed or invalidated. */ }
        }
        AssistantItems.Children.Clear();
        AssistantBox.Visibility = form?.AssistantEnabled == true ? Visibility.Visible : Visibility.Collapsed;
        if (form?.AssistantEnabled != true) return;
        AssistantBox.Header = T("Assistant", "助手");
        if (failed) AssistantItems.Children.Add(Text(T("Assistant unavailable. Your fields are unchanged.", "助手不可用。字段未更改。")));
        AssistantItems.Children.Add(Button(failed ? T("Retry", "重试") : T("Ask", "提问"), AskAssistant));
    }

    async void AskAssistant()
    {
        try { CommitEditors(); }
        catch (Exception) { ResetAssistant(true); return; }
        ResetAssistant();
        if (form?.AssistantEnabled != true) return;
        var requestId = assistantId = Guid.NewGuid().ToString("D");
        try
        {
            engine.Send(new { action = "assistant-start", requestId });
            AssistantItems.Children.Clear();
            AssistantItems.Children.Add(Button(Cancel, () => ResetAssistant()));
            await Task.Delay(350);
            if (assistantId != requestId) return;
            var review = engine.Send(new { action = "assistant-answer", requestId }).Assistance;
            if (review?.RequestId != requestId) { ResetAssistant(true); return; }
            ShowSuggestion(review);
        }
        catch (Exception) { if (assistantId == requestId) ResetAssistant(true); }
    }

    void ShowSuggestion(AssistanceReview review)
    {
        var children = AssistantItems.Children;
        children.Clear();
        children.Add(Text(review.Answer));
        foreach (var question in review.Questions) children.Add(Heading(question));
        for (int i = 0; i < review.Suggestions.Length; i++) children.Add(Text($"{i + 1}. {review.Suggestions[i]}"));
        if (review.Evidence.Length > 0) children.Add(Heading(T("Evidence", "依据")));
        foreach (var item in review.Evidence)
        {
            children.Add(Text($"{item.Title} · {item.Section} · {item.Language} · {item.Revision}"));
            children.Add(Text(item.Excerpt, true));
        }
        var actions = new WrapPanel();
        if (review.Edit is { } edit)
        {
            children.Add(Heading(form!.Fields.Single(f => f.Id == edit.Field).Label));
            children.Add(Text(T("Before", "更改前"), true));
            children.Add(Text(edit.Before.Length == 0 ? "—" : edit.Before));
            children.Add(Text(T("After", "更改后"), true));
            children.Add(Text(edit.Value));
            actions.Children.Add(Button(T("Accept change", "接受更改"), () => AcceptSuggestion(review.RequestId)));
        }
        actions.Children.Add(Button(T("Dismiss", "忽略"), () => ResetAssistant()));
        actions.Children.Add(Button(T("Retry", "重试"), AskAssistant));
        children.Add(actions);
    }

    void AcceptSuggestion(string requestId)
    {
        if (assistantId != requestId) return;
        try
        {
            CommitEditors();
            if (assistantId != requestId) return;
            var reply = engine.Send(new { action = "assistant-accept", requestId });
            if (reply.Form == null || reply.Changed != true) { ResetAssistant(true); return; }
            assistantId = null;
            form = reply.Form;
            dirty = true;
            output = null;
            Render();
        }
        catch (Exception) { ResetAssistant(true); }
    }
}
