const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runtime, requestFixture, plain } = require("./helpers/runtime.cjs");
const adapter = runtime();
const validate = adapter.validateRequest_;
const read = adapter.readRequest_;

function validRequest() {
  return {
    format: "veraflow-collection-request",
    version: 1,
    requestId: "fictional-test-request-001",
    questions: [
      {
        id: "job_title",
        label: "职位",
        type: "text",
        required: true,
        multiline: false,
        allowBlankLines: false
      }
    ]
  };
}

test("accepts a valid request", () => {
  assert.doesNotThrow(() => validate(validRequest()));
});

test("rejects an unsupported format", () => {
  const request = validRequest();
  request.format = "unknown";
  assert.throws(() => validate(request));
});

test("rejects an unsupported version", () => {
  const request = validRequest();
  request.version = 999;
  assert.throws(() => validate(request));
});

test("rejects an invalid request ID", () => {
  const request = validRequest();
  request.requestId = "../invalid";
  assert.throws(() => validate(request));
});

test("rejects an empty questionnaire", () => {
  const request = validRequest();
  request.questions = [];
  assert.throws(() => validate(request));
});

test("rejects duplicate field IDs", () => {
  const request = validRequest();
  request.questions.push({...request.questions[0]});
  assert.throws(() => validate(request));
});

test("rejects unsupported question types", () => {
  const request = validRequest();
  request.questions[0].type = "unsupported";
  assert.throws(() => validate(request));
});

test("rejects non-boolean required settings", () => {
  const request = validRequest();
  request.questions[0].required = "true";
  assert.throws(() => validate(request));
});

test("rejects blank question labels", () => {
  const request = validRequest();
  request.questions[0].label = " ";
  assert.throws(() => validate(request));
});

test("accepts textarea questions", () => {
  const request = validRequest();
  request.questions[0].type = "textarea";
  assert.doesNotThrow(() => validate(request));
});

test("strict request accepts all eight types, Unicode field IDs and one initial BOM", () => {
  const request = requestFixture();
  assert.deepEqual(plain(read("\uFEFF" + JSON.stringify(request))), request);
  assert.throws(() => read("\uFEFF\uFEFF" + JSON.stringify(request)), { code: "JSON_SYNTAX" });
});

test("strict JSON rejects trailing commas, comments and raw or escaped duplicate keys", () => {
  assert.throws(() => read('{"a":1,}'), { code: "JSON_SYNTAX" });
  assert.throws(() => read('{"a": /* comment */ 1}'), { code: "JSON_SYNTAX" });
  assert.throws(() => read('{"a":1,"a":2}'), { code: "JSON_KEYS" });
  assert.throws(() => read('{"nested":{"a":1,"\\u0061":2}}'), { code: "JSON_KEYS" });
  assert.throws(() => read('{"nested":{"𐀀":1,"\\ud800\\udc00":2}}'), { code: "JSON_KEYS" });
});

test("strict JSON enforces UTF-8 bytes, finite values and a 12-level depth", () => {
  assert.throws(() => read('"' + '中'.repeat(349526) + '"'), { code: "JSON_SIZE" });
  assert.throws(() => read('{"a":1e999}'), { code: "JSON_NUMBER" });
  assert.throws(() => read('['.repeat(12) + '0' + ']'.repeat(12)), { code: "JSON_DEPTH" });
  assert.doesNotThrow(() => adapter.readExchangeJson_('['.repeat(11) + '0' + ']'.repeat(11)));
});

test("request rejects unknown keys and invalid Unicode field IDs", () => {
  for (const change of [
    request => { request.privateRecord = {}; },
    request => { request.questions[0].unknown = true; },
    request => { request.questions[0].id = "line\u0085break"; },
    request => { request.questions[0].id = "line\u2028break"; },
    request => { request.questions[0].id = "a".repeat(1025); },
    request => { request.questions[0].instructions = "  "; },
    request => { request.questions[5].options[0].secret = "unused"; }
  ]) {
    const request = requestFixture();
    change(request);
    assert.throws(() => read(JSON.stringify(request)), { code: "REQUEST_SCHEMA" });
  }
});

test("request rejects invalid options and multiline settings", () => {
  for (const change of [
    request => { request.questions[2].multiline = false; },
    request => { request.questions[0].allowBlankLines = true; },
    request => { request.questions[1].allowBlankLines = "false"; },
    request => { request.questions[2].options = []; },
    request => { request.questions[5].options[0].id = "yes"; },
    request => { request.questions[6].options[1].id = "employed"; },
    request => { request.questions[6].options[1].id = "invalid id"; },
    request => { request.questions[6].options = Array.from({ length: 101 }, (_, i) => ({ id: String(i), label: "Option " + i })); }
  ]) {
    const request = requestFixture();
    change(request);
    assert.throws(() => validate(request), { code: "REQUEST_SCHEMA" });
  }
});

test("adapter fingerprints ignore object key order and insignificant whitespace", () => {
  const request = requestFixture();
  const reordered = {
    questions: request.questions.map(question => Object.fromEntries(Object.entries(question).reverse())),
    requestId: request.requestId, version: 1, format: request.format
  };
  const fingerprint = value => adapter.sha256_(adapter.canonicalJson_(read(value)));
  const expected = fingerprint(JSON.stringify(request));
  assert.equal(fingerprint(JSON.stringify(reordered, null, 2)), expected);
  reordered.questions.reverse();
  assert.notEqual(fingerprint(JSON.stringify(reordered)), expected);
  request.questions[5].options.reverse();
  assert.notEqual(fingerprint(JSON.stringify(request)), expected);
  request.questions[5].options.reverse();
  request.questions[0].required = false;
  assert.notEqual(fingerprint(JSON.stringify(request)), expected);
});
