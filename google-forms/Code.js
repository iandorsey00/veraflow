const formTitle_ = "信息采集 / Information Collection";
const maxQuestions_ = 150;
const propertyValueLimit_ = 8000;
const propertyBudget_ = 450000;
const triggerLimit_ = 20;
const collectionHandler_ = "onCollectionSubmit";
const pendingRequestPrefix_ = "REQUEST_";
const legacyRequestFolderProperty_ = "REQUEST_FOLDER_ID";

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index").setTitle("VeraFlow Google Forms");
}

function properties_() {
  return PropertiesService.getScriptProperties();
}

function withLock_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_("BUSY", "Another operation is in progress. Retry shortly.");
  try {
    return operation();
  } finally {
    lock.releaseLock();
  }
}

// Never send raw Google exceptions or private exchange values to the dashboard/logs.
function admin_(operation, fallbackCode, fallbackMessage) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof AdapterError_) throw Error("[" + error.code + "] " + error.message);
    throw Error("[" + fallbackCode + "] " + fallbackMessage);
  }
}

function readProperty_(key) {
  const value = properties_().getProperty(key);
  return value === null ? null : JSON.parse(value);
}

function parsePendingRequest_(value) {
  if (value == null) return null;
  try {
    const pending = JSON.parse(value);
    if (exchangeObject_(pending)) return pending;
  } catch {
    // The parser's error can include part of the stored value.
  }
  fail_("DRAFT_METADATA", "Pending questionnaire metadata is invalid. Check the script properties against a private backup.");
}

function setJsonProperty_(key, value) {
  const encoded = JSON.stringify(value);
  if (utf8Size_(encoded) > propertyValueLimit_) {
    fail_("STORAGE", "Questionnaire metadata exceeds the adapter storage limit.");
  }
  properties_().setProperty(key, encoded);
}

function registrations_(all) {
  return Object.keys(all).filter(key => key.startsWith("FORM_")).sort().map(key => {
    const config = JSON.parse(all[key]);
    const life = all["LIFE_" + config.formId];
    return life ? { ...config, ...JSON.parse(life) } : config;
  });
}

function collectionTriggers_(formId) {
  return ScriptApp.getProjectTriggers().filter(trigger =>
    trigger.getHandlerFunction() === collectionHandler_ && trigger.getTriggerSourceId() === formId
  );
}

function ensureFormTrigger_(form) {
  const existing = collectionTriggers_(form.getId());
  existing.slice(1).forEach(trigger => ScriptApp.deleteTrigger(trigger));
  if (existing.length) return;
  ensureTriggerCapacity_();
  try {
    ScriptApp.newTrigger(collectionHandler_).forForm(form).onFormSubmit().create();
  } catch {
    fail_("FORM_TRIGGER", "Could not install the submission trigger. Check Apps Script authorization and trigger quota, then retry.");
  }
}

function ensureTriggerCapacity_() {
  if (ScriptApp.getProjectTriggers().length >= triggerLimit_) {
    fail_("TRIGGER_QUOTA", "No trigger slots are available. Close completed questionnaires or remove unused triggers, then retry.");
  }
}

function questionKind_(question) {
  if (question.type === "dropdown") return "LIST";
  if (choiceTypes_.has(question.type)) return "MULTIPLE_CHOICE";
  if (question.multiline ?? (question.type === "textarea")) return "PARAGRAPH_TEXT";
  return "TEXT";
}

function mappedQuestion_(question) {
  return {
    fieldId: question.id,
    type: question.type,
    required: question.required,
    multiline: question.multiline,
    allowBlankLines: question.allowBlankLines,
    options: question.options
  };
}

function ensureFormFits_(request, all) {
  if (request.questions.length > maxQuestions_) {
    fail_("FORM_SIZE", "This adapter supports up to 150 questions per form. Create smaller VeraFlow requests.");
  }
  for (const question of request.questions) {
    if (question.label.length > 300 || (question.instructions?.length || 0) > 900) {
      fail_("FORM_TEXT", "A question title or instruction exceeds the adapter limit. Shorten it in VeraFlow.");
    }
    if (!question.options) continue;
    const labels = new Set();
    for (const { label } of question.options) {
      if (label.length > 300 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(label) ||
          label !== label.trim() || labels.has(label.normalize("NFC"))) {
        fail_("CHOICE_LABELS", "Choice labels must be distinct, single-line, trimmed and at most 300 characters.");
      }
      labels.add(label.normalize("NFC"));
    }
  }

  // Reserve a worst-case signed item ID and space for registration/lifecycle metadata.
  const mapping = Object.fromEntries(request.questions.map((question, index) =>
    [String(-2147483648 + index), mappedQuestion_(question)]
  ));
  const estimate = utf8Size_(JSON.stringify(mapping)) + 512;
  const used = Object.entries(all).reduce((total, [key, value]) => total + utf8Size_(key + value), 0);
  if (estimate > propertyValueLimit_ || used + estimate > propertyBudget_) {
    fail_("STORAGE", "Questionnaire metadata will not fit. Split the request or use a separate Apps Script project for additional forms.");
  }
}

