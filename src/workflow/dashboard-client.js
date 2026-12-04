import { workflowStudio } from "/studio.js";

import { destinationBuilder } from "/destination-builder.js";

const labels = {
  studio: ["Workflow Studio", "工作流工作室"],
  studioEdit: ["Open in Studio", "在工作室打开"],
  studioWorking: ["Download form for review", "下载表单以复核"],
  destinationBuilder: ["Destination builder", "目标配置向导"],
  inspectionAccessDenied: [
    "The destination refused or limited access. Discovery stopped.",
    "目标网站拒绝或限制了访问，检查已停止。",
  ],
  inspectionClosed: [
    "The inspection browser is closed. Reopen it to continue.",
    "检查浏览器已关闭。请重新打开以继续。",
  ],
  inspectionApprovalRequired: [
    "Confirm that you approve this inspection or manual interaction.",
    "请确认允许此次检查或手动操作。",
  ],
  inspectionInvalidUrl: [
    "Enter a canonical HTTPS URL or an HTTP URL on 127.0.0.1, without a query or fragment.",
    "请输入规范的 HTTPS 网址或 127.0.0.1 HTTP 网址，且不要包含查询参数或片段。",
  ],
  inspectionNavigationFailed: [
    "The inspection page could not be loaded. Check its address and availability, then reopen the inspection browser.",
    "无法加载检查页面。请确认地址正确且页面可访问，然后重新打开检查浏览器。",
  ],
  inspectionInitializationFailed: [
    "The inspection tools could not start in Chromium. Reopen the inspection browser. If it fails again, check the worker’s terminal for the diagnostic code.",
    "无法在 Chromium 中启动检查工具。请重新打开检查浏览器。如再次失败，请查看工作流进程所在终端中的诊断代码。",
  ],
  inspectionDiscoveryFailed: [
    "The inspection tools could not read the page controls. Refresh the control list if the browser is open, or reopen the inspection browser.",
    "检查工具无法读取页面控件。若浏览器仍打开，请刷新控件列表，否则请重新打开检查浏览器。",
  ],
  inspectionTimedOut: [
    "The inspection page stopped responding. Reopen the inspection browser to retry.",
    "检查页面停止响应。请重新打开检查浏览器后重试。",
  ],
  inspectionLocator: [
    "Reveal the control and check that the locator identifies exactly one supported control or radio group.",
    "请显示控件，并检查定位方式是否只匹配一个受支持控件或单选组。",
  ],
  inspectionDuplicateControl: [
    "Choose a different destination control. This target is also used by",
    "请选择其他目标控件。此控件也被以下字段使用",
  ],
  inspectionChoiceMapping: [
    "Choose an available destination option for this native value.",
    "请为此原生值选择可用的目标选项。",
  ],
  inspectionConditionValue: [
    "Choose a value available in the controlling native field.",
    "请选择控制字段中的有效原生值。",
  ],
  inspectionInvalidReady: [
    "Use a valid readiness selector.",
    "请输入有效的就绪选择器。",
  ],

  importAccepted: [
    "Response imported. Follow the next action on the instance, including any required verification.",
    "已导入答复。请按实例提示继续，包括所需的独立核验。",
  ],
  importDuplicate: [
    "This response was already received. No changes were applied.",
    "已收到此答复，此次未应用任何更改。",
  ],
  importConflict: [
    "Response imported with a conflict. Choose Review conflict on the instance.",
    "已导入答复，但存在冲突。请选择实例中的检查冲突。",
  ],
  responseRequestMismatch: [
    "This response belongs to a different questionnaire. Select the response for this request.",
    "此答复属于另一份问卷，请选择当前问卷的答复。",
  ],
  destinationFingerprint: [
    "Destination fingerprint (SHA-256)",
    "目标指纹（SHA-256）",
  ],
  destinationWorkflowRevision: ["Workflow revision", "工作流修订版"],
  destinationRevision: ["Destination revision", "目标修订版"],
  destinationScope: [
    "Authorization covers subsequent instances of this exact workflow revision and destination fingerprint. Execution policy and independent verification still apply. Changed destinations require separate authorization.",
    "授权适用于使用此工作流修订版和目标指纹的后续实例。仍须满足运行策略与独立核验要求。目标变更后须单独授权。",
  ],
  opField: ["Field", "字段"],
  opPlan: ["Planned action", "计划操作"],
  opAttempted: ["Attempted", "已尝试"],
  opApplied: ["Applied in browser", "已在浏览器应用"],
  opPlaced: ["Written to PDF", "已写入 PDF"],
  pdfInterruptedReview: [
    "Check the instance’s PDF file in the worker’s pdf-output folder before retrying. Existing outputs are retained.",
    "重试前，请在后台进程的 pdf-output 目录中检查此实例的 PDF。已有输出会保留。",
  ],
  pdfReady: ["PDF ready for review", "PDF 待复核"],
  opReadback: ["Readback", "读回"],
  opOutcome: ["Outcome", "结果"],
  opYes: ["Yes", "是"],
  opNo: ["No", "否"],
  readbackIncomplete: ["Readback incomplete", "读回未完成"],
  workflowDefinitionNotFound: [
    "The pinned workflow revision is missing. Restore the original definition before retrying.",
    "缺少固定的工作流修订版。请恢复原定义后重试。",
  ],
  destinationOp_fill: ["Populate", "填写"],
  destinationOp_clear: ["Clear if needed", "必要时清空"],
  destinationOp_skip: ["Skip and check empty", "跳过并确认无残留"],
  destinationOp_attempted: ["Attempted", "已尝试"],
  destinationOp_applied: ["Applied in browser", "已在浏览器应用"],
  destinationOp_checked: ["Read back", "已读回"],
  destinationOp_matched: ["Matched", "一致"],
  destinationOp_mismatched: ["Mismatch", "不一致"],
  destinationOp_failed: ["Failed", "失败"],
  destinationOp_uncertain: ["Uncertain", "结果不确定"],
  workflowAttemptStale: [
    "This attempt is no longer current.",
    "此运行记录已不再是当前记录。",
  ],
  destinationOperationLog: ["Field operations", "字段操作"],
  destinationAuthorized: ["Destination authorized", "已授权目标"],
  destinationAcknowledge: [
    "I authorize autofill and possible side effects for this exact workflow revision and destination fingerprint.",
    "我授权此工作流修订版及目标指纹的自动填写及其可能产生的副作用。",
  ],
  destinationSideEffects: [
    "Autofill can transmit or persist information when fields change, even without final submission.",
    "即使没有最终提交，更改字段时也可能传输或保存信息。",
  ],
  executionPages: ["Page progress", "页面进度"],
  pageNotStarted: ["Not started", "未开始"],
  page_started: ["Populating fields", "正在填写字段"],
  page_checked: ["Readback completed", "已完成读回"],
  page_verified: ["Next page verified", "下一页已确认"],
  transition_attempted: ["Transition attempted", "已尝试转页"],
  transition_uncertain: [
    "Transition uncertain. Check for an external draft before retrying.",
    "转页结果不确定。重试前请检查外部草稿。",
  ],
  transition_verified: ["Transition verified", "转页已验证"],
  intermediateEffects: [
    "You also authorize the intermediate actions below. They may save a draft or transmit information. Final submission requires your review.",
    "您同时授权以下中间操作。它们可能保存草稿或传输信息。最终提交仍需人工复核。",
  ],
  destinationTransitionUnavailable: [
    "Check the intermediate control. It must be visible, enabled, and an approved link or non-submit button.",
    "请检查中间操作控件。它必须可见、可用，且是已批准的链接或非提交按钮。",
  ],
  destinationTransitionTimedOut: [
    "The expected next page did not appear. Check the destination for saved information before retrying.",
    "预期的下一页未出现。重试前请检查目标是否已保存信息。",
  ],
  destinationRevoke: ["Revoke destination authorization", "撤销目标授权"],
  destinationAuthorize: ["Authorize destination", "授权目标"],
  destinationInspect: ["Inspect destination", "查看目标配置"],
  destinationFile: [
    "Optional pinned destination file",
    "可选的固定目标配置文件",
  ],
  destinationTimedOut: [
    "The destination did not finish in the allowed time.",
    "目标未在限定时间内完成。",
  ],
  destinationMappingMissing: [
    "A record value has no compatible destination mapping.",
    "记录值缺少兼容的目标映射。",
  ],
  destinationStaleValue: [
    "An inapplicable control still holds a value. Review it before continuing.",
    "不适用的控件仍有残留值。请先复核。",
  ],
  destinationControlIncompatible: [
    "Check that the destination control is visible, editable, and supports the configured action and value.",
    "请确认目标控件可见、可编辑且支持配置的操作和值。",
  ],
  destinationLocatorAmbiguous: [
    "A destination mapping matched multiple controls.",
    "目标映射匹配到多个控件。",
  ],
  destinationLocatorMissing: [
    "A destination control did not appear.",
    "目标控件未出现。",
  ],
  destinationNavigation: [
    "The page attempted unexpected navigation. Review before retrying.",
    "页面尝试意外跳转。重试前请复核。",
  ],
  destinationAuthorizationRequired: [
    "Authorize this destination for this workflow revision before autofill.",
    "自动填写前请授权此工作流修订版使用该目标。",
  ],
  destinationRevisionExists: [
    "Use a new destination revision for changed configuration.",
    "配置变更后请使用新的目标修订版。",
  ],
  destinationPinMismatch: [
    "The destination does not match its pinned revision and fingerprint.",
    "目标与固定的修订版和指纹不符。",
  ],
  destinationFileRequired: [
    "Choose the pinned destination file.",
    "请选择固定的目标配置文件。",
  ],
  invalidDestination: [
    "The destination configuration is invalid.",
    "目标配置无效。",
  ],
  providerInvalidAnswer: [
    "A Google Forms answer failed native validation. Review and correct the response.",
    "Google Forms 答复未通过核流校验。请复核并更正答复。",
  ],
  providerPermissionDenied: [
    "Check that the Forms API is enabled and this account manages the questionnaire.",
    "请确认已启用 Forms API，且当前账号管理此问卷。",
  ],
  providerUnavailable: [
    "Google Forms is temporarily unavailable. Check status before retrying a write.",
    "Google Forms 暂时不可用。重试写入前请检查状态。",
  ],
  providerKeyringUnavailable: [
    "Unlock the operating system credential store and try again.",
    "请解锁操作系统凭据存储后重试。",
  ],
  providerAlreadyConfigured: [
    "Remove the existing connection before configuring a replacement.",
    "配置新的连接前，请先移除现有连接。",
  ],
  providerInvalidCredentials: [
    "Choose the Google Desktop OAuth client JSON file.",
    "请选择 Google 桌面 OAuth 客户端 JSON 文件。",
  ],
  providerAuthRequired: [
    "Connect the Google account in your ordinary browser, then test the connection.",
    "请用常用浏览器连接 Google 账号，再测试连接。",
  ],
  providerConnectorUnavailable: [
    "Install dependencies in the sibling VeraFlow Integrations forms-rest directory.",
    "请在相邻的 VeraFlow Integrations forms-rest 目录安装依赖。",
  ],
  providerConnectorIncompatible: [
    "Use the Forms REST adapter from VeraFlow Integrations v0.2.0, then restart the worker.",
    "请使用 VeraFlow Integrations v0.2.0 的 Forms REST 适配器，再重启工作进程。",
  ],
  providerInvalidReply: [
    "The provider returned an unexpected result. Inspect the questionnaire before retrying.",
    "提供方返回了意外结果。请先检查问卷再重试。",
  ],
  providerOperationUncertain: [
    "Google did not confirm the result. Check questionnaire status before retrying.",
    "Google 未确认结果。请先检查问卷状态再重试。",
  ],
  providerFingerprintConflict: [
    "This request ID is registered with different questions. Inspect the original in the owner dashboard.",
    "此请求 ID 已用于不同的问题。请在所有者控制台检查原始问卷。",
  ],
  providerDraftChanged: [
    "The draft or its registered questions changed. Review the Google Forms editor.",
    "草稿或已登记的问题发生变化。请在 Google Forms 编辑器复核。",
  ],
  providerApprovalRequired: [
    "Confirm the questionnaire action explicitly.",
    "请明确确认问卷操作。",
  ],
  providerBusy: [
    "A provider operation is in progress. Try again shortly.",
    "提供方正在处理操作。请稍后重试。",
  ],
  providerQuota: [
    "Google Forms is rate-limiting requests. Polling will retry after a delay.",
    "Google Forms 限制了请求速率。后台进程将在稍后重试轮询。",
  ],
  providerFormMissing: [
    "The form is unavailable to the configured Google account.",
    "当前配置的 Google 账号无法访问该表单。",
  ],
  providerRequestRejected: [
    "The provider rejected this request. Review its questions or check the owner dashboard.",
    "提供方拒绝了请求。请检查问题或查看所有者控制台。",
  ],
  providerNotConfigured: [
    "Configure a Google Desktop OAuth client first.",
    "请先配置 Google 桌面 OAuth 客户端。",
  ],
  providerUnknownOperation: [
    "Choose a supported provider operation.",
    "请选择受支持的提供方操作。",
  ],
  providerRoundUnavailable: [
    "This request cannot use the integrated provider action.",
    "此请求无法执行集成的提供方操作。",
  ],
  providerConnectionChanged: [
    "This questionnaire belongs to its original provider connection.",
    "此问卷归属于原提供方连接。",
  ],
  providerInspectFirst: [
    "Check the questionnaire status before making another change.",
    "再次变更前，请先检查问卷状态。",
  ],
  providerSyncPending: [
    "VeraFlow is still accounting for the provider’s final responses.",
    "核流仍在核对提供方的最终答复。",
  ],
  providerWorkerKeyRequired: [
    "Set VERAFLOW_WORKER_KEY to the running worker’s access key.",
    "请将 VERAFLOW_WORKER_KEY 设为运行中后台进程的访问密钥。",
  ],
  providerWorkerUnavailable: [
    "Could not reach the local workflow worker.",
    "无法连接本机工作流后台进程。",
  ],
  googleConnection: ["Google Forms connection", "Google Forms 连接"],
  providerConfigure: ["Configure connection", "配置连接"],
  providerCredentials: [
    "Desktop OAuth client JSON file",
    "桌面 OAuth 客户端 JSON 文件",
  ],
  providerOpenGoogle: [
    "Continue to Google in your browser",
    "在浏览器中继续使用 Google",
  ],
  providerConnect: ["Connect Google account", "连接 Google 账号"],
  providerTest: ["Test connection", "测试连接"],
  providerDisconnect: ["Disconnect session", "断开当前会话"],
  providerForget: ["Remove configuration", "移除配置"],
  providerForgetHelp: [
    "Remove this local connection? Existing questionnaires remain linked to their original deployment.",
    "移除本地连接？已有问卷仍关联原部署。",
  ],
  providerDisconnected: ["Disconnected", "未连接"],
  providerUnchecked: [
    "Saved connection · not checked yet",
    "已保存连接 · 尚未检查",
  ],
  providerSignIn: [
    "Complete Google approval in your regular browser, then test the connection.",
    "请在常用浏览器中完成 Google 授权，再测试连接。",
  ],
  providerConnected: ["Connected", "已连接"],
  responseDirectory: ["Watched response directory", "监控的答复目录"],
  questionnaire: ["Questionnaires", "问卷"],
  questionnaireCreate: ["Create questionnaire", "创建问卷"],
  questionnaireResume: ["Resume draft creation", "继续创建草稿"],
  questionnaireInspect: ["Check questionnaire status", "检查问卷状态"],
  questionnaireDraft: ["Draft ready for review", "草稿待复核"],
  questionnaireReview: ["Review in Google Forms", "在 Google Forms 复核"],
  questionnairePublish: ["Publish questionnaire", "发布问卷"],
  questionnairePublishHelp: [
    "Review the questions and intended respondent access in Google Forms first.",
    "请先在 Google Forms 复核问题和预期答复者权限。",
  ],
  questionnairePublishConfirm: [
    "I reviewed the draft and authorize publishing with its current access settings.",
    "我已复核草稿，并授权按当前访问设置发布。",
  ],
  questionnaireRecover: ["Recover responses", "恢复答复"],
  questionnaireClose: ["Close questionnaire", "关闭问卷"],
  questionnaireCloseConfirm: [
    "I authorize stopping new responses and recovering submitted answers.",
    "我授权停止接收新答复并恢复已提交的答案。",
  ],
  questionnaireRetryConfirm: [
    "I checked the owner dashboard and confirm this request has no existing draft. Retry the same request ID.",
    "我已检查所有者控制台，确认此请求没有已有草稿。请用同一请求 ID 重试。",
  ],
  questionnairePrepared: ["Request prepared", "请求已准备"],
  questionnairePending: [
    "Check status before retrying this operation",
    "重试此操作前请先检查状态",
  ],
  questionnaireBuilding: ["Draft creation in progress", "草稿创建中"],
  questionnaireAwaiting: ["Published · awaiting response", "已发布 · 等待答复"],
  questionnaireReceived: ["Response received", "已收到答复"],
  questionnaireClosing: [
    "Closing · recovering responses",
    "正在关闭 · 恢复答复中",
  ],
  questionnaireClosed: ["Closed", "已关闭"],
  questionnaireUnavailable: ["Questionnaire unavailable", "问卷不可用"],
  questionnaireNeedsReview: ["Creation needs review", "创建需要复核"],
  questionnaireWorking: ["Waiting for Google…", "正在等待 Google…"],
  questionnaireCopyLink: ["Copy respondent link", "复制答复链接"],
  questionnaireCopied: ["Respondent link copied.", "已复制答复链接。"],
  questionnaireManual: ["Manual handoff", "手动交接"],
  historicalResponse: [
    "Unassociated response · kept in quarantine",
    "未关联的答复 · 保留在隔离区",
  ],

  operations: ["Worker and connections", "后台进程与连接"],
  administration: ["Advanced administration", "高级管理"],
  instanceActions: ["More actions", "更多操作"],
  manualExchange: [
    "Manual questionnaire and file exchange",
    "手动问卷与文件交换",
  ],
  providerAuthRequiredShort: ["Sign-in required", "需要登录"],
  providerTitle: ["Google Forms", "Google Forms"],
  dashboardWorker: ["Local worker", "本机后台进程"],
  onlineShort: ["Running", "运行中"],
  offlineShort: ["Unavailable", "不可用"],
  autofillControl: ["Global autofill", "全局自动填写"],
  enabled: ["Enabled", "已启用"],
  pausedWorkflow: [
    "Autofill paused for this workflow",
    "此工作流的自动填写已暂停",
  ],
  pausedGlobal: ["Autofill is stopped globally", "全局自动填写已停止"],
  questionnaireMissing: ["Questionnaire not created", "尚未创建问卷"],
  questionnaireAdditional: ["Create follow-up questionnaire", "创建后续问卷"],
  questionnaireOriginal: ["View original Google Form", "查看原始 Google 表单"],
  questionnaireActions: ["Questionnaire controls", "问卷操作"],
  questionnaireAttention: ["Questionnaire needs attention", "问卷需要处理"],
  inspectRecord: ["Inspect record", "查看记录"],
  inactiveFields: ["Fields outside the current path", "当前流程之外的字段"],
  inspectHelp: [
    "Read-only view of this record. Use an independent source to verify a field.",
    "此记录仅供查看。核验时请使用独立来源。",
  ],
  originalValue: ["Original value", "原始值"],
  collectedValue: ["Original collected value", "采集时的原始值"],
  provenance: ["Source and changes", "来源与变更"],
  provenanceSource: ["Source", "来源"],
  storedValue: ["Stored value", "存储值"],
  transformedValue: ["Transformed value", "转换后的值"],
  missingRequired: ["Required value missing", "缺少必填值"],
  missingOptional: ["Optional · no value", "选填 · 无值"],
  inapplicable: ["Does not apply", "不适用"],
  deferred: ["Depends on another answer", "取决于其他答复"],
  known: ["Valid", "有效"],
  invalid: ["Invalid", "无效"],
  nullValue: ["Explicitly cleared", "已明确清空"],
  emptyValue: ["Empty text", "空文本"],
  noValue: ["No value", "无值"],
  verified: ["Independently verified", "已独立核验"],
  verificationNotRequired: ["Verification not required", "无需核验"],
  verificationHelp: [
    "Use a separate reference. VeraFlow compares your entry with the saved value without showing it.",
    "请使用独立参考。核流会将输入与已保存的值比对，期间隐藏已保存的值。",
  ],
  verificationMatched: [
    "Value matched. Field verified.",
    "值一致，字段已核验。",
  ],
  verificationMismatch: [
    "Independent verification did not match.",
    "独立核验结果不一致。",
  ],
  source_manual: ["Entered in VeraFlow", "在核流中录入"],
  source_json: ["JSON import", "从 JSON 导入"],
  source_csv: ["CSV import", "从 CSV 导入"],
  source_mapped: ["Mapped from a source record", "来自来源记录的映射"],
  source_candidate: ["Extracted candidate", "提取的候选值"],
  source_capture: ["Captured", "已采集"],
  source_default: ["Form default", "表单默认值"],
  source_collection: ["Questionnaire response", "问卷答复"],
  source_transformation: ["Transformation", "转换"],
  valuesHelp: [
    "Enter values for the fields you want to change. Leave the others blank.",
    "填写需要更改的字段，其余留空。",
  ],
  valuesNoChange: ["Enter at least one value.", "请至少填写一个值。"],
  valuesAdvanced: ["Supply values as JSON", "以 JSON 补充字段值"],
  nextAction: ["Next", "下一步"],
  waitingHelp: [
    "Responses will appear here when received.",
    "收到答复后将在此处显示。",
  ],
  reviewExecution: ["Review execution status", "复核运行状态"],
  executionReviewHelp: [
    "Before retrying, inspect the previous destination and check whether information was saved or a draft was created. Retrying may repeat operations or cause duplicate side effects.",
    "重试前请检查上次的目标，确认是否已保存信息或创建草稿。重试可能重复操作或产生重复副作用。",
  ],
  executionResult: ["Latest autofill attempt", "最近一次自动填写"],
  executionChecked: ["Fields checked", "已检查字段"],
  executionMismatches: ["Readback mismatches", "读回不一致"],
  executionStartedAt: ["Started", "开始时间"],
  executionFinishedAt: ["Finished", "结束时间"],
  executionDuration: ["Duration", "耗时"],
  seconds: ["s", "秒"],
  milliseconds: ["ms", "毫秒"],
  pdfEvaluated: ["Placements evaluated", "已评估的放置项"],
  pdfPlacementPage: ["Page", "页码"],
  pdfConditionUnmet: ["Marks omitted by condition", "因条件未满足而省略的标记"],
  pdfWriteAttempts: ["Placement writes attempted", "尝试写入的放置项"],
  diagnosticJson: ["Diagnostic JSON", "诊断 JSON"],
  copyJson: ["Copy JSON", "复制 JSON"],
  jsonCopied: ["Diagnostic JSON copied.", "已复制诊断 JSON。"],
  jsonCopyManual: [
    "Clipboard access is unavailable. Copy the selected JSON manually.",
    "无法访问剪贴板。请手动复制选中的 JSON。",
  ],
  revisionLabel: ["Revision", "修订版"],
  workflowRevision: ["Workflow revision", "工作流修订版"],
  requestDownloaded: ["Questionnaire downloaded", "已下载问卷"],
  recordInputSyntax: [
    "Choose a JSON or JSON5 record containing field values. Check the file for syntax errors. To open a VeraFlow form, use Workflow Studio.",
    "请选择包含字段值的 JSON 或 JSON5 记录，并检查文件语法。若要打开核流表单，请使用工作流工作室。",
  ],
  sourceLine: ["Line", "行"],
  stageNotApplicable: ["Does not apply", "不适用"],
  recordUnknownField: [
    "This field is absent from the form. Check the imported record’s field names.",
    "表单中没有此字段。请检查导入记录的字段名称。",
  ],
  workflowUnknownField: [
    "Add this field to the form or correct its workflow mapping.",
    "请在表单中添加此字段，或更正其工作流映射。",
  ],
  previousExecution: [
    "Previous attempt · another run is queued",
    "上次运行 · 新一轮已排队",
  ],
  progress: ["Workflow progress", "工作流进度"],
  stageCollection: ["Collection", "信息收集"],
  stageTransformation: ["Transformation", "转换"],
  stageVerification: ["Verification", "核验"],
  stageAutofill: ["Autofill", "自动填写"],
  stageReview: ["Final review", "最终复核"],
  stageDone: ["Done", "已完成"],
  stageActive: ["In progress", "进行中"],
  stageBlocked: ["Blocked", "受阻"],
  stagePending: ["Pending", "待处理"],
  stageSkipped: ["Does not apply", "不适用"],
  stageUnneeded: ["No change needed", "无需更改"],
  stageUnknown: ["No result yet", "暂无结果"],
  created: ["Workflow instance created.", "已创建工作流实例。"],
  valuesSupplied: ["Information supplied.", "已补充信息。"],
  questionnairePreparedEvent: [
    "Questionnaire request prepared.",
    "已准备问卷请求。",
  ],
  questionnaireAssociated: ["Respondent link saved.", "已保存答复链接。"],
  responseApplied: ["Response received and applied.", "已收到并应用答复。"],
  transformed: ["Values transformed.", "已转换字段值。"],
  conflictingResponseEvent: ["Response conflict detected.", "发现答复冲突。"],
  conflictAccepted: ["Incoming answers accepted.", "已接受收到的答复。"],
  conflictKept: ["Existing values kept.", "已保留现有值。"],
  executionStarted: ["Destination autofill started.", "已开始自动填写目标。"],
  executionAutofilled: [
    "Destination autofill completed.",
    "已完成目标自动填写。",
  ],
  executionRetry: ["Autofill will retry.", "将重试自动填写。"],
  executionFailed: ["Autofill failed.", "自动填写失败。"],
  executionUncertain: ["Autofill result is uncertain.", "自动填写结果不确定。"],
  eventQueue: ["Autofill queued.", "已将自动填写加入队列。"],
  eventComplete: ["Final review marked complete.", "已标记最终复核完成。"],
  eventCancel: ["Instance cancelled.", "已取消实例。"],
  questionnaireClosedEvent: [
    "Questionnaire intake closed.",
    "问卷已停止接收。",
  ],
  recordedActivity: ["Workflow activity recorded.", "已记录工作流活动。"],
  responseKept: ["Response reviewed", "已复核答复"],
  openInstance: ["Go to instance", "前往实例"],
  closeDialog: ["Close", "关闭"],

  title: ["Workflows", "工作流"],
  definitions: ["Workflow definitions", "工作流定义"],
  instances: ["Workflow instances", "运行实例"],
  inbox: ["Response inbox and exceptions", "答复收件箱与异常"],
  connect: ["Connect", "连接"],
  access: ["Worker access key", "后台进程访问密钥"],
  unlock: [
    "Enter the access key printed by the local worker.",
    "请输入本机后台进程显示的访问密钥。",
  ],
  offline: [
    "The local worker is unavailable. Start it from a terminal and keep this computer awake.",
    "本机后台进程不可用。请在终端启动，并让电脑保持唤醒。",
  ],
  online: [
    "Worker running on this computer. Keep it awake to receive responses and autofill.",
    "后台进程正在本机运行。请保持电脑唤醒，以接收答复并自动填写。",
  ],
  stopped: [
    "Destination automation is stopped. Incoming responses are still processed.",
    "目标自动填写已停止。仍会处理收到的答复。",
  ],
  stop: ["Stop all autofill", "停止所有自动填写"],
  start: ["Enable autofill", "启用自动填写"],
  pause: ["Pause autofill", "暂停自动填写"],
  resume: ["Resume autofill", "继续自动填写"],
  paused: ["Paused", "已暂停"],
  add: ["Add definition", "添加定义"],
  workflow: ["Workflow JSON or JSON5", "工作流 JSON 或 JSON5"],
  form: ["Blank VeraFlow form", "空白核流表单"],
  create: ["New instance", "创建实例"],
  instanceCreated: ["Instance created.", "实例已创建。"],
  source: ["Optional source JSON or JSON5", "可选的来源 JSON 或 JSON5"],
  test: ["Test destination", "测试目标"],
  testPassed: [
    "The local destination passed its page check.",
    "本机目标页面已通过检查。",
  ],
  scan: ["Rescan inbox", "重新扫描收件箱"],
  import: ["Import response", "导入答复"],
  response: ["Response JSON file", "答复 JSON 文件"],
  request: ["Prepare questionnaire", "准备问卷"],
  download: ["Download request", "下载请求"],
  link: ["Add respondent link", "添加答复链接"],
  respondentUrl: ["Respondent URL", "答复者网址"],
  openLink: ["Open questionnaire", "打开问卷"],
  close: ["Close local request", "关闭本地请求"],
  closeHelp: [
    "Close the questionnaire in the owner dashboard and recover outstanding submissions first.",
    "请先在所有者控制台关闭问卷并找回尚未同步的答复。",
  ],
  googleFormsOwnerDashboard: [
    "Upload the request in the private Google Forms adapter dashboard. Publish the questionnaire there, then save the respondent link here.",
    "在私有 Google Forms 适配器控制台上传请求。在那里发布问卷，再将答复链接保存到此处。",
  ],
  offlineQuestionnaire: [
    "Open the request in VeraFlow Web to export an offline questionnaire.",
    "在核流网页版打开请求，导出离线问卷。",
  ],
  values: ["Supply values", "补充字段值"],
  valuesPrompt: [
    "Field values as a flat JSON object",
    "以平铺 JSON 对象填写字段值",
  ],
  verify: ["Verify field", "核验字段"],
  candidate: [
    "Enter the value from an independent source",
    "输入独立来源中的值",
  ],
  mismatch: [
    "The value did not match. The original was retained.",
    "值不一致。原值已保留。",
  ],
  conflict: ["Review conflict", "检查冲突"],
  accept: ["Use incoming answers", "使用收到的答复"],
  keep: ["Keep current values", "保留当前值"],
  decision: ["Decision", "处理方式"],
  incoming: ["Incoming answers", "收到的答复"],
  currentValue: ["Current value", "当前值"],
  details: ["Activity", "活动记录"],
  inspection: ["Export working form", "导出工作表单"],
  export: ["Export validated record", "导出已验证记录"],
  queue: ["Queue autofill", "加入自动填写队列"],
  retry: ["Retry autofill", "重试自动填写"],
  acknowledge: [
    "I checked for previous side effects and accept the risk of repeating them.",
    "我已检查上次运行可能产生的副作用，并接受重复产生副作用的风险。",
  ],
  invalidPdfDestination: [
    "Check the PDF destination name, revision and mappings.",
    "请检查 PDF 目标名称、修订版和映射。",
  ],
  pdfPageGeometry: [
    "The PDF has an unsupported page count or page geometry.",
    "该 PDF 的页数或页面几何设置不受支持。",
  ],
  pdfPlacementInvalid: [
    "Check the placement’s page, bounds, and text settings.",
    "请检查放置区域的页码、边界和文本设置。",
  ],
  pdfVisualNeedsFlat: [
    "This PDF contains interactive fields. Open it as a fillable PDF.",
    "此 PDF 包含交互式字段，请以可填写 PDF 打开。",
  ],
  pdfPreviewUnavailable: [
    "The PDF page preview could not be rendered.",
    "无法渲染该 PDF 页面预览。",
  ],
  pdfInvalid: [
    "The PDF could not be read as a supported document.",
    "无法读取该 PDF 文档。",
  ],
  pdfProtected: [
    "Password-protected or encrypted PDFs are unsupported.",
    "不支持受密码保护或加密的 PDF。",
  ],
  pdfSigned: [
    "Signed or certified PDFs are unsupported.",
    "不支持已签名或已认证的 PDF。",
  ],
  pdfXfa: [
    "XFA forms are unsupported. Choose a standard AcroForm.",
    "不支持 XFA 表单，请选择标准 AcroForm。",
  ],
  pdfNoForm: [
    "This PDF has no fillable AcroForm fields.",
    "该 PDF 没有可填写的 AcroForm 字段。",
  ],
  pdfNoSupportedFields: [
    "This PDF has no supported editable fields.",
    "该 PDF 没有受支持的可编辑字段。",
  ],
  pdfLimit: [
    "Choose a PDF or font within the 4 MiB upload limit.",
    "请选择不超过 4 MiB 的 PDF 或字体。",
  ],
  pdfAmbiguous: [
    "The PDF contains duplicate field names or inconsistent widgets.",
    "该 PDF 包含重复字段名称或不一致的控件。",
  ],
  pdfActiveContent: [
    "This PDF contains actions or external content. Choose a passive fillable copy.",
    "该 PDF 含有动作或外部内容，请选择无活动内容的可填写副本。",
  ],
  pdfTemplateChanged: [
    "The pinned PDF template or font is missing or its bytes have changed.",
    "固定的 PDF 模板或字体已丢失，或文件内容已更改。",
  ],
  pdfStorageFailed: [
    "VeraFlow could not store the PDF asset in the worker state folder.",
    "核流无法将 PDF 资源保存到后台进程的状态目录。",
  ],
  pdfFontInvalid: [
    "Choose an embeddable individual TrueType or OpenType font.",
    "请选择可嵌入的单个 TrueType 或 OpenType 字体。",
  ],
  pdfUnsupportedField: [
    "A mapped PDF field cannot be filled.",
    "某个已映射的 PDF 字段无法填写。",
  ],
  pdfChoiceMapping: [
    "Choose a PDF option for every native choice.",
    "请为每个原生选项选择对应的 PDF 选项。",
  ],
  pdfUnsupportedText: [
    "The field or appearance font cannot display this text.",
    "该字段或外观字体无法显示此文本。",
  ],
  pdfTextOverflow: [
    "This value may not fit inside the PDF field.",
    "此值可能超出 PDF 字段的显示范围。",
  ],
  pdfOutputExists: [
    "This instance already has an output PDF. Review the existing file.",
    "此实例已有输出 PDF，请复核现有文件。",
  ],
  pdfOutputUnavailable: [
    "The generated PDF is missing, changed, or unavailable for download.",
    "生成的 PDF 已丢失、更改或无法下载。",
  ],
  pdfGenerationFailed: [
    "VeraFlow could not generate and save the PDF.",
    "核流无法生成并保存 PDF。",
  ],
  pdfSetup: ["PDF setup", "PDF 设置"],
  pdfToolNotFound: ["Executable needed", "需要选择可执行文件"],
  pdfUseTools: ["Use these tools", "使用这些工具"],
  pdfReview: ["Review Markdown for PDF", "审阅用于生成 PDF 的 Markdown"],
  pdfPreparedMarkdown: ["Prepared Markdown", "已准备的 Markdown"],
  pdfChooseDestination: ["Choose PDF destination…", "选择 PDF 保存位置…"],
  pdfConverting: ["Creating PDF…", "正在生成 PDF…"],
  pdfCancelling: ["Cancelling…", "正在取消…"],
  pdfCancelled: ["PDF creation cancelled.", "已取消生成 PDF。"],
  pdfSaved: ["PDF saved.", "已保存 PDF。"],
  pdfPandocMissing: [
    "Locate an installed Pandoc executable in PDF setup.",
    "请在 PDF 设置中选择已安装的 Pandoc 可执行文件。",
  ],
  pdfEngineMissing: [
    "Locate an installed XeLaTeX executable in PDF setup.",
    "请在 PDF 设置中选择已安装的 XeLaTeX 可执行文件。",
  ],
  pdfBusy: ["A PDF is already being created.", "正在生成另一份 PDF。"],
  pdfInvalidResult: [
    "The converter did not produce a readable PDF.",
    "转换程序未生成可读的 PDF。",
  ],
  pdfDestination: [
    "Choose a writable folder and a regular .pdf file.",
    "请选择可写入的文件夹和普通的 .pdf 文件。",
  ],
  reviewPdf: ["Download PDF for review", "下载 PDF 以复核"],
  pdfOutputPath: ["Generated PDF", "生成的 PDF"],
  pdfVisualReviewLimit: [
    "Readback checks placement streams and page membership. Open the PDF to confirm how it looks.",
    "结构读回检查放置内容流及所在页面。请打开 PDF 核对显示效果。",
  ],
  pdfReviewLimit: [
    "Check how the fields look in a PDF reader. Structural readback checks values and appearance data.",
    "请在 PDF 阅读器中检查显示效果。结构读回仅检查值及外观数据。",
  ],
  pdfUnsupported: ["Unsupported fields", "不支持的字段"],
  pdfSkipped: ["Fields left unchanged", "保留原值的字段"],
  pdfPopulated: ["Populated fields", "已填写字段"],
  pdfAttempted: ["Attempted fields", "尝试填写的字段"],
  pdfAuthorize: [
    "Allow VeraFlow to create a local PDF using this exact template and mapping revision.",
    "允许核流使用此确切模板和映射修订版创建本地 PDF。",
  ],
  pdfTemplateHash: ["Template SHA-256", "模板 SHA-256"],
  reveal: ["Review populated page", "复核已填写页面"],
  complete: ["Mark complete", "标记为已完成"],
  cancel: ["Cancel instance", "取消实例"],
  dismiss: ["Back", "返回"],
  continue: ["Continue", "继续"],
  none: ["Nothing here yet.", "暂无内容。"],
  "needs-attention": ["Needs attention", "需要处理"],
  "awaiting-response": ["Awaiting response", "等待答复"],
  ready: ["Ready", "已就绪"],
  queued: ["Queued", "已排队"],
  running: ["Filling destination", "正在填写目标"],
  autofilled: ["Autofilled · review in browser", "已填写 · 请在浏览器复核"],
  failed: ["Autofill failed", "自动填写失败"],
  uncertain: ["Check the previous attempt", "请检查上次运行"],
  completed: ["Completed", "已完成"],
  cancelled: ["Cancelled", "已取消"],
  accepted: ["Accepted", "已接受"],
  duplicate: ["Duplicate", "重复答复"],
  quarantined: ["Quarantined", "已隔离"],
  missingFields: ["Required values missing", "缺少必填值"],
  invalidFields: ["Values need correction", "字段值需要修正"],
  unresolvedConditions: [
    "Answer these fields to determine the next questions",
    "请回答这些字段以确定后续问题",
  ],
  verificationRequired: ["Independent verification required", "需要独立核验"],
  conflictingResponse: [
    "A response conflicts with the current record",
    "答复与当前记录冲突",
  ],
  destinationPageChanged: [
    "Destination page changed. Test the destination again.",
    "目标页面已变化。请重新测试目标。",
  ],
  destinationReadbackMismatch: [
    "The destination returned different values. Review the page.",
    "目标页面读回的值不一致。请复核页面。",
  ],
  destinationInteractionFailed: [
    "The browser stopped during autofill. Check the page before retrying.",
    "浏览器在填写期间中断。请检查页面后再重试。",
  ],
  destinationMissingInput: [
    "Check that the destination mappings provide the selected branch’s required fields.",
    "请检查目标映射是否包含当前分支所需字段。",
  ],
  destinationBrowserClosed: [
    "The browser closed before the interaction finished. Check the destination for saved changes before retrying.",
    "交互完成前浏览器已关闭。重试前请检查目标是否已保存更改。",
  ],
  destinationBrowserUnavailable: [
    "Chromium is unavailable. Check the worker’s browser setup.",
    "Chromium 不可用。请检查后台进程的浏览器配置。",
  ],
  executionInterrupted: [
    "Execution was interrupted. Review the previous attempt before retrying.",
    "运行已中断。请先复核上次运行。",
  ],
  inboxUnavailable: [
    "The response folder is unavailable. Autofill is suspended until it returns.",
    "答复文件夹不可用。恢复访问前暂停自动填写。",
  ],
  recordValidationFailed: [
    "The form output did not pass validation. Inspect the working form.",
    "输出未通过校验。请检查工作表单。",
  ],
  workflowReviewUnavailable: [
    "The previous browser session is unavailable. Check the destination directly for saved information or drafts before deciding whether to retry.",
    "上次的浏览器会话已不可用。决定是否重试前，请直接在目标站点检查是否已保存信息或草稿。",
  ],
  workflowUnlockRequired: [
    "Use the access link or key from the current worker.",
    "请使用当前后台进程的访问链接或密钥。",
  ],
  invalidRespondentUrl: [
    "Enter the questionnaire’s public respondent URL.",
    "请输入问卷的公开答复网址。",
  ],
  collectionNoQuestions: [
    "There are no open questions for this record.",
    "此记录没有待回答的问题。",
  ],
  collectionRequired: ["A required answer is missing", "缺少必填答案"],
  collectionStale: [
    "The request no longer matches this form",
    "请求与当前表单不匹配",
  ],
  collectionUnexpected: [
    "The response contains fields outside the request",
    "答复含有请求之外的字段",
  ],
  collectionInapplicable: [
    "The answer does not apply to the current branch",
    "答案不适用于当前分支",
  ],
  recordInvalidField: [
    "An answer failed the form’s validation",
    "答案未通过表单校验",
  ],
  invalidCollectionResponse: ["Invalid response format", "答复格式无效"],
  collectionUnknown: [
    "No instance owns this questionnaire",
    "没有与此问卷关联的实例",
  ],
  collectionClosed: ["The local request is closed", "本地请求已关闭"],
  responseIdReused: [
    "The response ID was reused with different answers",
    "答复 ID 重复且答案不同",
  ],
  responseTooLarge: ["Response file is too large", "答复文件过大"],
  responseInvalidEncoding: [
    "Response file must use UTF-8",
    "答复文件必须使用 UTF-8",
  ],
  workflowInstanceLocked: [
    "This instance is locked for destination review.",
    "此实例已锁定，等待目标页面复核。",
  ],
  invalidWorkflow: [
    "Check the workflow definition and revision.",
    "请检查工作流定义和修订版本。",
  ],
  workflowRequestHasConflict: [
    "Resolve the pending conflict before closing the request.",
    "请先解决答复冲突，再关闭请求。",
  ],
  workflowRevisionExists: [
    "That revision already exists. Use a new revision ID.",
    "此修订已存在。请使用新的修订 ID。",
  ],
  invalidSource: [
    "The selected VeraFlow form is invalid.",
    "所选核流表单无效。",
  ],
  workflowInputTooLarge: ["The selected file is too large.", "所选文件过大。"],
  workflowInvalidEncoding: [
    "Save the selected file as UTF-8.",
    "请将所选文件保存为 UTF-8。",
  ],
  unexpectedError: [
    "The action could not finish. Check the activity or terminal.",
    "操作未完成。请检查活动记录或终端。",
  ],
};
const $ = (id) => document.getElementById(id);
let chinese = navigator.language.startsWith("zh");
let key =
  location.hash.slice(1) || sessionStorage.getItem("veraflow-worker-key") || "";
