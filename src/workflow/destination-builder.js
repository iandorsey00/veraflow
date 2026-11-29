const words = {
  chooseWorkflow: ["Choose workflow revision", "选择工作流修订版"],
  chooseMarker: ["Choose page marker", "选择页面标记"],
  chooseNative: ["Choose native value", "选择原生值"],
  selectedControl: ["Selected control", "选中的控件"],
  alreadyMapped: ["Mapped", "已映射"],
  suggestedChoice: ["Suggested", "建议"],
  missingChoices: [
    "Choose a destination option for each marked native value, then save again.",
    "请为每个标记的原生值选择目标选项，然后重新保存。",
  ],
  selectionChanged: [
    "The selected destination control changed. Reselect the control named in this editor and save again, or cancel and start a new mapping.",
    "选中的目标控件已更改。请重新选择此编辑器中显示的控件后再保存，或取消后新建映射。",
  ],
  locatorChangedTarget: [
    "This locator no longer identifies the selected control. Refresh the controls and choose the intended target.",
    "此定位方式已无法识别选中的控件。请刷新列表并重新选择目标控件。",
  ],
  revealControls: [
    "Use Interact manually to reveal the control, then return to selection mode and validate again.",
    "请使用手动交互显示控件，然后返回选择模式并重新验证。",
  ],
  builder: ["Destination builder", "目标配置向导"],
  close: ["Close builder", "关闭向导"],
  guide: [
    "Choose a blank VeraFlow form, inspect a page, then match its controls to your fields.",
    "选择空白核流表单，检查页面，然后将控件与字段配对。",
  ],
  source: ["Blank VeraFlow form", "空白核流表单"],
  loadedForm: ["Loaded form", "已加载表单"],
  replaceForm: ["Replace form", "更换表单"],
  chooseSource: [
    "Choose a blank form or registered workflow to load its fields.",
    "请选择空白表单或已注册的工作流以加载字段。",
  ],
  loadedWorkflow: ["Loaded workflow", "已加载工作流"],
  registeredSource: ["Or use a registered workflow", "或使用已注册的工作流"],
  openPinned: ["Open pinned destination", "打开已固定的目标"],
  formCount: ["Native fields available", "可用原生字段"],
  url: ["Destination URL", "目标网址"],
  open: ["Open inspection browser", "打开检查浏览器"],
  consent: [
    "Opening the page or interacting with it may have side effects. Use a site approved for this purpose.",
    "打开页面或与其交互可能产生副作用。请使用获准的站点。",
  ],
  clickControl: [
    "Click a control in the inspection browser to select it, or choose it here. Selection mode prevents ordinary field edits.",
    "在检查浏览器中点击控件，或在这里选择。选择模式可防止普通字段编辑。",
  ],
  manualHelp: [
    "Manual mode lets you reveal dependent controls. Interactions may have side effects. Select again before mapping.",
    "手动模式可展开依赖控件，交互可能产生副作用。映射前请返回选择模式。",
  ],
  manual: ["Interact manually", "手动操作"],
  pick: ["Return to selection mode", "返回选择模式"],
  refresh: ["Refresh controls", "刷新控件"],
  end: ["Close inspection browser", "关闭检查浏览器"],
  discover: ["Discovered controls", "发现的控件"],
  unsupported: ["Unsupported controls omitted", "已略过不支持的控件"],
  hidden: ["Hidden", "已隐藏"],
  disabled: ["Disabled", "已禁用"],
  readOnly: ["Read-only", "只读"],
  required: ["Required on page", "页面必填"],
  map: ["Map selected control", "映射选中控件"],
  inspectionSchemaProperty: [
    "Correct this configuration property.",
    "请更正此配置属性。",
  ],
  invalidValueMap: [
    "Provide a destination value for each native option.",
    "请为每个原生选项填写目标值。",
  ],
  mappingIssue: ["Review mapping", "请复核映射"],
  reopen: ["Reopen inspection browser", "重新打开检查浏览器"],
  mappings: ["Field mappings in execution order", "按运行顺序排列的字段映射"],
  edit: ["Edit", "编辑"],
  remove: ["Remove", "移除"],
  up: ["Move up", "上移"],
  down: ["Move down", "下移"],
  field: ["VeraFlow field", "核流字段"],
  selectField: ["Choose a field", "选择字段"],
  locator: ["How to find the control", "控件定位方式"],
  exact: ["Exact label", "精确标签"],
  css: ["Stable selector", "稳定选择器"],
  custom: ["Custom selector or label", "自定义选择器或标签"],
  noLocator: [
    "No unique locator was found. Provide a custom locator or leave this control unmapped.",
    "未找到唯一定位方式。请手动指定定位方式，或跳过此控件。",
  ],
  locatorValue: ["Locator text", "定位文本"],
  action: ["Action", "操作"],
  fill: ["Replace text", "替换文本"],
  select: ["Select an option", "选择选项"],
  radio: ["Choose one radio option", "选择单选项"],
  checkbox: ["Set checkbox", "设置复选框"],
  condition: [
    "Only populate when this earlier field matches",
    "仅在前面的字段匹配时填写",
  ],
  always: ["Always applies", "始终适用"],
  equals: ["Expected native value", "预期原生值"],
  conditionOrder: [
    "Move the controlling field before this mapping. It must be unconditional and required.",
    "请将控制字段移到此映射之前。控制字段应为必填项且不带条件。",
  ],
  optional: ["Allow missing native input", "允许缺少原生输入"],
  dynamic: [
    "Control appears after an earlier operation",
    "控件在前面的操作后出现",
  ],
  clear: ["Clear an inapplicable control when safe", "安全时清除不适用的控件"],
  emptyHelp: [
    "Skipped controls are checked for stale values. Use a stable selector for optional or conditional controls.",
    "跳过的控件仍会检查残留值。可选和条件控件请使用稳定选择器。",
  ],
  choices: [
    "Match every native choice to a destination option",
    "为每个原生选项匹配目标选项",
  ],
  chooseValue: ["Choose destination option", "选择目标选项"],
  saveMap: ["Save mapping", "保存映射"],
  cancel: ["Cancel", "取消"],
  details: ["Destination details", "目标详细信息"],
  name: ["Destination name", "目标名称"],
  id: ["Destination ID", "目标 ID"],
  revision: ["Destination revision", "目标修订版"],
  title: ["Expected page title", "预期页面标题"],
  marker: ["Unique page marker", "唯一页面标记"],
  suggested: ["Suggested page markers", "建议的页面标记"],
  markerHelp: [
    "Use a stable form or main region. The marker helps detect a page change.",
    "请选择稳定的表单或主区域。标记有助于检测页面变化。",
  ],
  advanced: ["Advanced settings and JSON", "高级设置和 JSON"],
  ready: ["Readiness selector", "就绪选择器"],
  fieldMs: ["Field wait (ms)", "字段等待（毫秒）"],
  runMs: ["Attempt limit (ms)", "运行时限（毫秒）"],
  import: ["Open existing destination", "打开已有目标"],
  raw: ["Destination JSON or JSON5", "目标 JSON 或 JSON5"],
  applyRaw: ["Apply edited configuration", "应用编辑后的配置"],
  rawPending: [
    "Apply these JSON edits to use them. They are saved as draft text.",
    "请应用这些 JSON 修改后再使用。当前修改已保存为草稿文本。",
  ],
  newRevision: ["Start a new destination revision", "新建目标修订版"],
  draft: [
    "Draft saved locally. Reopen the page and select the form again after closing the dashboard.",
    "草稿已保存在本机。关闭面板后，请重新打开网页并选择表单。",
  ],
  unsaved: [
    "The draft could not be saved in this browser.",
    "无法在此浏览器中保存草稿。",
  ],
  reset: ["Clear draft", "清除草稿"],
  resetConfirm: ["Clear this local destination draft?", "清除此本机目标草稿？"],
  replaceConfirm: [
    "Replace this draft with the selected configuration?",
    "用所选配置替换此草稿？",
  ],
  validate: ["Validate destination", "校验目标"],
  valid: [
    "Validated for the current page. Execution still requires authorization and verification.",
    "当前页面校验通过。运行仍需授权与核验。",
  ],
  requiredUnmapped: ["Required controls left unmapped", "未映射的页面必填控件"],
  nativeUnmapped: ["Native fields left unmapped", "未映射的原生字段"],
  fingerprint: ["Destination fingerprint (SHA-256)", "目标指纹（SHA-256）"],
  export: ["Export destination", "导出目标"],
  register: ["Register workflow", "注册工作流"],
  workflowId: ["Workflow ID", "工作流 ID"],
  workflowRev: ["Workflow revision", "工作流修订版"],
  workflowTitle: ["Workflow name", "工作流名称"],
  registerHelp: [
    "Create a manual-queue workflow from a blank form, or create a new revision of the selected workflow. Registration leaves it unauthorized.",
    "从空白表单创建手动排队的工作流，或创建所选工作流的新修订版。注册后仍需授权。",
  ],
  registered: [
    "Workflow registered. Review and authorize it from Workflow definitions.",
    "工作流已注册。请在工作流定义中复核并授权。",
  ],
  sourceNeeded: [
    "Choose a blank form or registered workflow first.",
    "请先选择空白表单或已注册的工作流。",
  ],
  mappingNeeded: [
    "Select an available control and choose a native field and locator.",
    "请选择可用控件、原生字段和定位方式。",
  ],
  duplicateField: [
    "This native field already has a mapping.",
    "此原生字段已有映射。",
  ],
};
const fresh = () => ({
  format: "veraflow-destination",
  version: 1,
  id: "",
  revision: "1",
  name: "",
  url: "",
  identity: { title: "", selector: "" },
  fields: [],
  timeouts: { fieldMs: 2500, runMs: 30000 },
  policy: {
    readback: "required",
    submission: "manual",
    navigation: "exact",
    sideEffects: "authorization-required",
  },
});
const storageKey = "veraflow-destination-builder-draft-v1";
const nextRevision = (value) =>
  /^\d{1,12}$/.test(value)
    ? String(Number(value) + 1)
    : value.slice(0, 54) + "-next";

