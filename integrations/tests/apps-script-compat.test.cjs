const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assertAppsScriptCompatible } = require("../scripts/apps-script-compat.cjs");

const validate = source => assertAppsScriptCompatible(source, "fixture.gs");

test("Apps Script check rejects private fields, methods, static fields and static blocks", () => {
  for (const syntax of [
    "class Reader { #text = ''; }",
    "class Reader { #read() {} }",
    "class Reader { static count = 0; }",
    "class Reader { static { this.count = 0; } }"
  ]) {
    assert.throws(() => validate(syntax), /fixture\.gs: Unexpected character|fixture\.gs: Unexpected token/);
  }
  assert.doesNotThrow(() => validate("class Reader { static read() {} }"));
});

test("Apps Script check rejects module syntax and unavailable host globals", () => {
  assert.throws(() => validate("import value from './module.js'"), /fixture\.gs:/);
  assert.throws(() => validate("function load() { return import('./module.js'); }"), /no module loader/);
  assert.throws(() => validate("export const value = 1"), /fixture\.gs:/);
  assert.throws(() => validate("function load() { return require('node:fs'); }"), /global require/);
  assert.throws(() => validate("function encode() { return new TextEncoder(); }"), /global TextEncoder/);
  assert.throws(() => validate("function schedule() { setTimeout(() => {}, 1); }"), /global setTimeout/);
  assert.doesNotThrow(() => validate("function recover() { const window = {}; return window; }"));
  assert.doesNotThrow(() => validate("const map = new WeakMap(); function hash() { return Utilities.computeDigest(); }"));
});
