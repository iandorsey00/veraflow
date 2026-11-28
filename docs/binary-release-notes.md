## Desktop and CLI 0.27.0

Phase 1 adds portable workflow definitions, persistent instances, a response inbox, and a local autofill queue. Open **Workflows** in Desktop to reach the dashboard. Start the worker from a source checkout with Node.js 24 and Playwright Chromium. See the [workflow guide and fictional demo](https://github.com/iandorsey00/veraflow/blob/main/docs/workflow-automation.md).

Google Forms setup and closure are manual. The browser adapter fills the bundled fictional employment page and leaves it for human review. Arbitrary URLs, multipage navigation, and automatic final submission are outside this release. Web remains at 0.6.0.

The Apple Silicon and Intel bundles use ad hoc signing. Developer ID signing and notarization are pending, and macOS may require per-app authorization on first launch. The Windows installer remains publisher unsigned. Updater packages carry VeraFlow's existing update signatures. Compare downloads with `SHA256SUMS.txt`.

## 桌面版和命令行 0.27.0

第一阶段新增可移植的工作流定义、持久化实例、答复收件箱及本地自动填写队列。在桌面版点击 **工作流** 打开控制台。后台进程需在源码目录中使用 Node.js 24 和 Playwright Chromium 启动。请参阅[工作流指南与虚构示例](https://github.com/iandorsey00/veraflow/blob/main/docs/workflow-automation.zh-CN.md)。

Google Forms 仍需手动创建、发布及关闭。浏览器适配器仅填写内置的虚构就业信息页面，并保留页面供人工复核。本版本未实现任意网址、多页导航或自动最终提交。网页版保持 0.6.0。

Apple 芯片与 Intel 安装包均使用临时签名（ad hoc）。Developer ID 签名和 Apple 公证尚未完成，首次启动时可能需要单独授权。Windows 安装程序仍无发布者签名。更新包继续使用核流原有的更新签名。请用 `SHA256SUMS.txt` 核对下载文件。
