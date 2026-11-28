const { parse } = require("acorn");
const { analyze } = require("eslint-scope");

// Apps Script V8 is neither a Node.js process nor a browser.
// https://developers.google.com/apps-script/guides/v8-runtime#unavailable_apis
const unavailableGlobals = new Set([
  "setTimeout", "setInterval", "clearTimeout", "clearInterval",
  "ReadableStream", "WritableStream", "TextEncoder", "TextDecoder",
  "fetch", "FormData", "File", "Blob", "URL", "URLSearchParams", "DOMException", "atob", "btoa",
  "crypto", "SubtleCrypto", "window", "document", "navigator", "performance",
  "process", "Buffer", "require", "module", "exports", "__dirname", "__filename"
]);

function assertAppsScriptCompatible(source, filename) {
  const ecmaVersion = 2020;
  try {
    // ES2020 excludes class fields, private methods and static blocks.
    const ast = parse(source, {
      ecmaVersion,
      sourceType: "script",
      locations: true,
      ranges: true,
      onToken(token) {
        if (token.type.label === "import") {
          throw Error("Apps Script has no module loader (line " + token.loc.start.line + ").");
        }
      }
    });
    const { globalScope } = analyze(ast, { ecmaVersion, sourceType: "script" });
    for (const { identifier } of globalScope.through) {
      if (unavailableGlobals.has(identifier.name)) {
        throw Error("Unavailable Apps Script global " + identifier.name + " (line " + identifier.loc.start.line + ").");
      }
    }
  } catch (error) {
    throw Error(filename + ": " + error.message);
  }
}

module.exports = { assertAppsScriptCompatible };