function draftTitle_(requestId) {
  return formTitle_ + " — VeraFlow draft " + requestId;
}

function configureItem_(form, question, existing) {
  const kind = questionKind_(question);
  if (existing && existing.getType() !== FormApp.ItemType[kind]) {
    fail_("DRAFT_CHANGED", "The unfinished draft was edited. Restore its original item layout before retrying.");
  }
  let item;
  switch (kind) {
    case "LIST": item = existing ? existing.asListItem() : form.addListItem(); break;
    case "MULTIPLE_CHOICE":
      item = existing ? existing.asMultipleChoiceItem() : form.addMultipleChoiceItem();
      item.showOtherOption(false);
      break;
    case "PARAGRAPH_TEXT":
      item = existing ? existing.asParagraphTextItem() : form.addParagraphTextItem();
      break;
    default: item = existing ? existing.asTextItem() : form.addTextItem();
  }
  let help = question.instructions || "";
  let pattern;
  if (question.type === "email") pattern = "[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+";
  if (question.type === "date") {
    pattern = datePattern_;
    help += (help ? "\n" : "") + "日期格式 / Date format: YYYY-MM-DD";
  }
  if (question.type === "number") pattern = numberPattern_;
  if (pattern) {
    item.setValidation(FormApp.createTextValidation().requireTextMatchesPattern("^" + pattern + "$")
      .setHelpText("请检查格式 / Check the answer format").build());
  }
  if (question.options) item.setChoiceValues(question.options.map(option => option.label));
  item.setTitle(question.label).setRequired(question.required).setHelpText(help);
  return String(item.getId());
}

function configureDraft_(form, request) {
  if (!form.supportsAdvancedResponderPermissions() || form.isPublished()) {
    fail_("DRAFT_PUBLISHED", "The unfinished form must support publishing and be unpublished before you retry.");
  }
  form.setTitle(formTitle_);
  form.setDescription("请填写以下信息。 / Please complete the questions below.");
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setAllowResponseEdits(false);
  form.setPublishingSummary(false);
  form.setShowLinkToRespondAgain(false);
  form.setConfirmationMessage("感谢您提供的信息！ / Thank you for your response.");
  return form.getItems();
}

function completeDraft_(form, request, pending, key) {
  const deadline = Date.now() + 160000;
  const items = configureDraft_(form, request);
  const ids = pending.itemIds;
  if (items.length > Math.min(request.questions.length, ids.length + 1) ||
      ids.some((id, index) => id !== String(items[index]?.getId()))) {
    fail_("DRAFT_CHANGED", "The unfinished draft was edited. Restore its original item layout before retrying.");
  }
  for (let index = ids.length; index < request.questions.length; index++) {
    if (Date.now() >= deadline) return null;
    ids.push(configureItem_(form, request.questions[index], items[index]));
    setJsonProperty_(key, pending);
  }
  const completed = form.getItems();
  if (completed.length !== request.questions.length) {
    fail_("DRAFT_CHANGED", "The unfinished draft was edited. Restore its original item layout before retrying.");
  }
  const mapping = Object.create(null);
  completed.forEach((item, index) => {
    if (String(item.getId()) !== ids[index] ||
        item.getType() !== FormApp.ItemType[questionKind_(request.questions[index])]) {
      fail_("DRAFT_CHANGED", "The unfinished draft was edited. Restore its original item layout before retrying.");
    }
    mapping[String(item.getId())] = mappedQuestion_(request.questions[index]);
  });
  ensureFormTrigger_(form);
  const config = {
    requestId: request.requestId, formId: form.getId(), fingerprint: pending.fingerprint,
    state: "ready", createdAt: pending.createdAt, mapping
  };
  setJsonProperty_("FORM_" + config.formId, config);
  properties_().deleteProperty(key);
  return config;
}

function ingestRequest(content) {
  return admin_(() => {
    const request = readRequest_(content);
    const fingerprint = sha256_(canonicalJson_(request));
    return withLock_(() => {
      const all = properties_().getProperties();
      const key = pendingRequestPrefix_ + request.requestId;
      const existing = registrations_(all).find(config => config.requestId === request.requestId);
      if (existing) {
        if (!existing.fingerprint) {
          fail_("LEGACY", "This request ID belongs to a legacy questionnaire. Use its existing links or create a new request ID in VeraFlow.");
        }
        if (existing.fingerprint !== fingerprint) fail_("CONFLICT", "A different request already uses this request ID.");
        if (all[key]) properties_().deleteProperty(key);
        return { status: "existing", ...questionnaireView_(existing) };
      }

      let pending = parsePendingRequest_(all[key]);
      if (pending && pending.fingerprint !== fingerprint) {
        fail_("CONFLICT", "A different request already uses this request ID.");
      }
      if (!pending) {
        verifyResponseFolder_();
        ensureFormFits_(request, all);
        ensureTriggerCapacity_();
        pending = { fingerprint, formId: null, createdAt: Date.now(), itemIds: [] };
        setJsonProperty_(key, pending);
        const form = FormApp.create(draftTitle_(request.requestId), false);
        pending.formId = form.getId();
        setJsonProperty_(key, pending);
      }
      if (!pending.formId) {
        fail_("UNCERTAIN_CREATE", "Creation was interrupted before the form ID was saved. Resolve the unfinished draft in the dashboard.");
      }
      const form = FormApp.openById(pending.formId);
      const config = completeDraft_(form, request, pending, key);
      return config
        ? { status: "created", ...questionnaireView_(config) }
        : { status: "building", requestId: request.requestId };
    });
  }, "CREATE_FAILED", "Creation was interrupted. Reload the dashboard and retry the same request.");
}

