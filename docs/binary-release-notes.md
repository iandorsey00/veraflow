## Desktop and CLI 0.28.0

**Workflows runs from source.** Install Node.js 24 and Playwright Chromium, and put the VeraFlow v0.28.0 and VeraFlow Integrations v0.2.0 source checkouts side by side. The packaged desktop app opens the dashboard for this separately started worker. [Setup and companion installation](https://github.com/iandorsey00/veraflow/blob/main/docs/questionnaire-connection.md)

The preferred Google Forms integration uses ordinary-browser Desktop OAuth with PKCE, the `drive.file` scope, and OS credential storage. It creates unpublished drafts, requires approval to publish or close, and retrieves responses directly. The manual Apps Script workflow remains available.

The dashboard adds next actions, read-only record and provenance inspection, blind verification, latest-attempt results, copyable diagnostic JSON, and editor links for closed questionnaires.

External Testing refresh tokens expire after seven days. Longer unattended authorization remains unverified and grants can be revoked. VeraFlow validates email, date, and numeric text after retrieval. Cross-provider response ID equivalence is unverified. Autofill supports the bundled fictional employment destination. Arbitrary sites, multipage navigation, and automatic final submission are outside this release. Web stays at 0.6.0.

Apple Silicon and Intel previews use ad hoc bundle signing and may require per-app first-launch authorization. Developer ID signing and notarization are pending. The Windows installer remains publisher unsigned. Update artifacts use the existing VeraFlow update signatures. Check downloads against `SHA256SUMS.txt`.

## 桌面版和命令行 0.28.0

**工作流从源码运行。** 安装 Node.js 24 与 Playwright Chromium，将核流 v0.28.0 和 VeraFlow Integrations v0.2.0 的源码放在相邻目录。桌面应用打开由单独启动的后台进程提供的面板。[设置与配套安装指南](https://github.com/iandorsey00/veraflow/blob/main/docs/questionnaire-connection.zh-CN.md)

推荐的 Google Forms 集成在常用浏览器中通过 PKCE 完成桌面 OAuth，只申请 `drive.file` 权限，并使用系统凭据存储。它创建未发布草稿，在获得明确批准后发布或关闭，并直接获取答复。仍可使用手动 Apps Script 流程。

面板新增下一步操作、记录与来源的只读查看、盲式独立核验、最近一次运行结果、可复制的诊断 JSON，以及已关闭问卷的编辑链接。

External Testing 刷新令牌七天后到期。更长时间的无人值守授权尚未实测，授权也可能被撤销。核流接收答复后校验电子邮件、日期和数字文本。不同提供方的答复 ID 是否等效仍未验证。自动填写仅支持内置虚构就业页面。任意网址、多页导航和自动最终提交不在本版范围内。网页版保持 0.6.0。

Apple 芯片和 Intel 预览包使用临时签名（ad hoc），首次启动时可能需要单独授权。Developer ID 签名及 Apple 公证尚未完成。Windows 安装包仍无发布者签名。更新包继续使用核流现有更新签名。请使用 `SHA256SUMS.txt` 校验下载。
