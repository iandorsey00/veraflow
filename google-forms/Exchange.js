// Collection semantics adapted from VeraFlow 8c43c11 (MIT).
const exchangeLimit_ = 1024 * 1024;
const questionTypes_ = new Set(["text", "textarea", "email", "date", "number", "boolean", "radio", "dropdown"]);
const choiceTypes_ = new Set(["boolean", "radio", "dropdown"]);
const lineBreak_ = /\r\n|[\r\n\u0085\u2028\u2029]/u;
const numberPattern_ = "[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?";
const datePattern_ = "[0-9]{4}-[0-9]{2}-[0-9]{2}";
const opaqueId_ = value => typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value);
const fieldId_ = value => typeof value === "string" && value.length <= 1024 &&
  !!value.trim() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
const nonblankText_ = value => typeof value === "string" && !!value.trim() && !value.includes("\0");

class AdapterError_ extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail_(code, message) {
  throw new AdapterError_(code, message);
}

// Same byte count as TextEncoder, including replacement of lone surrogates.
function utf8Size_(text) {
  let bytes = 0;
  for (const character of text) {
    const point = character.codePointAt(0);
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function checkJsonNode_(node, depth) {
  if (depth > 12) fail_("JSON_DEPTH", "JSON nesting exceeds 12 levels.");
  if (node.type === "Object") {
    const keys = new Set();
    for (const { name, value } of node.members) {
      if (name.type !== "String" || keys.has(name.value)) {
        fail_("JSON_KEYS", "JSON object keys must be unique, including escaped equivalents.");
      }
      keys.add(name.value);
      checkJsonNode_(value, depth + 1);
    }
  } else if (node.type === "Array") {
    for (const { value } of node.elements) checkJsonNode_(value, depth + 1);
  } else if (node.type === "Number" && !Number.isFinite(node.value)) {
    fail_("JSON_NUMBER", "JSON numbers must be finite.");
  }
}

function readExchangeJson_(text) {
  if (typeof text !== "string") fail_("JSON_SYNTAX", "Select a strict UTF-8 JSON file.");
  if (utf8Size_(text) > exchangeLimit_) fail_("JSON_SIZE", "Exchange JSON exceeds 1 MiB.");
  const input = text.replace(/^\uFEFF/, "");
  try {
    const parsed = JSON.parse(input);
    checkJsonNode_(momoaParse_(input).body, 1);
    return parsed;
  } catch (error) {
    if (error instanceof AdapterError_) throw error;
    if (error instanceof RangeError) fail_("JSON_DEPTH", "JSON nesting exceeds 12 levels.");
    fail_("JSON_SYNTAX", "Select a strict UTF-8 JSON file.");
  }
}

function exchangeObject_(value, allowed) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    (!allowed || Object.keys(value).every(key => allowed.includes(key)));
}

function validateRequest_(request) {
  const invalid = () => fail_("REQUEST_SCHEMA", "Request does not match the VeraFlow collection request v1 schema.");
  if (!exchangeObject_(request, ["format", "version", "requestId", "questions"]) ||
      request.format !== "veraflow-collection-request" || request.version !== 1 ||
      !opaqueId_(request.requestId) || !Array.isArray(request.questions) ||
      !request.questions.length || request.questions.length > 1000) invalid();

  const ids = new Set();
  for (const question of request.questions) {
    if (!exchangeObject_(question, [
      "id", "label", "type", "required", "instructions", "multiline", "allowBlankLines", "options"
    ])) invalid();

    const text = question.type === "text" || question.type === "textarea";
    if (!fieldId_(question.id) || ids.has(question.id) || !nonblankText_(question.label) ||
        !questionTypes_.has(question.type) || typeof question.required !== "boolean" ||
        (question.instructions !== undefined && !nonblankText_(question.instructions)) ||
        (question.multiline !== undefined && (!text || typeof question.multiline !== "boolean")) ||
        (question.allowBlankLines !== undefined &&
         (!text || typeof question.allowBlankLines !== "boolean" ||
          (question.allowBlankLines && question.multiline !== true)))) invalid();
    ids.add(question.id);

    if (!choiceTypes_.has(question.type)) {
      if (question.options !== undefined) invalid();
      continue;
    }
    if (!Array.isArray(question.options) || !question.options.length || question.options.length > 100) invalid();

    const options = new Set();
    for (const option of question.options) {
      if (!exchangeObject_(option, ["id", "label"]) ||
          typeof option.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(option.id) ||
          options.has(option.id) || !nonblankText_(option.label)) invalid();
      options.add(option.id);
    }
    if (question.type === "boolean" &&
        (options.size !== 2 || !options.has("true") || !options.has("false"))) invalid();
  }
  return request;
}

function readRequest_(text) {
  return validateRequest_(readExchangeJson_(text));
}

function canonicalJson_(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson_).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonicalJson_(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

function sha256_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, "0")).join("");
}

function normalizeAnswer_(question, value) {
  if (value !== null && (typeof value !== "string" || value.includes("\0"))) {
    fail_("ANSWER_INVALID", "A response contains an invalid answer. Review the submission in Forms.");
  }
  if (value !== null && question.multiline && question.allowBlankLines === false) {
    const lines = value.split(lineBreak_);
    const nonblank = lines.filter(line => line.trim());
    if (lines.length !== nonblank.length) value = nonblank.join("\n");
  }
  if (question.required && !value?.trim()) {
    fail_("ANSWER_REQUIRED", "A response is missing a required answer. Review the submission in Forms.");
  }
  if (value === null) return null;

  const text = question.type === "text" || question.type === "textarea";
  const validLayout = question.multiline !== false || !lineBreak_.test(value);
  let valid = false;
  if (validLayout) {
    if (!question.required && (value === "" || (text && !value.trim()))) valid = true;
    else if (question.options) valid = question.options.some(option => option.id === value);
    else if (question.type === "email") valid = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(value);
    else if (question.type === "number") {
      valid = new RegExp("^" + numberPattern_ + "$").test(value) && Number.isFinite(Number(value));
    } else if (question.type === "date" && new RegExp("^" + datePattern_ + "$").test(value) &&
               !value.startsWith("0000")) {
      const date = new Date(value + "T00:00:00Z");
      valid = Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
    } else if (text) valid = !!value.trim();
  }
  if (!valid) fail_("ANSWER_INVALID", "A response contains an invalid answer. Review the submission in Forms.");
  return value;
}

function validateResponse_(response) {
  const invalid = () => fail_("RESPONSE_SCHEMA", "The response cannot be exported as VeraFlow collection response v1.");
  if (!exchangeObject_(response, ["format", "version", "requestId", "responseId", "submittedAt", "fields"]) ||
      response.format !== "veraflow-collection-response" || response.version !== 1 ||
      !opaqueId_(response.requestId) || !opaqueId_(response.responseId) ||
      !exchangeObject_(response.fields)) invalid();
  const timestamp = response.submittedAt;
  if (timestamp !== undefined &&
      (typeof timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp) ||
       !Number.isFinite(Date.parse(timestamp)) || new Date(timestamp).toISOString() !== timestamp)) invalid();
  const fields = Object.entries(response.fields);
  if (fields.length > 1000 || fields.some(([id, value]) =>
    !fieldId_(id) || (value !== null && (typeof value !== "string" || value.includes("\0")))
  )) invalid();

  const json = JSON.stringify(response);
  if (utf8Size_(json) > exchangeLimit_) fail_("RESPONSE_SIZE", "The response exceeds the 1 MiB exchange limit.");
  return json;
}
