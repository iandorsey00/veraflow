const { readFileSync, readdirSync } = require("node:fs");
const { resolve } = require("node:path");
const { Script } = require("node:vm");
const { assertAppsScriptCompatible } = require("./apps-script-compat.cjs");

const directory = resolve(__dirname, "../google-forms");
for (const filename of readdirSync(directory).filter(name => /\.(?:js|gs)$/.test(name))) {
  assertAppsScriptCompatible(readFileSync(resolve(directory, filename), "utf8"), filename);
}
const html = readFileSync(resolve(directory, "Index.html"), "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/);
if (!script) throw Error("Missing dashboard script.");
new Script(script[1], { filename: "Index.html" });
