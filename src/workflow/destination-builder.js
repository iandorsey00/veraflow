import { visualPdfEditor } from "/visual-pdf.js";

const words = {
  studioReturn: ["Return to Studio", "返回工作室"],
  visualPdfMode: ["Visual PDF", "可视化 PDF"],
  visualPrevious: ["Previous page", "上一页"],
  visualNext: ["Next page", "下一页"],
  visualCanvas: ["PDF page preview", "PDF 页面预览"],
  visualLoading: ["Rendering PDF page…", "正在渲染 PDF 页面…"],
  visualSampleShown: ["Populated sample preview", "已填写的样例预览"],
  visualBack: ["Back to placements", "返回放置区域"],
  visualDrawHelp: [
    "Choose a field, then drag on the page to draw. Drag a rectangle to move it or its corner to resize it.",
    "选择字段后在页面上拖动鼠标绘制区域。拖动矩形可移动，拖动角点可调整大小。",
  ],
  visualPlaceField: ["Field to place", "待放置字段"],
  visualAdd: ["Add placement", "添加放置区域"],
  visualRemove: ["Remove placement", "移除放置区域"],
  visualPlacementSettings: ["Selected placement", "当前放置区域"],
  visualPlacementField: ["Native field", "原生字段"],
  visualPlacementKind: ["Placement type", "放置类型"],
  visualMark: ["Checkmark", "对勾"],
  visualMarkWhen: ["Mark when the value is", "值为此选项时画对勾"],
  visualFontSize: ["Font size (pt)", "字号（磅）"],
  visualAlign: ["Alignment", "对齐"],
  visualFit: ["If text does not fit", "文本放不下时"],
  visualWrap: ["Wrap text", "自动换行"],
  visualPosition: ["Position and size (%)", "位置和大小（%）"],
  "visual-left": ["Left", "左对齐"],
  "visual-center": ["Center", "居中"],
  "visual-right": ["Right", "右对齐"],
  "visual-reject": ["Report overflow", "报告溢出"],
  "visual-shrink": ["Shrink to fit", "缩小字号"],
  "visual-x": ["Left edge", "左边缘"],
  "visual-y": ["Top edge", "上边缘"],
  "visual-width": ["Width", "宽度"],
  "visual-height": ["Height", "高度"],
  visualPreview: ["Preview populated PDF", "预览已填写的 PDF"],
  visualSampleFile: ["Sample record (optional)", "样例记录（可选）"],
  visualSampleHelp: [
    "Use a local JSON or JSON5 record, or preview with fictional values.",
    "选择本地 JSON 或 JSON5 记录，或使用虚构值预览。",
  ],
  visualTemplateHelp: [
    "Choose a non-fillable or scanned PDF. VeraFlow stores an exact local copy.",
    "选择不可填写的 PDF 或扫描件。核流会在本地保存完全相同的副本。",
  ],
  visualPage: ["Page", "页面"],
  visualAssetType: [
    "Choose the matching PDF destination type before importing these settings.",
    "导入这些设置前，请选择相应的 PDF 目标类型。",
  ],

  destinationType: ["Destination type", "目标类型"],
  browserMode: ["Website", "网页"],
  pdfMode: ["Fillable PDF", "可填写 PDF"],
  pdfTemplate: ["PDF template", "PDF 模板"],
  pdfTemplateHelp: [
    "Choose a blank AcroForm. VeraFlow stores a local copy and ties authorization to its exact contents.",
    "选择空白 AcroForm。核流在本地保存副本，并将授权绑定到文件的确切内容。",
  ],
  pdfNativeField: ["Map native field", "映射原生字段"],
  pdfChooseOption: ["Choose a PDF option", "选择 PDF 选项"],
  pdfUnmapped: ["Leave unchanged", "保留原值"],
  pdfFont: ["Optional appearance font", "可选的外观字体"],
  pdfFontLoaded: ["Font stored locally", "字体已保存到本地"],
  loadedTemplate: ["Loaded template", "已加载模板"],
  replacePdf: ["Replace PDF template", "替换 PDF 模板"],
  storedTemplate: ["Stored PDF", "本地保存的 PDF"],
  captureDiscovery: ["Capture current state", "记录当前状态"],
  copyDiscovery: ["Copy discovery JSON", "复制检查 JSON"],
  downloadDiscovery: ["Download discovery JSON", "下载检查 JSON"],
  clearDiscovery: ["Clear captured states", "清除已记录的状态"],
  capturedDiscovery: ["Captured states", "已记录状态"],
  discoveryHelp: [
    "Capture each state you want to include. With no captures, the report uses the current observation.",
    "请记录要纳入报告的每个状态。若尚未记录，报告会使用当前观察结果。",
  ],
  discoveryCopied: [
    "Discovery JSON copied to the clipboard.",
    "检查 JSON 已复制到剪贴板。",
  ],
  discoveryCopyFailed: [
    "Clipboard unavailable. Choose Download discovery JSON.",
    "剪贴板不可用。请选择下载检查 JSON。",
  ],
  discoveryDownloaded: ["Discovery JSON downloaded.", "检查 JSON 已下载。"],
  viewDefinition: ["View workflow revision", "查看工作流修订版"],
  pdfReviewHelp: [
    "Review mappings and then register. Filling requires separate authorization.",
    "复核映射后注册。填写前需要单独授权。",
  ],
  pdfValidated: ["PDF mappings validated", "PDF 映射验证通过"],
  pdfRegistered: ["PDF destination registered", "PDF 目标已注册"],
  pdfImport: ["Import PDF destination settings", "导入 PDF 目标设置"],
  "pdf-name": ["Destination name", "目标名称"],
  "pdf-id": ["Destination ID", "目标 ID"],
  "pdf-revision": ["Destination revision", "目标修订版"],
  "pdf-workflow-id": ["Workflow ID", "工作流 ID"],
  "pdf-workflow-revision": ["Workflow revision", "工作流修订版"],
  "pdfType-text": ["Text", "文本"],
  "pdfType-multiline": ["Multiline text", "多行文本"],
  "pdfType-checkbox": ["Checkbox", "复选框"],
  "pdfType-radio": ["Radio group", "单选按钮组"],
  "pdfType-dropdown": ["Dropdown", "下拉列表"],
  "pdfType-list": ["Single-selection list", "单选列表"],
  "pdfType-unsupported": ["Unsupported · unchanged", "不支持 · 保留原值"],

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
  pageUrl: ["Page URL", "页面网址"],
  pageSettings: ["Advanced page settings", "高级页面设置"],
  destinationSettings: ["Destination setup", "目标设置"],
  pageWorkspace: ["Page", "页面"],
  onePage: ["Page setup", "页面设置"],
  pageManage: ["Manage this page", "管理此页"],
  removePage: ["Remove page", "移除页面"],
  pageEarlier: ["Move page earlier", "将页面前移"],
  pageLater: ["Move page later", "将页面后移"],
  removePageConfirm: [
    "Remove this page and its mappings from the draft? Approvals for affected transitions must be renewed.",
    "要从草稿中移除此页面及其映射吗？受影响的转页操作需要重新批准。",
  ],
  changedOrder: [
    "Page order changed. Review the affected transitions before approving them again.",
    "页面顺序已更改。请复核受影响的转页操作，然后重新批准。",
  ],
  pageRemoved: [
    "Page removed from this draft. Review any affected transitions.",
    "已从此草稿移除页面。请复核受影响的转页操作。",
  ],
  needsSetup: ["Needs setup", "待设置"],
  needsCheck: ["Ready to check", "可校验"],
  checkedPage: ["Live check passed", "现场校验通过"],
  pageValidate: ["Validate page", "校验此页"],
  reviewTitle: ["Destination review", "目标复核"],
  reviewAction: ["Review destination", "复核目标"],
  inspectionOpen: ["Inspection open", "检查窗口已打开"],
  inspectionClosedStatus: ["Inspection closed", "检查窗口已关闭"],
  returnToInspection: [
    "Return to selection mode before using this action.",
    "请先返回选择模式，然后执行此操作。",
  ],
  toPage: ["Continue to", "继续前往"],
  prepareNext: ["Set up the next page", "设置下一页"],
  nextUrl: ["Next page URL", "下一页网址"],
  nextTitle: ["Next page title", "下一页标题"],
  nextMarker: ["Next page marker", "下一页标记"],
  inspectDirectly: ["Open the next page directly", "直接打开下一页"],
  inspectionNextUrl: [
    "Enter the next page’s exact URL on the same site.",
    "请输入同一网站内下一页的精确网址。",
  ],
  inspectionNextIdentity: [
    "Enter the expected next page title and a unique page marker, or open that page directly.",
    "请输入下一页的预期标题和唯一标记，或直接打开该页。",
  ],
  inspectionCurrentIdentity: [
    "Open this page and confirm its title and marker before continuing.",
    "请打开此页并确认标题和标记后再继续。",
  ],
  chooseAndApprove: [
    "Choose and approve a control before continuing.",
    "请先选择并批准一个控件，然后继续。",
  ],
  pageNeedsFields: [
    "Map at least one field on this page.",
    "请在此页映射至少一个字段。",
  ],
  pageNeedsUrl: [
    "Enter the exact page URL, without a query or fragment.",
    "请输入页面的精确网址，不带查询参数或片段。",
  ],
  conditionMissing: [
    "Choose the expected value for the controlling field.",
    "请选择控制字段的预期值。",
  ],
  dynamicNeedsEarlier: [
    "A dynamic control needs an earlier mapping on this page.",
    "动态控件需要在此页排在它之前的映射。",
  ],
  unsavedMapping: [
    "Save or cancel the open mapping before switching pages.",
    "请先保存或取消当前映射，再切换页面。",
  ],
  sequence: ["Page sequence", "页面顺序"],
  addPage: ["Add page", "添加页面"],
  openPage: ["Edit page", "编辑页面"],
  pageId: ["Page ID", "页面 ID"],
  pageName: ["Page name", "页面名称"],
  pageMs: ["Page time limit (ms)", "页面时限（毫秒）"],
  transitionSelector: ["Intermediate control selector", "中间操作控件选择器"],
  transitionChoice: ["Discovered navigation controls", "已发现的导航控件"],
  chooseTransition: ["Choose an intermediate control", "选择中间操作控件"],
  transitionMs: ["Transition time limit (ms)", "转页时限（毫秒）"],
  transitionApproved: [
    "I approve this intermediate control. It may transmit or save data.",
    "我批准此中间操作。它可能传输或保存数据。",
  ],
  inspectNext: [
    "Inspect next page through this control",
    "通过此控件检查下一页",
  ],
  inspectConsent: [
    "Activate this intermediate control in the inspection browser? Use fictional data. The action may create a draft or send information.",
    "要在检查浏览器中触发此中间操作吗？请使用虚构数据。此操作可能创建草稿或发送信息。",
  ],
  inspectionPageUnchecked: [
    "Open this page and validate it against the current mappings.",
    "请打开该页，并根据当前映射进行校验。",
  ],
  sequenceValid: [
    "Validated all configured pages. Execution still requires authorization and verification.",
    "所有配置页面均已校验。运行仍需授权和核验。",
  ],
  finalPage: [
    "Final page · stop for human review",
    "最后一页 · 停止并等待人工复核",
  ],
  pageMappings: ["Mappings", "映射"],
  builder: ["Destination builder", "目标配置向导"],
  close: ["Close builder", "关闭向导"],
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
  pdfBytes,
  esc,
  translate,
  chinese,
  fileText,
  download,
  updated,
  studioReturn,
  openDefinition,
}) {
  const panel = document.getElementById("destination-builder");
  const t = (key) => words[key]?.[Number(chinese())] ?? translate(key);
  let config = fresh();
  let baseline;
  let pages;
  let pageIndex = 0;
  function savePage() {
    if (!pages) return;
    const { url, identity, ready, fields } = config;
    Object.assign(pages[pageIndex], { url, identity, fields });
    if (ready) pages[pageIndex].ready = ready;
    else delete pages[pageIndex].ready;
  }
  function draftConfig() {
    if (!pages) return config;
    savePage();
    const { fields, identity, ready, ...common } = config;
    return { ...common, version: 2, url: pages[0].url, pages };
  }
  function loadPage(index) {
    pageIndex = index;
    const { url, identity, ready, fields } = pages[index];
    config = { ...config, url, identity, ready, fields };
  }
  function loadConfig(value, index = 0) {
    if (value.version === 2) {
      const { pages: list, ...common } = value;
      pages = list;
      config = { ...common, version: 1 };
      loadPage(list[index] ? index : 0);
    } else {
      pages = undefined;
      pageIndex = 0;
      config = value;
    }
  }
  let rawDraft;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.config?.format === config.format) {
      loadConfig(saved.config, saved.pageIndex);
      ({ baseline, rawDraft } = saved);
    }
  } catch {}
  let mode = "browser";
  const pdfDrafts = new Map();
  let pdfControls = [];
  let pdfName = "";
  let sampleText;
  let sampleName;
  const freshPdf = (version) => ({
    format: "veraflow-pdf-destination",
    version,
    id: "pdf-" + crypto.randomUUID().slice(0, 8),
    revision: "1",
    name: "",
    template: "",
    fields: [],
  });
  let pdf = freshPdf(1);
  const visual = visualPdfEditor({
    t,
    esc,
    config: () => pdf,
    fields: () => fields,
    bytes: pdfBytes,
    edited: () => invalidatePdf(),
  });
  let pdfReview;
  let pdfMessage = "";
  let snapshot;
  let capturedDiscovery;
  let discoveryNotice = "";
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
  let fromStudio;
  let message = "";
  let busy = false;
  let manual = false;
  let transitionHint = "";
  let reviewing = false;
  let inspectionUrl = "";
  const pageWarnings = new Map();
  const localChecks = new Map();
  function checkKey(step, next) {
    return JSON.stringify([
      step,
      next?.url,
      next?.identity,
      config.timeouts.fieldMs,
      source?.workflow,
      source?.workflowRevision,
    ]);
  }
  function hasLiveCheck(step, index) {
    return localChecks.get(step.id) === checkKey(step, pages[index + 1]);
  }
  function namedPage(index) {
    return pages?.[index]?.name || t("pageWorkspace") + " " + (index + 1);
  }
  function pageUrl(value) {
    try {
      const url = new URL(value);
      return !url.username &&
        !url.password &&
        !/[?#]/.test(url.href) &&
        (url.protocol === "https:" ||
          (url.protocol === "http:" && url.hostname === "127.0.0.1"))
        ? url
        : undefined;
    } catch {
      return undefined;
    }
  }
  function pageIssue(step, next) {
    if (!pageUrl(step.url)) return "pageNeedsUrl";
    if (!step.identity?.title?.trim() || !step.identity?.selector?.trim())
      return "inspectionCurrentIdentity";
    if (!next && !step.fields?.length) return "pageNeedsFields";
    if (step.fields.some(({ when }) => when && !when.equals?.trim()))
      return "conditionMissing";
    if (next) {
      if (
        !pageUrl(next.url) ||
        pageUrl(next.url).origin !== pageUrl(step.url).origin
      )
        return "inspectionNextUrl";
      if (!step.transition?.locator?.value || !step.transition.approved)
        return "chooseAndApprove";
    }
    return "";
  }
  let saved = true;
  const get = (id) => panel.querySelector("#" + id);
  const option = (value, label, selected = false) =>
    `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
  const btn = (cmd, label, value = "", pressed) =>
    `<button type="button" class="${
      cmd === "save-map" ||
      (cmd === "open" && !session) ||
      (cmd === "map" && !editing) ||
      (cmd === "review" &&
        pages?.every((page, index) => hasLiveCheck(page, index)))
        ? "primary"
        : "secondary"
    }" data-builder="${cmd}" data-index="${esc(value)}"${pressed === undefined ? "" : ` aria-pressed="${pressed}"`}>${esc(t(label))}</button>`;
  const input = (key, value, attrs = "") =>
    `<label>${t(key === "url" ? "pageUrl" : key)}<input id="builder-${key}" value="${esc(value ?? "")}" ${attrs}></label>`;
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
      .map(({ code, field, otherField, optionId, property, page }) => {
        const step = page
          ? pages?.findIndex(({ id }) => id === page)
          : undefined;
        const index = config.fields.findIndex(
          ({ fieldId }) => fieldId === field,
        );
        const condition = config.fields[index]?.when;
        const detail =
          optionId && native(field)?.options.find(({ id }) => id === optionId);
        return `<li>${page ? esc(pages?.[step]?.name || page) + " · " : ""}${field ? esc(fieldLabel(field)) + " · " : ""}${detail ? esc(detail.label) + " · " : ""}${esc(t(property === "valueMap" && code === "inspectionSchemaProperty" ? "invalidValueMap" : code))}${property ? " (" + esc(property) + ")" : ""}${otherField ? " · " + esc(fieldLabel(otherField)) : ""}${code === "inspectionLocator" && condition ? " " + esc(conditionLabel(condition)) + ". " + t("revealControls") : ""} ${step !== undefined && step >= 0 && step !== pageIndex ? btn("page", "openPage", step) : index < 0 ? "" : btn("edit", "edit", index)}</li>`;
      })
      .join("");
  };
  const persist = () => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          config: draftConfig(),
          baseline,
          rawDraft,
          pageIndex,
        }),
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
    reviewing = false;
    message = "";
    transitionHint = "";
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
  function pageNavigation() {
    return `<nav class="builder-page-nav" aria-label="${t("sequence")}">
      ${
        pages
          ? `<h3>${t("sequence")}</h3>
        <ol class="builder-page-list">${pages
          .map((step, index) => {
            const status = hasLiveCheck(step, index)
              ? "checkedPage"
              : pageIssue(step, pages[index + 1])
                ? "needsSetup"
                : "needsCheck";
            return `<li><button type="button" class="secondary" data-builder="page" data-index="${index}" aria-current="${index === pageIndex ? "step" : "false"}">
            <strong>${index + 1}. <span data-page-title="${index}">${esc(namedPage(index))}</span></strong>
            <small>${t("pageMappings")} ${step.fields.length} · <span data-page-status="${index}">${t(status)}</span>${index === pages.length - 1 ? " · " + t("finalPage") : ""}</small>
          </button></li>`;
          })
          .join("")}</ol>
        <details id="builder-manage"><summary>${t("pageManage")}</summary><div class="actions">
        ${pageIndex > 0 ? btn("page-earlier", "pageEarlier") : ""}
        ${pageIndex + 1 < pages.length ? btn("page-later", "pageLater") : ""}
        ${btn("remove-page", "removePage")}</div></details>`
          : ""
      }
      <div class="actions">${!pages || pages.length < 8 ? btn("add-page", "addPage") : ""}
      ${pages ? btn("review", "reviewAction") : ""}</div>
    </nav>`;
  }

  function updatePageFeedback() {
    if (!pages) return;
    savePage();
    for (const [index, step] of pages.entries()) {
      for (const caption of panel.querySelectorAll(
        '[data-page-title="' + index + '"]',
      ))
        caption.textContent = namedPage(index);
      const status = panel.querySelector('[data-page-status="' + index + '"]');
      if (status)
        status.textContent = t(
          hasLiveCheck(step, index)
            ? "checkedPage"
            : pageIssue(step, pages[index + 1])
              ? "needsSetup"
              : "needsCheck",
        );
    }
    const hint = get("builder-transition-hint");
    if (hint) hint.textContent = t(transitionHint || transitionProblem()) || "";
    const inspect = panel.querySelector('[data-builder="inspect-next"]');
    if (inspect) inspect.disabled = Boolean(transitionProblem());
    const next = panel.querySelector('[data-builder="inspect-direct"]');
    if (next)
      next.disabled =
        !pageUrl(pages[pageIndex + 1]?.url) ||
        pages[pageIndex + 1]?.url === config.url;
  }

  function transitionProblem() {
    const current = pages?.[pageIndex];
    const next = pages?.[pageIndex + 1];
    if (!next) return "";
    if (!current.transition?.locator?.value) return "chooseAndApprove";
    if (
      !pageUrl(next.url) ||
      pageUrl(next.url).origin !== pageUrl(current.url)?.origin
    )
      return "inspectionNextUrl";
    if (!next.identity?.title?.trim() || !next.identity?.selector?.trim())
      return "inspectionNextIdentity";
    if (!current.transition.approved) return "chooseAndApprove";
    if (
      !session ||
      current.url !== inspectionUrl ||
      !current.identity.title?.trim() ||
      !current.identity.selector?.trim()
    )
      return "inspectionCurrentIdentity";
    if (manual) return "returnToInspection";
    return "";
  }

  function continuation(open, preparing, advanced) {
    if (!pages) return "";
    const step = pages[pageIndex];
    const next = pages[pageIndex + 1];
    if (!next) return `<p class="builder-final-step">${t("finalPage")}</p>`;
    const transition = step.transition;
    const choices = snapshot?.transitions ?? [];
    const selectedChoice = choices.find(
      ({ selector }) => selector === transition.locator.value,
    );
    const problem = transitionProblem();
    return `<details id="builder-continuation" ${open || transitionHint ? "open" : ""}><summary>${t("toPage")} <span data-page-title="${pageIndex + 1}">${esc(namedPage(pageIndex + 1))}</span></summary>
      <div class="builder-grid"><label>${t("transitionChoice")}<select id="builder-transitionChoice">${option("", t("chooseTransition"))}
        ${choices.map(({ selector, label }) => option(selector, label, selector === transition.locator.value)).join("")}</select></label></div>
      ${transition.locator.value && !selectedChoice ? `<p class="record-value">${esc(transition.locator.value)}</p>` : ""}
      <details id="builder-transition-settings" ${advanced ? "open" : ""}><summary>${t("pageSettings")}</summary><div class="builder-grid">
        ${input("transitionSelector", transition.locator.value)}
        ${input("transitionMs", transition.timeoutMs, 'type="number" min="100" max="30000"')}</div></details>
      ${check("transitionApproved", transition.approved)}
      <details id="builder-prepare-next" ${preparing || problem === "inspectionNextUrl" || problem === "inspectionNextIdentity" ? "open" : ""}><summary>${t("prepareNext")}</summary><div class="builder-grid">
        ${input("nextUrl", next.url, 'type="url"')}
        ${input("nextTitle", next.identity.title)}
        ${input("nextMarker", next.identity.selector)}</div></details>
      <p id="builder-transition-hint" role="status" tabindex="-1">${t(transitionHint || problem) ?? ""}</p>
      <div class="actions">${btn("inspect-next", "inspectNext")}${btn("inspect-direct", "inspectDirectly")}</div>
    </details>`;
  }
  let workflowDraft = { workflowId: "", workflowRev: "1", workflowTitle: "" };
  async function pdfFile(file) {
    if (!file.size || file.size > 4 * 1048576) throw Error("pdfLimit");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = "";
    for (let start = 0; start < bytes.length; start += 8192)
      text += String.fromCharCode(...bytes.subarray(start, start + 8192));
    return btoa(text);
  }

  function suggestPdfChoice(nativeOption, options) {
    const normalize = (value) => value.normalize("NFC").trim().toLowerCase();
    const matches = options.filter(({ id, label }) =>
      [id, label].some((value) =>
        [nativeOption.id, nativeOption.label].some(
          (choice) => normalize(value) === normalize(choice),
        ),
      ),
    );
    return matches.length === 1 ? matches[0].id : undefined;
  }

  function pdfWorkspace(workflow) {
    return `<section class="builder-active-page">
      <div class="builder-grid">
        ${
          pdf.template
            ? `<details><summary>${t("replacePdf")}</summary><label>${t("pdfTemplate")}<input id="builder-pdf-template" type="file" accept=".pdf,application/pdf"></label></details>`
            : `<label>${t("pdfTemplate")}<input id="builder-pdf-template" type="file" accept=".pdf,application/pdf"></label>`
        }
        ${input("pdf-name", pdf.name)}
      </div>
      ${pdf.template ? `<p role="status" class="record-value">${t("loadedTemplate")} · ${esc(pdfName || t("storedTemplate"))}</p>` : ""}
      ${workflow?.destination?.kind === "pdf" && !!workflow.destination.visual === (mode === "visual") ? btn("pdf-load", "openPinned") : ""}
      <p class="muted">${t(mode === "visual" ? "visualTemplateHelp" : "pdfTemplateHelp")}</p>
      <details id="builder-pdf-advanced" ${get("builder-pdf-advanced")?.open ? "open" : ""}><summary>${t("advanced")}</summary>
        <div class="builder-grid">${input("pdf-id", pdf.id)}${input("pdf-revision", pdf.revision)}
        <label>${t("pdfFont")}<input id="builder-pdf-font" type="file" accept=".ttf,.otf"></label>
        <label>${t("pdfImport")}<input id="builder-pdf-import" type="file" accept=".json,.json5"></label></div>
        ${pdf.font ? `<p>${t("pdfFontLoaded")} ${btn("pdf-remove-font", "remove")}</p>` : ""}
      </details>
      ${mode === "visual" ? visual.markup() : ""}
      ${
        mode === "visual" && source && pdf.template
          ? `<div class="builder-grid">
        <label>${t("visualSampleFile")}<input id="builder-pdf-sample" type="file" accept=".json,.json5"></label>
        <div class="actions">${btn("pdf-preview", "visualPreview")}</div></div>
        <p class="muted">${esc(sampleName ?? t("visualSampleHelp"))}</p>`
          : ""
      }
      ${
        pdfControls.length
          ? `<h3>${t("mappings")}</h3><ul class="builder-mappings builder-pdf-mappings">
        ${pdfControls
          .map((control, index) => {
            const { name, label, kind, choices } = control;
            const mapping = pdf.fields.find(({ target }) => target === name);
            const current = native(mapping?.fieldId);
            return `<li><div class="pdf-mapping-row"><div><strong>${esc(label)}</strong> · ${t("pdfType-" + kind)}
            ${label !== name ? `<small> · ${esc(name)}</small>` : ""}</div>
            ${
              kind !== "unsupported"
                ? `<label>${t("pdfNativeField")}
              <select data-pdf-target="${index}">${option("", t("pdfUnmapped"))}
                ${fields
                  .filter(({ options }) => !choices || options.length)
                  .map(({ id, label }) => option(id, label, id === current?.id))
                  .join("")}
              </select></label>`
                : ""
            }
            ${
              choices && current
                ? current.options
                    .map(
                      (entry, choiceIndex) =>
                        `<label>${esc(entry.label)}<select data-pdf-choice="${index}" data-native-choice="${choiceIndex}">
              ${option("", t("pdfChooseOption"))}${choices
                .map(({ id, label }) =>
                  option(id, label, mapping.choices?.[entry.id] === id),
                )
                .join("")}</select></label>`,
                    )
                    .join("")
                : ""
            }
          </div></li>`;
          })
          .join("")}</ul>`
          : ""
      }
      <p id="builder-pdf-status" role="status" tabindex="-1">${esc(pdfMessage ? t(pdfMessage) : "")}</p>
      ${registered && pdfMessage === "pdfRegistered" ? btn("definition", "viewDefinition") : ""}
      ${source && pdf.template ? btn("pdf-review", "reviewAction") : ""}
      ${
        pdfReview
          ? `<div id="builder-pdf-review">
        <h3>${t("reviewTitle")}</h3><p>${t("pdfReviewHelp")}</p>
        <ol>${pdf.fields
          .map(
            (row) =>
              `<li>${esc(fieldLabel(row.fieldId))} → ${
                "page" in row
                  ? esc(
                      t("visualPage") +
                        " " +
                        row.page +
                        " · " +
                        t(
                          row.kind === "mark"
                            ? "visualMark"
                            : "pdfType-" + row.kind,
                        ) +
                        (row.kind === "mark"
                          ? " · " + conditionLabel(row)
                          : ""),
                    )
                  : esc(
                      pdfControls.find(({ name }) => name === row.target)
                        ?.label ?? row.target,
                    )
              }${
                row.choices
                  ? `<ul>${Object.entries(row.choices)
                      .map(([from, to]) => {
                        const nativeChoice = native(row.fieldId)?.options.find(
                          ({ id }) => id === from,
                        );
                        const targetChoice = pdfControls
                          .find(({ name }) => name === row.target)
                          ?.choices?.find(({ id }) => id === to);
                        return `<li>${esc(nativeChoice?.label ?? from)} → ${esc(targetChoice?.label ?? to)}</li>`;
                      })
                      .join("")}</ul>`
                  : ""
              }</li>`,
          )
          .join("")}</ol>
        <p class="record-value">${t("pdfTemplateHash")} · ${esc(pdf.template)}</p>
        <p class="record-value">${t("destinationFingerprint")} · ${esc(pdfReview.fingerprint)}</p>
        ${btn("pdf-export", "export")}
        <div class="builder-grid">
          ${source.workflow ? "" : input("pdf-workflow-id", pdf.id)}
          ${input("pdf-workflow-revision", workflowDraft.workflowRev || "1")}
        </div>
        ${btn("pdf-register", "register")}
      </div>`
          : ""
      }
    </section>`;
  }

  function invalidatePdf() {
    pdfReview = undefined;
    pdfMessage = "";
    get("builder-pdf-review")?.remove();
    syncPdfActions();
    const status = get("builder-pdf-status");
    if (status) status.textContent = "";
  }

  function syncPdfActions() {
    for (const control of panel.querySelectorAll(
      '[data-builder="pdf-review"], [data-builder="pdf-preview"]',
    ))
      control.disabled = !pdf.fields.length;
  }

  async function performPdf(command) {
    if (["pdf-mode", "visual-mode", "browser-mode"].includes(command)) {
      if (editing) throw Error("unsavedMapping");
      await closeInspection();
      if (mode !== "browser")
        pdfDrafts.set(mode, { pdf, pdfControls, pdfName, source });
      const next = command.replace("-mode", "");
      if (next !== mode) {
        visual.reset();
        mode = next;
        if (mode !== "browser") {
          const saved = pdfDrafts.get(mode);
          ({ pdf, pdfControls, pdfName } = saved ?? {
            pdf: freshPdf(mode === "visual" ? 2 : 1),
            pdfControls: [],
            pdfName: "",
          });
          if (saved?.source !== source) pdf.fields = [];
        }
        invalidatePdf();
      }
      return;
    }
    if (command === "pdf-load") {
      const result = await api("builder-pdf-load", sourcePayload());
      visual.reset();
      if (pdf.template !== result.config.template) pdfName = "";
      pdf = result.config;
      pdfControls = result.controls;
      invalidatePdf();
      return;
    }
    if (command === "pdf-remove-font") {
      delete pdf.font;
      visual.clearSample();
      invalidatePdf();
      return;
    }
    if (command === "pdf-export") {
      download(
        pdf.id + "-" + pdf.revision + ".pdf-destination.json",
        pdfReview.config,
      );
      return;
    }
    const payload = { ...sourcePayload(), config: pdf };
    if (command === "pdf-preview") {
      visual.preview(
        await pdfBytes("pdf-visual-preview", {
          ...payload,
          sample: sampleText,
        }),
      );
      return;
    }
    if (command === "pdf-review") {
      pdfReview = await api("builder-pdf-validate", payload);
      pdfMessage = "pdfValidated";
      return;
    }
    if (command === "pdf-register") {
      const result = await api("builder-pdf-register", {
        ...payload,
        id: source.workflow ?? get("builder-pdf-workflow-id").value.trim(),
        revision: get("builder-pdf-workflow-revision").value.trim(),
        title: pdf.name,
      });
      pdfReview = undefined;
      pdfMessage = "pdfRegistered";
      registered = result.registered;
      definitions = (await updated()) ?? definitions;
    }
  }

  function render() {
    if (panel.hidden) return;
    const active =
      panel.contains(document.activeElement) && document.activeElement;
    const advanced = get("builder-advanced")?.open;
    savePage();
    const disclosures = [
      "page-settings",
      "manage",
      "continuation",
      "transition-settings",
      "prepare-next",
    ].filter((key) => get("builder-" + key)?.open);
    const open = (key) => (disclosures.includes(key) ? "open" : "");
    const registration = get("builder-registration")?.open;
    const workflow = definitions.find(
      ({ id, revision }) =>
        id === source?.workflow && revision === source?.workflowRevision,
    );
    const heading = `<div class="section-heading"><h2 id="builder-heading" tabindex="-1">${t("builder")}</h2><div class="actions">${fromStudio ? btn("studio-return", "studioReturn") : ""}${btn("close", "close")}</div></div>
      <div class="actions" aria-label="${t("destinationType")}">${btn("browser-mode", "browserMode", "", mode === "browser")}${btn("pdf-mode", "pdfMode", "", mode === "pdf")}${btn("visual-mode", "visualPdfMode", "", mode === "visual")}</div>`;
    const sourceChoice = `<div class="builder-grid"><label>${t(source ? "replaceForm" : "source")}<input id="builder-form" type="file" accept=".vft,.vf,.veraflow"></label>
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
      </div>`;
    const sourceMarkup = `${fromStudio ? "" : sourceChoice}<p id="builder-source-status" class="record-value">${
      source
        ? `<strong>${t(formName ? "loadedForm" : "loadedWorkflow")}</strong> · ${esc(formName ?? (workflow?.title ?? source.workflow) + " · " + source.workflowRevision)}<br>${t("formCount")} · ${fields.length}`
        : t("chooseSource")
    }</p>
      `;
    if (mode !== "browser") {
      panel.innerHTML =
        heading +
        '<div class="builder-destination">' +
        sourceMarkup +
        "</div>" +
        pdfWorkspace(workflow);
      syncPdfActions();
      visual.mount(panel);
      return;
    }
    panel.innerHTML =
      heading +
      `<div class="builder-destination">
      <div class="builder-grid">${input("name", config.name)}
      <div><strong>${t("revision")}</strong> <span id="builder-revision-label">${esc(config.revision)}</span><br><small>${t(saved ? "draft" : "unsaved")}</small></div></div>
      ${sourceMarkup}
      ${workflow?.destination && workflow.destination.kind !== "pdf" ? btn("pinned", "openPinned") : ""}
      <details id="builder-advanced" ${advanced ? "open" : ""}><summary>${t("advanced")}</summary>
        <div class="builder-grid">${input("id", config.id)}${input("revision", config.revision)}${input("fieldMs", config.timeouts.fieldMs, 'type="number" min="100" max="10000"')}${input("runMs", config.timeouts.runMs, 'type="number" min="100" max="120000"')}</div>
        <label>${t("import")}<input id="builder-import" type="file" accept=".json,.json5"></label>
        <label>${t("raw")}<textarea id="builder-raw" rows="9" spellcheck="false">${esc(rawDraft ?? JSON.stringify(draftConfig(), null, 2))}</textarea></label>
        <p id="builder-raw-pending" class="muted" ${rawDraft === undefined ? "hidden" : ""}>${t("rawPending")}</p>
        <div class="actions">${btn("raw", "applyRaw")}${btn("revision", "newRevision")}${btn("reset", "reset")}</div>
      </details></div>
      <div class="builder-workspace${pages ? " builder-workspace-paged" : ""}">
      ${pages ? pageNavigation() : ""}
      <section class="builder-active-page" aria-labelledby="builder-page-heading">
      <div class="section-heading"><h3 id="builder-page-heading" tabindex="-1">${pages ? `${pageIndex + 1} / ${pages.length} · <span data-page-title="${pageIndex}">${esc(namedPage(pageIndex))}</span>` : t("onePage")}</h3>
      <div class="actions"><small>${t(session ? "inspectionOpen" : "inspectionClosedStatus")}</small>${pages ? btn("validate-page", "pageValidate") : ""}</div></div>
      ${pages ? '<p id="builder-status" role="status" tabindex="-1"></p><ul id="builder-issues" aria-live="polite"></ul>' : ""}
      <div class="builder-grid">${pages ? input("pageName", pages[pageIndex].name) : ""}${input("url", config.url, 'type="url" maxlength="2048"')}</div>
      <details id="builder-page-settings" ${open("page-settings")}><summary>${t("pageSettings")}</summary>
      <div class="builder-grid">${pages ? input("pageId", pages[pageIndex].id) + input("pageMs", pages[pageIndex].timeoutMs, 'type="number" min="100" max="120000"') : ""}
      ${input("title", config.identity.title)}${input("marker", config.identity.selector)}${input("ready", config.ready)}
      ${snapshot?.markers.length ? `<label>${t("suggested")}<select id="builder-suggested">${option("", t("chooseMarker"))}${snapshot.markers.map(({ selector, tag }) => option(selector, tag + " · " + selector, selector === config.identity.selector)).join("")}</select></label>` : ""}
      </div><p class="muted">${t("markerHelp")}</p></details>
      <p class="muted">${t(session && manual ? "manualHelp" : session ? "clickControl" : "consent")}</p>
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
      ${
        snapshot || capturedDiscovery
          ? `<div class="builder-discovery-export">
        <div class="actions">
          ${snapshot && (capturedDiscovery?.pages.length ?? 0) < 8 ? btn("capture-discovery", "captureDiscovery") : ""}
          ${btn("copy-discovery", "copyDiscovery")}${btn("download-discovery", "downloadDiscovery")}
          ${capturedDiscovery ? btn("clear-discovery", "clearDiscovery") : ""}
        </div>
        <p class="muted">${t(capturedDiscovery ? "capturedDiscovery" : "discoveryHelp")}${capturedDiscovery ? " · " + capturedDiscovery.pages.length : ""}</p>
        <p id="builder-discovery-feedback" role="status">${discoveryNotice ? t(discoveryNotice) : ""}</p>
      </div>`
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
      ${continuation(open("continuation"), open("prepare-next"), open("transition-settings"))}
      ${!pages ? pageNavigation() : ""}
      ${pages ? "" : '<p id="builder-status" role="status" tabindex="-1"></p><ul id="builder-issues" aria-live="polite"></ul>'}
      ${registered && message === "registered" ? btn("definition", "viewDefinition") : ""}
      ${warnings?.required.length ? `<p>${t("requiredUnmapped")} · ${esc(warnings.required.join(", "))}</p>` : ""}
      ${warnings?.native.length ? `<p>${t("nativeUnmapped")} · ${esc(warnings.native.join(", "))}</p>` : ""}
      <div class="actions">${pages ? "" : btn("validate", "validate")}${!session && ["inspectionClosed", "inspectionTimedOut", "destinationNavigation"].includes(message) ? btn("open", "reopen") : ""}${validated ? btn("export", "export") : ""}</div>
      ${
        pages && reviewing
          ? `<section id="builder-review-summary" tabindex="-1" aria-label="${t("reviewTitle")}"><h3>${t("reviewTitle")}</h3><ol>
         ${pages
           .map(
             (
               step,
               index,
             ) => `<li><strong>${esc(namedPage(index))}</strong> · ${t(hasLiveCheck(step, index) ? "checkedPage" : "needsCheck")} · ${t("pageMappings")} ${step.fields.length}
          <p class="record-value">${esc(step.url)} · ${esc(step.identity.title)} · ${esc(step.identity.selector)}</p>
          <p>${index + 1 < pages.length ? esc(step.transition.locator.value || t("chooseAndApprove")) : t("finalPage")}</p>
          <p>${step.fields.map((row) => esc(fieldLabel(row.fieldId))).join(", ")}</p>
          ${
            hasLiveCheck(step, index) &&
            pageWarnings.get(step.id)?.required?.length
              ? `<p>${t("requiredUnmapped")} · ${esc(pageWarnings.get(step.id).required.join(", "))}</p>`
              : ""
          }</li>`,
           )
           .join("")}
        </ol></section>`
          : ""
      }
      ${
        validated
          ? `<p class="record-value">${t("fingerprint")} · <code>${esc(validated.fingerprint)}</code></p>
        <details id="builder-registration" ${registration ? "open" : ""}><summary>${t("register")}</summary><p>${t("registerHelp")}</p>
        <div class="builder-grid">${source?.workflow ? "" : input("workflowId", workflowDraft.workflowId || config.id) + input("workflowTitle", workflowDraft.workflowTitle || config.name)}
        ${input("workflowRev", workflowDraft.workflowRev)}</div><div class="actions">${btn("register", "register")}</div></details>`
          : ""
      }</section></div>`;
    for (const key of disclosures) {
      const detail = get("builder-" + key);
      if (detail) detail.open = true;
    }
    status();
    updatePageFeedback();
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
    inspectionUrl = result.url;
    selected = result.selected || undefined;
    selectionVersion++;
    if (!config.identity.title) config.identity.title = result.title;
    if (!config.name) config.name = result.title;
    if (!config.id)
      config.id = "destination-" + crypto.randomUUID().slice(0, 8);
    if (pages && !pages[pageIndex].name) pages[pageIndex].name = result.title;
    if (!config.identity.selector)
      config.identity.selector = result.markers[0]?.selector ?? "";
    edit();
  }
  async function closeInspection() {
    const id = session;
    session = snapshot = selected = undefined;
    inspectionUrl = "";
    manual = false;
    if (id) await api("builder-close", { session: id });
  }
  async function replaceConfig(next) {
    await closeInspection();
    loadConfig(next);
    localChecks.clear();
    pageWarnings.clear();
    baseline = structuredClone(next);
    editing = rawDraft = undefined;
    edit();
  }
  const confirmReplace = () =>
    !(config.fields.length || rawDraft !== undefined) ||
    window.confirm(t("replaceConfirm"));
  async function validate(command) {
    if (editing) throw Error("unsavedMapping");
    const order =
      command === "review" || command === "register"
        ? []
        : config.fields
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
    const draft = draftConfig();
    const page = pages?.[pageIndex];
    const next = pages?.[pageIndex + 1];
    if (command === "review") {
      reviewing = true;
      issues = pages.flatMap((step, index) => {
        const issue = pageIssue(step, pages[index + 1]);
        return issue ? [{ code: issue, page: step.id }] : [];
      });
      if (issues.length) {
        message = "";
        return;
      }
    }
    if (command === "validate-page") {
      const problem = pageIssue(page, next);
      if (problem || !session || inspectionUrl !== page.url) {
        message = "";
        issues = [
          { code: problem || "inspectionCurrentIdentity", page: page.id },
        ];
        return;
      }
    }
    const payload = {
      ...sourcePayload(),
      session,
      config: command === "validate-page" ? config : draft,
      ...(command === "validate-page" ? { page, next } : {}),
      baseline,
      pageId: pages?.[pageIndex].id,
    };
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
    if (result.pageChecks) {
      localChecks.clear();
      pageWarnings.clear();
      for (const { page: id, warnings } of result.pageChecks) {
        const index = pages.findIndex(({ id: candidate }) => candidate === id);
        if (index < 0) continue;
        localChecks.set(id, checkKey(pages[index], pages[index + 1]));
        pageWarnings.set(id, warnings);
      }
    }
    if (command === "validate-page") {
      if (result.pageValidated) {
        localChecks.set(page.id, checkKey(page, next));
        pageWarnings.set(page.id, result.warnings);
      } else {
        localChecks.delete(page.id);
        pageWarnings.delete(page.id);
      }
      message = result.pageValidated ? "checkedPage" : "";
      return;
    }
    message = result.registered
      ? "registered"
      : validated
        ? pages
          ? "sequenceValid"
          : "valid"
        : "";
    if (result.registered) {
      message = "registered";
      registered = result.registered;
      definitions = (await updated()) ?? definitions;
    }
  }
  const blankTransition = (step) => ({
    locator: { by: "css", value: "" },
    timeoutMs: Math.min(5000, step.timeoutMs),
  });
  async function reorganize(operation) {
    if (editing) throw Error("unsavedMapping");
    if (!pages || pages.length < 2) return;
    savePage();
    const current = pages[pageIndex];
    if (
      operation === "remove-page" &&
      !window.confirm(namedPage(pageIndex) + "\n\n" + t("removePageConfirm"))
    )
      return;
    const successors = new Map(
      pages.map((step, index) => [step, pages[index + 1]]),
    );
    await closeInspection();
    if (operation === "remove-page") pages.splice(pageIndex, 1);
    else {
      const swap = pageIndex + (operation === "page-earlier" ? -1 : 1);
      if (!pages[swap]) return;
      [pages[pageIndex], pages[swap]] = [pages[swap], current];
    }
    for (const [index, step] of pages.entries()) {
      const next = pages[index + 1];
      if (!next) delete step.transition;
      else {
        step.transition ??= blankTransition(step);
        if (successors.get(step) !== next) delete step.transition.approved;
      }
    }
    const index = pages.includes(current)
      ? pages.indexOf(current)
      : Math.min(pageIndex, pages.length - 1);
    loadPage(index);
    if (pages.length === 1) loadConfig(config);
    edit();
    message = operation === "remove-page" ? "pageRemoved" : "changedOrder";
  }
  async function perform(cmd, value) {
    if (
      cmd.startsWith("pdf-") ||
      cmd === "browser-mode" ||
      cmd === "visual-mode"
    )
      return performPdf(cmd);
    const index = Number(value);
    switch (cmd) {
      case "definition":
        if (registered) {
          await closeInspection();
          visual.reset();
          panel.hidden = true;
          await openDefinition?.(registered);
        }
        return;
      case "studio-return": {
        const revision = registered ?? {
          id: fromStudio.workflow,
          revision: fromStudio.workflowRevision,
        };
        await closeInspection();
        visual.reset();
        panel.hidden = true;
        await studioReturn(revision);
        return;
      }
      case "close":
        visual.reset();
        await closeInspection();
        panel.hidden = true;
        document.querySelector('[data-action="destination-builder"]')?.focus();
        return;
      case "add-page": {
        if (editing) throw Error("unsavedMapping");
        if (pages?.length >= 8) return;
        if (!pages) {
          pages = [
            {
              id: "page-1",
              name: config.identity.title || "1",
              timeoutMs: config.timeouts.runMs,
              url: config.url,
              identity: config.identity,
              fields: config.fields,
              ...(config.ready ? { ready: config.ready } : {}),
            },
          ];
          pageIndex = 0;
        }
        savePage();
        const last = pages.at(-1);
        last.transition = blankTransition(last);
        let number = pages.length + 1;
        while (pages.some(({ id }) => id === "page-" + number)) number++;
        pages.push({
          id: "page-" + number,
          name: "",
          url: "",
          identity: { title: "", selector: "" },
          fields: [],
          timeoutMs: config.timeouts.runMs,
        });
        edit();
        transitionHint = pages[pageIndex + 1] ? "chooseAndApprove" : "";
        return;
      }
      case "remove-page":
      case "page-earlier":
      case "page-later":
        return reorganize(cmd);
      case "inspect-direct": {
        if (editing) throw Error("unsavedMapping");
        const next = pages?.[pageIndex + 1];
        if (!pageUrl(next?.url) || next.url === config.url)
          throw Error("inspectionNextUrl");
        if (!window.confirm(t("consent"))) return;
        savePage();
        await closeInspection();
        loadPage(pageIndex + 1);
        opened(await api("builder-open", { url: config.url, approved: true }));
        return;
      }
      case "page":
        if (!pages?.[index] || index === pageIndex) return;
        if (editing) throw Error("unsavedMapping");
        savePage();
        await closeInspection();
        editing = undefined;
        loadPage(index);
        edit();
        return;
      case "inspect-next": {
        const current = pages?.[pageIndex];
        const next = pages?.[pageIndex + 1];
        if (editing) throw Error("unsavedMapping");
        const problem = transitionProblem();
        if (problem) {
          transitionHint = problem;
          return;
        }
        if (!current?.transition?.approved || !next)
          throw Error("inspectionApprovalRequired");
        if (!window.confirm(t("inspectConsent"))) return;
        savePage();
        const result = await api("builder-transition", {
          session,
          approved: true,
          current,
          next,
          locator: current.transition.locator,
        });
        editing = undefined;
        loadPage(pageIndex + 1);
        opened(result);
        return;
      }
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
      case "capture-discovery": {
        if ((capturedDiscovery?.pages.length ?? 0) >= 8) return;
        opened(await api("builder-refresh", { session }));
        const { discovery } = snapshot;
        capturedDiscovery = {
          ...discovery,
          pages: [...(capturedDiscovery?.pages ?? []), discovery.pages[0]],
        };
        discoveryNotice = "";
        return;
      }
      case "clear-discovery":
        capturedDiscovery = undefined;
        discoveryNotice = "";
        return;
      case "copy-discovery": {
        const report = capturedDiscovery ?? snapshot?.discovery;
        if (!report) return;
        try {
          await navigator.clipboard.writeText(
            JSON.stringify(report, null, 2) + "\n",
          );
          discoveryNotice = "discoveryCopied";
        } catch {
          discoveryNotice = "discoveryCopyFailed";
        }
        return;
      }
      case "download-discovery": {
        const report = capturedDiscovery ?? snapshot?.discovery;
        if (!report) return;
        download("veraflow-destination-discovery.json", report);
        discoveryNotice = "discoveryDownloaded";
        return;
      }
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
        if (config.url !== inspectionUrl)
          throw Error("inspectionCurrentIdentity");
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
        if (editing.control && config.url !== inspectionUrl)
          throw Error("inspectionCurrentIdentity");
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
        if (row.when) {
          const prior = config.fields.slice(0, index ?? config.fields.length);
          if (
            !prior.some(
              ({ fieldId, when, optional }) =>
                fieldId === row.when.fieldId && !when && !optional,
            )
          )
            throw Error("conditionOrder");
          const options = native(row.when.fieldId)?.options ?? [];
          if (
            !row.when.equals.trim() ||
            (options.length &&
              !options.some(({ id }) => id === row.when.equals))
          )
            throw Error("conditionMissing");
        }
        if (row.dynamic && (index ?? config.fields.length) === 0)
          throw Error("dynamicNeedsEarlier");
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
        loadConfig(result.config);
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
          loadConfig(fresh());
          baseline = editing = rawDraft = undefined;
          edit();
        }
        return;
      case "validate":
      case "validate-page":
      case "review":
        return validate(cmd);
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
  async function act(callback, command = "") {
    const mappingAction = command === "save-map";
    if (busy) return;
    busy = true;
    panel.setAttribute("aria-busy", "true");
    for (const control of panel.querySelectorAll(
      "button[data-builder], input, select, textarea",
    ))
      control.disabled = true;
    try {
      await callback();
    } catch (error) {
      const code = error.message;
      if (mode !== "browser") pdfMessage = code;
      if (mappingAction && editing) editing.feedback = t(code);
      else message = code;
      if (command === "inspect-next" || command === "inspect-direct")
        transitionHint = code;
      if (code === "selectionChanged") {
        selected = (
          await api("builder-selection", { session }).catch(() => ({}))
        ).selected;
      }
      if (
        [
          "inspectionClosed",
          "inspectionAccessDenied",
          "inspectionTimedOut",
          "destinationNavigation",
          "destinationTransitionUnavailable",
          "destinationTransitionTimedOut",
          "destinationPageChanged",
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
    void act(() => perform(builder, index), builder).then(() => {
      if (
        [
          "page",
          "page-earlier",
          "page-later",
          "remove-page",
          "inspect-direct",
          "inspect-next",
        ].includes(builder) &&
        !editing
      )
        (transitionHint && ["inspect-direct", "inspect-next"].includes(builder)
          ? get("builder-transition-hint")
          : get("builder-page-heading")
        )?.focus();
      if (["map", "edit"].includes(builder) && editing)
        get("builder-field")?.focus();
      if (builder === "review")
        (get("builder-review-summary") || get("builder-status"))?.focus();
      if (builder === "save-map" && editing?.feedback)
        get("builder-mapping-feedback")?.focus();
    });
  });
  panel.addEventListener("input", (event) => {
    if (mode !== "browser") {
      const key = event.target.id.replace("builder-pdf-", "");
      if (["name", "id", "revision"].includes(key)) {
        pdf[key] = event.target.value.trim();
        invalidatePdf();
      }
      return;
    }
    if (event.target.id === "builder-pageName" && pages) {
      pages[pageIndex].name = event.target.value.trim();
      updatePageFeedback();
      return;
    }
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
            pdf.fields = [];
            invalidatePdf();
            source = formName = undefined;
            fields = [];
            localChecks.clear();
            pageWarnings.clear();
            edit();
          }
          return;
        }
        const payload = chosen
          ? { workflow: chosen.id, workflowRevision: chosen.revision }
          : { form: await fileText(file, 4 * 1048576) };
        const result = await api("builder-fields", payload);
        if (JSON.stringify(source) !== JSON.stringify(payload)) {
          localChecks.clear();
          pageWarnings.clear();
        }
        if (JSON.stringify(source) !== JSON.stringify(payload)) {
          pdf.fields = [];
          invalidatePdf();
        }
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
    if (mode !== "browser") {
      if (
        ["pdf-template", "pdf-font", "pdf-import", "pdf-sample"].includes(id) &&
        target.files[0]
      ) {
        const file = target.files[0];
        void act(async () => {
          if (id === "pdf-sample") {
            sampleText = await fileText(file);
            sampleName = file.name;
            visual.clearSample();
            return;
          }
          if (id === "pdf-import") {
            if (pdf.fields.length && !window.confirm(t("replaceConfirm")))
              return;
            const result = await api("builder-pdf-import", {
              source: await fileText(file),
            });
            if (result.config.version !== pdf.version)
              throw Error("visualAssetType");
            visual.reset();
            if (pdf.template !== result.config.template) pdfName = "";
            pdf = result.config;
            pdfControls = result.controls;
          } else if (id === "pdf-font") {
            ({ font: pdf.font } = await api("builder-pdf-font", {
              data: await pdfFile(file),
            }));
            visual.clearSample();
          } else {
            const { controls, template } = await api("builder-pdf-upload", {
              data: await pdfFile(file),
              visual: mode === "visual",
            });
            if (pdf.template !== template) {
              pdf.fields = [];
              visual.reset();
            }
            pdfControls = controls;
            pdf.template = template;
            pdfName = file.name;
            if (!pdf.name) pdf.name = file.name.replace(/\.pdf$/i, "");
          }
          invalidatePdf();
        });
      } else if (target.dataset.pdfTarget !== undefined) {
        const control = pdfControls[Number(target.dataset.pdfTarget)];
        pdf.fields = pdf.fields.filter(({ target }) => target !== control.name);
        const field = native(target.value);
        if (field) {
          const row = { fieldId: field.id, target: control.name };
          if (control.choices)
            row.choices = Object.fromEntries(
              field.options.flatMap((entry) => {
                const choice = suggestPdfChoice(entry, control.choices);
                return choice === undefined ? [] : [[entry.id, choice]];
              }),
            );
          pdf.fields.push(row);
        }
        invalidatePdf();
        render();
        panel
          .querySelector(`[data-pdf-target="${target.dataset.pdfTarget}"]`)
          ?.focus();
      } else if (target.dataset.pdfChoice !== undefined) {
        const { name } = pdfControls[Number(target.dataset.pdfChoice)];
        const row = pdf.fields.find(({ target }) => target === name);
        const key = native(row.fieldId).options[
          Number(target.dataset.nativeChoice)
        ].id;
        if (target.value)
          Object.defineProperty(row.choices, key, {
            value: target.value,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        else delete row.choices[key];
        invalidatePdf();
      }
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
    const step = pages?.[pageIndex];
    if (
      step &&
      [
        "pageId",
        "pageName",
        "pageMs",
        "transitionSelector",
        "transitionChoice",
        "transitionMs",
        "transitionApproved",
        "nextUrl",
        "nextTitle",
        "nextMarker",
      ].includes(id)
    ) {
      if (id.startsWith("next")) {
        const next = pages[pageIndex + 1];
        if (id === "nextUrl") {
          if (next.url !== target.value.trim()) delete step.transition.approved;
          next.url = target.value.trim();
          get("builder-transitionApproved").checked = Boolean(
            step.transition.approved,
          );
        } else if (id === "nextTitle")
          next.identity.title = target.value.trim();
        else next.identity.selector = target.value.trim();
      } else if (id === "pageId") step.id = target.value.trim();
      else if (id === "pageName") step.name = target.value.trim();
      else if (id === "pageMs") step.timeoutMs = Number(target.value);
      else if (id === "transitionMs")
        step.transition.timeoutMs = Number(target.value);
      else if (id === "transitionApproved") {
        if (target.checked) step.transition.approved = true;
        else delete step.transition.approved;
      } else {
        step.transition.locator.value = target.value.trim();
        delete step.transition.approved;
        get("builder-transitionApproved").checked = false;
        get("builder-transitionSelector").value = step.transition.locator.value;
      }
    } else if (["name", "id", "revision", "url"].includes(id))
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
    if (
      step &&
      ["url", "title", "marker", "suggested"].includes(id) &&
      pages[pageIndex - 1]?.transition
    )
      delete pages[pageIndex - 1].transition.approved;
    edit();
    updatePageFeedback();
    if (id === "revision")
      get("builder-revision-label").textContent = config.revision;
    // Redraw only controls whose values depend on this choice. Preserve click
    // targets when a text input commits its value on blur.
    if (rawDraft === undefined)
      get("builder-raw").value = JSON.stringify(draftConfig(), null, 2);
    get("builder-registration")?.remove();
    get("builder-review-summary")?.remove();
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
    async show(items, selection) {
      if (selection) {
        if (
          (pdf.fields.length ||
            [...pdfDrafts.values()].some(({ pdf }) => pdf.fields.length)) &&
          !window.confirm(t("replaceConfirm"))
        )
          return false;
        if (!confirmReplace()) return false;
        const result = await api("builder-fields", selection);
        await closeInspection();
        loadConfig(fresh());
        capturedDiscovery = undefined;
        discoveryNotice = "";
        baseline = rawDraft = editing = registered = formName = undefined;
        pdfDrafts.clear();
        pdf = freshPdf(1);
        pdfControls = [];
        pdfName = "";
        mode = "browser";
        visual.reset();
        invalidatePdf();
        source = selection;
        fields = result.fields;
        workflowDraft.workflowRev = nextRevision(selection.workflowRevision);
        edit();
      }
      fromStudio = selection;
      definitions = items;
      panel.hidden = false;
      render();
      get("builder-heading").focus();
      panel.scrollIntoView({ block: "start" });
      return true;
    },
    render,
  };
}
