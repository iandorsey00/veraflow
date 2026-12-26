const words = {
  studio: ["Workflow Studio", "工作流工作室"],
  fields: ["Fields", "字段"],
  outputs: ["Outputs", "输出"],
  automation: ["Automation", "自动化"],
  review: ["Review", "复核"],
  next: ["Next", "下一步"],
  back: ["Back", "上一步"],
  close: ["Close Studio", "关闭工作室"],
  newForm: ["New blank form", "新建空白表单"],
  openForm: ["Open blank VeraFlow form", "打开空白核流表单"],
  loadedForm: ["Loaded form", "已加载表单"],
  replaceForm: ["Replace form", "替换表单"],
  createInstance: ["New instance", "创建实例"],
  formTitle: ["Form title", "表单标题"],
  instructions: ["Form instructions", "表单说明"],
  fieldId: ["Field ID", "字段 ID"],
  fieldLabel: ["Field label", "字段标签"],
  addField: ["Add field", "添加字段"],
  removeField: ["Remove field", "移除字段"],
  fieldType: ["Field type", "字段类型"],
  fieldOptions: ["Options", "选项"],
  optionId: ["Option ID", "选项 ID"],
  optionLabel: ["Option label", "选项标签"],
  addOption: ["Add option", "添加选项"],
  removeOption: ["Remove option", "移除选项"],
  optional: ["Optional", "可选"],
  verify: ["Independent field verification", "独立字段核验"],
  inherited: ["Use form setting", "使用表单设置"],
  required: ["Required", "必填"],
  advisory: ["Optional check", "可选核验"],
  inferred: ["Inferred from the template", "从模板推断"],
  inferredHelp: [
    "Choose a type to give this field explicit settings.",
    "选择类型后可显式设置此字段。",
  ],
  addOutput: ["Add output", "添加输出"],
  removeOutput: ["Remove output", "移除输出"],
  outputLabel: ["Output name", "输出名称"],
  outputId: ["Output ID", "输出 ID"],
  template: ["Output template", "输出模板"],
  insertField: ["Insert field", "插入字段"],
  sourceField: ["Field to insert", "待插入字段"],
  viewDefinition: ["View workflow revision", "查看工作流修订版"],
  conditionField: ["Condition field", "条件字段"],
  moveFieldUp: ["Move up", "上移"],
  moveFieldDown: ["Move down", "下移"],
  studioUnresolvedReference: [
    "Update the references to renamed or removed fields.",
    "请更新对已重命名或删除字段的引用。",
  ],
  insertCondition: ["Insert condition", "插入条件"],
  condition: ["Condition", "条件"],
  conditionPresent: ["Field is not blank", "字段非空"],
  conditionEquals: ["Field equals", "字段等于"],
  expected: ["Expected value", "预期值"],
  shown: ["Text to include", "要包含的文本"],
  useForm: ["Use form", "使用表单"],
  saveForm: ["Save VeraFlow form", "保存核流表单"],
  exportWorkflow: ["Export workflow JSON", "导出工作流 JSON"],
  register: ["Register revision", "注册修订版"],
  attach: ["Choose destination", "选择目标"],
  attachHelp: [
    "Register this revision first, then open the Destination builder from here.",
    "先注册此修订版，再从此处打开目标配置向导。",
  ],
  detach: ["Keep this revision’s destination", "保留此修订版的目标"],
  destination: ["Destination", "目标"],
  manual: ["Manual review and outputs", "人工复核与输出"],
  provider: ["Response collection", "答复收集"],
  native: ["Offline questionnaire file", "离线问卷文件"],
  google: ["Google Forms (optional)", "Google Forms（可选）"],
  workflowId: ["Workflow ID", "工作流 ID"],
  revision: ["Revision", "修订版"],
  rules: ["Exact-match replacements", "精确匹配替换"],
  ruleField: ["Field to transform", "待转换字段"],
  addRule: ["Add replacement", "添加替换"],
  removeRule: ["Remove replacement", "移除替换"],
  ruleFrom: ["When value is exactly", "当原值恰好为"],
  ruleTo: ["Replace with", "替换为"],
  advanced: ["Advanced policies", "高级策略"],
  autofill: ["Execution scheduling", "执行调度"],
  queued: ["Queue manually", "手动加入队列"],
  automatic: ["Queue automatically when ready", "就绪后自动加入队列"],
  defaults: ["Default field values", "默认字段值"],
  confirm: ["Confirm defaults", "确认默认值"],
  allow: ["Allow assumed defaults", "允许使用未经确认的默认值"],
  attempts: ["Maximum execution attempts", "最多执行次数"],
  policyHelp: [
    "Destination authorization and required field verification still apply. Final review is always manual.",
    "仍须完成目标授权及所需字段核验，最终复核始终由人工完成。",
  ],
  offlineHelp: [
    "A registered revision can prepare a questionnaire request for VeraFlow Web and import the returned response locally.",
    "已注册的修订版可准备供核流网页版使用的问卷请求，并在本地导入返回的答复。",
  ],
  googleHelp: [
    "Connect Google Forms from the dashboard when you are ready to publish a questionnaire.",
    "准备发布问卷时，再在控制面板中连接 Google Forms。",
  ],
  formHelp: [
    "Collect information once, then choose the outputs you need in the form.",
    "收集一次信息，再在表单中选用所需输出。",
  ],
  saved: ["Definition draft saved locally.", "定义草稿已保存在本地。"],
  unsaved: [
    "Draft could not be saved in this window. Save the form to keep it.",
    "无法在此窗口保存草稿。请保存表单文件。",
  ],
  replace: ["Replace the current Studio draft?", "替换当前工作室草稿？"],
  valid: ["Definition validated", "定义验证通过"],
  registered: ["Registered revision", "已注册修订版"],
  savedFile: ["Form exported", "表单已导出"],
  studioInvalidForm: [
    "Check field IDs, output names and output IDs.",
    "请检查字段 ID、输出名称与输出 ID。",
  ],
  studioPlainOutput: [
    "Plain-text forms keep one output in Studio.",
    "纯文本表单在工作室中保持单一输出。",
  ],
  studioDraftBaseChanged: [
    "The draft’s original workflow revision is different in this worker. Reopen the intended revision.",
    "此后台进程中的原工作流修订版与草稿不符，请重新打开所需修订版。",
  ],
  studioWorkflowIdentity: [
    "A revision keeps the same workflow ID.",
    "修订版须保留工作流 ID。",
  ],
  studioManualDestination: [
    "This workflow uses manual outputs.",
    "此工作流使用人工输出。",
  ],
  workflowNeedsBlankForm: [
    "Choose a blank interactive form without saved responses.",
    "请选择没有保存答复的空白交互式表单。",
  ],
  invalidSource: [
    "Check the form definition and template syntax.",
    "请检查表单定义和模板语法。",
  ],
  invalidWorkflow: [
    "Check the workflow ID, revision and execution settings.",
    "请检查工作流 ID、修订版与执行设置。",
  ],
  workflowRevisionExists: [
    "This revision already exists. Enter a new revision.",
    "该修订版已存在，请输入新修订版。",
  ],
  workflowUnknownField: [
    "A transformation, scope, or destination references a field missing from this form.",
    "转换、范围或目标引用了不存在的字段。",
  ],
  workflowInputTooLarge: ["The selected file is too large.", "所选文件过大。"],
  studioTypeText: ["Single-line text", "单行文本"],
  studioTypeTextarea: ["Multiline text", "多行文本"],
  studioTypeBoolean: ["Yes or no", "是或否"],
  studioTypeNumber: ["Number", "数字"],
  studioTypeDate: ["Date", "日期"],
  studioTypeEmail: ["Email address", "电子邮件地址"],
  studioTypeDropdown: ["Dropdown", "下拉列表"],
  studioTypeRadio: ["Choices", "单选项"],
};

