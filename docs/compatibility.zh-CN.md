# VeraFlow 兼容性

[English](compatibility.md)

VeraFlow 修订版 `8c43c11` 定义了 `veraflow-collection-request` v1 和 `veraflow-collection-response` v1。参考文件包括 `src/core/collection.ts`、`src/core/exchange-json.ts`、`src/core/record-state.ts`、`src/core/source-record.ts`、`src/core/form.ts`、`tests/collection.test.ts` 和 `apps/web/docs/collection.md`。运行 `npm run check:contract -- ../veraflow` 可与指定版本的原生读取和校验逻辑对照。

- 请求使用严格的 UTF-8 JSON，可带一个开头的 BOM，总大小最多 1 MiB（包含 BOM）。拒绝重复键（包括转义后相同的键）、未知属性、超过 12 层的嵌套，以及非有限 JSON 数值。
- 原生请求允许 1–1,000 道题，选择题最多 100 个选项。适配器每份表单最多 150 道题，题目标题最多 300 个 UTF-16 代码单元，说明最多 900 个。字段 ID 或选项映射较长时，题量还未达到上限也可能超出存储限额，请在 VeraFlow 中拆分请求。
- 选项标签必须单行、无首尾空白，在 NFC 规范化后各不相同且最多 300 个 UTF-16 代码单元。导出时用原始登记标签查找稳定选项 ID。登记后修改题目、选项或必填设置可能导致导出失败。
- 答复 JSON 最大为 1 MiB，时间戳采用 UTC ISO 格式。非空值均以字符串保存。文件名为 `<requestId>_<responseId>.json`。答复 ID 沿用实验版本算法，为 `formId:submissionId` 的小写 SHA-256。
- 对象键的顺序、等价转义、JSON 标记之间的空白和开头的 BOM 不影响指纹。题目和选项顺序、标签及明确的答题设置会影响指纹。审核和核验仍由用户在 VeraFlow 中完成。

| 原生题型 | 表单控件 | 导出行为 |
| --- | --- | --- |
| `text` | 简答，明确允许多行时使用段落 | 应用原生文本布局规则 |
| `textarea` | 默认段落，明确设置 `multiline: false` 时使用简答 | 应用原生文本布局规则 |
| `email` | 带格式校验的简答 | 按原生邮箱格式复查 |
| `date` | 带 `YYYY-MM-DD` 提示和格式校验的简答 | 校验真实日历日期并保留 ISO 字符串 |
| `number` | 带数值格式校验的简答 | 校验有限小数和科学计数法，保留原字符串 |
| `boolean` | 单选 | 保存字符串 ID `true` 或 `false` |
| `radio` | 单选 | 保存稳定选项 ID |
| `dropdown` | 下拉列表 | 保存稳定选项 ID |

日期使用文本可避免地区和时区转换。Google 表单的校验用于初步检查，导出时还会应用完整原生规则，包括日期有效性、有限数值、Unicode 换行符、空行移除和必填校验。除原生标准化需要处理的情况外，适配器保留 Google 提供的字符串及换行形式。Google 将未答文本题返回为空字符串，省略未答选择题。适配器因此省略未填的选填项目，无法区分有意留空与未填写。选填项的非空原始答复若标准化为空字符串，仍以空字符串导出。

### 运行限制

- Apps Script 的属性单项上限为 9 KB，属性库总上限为 500 KB。每份新问卷需要一个提交触发器，定时恢复也需要一个。每用户、每脚本最多有 20 个触发器，其他用途的触发器也计入。账号配额和服务状况可能进一步限制处理量。[Google Apps Script 配额](https://developers.google.com/apps-script/guides/services/quotas)
- 新草稿需要使用支持发布的 Google 表单。旧版表单也可以使用原有的“接收答复”开关。问卷的发布和填写权限独立于私有管理页面。
- Apps Script 的表单接口按起始时间返回答复数组，无法在服务端指定分页大小。恢复会限制每批的**处理量**并保存进度，但答复量过大时仍可能遇到读取、运行时间或云端硬盘配额限制。大规模采集可拆分成多份短期问卷。[Apps Script 表单接口](https://developers.google.com/apps-script/reference/forms/form)
- Google 表单和云端硬盘在 Google 的基础设施上处理和保存信息。匿名填写链接无法证明答复者身份。不适合云端采集时，可使用 VeraFlow 的本地流程。
