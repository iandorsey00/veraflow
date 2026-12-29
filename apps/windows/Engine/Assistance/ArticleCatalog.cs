using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace VeraFlow.Assistance;

public static class ArticleCatalog
{
    static byte[] Read(string path, int limit)
    {
        using var file = File.OpenRead(path);
        if (file.Length > limit) throw new InvalidDataException();
        var bytes = new byte[file.Length];
        file.ReadExactly(bytes);
        return bytes;
    }

    public static Evidence[] Search(string catalog, Request input, CancellationToken token)
    {
        if (string.IsNullOrWhiteSpace(catalog)) return [];
        var root = Path.GetDirectoryName(Path.GetFullPath(catalog))!;
        using var data = JsonDocument.Parse(Read(catalog, 8_000_000));
        if (data.RootElement.GetProperty("version").GetInt32() != 1) throw new InvalidDataException();
        static HashSet<string> Terms(string s) => Regex.Matches(s.ToLowerInvariant(), @"[\p{L}\d]{3,}")
            .Select(x => x.Value).Except(["the","and","for","with","from","this","when","does","not","have","that","was","are"]).ToHashSet();
        var product = Terms(input.Product);
        var issue = Terms(input.Issue);
        var ranked = new List<(int score, JsonElement item)>();
        foreach (var item in data.RootElement.GetProperty("articles").EnumerateArray())
        {
            token.ThrowIfCancellationRequested();
            var terms = Terms(item.GetProperty("title").GetString() + " " + item.GetProperty("groups") +
                (item.TryGetProperty("description", out var d) ? " " + d : ""));
            var score = terms.Count(product.Contains) * 4 + terms.Count(issue.Contains);
            if (score > 0) ranked.Add((score, item));
        }
        var results = new List<Evidence>();
        foreach (var (_, item) in ranked.OrderByDescending(x => x.score).Take(3))
        {
            token.ThrowIfCancellationRequested();
            var id = item.GetProperty("id").GetString();
            var lang = item.GetProperty("language").GetString();
            if (!Regex.IsMatch(id ?? "", @"\A[\w-][\w.-]*\z") || !Regex.IsMatch(lang ?? "", @"\A[\w-]+\z") ||
                item.GetProperty("document").GetString() != $"api/v1/articles/{id}/{lang}.json") throw new InvalidDataException();
            var bytes = Read(Path.Combine(root, "articles", id!, lang + ".json"), 4_000_000);
            if (!Convert.ToHexString(SHA256.HashData(bytes)).Equals(item.GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException();
            using var doc = JsonDocument.Parse(bytes);
            var article = doc.RootElement;
            if (article.GetProperty("id").GetString() != id || article.GetProperty("language").GetString() != lang)
                throw new InvalidDataException();
            var text = article.GetProperty("text").GetString()!;
            var excerpt = text.Chunk(2000).Select(c => new string(c))
                .OrderByDescending(chunk => Terms(chunk).Count(issue.Contains)).FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(excerpt))
                results.Add(new(article.GetProperty("title").GetString()!, article.GetProperty("revision").ToString(), excerpt));
        }
        return results.ToArray();
    }
}