if (location.hash) history.replaceState(null, "", location.pathname);
let snapshot;
let refreshSequence = 0;
let pending;
let editing;
const reviewOpened = new Set();
let providerTasks = 0;
let providerNotice = "";
const t = (id) => labels[id]?.[Number(chinese)] ?? id;
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
function actionButton(css, action, label, args) {
  return `<button type="button" class="${css}" data-action="${action}" data-args="${esc(JSON.stringify(args))}">${esc(t(label))}</button>`;
}
const button = (action, label, ...args) =>
  actionButton("secondary", action, label, args);
const primaryButton = (action, label, ...args) =>
  actionButton("primary", action, label, args);
const field = (name, label, type = "text", required = true) =>
  `<label>${esc(t(label))}<input name="${name}" type="${type}" ${required ? "required" : ""}></label>`;

async function api(action, args = {}, keepalive = false) {
  const response = await fetch(action ? "/api" : "/api/status", {
    method: action ? "POST" : "GET",
    keepalive,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(action ? { "Content-Type": "application/json" } : {}),
    },
    ...(action ? { body: JSON.stringify({ action, ...args }) } : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.code), {
      field: result.field,
      line: result.line,
    });
  return result;
}

function errorText(error) {
  return (
    t(error.message) +
    (error.field === undefined ? "" : " · " + error.field) +
    (error.line === undefined ? "" : " · " + t("sourceLine") + " " + error.line)
  );
}

