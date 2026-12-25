const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runInNewContext } = require("node:vm");

class Element {
  children = [];
  events = {};
  dataset = {};
  textContent = "";
  files = [];
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; }
  addEventListener(name, listener) { this.events[name] = listener; }
  descendants() {
    return this.children.flatMap(child => child instanceof Element ? [child, ...child.descendants()] : []);
  }
}

function dashboard() {
  const file = path.resolve(__dirname, "../google-forms/Index.html");
  const script = fs.readFileSync(file, "utf8").match(/<script>([\s\S]*)<\/script>/)[1];
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const calls = [];
  const page = {
    page: 0, pages: 1, folderConfigured: true, schedule: { interval: null, triggerCount: 0 }, drafts: [],
    forms: [
      { formId: "form1", requestId: "fictional-active", state: "active", trigger: "installed",
        editUrl: "https://docs.google.com/forms/d/form1/edit", responderUrl: "javascript:alert(1)" },
      { formId: "form2", requestId: "fictional-unavailable", state: "unavailable", trigger: "missing", unavailable: true }
    ]
  };
  const run = {
    withSuccessHandler(resolve) {
      return {
        withFailureHandler() {
          return new Proxy({}, { get: (_, operation) => (...args) => {
            calls.push([operation, ...args]);
            if (operation === "getDashboard") resolve(page);
            if (operation === "ingestRequest") resolve({ status: "created" });
          } });
        }
      };
    }
  };
  runInNewContext(script, {
    document: {
      getElementById: get,
      createElement: tag => Object.assign(new Element(), { tag }),
      querySelectorAll: () => [],
      documentElement: new Element()
    },
    navigator: { language: "en" },
    confirm: () => false,
    google: { script: { run } },
    URL, TextDecoder
  });
  return { calls, get };
}

const settled = () => new Promise(resolve => setImmediate(resolve));

test("dashboard preserves a UTF-8 BOM on upload and rejects malformed UTF-8 before RPC", async () => {
  const { calls, get } = dashboard();
  await settled();
  const upload = async bytes => {
    get("request").files = [{ size: bytes.length, arrayBuffer: async () => bytes }];
    get("upload-form").events.submit({ preventDefault() {} });
    await settled();
  };
  await upload(Uint8Array.of(0xef, 0xbb, 0xbf, 0x7b, 0x7d));
  assert.deepEqual(calls.find(([name]) => name === "ingestRequest"), ["ingestRequest", "\uFEFF{}"]);
  await upload(Uint8Array.of(0xff));
  assert.equal(calls.filter(([name]) => name === "ingestRequest").length, 1);
  assert.match(get("status").textContent, /UTF-8 JSON/);
});

test("dashboard renders unavailable forms and localized labels, rejects unsafe links and requires confirmation", async () => {
  const { calls, get } = dashboard();
  await settled();
  const entries = () => get("forms").descendants();
  assert.ok(entries().some(element => element.textContent === "Check access in Google Forms."));
  assert.deepEqual(entries().filter(element => element.tag === "a").map(element => element.href),
    ["https://docs.google.com/forms/d/form1/edit"]);
  get("language").value = "zh-CN";
  get("language").events.change();
  assert.ok(entries().some(element => element.textContent === "请检查 Google 表单的访问权限。"));
  entries().find(element => element.tag === "button" && element.textContent === "关闭问卷").events.click();
  assert.equal(calls.some(([name]) => name === "closeQuestionnaire"), false);
});
