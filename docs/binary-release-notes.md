## Desktop and CLI 0.29.0

VeraFlow fills supported controls on a configured single page after explicit authorization and independent verification. Configurations can use JSON or JSON5 and pin the destination’s revision and SHA-256 fingerprint. The worker records write intent in SQLite before acting and reads back the final values. An interrupted or uncertain attempt requires informed operator review before retry. Existing workflow databases require no migration.

The dashboard restores direct offline-response import, retains request downloads, and separates incomplete readback from zero mismatches. [Configuration and setup](https://github.com/iandorsey00/veraflow/blob/main/docs/configurable-destinations.md)

A site may autosave or transmit information before manual submission. Closing Chromium cannot undo external effects, and readback is a point-in-time check. Automated login, CAPTCHA bypass, multipage navigation, website discovery, and automatic submission are outside this release. Complex widgets may be unsupported.

The CLI and worker run from source. Google Forms REST remains compatible with VeraFlow Integrations v0.2.0. Web v0.6.1 is distributed separately. macOS bundles use ad hoc signing and may need per-app authorization. Windows remains publisher unsigned. Compare downloads with `SHA256SUMS.txt`. Updater artifacts carry the existing VeraFlow signatures.

## 桌面版和命令行 0.29.0

核流在获得明确授权并完成独立核验后，填写单个配置页面上受支持的控件。支持 JSON 或 JSON5 配置，并固定目标修订版和 SHA-256 指纹。后台进程在操作前将写入意图保存到 SQLite，并读回最终结果。中断或结果不确定时，必须人工复核后重试。现有工作流数据库无需迁移。

面板恢复了离线答复的直接导入和请求下载，并区分读回未完成和零差异。[配置与安装](https://github.com/iandorsey00/veraflow/blob/main/docs/configurable-destinations.zh-CN.md)

网站在手动提交前也可能自动保存或传输信息。关闭 Chromium 无法撤销外部副作用，读回仅反映检查当时的状态。本版不支持自动登录、绕过验证码、多页导航、网站发现或自动提交。复杂控件可能不受支持。

命令行和后台进程从源码运行。Google Forms REST 仍兼容 VeraFlow Integrations v0.2.0。网页版 v0.6.1 单独发布。macOS 安装包使用临时签名，可能需要对应用单独授权。Windows 安装包仍无发布者签名。请使用 `SHA256SUMS.txt` 核对下载文件。更新包继续使用核流现有签名。