async function pdfBytes(action, args) {
  const response = await fetch("/api", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, ...args }),
  });
  if (!response.ok) throw Error((await response.json()).code);
  return response.arrayBuffer();
}

function language() {
  document.documentElement.lang = chinese ? "zh-CN" : "en";
  $("language").textContent = chinese ? "English" : "简体中文";
  $("language").lang = chinese ? "en" : "zh-CN";
  for (const id of [
    "title",
    "operations",
    "definitions",
    "instances",
    "activity",
    "administration",
  ])
    $(id === "title" ? id : id + "-heading").textContent = t(
      id === "activity" ? "inbox" : id,
    );
  $("unlock").querySelector("label").textContent = t("access");
  $("unlock-button").textContent = t("connect");
  $("dismiss").textContent = t("dismiss");
  $("save").textContent = t("continue");
  $("provider-heading").textContent = t("googleConnection");
}

const badge = (label, tone = "") =>
  `<span class="badge ${tone}">${esc(t(label))}</span>`;
const link = (url, label, primary = false) =>
  `<a ${primary ? 'class="primary"' : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t(label))}</a>`;
const disclosure = (id, label, content) =>
  `<details data-disclosure="${esc(id)}"><summary>${esc(t(label))}</summary>${content}</details>`;
const dateTime = (date) =>
  `<time datetime="${esc(date)}">${esc(new Date(date).toLocaleString(document.documentElement.lang))}</time>`;
