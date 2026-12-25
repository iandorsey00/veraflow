const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mockGoogle } = require("./helpers/google.cjs");
const { requestFixture, plain } = require("./helpers/runtime.cjs");

const fixtureAnswers = [
  "软件架构师", "第一行\r\n  \u2028第二行", "worker@example.invalid",
  "2024-02-29", "+001.250e2", "是 / Yes", "在职", "西部 / West"
];
const encode = JSON.stringify;
const create = (adapter, request = requestFixture()) => adapter.ingestRequest(encode(request));
const responseId = (form, submission) => createHash("sha256")
  .update(form.id + ":" + submission.getId()).digest("hex");

test("maps all eight types, including explicit textarea layout, and leaves drafts unpublished", () => {
  const { adapter, world } = mockGoogle();
  const result = create(adapter);
  const form = world.forms.get(result.formId);
  assert.equal(result.state, "draft");
  assert.equal(form.published, false);
  assert.deepEqual(form.items.map(item => item.type),
    ["TEXT", "PARAGRAPH_TEXT", "TEXT", "TEXT", "TEXT", "MULTIPLE_CHOICE", "MULTIPLE_CHOICE", "LIST"]);
  assert.ok(form.items[2].validation);
  assert.ok(form.items[3].validation);
  assert.match(form.items[3].help, /YYYY-MM-DD/);
  assert.ok(form.items[4].validation);
  assert.deepEqual(form.items[6].choices, ["在职", "求职中"]);
  const request = requestFixture();
  request.requestId = "fictional-layout-001";
  request.questions[1].multiline = false;
  request.questions[1].allowBlankLines = true;
  assert.throws(() => create(adapter, request), /REQUEST_SCHEMA/);
  request.questions[1].allowBlankLines = false;
  request.questions[0].multiline = true;
  const second = world.forms.get(create(adapter, request).formId);
  assert.equal(second.items[0].type, "PARAGRAPH_TEXT");
  assert.equal(second.items[1].type, "TEXT");
});

test("rejects ambiguous labels and storage/trigger quotas before creating cloud resources", () => {
  const { adapter, world } = mockGoogle();
  const request = requestFixture();
  request.questions[6].options[1].label = request.questions[6].options[0].label;
  assert.throws(() => create(adapter, request), /CHOICE_LABELS/);
  request.questions[6].options[0].label = "é";
  request.questions[6].options[1].label = "e\u0301";
  assert.throws(() => create(adapter, request), /CHOICE_LABELS/);
  request.questions[6].options[0].label = "在职 ";
  assert.throws(() => create(adapter, request), /CHOICE_LABELS/);
  request.questions[6].options = Array.from({ length: 100 }, (_, i) => ({
    id: String(i), label: "中".repeat(30) + i
  }));
  assert.throws(() => create(adapter, request), /STORAGE/);
  for (let i = 0; i < 20; i++) world.makeTrigger("unrelated");
  assert.throws(() => create(adapter), /TRIGGER_QUOTA/);
  assert.equal(world.forms.size, 0);
});

test("same request is idempotent across equivalent serializations and concurrent invocations", () => {
  const { adapter, world } = mockGoogle();
  const request = requestFixture();
  world.locked = true;
  assert.throws(() => create(adapter), /BUSY/);
  assert.equal(world.forms.size, 0);
  world.locked = false;
  const first = create(adapter);
  const reversed = Object.fromEntries(Object.entries(request).reverse());
  const second = adapter.ingestRequest("\uFEFF" + JSON.stringify(reversed, null, 2));
  assert.equal(second.status, "existing");
  assert.equal(first.formId, second.formId);
  request.questions.reverse();
  assert.throws(() => create(adapter, request), /CONFLICT/);
  request.requestId = "fictional-different-001";
  assert.notEqual(create(adapter, request).formId, first.formId);
  assert.equal(world.triggers.length, 2);
});

test("registration write failure creates nothing, and retry reuses partially configured drafts", () => {
  const { adapter, world } = mockGoogle();
  world.once("property:REQUEST_fictional-eight-types-001");
  assert.throws(() => create(adapter), /CREATE_FAILED/);
  assert.equal(world.forms.size, 0);
  for (const point of ["added-item", "item-title", "created-trigger", "property:FORM_form_1",
    "delete-property:REQUEST_fictional-eight-types-001"]) {
    world.once(point);
    assert.throws(() => create(adapter), /CREATE_FAILED|FORM_TRIGGER/);
    assert.equal(world.forms.size, 1);
    assert.equal(world.forms.get("form_1").published, false);
  }
  assert.equal(create(adapter).status, "existing");
  assert.equal(world.forms.get("form_1").items.length, 8);
  assert.equal(world.triggers.length, 1);
});

