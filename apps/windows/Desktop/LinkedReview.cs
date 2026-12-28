using Microsoft.Win32;
using System.IO;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using VeraFlow.Windows.Engine;

namespace VeraFlow.Windows.Desktop;

sealed class LinkedReview : Window
{
    static readonly string Assets = Path.Combine(AppContext.BaseDirectory, "Review");
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VeraFlow", "Windows Review");
    static readonly string Store = Path.Combine(Root, "cases.bin");
    readonly FileStream lease;
    readonly StackPanel body = new() { Margin = new Thickness(36, 24, 36, 36), MaxWidth = 990 };
    readonly TextBlock notice = Label("", 15);
    readonly TextBlock stamp = Label("", 13);
    readonly Button cancel = new() { Content = "Cancel request", Visibility = Visibility.Collapsed };
    readonly CancellationTokenSource shutdown = new();
    readonly string name, prefix, domain, path, origin, host;
    readonly int width;
    TicketLibrary library;
    TicketRequest? pending;
    LinkedCase? selected;
    static TextBlock Label(string s, int size = 15) => new() { Text = s, FontSize = size, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 5, 0, 5) };
    static Button ActionButton(string title, Action click)
    {
        var b = new Button { Content = title, Padding = new Thickness(15, 8, 15, 8), Margin = new Thickness(0, 6, 10, 6) };
        b.Click += (_, _) => click();
        return b;
    }
    public LinkedReview()
    {
        var profile = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(Assets, "profile.json")));
        var app = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(Assets, "App.vfa")));
        if (profile.GetProperty("TicketImportProfile").GetProperty("app").GetString() != app.GetProperty("id").GetString()) throw new InvalidDataException();
        name = app.GetProperty("experience").GetProperty("name").GetString()!;
        prefix = app.GetProperty("recordReference").GetProperty("prefix").GetString()!;
        width = app.GetProperty("recordReference").GetProperty("minimumWidth").GetInt32();
        domain = profile.GetProperty("TicketIdentityDomain").GetString()!;
        path = profile.GetProperty("TicketIdentityPath").GetString()!;
        host = profile.GetProperty("host").GetString()!;
        origin = File.ReadAllText(Path.Combine(Assets, "extension-origin.txt")).Trim();
        if (!Regex.IsMatch(origin, @"^chrome-extension://[a-p]{32}/\z") || !Regex.IsMatch(host, @"^[a-z0-9_.]+\z")) throw new InvalidDataException();
        Directory.CreateDirectory(Root);
        lease = File.Open(Path.Combine(Root, "session.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        library = File.Exists(Store) ? JsonSerializer.Deserialize<TicketLibrary>(ProtectedData.Unprotect(File.ReadAllBytes(Store), null, DataProtectionScope.CurrentUser))! : TicketLibrary.Fresh();
        Width = 1000; Height = 790; MinWidth = 630; MinHeight = 480;
        Title = "VeraFlow for Windows  ·  Review";
        Icon = new BitmapImage(new Uri(Path.Combine(Assets, "Icon.png")));
        var frame = new DockPanel();
        var banner = new StackPanel { Margin = new Thickness(32, 12, 32, 4) };
        banner.Children.Add(notice); banner.Children.Add(cancel);
        DockPanel.SetDock(banner, Dock.Top); frame.Children.Add(banner);
        frame.Children.Add(new ScrollViewer { Content = body, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        Content = frame;
        cancel.Click += (_, _) => End("Request canceled. If already submitted, sync before trying again.");
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        timer.Tick += (_, _) => { if (pending?.Expired == true) End("Request expired. If saved, use Sync Ticket."); };
        timer.Start();
        Closed += (_, _) => { timer.Stop(); shutdown.Cancel(); lease.Dispose(); };
        Home(); _ = Serve();
    }
    bool Save(TicketLibrary next)
    {
        try
        {
            File.WriteAllBytes(Store + ".tmp", ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(next), null, DataProtectionScope.CurrentUser));
            File.Move(Store + ".tmp", Store, true); library = next; return true;
        }
        catch { notice.Text = "Could not save. Keep this window open and check disk access."; return false; }
    }
    void Connect(bool remove)
    {
        try
        {
            var file = Path.Combine(Root, "host.json");
            var key = @"Software\Google\Chrome\NativeMessagingHosts\" + host;
            using var parent = Registry.CurrentUser.CreateSubKey(key);
            if (parent.GetValue("") is string other && other != file) { notice.Text = "Another helper is registered. No changes made."; return; }
            if (remove) { parent.DeleteValue("", false); notice.Text = "Review helper disconnected."; return; }
            File.WriteAllText(file, JsonSerializer.Serialize(new
            {
                name = host,
                description = "VeraFlow Review",
                type = "stdio",
                path = Path.Combine(AppContext.BaseDirectory, "VeraFlow.Bridge.exe"),
                allowed_origins = new[] { origin }
            }));
            parent.SetValue("", file);
            notice.Text = "Helper registered for your account. Load the Chrome folder once in chrome://extensions.";
        }
        catch { notice.Text = "Registration unavailable. Check with your Windows administrator."; }
    }
    void Home()
    {
        body.Children.Clear(); selected = null;
        var title = new StackPanel { Orientation = Orientation.Horizontal };
        title.Children.Add(new Image { Source = Icon, Width = 48, Height = 48, Margin = new Thickness(0, 0, 16, 0) });
        title.Children.Add(Label(name, 29)); body.Children.Add(title);
        var actions = new WrapPanel();
        actions.Children.Add(ActionButton("Import Ticket", () => Start(null)));
        actions.Children.Add(ActionButton("Connect Chrome", () => Connect(false)));
        actions.Children.Add(ActionButton("Disconnect helper", () => Connect(true)));
        actions.Children.Add(ActionButton("Forms & files", () => new MainWindow(false) { Owner = this }.Show()));
        body.Children.Add(actions);
        if (!library.Cases.Any(c => c.Ticket.Number == "DEMO-LOCAL"))
            body.Children.Add(ActionButton("Try a fictional case offline", () =>
            {
                var demo = new Ticket("DEMO-LOCAL", new string('0', 32), "Open", "Sample Agent",
                    new("Robin Example", "Example School", null, null, "United States", "Pennsylvania", "North America", "Demo display"),
                    [new("DEMO-A", "Juniper J-42", "Open"), new("DEMO-B", "Cedar Q-19", "Open")], []);
                if (Save(library.Apply(demo, null, null, prefix, width))) ShowCase(library.Cases[0]);
            }));
        body.Children.Add(Label("Linked cases", 22));
        if (library.Cases.Length == 0) body.Children.Add(Label("Open an authorized ticket in Chrome, then choose Import Ticket here."));
        foreach (var c in library.Cases) body.Children.Add(ActionButton($"{c.Ticket.Number}     ·     {c.Ticket.Status}     ·     {c.Ticket.Customer.Name}     ·     {c.Reference}", () => ShowCase(c)));
    }
    void ShowCase(LinkedCase c)
    {
        selected = c; body.Children.Clear();
        var t = c.Ticket;
        body.Children.Add(ActionButton("‹   Linked cases", () => { if (stamp.Text != "Unsaved changes") Home(); }));
        body.Children.Add(Label(t.Number, 30));
        body.Children.Add(Label($"{t.Status}    ·    {t.Assignee}    ·    {c.Reference}", 17));
        body.Children.Add(Label($"Last synced {c.Synced.LocalDateTime:g}    ·    {c.Changes}"));
        var actions = new WrapPanel();
        actions.Children.Add(ActionButton("Sync Ticket", () => Start(null)));
        var serial = new TextBox { Width = 190, Padding = new Thickness(8), Margin = new Thickness(6) };
        System.Windows.Automation.AutomationProperties.SetName(serial, "New serial number");
        actions.Children.Add(serial);
        actions.Children.Add(ActionButton("Add Serial Number", () => Start(serial.Text.Trim())));
        if (t.Number == "DEMO-LOCAL") body.Children.Add(Label("Offline sample · Chrome actions unavailable"));
        else body.Children.Add(actions);
        var customer = t.Customer;
        body.Children.Add(Label("Customer", 21));
        body.Children.Add(Label(string.Join("   ·   ", new[] { customer.Name, customer.Organization, customer.Email, customer.Phone, customer.Region, customer.Country, customer.State }.Where(s => !string.IsNullOrWhiteSpace(s)))));
        if (customer.Issue != null) body.Children.Add(Label(customer.Issue));
        body.Children.Add(Label("Products", 21));
        foreach (var p in t.Products) body.Children.Add(Label($"{p.Serial}     ·     {p.SalesModel}     ·     {p.Status}", 16));
        body.Children.Add(Label("Visible activity", 21));
        body.Children.Add(Label(string.Join("      ", t.Activity.GroupBy(a => a.Kind).Select(g => $"{g.Key}  {g.Count()}"))));
        body.Children.Add(Label("Troubleshooting · local", 21));
        var edit = new TextBox { Text = c.Notes, AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, MinHeight = 80, Padding = new Thickness(10) };
        System.Windows.Automation.AutomationProperties.SetName(edit, "Local troubleshooting");
        edit.TextChanged += (_, _) =>
        {
            var revised = c with { Notes = edit.Text };
            if (Save(library with { Cases = library.Cases.Select(x => x.Id == c.Id ? revised : x).ToArray() }))
            {
                selected = revised; stamp.Text = "Saved on this PC";
            }
            else stamp.Text = "Unsaved changes";
        };
        stamp.Text = "Saved on this PC"; body.Children.Add(edit); body.Children.Add(stamp);
    }
    void Start(string? serial)
    {
        if (stamp.Text == "Unsaved changes") { notice.Text = "Resolve the save error before syncing."; return; }
        if (serial != null && (!Regex.IsMatch(serial, @"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}\z") ||
            selected!.Ticket.Products.Any(p => string.Equals(p.Serial, serial, StringComparison.OrdinalIgnoreCase)) ||
            Regex.IsMatch(selected.Ticket.Status, "^(closed|cancelled|canceled)$", RegexOptions.IgnoreCase)))
        {
            notice.Text = "Check the serial, duplicates and ticket status."; return;
        }
        pending = new(domain, path, selected, serial);
        notice.Text = serial == null ? "In Chrome, choose Import or sync ticket for the open ticket." : "Choose Prepare Serial in Chrome, then click + Add Detail Line. Saving is manual.";
        cancel.Visibility = Visibility.Visible; body.IsEnabled = false;
    }
    void End(string s) { pending = null; body.IsEnabled = true; cancel.Visibility = Visibility.Collapsed; notice.Text = s; }
    object Handle(JsonElement m)
    {
        var type = m.GetProperty("type").GetString();
        if (type == "ping") return new { status = "connected", protocol = 1 };
        if (pending == null || pending.Expired) return new { status = "no_request" };
        if (type == "request") return pending.Request();
        try
        {
            var updated = pending.Receive(m, library, prefix, width);
            if (!Save(updated)) { End("Save failed. Check the case and sync before retrying."); return new { status = "failed" }; }
            End("Saved on this PC"); ShowCase(updated.Cases[0]); return new { status = "received" };
        }
        catch { End("Ticket, timestamp or products could not be verified. Check for an existing link."); return new { status = "wrong_ticket" }; }
    }
    async Task Serve()
    {
        while (!shutdown.IsCancellationRequested)
        {
            try
            {
                using var pipe = new NamedPipeServerStream("VeraFlow-Review-" + origin.Split('/')[2], PipeDirection.InOut, 1,
                    PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync(shutdown.Token);
                using var timeout = new CancellationTokenSource(3500);
                var size = new byte[4]; await pipe.ReadExactlyAsync(size, timeout.Token);
                var length = BitConverter.ToInt32(size);
                if (length is < 1 or > 524288) continue;
                var bytes = new byte[length]; await pipe.ReadExactlyAsync(bytes, timeout.Token);
                var result = Handle(JsonSerializer.Deserialize<JsonElement>(bytes));
                await pipe.WriteAsync(System.Text.Encoding.UTF8.GetBytes(JsonSerializer.Serialize(result) + "\n"), timeout.Token);
                await pipe.ReadExactlyAsync(new byte[1], timeout.Token);
            }
            catch (OperationCanceledException) { }
            catch { await Task.Delay(200); }
        }
    }
}