function resolveInterruptedCreation(requestId, formId) {
  return admin_(() => withLock_(() => {
    if (!opaqueId_(requestId) || typeof formId !== "string") {
      fail_("DRAFT_ID", "Supply the request ID and the unpublished form ID.");
    }
    const key = pendingRequestPrefix_ + requestId;
    const pending = parsePendingRequest_(properties_().getProperty(key));
    if (!pending || pending.formId) fail_("DRAFT_ID", "This request has no unresolved creation attempt.");
    if (!formId) {
      properties_().deleteProperty(key);
      return;
    }
    if (!/^[A-Za-z0-9_-]+$/.test(formId)) fail_("DRAFT_ID", "Use the form ID from its editor URL.");
    const form = FormApp.openById(formId);
    if (form.getTitle() !== draftTitle_(requestId) || !form.supportsAdvancedResponderPermissions() ||
        form.isPublished() || form.getItems().length) {
      fail_("DRAFT_ID", "Use the empty, unpublished draft with this request ID in its title.");
    }
    pending.formId = formId;
    setJsonProperty_(key, pending);
  }), "DRAFT_ID", "The draft could not be opened. Check its editor ID and your access.");
}

function readFormConfig_(formId) {
  const config = typeof formId === "string" && /^[A-Za-z0-9_-]+$/.test(formId)
    ? readProperty_("FORM_" + formId) : null;
  if (!config) fail_("FORM_UNKNOWN", "The questionnaire is not registered.");
  return { ...config, ...readProperty_("LIFE_" + formId) };
}

function questionnaireView_(config, triggerIds) {
  const recovery = readProperty_("RECOVER_" + config.formId);
  const closed = config.state === "closed";
  const closing = config.state === "closing";
  const hasTrigger = triggerIds ? triggerIds.has(config.formId) : collectionTriggers_(config.formId).length > 0;
  const view = {
    requestId: config.requestId, formId: config.formId, legacy: !config.fingerprint,
    state: closed ? "closed" : closing ? "closing" : "unavailable",
    trigger: hasTrigger ? "installed" : closed ? "removed" : "missing",
    lastRecovery: recovery?.checkedAt || null,
    recoveryError: recovery?.error || recovery?.submissionError || recovery?.maintenanceError || null,
    recovering: !!(recovery?.recent || recovery?.full || recovery?.closing)
  };
  try {
    const form = FormApp.openById(config.formId);
    view.editUrl = form.getEditUrl();
    const published = !form.supportsAdvancedResponderPermissions() || form.isPublished();
    if (!closed && !closing) view.state = published && form.isAcceptingResponses() ? "active" : "draft";
    if (published || closed) view.responderUrl = form.getPublishedUrl();
  } catch {
    view.unavailable = !view.editUrl || view.state === "unavailable";
  }
  return view;
}

function getDashboard(page = 0) {
  return admin_(() => {
    const pageSize = 20;
    const all = properties_().getProperties();
    const forms = registrations_(all).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const registered = new Set(forms.map(form => form.requestId));
    const drafts = Object.keys(all).sort().flatMap(key => {
      // Experiment 8 stored a plain Drive folder ID under this reserved key.
      if (key === legacyRequestFolderProperty_ || !key.startsWith(pendingRequestPrefix_)) return [];
      const requestId = key.slice(pendingRequestPrefix_.length);
      if (!opaqueId_(requestId) || registered.has(requestId)) return [];
      const pending = parsePendingRequest_(all[key]);
      return [{ requestId, state: pending.formId ? "building" : "uncertain" }];
    });
    const total = forms.length + drafts.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const current = Number.isSafeInteger(page) ? Math.min(pages - 1, Math.max(0, page)) : 0;
    const start = current * pageSize;
    const entries = drafts.concat(forms).slice(start, start + pageSize);
    const triggers = ScriptApp.getProjectTriggers();
    const triggerIds = new Set(triggers.filter(trigger => trigger.getHandlerFunction() === collectionHandler_)
      .map(trigger => trigger.getTriggerSourceId()));
    return {
      forms: entries.filter(entry => entry.formId).map(config => questionnaireView_(config, triggerIds)),
      drafts: entries.filter(entry => !entry.formId),
      page: current, pages, folderConfigured: !!all.RESPONSE_FOLDER_ID, schedule: recoverySchedule_(triggers)
    };
  }, "DASHBOARD", "Could not load the dashboard. Check Apps Script authorization and retry.");
}
