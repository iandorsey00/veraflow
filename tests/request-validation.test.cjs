const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "../google-forms/Code.js"),
  "utf8"
);

const context = vm.createContext({});
vm.runInContext(source, context);

const validate = context.validateRequest;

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
