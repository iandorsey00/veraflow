# 以文本为主的工作流编写

[English](workflow-text-first.md)

编写定义前先选择获准的最简单方法。操作者可以按顺序手动转移已复核的答案时，使用[引导式填写](guided-entry.zh-CN.md)。需要本地收集和核验时，可使用人工工作流（`destination: null`）。传递方式已获准且预期复用值得投入时，再添加目标配置。[最优自动化](optimal-automation.zh-CN.md)

空白 VeraFlow 表单定义字段、说明、翻译、核验规则和输出。工作流 JSON 定义收集、转换和策略。目标定义描述已获批准的网页状态和精确映射。可以用 JSON 或 JSON5 编写定义，检查已注册修订版时会导出严格 JSON。CLI、工作流工作室和控制台共用同一套定义、校验和执行规则。

工作室适合日常编辑表单和输出。控制台用于监控收集、复核记录、授权固定修订版和处理执行中断。临时表单使用 **创建表单**，可复用的定义使用 **工作流工作室**。

## 试用虚构看房申请

在源码目录中安装 Node.js 24 和 Playwright Chromium。先在一个终端运行受控示例。

```sh
node --import tsx examples/source/multipage/serve.ts
```

在另一个终端检查表单如何显示，并校验完整的示例工作流。示例目标文件也可用作检查草稿。编写新目标时，检查阶段可以暂不映射最后一页。注册时仍须配置最后一页的映射。

```sh
vf_state=$(mktemp -d)
vf_example=examples/source/multipage

scripts/veraflow workflow-discover http://127.0.0.1:8766/normal/tour \
  --destination "$vf_example/tour.destination.json" \
  --acknowledge --state "$vf_state" --json-errors

scripts/veraflow workflow-validate "$vf_example/tour.workflow.json" \
  "$vf_example/tour.vf" --json-errors

scripts/veraflow workflow-add "$vf_example/tour.workflow.json" \
  "$vf_example/tour.vf" --state "$vf_state"

scripts/veraflow workflow-inspect tour --revision 1 --state "$vf_state"
```

在 Windows 上，请为 `--state` 使用新的临时目录，并通过 `node scripts/veraflow` 运行 CLI。如果工作流通过指纹引用独立目标文件，校验时使用 `workflow-validate --destination FILE`。校验 PDF 目标时请使用包含固定资源的状态目录。

[工作流](../examples/source/multipage/tour.workflow.json)内嵌[目标定义](../examples/source/multipage/tour.destination.json)，并搭配[简体中文示例问卷](../examples/source/multipage/tour.vf)。检查先报告无映射字段的 Listing 页面和候选按钮 `#open-tour`，随后在同一网址报告 Tour notes 和精确标签 `Notes`。表单将稳定 ID `notes` 映射到该控件，要求独立核验，并向答题者显示「看房备注」。

检查会访问起始网址，也可以按照草稿执行明确批准的仅导航步骤。JSON 结果包括实际观察到的控件、定位器候选、身份标记和转页候选。检查遇到首个已有映射的页面或最后一页后停止。确认参数表示同意联系指定目标。请仅检查您获准访问的网站与交互。检查结果省略已填值，并阻止非 GET 请求和跨源流量。获准的 GET 或交互仍可能产生外部影响。正式执行另需工作流授权和独立核验。浏览器在交互期间关闭时，请先检查目标是否已保存信息，再确认重试。

要体验后续流程，请运行 `workflow-worker --state "$vf_state" --dashboard-port 0` 并打开终端显示的控制台。创建实例，准备离线请求，在 VeraFlow Web 打开并导出独立问卷。填写虚构信息后导入答复，完成独立核验，授权精确的目标指纹，再将执行加入队列并复核填写结果。`workflow-status` 显示状态和读回结果，`workflow-record` 导出私有的已校验记录。最终提交由操作员完成。

## 交互检查

在本地工作进程控制台打开 **目标配置向导**，输入已获准访问的网址，然后选择 **打开检查浏览器**。此时无需加载核流表单或创建映射。在上述本地示例中使用 `http://127.0.0.1:8766/normal/tour`。

1. 选择 **记录当前状态**，保存列表页面的观察结果。
2. 选择 **手动操作**，在检查浏览器中点击 **Open tour form**。在 Notes 显示后再次选择 **记录当前状态**。
3. 选择 **复制检查 JSON**。剪贴板不可用时可选择 **下载检查 JSON**。只需分享当前状态时，可直接复制而无需先记录。

报告按记录顺序保存最多八个状态。同一网址可以包含多个状态。报告列出控件、选项、身份标记和转页候选。这些是观察结果，可以用来提出映射和转页建议，执行前仍需人工复核和单独授权。报告省略输入值、浏览器会话凭据和网址查询参数。共享前请复核网页提供的标签及选项。如果目标拒绝或限制访问，请停止检查。

## 使用外部 AI 助手

提供规范、获准访问的网址、答题语言、您的说明以及已经过复核的检查报告。让助手拟写普通 .vf 表单和 JSON 或 JSON5 工作流，并区分以下信息。

- **实际观察**来自检查结果。共享前请复核标签、选项、定位器和身份标记。
- **建议**包括字段含义、翻译、预期导航和映射。让助手标出不确定的映射并保留未知项。
- **批准**表示人工已复核问卷措辞和映射含义。先校验文件，再注册修订版。执行授权始终绑定精确的目标指纹。
- **已核验**表示实际完成了运行时核验和读回，结果适用于检查时刻。

请勿在 AI 提示中包含私人答复、会话信息或凭据。CLI 和工作进程均在本地运行，无须 AI 服务。参阅[命令行指南](cli.zh-CN.md)、[目标规范](multipage-destinations.zh-CN.md)和[工作流自动化指南](workflow-automation.zh-CN.md)。
