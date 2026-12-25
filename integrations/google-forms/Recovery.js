const recoveryHandler_ = "scheduledCollectionRecovery_";
const recoveryOverlap_ = 48 * 60 * 60 * 1000;
const responseBatch_ = 25;
const folderMime_ = "application/vnd.google-apps.folder";

function setupResponseFolder() {
  return admin_(() => withLock_(() => {
    const props = properties_();
    const existing = props.getProperty("RESPONSE_FOLDER_ID");
    if (existing) {
      verifyResponseFolder_();
      props.deleteProperty("PENDING_FOLDER_ID");
      return;
    }
    const id = props.getProperty("PENDING_FOLDER_ID") || newDriveId_();
    props.setProperty("PENDING_FOLDER_ID", id);
    try {
      Drive.Files.create({ id, name: "VeraFlow Collection Responses", mimeType: folderMime_ },
        null, { fields: "id" });
    } catch {
      const folder = Drive.Files.get(id, { fields: "id,mimeType,trashed" });
      if (folder.trashed || folder.mimeType !== folderMime_) {
        fail_("FOLDER", "The response folder setup is incomplete. Check Advanced Drive and retry.");
      }
    }
    props.setProperty("RESPONSE_FOLDER_ID", id);
    props.deleteProperty("PENDING_FOLDER_ID");
  }), "FOLDER", "Could not open or create the response folder. Check Advanced Drive access and retry.");
}

function verifyResponseFolder_() {
  const id = properties_().getProperty("RESPONSE_FOLDER_ID");
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
    fail_("FOLDER", "Set up the response folder before creating a questionnaire.");
  }
  try {
    const folder = Drive.Files.get(id, { fields: "id,mimeType,trashed" });
    if (!folder || folder.trashed || folder.mimeType !== folderMime_) throw Error();
  } catch {
    fail_("FOLDER", "The configured response folder is unavailable. Restore its access and retry.");
  }
}

function newDriveId_() {
  return Drive.Files.generateIds({ count: 1, space: "drive" }).ids[0];
}

function makeResponse_(config, response, responseId) {
  const fields = Object.create(null);
  const seen = new Set();
  for (const answer of response.getItemResponses()) {
    const item = answer.getItem();
    const mapping = config.mapping[String(item.getId())];
    if (!mapping || seen.has(mapping.fieldId)) {
      fail_("UNKNOWN_ITEM", "A response contains an unregistered or duplicate item. Check the form layout against the request.");
    }
    seen.add(mapping.fieldId);
    const raw = answer.getResponse();
    // Forms returns an empty string for unanswered text items and omits
    // unanswered choices. It cannot distinguish an intentional empty string.
    if (raw === "" || raw === null) continue;
    const question = config.fingerprint ? mapping : {
      ...mapping, multiline: item.getType() === FormApp.ItemType.PARAGRAPH_TEXT || undefined
    };
    let value = raw;
    if (question.options) {
      const option = question.options.find(candidate => candidate.label === raw);
      if (!option) fail_("ANSWER_CHOICE", "A choice no longer matches its registered label. Restore the original choices in Forms.");
      value = option.id;
    }
    fields[mapping.fieldId] = normalizeAnswer_(question, value);
  }

  for (const mapping of Object.values(config.mapping)) {
    if (mapping.required && !Object.prototype.hasOwnProperty.call(fields, mapping.fieldId)) {
      fail_("ANSWER_REQUIRED", "A response is missing a required answer. Review the submission in Forms.");
    }
  }
  const timestamp = response.getTimestamp();
  if (!timestamp || !Number.isFinite(timestamp.getTime())) {
    fail_("RESPONSE_SCHEMA", "The submission timestamp is invalid.");
  }
  return validateResponse_({
    format: "veraflow-collection-response",
    version: 1,
    requestId: config.requestId,
    responseId,
    submittedAt: timestamp.toISOString(),
    fields
  });
}

function exportedFileExists_(folderId, filename) {
  let pageToken;
  do {
    const page = Drive.Files.list({
      q: "'" + folderId + "' in parents and name = '" + filename + "' and trashed = false",
      fields: "nextPageToken,files(id)", pageSize: 10, pageToken
    });
    if (page.files?.length) return true;
    pageToken = page.nextPageToken;
  } while (pageToken);
  return false;
}

