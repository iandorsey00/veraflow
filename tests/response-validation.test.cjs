const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runtime, requestFixture, responseFixture } = require("./helpers/runtime.cjs");

const adapter = runtime();
const questions = requestFixture().questions;
const answer = adapter.normalizeAnswer_;

test("native text layout preserves line endings and removes only blank lines when requested", () => {
  const paragraph = questions[1];
  const unchanged = " a\r\nb\u0085c\u2028d\u2029e";
  assert.equal(answer(paragraph, unchanged), unchanged);
  assert.equal(answer(paragraph, " a\r\n \u0085b\u2028\u2029c"), " a\nb\nc");
  assert.equal(answer({ ...paragraph, allowBlankLines: true }, "a\r\n\r\nb"), "a\r\n\r\nb");
  assert.equal(answer({ ...paragraph, multiline: undefined }, "\r\n"), "\r\n");
  for (const breakValue of ["\r", "\n", "\u0085", "\u2028", "\u2029"]) {
    assert.throws(() => answer(questions[0], "first" + breakValue + "second"), { code: "ANSWER_INVALID" });
  }
});

test("native validation handles required, optional, text, email, date, number and choice answers", () => {
  assert.equal(answer(questions[0], " 软件架构师 "), " 软件架构师 ");
  assert.equal(answer(questions[1], null), null);
  assert.equal(answer(questions[1], "  "), "");
  assert.throws(() => answer(questions[0], null), { code: "ANSWER_REQUIRED" });
  assert.throws(() => answer(questions[0], " "), { code: "ANSWER_REQUIRED" });
  assert.throws(() => answer(questions[0], "a\0b"), { code: "ANSWER_INVALID" });
  assert.equal(answer(questions[2], "用户@example.invalid"), "用户@example.invalid");
  assert.throws(() => answer(questions[2], "user@example"), { code: "ANSWER_INVALID" });
  assert.equal(answer(questions[3], "2024-02-29"), "2024-02-29");
  for (const value of ["2025-02-29", "1900-02-29", "2024-04-31", "0000-01-01", "02/29/2024"]) {
    assert.throws(() => answer(questions[3], value), { code: "ANSWER_INVALID" });
  }
  for (const value of ["+001.250e2", "-0", "1.", "-.5", "9007199254740999"]) {
    assert.equal(answer(questions[4], value), value);
  }
  for (const value of ["1e999", "0x10", "1,5", " NaN", " 1", "Infinity"]) {
    assert.throws(() => answer(questions[4], value), { code: "ANSWER_INVALID" });
  }
  assert.equal(answer(questions[5], "false"), "false");
  assert.equal(answer(questions[6], "employed"), "employed");
  assert.equal(answer(questions[7], "west"), "west");
  assert.throws(() => answer(questions[6], "在职"), { code: "ANSWER_INVALID" });
});

test("response envelope rejects invalid IDs, timestamps, fields, extras and UTF-8 size", () => {
  const fixture = responseFixture();
  assert.deepEqual(JSON.parse(adapter.validateResponse_(fixture)), fixture);
  for (const change of [
    response => { response.requestId = "short"; },
    response => { response.responseId = "../fake"; },
    response => { response.submittedAt = "2025-02-29T18:30:00.000Z"; },
    response => { response.submittedAt = "2024-02-29T18:30:00+00:00"; },
    response => { response.fields.rate = 100; },
    response => { response.fields.name = "a\0b"; },
    response => { response.fields["invalid\nfield"] = "a"; },
    response => { response.extras = true; }
  ]) {
    const response = responseFixture();
    change(response);
    assert.throws(() => adapter.validateResponse_(response), { code: "RESPONSE_SCHEMA" });
  }
  fixture.fields.notes = "中".repeat(349526);
  assert.throws(() => adapter.validateResponse_(fixture), { code: "RESPONSE_SIZE" });
});
