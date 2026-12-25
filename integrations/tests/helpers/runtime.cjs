const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");

const directory = path.resolve(__dirname, "../../google-forms");
const sources = fs.readdirSync(directory).filter(name => name.endsWith(".js")).map(name =>
  new vm.Script(fs.readFileSync(path.join(directory, name), "utf8"), { filename: name })
);

function runtime(globals = {}) {
  const context = vm.createContext({
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" },
      Charset: { UTF_8: "UTF-8" },
      computeDigest: (algorithm, value) => [...createHash(algorithm).update(value).digest()],
      newBlob: (content, type, name) => ({ content, type, name })
    },
    ...globals
  });
  sources.forEach(script => script.runInContext(context));
  return context;
}

const requestFixture = () => JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../examples/collection-request.json"), "utf8"));
const responseFixture = () => JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../examples/collection-response.json"), "utf8"));
const plain = object => JSON.parse(JSON.stringify(object));

module.exports = { runtime, requestFixture, responseFixture, plain };