const names = (map, ids = []) =>
  ids
    .map((id) => (Object.hasOwn(map, id) ? map[id] : id.replace(/[_-]/g, " ")))
    .join(chinese ? "、" : ", ");
let dashboardState;

function instanceLabels(instance) {
  return (
    dashboardState.fieldLabels.find(
      ({ id, revision }) =>
        instance.workflowId === id && instance.revision === revision,
    )?.labels ?? {}
  );
}

function providerStatus(connection, detailed = false) {
  if (connection.connection === "ready") return "providerConnected";
  if (connection.connection === "unchecked") return "providerUnchecked";
  if (connection.connection === "sign-in")
    return detailed ? "providerSignIn" : "providerAuthRequiredShort";
  return "providerDisconnected";
}

function providerView(connection) {
  return `<p>${esc(t(connection.error ?? providerStatus(connection, true)))}</p>
    <div class="actions">${
      !connection.configured
        ? button("provider-configure", "providerConfigure")
        : button(
            "provider-operation",
            ["ready", "unchecked"].includes(connection.connection)
              ? "providerTest"
              : "providerConnect",
            ["ready", "unchecked"].includes(connection.connection)
              ? "test"
              : "connect",
          ) +
          (["ready", "unchecked"].includes(connection.connection)
            ? ""
            : button("provider-operation", "providerTest", "test")) +
          button("provider-operation", "providerDisconnect", "disconnect")
    }</div>`;
}

function questionnaireStatus(request) {
  const remote = request.remote;
  if (request.closed) return "questionnaireClosed";
  if (
    remote?.pending === "close" ||
    ["closed", "closing"].includes(remote?.state)
  )
    return "questionnaireClosing";
  if (remote?.pending || remote?.creationUncertain || remote?.error)
    return "questionnaireAttention";
  if (remote?.state === "unavailable") return "questionnaireUnavailable";
  if (remote?.state === "draft") return "questionnaireDraft";
  if (remote?.state === "building") return "questionnaireBuilding";
  if (request.received) return "questionnaireReceived";
  if (request.respondentUrl || remote?.state === "active")
    return "questionnaireAwaiting";
  return "questionnairePrepared";
}