const clean = () => ({
  title: "",
  instructions: "",
  fields: [{ id: "Reference", settings: { type: "text" } }],
  outputs: [{ id: "ticket", label: "", text: "{{Reference}}" }],
  named: true,
  plain: false,
});
const policy = () => ({
  id: "workflow-" + crypto.randomUUID().slice(0, 8),
  revision: "1",
  provider: "native-file",
  autofill: "manual",
  defaults: "confirm",
  maxAttempts: 2,
  transformations: {},
  keepDestination: false,
});
const later = (value) =>
  /^\d{1,9}$/.test(value)
    ? String(Number(value) + 1)
    : value.slice(0, 57) + "-next";
const unique = (items, prefix) => {
  let n = items.length + 1;
  while (items.some(({ id }) => id === prefix + n)) n++;
  return prefix + n;
};
const quoteField = (id) => JSON.stringify(id);

export function workflowStudio(dialog, services) {
  const { escape: esc, chinese, advanced } = services;
  const t = (key) =>
    words[key]?.[Number(chinese())] ?? services.translate?.(key) ?? key;
  const storageKey = advanced
    ? "veraflow-workflow-studio-worker-1"
    : "veraflow-workflow-studio-desktop-1";
  let model = clean(),
    settings = policy(),
    base,
    destination,
    registered;
  let step = "fields",
    selected = 0,
    busy = false;
  let reviewed, issue, message, storage, loadedFilename;
  let disclosures = new Set();
  const autoIds = new WeakSet();
  let focusTarget;
  function retire(id) {
    if (!id?.trim()) return;
    model.retiredFields = [
      ...new Set([...(model.retiredFields ?? []), id]),
    ].slice(-1000);
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved?.model?.fields && saved.model.outputs?.length) {
      ({ model, settings, base, destination, registered, loadedFilename } =
        saved);
      settings ??= policy();
      storage = true;
    }
  } catch {}

  const stages = advanced
    ? ["fields", "outputs", "automation", "review"]
    : ["fields", "outputs", "review"];
  const option = (id, label, value) =>
    `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(label)}</option>`;
  const button = (action, label, attrs = "") =>
    `<button type="button" data-studio-action="${action}" class="${["next", "use", "register", "create-instance"].includes(action) ? "primary" : "secondary"}" ${attrs}>${t(label)}</button>`;
  const input = (key, label, value, attrs = "") =>
    `<label>${t(label)}<input data-studio-key="${key}" value="${esc(value ?? "")}" ${attrs}></label>`;
  const textarea = (key, label, value, rows = 3) =>
    `<label>${t(label)}<textarea data-studio-key="${key}" rows="${rows}">${esc(value ?? "")}</textarea></label>`;
  const select = (key, label, options, value) =>
    `<label>${t(label)}<select data-studio-key="${key}">${options.map(([id, label]) => option(id, label, value)).join("")}</select></label>`;
  const checked = (key, label, value) =>
    `<label class="studio-check"><input type="checkbox" data-studio-key="${key}"${value ? " checked" : ""}> ${t(label)}</label>`;
  const nativeOptions = () =>
    model.fields.map(({ id, settings }) => [id, settings?.label || id]);
  const fieldTypes = [
    "text",
    "textarea",
    "boolean",
    "number",
    "date",
    "email",
    "dropdown",
    "radio",
  ].map((type) => [
    type,
    t("studioType" + type[0].toUpperCase() + type.slice(1)),
  ]);

  const storageStatus = () =>
    storage === undefined ? "" : t(storage ? "saved" : "unsaved");

  function persist() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          model,
          settings,
          base,
          destination,
          registered,
          loadedFilename,
        }),
      );
      storage = true;
    } catch {
      storage = false;
    }
    const status = dialog.querySelector("[data-studio-storage]");
    if (status) status.textContent = storageStatus();
  }

  function changed() {
    if (registered && settings.revision === registered.revision)
      settings.revision = later(registered.revision);
    reviewed = issue = message = registered = undefined;
    persist();
  }

  function renderFields() {
    return `<div class="studio-grid">${input("title", "formTitle", model.title, 'maxlength="250"')}
      ${textarea("instructions", "instructions", model.instructions, 2)}</div>
      <ul class="studio-rows">${model.fields
        .map(({ id, settings: field }, index) => {
          const type = field?.type ?? (field === null ? "" : "text");
          const choice = ["dropdown", "radio"].includes(type);
          const types =
            fieldTypes.some(([code]) => code === type) || !type
              ? fieldTypes
              : [...fieldTypes, [type, type]];
          return `<li data-studio-field="${index}"><div class="studio-grid">
          ${input("id", "fieldId", id, 'maxlength="250"')}
          ${select("type", "fieldType", [["", t("inferred")], ...types], type)}
          ${
            field === null
              ? `<p class="muted">${t("inferredHelp")}</p>`
              : `${input("label", "fieldLabel", field.label)}
          ${select(
            "verify",
            "verify",
            [
              ["", t("inherited")],
              ["true", t("required")],
              ["false", t("advisory")],
            ],
            field.verify === undefined ? "" : String(field.verify),
          )}
          ${checked("optional", "optional", field.optional)}`
          }
          <div class="studio-actions studio-field-actions">
          ${button("move-up", "moveFieldUp", index && field !== null && model.fields[index - 1].settings !== null ? "" : "disabled")}
          ${button("move-down", "moveFieldDown", index < model.fields.length - 1 && field !== null && model.fields[index + 1].settings !== null ? "" : "disabled")}
          ${button("remove-field", "removeField")}</div></div>
          ${
            choice
              ? `<fieldset><legend>${t("fieldOptions")}</legend>
          ${(field.options ?? [])
            .map(
              (
                item,
                index,
              ) => `<div data-studio-option="${index}" class="studio-grid">
            ${input("id", "optionId", item.id)}${input("label", "optionLabel", item.label)}
            <div class="studio-actions">${button("remove-option", "removeOption")}</div></div>`,
            )
            .join("")}
          ${button("add-option", "addOption")}</fieldset>`
              : ""
          }</li>`;
        })
        .join("")}</ul>${button("add-field", "addField")}`;
  }

  function renderOutputs() {
    const current = model.outputs[selected];
    const nameOptions = nativeOptions();
    return `<p>${t("formHelp")}</p><div class="studio-actions studio-output-list">
      ${model.outputs.map(({ label, id }, index) => `<button type="button" class="secondary" data-studio-action="select-output" data-index="${index}" aria-pressed="${index === selected}">${esc(label || id)}</button>`).join("")}
      ${!model.plain ? button("add-output", "addOutput") : ""}</div>
      ${
        model.plain
          ? ""
          : `<div class="studio-grid">${input("outputLabel", "outputLabel", current.label)}
        <details><summary>${t("outputId")}</summary>${input("outputId", "outputId", current.id)}</details></div>`
      }
      ${textarea("outputText", "template", current.text, 9)}
      ${
        nameOptions.length
          ? `<div class="studio-grid">
        ${select("insert-field", "sourceField", nameOptions, nameOptions[0][0])}
        <div class="studio-actions">${button("insert-field", "insertField")}</div></div>
        ${
          model.plain
            ? ""
            : `<details><summary>${t("insertCondition")}</summary><div class="studio-grid">
          ${select("condition-field", "conditionField", nameOptions, nameOptions[0][0])}
          ${select(
            "condition-kind",
            "condition",
            [
              ["present", t("conditionPresent")],
              ["equals", t("conditionEquals")],
            ],
            "present",
          )}
          <div data-studio-expected hidden>${input("expected", "expected", "", "disabled")}</div>
          ${textarea("shown", "shown", "", 2)}</div>${button("insert-condition", "insertCondition")}</details>`
        }`
          : ""
      }
      ${model.outputs.length > 1 ? button("remove-output", "removeOutput") : ""}`;
  }

  function renderAutomation() {
    const options = nativeOptions().filter(
      ([id]) => !Object.hasOwn(settings.transformations, id),
    );
    return `<div class="studio-grid">
      ${input("workflow-id", "workflowId", settings.id, base ? "readonly" : "")}
      ${input("revision", "revision", settings.revision)}
      ${select(
        "provider",
        "provider",
        [
          ["native-file", t("native")],
          ["google-forms", t("google")],
        ],
        settings.provider,
      )}
      <p>${t(settings.provider === "native-file" ? "offlineHelp" : "googleHelp")}</p></div>
      <p><strong>${t("destination")}</strong> · ${esc(settings.keepDestination && destination ? destination.name : t("manual"))}</p>
      ${destination ? checked("keepDestination", "detach", settings.keepDestination) : ""}
      <p class="muted">${t("attachHelp")}</p>
      <details data-studio-disclosure="rules"${disclosures.has("rules") ? " open" : ""}><summary>${t("rules")}</summary>
      <ul class="studio-rows">${Object.entries(settings.transformations)
        .map(
          ([
            id,
            rule,
          ]) => `<li data-studio-rule="${esc(id)}"><strong>${esc(id)}</strong><div class="studio-grid">
        ${input("from", "ruleFrom", rule.from)}${input("to", "ruleTo", rule.to)}
        <div class="studio-actions">${button("remove-rule", "removeRule")}</div></div></li>`,
        )
        .join("")}</ul>
      ${options.length ? `<div class="studio-grid">${select("rule-field", "ruleField", options, options[0][0])}<div class="studio-actions">${button("add-rule", "addRule")}</div></div>` : ""}
      </details>
      <details data-studio-disclosure="advanced"${disclosures.has("advanced") ? " open" : ""}><summary>${t("advanced")}</summary>
        <div class="studio-grid">
        ${select(
          "autofill",
          "autofill",
          [
            ["manual", t("queued")],
            ["automatic", t("automatic")],
          ],
          settings.autofill,
        )}
        ${select(
          "defaults",
          "defaults",
          [
            ["confirm", t("confirm")],
            ["allow-assumed", t("allow")],
          ],
          settings.defaults,
        )}
        ${input("maxAttempts", "attempts", settings.maxAttempts, 'type="number" min="1" max="5"')}</div>
        <p>${t("policyHelp")}</p>
      </details>`;
  }

  function renderReview() {
    if (!reviewed) return "";
    const current = reviewed.model;
    return `<p><strong>${esc(current.title || reviewed.workflow?.title || "")}</strong></p>
      <div class="studio-grid"><section><h3>${t("fields")}</h3><ul>${current.fields.map(({ id, settings }) => `<li>${esc(settings?.label || id)}${settings?.verify === true ? " · " + t("verify") : ""}</li>`).join("")}</ul></section>
      <section><h3>${t("outputs")}</h3><ul>${current.outputs.map(({ label }) => `<li>${esc(label)}</li>`).join("")}</ul></section></div>
      ${
        advanced
          ? `<p>${t("provider")} · ${esc(reviewed.automation.provider === "native-file" ? t("native") : t("google"))}<br>
        ${t("destination")} · ${esc(reviewed.destination?.name ?? t("manual"))}<br>
        ${t("rules")} · ${Object.keys(reviewed.automation.transformations).length}
        ${reviewed.destination ? "<br>" + t("autofill") + " · " + t(reviewed.automation.autofill === "automatic" ? "automatic" : "queued") : ""}</p>
        <p>${t("policyHelp")}</p>`
          : ""
      }`;
  }

  function footerActions() {
    if (step !== "review") return button("next", "next");
    if (!reviewed) return "";
    return `${button("save", "saveForm")}
      ${registered && services.openDefinition ? button("definition", "viewDefinition") : ""}
      ${advanced ? button("export", "exportWorkflow") : ""}
      ${registered ? button("attach", "attach") : ""}
      ${
        advanced
          ? registered
            ? services.createInstance
              ? button("create-instance", "createInstance")
              : ""
            : button("register", "register")
          : button("use", "useForm")
      }`;
  }

  function render() {
    if (dialog.querySelector("[data-studio-disclosure]"))
      disclosures = new Set(
        [...dialog.querySelectorAll("[data-studio-disclosure][open]")].map(
          ({ dataset }) => dataset.studioDisclosure,
        ),
      );
    dialog.innerHTML = `<div class="studio-top"><header class="studio-header"><h2 id="workflow-studio-title" tabindex="-1">${t("studio")}</h2>${button("close", "close")}</header>
      <div class="studio-actions studio-file">${button("new", "newForm")}
      ${
        loadedFilename
          ? `<p class="studio-loaded" role="status">${t("loadedForm")} · ${esc(loadedFilename)}</p>
           <details><summary>${t("replaceForm")}</summary><label>${t("openForm")}<input data-studio-key="file" type="file" accept=".vft,.vf,.veraflow"></label></details>`
          : `<label>${t("openForm")}<input data-studio-key="file" type="file" accept=".vft,.vf,.veraflow"></label>`
      }</div>
      <nav class="studio-actions" aria-label="${t("studio")}">${stages.map((stage) => button("stage", stage, `data-stage="${stage}"${step === stage ? ' aria-current="step"' : ""}`)).join("")}</nav></div>
      <section class="studio-stage" aria-labelledby="studio-stage-title"><h3 id="studio-stage-title" tabindex="-1">${t(step)}</h3>
      ${step === "fields" ? renderFields() : step === "outputs" ? renderOutputs() : step === "automation" ? renderAutomation() : renderReview()}
      <p data-studio-feedback role="${issue ? "alert" : "status"}" tabindex="-1">${
        issue
          ? esc(
              t(issue.code) +
                (issue.line ? " (" + issue.line + ")" : "") +
                (issue.detail ? " " + issue.detail : ""),
            )
          : message
            ? esc(message)
            : ""
      }</p>
      </section><footer class="studio-actions"><span data-studio-storage>${storageStatus()}</span>
      ${stages.indexOf(step) > 0 ? button("back", "back") : ""}
      ${footerActions()}</footer>`;
  }

  async function validate(register = false) {
    const value = await services.validate(model, settings, base, register);
    if (value.issue) throw value.issue;
    reviewed = value;
    if (register) {
      ({ id: settings.id, revision: settings.revision } = value.automation);
      base = {
        id: settings.id,
        revision: settings.revision,
        key: value.revisionKey,
      };
      registered = base;
      destination = value.destination;
      persist();
    }
    return value;
  }

  async function changeStage(target) {
    if (!target || target === step) return;
    for (const field of model.fields) autoIds.delete(field);
    focusTarget = undefined;
    issue = message = undefined;
    if (target === "review") {
      step = target;
      reviewed = undefined;
      await validate();
      message = registered
        ? t("registered") + " " + registered.revision
        : t("valid");
    } else step = target;
  }

  function insert(text) {
    const element = dialog.querySelector('[data-studio-key="outputText"]');
    const { selectionStart: start, selectionEnd: end } = element;
    model.outputs[selected].text =
      element.value.slice(0, start) + text + element.value.slice(end);
    changed();
    render();
    const next = dialog.querySelector('[data-studio-key="outputText"]');
    next.focus();
    next.setSelectionRange(start + text.length, start + text.length);
  }

  function edit(event) {
    const element = event.target;
    const key = element.dataset.studioKey;
    if (!key || busy) return;
    const fieldNode = element.closest("[data-studio-field]");
    const optionNode = element.closest("[data-studio-option]");
    const ruleNode = element.closest("[data-studio-rule]");
    const field =
      fieldNode && model.fields[Number(fieldNode.dataset.studioField)];
    if (
      key === "file" ||
      key === "rule-field" ||
      ["insert-field", "condition-field", "expected", "shown"].includes(key)
    )
      return;
    if (key === "condition-kind") {
      const expected = dialog.querySelector("[data-studio-expected]");
      expected.hidden = element.value !== "equals";
      expected.querySelector("input").disabled = expected.hidden;
      return;
    }
    if (field) {
      if (optionNode)
        field.settings.options[Number(optionNode.dataset.studioOption)][key] =
          element.value;
      else if (key === "id") {
        if (field.id !== element.value) retire(field.id);
        autoIds.delete(field);
        field.id = element.value;
      } else if (key === "type") {
        if (!element.value) field.settings = null;
        else {
          field.settings = { ...field.settings, type: element.value };
          if (["dropdown", "radio"].includes(element.value))
            field.settings.options ??= [{ id: "one", label: "Option 1" }];
          else {
            delete field.settings.options;
            // A saved option default is not necessarily valid for a different field type.
            delete field.settings.default;
          }
        }
        changed();
        const index = fieldNode.dataset.studioField;
        render();
        dialog
          .querySelector(
            `[data-studio-field="${index}"] [data-studio-key="type"]`,
          )
          ?.focus();
        return;
      } else if (key === "verify") {
        if (element.value) field.settings.verify = element.value === "true";
        else delete field.settings.verify;
      } else if (key === "optional") field.settings.optional = element.checked;
      else {
        field.settings[key] = element.value;
        if (key === "label" && autoIds.has(field)) {
          const base = element.value
            .normalize("NFC")
            .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 120);
          if (base) {
            const stem = /^\p{N}/u.test(base) ? "field-" + base : base;
            let id = stem;
            let suffix = 2;
            while (
              model.fields.some((other) => other !== field && other.id === id)
            )
              id = stem + "-" + suffix++;
            field.id = id;
            fieldNode.querySelector('[data-studio-key="id"]').value = id;
          }
        }
      }
    } else if (ruleNode)
      settings.transformations[ruleNode.dataset.studioRule][key] =
        element.value;
    else if (key === "title" || key === "instructions")
      model[key] = element.value;
    else if (key.startsWith("output")) {
      model.outputs[selected][
        { outputText: "text", outputLabel: "label", outputId: "id" }[key]
      ] = element.value;
      if (key === "outputLabel" || key === "outputId") {
        model.named = true;
        const output = model.outputs[selected];
        dialog.querySelector(
          `[data-studio-action="select-output"][data-index="${selected}"]`,
        ).textContent = output.label || output.id;
      }
    } else if (key === "workflow-id") settings.id = element.value;
    else if (key === "maxAttempts")
      settings.maxAttempts = element.valueAsNumber;
    else if (key === "keepDestination")
      settings.keepDestination = element.checked;
    else settings[key] = element.value;
    changed();
  }

  async function perform(action, item) {
    const fieldIndex = item.closest("[data-studio-field]")?.dataset.studioField;
    const settingsForField = model.fields[Number(fieldIndex)]?.settings;
    if (action === "close") {
      dialog.close();
      return;
    }
    if (action === "stage" || action === "next" || action === "back")
      return changeStage(
        action === "stage"
          ? item.dataset.stage
          : stages[stages.indexOf(step) + (action === "next" ? 1 : -1)],
      );
    switch (action) {
      case "new":
        if (storage && !window.confirm(t("replace"))) return;
        model = clean();
        settings = policy();
        base = destination = loadedFilename = undefined;
        step = "fields";
        selected = 0;
        break;
      case "add-field": {
        const field = {
          id: unique(model.fields, "Field"),
          settings: { type: "text" },
        };
        autoIds.add(field);
        focusTarget = `[data-studio-field="${model.fields.length}"] [data-studio-key="label"]`;
        model.fields.push(field);
        break;
      }
      case "move-up":
      case "move-down": {
        const index = Number(fieldIndex);
        const next = index + (action === "move-up" ? -1 : 1);
        if (
          !model.fields[next] ||
          model.fields[index].settings === null ||
          model.fields[next].settings === null
        )
          return;
        [model.fields[index], model.fields[next]] = [
          model.fields[next],
          model.fields[index],
        ];
        focusTarget = `[data-studio-field="${next}"] [data-studio-action="${action}"]:not(:disabled), [data-studio-field="${next}"] [data-studio-key="id"]`;
        break;
      }
      case "remove-field":
        retire(model.fields[Number(fieldIndex)].id);
        model.fields.splice(Number(fieldIndex), 1);
        focusTarget = `[data-studio-field="${Math.min(Number(fieldIndex), model.fields.length - 1)}"] [data-studio-key="id"], [data-studio-action="add-field"]`;
        break;
      case "add-option":
        settingsForField.options.push({
          id: unique(settingsForField.options, "choice-"),
          label: "",
        });
        break;
      case "remove-option":
        settingsForField.options.splice(
          Number(item.closest("[data-studio-option]").dataset.studioOption),
          1,
        );
        break;
      case "add-output": {
        const id = unique(model.outputs, "output-");
        model.named = true;
        model.outputs.push({ id, label: "", text: "" });
        selected = model.outputs.length - 1;
        break;
      }
      case "remove-output":
        model.outputs.splice(selected, 1);
        selected = Math.max(0, selected - 1);
        break;
      case "select-output":
        selected = Number(item.dataset.index);
        return;
      case "add-rule": {
        const id = dialog.querySelector('[data-studio-key="rule-field"]').value;
        Object.defineProperty(settings.transformations, id, {
          value: { kind: "replace", from: "", to: "" },
          writable: true,
          enumerable: true,
          configurable: true,
        });
        break;
      }
      case "remove-rule":
        delete settings.transformations[
          item.closest("[data-studio-rule]").dataset.studioRule
        ];
        break;
      case "save":
        if (
          reviewed &&
          (await services.save(
            reviewed.form,
            reviewed.model.title || "workflow",
          ))
        )
          message = t("savedFile");
        return;
      case "export":
        if (reviewed?.workflow) services.exportWorkflow(reviewed.workflow);
        return;
      case "use":
        if (reviewed) {
          await services.use(reviewed.form, reviewed.model.title || "workflow");
          dialog.close();
        }
        return;
      case "register":
        await validate(true);
        message = t("registered") + " " + registered.revision;
        await services.registered?.();
        return;
      case "definition":
        if (registered) {
          dialog.close();
          await services.openDefinition?.(registered);
        }
        return;
      case "create-instance":
        if (registered) {
          dialog.close();
          await services.createInstance?.(registered);
        }
        return;
      case "attach":
        if (registered) {
          if (await services.attach(registered)) dialog.close();
        }
        return;
      default:
        return;
    }
    changed();
  }

  dialog.addEventListener("input", (event) => {
    if (
      event.target.matches(
        "textarea, input:not([type=file]):not([type=checkbox])",
      )
    )
      edit(event);
  });
  dialog.addEventListener("change", (event) => {
    const { target } = event;
    if (target.dataset.studioKey === "file") {
      const file = target.files[0];
      if (!file || (storage && !window.confirm(t("replace")))) return;
      void act(async () => {
        if (file.size > 4 * 1048576) throw Error("workflowInputTooLarge");
        const result = await services.inspect(
          await new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          ),
        );
        if (result.issue) throw result.issue;
        model = result.model;
        loadedFilename = file.name;
        settings = policy();
        base = destination = undefined;
        selected = 0;
        step = "fields";
        changed();
      });
    } else if (target.matches("select, input[type=checkbox]")) edit(event);
  });
  dialog.addEventListener("click", (event) => {
    const item = event.target.closest("button[data-studio-action]");
    if (!item || busy) return;
    const { studioAction: action } = item.dataset;
    if (action === "insert-field" || action === "insert-condition") {
      if (action === "insert-field") {
        const id = dialog.querySelector(
          '[data-studio-key="insert-field"]',
        ).value;
        insert("{{" + (model.plain ? id : quoteField(id)) + "}}");
      } else {
        const value = (key) =>
          dialog.querySelector(`[data-studio-key="${key}"]`).value;
        const test =
          value("condition-kind") === "equals"
            ? " equals " + JSON.stringify(value("expected"))
            : " is not blank";
        insert(
          "{{when " +
            quoteField(value("condition-field")) +
            test +
            ": " +
            JSON.stringify(value("shown")) +
            "}}",
        );
      }
      return;
    }
    void act(() => perform(action, item));
  });

  async function act(callback) {
    if (busy) return;
    const oldStep = step;
    busy = true;
    dialog.setAttribute("aria-busy", "true");
    for (const input of dialog.querySelectorAll(
      "button, select, input, textarea",
    ))
      input.disabled = true;
    try {
      await callback();
    } catch (error) {
      issue = error.code
        ? error
        : {
            code: error.studioCode ?? error.message,
            detail: error.detail,
            line: error.line,
          };
    } finally {
      busy = false;
      dialog.removeAttribute("aria-busy");
      if (dialog.open) {
        render();
        if (issue) dialog.querySelector("[data-studio-feedback]").focus();
        else if (step !== oldStep)
          dialog.querySelector("#studio-stage-title").focus();
        else if (focusTarget) dialog.querySelector(focusTarget)?.focus();
        focusTarget = undefined;
      }
    }
  }

  return {
    async show(existing, returning = false) {
      if (existing) {
        if (
          storage &&
          !registered &&
          !returning &&
          !window.confirm(t("replace"))
        )
          return;
        const value = await services.open(existing);
        model = value.model;
        loadedFilename = undefined;
        settings = value.automation;
        base = { ...existing, key: value.revisionKey };
        if (!returning) settings.revision = later(existing.revision);
        destination = value.destination;
        step = returning ? "review" : "automation";
        selected = 0;
        reviewed = issue = message = registered = undefined;
        if (returning) {
          registered = base;
          reviewed = value;
          message = t("registered") + " " + existing.revision;
        }
        persist();
      }
      render();
      if (!dialog.open) dialog.showModal();
      dialog.querySelector("#workflow-studio-title").focus();
    },
  };
}
