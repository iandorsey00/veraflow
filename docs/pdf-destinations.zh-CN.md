# 可填写 PDF 目标

[English](pdf-destinations.md)

[可视化 PDF 目标](visual-pdf-destinations.zh-CN.md)说明如何在不可填写的 PDF 或扫描件上放置字段。

工作流后台进程可以使用已核验的核流记录填写本地 AcroForm。打开**工作流 → 目标配置向导**，选择**可填写 PDF**，再选择空白核流表单或已注册的工作流修订版以及 PDF 模板。将各 PDF 控件映射到原生字段。选择控件按原生选项 ID 显式映射到 PDF 选项。若 ID 或标签可唯一匹配，向导会预选该选项。未映射的字段保留原值。

选择**复核目标**检查映射和模板标识，再选择**注册工作流**。提供数据后，完成所需的独立核验，授权确切的目标修订版，然后将任务加入队列。PDF 生成需要从源码运行的后台进程和 Node.js，无需启动 Chromium，也无需 Pandoc 或 XeLaTeX。

## 文件与复核

- 支持文本、多行文本、复选框、单选按钮组、下拉列表与单选列表。识别时使用完整的字段名称，有提示文本时也会显示。只读、隐藏、分格、富文本、多选、按钮和空白签名字段保持原样。不支持 XFA、加密或已签名的 PDF、字段结构含糊的 PDF，以及含动作、附件或外部内容的 PDF。请使用可信来源提供的无活动内容可填写副本。
- 后台进程将上传的文件保存在状态目录下的 `pdf-assets` 中。模板与可选外观字体的 SHA-256 都包含在目标指纹中。移动原文件不会影响已注册目标。更换 PDF 时，请上传新文件，为目标和工作流创建新的修订版，并重新授权。生成前会检查已保存的文件哈希。迁移配置时，请保留导出的 JSON 以及原始 PDF 和字体。在新状态目录中选择原生表单、上传原文件，再使用**高级 → 导入 PDF 目标设置**。完整备份应包含数据库及两个 PDF 目录。PDF 与字体的上传上限均为 4 MiB。
- Helvetica 支持常见西欧字符。其他文字可在**高级**中添加可嵌入的单个 TrueType 或 OpenType 外观字体。核流检查缺少字形和可能的溢出，检测到问题时停止。无法保证各种文字排版、阅读器显示行为或所有裁切情况。请先**下载 PDF 以复核**，在 PDF 阅读器中检查后再完成实例。
- 输出以原子方式写入后台进程状态目录下的 `pdf-output/<实例 ID>.pdf`。原模板保持不变，已有输出不会被覆盖。下载前校验输出文件摘要。生成后的字段仍可编辑。最终复核与提交由操作者完成。
- 报告列出尝试填写、已填写、已读回、不匹配、跳过和不支持的字段。结构读回会重新打开生成的文件并检查已保存的值和外观数据，无法证明特定阅读器中的显示效果。中断后，请先到预期路径检查是否已有结果。结果不确定的任务不会自动重放。若文件已存在，核流会保留该文件。如需使用更正后的数据重新生成，请创建新实例。

## 虚构 PDF 示例

请在仓库中使用新的状态目录启动独立的后台进程，以隔离虚构记录。打开终端显示的控制面板链接。

```sh
npm ci
vf_state=$(mktemp -d)
./scripts/veraflow workflow-worker --state "$vf_state" --dashboard-port 0
```

在 PowerShell 中，请在临时目录下选择新路径作为 `--state`，并使用 `node scripts/veraflow` 启动后台进程。

1. **配置目标。** 选择**可填写 PDF**，加载 [housing.vf](../examples/source/pdf-destination/housing.vf) 与 [housing.pdf](../examples/source/pdf-destination/housing.pdf)。将申请人、预算、房屋类型、家具选项、宠物、复核队列及备注映射至对应原生字段。将 Furnished 与 Unfurnished 的 PDF 选项设为 `F` 与 `U`，然后复核、导出并注册。
2. **核验并授权。** 选择**创建实例**，加载 [housing.source.json](../examples/source/pdf-destination/housing.source.json)。使用 `Zoë Exemple` 独立核验申请人，授权目标指纹并加入自动填写队列。确认已读回七个字段且零项不符。
3. **复核结果。** 下载并打开生成的 PDF。检查 `+001.250e2`、Apartment、Furnished、未勾选的 Pets、Priority 及两行备注。确认原 PDF 仍保留初始值，再将实例标为完成。

专项回归命令：

```sh
node --import tsx --test tests/pdf-destination.test.ts && npm run test:ui -- --workers=2 pdf-destination
```

[第 5 阶段后续事项](pdf-phase-5.zh-CN.md)