function questionnaireActions(request, id, canClose, connection) {
  const remote = request.remote;
  const operation = (op, label) =>
    button("questionnaire-operation", label, id, request.id, op);
  const actions = { primary: "", visible: "", advanced: "" };
  const owner = remote?.editUrl;
  if (request.closed) {
    actions.visible = owner ? link(owner, "questionnaireOriginal") : "";
    return actions;
  }
  if (request.provider === "native-file") {
    actions.primary = primaryButton("import", "import", request.id);
    actions.visible = button("download", "download", id, request.id);
    if (request.respondentUrl)
      actions.visible +=
        button(
          "questionnaire-copy",
          "questionnaireCopyLink",
          request.respondentUrl,
        ) + link(request.respondentUrl, "openLink");
    return actions;
  }
  if (request.respondentUrl) {
    actions.primary = primaryButton(
      "questionnaire-copy",
      "questionnaireCopyLink",
      request.respondentUrl,
    );
    actions.visible = link(request.respondentUrl, "openLink");
  }
  if (owner) {
    const label =
      remote.state === "draft"
        ? "questionnaireReview"
        : "questionnaireOriginal";
    actions.visible += link(owner, label);
    if (remote.state === "draft" && !remote.error && !remote.pending)
      actions.primary = link(owner, label, true);
  }
  if (request.provider !== "google-forms" || !connection.configured) {
    if (!remote && !request.respondentUrl)
      actions.primary = primaryButton("download", "download", id, request.id);
    return actions;
  }
  if (remote) actions.advanced += operation("inspect", "questionnaireInspect");
  if (
    (!remote || (remote.state === "missing" && !remote.creationUncertain)) &&
    !request.respondentUrl
  )
    actions.primary = primaryButton(
      "questionnaire-operation",
      "questionnaireCreate",
      id,
      request.id,
      "create",
    );
  if (
    remote?.error === "providerAuthRequired" ||
    connection.error === "providerAuthRequired"
  )
    actions.primary = primaryButton(
      "provider-operation",
      "providerConnect",
      "connect",
    );
  else if (remote?.pending || remote?.error)
    actions.primary = primaryButton(
      "questionnaire-operation",
      "questionnaireInspect",
      id,
      request.id,
      "inspect",
    );
  else if (remote?.creationUncertain && remote.state === "missing")
    actions.primary = primaryButton(
      "questionnaire-operation",
      "questionnaireResume",
      id,
      request.id,
      "retry-create",
    );
  else if (remote?.state === "building")
    actions.primary = primaryButton(
      "questionnaire-operation",
      "questionnaireResume",
      id,
      request.id,
      "create",
    );
  else if (remote?.state === "draft") {
    if (!owner)
      actions.primary = primaryButton(
        "questionnaire-operation",
        "questionnairePublish",
        id,
        request.id,
        "publish",
      );
    else actions.visible += operation("publish", "questionnairePublish");
  }
  if (
    !remote?.pending &&
    ["active", "closed", "closing", "unavailable"].includes(remote?.state)
  ) {
    actions.advanced += operation("recover", "questionnaireRecover");
    if (canClose && ["active", "unavailable"].includes(remote.state))
      actions.advanced += operation("close", "questionnaireClose");
  }
  if (!remote?.pending && canClose && remote?.state === "draft")
    actions.advanced += operation("close", "questionnaireClose");
  return actions;
}

function operationTable(operations, labels, issue, pdf = false) {
  const headers = [
    "opField",
    "opPlan",
    "opAttempted",
    pdf ? "opPlaced" : "opApplied",
    "opReadback",
    "opOutcome",
  ];
  const yesNo = (value) => t(value ? "opYes" : "opNo");
  return `<div class="operation-table" tabindex="0" role="region" aria-label="${t("destinationOperationLog")}">
    <table><thead><tr>${headers.map((name) => `<th scope="col">${t(name)}</th>`).join("")}</tr></thead>
    <tbody>${operations
      .map(
        ({ field, plan, attempted, applied, checked, result }) =>
          `<tr><th scope="row">${esc(names(labels, [field]))}</th><td>${t("destinationOp_" + plan)}</td>
      <td>${yesNo(attempted)}</td><td>${yesNo(applied)}</td><td>${yesNo(checked)}</td>
      <td${result && result !== "matched" ? ' class="operation-warning"' : ""}>${result ? esc(t("destinationOp_" + result)) : "—"}
      ${issue?.fields?.includes(field) && issue.code !== "destinationReadbackMismatch" ? `<small>${esc(t(issue.code))}</small>` : ""}</td></tr>`,
      )
      .join("")}</tbody></table></div>`;
}

function attemptPages(attempt, labels) {
  const pages = attempt.destination?.pages;
  if (!pages) return "";
  return `<h5>${t("executionPages")}</h5><ol>${pages
    .map(({ id, name }, index) => {
      const progress = attempt.pages?.find(({ page }) => page === id);
      const operations = (attempt.operations ?? []).filter(
        ({ page }) => page === id,
      );
      const issue = attempt.issue?.page === id ? attempt.issue : undefined;
      const count = (flag) =>
        operations.filter((operation) => operation[flag]).length;
      const mismatches = operations.filter(
        ({ result }) => result === "mismatched",
      ).length;
      return `<li><strong>${index + 1} / ${pages.length} · ${esc(name)}</strong> · ${t(progress ? "page_" + progress.stage : "pageNotStarted")}
      ${progress?.transition ? `<span> · ${t("transition_" + progress.transition)}</span>` : ""}
      <p class="muted">${t("opAttempted")} ${count("attempted")} · ${t("opApplied")} ${count("applied")} · ${t("executionChecked")} ${count("checked")} · ${t("executionMismatches")} ${mismatches}</p>
      ${issue ? `<p>${esc(t(issue.code))}</p>` : ""}
      ${operations.length ? disclosure(attempt.id + "-page-" + id, "destinationOperationLog", operationTable(operations, labels, issue)) : ""}</li>`;
    })
    .join("")}</ol>`;
}

function attemptView(attempt, labels) {
  if (!attempt) return "";
  const pdfMetadata = attempt.report?.pdf?.placements;
  if (pdfMetadata) {
    labels = {
      ...labels,
      ...Object.fromEntries(
        pdfMetadata.map(({ target, field, page, equals }) => [
          target,
          [
            labels[field] ?? field,
            t("pdfPlacementPage") + " " + page,
            ...(equals === undefined ? [] : ["= " + equals]),
          ].join(" · "),
        ]),
      ),
    };
  }
  const elapsedMs = Math.max(
    0,
    Date.parse(attempt.finished) - Date.parse(attempt.started),
  );
  const duration =
    elapsedMs < 100
      ? elapsedMs + " " + t("milliseconds")
      : (elapsedMs / 1000).toFixed(1) + " " + t("seconds");
  const result = {
    autofilled: "executionAutofilled",
    failed: "executionFailed",
    retry: "executionRetry",
    uncertain: "executionUncertain",
  };
  const pdf = attempt.report?.pdf;
  const completeReadback =
    (pdf &&
      (!!pdf.output ||
        (attempt.report.checked.length > 0 &&
          attempt.report.checked.length === pdf.populated.length))) ||
    !attempt.destination ||
    (attempt.operations?.length &&
      attempt.operations.every(({ checked }) => checked));
  return `<div class="attempt">
    <strong>${esc(t(attempt.result === "autofilled" && attempt.destination?.kind === "pdf" ? "pdfReady" : (result[attempt.result] ?? "running")))}</strong>
    <dl class="metrics">
      <div><dt>${t("executionStartedAt")}</dt><dd>${dateTime(attempt.started)}</dd></div>
      ${
        attempt.finished
          ? `<div><dt>${t("executionFinishedAt")}</dt><dd>${dateTime(attempt.finished)}</dd></div>
      <div><dt>${t("executionDuration")}</dt><dd>${esc(duration)}</dd></div>`
          : ""
      }
      ${
        attempt.report && completeReadback
          ? `<div><dt>${t("executionChecked")}</dt><dd>${attempt.report.checked.length}</dd></div>
        <div><dt>${t("executionMismatches")}</dt><dd>${attempt.report.mismatches.length}${attempt.report.mismatches.length ? ` · ${esc(names(labels, attempt.report.mismatches))}` : ""}</dd></div>`
          : attempt.destination
            ? `<div><dt>${t("opReadback")}</dt><dd>${t("readbackIncomplete")}${attempt.report?.checked.length ? ` · ${attempt.report.checked.length} / ${attempt.operations?.length ?? 0}` : ""}</dd></div>`
            : ""
      }
    </dl>
    ${attempt.destination ? `<p>${esc(attempt.destination.name)} · ${t("destinationRevision")} ${esc(attempt.destination.revision)}</p><p class="muted">${t(attempt.destination.kind === "pdf" ? (attempt.destination.visual ? "pdfVisualReviewLimit" : "pdfReviewLimit") : "destinationSideEffects")}</p>` : ""}
    ${
      attempt.destination?.pages
        ? attemptPages(attempt, labels)
        : attempt.operations?.length
          ? disclosure(
              attempt.id + "-operations",
              "destinationOperationLog",
              operationTable(
                attempt.operations,
                labels,
                attempt.issue,
                attempt.destination?.kind === "pdf",
              ),
            )
          : ""
    }
    ${
      pdf
        ? `<dl class="metrics">
      ${pdf.evaluated ? `<div><dt>${t("pdfEvaluated")}</dt><dd>${pdf.evaluated.length}</dd></div>` : ""}
      <div><dt>${t(pdf.evaluated ? "pdfWriteAttempts" : "pdfAttempted")}</dt><dd>${pdf.attempted.length}</dd></div>
      <div><dt>${t("pdfPopulated")}</dt><dd>${pdf.populated.length}</dd></div>
      <div><dt>${t(pdf.evaluated ? "pdfConditionUnmet" : "pdfSkipped")}</dt><dd>${pdf.skipped.length + (pdf.skipped.length ? " · " + esc(names(labels, pdf.skipped)) : "")}</dd></div>
      ${pdf.unsupported.length ? `<div><dt>${t("pdfUnsupported")}</dt><dd>${esc(pdf.unsupported.join(", "))}</dd></div>` : ""}
    </dl>${pdf.output ? `<p class="record-value">${t("pdfOutputPath")} · ${esc(pdf.output)}</p>` : ""}`
        : ""
    }
    ${attempt.issue && (!attempt.destination?.pages || !attempt.issue.page) ? `<p>${esc(t(attempt.issue.code))}${attempt.issue.fields?.length ? ` · ${esc(names(labels, attempt.issue.fields))}` : ""}</p>` : ""}
  </div>`;
}

// claimExecution appends claims. finishExecution updates the last claim in place.
function latestAttempt(attempts) {
  return attempts.at(-1);
}

function diagnosticPayload({ activity, attempts }) {
  return JSON.stringify({ activity, attempts }, null, 2);
}

function activityView(instance, labels) {
  const eventLabel = {
    questionnairePrepared: "questionnairePreparedEvent",
    questionnaireClosed: "questionnaireClosedEvent",
    conflictingResponse: "conflictingResponseEvent",
    autofilled: "executionAutofilled",
    failed: "executionFailed",
    uncertain: "executionUncertain",
    retry: "executionRetry",
    queue: "eventQueue",
    complete: "eventComplete",
    cancel: "eventCancel",
  };
  const { id, activity, attempts } = instance;
  return disclosure(
    id + "-activity",
    "details",
    `<ol class="timeline">${activity
      .map(
        ({ code, at, fields }) =>
          `<li>${dateTime(at)} <span>${esc(t(eventLabel[code] ?? (supportedActivity.has(code) ? code : "recordedActivity")))}${fields?.length ? ` · ${esc(names(labels, fields))}` : ""}</span></li>`,
      )
      .join("")}</ol>
    ${attempts
      .slice(0, -1)
      .map((attempt) => attemptView(attempt, labels))
      .join("")}
    ${disclosure(
      id + "-diagnostics",
      "diagnosticJson",
      `<div class="actions">${button("copy-json", "copyJson", id)}</div>
      <pre class="diagnostic-json" tabindex="0" role="region" aria-label="${t("diagnosticJson")}">${esc(diagnosticPayload(instance))}</pre>`,
    )}`,
  );
}
const supportedActivity = new Set([
  "created",
  "valuesSupplied",
  "questionnaireAssociated",
  "responseApplied",
  "transformed",
  "conflictAccepted",
  "conflictKept",
  "verificationMatched",
  "verificationMismatch",
  "executionStarted",
]);

