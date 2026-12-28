using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using VeraFlow.Windows.Engine;

static class LinkedTicketChecks
{
    public static void Run()
    {
        static void Reject(Action a)
        {
            try { a(); } catch (InvalidDataException) { return; }
            throw new Exception("Unsafe ticket accepted.");
        }
        var ticket = new Ticket("TEST-1", new string('a', 32), "Open", null,
            new("Example", null, null, null, null, null, null, null), [new("A", "Model A", null)], [new("notes", null)]);
        var library = TicketLibrary.Fresh();
        var request = new TicketRequest("demo", "/ticket/", null, null);
        var ready = JsonSerializer.SerializeToElement(request.Request());
        var key = ready.GetProperty("bindingKey").GetBytesFromBase64();
        var tag = Convert.ToHexStringLower(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes("demo\nTEST-1\n/ticket/" + ticket.UrlID)));
        JsonElement Message(string binding, int minutes) => JsonSerializer.SerializeToElement(new
        {
            type = "deliver",
            id = ready.GetProperty("id"),
            summary = new
            {
                ticket,
                binding,
                report = new
                {
                    schema = "veraflow.ticket-summary/1",
                    status = "ok",
                    readOnly = true,
                    submitted = false,
                    messageContentsIncluded = false,
                    emailSubjectsIncluded = false,
                    capturedAt = DateTimeOffset.UtcNow.AddMinutes(minutes),
                    header = new { accessNumberMatch = "exact" },
                    products = new { status = "rendered_rows_verified", visibleCount = 1, pairedRows = 1 }
                }
            }
        }, JsonSerializerOptions.Web);
        Reject(() => request.Receive(Message(tag, -10), library, "TEST", 6));
        Reject(() => request.Receive(Message("wrong", 0), library, "TEST", 6));
        library = request.Receive(Message(tag, 0), library, "TEST", 6);
        var c = library.Cases.Single() with { Notes = "Keep this edit" };
        library = library with { Cases = [c] };
        Reject(() => library.Apply(ticket, null, null, "TEST", 6));
        Reject(() => library.Apply(ticket with { Number = "TEST-2" }, c.Id, null, "TEST", 6));
        Reject(() => library.Apply(ticket with { UrlID = new string('b', 32) }, c.Id, null, "TEST", 6));
        var updated = ticket with { Products = [.. ticket.Products, new("B", "Model B", null)] };
        Reject(() => library.Apply(updated, c.Id, "A", "TEST", 6));
        Reject(() => library.Apply(updated with { Products = [new("A", "Changed", null), updated.Products[1]] }, c.Id, "B", "TEST", 6));
        var next = library.Apply(updated, c.Id, "B", "TEST", 6);
        var saved = JsonSerializer.Deserialize<TicketLibrary>(JsonSerializer.Serialize(next))!.Cases.Single();
        if (saved.Id != c.Id || saved.Reference != c.Reference || saved.Notes != c.Notes || saved.Ticket.Products.Length != 2)
            throw new Exception("Lost local edits or products.");
        Console.WriteLine("PASS linked ticket identity, freshness, duplicates, product verification and local edits.");
    }
}