test("uncertain Google Forms create requires explicit draft resolution", () => {
  const { adapter, world } = mockGoogle();
  world.once("created-form");
  assert.throws(() => create(adapter), /CREATE_FAILED/);
  assert.throws(() => create(adapter), /UNCERTAIN_CREATE/);
  assert.equal(world.forms.size, 1);
  const requestId = requestFixture().requestId;
  assert.deepEqual(plain(adapter.getDashboard().drafts), [{ requestId, state: "uncertain" }]);
  assert.throws(() => adapter.resolveInterruptedCreation(requestId, "wrong_form"), /DRAFT_ID/);
  adapter.resolveInterruptedCreation(requestId, "form_1");
  assert.equal(create(adapter).formId, "form_1");
  assert.equal(world.forms.size, 1);
});

test("trigger exports stable string values, translated choice IDs and omitted optional blanks", () => {
  const { adapter, world } = mockGoogle();
  const result = create(adapter);
  const form = world.forms.get(result.formId);
  const submit = response => adapter.onCollectionSubmit({ source: form, response, triggerUid: "1" });
  const response = world.submit(form, fixtureAnswers);
  submit(response);
  submit(response);
  assert.equal(world.exported().length, 1);
  const payload = JSON.parse(world.exported()[0].content);
  assert.equal(payload.responseId, responseId(form, response));
  assert.equal(payload.submittedAt, new Date(world.time).toISOString());
  assert.deepEqual(payload.fields, {
    职位: "软件架构师", notes: "第一行\n第二行", email: "worker@example.invalid", start_date: "2024-02-29",
    rate: "+001.250e2", remote: "true", status: "employed", region: "west"
  });
  const values = fixtureAnswers.slice();
  values[1] = "";
  values[7] = undefined;
  submit(world.submit(form, values, "submission_2"));
  const fields = JSON.parse(world.exported()[1].content).fields;
  assert.equal(Object.hasOwn(fields, "notes"), false);
  assert.equal(Object.hasOwn(fields, "region"), false);
});

test("unknown items, altered choices and oversized responses never produce files or expose values", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  const variants = [
    [[...fixtureAnswers, "private answer"], /UNKNOWN_ITEM/],
    [fixtureAnswers.map((answer, index) => index === 6 ? "private answer" : answer), /ANSWER_CHOICE/],
    [fixtureAnswers.map((answer, index) => index === 1 ? "中".repeat(349526) : answer), /RESPONSE_SIZE/],
    [fixtureAnswers.map((answer, index) => index === 0 ? "" : answer), /ANSWER_REQUIRED/]
  ];
  variants.forEach(([values, code], index) => {
    const response = world.submit(form, values, "bad_" + index);
    assert.throws(() => adapter.onCollectionSubmit({ source: form, response, triggerUid: "1" }), error => {
      assert.match(error.message, code);
      assert.doesNotMatch(error.message, /private answer/);
      return true;
    });
  });
  assert.equal(world.exported().length, 0);
});

test("Drive write ambiguity and delayed filename indexing do not duplicate a submission", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  world.indexed = false;
  world.once("created-file");
  const response = world.submit(form, fixtureAnswers);
  adapter.onCollectionSubmit({ source: form, response, triggerUid: "1" });
  adapter.onCollectionSubmit({ source: form, response, triggerUid: "1" });
  assert.equal(world.exported().length, 1);
  const journal = "EXPORT_" + responseId(form, response);
  assert.equal(world.props.has(journal), true);
  world.indexed = true;
  assert.equal(adapter.recoverQuestionnaire(form.id).duplicates, 1);
  assert.equal(world.props.has(journal), false);
});

test("scheduled recovery exports missed responses and repairs missing active triggers within quota", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  form.published = true;
  world.triggers.length = 0;
  world.submit(form, fixtureAnswers);
  adapter.setupScheduledRecovery(15);
  adapter.setupScheduledRecovery(15);
  adapter.setupScheduledRecovery(60);
  assert.equal(world.triggers.length, 1);
  assert.equal(world.triggers[0].interval, 60);
  adapter.scheduledCollectionRecovery_();
  assert.equal(world.exported().length, 1);
  assert.equal(world.triggers.filter(trigger => trigger.getTriggerSourceId() === form.id).length, 1);
  adapter.disableScheduledRecovery();
  assert.deepEqual(plain(adapter.getDashboard().schedule), { interval: null, triggerCount: 0 });
  world.time += 60 * 60 * 1000;
  world.submit(form, fixtureAnswers, "delayed", world.time - 2 * 60 * 60 * 1000);
  assert.equal(adapter.recoverCollectionResponses().exported, 1);
});