export function destinationBuilder({
  api,
  esc,
  translate,
  chinese,
  fileText,
  download,
  updated,
}) {
  const panel = document.getElementById("destination-builder");
  const t = (key) => words[key]?.[Number(chinese())] ?? translate(key);
  let config = fresh();
  let baseline;
  let rawDraft;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.config?.format === config.format)
      ({ config, baseline, rawDraft } = saved);
  } catch {}
  let snapshot;
  let definitions = [];
  let source;
  let formName;
  let fields = [];
  let session;
  let selected;
  let selectionVersion = 0;
  let editing;
  let validated;
  let issues = [];
  let warnings;
  let registered;
  let message = "";
  let busy = false;
  let manual = false;
  let saved = true;
  const get = (id) => panel.querySelector("#" + id);
  const option = (value, label, selected = false) =>
    `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
  const btn = (cmd, label, value = "", pressed) =>
    `<button type="button" class="secondary" data-builder="${cmd}" data-index="${esc(value)}"${pressed === undefined ? "" : ` aria-pressed="${pressed}"`}>${esc(t(label))}</button>`;
  const input = (key, value, attrs = "") =>
    `<label>${t(key)}<input id="builder-${key}" value="${esc(value ?? "")}" ${attrs}></label>`;
  const check = (key, value) =>
    `<label class="confirmation"><input id="builder-${key}" type="checkbox" ${value ? "checked" : ""}> ${t(key)}</label>`;
  const native = (id) => fields.find((field) => field.id === id);
  const available = (control) =>
    control?.visible && control.enabled && !control.readOnly;
  const label = (field) =>
    field.label === field.id ? field.id : field.label + " (" + field.id + ")";
  const fieldLabel = (id) => native(id)?.label ?? id;
  const conditionLabel = (when) =>
    fieldLabel(when.fieldId) +
    " = " +
    (native(when.fieldId)?.options.find(({ id }) => id === when.equals)
      ?.label ?? when.equals);
  const status = () => {
    get("builder-status").textContent =
      message === "registered" && registered
        ? t(message) +
          " · " +
          registered.id +
          " · " +
          t("workflowRev") +
          " " +
          registered.revision
        : message
          ? t(message)
          : "";
    get("builder-issues").innerHTML = issues
      .map(({ code, field, otherField, optionId, property }) => {
        const index = config.fields.findIndex(
          ({ fieldId }) => fieldId === field,
        );
        const condition = config.fields[index]?.when;
        const detail =
          optionId && native(field)?.options.find(({ id }) => id === optionId);
        return `<li>${field ? esc(fieldLabel(field)) + " · " : ""}${detail ? esc(detail.label) + " · " : ""}${esc(t(property === "valueMap" && code === "inspectionSchemaProperty" ? "invalidValueMap" : code))}${property ? " (" + esc(property) + ")" : ""}${otherField ? " · " + esc(fieldLabel(otherField)) : ""}${code === "inspectionLocator" && condition ? " " + esc(conditionLabel(condition)) + ". " + t("revealControls") : ""} ${index < 0 ? "" : btn("edit", "edit", index)}</li>`;
      })
      .join("");
  };
  const persist = () => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ config, baseline, rawDraft }),
      );
      saved = true;
    } catch {
      saved = false;
    }
  };
  const invalidate = () => {
    validated = undefined;
    issues = [];
    warnings = undefined;
  };
  const edit = () => {
    invalidate();
    message = "";
    persist();
  };
  const sourcePayload = () => {
    if (!source) throw Error("sourceNeeded");
    return source;
  };
  const matchControl = (row) =>
    snapshot?.controls.find(({ candidates }) =>
      candidates.some(
        ({ by, value }) => row.locator.by === by && row.locator.value === value,
      ),
    );
  const mappedTo = (control) =>
    config.fields.some((row) => matchControl(row)?.id === control.id);
  const selectedInfo = () => {
    const control = snapshot?.controls.find(({ id }) => id === selected);
    return control ? t("selectedControl") + " · " + control.label : "";
  };
  const candidateLabel = ({ by, value }) =>
    t(by === "css" ? "css" : "exact") + " · " + value;

  function mapping() {
    if (!editing) return "";
    const { row, index, control } = editing;
    const candidates = control?.candidates ?? [];
    const selected = candidates.findIndex(
      (candidate) =>
        candidate.by === row.locator.by &&
        candidate.value === row.locator.value,
    );
    const controllers = config.fields
      .slice(0, index ?? config.fields.length)
      .filter((item) => !item.when && !item.optional);
    const choiceField = native(row.fieldId);
    const controller = native(row.when?.fieldId);
    return `<fieldset class="builder-mapping"><legend>${esc(control?.label ?? (row.locator.value || t("map")))}</legend>
      <div class="builder-grid">
        <label>${t("field")}<select id="builder-field">${option("", t("selectField"))}
          ${fields.map((field) => option(field.id, label(field), row.fieldId === field.id)).join("")}</select></label>
        <label>${t("action")}<select id="builder-action">${["fill", "select", "radio", "checkbox"].map((act) => option(act, t(act), row.action === act)).join("")}</select></label>
        <label>${t("locator")}<select id="builder-locator">${candidates.map((candidate, index) => option(index, candidateLabel(candidate), index === selected)).join("")}
          ${option("custom", t("custom"), selected < 0)}</select></label>
        ${selected < 0 ? `<label>${t("locator")}<select id="builder-by">${option("css", t("css"), row.locator.by === "css")}${option("label", t("exact"), row.locator.by === "label")}</select></label>${input("locatorValue", row.locator.value, 'maxlength="512"')}` : ""}
      </div>
      ${control && !candidates.length ? `<p class="muted">${t("noLocator")}</p>` : ""}
      ${
        ["select", "radio"].includes(row.action) && choiceField?.options?.length
          ? `<div><strong>${t("choices")}</strong><div class="builder-grid">
        ${choiceField.options
          .map(({ id, label }) => {
            const mapped = Object.hasOwn(row.valueMap ?? {}, id)
              ? row.valueMap[id]
              : index !== undefined && !row.valueMap
                ? id
                : "";
            const enabledChoices =
              control?.choices.filter(({ enabled }) => enabled) ?? [];
            const matches = enabledChoices.filter(
              (choice) =>
                choice.value === id ||
                choice.label.trim().toLowerCase() ===
                  label.trim().toLowerCase(),
            );
            const suggestion =
              matches.length === 1 ? matches[0].value : undefined;
            return `<label>${esc(label)} (${esc(id)})${
              control
                ? `<select data-choice="${esc(id)}" aria-required="true" aria-invalid="${editing.missing?.includes(id) ?? false}">${option("", t("chooseValue"), !enabledChoices.some(({ value }) => value === mapped))}${enabledChoices
                    .map(({ value, label }) =>
                      option(
                        value,
                        label +
                          " (" +
                          value +
                          ")" +
                          (value === suggestion
                            ? " · " + t("suggestedChoice")
                            : ""),
                        value === mapped,
                      ),
                    )
                    .join("")}</select>`
                : `<input data-choice="${esc(id)}" value="${esc(mapped)}"></label>`
            }${control ? "</label>" : ""}`;
          })
          .join("")}</div></div>`
          : ""
      }
      <div class="builder-grid"><label>${t("condition")}<select id="builder-condition">${option("", t("always"))}
        ${controllers.map(({ fieldId }) => option(fieldId, native(fieldId)?.label ?? fieldId, row.when?.fieldId === fieldId)).join("")}</select></label>
        ${
          row.when
            ? controller?.options?.length
              ? `<label>${t("equals")}<select id="builder-equals">${option("", t("chooseNative"))}${controller.options.map(({ id, label }) => option(id, label, id === row.when.equals)).join("")}</select></label>`
              : input("equals", row.when.equals)
            : ""
        }
      </div>
      <p class="muted">${t("emptyHelp")}</p>
      ${check("optional", row.optional)} ${check("dynamic", row.dynamic)}
      ${["fill", "checkbox"].includes(row.action) && (row.when || row.optional) ? check("clear", row.onInapplicable === "clear") : ""}
      <p id="builder-mapping-feedback" class="builder-mapping-feedback" role="alert" tabindex="-1">${editing.feedback ? esc(editing.feedback) : ""}</p>
      <div class="actions">${btn("save-map", "saveMap")}${btn("cancel-map", "cancel")}</div>
    </fieldset>`;
  }
  let workflowDraft = { workflowId: "", workflowRev: "1", workflowTitle: "" };
  function render() {
    if (panel.hidden) return;
    const active =
      panel.contains(document.activeElement) && document.activeElement;
    const advanced = get("builder-advanced")?.open;
    const registration = get("builder-registration")?.open;
    const workflow = definitions.find(
      ({ id, revision }) =>
        id === source?.workflow && revision === source?.workflowRevision,
    );
    panel.innerHTML = `<div class="section-heading"><h2 id="builder-heading" tabindex="-1">${t("builder")}</h2>${btn("close", "close")}</div>
      <p>${t("guide")}</p>
      <div class="builder-grid"><label>${t(source ? "replaceForm" : "source")}<input id="builder-form" type="file" accept=".vf,.veraflow"></label>
      ${
        definitions.length
          ? `<label>${t("registeredSource")}<select id="builder-workflow">${option("", t("chooseWorkflow"))}${definitions
              .map(({ id, revision, title }, index) =>
                option(
                  index,
                  title + " · " + revision,
                  source?.workflow === id &&
                    source?.workflowRevision === revision,
                ),
              )
              .join("")}</select></label>`
          : ""
      }
      </div><p id="builder-source-status" class="record-value">${
        source
          ? `<strong>${t(formName ? "loadedForm" : "loadedWorkflow")}</strong> · ${esc(formName ?? (workflow?.title ?? source.workflow) + " · " + source.workflowRevision)}<br>${t("formCount")} · ${fields.length}`
          : t("chooseSource")
      }</p>
      ${workflow?.destination ? btn("pinned", "openPinned") : ""}
      <div class="builder-grid">${input("url", config.url, 'type="url" maxlength="2048"')}</div>
      <p>${t(session && manual ? "manualHelp" : session ? "clickControl" : "consent")}</p>
      <div class="actions">${session ? btn("refresh", "refresh") + btn("mode", manual ? "pick" : "manual") + btn("end", "end") : btn("open", "open")}</div>
      ${
        snapshot
          ? `<div class="builder-discovery"><h3>${t("discover")}</h3><ul class="builder-controls">${snapshot.controls
              .map((control) => {
                const states = [
                  control.action,
                  mappedTo(control) && "alreadyMapped",
                  control.required && "required",
                  !control.visible && "hidden",
                  !control.enabled && "disabled",
                  control.readOnly && "readOnly",
                ].filter(Boolean);
                return `<li><button type="button" class="secondary" data-builder="select" data-index="${esc(control.id)}" aria-pressed="${selected === control.id}">${esc(control.label)}</button>
                  <small>${states.map(t).join(" · ")}</small></li>`;
              })
              .join("")}</ul>
        ${snapshot.unsupported ? `<p class="muted">${t("unsupported")} · ${snapshot.unsupported}</p>` : ""}
        <div id="builder-select-action" ${selected && !manual ? "" : "hidden"}><p id="builder-selected-label" role="status">${esc(selectedInfo())}</p><div class="actions">${btn("map", "map")}</div></div></div>`
          : ""
      }
      ${mapping()}
      <h3>${t("mappings")}</h3><ol class="builder-mappings">${config.fields
        .map(
          (row, index) =>
            `<li><span><strong>${esc(fieldLabel(row.fieldId))}</strong> → ${esc(matchControl(row)?.label ?? row.locator.value)} · ${t(row.action)}${row.when ? " · " + esc(conditionLabel(row.when)) : ""}${issues.some(({ field, otherField }) => field === row.fieldId || otherField === row.fieldId) ? `<br><small>${t("mappingIssue")}</small>` : ""}</span>
          <div class="actions">${btn("edit", "edit", index)}${index > 0 ? btn("up", "up", index) : ""}${index + 1 < config.fields.length ? btn("down", "down", index) : ""}${btn("remove", "remove", index)}</div></li>`,
        )
        .join("")}</ol>
      <h3>${t("details")}</h3>
      <div class="builder-grid">
      ${input("name", config.name)}${input("id", config.id)}${input("revision", config.revision)}
      ${input("title", config.identity.title)}${input("marker", config.identity.selector)}
      ${snapshot?.markers.length ? `<label>${t("suggested")}<select id="builder-suggested">${option("", t("chooseMarker"))}${snapshot.markers.map(({ selector, tag }) => option(selector, tag + " · " + selector, selector === config.identity.selector)).join("")}</select></label>` : ""}
      </div><p class="muted">${t("markerHelp")}</p>
      <details id="builder-advanced" ${advanced ? "open" : ""}><summary>${t("advanced")}</summary>
        <div class="builder-grid">${input("ready", config.ready)}${input("fieldMs", config.timeouts.fieldMs, 'type="number" min="100" max="10000"')}${input("runMs", config.timeouts.runMs, 'type="number" min="100" max="120000"')}</div>
        <label>${t("import")}<input id="builder-import" type="file" accept=".json,.json5"></label>
        <label>${t("raw")}<textarea id="builder-raw" rows="9" spellcheck="false">${esc(rawDraft ?? JSON.stringify(config, null, 2))}</textarea></label>
        <p id="builder-raw-pending" class="muted" ${rawDraft === undefined ? "hidden" : ""}>${t("rawPending")}</p>
        <div class="actions">${btn("raw", "applyRaw")}${btn("revision", "newRevision")}</div>
      </details>
      <p class="muted">${t(saved ? "draft" : "unsaved")}</p>
      <p id="builder-status" role="status"></p><ul id="builder-issues" aria-live="polite"></ul>
      ${warnings?.required.length ? `<p>${t("requiredUnmapped")} · ${esc(warnings.required.join(", "))}</p>` : ""}
      ${warnings?.native.length ? `<p>${t("nativeUnmapped")} · ${esc(warnings.native.join(", "))}</p>` : ""}
      <div class="actions">${btn("validate", "validate")}${!session && ["inspectionClosed", "inspectionTimedOut", "destinationNavigation"].includes(message) ? btn("open", "reopen") : ""}${validated ? btn("export", "export") : ""}${btn("reset", "reset")}</div>
      ${
        validated
          ? `<p class="record-value">${t("fingerprint")} · <code>${esc(validated.fingerprint)}</code></p>
        <details id="builder-registration" ${registration ? "open" : ""}><summary>${t("register")}</summary><p>${t("registerHelp")}</p>
        <div class="builder-grid">${source?.workflow ? "" : input("workflowId", workflowDraft.workflowId || config.id) + input("workflowTitle", workflowDraft.workflowTitle || config.name)}
        ${input("workflowRev", workflowDraft.workflowRev)}</div><div class="actions">${btn("register", "register")}</div></details>`
          : ""
      }`;
    status();
    if (active?.id) get(active.id)?.focus({ preventScroll: true });
    const focusAction = active?.dataset;
    if (focusAction?.builder)
      Array.from(panel.querySelectorAll("[data-builder]"))
        .find(
          ({ dataset }) =>
            dataset.builder === focusAction.builder &&
            dataset.index === focusAction.index,
        )
        ?.focus({ preventScroll: true });
  }
  function opened(result) {
    snapshot = result;
    session = result.session;
    selected = result.selected || undefined;
    selectionVersion++;
    if (!config.identity.title) config.identity.title = result.title;
    if (!config.name) config.name = result.title;
    if (!config.identity.selector)
      config.identity.selector = result.markers[0]?.selector ?? "";
    edit();
  }
  async function closeInspection() {
    const id = session;
    session = snapshot = selected = undefined;
    manual = false;
    if (id) await api("builder-close", { session: id });
  }
  async function replaceConfig(next) {
    await closeInspection();
    config = next;
    baseline = structuredClone(config);
    editing = rawDraft = undefined;
    edit();
  }
  const confirmReplace = () =>
    !(config.fields.length || rawDraft !== undefined) ||
    window.confirm(t("replaceConfirm"));
  async function validate(command) {
    const order = config.fields
      .filter(
        ({ when }, index) =>
          when &&
          !config.fields
            .slice(0, index)
            .some(
              ({ fieldId, optional, when: condition }) =>
                fieldId === when.fieldId && !optional && !condition,
            ),
      )
      .map(({ fieldId }) => ({ field: fieldId, code: "conditionOrder" }));
    if (order.length) {
      invalidate();
      issues = order;
      return;
    }
    const payload = { ...sourcePayload(), session, config, baseline };
    if (command === "register")
      Object.assign(payload, {
        id: source?.workflow ?? get("builder-workflowId")?.value,
        title: get("builder-workflowTitle")?.value,
        revision: get("builder-workflowRev").value,
      });
    const result = await api("builder-" + command, payload);
    validated = result.pinned;
    issues = result.issues;
    warnings = result.warnings;
    message = result.registered ? "registered" : validated ? "valid" : "";
    if (result.registered) {
      message = "registered";
      registered = result.registered;
      definitions = (await updated()) ?? definitions;
    }
  }
  async function perform(cmd, value) {
    const index = Number(value);
    switch (cmd) {
      case "close":
        await closeInspection();
        panel.hidden = true;
        document.querySelector('[data-action="destination-builder"]')?.focus();
        return;
      case "open":
        if (!window.confirm(t("consent"))) return;
        opened(await api("builder-open", { url: config.url, approved: true }));
        return;
      case "end":
        await closeInspection();
        invalidate();
        return;
      case "refresh":
        opened(await api("builder-refresh", { session }));
        return;
      case "mode":
        if (!manual && !window.confirm(t("manualHelp"))) return;
        await api("builder-mode", { session, manual: !manual, approved: true });
        manual = !manual;
        if (!manual) opened(await api("builder-refresh", { session }));
        return;
      case "select":
        if (manual) return;
        selectionVersion++;
        await api("builder-select", { session, control: value });
        selected = value;
        return;
      case "map": {
        sourcePayload();
        const shown = selected;
        selected = (await api("builder-selection", { session })).selected;
        if (shown !== selected) throw Error("selectionChanged");
        const control = snapshot?.controls.find(({ id }) => id === selected);
        if (!available(control)) throw Error("mappingNeeded");
        editing = {
          control,
          selection: selected,
          row: {
            fieldId: "",
            action: control.action,
            locator: control.candidates[0] ?? { by: "css", value: "" },
          },
        };
        return;
      }
      case "edit":
        editing = {
          index,
          row: structuredClone(config.fields[index]),
          control: matchControl(config.fields[index]),
        };
        return;
      case "save-map": {
        if (!editing) return;
        editing.feedback = "";
        editing.missing = [];
        if (
          editing.selection &&
          (await api("builder-selection", { session })).selected !==
            editing.selection
        )
          throw Error("selectionChanged");
        readMapping();
        const { row, index } = editing;
        if (!row.fieldId || !row.locator.value) throw Error("mappingNeeded");
        if (
          config.fields.some(
            ({ fieldId }, i) => i !== index && fieldId === row.fieldId,
          )
        )
          throw Error("duplicateField");
        const missing = [...panel.querySelectorAll("[data-choice]")]
          .filter(({ value }) => !value.trim())
          .map(({ dataset }) => dataset.choice);
        editing.missing = missing;
        if (missing.length) throw Error("missingChoices");
        if (session && editing.control) {
          const result = await api("builder-check-mapping", {
            session,
            control: editing.control.id,
            selection: editing.selection,
            row,
            others: config.fields.filter((_, i) => index !== i),
          });
          if (result.issues.length) {
            const conflict = result.issues[0];
            editing.feedback =
              fieldLabel(conflict.field) +
              " · " +
              t(conflict.code) +
              " " +
              fieldLabel(conflict.otherField) +
              ".";
            return;
          }
        }
        if (index === undefined) config.fields.push(row);
        else config.fields[index] = row;
        editing = undefined;
        edit();
        return;
      }
      case "cancel-map":
        editing = undefined;
        return;
      case "up":
      case "down": {
        const next = index + (cmd === "up" ? -1 : 1);
        [config.fields[index], config.fields[next]] = [
          config.fields[next],
          config.fields[index],
        ];
        editing = undefined;
        edit();
        return;
      }
      case "remove":
        config.fields.splice(index, 1);
        editing = undefined;
        edit();
        return;
      case "raw": {
        const result = await api("builder-import", {
          source: get("builder-raw").value,
        });
        if (result.issues) {
          invalidate();
          issues = result.issues;
          message = "";
          return;
        }
        config = result.config;
        editing = rawDraft = undefined;
        edit();
        return;
      }
      case "pinned":
        if (confirmReplace()) {
          const { config: pinnedConfig } = await api("destination-inspect", {
            id: source.workflow,
            revision: source.workflowRevision,
          });
          await replaceConfig(pinnedConfig);
        }
        return;
      case "revision":
        config.revision = nextRevision(config.revision);
        edit();
        return;
      case "reset":
        if (window.confirm(t("resetConfirm"))) {
          await closeInspection();
          config = fresh();
          baseline = editing = rawDraft = undefined;
          edit();
        }
        return;
      case "validate":
        return validate("validate");
      case "register":
        return validate("register");
      case "export":
        if (validated)
          download(
            validated.config.id +
              "-" +
              validated.config.revision +
              ".destination.json",
            validated.config,
          );
    }
  }
  function readMapping(changed) {
    const { row, control } = editing;
    const fieldId = get("builder-field").value;
    const action = get("builder-action").value;
    const locator = get("builder-locator").value;
    if (locator === "custom") {
      row.locator = {
        by: get("builder-by")?.value ?? "css",
        value: get("builder-locatorValue")?.value ?? "",
      };
    } else row.locator = control.candidates[Number(locator)];
    const resetChoices = fieldId !== row.fieldId || action !== row.action;
    row.fieldId = fieldId;
    row.action = action;
    const choices = [...panel.querySelectorAll("[data-choice]")];
    if (resetChoices || !["select", "radio"].includes(row.action))
      delete row.valueMap;
    else if (choices.length)
      row.valueMap = Object.fromEntries(
        choices
          .filter((choice) => choice.value !== "")
          .map((choice) => [choice.dataset.choice, choice.value]),
      );
    const condition = get("builder-condition").value;
    if (condition)
      row.when = {
        fieldId: condition,
        equals:
          changed === "builder-condition"
            ? ""
            : (get("builder-equals")?.value ?? ""),
      };
    else delete row.when;
    if (get("builder-optional").checked) row.optional = true;
    else delete row.optional;
    if (get("builder-dynamic").checked) row.dynamic = true;
    else delete row.dynamic;
    if (get("builder-clear")?.checked) row.onInapplicable = "clear";
    else if (row.onInapplicable === "clear") delete row.onInapplicable;
    if ((row.when || row.optional) && row.locator.by !== "css") {
      row.locator = control?.candidates.find(({ by }) => by === "css") ?? {
        by: "css",
        value: "",
      };
    }
  }
  async function act(callback, mappingAction = false) {
    if (busy) return;
    busy = true;
    panel.setAttribute("aria-busy", "true");
    for (const button of panel.querySelectorAll("button[data-builder]"))
      button.disabled = true;
    try {
      await callback();
    } catch (error) {
      const code = error.message;
      if (mappingAction && editing) editing.feedback = t(code);
      else message = code;
      if (code === "selectionChanged") {
        selected = (
          await api("builder-selection", { session }).catch(() => ({}))
        ).selected;
      }
      if (
        [
          "inspectionClosed",
          "inspectionTimedOut",
          "destinationNavigation",
        ].includes(code)
      ) {
        await closeInspection().catch(() => {});
        if (editing) editing.feedback = t(code);
        message = code;
      }
      if (!mappingAction) invalidate();
    } finally {
      busy = false;
      panel.removeAttribute("aria-busy");
      render();
    }
  }
  panel.addEventListener("click", (event) => {
    const item = event.target.closest("button[data-builder]");
    if (!item) return;
    const { builder, index } = item.dataset;
    void act(() => perform(builder, index), builder === "save-map").then(() => {
      if (["map", "edit"].includes(builder) && editing)
        get("builder-field")?.focus();
      if (builder === "save-map" && editing?.feedback)
        get("builder-mapping-feedback")?.focus();
    });
  });
  panel.addEventListener("input", (event) => {
    if (event.target.id !== "builder-raw") return;
    rawDraft = event.target.value;
    persist();
    get("builder-raw-pending").hidden = false;
  });
  panel.addEventListener("change", (event) => {
    const target = event.target;
    const id = target.id.replace("builder-", "");
    if (id === "form" || id === "workflow") {
      void act(async () => {
        const chosen =
          id === "workflow" && target.value !== ""
            ? definitions[Number(target.value)]
            : undefined;
        const file = id === "form" ? target.files[0] : undefined;
        if (!chosen && !file) {
          if (id === "workflow" && source?.workflow) {
            source = formName = undefined;
            fields = [];
            edit();
          }
          return;
        }
        const payload = chosen
          ? { workflow: chosen.id, workflowRevision: chosen.revision }
          : { form: await fileText(file, 4 * 1048576) };
        const result = await api("builder-fields", payload);
        source = payload;
        formName = file?.name;
        fields = result.fields;
        workflowDraft.workflowRev = chosen
          ? nextRevision(chosen.revision)
          : "1";
        edit();
      });
      return;
    }
    if (id === "import" && target.files[0]) {
      void act(async () => {
        if (!confirmReplace()) return;
        const result = await api("builder-import", {
          source: await fileText(target.files[0]),
        });
        if (result.issues) {
          invalidate();
          issues = result.issues;
          message = "";
          return;
        }
        await replaceConfig(result.config);
      });
      return;
    }
    if (editing && target.closest(".builder-mapping")) {
      readMapping(target.id);
      if (editing.missing && target.dataset.choice) {
        const id = target.dataset.choice;
        editing.missing = editing.missing.filter((value) => value !== id);
        if (!target.value.trim()) editing.missing.push(id);
        target.setAttribute("aria-invalid", editing.missing.includes(id));
      }
      if (["field", "action", "locator", "condition", "optional"].includes(id))
        render();
      return;
    }
    if (Object.hasOwn(workflowDraft, id)) {
      workflowDraft[id] = target.value;
      return;
    }
    if (["name", "id", "revision", "url"].includes(id))
      config[id] = target.value.trim();
    else if (id === "title") config.identity.title = target.value;
    else if (id === "marker" || id === "suggested")
      config.identity.selector = target.value.trim();
    else if (id === "ready") {
      if (target.value.trim()) config.ready = target.value.trim();
      else delete config.ready;
    } else if (["fieldMs", "runMs"].includes(id))
      config.timeouts[id] = Number(target.value);
    else return;
    edit();
    // Redraw only controls whose values depend on this choice. Preserve click
    // targets when a text input commits its value on blur.
    if (rawDraft === undefined)
      get("builder-raw").value = JSON.stringify(config, null, 2);
    get("builder-registration")?.remove();
    panel.querySelector('[data-builder="export"]')?.remove();
    status();
    if (id === "suggested")
      get("builder-marker").value = config.identity.selector;
  });
  let checkingSelection = false;
  setInterval(async () => {
    if (
      panel.hidden ||
      !session ||
      busy ||
      manual ||
      editing ||
      checkingSelection
    )
      return;
    const id = session;
    const version = selectionVersion;
    checkingSelection = true;
    try {
      const result = await api("builder-selection", { session: id });
      if (
        session !== id ||
        selectionVersion !== version ||
        busy ||
        manual ||
        editing ||
        result.selected === selected
      )
        return;
      selected = result.selected;
      for (const button of panel.querySelectorAll('[data-builder="select"]'))
        button.setAttribute("aria-pressed", button.dataset.index === selected);
      get("builder-select-action").hidden = !selected;
      get("builder-selected-label").textContent = selectedInfo();
      panel
        .querySelector('[data-builder="select"][aria-pressed="true"]')
        ?.scrollIntoView({ block: "nearest", container: "nearest" });
    } catch (error) {
      if (id !== session) return;
      void act(async () => {
        await closeInspection();
        invalidate();
        message = error.message;
      });
    } finally {
      checkingSelection = false;
    }
  }, 700);
  window.addEventListener("pagehide", () => {
    if (session) void api("builder-close", { session }, true).catch(() => {});
  });
  return {
    show(items) {
      definitions = items;
      panel.hidden = false;
      render();
      get("builder-heading").focus();
      panel.scrollIntoView({ block: "start" });
    },
    render,
  };
}
