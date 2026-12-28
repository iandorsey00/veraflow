using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace VeraFlow.Windows.Engine;

public record UnitLine(string Serial, string SalesModel, string? Status);
public record HistoryEntry(string Kind, string? Time);
public record Contact(string? Name, string? Organization, string? Email, string? Phone, string? Country, string? State, string? Region, string? Issue);
public record Ticket(string Number, string UrlID, string Status, string? Assignee, Contact Customer, UnitLine[] Products, HistoryEntry[] Activity);
public record LinkedCase(Guid Id, string Reference, Ticket Ticket, DateTimeOffset Synced, string Notes, string Changes);
public record TicketLibrary(string Namespace, long Sequence, LinkedCase[] Cases)
{
    public static TicketLibrary Fresh() => new(string.Concat(RandomNumberGenerator.GetBytes(8)
        .Select(b => "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[b & 31])), 0, []);

    public TicketLibrary Apply(Ticket t, Guid? target, string? add, string prefix, int width)
    {
        static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(t.Number) || !Regex.IsMatch(t.UrlID, "^[a-f0-9]{32}\\z") ||
            string.IsNullOrWhiteSpace(t.Status) || t.Customer == null || t.Products.Length is < 1 or > 100 ||
            t.Products.Any(p => string.IsNullOrWhiteSpace(p.Serial) || string.IsNullOrWhiteSpace(p.SalesModel)) ||
            t.Products.Select(p => p.Serial.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Count() != t.Products.Length ||
            t.Activity.Any(e => e.Kind is not ("notes" or "emails" or "emailNotifications") ||
                e.Time != null && !DateTimeOffset.TryParse(e.Time, out _))) throw new InvalidDataException();
        var old = Cases.SingleOrDefault(c => c.Id == target);
        if ((target.HasValue && (old == null || old.Ticket.Number != t.Number || old.Ticket.UrlID != t.UrlID)) ||
            Cases.Any(c => c.Id != target && (Same(c.Ticket.Number, t.Number) || c.Ticket.UrlID == t.UrlID)))
            throw new InvalidDataException();
        if (add != null && (old == null || old.Ticket.Products.Any(p => Same(p.Serial, add)) ||
            t.Products.Length != old.Ticket.Products.Length + 1 || !t.Products.Any(p => Same(p.Serial, add)) ||
            old.Ticket.Products.Any(p => !t.Products.Any(q => p.Serial == q.Serial && p.SalesModel == q.SalesModel))))
            throw new InvalidDataException();
        var sequence = old == null ? checked(Sequence + 1) : Sequence;
        var reference = old?.Reference ?? $"{prefix}-{Namespace}-{sequence.ToString("D" + Math.Clamp(width, 6, 18))}";
        var changes = new List<string>();
        if (old == null) changes.Add("Imported");
        else
        {
            var last = old.Ticket;
            if (last.Status != t.Status) changes.Add("Status");
            if (last.Assignee != t.Assignee) changes.Add("Assignee");
            if (last.Customer != t.Customer) changes.Add("Contact or routing");
            if (!last.Products.SequenceEqual(t.Products)) changes.Add("Products");
            if (!last.Activity.SequenceEqual(t.Activity)) changes.Add("Activity");
        }
        var result = new LinkedCase(target ?? Guid.NewGuid(), reference, t, DateTimeOffset.UtcNow, old?.Notes ?? "",
            changes.Count == 0 ? "No changes" : string.Join(" · ", changes));
        return new(Namespace, sequence, [result, .. Cases.Where(c => c.Id != target)]);
    }
}

public sealed class TicketRequest(string domain, string path, LinkedCase? current, string? serial)
{
    readonly byte[] key = RandomNumberGenerator.GetBytes(32);
    readonly Guid id = Guid.NewGuid();
    readonly DateTimeOffset started = DateTimeOffset.UtcNow;
    public bool Expired => DateTimeOffset.UtcNow - started > TimeSpan.FromMinutes(3);
    string Binding(Ticket t) => Convert.ToHexStringLower(HMACSHA256.HashData(key,
        Encoding.UTF8.GetBytes(domain + "\n" + t.Number + "\n" + path + t.UrlID)));
    public object Request() => new
    {
        status = "ready",
        id,
        bindingKey = Convert.ToBase64String(key),
        importTicket = true,
        expectedBinding = current == null ? null : Binding(current.Ticket),
        addSerial = serial
    };
    public TicketLibrary Receive(JsonElement message, TicketLibrary library, string prefix, int width)
    {
        var s = message.GetProperty("summary");
        var t = s.GetProperty("ticket").Deserialize<Ticket>(JsonSerializerOptions.Web)!;
        var report = s.GetProperty("report");
        var date = report.GetProperty("capturedAt").GetDateTimeOffset();
        var rows = report.GetProperty("products");
        if (Expired || message.GetProperty("type").GetString() != "deliver" || message.GetProperty("id").GetGuid() != id ||
            s.GetProperty("binding").GetString() != Binding(t) || date < started.AddSeconds(-1) || date > DateTimeOffset.UtcNow.AddSeconds(2) ||
            report.GetProperty("schema").GetString() != "veraflow.ticket-summary/1" ||
            report.GetProperty("status").GetString() != "ok" || !report.GetProperty("readOnly").GetBoolean() ||
            report.GetProperty("submitted").GetBoolean() || report.GetProperty("messageContentsIncluded").GetBoolean() ||
            report.GetProperty("emailSubjectsIncluded").GetBoolean() ||
            report.GetProperty("header").GetProperty("accessNumberMatch").GetString() != "exact" ||
            rows.GetProperty("status").GetString() != "rendered_rows_verified" ||
            rows.GetProperty("visibleCount").GetInt32() != t.Products.Length ||
            rows.GetProperty("pairedRows").GetInt32() != t.Products.Length) throw new InvalidDataException();
        return library.Apply(t, current?.Id, serial, prefix, width);
    }
}