test("recovery checkpoints resume after an interrupted or failed export without skipping same-time responses", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  for (let index = 0; index < 30; index++) {
    world.submit(form, fixtureAnswers, "submission_" + String(index).padStart(2, "0"));
  }
  assert.equal(adapter.recoverQuestionnaire(form.id).exported, 25);
  world.once("create-file");
  const failed = adapter.recoverQuestionnaire(form.id);
  assert.equal(failed.error.code, "EXPORT");
  assert.equal(failed.more, true);
  assert.equal(adapter.recoverQuestionnaire(form.id).exported, 5);
  assert.equal(world.exported().length, 30);
  assert.equal(adapter.recoverQuestionnaire(form.id).duplicates, 25);
  assert.equal(adapter.recoverQuestionnaire(form.id).duplicates, 5);
  assert.equal(world.exported().length, 30);
});

test("closing stops new responses first and retries failed exports before removing triggers", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  form.published = true;
  world.submit(form, fixtureAnswers);
  world.once("create-file");
  assert.equal(adapter.closeQuestionnaire(form.id).error.code, "EXPORT");
  assert.equal(form.published, false);
  assert.equal(adapter.getDashboard().forms[0].state, "closing");
  assert.equal(world.triggers.length, 1);
  assert.equal(adapter.closeQuestionnaire(form.id).more, false);
  assert.equal(adapter.getDashboard().forms[0].state, "closed");
  assert.equal(world.triggers.length, 0);
  adapter.recoverCollectionResponses();
  assert.equal(create(adapter).state, "closed");
  assert.equal(world.triggers.length, 0);
  assert.equal(world.exported().length, 1);
});

test("reconciliation quota failure does not block missed exports and is reported", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  world.triggers.length = 0;
  for (let i = 0; i < 20; i++) world.makeTrigger("unrelated");
  world.submit(form, fixtureAnswers);
  const result = adapter.recoverCollectionResponses();
  assert.equal(result.exported, 1);
  assert.equal(result.errors, 1);
  assert.equal(adapter.getDashboard().forms[0].recoveryError.code, "TRIGGER_QUOTA");
});

test("legacy registrations stay recoverable and cannot silently adopt a fingerprint", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  const legacy = {
    requestId: requestFixture().requestId, formId: form.id,
    mapping: { 100: { fieldId: "职位", required: true, type: "text" } }
  };
  world.props.set("FORM_" + form.id, encode(legacy));
  form.advanced = false;
  form.published = true;
  world.submit(form, ["软件架构师"]);
  assert.throws(() => create(adapter), /LEGACY/);
  assert.equal(adapter.getDashboard().forms[0].legacy, true);
  assert.equal(adapter.recoverQuestionnaire(form.id).exported, 1);
  adapter.closeQuestionnaire(form.id);
  assert.equal(form.published, false);
  assert.equal(world.props.get("FORM_" + form.id), encode(legacy));
});

