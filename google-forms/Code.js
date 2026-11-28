function createCollectionForm(request) {
  validateRequest(request);

  const form = FormApp.create("信息采集 / Information Collection", false);

  form.setDescription("请填写以下信息。");
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setAllowResponseEdits(false);
  form.setPublishingSummary(false);
  form.setShowLinkToRespondAgain(false);
  form.setConfirmationMessage("感谢您提供的信息！");

  const mapping = {};

  for (const question of request.questions) {
    let item;

    switch (question.type) {
      case "text":
        item = question.multiline
          ? form.addParagraphTextItem()
          : form.addTextItem();
        break;

      case "textarea":
        item = form.addParagraphTextItem();
        break;

      default:
        throw new Error(
          "Unsupported field type: " + question.type
        );
    }

    item.setTitle(question.label);
    item.setRequired(question.required);

    if (question.instructions) {
      item.setHelpText(question.instructions);
    }

    mapping[String(item.getId())] = {
      fieldId: question.id,
      type: question.type,
      required: question.required,
      allowBlankLines: question.allowBlankLines
    };
  }

  const config = {
    requestId: request.requestId,
    formId: form.getId(),
    mapping: mapping
  };

  PropertiesService.getScriptProperties()
    .setProperty(
      "FORM_" + form.getId(),
      JSON.stringify(config)
    );

  return {
    requestId: request.requestId,
    formId: form.getId(),
    editUrl: form.getEditUrl(),
    responderUrl: form.getPublishedUrl(),
    mapping: mapping
  };
}

function validateRequest(request) {
  if (
    !request ||
    request.format !== "veraflow-collection-request" ||
    request.version !== 1
  ) {
    throw new Error("Unsupported VeraFlow request format.");
  }

  if (
    typeof request.requestId !== "string" ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(request.requestId)
  ) {
    throw new Error("Invalid request ID.");
  }

  if (
    !Array.isArray(request.questions) ||
    request.questions.length === 0
  ) {
    throw new Error("No collection questions.");
  }

  const ids = new Set();

  for (const question of request.questions) {
    if (
      !question ||
      typeof question.id !== "string" ||
      !question.id.trim() ||
      typeof question.label !== "string" ||
      !question.label.trim() ||
      typeof question.required !== "boolean"
    ) {
      throw new Error("Invalid question definition.");
    }

    if (ids.has(question.id)) {
      throw new Error("Duplicate field ID: " + question.id);
    }

    if (!["text", "textarea"].includes(question.type)) {
      throw new Error("Unsupported field type: " + question.type);
    }

    ids.add(question.id);
  }
}

function setupResponseFolder() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty("RESPONSE_FOLDER_ID");

  if (existingId) {
    const folder = Drive.Files.get(existingId, {
      fields: "id,name,webViewLink"
    });

    console.log(JSON.stringify(folder, null, 2));
    return;
  }

  const folder = Drive.Files.create({
    name: "VeraFlow Collection Responses",
    mimeType: "application/vnd.google-apps.folder"
  }, null, {
    fields: "id,name,webViewLink"
  });

  props.setProperty("RESPONSE_FOLDER_ID", folder.id);

  console.log(JSON.stringify(folder, null, 2));
}


function exportCollectionResponse(form, response) {
  const props = PropertiesService.getScriptProperties();

  const configText = props.getProperty(
    "FORM_" + form.getId()
  );

  if (!configText) {
    throw new Error("Unregistered collection form.");
  }

  const config = JSON.parse(configText);
  const folderId = props.getProperty("RESPONSE_FOLDER_ID");

  if (!folderId) {
    throw new Error("Response folder has not been configured.");
  }

  // Derive a stable response ID from the Google Form
  // and submission IDs.
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    form.getId() + ":" + response.getId(),
    Utilities.Charset.UTF_8
  );

  const responseId = digest.map(function(byte) {
    return ("0" + (byte & 255).toString(16)).slice(-2);
  }).join("");

  const fields = Object.create(null);

  for (const answer of response.getItemResponses()) {
    const itemId = String(answer.getItem().getId());
    const mapping = config.mapping[itemId];

    if (!mapping) {
      throw new Error("Unexpected form item: " + itemId);
    }

    let value = answer.getResponse();

    if (typeof value !== "string") {
      throw new Error("Unsupported answer type.");
    }

    value = value.replace(/\r\n?/g, "\n");

    if (mapping.allowBlankLines === false) {
      value = value.split("\n")
        .filter(line => line.trim() !== "")
        .join("\n");
    }

    if (!value.trim()) {
      continue;
    }

    fields[mapping.fieldId] = value;
  }

  for (const mapping of Object.values(config.mapping)) {
    if (
      mapping.required &&
      !Object.prototype.hasOwnProperty.call(
        fields, mapping.fieldId
      )
    ) {
      throw new Error(
        "Missing required answer: " + mapping.fieldId
      );
    }
  }

  const payload = {
    format: "veraflow-collection-response",
    version: 1,
    requestId: config.requestId,
    responseId: responseId,
    submittedAt: response.getTimestamp().toISOString(),
    fields: fields
  };

  const filename =
    config.requestId + "_" + responseId + ".json";

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const existing = Drive.Files.list({
      q: "'" + folderId + "' in parents" +
        " and name = '" + filename + "'" +
        " and trashed = false",
      fields: "files(id,name)",
      pageSize: 100
    });

    if (existing.files && existing.files.length > 0) {
      console.log("Already exported: " + filename);
      return {
        status: "duplicate",
        responseId: responseId
      };
    }

    const blob = Utilities.newBlob(
      JSON.stringify(payload, null, 2),
      "application/json",
      filename
    );

    Drive.Files.create({
      name: filename,
      mimeType: "application/json",
      parents: [folderId]
    }, blob, {
      fields: "id,name"
    });

    console.log("Exported: " + filename);

    return {
      status: "exported",
      responseId: responseId
    };

  } finally {
    lock.releaseLock();
  }
}