function progressView(
  instance,
  blockedForValues,
  blockedForVerification,
  suspended,
  manual,
) {
  const { state, activity } = instance;
  const has = (code) => activity.some((entry) => entry.code === code);
  const collected =
    has("responseApplied") ||
    instance.responses.some(({ disposition }) => disposition === "accepted");
  const filled = state === "autofilled" || state === "completed";
  const stopped = state === "cancelled";
  const hasConflict = instance.responses.some(
    ({ disposition }) => disposition === "conflict",
  );
  const canRun = [
    "ready",
    "queued",
    "running",
    "autofilled",
    "completed",
    "uncertain",
    "failed",
  ].includes(state);
  const stages = [
    [
      "stageCollection",
      hasConflict
        ? "stageBlocked"
        : blockedForValues
          ? stopped
            ? "stageBlocked"
            : instance.requests.some(({ closed }) => !closed)
              ? "stageActive"
              : "stagePending"
          : collected
            ? "stageDone"
            : canRun || blockedForVerification
              ? "stageSkipped"
              : "stageUnknown",
    ],
    [
      "stageTransformation",
      has("transformed")
        ? "stageDone"
        : canRun
          ? "stageUnneeded"
          : "stageUnknown",
    ],
    [
      "stageVerification",
      blockedForVerification
        ? "stageBlocked"
        : has("verificationMatched")
          ? "stageDone"
          : canRun
            ? "stageSkipped"
            : "stageUnknown",
    ],
    [
      "stageAutofill",
      manual
        ? "stageNotApplicable"
        : filled
          ? "stageDone"
          : state === "running"
            ? "stageActive"
            : suspended || ["failed", "uncertain"].includes(state)
              ? "stageBlocked"
              : stopped
                ? "stageSkipped"
                : "stagePending",
    ],
    [
      "stageReview",
      state === "completed"
        ? "stageDone"
        : state === "autofilled"
          ? "stageActive"
          : state === "uncertain"
            ? "stageBlocked"
            : stopped
              ? "stageSkipped"
              : "stagePending",
    ],
  ];
  return `<ul class="progress" aria-label="${t("progress")}">${stages
    .map(
      ([stage, status]) =>
        `<li data-stage-status="${status}"><span>${t(stage)}</span><small>${t(status)}</small></li>`,
    )
    .join("")}</ul>`;
}

function renderInstance(instance, state) {
  const {
    id,
    state: status,
    workflowId,
    revision,
    issues,
    requests,
    responses,
    created,
    attempts,
  } = instance;
  const definition = state.definitions.find(
    (entry) => entry.id === workflowId && entry.revision === revision,
  );
  const labels = instanceLabels(instance);
  const connection = state.collectionConnection;
  const canEdit = [
    "awaiting-response",
    "needs-attention",
    "ready",
    "queued",
    "failed",
  ].includes(status);
  const canClose = status !== "running";
  const valueIssues = [
    "missingFields",
    "invalidFields",
    "unresolvedConditions",
  ];
  const canCollect =
    canEdit && issues.some(({ code }) => valueIssues.includes(code));
  const canRequest =
    canEdit &&
    issues.some(
      ({ code }) => code === "missingFields" || code === "unresolvedConditions",
    );
  const integrate =
    definition?.provider === "google-forms" && connection.configured;
  const conflicts = responses.filter(
    ({ disposition }) => disposition === "conflict",
  );
  const blocked =
    issues.find(({ code }) => code === "verificationRequired")?.fields ?? [];
  const corrections = issues
    .filter(({ code }) => valueIssues.includes(code))
    .flatMap(({ fields = [] }) => fields);
  const current = requests.findLast(
    ({ id, closed, received }) =>
      !closed &&
      !received &&
      !responses.some(({ requestId }) => requestId === id),
  );
  const questionnaire = requests.map((request) => ({
    request,
    ...questionnaireActions(request, id, canClose, connection),
  }));
  const actionable = questionnaire.findLast(
    ({ request, primary }) =>
      primary &&
      (request.id === current?.id ||
        request.remote?.error ||
        request.remote?.pending),
  );

  const destination = definition?.destination;
  const unauthorized =
    destination &&
    !destination.authorized &&
    ["ready", "queued"].includes(status);
  const authorizationButton = () =>
    primaryButton(
      "destination-authorize",
      "destinationAuthorize",
      workflowId,
      revision,
      destination,
    );
  const suspended =
    ["ready", "queued"].includes(status) &&
    (state.stopped || definition?.paused || unauthorized);
  const review = ["uncertain", "failed"].includes(status);
  const latest = latestAttempt(attempts);
  let primary = "";
  let primaryField;
  let primaryConflict;
  let primaryQuestionnaire;
  if (conflicts.length) {
    primaryConflict = conflicts[0].id;
    primary = primaryButton("conflict", "conflict", id, primaryConflict);
  } else if (blocked.length) {
    primaryField = blocked[0];
    primary = primaryButton(
      "verify",
      "verify",
      id,
      primaryField,
      names(labels, [primaryField]),
    );
  } else if (review) {
    primary = primaryButton("execution-review", "reviewExecution", id);
  } else if (status === "autofilled") {
    primary = reviewOpened.has(id)
      ? primaryButton("execution", "complete", id, "complete")
      : primaryButton(
          "reveal",
          latest?.report?.pdf ? "reviewPdf" : "reveal",
          id,
        );
  } else if (unauthorized) {
    primary = authorizationButton();
  } else if (status === "ready" && definition?.manual) {
    primary = primaryButton("working", "studioWorking", id);
  } else if (status === "ready" && !suspended) {
    primary = primaryButton("execution", "queue", id, "queue");
  } else if (actionable) {
    primaryQuestionnaire = actionable.request.id;
    primary = actionable.primary;
  } else if (canRequest && !current) {
    primary = integrate
      ? primaryButton(
          "questionnaire-operation",
          requests.length ? "questionnaireAdditional" : "questionnaireCreate",
          id,
          null,
          "create",
        )
      : primaryButton("request", "request", id);
  } else if (canCollect) {
    primary = primaryButton("values", "values", id, [...new Set(corrections)]);
  }
  const blockers = issues
    .map(({ code, fields }) => {
      if (code === "verificationRequired")
        return fields
          .map(
            (
              field,
            ) => `<li><strong>${esc(names(labels, [field]))}</strong> · ${t(code)}
      ${field !== primaryField ? button("verify", "verify", id, field, names(labels, [field])) : ""}</li>`,
          )
          .join("");
      const correction =
        valueIssues.includes(code) &&
        canEdit &&
        !primary.includes('data-action="values"');
      return `<li>${esc(t(code))}${fields?.length ? ` · <strong>${esc(names(labels, fields))}</strong>` : ""}
      ${correction ? button("values", "values", id, fields) : ""}</li>`;
    })
    .join("");
  return `<article class="instance" id="instance-${esc(id)}" tabindex="-1">
    <div class="instance-heading"><div><h3>${esc(definition?.title ?? workflowId)}</h3>
    <p class="muted instance-id">${dateTime(created)} · <code>${esc(id.slice(0, 8))}</code> · ${t("workflowRevision")} ${esc(revision)}${destination ? " · " + t("destinationRevision") + " " + esc(destination.revision) : ""}</p></div>
    ${badge(status === "autofilled" && definition?.destination?.kind === "pdf" ? "pdfReady" : status, status === "needs-attention" || review ? "warning" : status === "completed" ? "positive" : "")}</div>
    ${progressView(instance, canCollect, blocked.length, suspended, definition?.manual)}
    ${blockers ? `<ul class="blockers">${blockers}</ul>` : ""}
    ${suspended ? `<p class="muted">${t(state.stopped ? "pausedGlobal" : unauthorized ? "destinationAuthorizationRequired" : "pausedWorkflow")}</p>` : ""}
    <div class="actions instance-actions">${primary}
      ${button("inspect-record", "inspectRecord", id)}
      ${status === "autofilled" ? (reviewOpened.has(id) ? button("reveal", latest?.report?.pdf ? "reviewPdf" : "reveal", id) : button("execution", "complete", id, "complete")) : ""}
      ${conflicts
        .filter(({ id }) => id !== primaryConflict)
        .map((receipt) => button("conflict", "conflict", id, receipt.id))
        .join("")}
    </div>
    ${canRequest && !requests.length ? `<p class="muted">${t("questionnaireMissing")}</p>` : ""}
    ${questionnaire
      .map(
        ({
          request,
          primary,
          visible,
          advanced,
        }) => `<div class="questionnaire">
      <p class="questionnaire-status"><strong>${t("questionnaire")}</strong> ${badge(questionnaireStatus(request))}</p>
      ${request.remote?.error ? `<p>${esc(t(request.remote.error))}</p>` : ""}
      <div class="actions">${request.id === primaryQuestionnaire && primary.startsWith("<a ") ? visible.replace(link(request.remote.editUrl, "questionnaireReview"), "") : visible}
      ${
        primary && request.id !== primaryQuestionnaire && !request.closed
          ? request.respondentUrl && request.provider !== "native-file"
            ? button(
                "questionnaire-copy",
                "questionnaireCopyLink",
                request.respondentUrl,
              )
            : request.remote?.state === "draft" && !request.remote?.editUrl
              ? button(
                  "questionnaire-operation",
                  "questionnairePublish",
                  id,
                  request.id,
                  "publish",
                )
              : ""
          : ""
      }</div>
      ${advanced ? disclosure(request.id + "-ops", "questionnaireActions", `<div class="actions">${advanced}</div>`) : ""}
    </div>`,
      )
      .join("")}
    ${status === "ready" && definition?.manual ? button("studio-complete", "complete", id) : ""}
    ${status === "completed" && latest?.report?.pdf?.output ? button("reveal", "reviewPdf", id) : ""}
    ${latest ? `<section class="execution-summary"><h4>${t(status === "queued" ? "previousExecution" : "executionResult")}</h4>${attemptView(latest, labels)}</section>` : ""}
    ${activityView(instance, labels)}
    ${disclosure(
      id + "-more",
      "instanceActions",
      `<div class="actions">
      ${canEdit ? button("values", "values", id) + button("values-json", "valuesAdvanced", id) : ""}
      ${button("working", "inspection", id)}
      ${["queued", "ready", "running", "autofilled", "failed", "uncertain", "completed"].includes(status) ? button("record", "export", id) : ""}
      ${["failed", "uncertain", "autofilled"].includes(status) ? button("retry", "retry", id, status) : ""}
      ${!["cancelled", "completed", "running"].includes(status) ? button("cancel", "cancel", id) : ""}
    </div>
    ${
      requests.length || (canRequest && integrate && !current)
        ? disclosure(
            id + "-exchange",
            "manualExchange",
            `<div class="stack">
      ${canRequest && integrate && !current ? `<div>${button("request", "request", id)}</div>` : ""}
      ${requests
        .map(
          (
            request,
          ) => `<div class="actions"><code>${esc(request.id.slice(0, 8))}</code>
        ${button("download", "download", id, request.id)}
        ${canEdit && !request.remote && !request.closed ? button("link", "link", id, request.id) : ""}
        ${canClose && !request.remote && !request.closed ? button("close", "close", id, request.id) : ""}
      </div>`,
        )
        .join("")}
    </div>`,
          )
        : ""
    }`,
    )}
  </article>`;
}