// Caller holds the script lock. Reserve and persist a Drive ID before upload
// so retries also deduplicate while Drive filename search is catching up.
function exportResponse_(config, response) {
  const props = properties_();
  const folderId = props.getProperty("RESPONSE_FOLDER_ID");
  if (!folderId || !/^[A-Za-z0-9_-]+$/.test(folderId)) {
    fail_("FOLDER", "Set up an accessible response folder before recovering submissions.");
  }
  const submissionId = response.getId();
  if (typeof submissionId !== "string" || !submissionId || !opaqueId_(config.requestId)) {
    fail_("RESPONSE_SCHEMA", "The submission or registration is missing a valid ID.");
  }
  const responseId = sha256_(config.formId + ":" + submissionId);
  const filename = config.requestId + "_" + responseId + ".json";
  const key = "EXPORT_" + responseId;
  const pending = readProperty_(key);
  if (pending && pending.folderId !== folderId) {
    fail_("FOLDER_CHANGED", "Restore the original response folder while an export is pending.");
  }
  if (exportedFileExists_(folderId, filename)) {
    if (pending) props.deleteProperty(key);
    return "duplicates";
  }

  const json = makeResponse_(config, response, responseId);
  const id = pending ? pending.id : newDriveId_();
  if (!pending) setJsonProperty_(key, { id, folderId, filename });
  try {
    const blob = Utilities.newBlob(json, "application/json", filename);
    Drive.Files.create({ id, name: filename, mimeType: "application/json", parents: [folderId] },
      blob, { fields: "id" });
  } catch {
    let file;
    try {
      file = Drive.Files.get(id, { fields: "id,name,parents,trashed" });
    } catch {
      fail_("EXPORT", "Drive did not confirm the export. Check access or quota and run recovery again.");
    }
    if (file.name !== filename || !file.parents?.includes(folderId) || file.trashed) {
      fail_("EXPORT_MOVED", "Restore the pending response file to its original name and folder, then retry.");
    }
    return "duplicates";
  }
  // If indexing is delayed, keep the reservation for the next reconciliation.
  if (exportedFileExists_(folderId, filename)) props.deleteProperty(key);
  return "exported";
}

function recoveryState_(formId) {
  return readProperty_("RECOVER_" + formId) || {};
}

function recordRecoveryError_(error, responseId) {
  return {
    code: error instanceof AdapterError_ ? error.code : "RECOVERY",
    at: new Date().toISOString(),
    ...(responseId ? { responseId } : {})
  };
}

// The public handler name preserves already-installed legacy triggers.
// Apps Script's client bridge cannot supply Form and FormResponse objects.
function onCollectionSubmit(event) {
  if (!event?.triggerUid || typeof event.source?.getId !== "function" ||
      typeof event.response?.getItemResponses !== "function") {
    throw Error("[EVENT] A Google Forms trigger event is required.");
  }
  return admin_(() => withLock_(() => {
    const config = readFormConfig_(event.source.getId());
    try {
      exportResponse_(config, event.response);
    } catch (error) {
      const state = recoveryState_(config.formId);
      state.submissionError = recordRecoveryError_(error, sha256_(config.formId + ":" + event.response.getId()));
      setJsonProperty_("RECOVER_" + config.formId, state);
      throw error;
    }
  }), "EXPORT", "Could not export the submission. Check the dashboard and run recovery.");
}

