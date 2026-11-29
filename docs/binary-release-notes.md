## Desktop and CLI 0.31.0

VeraFlow now fills approved pages in a fixed order, checks each page before advancing, and leaves final submission to the operator. The redesigned **Destination builder** shows page progress, supports draft recovery and page reordering, and explains what is needed to map conditional fields or approve intermediate controls. Existing single-page configurations and workflow databases require no migration. The CLI and workflow worker run from the source checkout. Web stays at 0.6.1 and Integrations at 0.2.0. [Multipage authoring](https://github.com/iandorsey00/veraflow/blob/main/docs/multipage-destinations.md)

External website compatibility remains unverified. Readback confirms the displayed values at the time of the check. It cannot establish permanent remote persistence. Intermediate controls can save or transmit data before final submission. Safari can still report a native-control CSP warning. [Safari compatibility note](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.md#safari-acceptance-and-csp-compatibility)

macOS packages use ad hoc signatures and have no Developer ID signature or notarization. The Windows installer has no publisher signature. Compare downloads with `SHA256SUMS.txt`. Updater packages carry VeraFlow’s existing update signatures.

## 桌面版和命令行 0.31.0

核流按固定顺序填写已获批准的页面，在继续前读取并核对当前页面，最终由操作者提交。重新设计的**目标配置向导**显示各页进度，支持恢复草稿和调整页面顺序，并提示配置条件字段或批准中间控件所需的信息。现有单页配置和工作流数据库无需迁移。命令行和工作流后台进程从源码运行。网页版保持 0.6.1，Integrations 保持 0.2.0。[多页配置](https://github.com/iandorsey00/veraflow/blob/main/docs/multipage-destinations.zh-CN.md)

外部网站兼容性尚未验证。读回仅确认核对当时页面显示的值，无法证明远端永久保存。中间控件可能在最终提交前保存或传输数据。Safari 仍可能报告原生控件的 CSP 警告。[Safari 兼容性说明](https://github.com/iandorsey00/veraflow/blob/main/docs/destination-builder.zh-CN.md#safari-验收与-csp-兼容性)

macOS 安装包使用临时签名，尚无 Developer ID 签名或公证。Windows 安装包无发布者签名。请使用 `SHA256SUMS.txt` 核对下载文件。更新包继续使用核流现有的更新签名。