function render(state) {
  dashboardState = state;
  const connection = state.collectionConnection;
  $("provider").innerHTML = providerView(connection);
  $("controls").innerHTML = `<dl class="metrics system-status">
    <div><dt>${t("dashboardWorker")}</dt><dd>${badge(state.worker ? "onlineShort" : "offlineShort", state.worker ? "positive" : "warning")}</dd></div>
    <div><dt>${t("providerTitle")}</dt><dd>${badge(providerStatus(connection))}</dd></div>
    <div><dt>${t("autofillControl")}</dt><dd>${badge(state.stopped ? "paused" : "enabled", state.stopped ? "warning" : "")}</dd></div>
    <div class="system-toggle">${button("stop", state.stopped ? "start" : "stop", !state.stopped)}</div>
  </dl>`;
  $("notice").textContent = [
    t(state.worker ? "online" : "offline"),
    state.stopped && t("stopped"),
    state.inboxError && t(state.inboxError),
    providerTasks
      ? t("questionnaireWorking")
      : providerNotice && t(providerNotice),
  ]
    .filter(Boolean)
    .join(" ");
  $("definition-actions").innerHTML =
    button("studio", "studio") +
    button("destination-builder", "destinationBuilder") +
    button("add", "add");
  $("inbox-actions").innerHTML =
    button("import", "import") +
    (connection.responseDirectory ? button("rescan", "scan") : "");
  $("admin-actions").innerHTML =
    `<div class="actions">${connection.configured ? button("provider-operation", "providerForget", "forget") : ""}</div>
    ${connection.responseDirectory ? `<p class="muted">${t("responseDirectory")} · ${esc(connection.responseDirectory)}</p>` : ""}`;
  $("definitions").innerHTML =
    state.definitions
      .map(
        ({ id, revision, title, paused, destination, manual }) => `
    <article class="definition" data-workflow-id="${esc(id)}" data-revision="${esc(revision)}" tabindex="-1"><div><h3>${esc(title)}</h3><p class="muted">${t("workflowRevision")} ${esc(revision)}${destination ? " · " + t("destinationRevision") + " " + esc(destination.revision) : ""}${paused ? ` · ${t("pausedWorkflow")}` : ""}</p></div>
    <div class="actions">${button("create", "create", id, revision)} ${button("studio-edit", "studioEdit", id, revision)}</div>
    ${disclosure(
      id + revision + "-definition",
      "instanceActions",
      `<div class="actions">${manual ? "" : button("test", "test", id, revision)}
      ${button("pause", paused ? "resume" : "pause", id, !paused)}
      ${
        destination
          ? button("destination-inspect", "destinationInspect", id, revision) +
            button(
              "destination-authorize",
              destination.authorized
                ? "destinationRevoke"
                : "destinationAuthorize",
              id,
              revision,
              destination,
            )
          : ""
      }
      </div>`,
    )}</article>`,
      )
      .join("") || t("none");
  $("instances").innerHTML =
    [...state.instances]
      .reverse()
      .map((instance) => renderInstance(instance, state))
      .join("") || t("none");
  $("inbox").innerHTML =
    state.inbox
      .map(
        ({ file, code, status, at, instanceId }) =>
          `<p>${badge(code === "collectionUnknown" ? "historicalResponse" : status, status === "conflict" || status === "quarantined" ? "warning" : "")}
       ${esc(file)} ${code && code !== "collectionUnknown" ? ` · ${esc(t(code))}` : ""} ${dateTime(at)}
       ${instanceId ? `<a href="#instance-${esc(instanceId)}">${t("openInstance")}</a>` : ""}</p>`,
      )
      .join("") || t("none");
}

async function refresh(force = false, trigger = document.activeElement) {
  const sequence = ++refreshSequence;
  try {
    if (!key) throw Error("workflowUnlockRequired");
    const state = await api();
    if (sequence !== refreshSequence) return;
    sessionStorage.setItem("veraflow-worker-key", key);
    $("unlock").hidden = true;
    $("dashboard").hidden = false;
    const content = JSON.stringify(state);
    if (!$("editor").open && (force || content !== snapshot)) {
      const focused = trigger;
      const disclosureId =
        focused?.closest("[data-disclosure]")?.dataset?.disclosure;
      const opened = new Set(
        [...document.querySelectorAll("[data-disclosure][open]")].map(
          (element) => element.dataset.disclosure,
        ),
      );
      const instanceId = focused?.closest(".instance")?.id;
      render(state);
      for (const detail of document.querySelectorAll("[data-disclosure]")) {
        detail.open = opened.has(detail.dataset.disclosure);
        if (
          focused?.tagName === "SUMMARY" &&
          detail.dataset.disclosure === disclosureId
        )
          detail.querySelector("summary").focus();
      }
      const scope = (instanceId && $(instanceId)) || $("dashboard");
      const focusAction = focused?.dataset;
      if (focusAction?.action) {
        const buttons = [...scope.querySelectorAll("button[data-action]")];
        const next =
          buttons.find(
            (element) =>
              element.dataset.action === focusAction.action &&
              element.dataset.args === focusAction.args,
          ) ??
          (focusAction.action === "stop"
            ? scope.querySelector('[data-action="stop"]')
            : null) ??
          (instanceId
            ? scope.querySelector(
                ".instance-actions .primary, .instance-actions button",
              )
            : undefined);
        next?.focus({ preventScroll: true });
      }
      if (focused?.tagName === "A")
        [...scope.querySelectorAll("a")]
          .find(
            (link) =>
              link.href === focused.href &&
              link.textContent === focused.textContent,
          )
          ?.focus({ preventScroll: true });
      snapshot = content;
    }
  } catch (error) {
    if (sequence !== refreshSequence) return;
    $("dashboard").hidden = true;
    $("unlock").hidden = false;
    $("notice").textContent = t(
      error.message === "workflowUnlockRequired" ? "unlock" : "offline",
    );
  }
}

function dialog(label, fields, save, saveLabel = "continue", blind = false) {
  if ($("editor").open) {
    $("editor").close();
  }
  $("editor").classList.toggle("blind", blind);
  $("editor-title").textContent = t(label);
  $("editor-fields").innerHTML = `<div class="stack">${fields}</div>`;
  $("editor-error").textContent = "";
  $("save").textContent = t(saveLabel);
  $("save").hidden = !save;
  $("dismiss").textContent = t(
    label === "inspectRecord" ? "closeDialog" : "dismiss",
  );
  editing = save;
  $("editor").showModal();
}

function download(filename, value, raw = false) {
  const catalog = new Blob(
    [raw ? value : JSON.stringify(value, null, 2) + "\n"],
    {
      type: raw ? "text/plain" : "application/json",
    },
  );
  downloadBlob(filename, catalog);
}

function downloadBlob(filename, blob) {
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function fileText(file, maxBytes = 1048576) {
  if (file.size > maxBytes) throw Error("workflowInputTooLarge");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw Error("workflowInvalidEncoding");
  }
}

function runProviderAction(action, payload) {
  providerTasks++;
  providerNotice = "";
  void api(action, payload)
    .catch((error) => {
      providerNotice = error.message;
    })
    .finally(() => {
      providerTasks--;
      void refresh(true);
    });
}

function effectiveValue(field) {
  const value = field.displayValue;
  if (value === null)
    return `<span class="muted">${t(field.presence === "null" ? "nullValue" : "noValue")}</span>`;
  if (value === "") return `<span class="muted">${t("emptyValue")}</span>`;
  return `<span class="record-value">${esc(value)}</span>`;
}

function recordFields(fields) {
  return `<dl class="record-fields">${fields
    .map((field) => {
      const {
        label,
        status,
        value,
        displayValue,
        verification,
        history,
        conflict,
      } = field;
      const changes = history?.transformations ?? [];
      const origin =
        history?.origin?.source ??
        (field.presence === "default" ? "default" : undefined);
      const detail = origin || changes.length || value !== displayValue;
      return `<div>
      <dt>${esc(label)}</dt>
      <dd>${effectiveValue(field)}
        <div class="field-status">${badge(status, ["missingRequired", "invalid"].includes(status) ? "warning" : "")}
        ${verification ? badge(verification, verification === "verified" ? "positive" : verification === "verificationRequired" ? "warning" : "") : ""}
        ${conflict ? badge("conflictingResponse", "warning") : ""}</div>
        ${
          detail
            ? `<details><summary>${t("provenance")}</summary>
        ${origin ? `<p>${t("provenanceSource")} · ${t("source_" + origin)}</p>` : ""}
        ${value !== displayValue ? `<p>${t("storedValue")} · <span class="record-value">${esc(value)}</span></p>` : ""}
        ${changes
          .map(
            (
              { from, to },
              i,
            ) => `<dl class="provenance-values"><dt>${t(i === 0 && origin === "collection" ? "collectedValue" : "originalValue")}</dt>
          <dd class="record-value">${esc(from)}</dd><dt>${t("transformedValue")}</dt><dd class="record-value">${esc(to)}</dd></dl>`,
          )
          .join("")}
        </details>`
            : ""
        }
      </dd></div>`;
    })
    .join("")}</dl>`;
}

function recordView(fields) {
  const inactive = ({ status, conflict }) =>
    !conflict && ["inapplicable", "deferred"].includes(status);
  const other = fields.filter(inactive);
  return `<p>${t("inspectHelp")}</p>${recordFields(fields.filter((field) => !inactive(field)))}
    ${other.length ? `<details><summary>${t("inactiveFields")}</summary>${recordFields(other)}</details>` : ""}`;
}

function valuesView(fields) {
  return `<p>${t("valuesHelp")}</p>${fields
    .map(
      ({ id, label, multiline, options, instructions }) =>
        `<label>${esc(label)}${instructions ? `<small class="field-help">${esc(instructions)}</small>` : ""}
    ${
      options?.length
        ? `<select name="${esc(id)}"><option value=""></option>${options.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join("")}</select>`
        : multiline
          ? `<textarea name="${esc(id)}" rows="3"></textarea>`
          : `<input name="${esc(id)}" type="text">`
    }</label>`,
    )
    .join("")}`;
}

function conflictView(fields, incoming) {
  return `<dl class="record-fields">${fields
    .filter(({ id }) => Object.hasOwn(incoming, id))
    .map((field) => {
      const value = incoming[field.id];
      const label =
        field.options?.find(([id]) => id === value)?.[1] ??
        value ??
        t("nullValue");
      return `<div><dt>${esc(field.label)}</dt><dd><strong>${t("currentValue")}</strong><br>${effectiveValue(field)}
      <p><strong>${t("incoming")}</strong><br><span class="record-value">${esc(label)}</span></p></dd></div>`;
    })
    .join("")}</dl>`;
}

async function openDefinition({ id, revision }) {
  await refresh(true);
  const list = $("definitions");
  const container = list.closest("details");
  if (container) container.open = true;
  const definition = [...list.querySelectorAll("[data-workflow-id]")].find(
    (row) => row.dataset.workflowId === id && row.dataset.revision === revision,
  );
  definition?.focus();
}

const studio = workflowStudio($("workflow-studio"), {
  advanced: true,
  escape: esc,
  chinese: () => chinese,
  translate: t,
  inspect: (form) => api("studio-inspect", { form }),
  open: (selection) => api("studio-open", selection),
  validate: (model, automation, base, register) =>
    api(register ? "studio-register" : "studio-validate", {
      model,
      automation,
      base,
    }),
  save: async (form, title) => {
    download(
      (title
        .trim()
        .replace(/[^\p{L}\p{N}_-]+/gu, "-")
        .slice(0, 80) || "workflow") + ".veraflow",
      form,
      true,
    );
    return true;
  },
  exportWorkflow: (workflow) =>
    download(
      workflow.id + "-" + workflow.revision + ".workflow.json",
      workflow,
    ),
  registered: () => refresh(true),
  createInstance: ({ id, revision }) => perform("create", [id, revision]),
  openDefinition,
  attach: async ({ id, revision, key }) => {
    const value = await api("studio-open", { id, revision });
    if (value.revisionKey !== key) throw Error("studioDraftBaseChanged");
    return builder.show(dashboardState.definitions, {
      workflow: id,
      workflowRevision: revision,
    });
  },
});

const builder = destinationBuilder({
  api,
  pdfBytes,
  esc,
  translate: t,
  chinese: () => chinese,
  fileText,
  download,
  studioReturn: (revision) => studio.show(revision, true),
  openDefinition,
  updated: async () => {
    await refresh(true);
    return dashboardState?.definitions;
  },
});

