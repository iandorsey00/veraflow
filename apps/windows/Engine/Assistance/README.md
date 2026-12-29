# Read-only assistance API

Create one `AssistanceSession` per request. Bind its current-scope predicate to the active record, selection and revision. Cancel its lifetime on navigation or shutdown. Only pass a reviewed product label and issue summary to `Request`. Keep record identifiers in the host.

Use `ArticleCatalog.Search` with a trusted published KB Forge v1 catalog file for optional local retrieval. It ranks title, description and group keywords, verifies document hashes and returns up to three excerpts. The UI must show the actual excerpts and provider before approving generation. Display references from the returned evidence list independently from generated text.

`GenerateAsync` takes host callbacks for interactive approval and completion. The single-use object expires three minutes after the request begins. The callbacks are trusted application code. This is an in-process API, with no network listener or database access. Never give untrusted plugins host privileges.

`LocalModel` uses OpenAI-compatible chat completions on IPv4 loopback only, without proxies, redirects, credentials or tools. Use an approved offline model server with cloud forwarding disabled. An HTTP loopback address cannot guarantee the server itself stays offline.

Run `dotnet run --project tests/assistance` with .NET 10 for the fictional loopback tests.
