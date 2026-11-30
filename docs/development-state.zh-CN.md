# VeraFlow 开发状态

[English](development-state.md)

## 基线和检查点

- 已发布基线为 Desktop/CLI v0.33.0、Web v0.6.2 和 Integrations v0.2.0。桌面版与 Web 标签均指向 `40a7583`。
- 第 4、5 阶段已合并发布。[指南及示例](workflow-studio.zh-CN.md)涵盖交互式多输出、离线收集、核验、授权、PDF 及旧修订版。
- 第 5 阶段实现了经批准的网页仅导航步骤、浏览器关闭诊断、CLI 检查与校验、工作室及控制台改进和 [PDF 易用性改进](pdf-phase-5.zh-CN.md)。定义仍可移植，执行仍是确定性的，授权与固定修订版绑定。
- 交互检查可导出多个观察状态。编写问卷或映射前，请独立确认目标端的业务必填规则。
- 第 4、5 阶段的合并发布已完成。分发架构、PDF.js 打包拆分以及桌面与控制台之间的草稿共享均延后。Integrations 无需改动。

## 发布检查点

已发布 Desktop/CLI 0.33.0 和 Web 0.6.2，Integrations 保持 0.2.0。

已核对公开下载的 SHA-256、两个 macOS 架构的应用签名、三项更新签名、线上更新清单及 Web ZIP 内的版本。Windows 和 macOS CI 通过，首次 macOS WebKit 超时在重试后未重现。本轮未测试安装或应用内升级。

继续规划第 6 阶段的分发工作。真实网站执行与人工接续核验仍是独立的后续事项。