function onCollectionSubmit(e) {
  if (!e || !e.source || !e.response) {
    throw new Error("Missing form submission event.");
  }

  exportCollectionResponse(e.source, e.response);
}


function setupCollectionTrigger() {
  const props = PropertiesService
    .getScriptProperties()
    .getProperties();

  const triggers = ScriptApp.getProjectTriggers();

  const summary = {
    created: 0,
    existing: 0,
    errors: 0
  };

  for (const key of Object.keys(props)) {
    if (!key.startsWith("FORM_")) {
      continue;
    }

    try {
      const config = JSON.parse(props[key]);
      const formId = config.formId;

      const existing = triggers.some(trigger =>
        trigger.getHandlerFunction() ===
          "onCollectionSubmit" &&
        trigger.getTriggerSourceId() === formId
      );

      if (existing) {
        summary.existing++;
        continue;
      }

      const form = FormApp.openById(formId);

      ScriptApp.newTrigger("onCollectionSubmit")
        .forForm(form)
        .onFormSubmit()
        .create();

      summary.created++;

    } catch (error) {
      summary.errors++;
      console.error(String(error));
    }
  }

  console.log(JSON.stringify(summary, null, 2));
}



function recoverCollectionResponses() {
  const props = PropertiesService
    .getScriptProperties()
    .getProperties();

  const summary = {
    forms: 0,
    exported: 0,
    duplicates: 0,
    errors: 0
  };

  for (const key of Object.keys(props)) {
    if (!key.startsWith("FORM_")) {
      continue;
    }

    const config = JSON.parse(props[key]);
    summary.forms++;

    try {
      const form = FormApp.openById(config.formId);

      for (const response of form.getResponses()) {
        try {
          const result = exportCollectionResponse(
            form, response
          );

          if (result.status === "duplicate") {
            summary.duplicates++;
          } else if (result.status === "exported") {
            summary.exported++;
          }

        } catch (error) {
          summary.errors++;
          console.error(String(error));
        }
      }
    } catch (error) {
      summary.errors++;
      console.error(String(error));
    }
  }

  console.log(JSON.stringify(summary, null, 2));
}




function doGet() {
  return HtmlService
    .createHtmlOutputFromFile("Index")
    .setTitle("VeraFlow Google Forms Adapter");
}

function ingestRequest(content) {
  if (
    typeof content !== "string" ||
    Utilities.newBlob(content).getBytes().length > 1048576
  ) {
    throw new Error("Invalid request size.");
  }

  const request = JSON.parse(content);
  validateRequest(request);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const props = PropertiesService
      .getScriptProperties()
      .getProperties();

    // Prevent creation of another questionnaire
    // for an existing request ID.
    for (const key of Object.keys(props)) {
      if (!key.startsWith("FORM_")) {
        continue;
      }

      const config = JSON.parse(props[key]);

      if (config.requestId === request.requestId) {
        const form = FormApp.openById(config.formId);

        ensureFormTrigger_(form);

        return {
          status: "existing",
          requestId: config.requestId,
          formId: config.formId,
          editUrl: form.getEditUrl(),
          responderUrl: form.getPublishedUrl()
        };
      }
    }

    const result = createCollectionForm(request);
    const form = FormApp.openById(result.formId);

    ensureFormTrigger_(form);

    return {
      status: "created",
      requestId: result.requestId,
      formId: result.formId,
      editUrl: result.editUrl,
      responderUrl: result.responderUrl
    };

  } finally {
    lock.releaseLock();
  }
}

function ensureFormTrigger_(form) {
  const formId = form.getId();

  const exists = ScriptApp.getProjectTriggers()
    .some(trigger =>
      trigger.getHandlerFunction() ===
        "onCollectionSubmit" &&
      trigger.getTriggerSourceId() === formId
    );

  if (exists) {
    return;
  }

  ScriptApp.newTrigger("onCollectionSubmit")
    .forForm(form)
    .onFormSubmit()
    .create();
}
