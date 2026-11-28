# Google Forms REST 提供方

核流 v0.28.0 工作流从相邻的 VeraFlow Integrations v0.2.0 源码目录加载此模块。请使用 Node.js 24，并在此目录运行 `npm ci`。在核流配置桌面 OAuth 客户端，然后在常用浏览器授权。核流只申请 `drive.file`，使用 PKCE 和回环回调，通过系统凭据存储保存客户端和刷新令牌。请在自己的 Google 项目中启用 Forms API。使用此权限的 External Testing 授权通常在七天后失效。

适配器将 Forms 问题与选项映射到原生字段 ID，处理所有分页，并交给核流执行原生答复校验。发布和关闭需要明确授权。答复者共享权限在 Google Forms 中配置。也可使用[手动 Apps Script 提供方](../docs/google-forms.zh-CN.md)。

设置与实验 13 请参阅核流源码中的 `docs/questionnaire-connection.zh-CN.md`。在此目录运行 `npm test` 可测试模拟 OAuth。在核流目录运行 `VERAFLOW_TEST_FORMS_REST=1 npm test` 可使用原生示例测试 REST 契约。
