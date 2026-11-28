# Google 表单适配器

[English](google-forms.md)

## 本地开发

修改或部署前请运行检查。

```sh
cd ~/dev/veraflow-integrations
npm ci
npm run check
npm run check:contract -- ../veraflow
```

`npm run check` 检查服务器脚本是否符合 Apps Script 语法要求、是否引用不可用的浏览器或 Node.js 全局 API，并检查管理页面 JavaScript，运行格式单元测试及模拟 Google 表单、云端硬盘、锁、属性和触发器的集成测试。无需登录 Google。可选的兼容性检查读取 VeraFlow `8c43c11` 的临时快照，需要本地仓库包含该修订版并已安装依赖。

部署源代码位于 `google-forms/`，服务器使用 Apps Script V8。Momoa 已内置。如需从固定 npm 版本重新生成，请在仓库根目录运行以下命令。生成脚本会先核对原始发布文件的 SHA-256，再用固定版本的 esbuild 将代码转换为 ES2020，并显式转换类字段、私有成员和静态初始化块。生成器会先检查输出，再写入文件，并保留 `momoaParse_` 接口。Apps Script 使用仓库中的生成文件，无需在部署端安装构建工具。隔离项目中的 clasp 推送和验收可验证 Google 的实际解析器及服务行为。[Apps Script V8 限制](https://developers.google.com/apps-script/guides/v8-runtime?hl=zh-cn#v8_runtime_limitations)

```sh
momoa_work=$(mktemp -d)
npm pack @humanwhocodes/momoa@3.3.13 --pack-destination "$momoa_work"
tar -xf "$momoa_work/humanwhocodes-momoa-3.3.13.tgz" -C "$momoa_work"
node scripts/vendor-momoa.cjs "$momoa_work/package/dist/momoa.cjs"
npm run check
```

## 全新安装与真实环境验收

使用一个独立的测试项目，由部署账号拥有触发器和答复文件夹。无需原实验账号、表单或文件夹。部署账号须具备创建 Google 表单及 Apps Script 网页应用的权限。

1. 在部署账号的 [Apps Script 用户设置](https://script.google.com/home/usersettings)中启用 **Google Apps Script API**。安装 clasp 3.4.1 并以该账号授权登录。请妥善保管 OAuth 客户端文件、凭据和脚本 ID。清单中的运行权限与 clasp 管理源代码的授权各自独立。
2. 从仓库根目录将部署文件复制到新的目录。检查 clasp 是否只列出清单、管理页面和四个 JavaScript 文件。`clasp push` 会替换目标项目源代码。
3. 打开 Apps Script 编辑器，在**服务**中确认 **Drive API v3**。手动运行一次 `setupResponseFolder` 完成授权，并创建私有文件夹 **VeraFlow Collection Responses**。如果项目使用标准 Google Cloud 项目，也需要在该项目启用 Drive API。以后运行时会沿用现有文件夹。[Google 高级服务](https://developers.google.com/apps-script/guides/services/advanced)
4. 在编辑器中选择**部署 → 新建部署 → 网页应用**。将**执行身份**设为**我**，将**谁有权访问**设为**仅限自己**。使用部署账号打开 `/exec` 链接，需要时在管理页面设置定时恢复。管理链接请保密，仅向答复者发送具体问卷的填写链接。

```sh
cd ~/dev/veraflow-integrations
npm ci
npm run check
npm install -g @google/clasp@3.4.1
clasp login
integration_repo="$PWD"
acceptance_dir=$(mktemp -d)
cd "$acceptance_dir"
clasp create-script --type standalone --title "VeraFlow Forms Acceptance"
cp "$integration_repo"/google-forms/{.claspignore,appsscript.json,Code.js,Exchange.js,Momoa.js,Recovery.js,Index.html} .
clasp show-file-status
clasp push
clasp open-script
```

清单授予 `forms` 用于问卷及答复，`drive.file` 用于适配器创建的文件夹及导出文件，`script.scriptapp` 用于触发器。网页应用以部署者身份执行并仅限本人访问。请使用同一账号维护，安装型触发器归创建它的账号所有。

### 验收步骤

1. 在已部署的管理页面上传[虚构请求](../examples/collection-request.json)，再上传一次。应返回同一问卷，且只有一个提交触发器。修改任意题目标签并保留请求 ID 后再上传，应报告冲突。
2. 确认问卷未发布。检查八种题型后，手动选择**发布**。设置测试所需的填写权限，再用另一账号或已退出登录的会话验证填写链接。确认其他账号无法访问**私有管理页面**。
3. 按[虚构答复](../examples/collection-response.json)填写。补充说明填写“第一行”、一个空行和“第二行”。分别选择 **是 / Yes**、**在职**和**西部 / West**，使用 `2024-02-29` 及 `+001.250e2`。检查导出的字段值和示例一致，并包含生成的答复 ID 和提交时间。可在[英文指南的验收检查](google-forms.md#acceptance-checklist)中复制自动比对命令。
4. 仅在测试项目中，从 Apps Script 触发器页面移除该表单的 `onCollectionSubmit`。再提交一份虚构答复，运行**运行恢复并检查触发器**，确认漏导的答复已写入，且只恢复一个提交触发器。重复运行**执行完整恢复**直至完成，文件数应保持稳定。
5. **关闭问卷**后确认无法再提交，已有文件仍保留，提交触发器被移除。再执行一次恢复检查，确认关闭的问卷没有被重新启用。如果设置了定时恢复，在对应间隔后通过 Apps Script 的**执行记录**查看。
6. 如需验证 Desktop 完整往返流程，请用一份虚构的私有工作记录创建并登记请求。上传、填写并导出，再将答复 JSON 导入原工作记录，审核并选择要应用的变更。静态示例没有对应的 Desktop 登记记录。

## 问卷与恢复流程

- **创建与发布。** 在 VeraFlow 生成采集请求并保存对应的私有工作记录。只上传请求 JSON。等待草稿登记完成，在 Google 表单编辑器中检查后手动发布。请勿上传私有记录、预填资料、VeraData 数据库、历史记录或凭据。分享前检查填写权限。
- **收集与审核。** 从私有答复文件夹下载 JSON，在 VeraFlow Desktop 的原工作记录中使用**导入采集答复**，然后人工审核。适配器不会自动导入、应用、核验或批准数据。
- **监控。** 刷新管理页面以查看状态、链接、提交触发器、最近扫描范围和脱敏错误。诊断信息可能显示稳定的答复 ID，用于关联预期导出文件。请仅在 Google 表单及已授权的答复文件夹中检查私有答复。
- **恢复。** **运行恢复并检查触发器**每次轮流检查最多三份问卷。可设置每 5、10、15、30 或 60 分钟运行同一流程。常规恢复从上次完成的扫描边界向前重叠 48 小时，并涵盖计划停用期间。**执行完整恢复**从历史起点开始，未完成时会续跑。超过重叠期才出现的答复可用完整恢复补查。每份问卷每批最多处理 25 份答复，以提交时间和提交 ID 持久记录进度。失败时游标停留在失败答复之前，修复问题后重试即可。定时恢复也会继续未完成的完整扫描。请保留原文件名和答复文件夹，以便去重。
- **关闭。** 关闭会取消发布，或在旧版表单中停收答复。完整恢复完成后才移除提交触发器。若扫描失败或未结束，问卷会保持**正在关闭**，请修复问题后重试。定时恢复可继续完成关闭，并在关闭后 48 小时内补查延迟答复。关闭后仍可手动恢复。VeraFlow 中的私有采集请求需要在 VeraFlow 内另行关闭。
- **停用或移除。** 关闭每份问卷并恢复剩余答复，关闭定时恢复，再到**管理部署**归档网页应用，并确认部署账号下已没有适配器触发器。请按需要保留原表单、导出文件和私有备份。适配器不会删除表单或答复文件。

## 故障排查

| 情况 | 处理方式 |
| --- | --- |
| 创建尚未完成 | 重新上传同一个请求以继续。创建期间保持草稿未发布，避免修改题目。 |
| 需要确认创建结果 | 在云端硬盘搜索标题含有请求 ID 的未发布草稿。如果找到，从 `/forms/d/<id>/edit` 复制表单 ID，关联草稿后重新上传。确认没有生成草稿后才清除中断记录。如果有多个候选，请核实所有者和内容后再选择。 |
| 文件夹缺失或导出失败 | 检查高级 Drive API、原文件夹的访问权限和服务配额，再运行恢复。恢复期间请保留答复文件夹及待完成导出的状态记录。 |
| 缺少触发器或已满 | 关闭已完成的问卷，或移除部署账号下不用的触发器，然后运行恢复检查。定时恢复也占用一个触发器名额。 |
| 答复无效、出现未知题目或选项 | 在 Google 表单中检查相关提交，并与原始请求对照。将被改动的列表或选项恢复原样。无法更正的答复可能需要重新提交或在本地 VeraFlow 跟进。手动处理原答复前请先将其保存到授权位置。恢复会停在出错的答复，适配器不会跳过或删除它。 |
| 请求 ID 冲突 | 使用原请求，或者在 VeraFlow 中生成带新 ID 的请求。旧实验版本的登记没有指纹，无法通过重新上传复用。 |
| `DRAFT_METADATA` | 待完成问卷的登记信息无效。请根据私有备份核对脚本属性，避免透露属性值，并保留实验 8 的 `REQUEST_FOLDER_ID` 属性。 |
| 定时恢复中断或延迟 | 检查触发器和 Apps Script 执行记录，然后在管理页面运行恢复。超出重叠时间的历史答复请使用完整恢复。 |

适配器会在调用 Google 表单前记录创建意图。如果表单已创建但 ID 未能及时保存，需要人工确认。创建、导出和关闭涉及多个 Google 服务，后续失败时，之前成功的步骤可能已生效。

## 升级与回滚

1. 先完成正在进行的实验，私下备份 Apps Script 源代码、部署版本、登记信息和答复文件夹资料。通过管理页面或脚本编辑器记录运行中的表单与触发器。不要将账号专用 ID 或含真实资料的备份提交到 Git。
2. 更新现有项目时，先私下确认绑定正确。从仓库进入 `google-forms`，运行 `clasp show-file-status`，准备就绪后执行 `clasp push`。在**管理部署**将私有应用更新至新版本。安装型触发器可运行项目最新保存代码，请选择维护时段。
3. 保留已有的 `FORM_…` 登记及 `RESPONSE_FOLDER_ID`。如果实验 8 项目仍有 `REQUEST_FOLDER_ID`，请保留该属性。适配器列出待完成问卷时会忽略这一旧属性，并保留其关联的 Google 云端硬盘文件夹。旧表单继续沿用原题目 ID 和答复 ID。新导出的旧表单答复会根据题目控件推断多行布局，并应用 v1 规则。关闭状态单独保存。更换问卷时应在 VeraFlow 创建带新 ID 的请求。
4. 回滚网页应用时，在部署界面切回旧版本。要回滚触发器代码，也需恢复项目保存的源代码。操作前暂停定时恢复和受影响的提交触发器。旧实验代码不理解新选项映射、请求指纹或已关闭状态。回滚期间请保持新表单未发布或暂停收集，避免让旧代码对混合登记重新安装触发器。保留登记、恢复进度和答复，供重新启用新版本时使用。重新开放问卷之前，确认网页应用和触发器各自使用的代码版本。

如需直接轮询 Forms REST API，请使用 [Forms REST 适配器](../forms-rest/README.zh-CN.md)。本文介绍手动 Apps Script 方案。
