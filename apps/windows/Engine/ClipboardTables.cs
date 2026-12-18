using System.Text.Json;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Dom;
using AngleSharp.Html.Parser;

namespace VeraFlow.Windows.Engine;

internal static class ClipboardTables
{
    private const string Table = "table, [role=table], [role=grid]";
    private const string Heading = "h1, h2, h3, h4, h5, h6, [role=heading], caption";
    private const string Section = "section, article, fieldset, [role=region]";
    private const string AriaCells = "[role=columnheader], [role=rowheader], [role=cell], [role=gridcell]";
    private const string Decorative = Table + ", script, style, template, noscript, [hidden], [aria-hidden=true]";
    private static readonly string[] SpanAttributes = ["colspan", "aria-colspan", "rowspan", "aria-rowspan"];
    private static readonly string[] RowSpanAttributes = ["rowspan", "aria-rowspan"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string Read(string markup, string sectionHeading)
    {
        // CF_HTML adds an ASCII header before the HTML. Retain the ancestors around the fragment.
        var firstTag = markup.IndexOf('<');
        if (firstTag >= 0) markup = markup[firstTag..];
        var doc = new HtmlParser().ParseDocument(markup);
        bool MatchesHeading(IElement? node)
        {
            if (node is null) return false;
            var candidate = Normalize(node.TextContent);
            var expected = Normalize(sectionHeading);
            return candidate == expected || Regex.Replace(candidate, @"\s*\(\s*\d+\s*\)$", "") == expected;
        }

        var elements = doc.All.ToArray();
        var order = elements.Select((element, index) => (element, index)).ToDictionary(e => e.element, e => e.index);
        var boundaries = elements.Where(element =>
            (element.Matches(Heading) && (element.LocalName == "caption" || element.Closest(Table) is null)) ||
            (element.Matches("div,p,span,strong,b,legend") && element.Closest(Table + ", " + Heading) is null
                && element.QuerySelector(Table + ", " + Heading) is null && MatchesHeading(element)))
            .Reverse().ToArray();
        var scoped = boundaries.Any(MatchesHeading);
        var grids = new List<object>();

        foreach (var table in doc.QuerySelectorAll(Table))
        {
            var caption = table.Children.FirstOrDefault(child => child.LocalName == "caption");
            var preceding = boundaries.FirstOrDefault(heading =>
                heading.LocalName != "caption" && order[heading] < order[table] &&
                (heading.Closest(Section) is not { } boundary || Contains(boundary, table)));
            var heading = new[] { caption, preceding }.FirstOrDefault(MatchesHeading)?.TextContent.Trim();
            if (scoped && heading is null) continue;

            var rows = table is IHtmlTableElement native
                ? native.Rows.OfType<IElement>()
                : table.QuerySelectorAll("[role=row]").Where(row => row.Closest(Table) == table);
            grids.Add(new { Section = heading, Rows = rows.Select(row => ReadRow(row, table)).ToArray() });
        }
        return JsonSerializer.Serialize(new { Grids = grids, Scoped = scoped }, Json);
    }

    private static bool Contains(IElement ancestor, IElement node)
    {
        for (IElement? current = node; current is not null; current = current.ParentElement)
            if (current == ancestor) return true;
        return false;
    }

    private static string Normalize(string text) =>
        Regex.Replace(text.Trim(), @"\s+", " ").ToLowerInvariant();

    private static bool HasSpan(IElement cell, IEnumerable<string> attributes) =>
        attributes.Any(attribute => cell.HasAttribute(attribute) && cell.GetAttribute(attribute) != "1");

    private static object ReadRow(IElement row, IElement table)
    {
        var native = row is IHtmlTableRowElement;
        var cells = (row is IHtmlTableRowElement nativeRow
            ? nativeRow.Cells.OfType<IElement>()
            : row.QuerySelectorAll(AriaCells).Where(cell => cell.Closest("[role=row]") == row && cell.Closest(Table) == table)).ToArray();
        return new
        {
            Cells = cells.Select(CellText).ToArray(),
            Header = native
                ? row.ParentElement?.LocalName == "thead" || (cells.Length > 0 && cells.All(cell => cell.LocalName == "th" && cell.GetAttribute("scope") != "row"))
                : cells.Length > 0 && cells.All(cell => cell.GetAttribute("role") == "columnheader"),
            Unaligned = (row.HasAttribute("aria-colindex") && row.GetAttribute("aria-colindex") != "1") ||
                cells.Select((cell, index) => HasSpan(cell, SpanAttributes) ||
                    (cell.HasAttribute("aria-colindex") && cell.GetAttribute("aria-colindex") != (index + 1).ToString(System.Globalization.CultureInfo.InvariantCulture)))
                    .Any(result => result),
            SpanningRows = cells.Any(cell => HasSpan(cell, RowSpanAttributes))
        };
    }

    private static string CellText(IElement element)
    {
        var content = new System.Text.StringBuilder();
        // Walk iteratively so deeply nested pasted markup cannot overflow the host stack.
        var nodes = new Stack<INode>(element.ChildNodes.Reverse());
        while (nodes.TryPop(out var node))
        {
            if (node is IText text) content.Append(text.Data);
            if (node is not IElement child || child.Matches(Decorative)) continue;
            if (child.LocalName == "br") content.Append('\n');
            else foreach (var entry in child.ChildNodes.Reverse()) nodes.Push(entry);
        }
        return content.ToString();
    }
}