test("Experiment 8 dashboard and recovery preserve both folder properties and three legacy forms", () => {
  const { adapter, world } = mockGoogle();
  const requestFolderId = "fixture_request_folder";
  world.props.set("REQUEST_FOLDER_ID", requestFolderId);
  world.files.set(requestFolderId, { id: requestFolderId, mimeType: "application/vnd.google-apps.folder" });

  const legacyForms = Array.from({ length: 3 }, (_, index) => {
    const form = adapter.FormApp.create("Legacy questionnaire", true);
    const item = form.addTextItem();
    const requestId = "fictional-legacy-request-" + index;
    const registration = encode({
      requestId, formId: form.id,
      mapping: { [item.getId()]: { fieldId: "title", required: true, type: "text", allowBlankLines: false } }
    });
    world.props.set("FORM_" + form.id, registration);
    world.makeTrigger("onCollectionSubmit", form.id);
    form.advanced = false;
    world.submit(form, ["Fictional title " + index]);
    return { form, requestId, registration };
  });
  const folder = world.files.get(requestFolderId);
  const initial = adapter.getDashboard();
  assert.equal(initial.folderConfigured, true);
  assert.deepEqual(plain(initial.drafts), []);
  assert.deepEqual(plain(initial.forms.map(({ requestId, legacy, state }) => ({ requestId, legacy, state }))),
    legacyForms.map(({ requestId }) => ({ requestId, legacy: true, state: "active" })));

  assert.throws(() => adapter.resolveInterruptedCreation("FOLDER_ID", ""), /DRAFT_ID/);
  world.once("item-title");
  assert.throws(() => create(adapter), /CREATE_FAILED/);
  assert.deepEqual(plain(adapter.getDashboard().drafts), [
    { requestId: requestFixture().requestId, state: "building" }
  ]);
  assert.equal(create(adapter).formId, "form_4");
  assert.deepEqual(plain(adapter.getDashboard().drafts), []);

  for (const { form, registration } of legacyForms) {
    assert.equal(adapter.closeQuestionnaire(form.id).exported, 1);
    assert.equal(world.props.get("FORM_" + form.id), registration);
  }
  assert.equal(adapter.getDashboard().forms.filter(form => form.legacy && form.state === "closed").length, 3);
  assert.equal(world.exported().length, 3);
  assert.ok(world.exported().every(file => file.parents[0] === "fixture_folder"));
  assert.equal(world.props.get("RESPONSE_FOLDER_ID"), "fixture_folder");
  assert.equal(world.props.get("REQUEST_FOLDER_ID"), requestFolderId);
  assert.equal(world.files.get(requestFolderId), folder);
});

test("malformed pending metadata reports a sanitized diagnostic and is preserved", () => {
  const { adapter, world } = mockGoogle();
  const request = requestFixture();
  const key = "REQUEST_" + request.requestId;
  const privateValue = "private-raw-value";
  world.props.set(key, privateValue);
  const sanitized = {
    message: "[DRAFT_METADATA] Pending questionnaire metadata is invalid. Check the script properties against a private backup."
  };
  assert.throws(() => adapter.getDashboard(), sanitized);
  assert.throws(() => create(adapter, request), sanitized);
  assert.throws(() => adapter.resolveInterruptedCreation(request.requestId, ""), sanitized);
  assert.equal(world.props.get(key), privateValue);
  assert.equal(world.forms.size, 0);
});

test("response folder creation retries the same generated Drive ID", () => {
  const { adapter, world } = mockGoogle();
  world.props.delete("RESPONSE_FOLDER_ID");
  world.once("created-file");
  adapter.setupResponseFolder();
  const folder = world.props.get("RESPONSE_FOLDER_ID");
  assert.equal(folder, "file_1");
  adapter.setupResponseFolder();
  assert.equal(world.files.size, 2);
  assert.equal(world.props.has("PENDING_FOLDER_ID"), false);
});

test("closing drains submissions that arrived after an earlier manual scan began", () => {
  const { adapter, world } = mockGoogle();
  const form = world.forms.get(create(adapter).formId);
  form.published = true;
  for (let index = 0; index < 26; index++) world.submit(form, fixtureAnswers, "original_" + index);
  assert.equal(adapter.recoverQuestionnaire(form.id).more, true);
  world.time += 60 * 1000;
  world.submit(form, fixtureAnswers, "after_manual_snapshot");
  assert.equal(adapter.closeQuestionnaire(form.id).more, true);
  assert.equal(adapter.closeQuestionnaire(form.id).more, false);
  assert.equal(world.exported().length, 27);
  assert.equal(world.triggers.length, 0);
});

test("unavailable forms have a safe dashboard state and do not hide other entries", () => {
  const { adapter, world } = mockGoogle();
  const first = create(adapter);
  world.forms.delete(first.formId);
  const request = requestFixture();
  request.requestId = "fictional-another-form";
  create(adapter, request);
  const dashboard = adapter.getDashboard();
  const missing = dashboard.forms.find(form => form.formId === first.formId);
  assert.equal(missing.state, "unavailable");
  assert.equal(missing.unavailable, true);
  assert.equal(dashboard.forms.length, 2);
});

test("Apps Script manifest retains private owner access and exactly the three existing scopes", () => {
  const manifest = require("../google-forms/appsscript.json");
  assert.deepEqual(manifest.oauthScopes, [
    "https://www.googleapis.com/auth/forms",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/script.scriptapp"
  ]);
  assert.deepEqual(manifest.webapp, { executeAs: "USER_DEPLOYING", access: "MYSELF" });
  assert.equal(manifest.runtimeVersion, "V8");
});
