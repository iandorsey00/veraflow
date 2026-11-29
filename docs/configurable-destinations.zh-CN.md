# 可配置的工作流目标

[English](configurable-destinations.md)

[多页目标](multipage-destinations.zh-CN.md)介绍按顺序配置页面、转页授权和中断恢复。

在工作流中通过[目标配置向导](destination-builder.zh-CN.md)学习如何以交互方式选取控件、配置映射并导出目标。

第三阶段 A 支持在单一配置页面上填写受支持的控件。可使用桌面版的 **工作流** 或从源码运行的命令行和后台进程。之前的虚构就业流程继续使用内置适配器。Google Forms 和离线采集仍生成相同的原生答复。后台进程需要 Node.js 24 和 Playwright Chromium。

## 编写目标配置

参阅完整的[住房示例](../examples/source/destinations/housing.destination.json)和[就业示例](../examples/source/destinations/employment.destination.json)。运行 `scripts/veraflow workflow-destination FILE` 校验 JSON 或 JSON5，并输出规范化的 SHA-256 指纹。机器交换使用严格的 UTF-8 JSON。未知属性、重复键及不支持的版本均会报错。

| 属性                     | 用途                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `format`、`version`      | `"veraflow-destination"` 与整数 `1`。                                                                                                 |
| `id`、`revision`、`name` | 稳定的目标 ID、不可变的修订版字符串与显示名称。ID 和修订版以 ASCII 字母或数字开头，最多 64 个字符，可包含字母、数字、连字符和下划线。 |
| `url`                    | 精确的规范网址，禁止含有凭据、查询参数或片段。使用 HTTPS。测试页面可用指向 `127.0.0.1` 的 HTTP。                                      |
| `identity`               | 精确的页面 `title` 与匹配唯一标记的 CSS `selector`。                                                                                  |
| `fields`                 | 按顺序执行的操作。每项具有唯一的原生 `fieldId`、`locator` 和 `action`，对应字段须存在于工作流表单中。                                 |
| `timeouts`               | `fieldMs` 为 100 至 10,000 毫秒，`runMs` 为 `fieldMs` 至 120,000 毫秒。                                                               |
| `ready`                  | 可选的 CSS 选择器，用于在最终读回前等待唯一可见标记。标记应在页面更新完成后出现。                                                     |
| `policy`                 | 必须为 `readback: "required"`、`submission: "manual"`、`navigation: "exact"` 和 `sideEffects: "authorization-required"`。             |

使用 `{"by":"label","value":"Candidate name"}` 精确匹配可访问标签，或使用 `{"by":"css","value":"#candidate"}` 匹配稳定的 CSS 选择器。建议使用稳定 ID 或数据属性，避免按位置查找。目标必须唯一、可见、可用并兼容操作。单选操作会结合定位器与控件明确的选项值。组选择器可匹配多个单选控件，但选项值只能匹配一个。

- `fill` 替换文本、邮件地址、网址、电话、搜索输入框或文本域的内容。文本输入框可保留 `+001.250e2` 等精确数字文本。
- `select` 按值选择单选下拉控件中的一个可用选项。`radio` 选中匹配的单选按钮。`checkbox` 按精确字符串 `"true"` 或 `"false"` 设置复选框状态。
- `valueMap` 将原生字符串或选项 ID 映射为目标字符串。使用映射时，每个适用值都必须有对应项。核流保留 Unicode 和前导零。
- `when: { "fieldId": "has_pets", "equals": "true" }` 引用前面的无条件必填字段。条件比较映射前的原生值。缺少控制字段或必填输入会阻止运行。`optional: true` 表示输入缺失时此操作不适用。
- 对条件字段或可选字段使用 CSS，以便检查隐藏控件。不适用的字段必须不存在或为空。`onInapplicable: "clear"` 可清空可见且可编辑的文本，或取消勾选可见且可编辑的复选框。危险或隐藏的非空值需要人工复核。可能变为不适用的单选组应通过选择器覆盖所有选项。
- 在前序操作后才出现的字段使用 `dynamic: true`。核流在写入前检查静态控件，并在限定时间内等待适用的动态控件。多义匹配会报错。写入前会用浏览器检查所有已配置选择器的语法。

可让 AI 根据虚构的 HTML 和本说明草拟配置，再人工核对定位器、条件、来源和映射。运行时按配置和已复核的记录执行固定操作。

## 固定配置、授权与复核

可将完整的目标定义嵌入工作流的 `destination`，也可使用 `{"adapter":"playwright-form","id":"…","revision":"…","fingerprint":"…"}` 引用单独文件。引用文件时，在 **添加定义** 中选中目标文件，或为 `workflow-add` 添加 `--destination FILE`。核流随工作流修订版保存解析后的配置及指纹。修改原文件不会改变排队中或待恢复的运行。变更时请提高目标及工作流修订版，重新导入并新建实例。旧实例继续使用原固定版本。文件缺失或指纹不符会阻止注册或运行。如果本机状态缺失固定的工作流修订版，请从备份恢复。现有数据库无需迁移。