function recoveryBatch_(form, config, mode, deadline) {
  const state = recoveryState_(config.formId);
  const key = "RECOVER_" + config.formId;
  const now = Date.now();
  const start = mode === "recent"
    ? Math.max(0, (state.checkedAt || config.createdAt || 0) - recoveryOverlap_) : 0;
  const window = state[mode] || { since: start, until: now, cursor: null };
  state[mode] = window;
  setJsonProperty_(key, state);

  const result = { exported: 0, duplicates: 0, more: true, error: null };
  let responseId;
  try {
    const from = window.cursor?.time ?? window.since;
    const responses = form.getResponses(new Date(from - 1)).map(response => ({
      response, time: response.getTimestamp().getTime(), id: response.getId()
    }));
    if (responses.some(entry => !Number.isFinite(entry.time) || typeof entry.id !== "string" || !entry.id)) {
      fail_("RESPONSE_SCHEMA", "Forms returned a submission with an invalid ID or timestamp.");
    }
    const pending = responses.filter(({ time, id }) =>
      time <= window.until && (!window.cursor || time > window.cursor.time ||
        (time === window.cursor.time && id > window.cursor.id))
    ).sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    let processed = 0;
    for (const { response, time, id } of pending) {
      if (processed >= responseBatch_ || Date.now() >= deadline) return result;
      responseId = sha256_(config.formId + ":" + id);
      result[exportResponse_(config, response)]++;
      if (state.submissionError?.responseId === responseId) delete state.submissionError;
      window.cursor = { time, id };
      // A failure never moves the durable cursor past the failed response.
      setJsonProperty_(key, state);
      processed++;
    }
    delete state[mode];
    state.checkedAt = Math.max(state.checkedAt || 0, window.until);
    // Another scan may still be blocked behind a different response.
    if (state.error?.mode === mode || !state.error?.mode) delete state.error;
    setJsonProperty_(key, state);
    result.more = false;
  } catch (error) {
    result.error = { ...recordRecoveryError_(error, responseId), mode };
    state.error = result.error;
    setJsonProperty_(key, state);
  }
  return result;
}

function stopAccepting_(form) {
  if (form.supportsAdvancedResponderPermissions()) {
    if (form.isPublished()) form.setPublished(false);
  } else if (form.isAcceptingResponses()) {
    form.setAcceptingResponses(false);
  }
}

function closeRegistered_(config, form, deadline) {
  if (config.state === "closed") return { exported: 0, duplicates: 0, more: false, error: null };
  const key = "LIFE_" + config.formId;
  if (config.state !== "closing") setJsonProperty_(key, { state: "closing" });
  stopAccepting_(form);
  // A manual full scan may have started before the form stopped accepting
  // responses. Closure uses its own window, fixed only after unpublishing.
  const result = recoveryBatch_(form, config, "closing", deadline);
  if (result.more) return result;
  const recovery = recoveryState_(config.formId);
  delete recovery.full;
  delete recovery.recent;
  delete recovery.error;
  setJsonProperty_("RECOVER_" + config.formId, recovery);
  collectionTriggers_(config.formId).forEach(trigger => ScriptApp.deleteTrigger(trigger));
  setJsonProperty_(key, { state: "closed", closedAt: Date.now() });
  return result;
}

function closeQuestionnaire(formId) {
  return admin_(() => withLock_(() => {
    const config = readFormConfig_(formId);
    const form = FormApp.openById(config.formId);
    return closeRegistered_(config, form, Date.now() + 45000);
  }), "CLOSE", "Could not finish closing. Check form access and retry from the dashboard.");
}

function recoverQuestionnaire(formId) {
  return admin_(() => withLock_(() => {
    const config = readFormConfig_(formId);
    const form = FormApp.openById(config.formId);
    const deadline = Date.now() + 45000;
    if (config.state === "closing") return closeRegistered_(config, form, deadline);
    return recoveryBatch_(form, config, "full", deadline);
  }), "RECOVERY", "Could not recover the questionnaire. Check the Forms and Drive configuration, then retry.");
}

function recoverySchedule_(allTriggers) {
  const triggers = allTriggers.filter(trigger => trigger.getHandlerFunction() === recoveryHandler_);
  const interval = readProperty_("RECOVERY_INTERVAL");
  return { interval, triggerCount: triggers.length };
}