async function perform(action, args) {
  const [id, secondary, third] = args;
  const update = (name, payload) => () => api(name, payload);
  switch (action) {
    case "studio":
      return studio.show();
    case "studio-edit":
      return studio.show({ id, revision: secondary });
    case "studio-complete":
      return dialog(
        "complete",
        "",
        update("execution", { id, transition: "complete" }),
        "complete",
      );
    case "destination-builder":
      await builder.show(dashboardState.definitions);
      return;
    case "provider-configure":
      return dialog(
        "providerConfigure",
        `<label>${t("providerCredentials")}<input name="credentials" type="file" accept=".json,application/json" required></label>`,
        async (data) =>
          api("collection-provider", {
            operation: "configure",
            credentials: await fileText(data.get("credentials"), 65536),
          }),
      );
    case "provider-operation":
      if (id === "forget")
        return dialog(
          "providerForget",
          `<p>${t("providerForgetHelp")}</p>`,
          () => api("collection-provider", { operation: id }),
          "providerForget",
        );
      if (id === "connect") {
        const { authorizationUrl } = await api("collection-provider", {
          operation: id,
        });
        const url = new URL(authorizationUrl);
        if (
          url.origin !== "https://accounts.google.com" ||
          url.pathname !== "/o/oauth2/v2/auth"
        )
          throw Error("providerInvalidReply");
        return dialog(
          "providerConnect",
          `<p>${t("providerSignIn")}</p><a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${t("providerOpenGoogle")}</a>`,
          null,
        );
      }
      runProviderAction("collection-provider", { operation: id });
      return;
    case "questionnaire-operation": {
      const operation = third === "retry-create" ? "create" : third;
      const run = (approved) =>
        runProviderAction("questionnaire", {
          id,
          requestId: secondary,
          operation,
          approved,
        });
      if (["publish", "close", "retry-create"].includes(third)) {
        const label =
          third === "publish"
            ? "questionnairePublish"
            : third === "close"
              ? "questionnaireClose"
              : "questionnaireResume";
        const confirm =
          third === "publish"
            ? "questionnairePublishConfirm"
            : third === "close"
              ? "questionnaireCloseConfirm"
              : "questionnaireRetryConfirm";
        return dialog(
          label,
          `${third === "publish" ? `<p>${t("questionnairePublishHelp")}</p>` : ""}
          <label class="confirmation"><input type="checkbox" required> ${t(confirm)}</label>`,
          () => run(true),
          label,
        );
      }
      return run(false);
    }
    case "questionnaire-copy":
      try {
        await navigator.clipboard.writeText(id);
        return dialog(
          "questionnaireCopyLink",
          `<p>${t("questionnaireCopied")}</p>`,
          null,
        );
      } catch {
        dialog(
          "questionnaireCopyLink",
          `<label>${t("respondentUrl")}<input id="respondent-copy" readonly value="${esc(id)}"></label>`,
          null,
        );
        $("respondent-copy").select();
        return;
      }
    case "destination-inspect": {
      const inspected = await api("destination-inspect", {
        id,
        revision: secondary,
      });
      return dialog(
        "destinationInspect",
        `<p>${t(inspected.authorized ? "destinationAuthorized" : "destinationAuthorizationRequired")}</p>
        <pre class="diagnostic-json" tabindex="0">${esc(JSON.stringify(inspected, null, 2))}</pre>`,
        null,
      );
    }
    case "destination-authorize": {
      const destination = third;
      const enabled = !destination.authorized;
      const label = enabled ? "destinationAuthorize" : "destinationRevoke";
      return dialog(
        label,
        `<p><strong>${esc(destination.name)}</strong> · ${t("destinationRevision")} ${esc(destination.revision)}</p>
        <p>${t("destinationWorkflowRevision")} ${esc(id)} · ${esc(secondary)}</p>
        <p class="record-value">${destination.kind === "pdf" ? esc(t("pdfTemplateHash") + " · " + destination.template) : esc(destination.url)}</p>
        <p class="record-value"><strong>${t("destinationFingerprint")}</strong><br><code>${esc(destination.fingerprint)}</code></p>
        ${enabled ? `<p>${t(destination.kind === "pdf" ? "pdfAuthorize" : "destinationScope")}</p>${destination.kind === "pdf" ? "" : `<p>${t("destinationSideEffects")}</p>`}${destination.pages ? `<p>${t("intermediateEffects")}</p><ol>${destination.pages.map(({ name, transition }) => `<li>${esc(name)}${transition ? " · " + esc(transition) : ""}</li>`).join("")}</ol>` : ""}<label class="confirmation"><input type="checkbox" required> ${t("destinationAcknowledge")}</label>` : ""}`,
        update("destination-authorization", {
          id,
          revision: secondary,
          fingerprint: destination.fingerprint,
          enabled,
          acknowledge: enabled,
        }),
        label,
      );
    }
    case "add":
      return dialog(
        "add",
        field("workflow", "workflow", "file") +
          field("form", "form", "file") +
          field("destination", "destinationFile", "file", false),
        async (data) =>
          api("add", {
            workflow: await fileText(data.get("workflow")),
            form: await fileText(data.get("form"), 4 * 1048576),
            ...(data.get("destination").size
              ? { destination: await fileText(data.get("destination")) }
              : {}),
          }),
      );
    case "create":
      return dialog(
        "create",
        field("source", "source", "file", false),
        async (data) => {
          const source = data.get("source");
          const instance = await api("create", {
            id,
            revision: secondary,
            ...(source.size ? { source: await fileText(source) } : {}),
          });
          return { createdInstance: instance.id };
        },
      );
    case "import":
      return dialog(
        "import",
        field("response", "response", "file"),
        async (data) => {
          const result = await api("import", {
            response: await fileText(data.get("response")),
            requestId: id,
          });
          if (result.status === "quarantined")
            throw Error(result.code ?? "invalidCollectionResponse");
          const feedback = {
            accepted: "importAccepted",
            duplicate: "importDuplicate",
            conflict: "importConflict",
          };
          $("feedback").textContent = t(feedback[result.status]);
        },
      );
    case "request":
    case "download": {
      const { request, setup } = await api(
        action === "request" ? "request" : "request-inspect",
        { id, requestId: secondary },
      );
      const filename = `request-${request.requestId}.json`;
      download(filename, request);
      $("feedback").textContent = t("requestDownloaded") + " · " + filename;
      if (action === "request")
        dialog(
          "request",
          `<p role="status">${t("requestDownloaded")} · <strong>${esc(filename)}</strong></p><p>${t(setup)}</p>`,
          null,
        );
      return;
    }
    case "link":
      return dialog("link", field("url", "respondentUrl", "url"), (data) =>
        api("link", { id, requestId: secondary, url: data.get("url") }),
      );
    case "close":
      return dialog(
        "close",
        `<p>${t("closeHelp")}</p>`,
        update("close", { id, requestId: secondary }),
        "close",
      );
    case "copy-json": {
      const instance = dashboardState.instances.find((item) => item.id === id);
      const payload = diagnosticPayload(instance);
      try {
        await navigator.clipboard.writeText(payload);
        $("feedback").textContent = t("jsonCopied");
      } catch {
        dialog(
          "copyJson",
          `<p>${t("jsonCopyManual")}</p>
          <label>${t("diagnosticJson")}<textarea id="diagnostic-copy" readonly rows="10"></textarea></label>`,
          null,
        );
        const input = $("diagnostic-copy");
        input.value = payload;
        input.focus();
        input.select();
      }
      return;
    }
    case "inspect-record": {
      const { fields } = await api("record-inspect", { id });
      return dialog("inspectRecord", recordView(fields), null);
    }
    case "values": {
      const { fields } = await api("record-inspect", { id });
      const editable = secondary
        ? fields.filter(({ id }) => secondary.includes(id))
        : fields.filter(
            ({ status }) => !["inapplicable", "deferred"].includes(status),
          );
      return dialog("values", valuesView(editable), async (data) => {
        const values = [...data].filter(([, value]) => value !== "");
        if (!values.length) throw Error("valuesNoChange");
        await api("values", {
          id,
          source: JSON.stringify(Object.fromEntries(values)),
        });
      });
    }
    case "values-json":
      return dialog(
        "valuesAdvanced",
        `<label>${t("valuesPrompt")}<textarea name="source" rows="5" required></textarea></label>`,
        (data) => api("values", { id, source: data.get("source") }),
      );
    case "verify":
      return dialog(
        "verify",
        `<p>${t("verificationHelp")}</p><strong>${esc(third)}</strong>
         <label>${t("candidate")}<textarea name="candidate" rows="3" required autofocus></textarea></label>`,
        async (data) => {
          const result = await api("verify", {
            id,
            field: secondary,
            candidate: data.get("candidate"),
          });
          if (!result.matched) throw Error("mismatch");
          $("feedback").textContent = t("verificationMatched");
        },
        "continue",
        true,
      );
    case "reveal":
      if (
        latestAttempt(
          dashboardState.instances.find((item) => item.id === id).attempts,
        )?.report?.pdf
      ) {
        const data = await pdfBytes("pdf-output", { id });
        downloadBlob(
          id + ".pdf",
          new Blob([data], { type: "application/pdf" }),
        );
      } else await api("reveal", { id });
      reviewOpened.add(id);
      return;
    case "execution-review": {
      const instance = dashboardState.instances.find((item) => item.id === id);
      const pdf = latestAttempt(instance.attempts)?.destination?.kind === "pdf";
      return dialog(
        "reviewExecution",
        `<p>${t(pdf ? "pdfInterruptedReview" : "executionReviewHelp")}</p>${attemptView(latestAttempt(instance.attempts), instanceLabels(instance))}
          <div class="actions">${instance.state === "uncertain" && !pdf ? button("reveal", "reveal", id) : ""}
          ${button("retry", "retry", id, instance.state)}</div>`,
        null,
      );
    }
    case "conflict": {
      const [{ response }, { fields }] = await Promise.all([
        api("response-inspect", { id, responseId: secondary }),
        api("record-inspect", { id }),
      ]);
      return dialog(
        "conflict",
        `${conflictView(fields, response.fields)}
        <label>${t("decision")}<select name="decision"><option value="keep">${t("keep")}</option><option value="accept">${t("accept")}</option></select></label>`,
        (data) =>
          api("resolve", {
            id,
            responseId: secondary,
            decision: data.get("decision"),
          }),
      );
    }
    case "retry":
      if (secondary === "failed") {
        await api("execution", { id, transition: "retry" });
        if ($("editor").open) $("editor").close();
        return;
      }
      return dialog(
        "retry",
        `<p>${t("executionReviewHelp")}</p><label class="confirmation"><input type="checkbox" required> ${t("acknowledge")}</label>`,
        update("execution", { id, transition: "retry", acknowledge: true }),
        "retry",
      );
    case "cancel":
      return dialog(
        "cancel",
        "",
        update("execution", { id, transition: "cancel" }),
        "cancel",
      );
    case "working": {
      const { form } = await api("record-working", { id });
      return download(`working-${id}.veraflow`, form, true);
    }
    case "record":
      return download(`record-${id}.json`, await api("record", { id }));
    case "test":
      await api("test", { id, revision: secondary });
      return dialog("test", `<p>${t("testPassed")}</p>`, null);
    case "stop":
      return api("stop", { enabled: id });
    case "pause":
      return api("pause", { id, enabled: secondary });
    case "execution":
      return api("execution", {
        id,
        transition: secondary,
        acknowledge: third,
      });
    default:
      return api(action, { id });
  }
}

document.addEventListener("click", async (event) => {
  const control = event.target.closest("button[data-action]");
  if (!control || pending) return;
  pending = true;
  $("feedback").textContent = "";
  control.disabled = true;
  try {
    await perform(control.dataset.action, JSON.parse(control.dataset.args));
    if (!$("editor").open) await refresh(true, control);
  } catch (error) {
    await refresh(true, control);
    if ($("editor").open) $("editor-error").textContent = errorText(error);
    else $("feedback").textContent = errorText(error);
  } finally {
    control.disabled = false;
    pending = false;
  }
});

$("edit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!editing || pending) return;
  pending = true;
  $("save").disabled = true;
  try {
    const result = await editing(new FormData(event.currentTarget));
    $("editor").close();
    await refresh(true);
    if (result?.createdInstance) {
      const target = $("instance-" + result.createdInstance);
      if (target) {
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        status.textContent = t("instanceCreated");
        target.prepend(status);
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      }
      $("feedback").textContent = t("instanceCreated");
    }
  } catch (error) {
    $("editor-error").textContent = errorText(error);
  } finally {
    $("save").disabled = false;
    pending = false;
  }
});
$("editor").addEventListener("close", () => {
  if ($("editor").open) return; // The same element can already hold a new dialog.
  editing = null;
  $("editor-fields").replaceChildren();
  if (!pending) void refresh();
});
$("dismiss").addEventListener("click", () => {
  if (!pending) $("editor").close();
});
$("editor").addEventListener("cancel", (event) => {
  if (pending) event.preventDefault();
});
$("unlock").addEventListener("submit", (event) => {
  event.preventDefault();
  key = $("access").value.trim();
  $("access").value = "";
  void refresh(true);
});
$("language").addEventListener("click", () => {
  chinese = !chinese;
  language();
  builder.render();
  void refresh(true);
});
language();
void refresh(true);
setInterval(() => {
  if (!pending) void refresh();
}, 3000);
