## Desktop and CLI 0.36.0

- Reuse a `.vfsp` source profile to read pasted tables and repeated text records. Save mappings per form, choose a record and review candidates before applying them. The MAXHUB Sales Model example supplies the serial and model while leaving Issue for the operator to fill from Problem description. [Source profiles](https://github.com/iandorsey00/veraflow/blob/main/docs/veraflow-language-reference.md#reusable-source-profiles)
- Paste directly from a browser to preview supported tables and reopen the last-used source profile with its saved mapping. Clipboard material stays in memory until review ends. Applied values become part of the working record.
- Refresh the desktop and browser icons. VS Code extension 0.8.0 adds JSON editing and schema validation for `.vfsp` files. [VS Code extension](https://github.com/iandorsey00/veraflow/tree/main/editors/vscode)

macOS bundles use ad hoc signing. Compare downloads with `SHA256SUMS.txt`. Windows installers are publisher unsigned. Update artifacts use the existing VeraFlow signing key.

## 桌面版和命令行 0.36.0

- 使用可复用的 `.vfsp` 来源配置读取粘贴的表格和重复文本记录。每个表单单独保存映射，选择记录后可审阅并应用候选值。MAXHUB 销售型号示例提取序列号和型号，由操作者根据 Problem description 填写 Issue。[来源配置](https://github.com/iandorsey00/veraflow/blob/main/docs/veraflow-language-reference.zh-CN.md#可复用的来源配置)
- 直接从浏览器粘贴即可预览受支持的表格。再次提取时会加载最近使用的来源配置及已保存的映射。剪贴板内容只在本次审阅期间保留于内存。应用后的值会成为工作记录的一部分。
- 更新桌面和浏览器图标。VS Code 扩展 0.8.0 新增 `.vfsp` 文件的 JSON 编辑和结构校验。[VS Code 扩展](https://github.com/iandorsey00/veraflow/blob/main/editors/vscode/README.zh-CN.md)

macOS 应用包采用临时签名。请使用 `SHA256SUMS.txt` 核对下载文件。Windows 安装包无发布者签名。更新包沿用 VeraFlow 签名密钥。