function setupScheduledRecovery(minutes) {
  return admin_(() => withLock_(() => {
    if (![5, 10, 15, 30, 60].includes(minutes)) {
      fail_("SCHEDULE_INTERVAL", "Choose a recovery interval of 5, 10, 15, 30, or 60 minutes.");
    }
    const triggers = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === recoveryHandler_);
    const schedule = readProperty_("RECOVERY_INTERVAL");
    if (schedule === minutes && triggers.length === 1) return;
    triggers.forEach(trigger => ScriptApp.deleteTrigger(trigger));
    properties_().deleteProperty("RECOVERY_INTERVAL");
    ensureTriggerCapacity_();
    try {
      const builder = ScriptApp.newTrigger(recoveryHandler_).timeBased();
      if (minutes === 60) builder.everyHours(1).create();
      else builder.everyMinutes(minutes).create();
      setJsonProperty_("RECOVERY_INTERVAL", minutes);
    } catch {
      fail_("SCHEDULE", "Could not finish scheduling recovery. Check authorization and trigger quota, then retry.");
    }
  }), "SCHEDULE", "Could not configure scheduled recovery. Check trigger permissions and retry.");
}

function disableScheduledRecovery() {
  return admin_(() => withLock_(() => {
    ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === recoveryHandler_)
      .forEach(trigger => ScriptApp.deleteTrigger(trigger));
    properties_().deleteProperty("RECOVERY_INTERVAL");
  }), "SCHEDULE", "Could not disable scheduled recovery. Check trigger permissions and retry.");
}

function reconcileForm_(config, form) {
  if (config.state === "closed") {
    collectionTriggers_(config.formId).forEach(trigger => ScriptApp.deleteTrigger(trigger));
    return;
  }
  if (config.state === "closing") return;
  ensureFormTrigger_(form);
}

// Process at most three forms per invocation. Rotate even when one form fails.
function recoverCollectionResponses() {
  return admin_(() => withLock_(() => {
    const deadline = Date.now() + 45000;
    const props = properties_();
    const all = props.getProperties();
    const triggerIds = new Set(ScriptApp.getProjectTriggers()
      .filter(trigger => trigger.getHandlerFunction() === collectionHandler_)
      .map(trigger => trigger.getTriggerSourceId()));
    const forms = registrations_(all).filter(config => {
      if (config.state !== "closed" || triggerIds.has(config.formId)) return true;
      const state = JSON.parse(all["RECOVER_" + config.formId] || "{}");
      return !!state.full || closedAuditDue_(config, state);
    }).sort((a, b) => a.formId < b.formId ? -1 : a.formId > b.formId ? 1 : 0);
    const after = all.RECOVERY_AFTER;
    const pivot = forms.findIndex(config => !after || config.formId > after);
    const offset = pivot < 0 ? 0 : pivot;
    const order = forms.slice(offset).concat(forms.slice(0, offset));
    const summary = { forms: 0, exported: 0, duplicates: 0, errors: 0 };
    for (const config of order.slice(0, 3)) {
      if (Date.now() >= deadline) break;
      props.setProperty("RECOVERY_AFTER", config.formId);
      summary.forms++;
      try {
        const form = FormApp.openById(config.formId);
        // Trigger quota issues must not prevent export via scheduled recovery.
        let triggerError;
        try { reconcileForm_(config, form); } catch (error) { triggerError = error; }
        const state = recoveryState_(config.formId);
        if (config.state !== "closed" || closedAuditDue_(config, state) || state.full) {
          const result = config.state === "closing"
            ? closeRegistered_(config, form, deadline)
            : recoveryBatch_(form, config, state.full ? "full" : "recent", deadline);
          summary.exported += result.exported;
          summary.duplicates += result.duplicates;
          if (result.error) summary.errors++;
        }
        if (triggerError) throw triggerError;
        const updated = recoveryState_(config.formId);
        if (updated.maintenanceError) {
          delete updated.maintenanceError;
          setJsonProperty_("RECOVER_" + config.formId, updated);
        }
      } catch (error) {
        summary.errors++;
        const state = recoveryState_(config.formId);
        state.maintenanceError = recordRecoveryError_(error);
        setJsonProperty_("RECOVER_" + config.formId, state);
      }
    }
    return summary;
  }), "RECOVERY", "Could not run recovery. Check Apps Script and retry.");
}

function closedAuditDue_(config, state) {
  return config.state === "closed" && config.closedAt &&
    (state.recent || (state.checkedAt || 0) < config.closedAt + recoveryOverlap_);
}

function scheduledCollectionRecovery_() {
  const summary = recoverCollectionResponses();
  if (summary.errors) console.warn("VeraFlow recovery reported errors. Open the private dashboard.");
}
