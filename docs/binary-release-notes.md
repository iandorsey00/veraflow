## Desktop and CLI 0.33.0

Workflow Studio creates reusable forms with multiple outputs and keeps the controls in reach while editing. The dashboard can register forms for local review, offline questionnaires, or separately authorized destinations.

The source-checkout CLI validates workflows before registration, inspects exact revisions and exports structured destination discovery. Interactive inspection can copy or download the same report, including states observed before and after a form opens. Configured navigation-only steps remain subject to authorization, verification, readback and human review.

Confirm the destination’s business requirements independently when mapping observed fields. Human-assisted checkpoints and Boolean display formatting remain deferred.

The CLI and worker run from the source checkout with Node.js 24. Web 0.6.2 ships separately to carry the shared field-order change into standalone forms. Integrations remains at 0.2.0.

macOS bundles use ad hoc signing. Developer ID and notarization are unavailable for this preview. Windows has no publisher signature. Compare downloads against `SHA256SUMS.txt`. Updater artifacts use the established VeraFlow update signing key.

## 桌面版和命令行 0.33.0

工作流工作室可创建带多个输出的可复用表单，并在编辑时保留常用操作。控制台可注册表单，用于本地复核、离线问卷或单独授权的目标。

从源码运行的 CLI 可在注册前校验工作流、检查精确修订版并导出结构化目标检查结果。交互检查也可复制或下载同一格式的报告，包括表单展开前后观察到的状态。配置的仅导航步骤仍受授权、核验、读回和人工复核约束。

映射观察到的字段前，请另行确认目标端的业务规则。人工接续检查点与布尔值显示格式仍延后。

命令行及工作进程须通过 Node.js 24 从源码目录运行。Web 0.6.2 单独发布，将共享字段顺序修正带入独立表单。Integrations 保持 0.2.0。

macOS 应用包采用临时签名。本预览版尚无 Developer ID 签名或 Apple 公证。Windows 安装包无发布者签名。请使用 `SHA256SUMS.txt` 核对下载文件。更新包使用核流现有的更新签名密钥。
