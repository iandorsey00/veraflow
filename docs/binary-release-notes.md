## Desktop and CLI 0.30.0

Use **Workflows → Destination builder** to inspect a single page in an isolated Chromium context, map controls to a VeraFlow form, and validate, export, or register the configuration. The builder shows incomplete choice mappings and target conflicts beside the editor. It verifies the live selection before saving and requires separate authorization for a new workflow revision. [Destination builder](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.md)

The site may save data before submission. Check the destination before retrying an uncertain attempt.

Installed Safari may report a CSP warning when inserting native controls with no inline CSS. Keep the security policy enabled. [Safari reproduction](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.md#safari-acceptance-and-csp-compatibility)

Existing workflow databases and destination definitions require no migration. The CLI and worker run from a source checkout with Node.js 24 and Playwright Chromium. Web stays at v0.6.1 and Integrations at v0.2.0. macOS preview packages use ad hoc signing without Developer ID or notarization, and Windows packages are publisher unsigned. Compare downloads with `SHA256SUMS.txt`. Updater artifacts use the established VeraFlow signatures.

## 桌面版和命令行 0.30.0

通过 **工作流 → 目标配置向导**，在独立的 Chromium 会话中检查单个网页，将控件映射到核流表单，并验证、导出或注册目标配置。向导在编辑器旁显示未完成的选项映射和目标冲突。保存前会核对浏览器中的当前选择。新的工作流修订版需要单独授权。[目标配置向导](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.zh-CN.md)

网站可能在提交前保存数据。结果不确定时，请先检查目标再重试。

插入不含内联 CSS 的原生控件时，Safari 可能报告 CSP 警告。请保留安全策略。[Safari 复现步骤](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.zh-CN.md#safari-验收与-csp-兼容性)

现有工作流数据库和目标定义无需迁移。命令行和后台进程从源码运行，需要 Node.js 24 和 Playwright Chromium。网页版保持 v0.6.1，Integrations 保持 v0.2.0。macOS 预览安装包使用临时签名，尚无 Developer ID 签名或公证。Windows 安装包无发布者签名。请使用 `SHA256SUMS.txt` 核对下载文件。更新包继续使用核流现有签名。