通过工作流定义的 **更多操作 → 查看目标配置** 核对映射。授权适用于此确切的工作流修订版及目标指纹的后续实例。修订版或目标发生变更时需另外授权。可在面板中授权，或运行 `workflow-authorize WORKFLOW REVISION FINGERPRINT --acknowledge`。使用同一命令加上 `--revoke` 可撤销。授权涵盖打开页面和填写触发的可能副作用。自动工作流仍须通过校验与独立来源核验。使用 **测试目标** 或 `workflow-test` 可在不提供记录的情况下检查页面身份和选择器。这会加载页面及允许的 GET 资源，请使用获准的测试页面。

**网站可能在提交前自动保存。** 浏览器存储、同源请求及网站代码可能在控件改动时保存数据或创建草稿。只为你信任且适合接收记录的网站授权。核流每次在启用沙盒的 Chromium 中使用新的上下文，并在浏览器请求路由中阻止跨源请求、重定向、WebSocket、服务工作线程、经路由的子框架请求和自动弹窗。自动填写期间，主页面必须保持精确网址。选择 **复核已填写页面** 后，可在临时上下文中进行同源导航。此策略约束核流的浏览器路由，无法证明站点如何使用已接收的数据、阻断所有浏览器通信机制，或替代操作系统网络限制。后台进程不会提供凭据、处理验证码、点击提交或自动操作其他页面，也不会复用已有浏览器资料。

**最近一次自动填写** 显示目标及修订版。**字段操作** 区分计划、跳过、已尝试、已应用、已读回以及一致或不一致。控件操作开始前，核流先将写入意图保存到 SQLite，浏览器操作返回后再保存已应用状态。报告保留字段 ID 和结果，无输入值。操作返回成功或读回不一致均可能已产生副作用。读回是所有操作结束后的即时比较，与来源核验相互独立。

预检错误可在纠正后重试。部分写入、意外导航、读回不确定或运行中断后，请先检查目标与可能已保存的草稿，再明确重试。核流不会自动重放不确定的运行。正常关闭可以取消操作并保存中断报告。强制终止可能只留下已提交的检查点和未完成的运行记录。新的后台进程将该运行恢复为结果不确定。仅重启或重新启用不会重放。重试前必须确认接受重复副作用的风险。关闭或重启后，之前的浏览器可能无法打开，请直接到目标站点检查已保存的信息或草稿。请使用站点本身的复核及提交控件。**标记为已完成** 记录本地复核决定，不代表外部提交已完成。多页流程、浏览器登录、任意点击或脚本、复杂定制控件和站点发现不在本阶段范围内。

## 虚构目标示例

请使用虚构数据和独立的本机状态目录。测试服务器只接受内置路由，不提供私有记录下载。

1. 在核流源码目录的一个终端执行 `node examples/source/destinations/serve.ts`，然后在另一个终端执行：

   ```sh
   npm ci
   npx playwright install chromium
   STATE="$(mktemp -d)"
   DEMO=examples/source/destinations
   scripts/veraflow workflow-add "$DEMO/housing.workflow.json" "$DEMO/housing.vf" --destination "$DEMO/housing.destination.json" --state "$STATE"
   scripts/veraflow workflow-add "$DEMO/employment.workflow.json" "$DEMO/employment.vf" --destination "$DEMO/employment.destination.json" --state "$STATE"
   scripts/veraflow workflow-worker --state "$STATE"
   ```

2. 打开后台进程输出的私有面板地址。新建住房实例，提供 `housing.source.json`，并用独立参考核验虚构姓名。确认后台进程等待授权。查看目标配置并明确授权。检查已有值被替换，宠物详情延迟出现，预算保留 `+001.250e2`，且读回通过。确认 **AUTOSAVED** 与 **Not submitted** 可同时出现。选择 **复核已填写页面**，只手动提交虚构表单。
3. 用 `employment.source.json` 创建就业实例。选择 **准备问卷**，在[核流网页版](../apps/web/README.zh-CN.md)打开下载的请求并导出离线问卷。输入虚构职位 `软件架构师`，保存答复，在等待答复的实例中选择 **导入答复**。问卷状态旁仍可下载请求。在答复收件箱再次导入，确认收到了重复答复提示且没有重复运行。单独授权就业目标，使用独立参考核验职位。检查已填页面和运行摘要。
4. 停止后台进程，再用同一 `--state` 重启。确认已完成的运行报告仍在，两份答复均未触发重放。要测试异常，请复制住房配置，提高目标修订版，并将网址改为同一本机来源下的 `/housing-late.html`、`/housing-navigation.html`、`/housing-missing.html` 或 `/housing-stale.html`。每个网址使用单独的目标修订版。通过 `workflow-destination` 生成指纹，更新工作流中的固定引用和修订版。导入并授权新版本，旧实例保持原版本。延后修改应显示预算不一致，导航应中断，动态控件消失应保留部分填写记录。测试残留值时，将记录副本中的 `has_pets` 改为 false，确认隐藏的旧宠物详情触发异常。
5. 在核流源码目录运行确定性的中断测试。测试启动独立后台进程及专用 Chromium 浏览器，使用本机测试页面和临时 SQLite 数据库。在五项操作已应用后强制终止该后台进程，随后启动替代进程并检查报告和重试限制。

   ```sh
   npm ci
   npx playwright install chromium
   node --import tsx --test tests/worker-process.ts
   ```

署名修正适用于网页版 v0.6.1 的新导出文件。已有 HTML 保留原页脚。
