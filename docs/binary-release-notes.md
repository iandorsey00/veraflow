## Desktop and CLI 0.34.0

**Guided Entry** turns the current form record into a reusable answer sheet in the destination’s order. Collect answers in one language, reuse known values from a prefilled form or an existing JSON export, and transfer the prepared answers yourself. **Copy & advance** moves only after the clipboard write succeeds. Manual selections and checkpoints stay under operator control. Source verification and copied status remain distinct.

Use the fictional bilingual renter example to try known-value reuse, a questionnaire for missing information, a configured transformation, and independent verification. [Guided Entry walkthrough](https://github.com/iandorsey00/veraflow/blob/main/docs/guided-entry.md)

Web 0.6.3 reads the optional `manualSections` settings from the same forms and keeps offline collection. The Guided Entry sheet runs in Desktop. VeraData can still supply records through the existing JSON interface. Integrations remains at 0.2.0. The CLI and workflow worker run from the source checkout with Node.js 24.

macOS bundles use ad hoc signing and have no Developer ID signature or notarization. The Windows installer has no publisher signature. Compare downloads with `SHA256SUMS.txt`. Update artifacts use the established VeraFlow signing key.

## 桌面版和命令行 0.34.0

**引导式填写**将当前表单记录转换为按目标顺序排列的可复用答复清单。可用一种语言收集答复，从预填表单或已有 JSON 导出复用已知值，再手动转移准备好的答复。**复制并前进**会在写入剪贴板成功后才前进。手动选择和检查点由操作员掌控。来源核验与复制状态分别显示。

虚构双语租客示例演示了复用已知值、用问卷收集缺失信息、应用配置的转换和独立核验。[引导式填写指南](https://github.com/iandorsey00/veraflow/blob/main/docs/guided-entry.zh-CN.md)

Web 0.6.3 可读取同一表单中的可选 `manualSections` 设置，并继续支持离线收集。引导式填写清单位于桌面版。VeraData 仍可使用现有 JSON 接口提供记录。Integrations 保持 0.2.0。命令行和工作进程使用 Node.js 24 从源码运行。

macOS 应用包采用临时签名，尚无 Developer ID 签名或 Apple 公证。Windows 安装包无发布者签名。请使用 `SHA256SUMS.txt` 校验下载文件。更新包使用现有的 VeraFlow 更新签名密钥。
