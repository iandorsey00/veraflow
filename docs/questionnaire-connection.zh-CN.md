# Google Forms REST 问卷

[English](questionnaire-connection.md)

核流工作流可以创建未发布的 Google Forms 草稿，经明确复核后发布，从 Google 自动轮询答复，并在关闭本地接收前核对所有待处理答复。后台进程从源码目录运行，使用 Integrations 适配器。独立的手动 Apps Script 问卷仍可上传请求并通过 Drive 收件。

## 设置与授权

工作进程和命令行从核流源码运行。请使用 **v0.35.0**，相邻目录使用 **VeraFlow Integrations v0.2.0**。使用包含第 5.2 阶段修改的源码可运行 `workflow-doctor`，命令行也会自动查找工作进程。桌面版可打开工作流面板，仍需单独运行工作进程。持久工作区的配置见[操作指南](workflow-operations.zh-CN.md)。

如果需要下载两个源码目录，请在没有同名目录的上一级目录中运行：

```sh
git clone --branch v0.35.0 https://github.com/iandorsey00/veraflow.git veraflow
git clone --branch v0.2.0 https://github.com/iandorsey00/veraflow-integrations.git veraflow-integrations
cd veraflow
```

1. 在你控制的 Google Cloud 项目中启用 **Google Forms API**。配置 OAuth 同意屏幕。如果项目使用 External Testing，请将账号加入测试用户。下载 **桌面应用** OAuth 客户端 JSON 并妥善保管。
2. 使用 Node.js 24，两个源码目录应相邻。先停止旧的工作流进程，再从核流源码目录运行：

   ```sh
   npm ci
   (cd ../veraflow-integrations/forms-rest && npm ci)
   scripts/veraflow workflow-worker
   ```

3. 复用所选工作区中已有的连接。首次配置时，在工作进程所在的设备上用常用浏览器打开本机工作流地址。在 **Google Forms 连接** 中选择 **配置连接**，选择桌面 OAuth 客户端 JSON。选择 **连接 Google 账号**，通过 **在浏览器中继续使用 Google** 完成授权。返回工作流并选择 **测试连接**。需要浏览器自动化时再单独安装 Playwright Chromium。

适配器使用带 PKCE 和回环回调的 Google 桌面 OAuth，只申请 `drive.file`。客户端资料及刷新令牌保存在系统凭据存储中。本机数据库只保存连接 ID、表单与问题映射及工作流状态。授权有效时，后台进程重启后可自动续期。**断开当前会话** 会暂停轮询并保留凭据。**移除配置** 会删除核流的本机凭据。已有问卷仍关联原连接。可在 Google 账号中管理授权。 [Google 桌面 OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)

External Testing 中使用 `drive.file` 的刷新令牌七天后到期。更长时间的无人值守运行需要符合条件的 Internal 项目，或正确配置的生产 OAuth 同意屏幕及 Google 要求的审核。授权也可能因其他原因失效。出现提示时，请在常用浏览器重新连接。 [Google 令牌到期规则](https://developers.google.com/identity/protocols/oauth2/#expiration)

REST 模式无需 Apps Script 部署、提交触发器或 Drive 同步。如要在同一个后台进程中保留单独的手动收件箱，可传入目录作为可选位置参数。Apps Script 手动上传请参阅[第一阶段手动交接](workflow-automation.zh-CN.md)。

## 工作流面板

**后台进程与连接** 分别显示后台进程、Google 授权和全局自动填写状态。工作流定义下的 **更多操作** 提供单个工作流的暂停和目标测试。每个实例会显示当前阻塞项、下一步操作、问卷状态和最近一次自动填写结果。

选择 **查看记录** 可查看生效值，以及字段是否有效、缺失、不适用或需要核验。展开 **来源与变更** 可查看原始采集值和转换记录。请选择 **核验字段** 并对照独立来源。核验时，核流会隐藏记录和面板的其余内容。比对一致后会解除核验要求，不一致时会保留已保存的值。

**活动记录** 以时间顺序呈现，并可展开 **诊断 JSON**，选择 **复制 JSON**。重启后，已保存的连接会显示为尚未检查，直到轮询或点击 **测试连接** 确认可用。**问卷操作** 提供恢复答复、检查状态和关闭问卷。关闭后，仍可选择 **查看原始 Google 表单**，在所有者编辑界面查看历史答复。新建问卷使用工作流标题，并在 Google Drive 文件名中保留原生请求 ID。请使用不含个人信息的通用工作流标题。

## 虚构问卷示例

全程使用隔离的测试项目和虚构信息。

1. 在工作流中添加 [employment-workflow.json5](../examples/source/collection/employment-workflow.json5) 和 [employment.vf](../examples/source/collection/employment.vf)。新建实例，提供 `{"full_name":"Casey Example","employment_status":"employed","employer":"Example Workshop"}`。
2. 点击 **创建问卷** 和 **在 Google Forms 复核**。确认草稿未发布，且仅包含 **职位** 及可选的 **补充说明**。在 Google Forms 中配置预期答复者的访问权限。返回工作流并明确批准 **发布问卷**。核流保留现有共享设置。如果 Google 要求在发布对话框中操作，请在 Forms 中完成，再在工作流中 **检查问卷状态**。 [Google 发布与答复者权限指南](https://developers.google.com/workspace/forms/api/guides/publish-form)
3. 复制答复链接，在 iPhone 上用预期权限打开。按 [answers.json](../examples/source/collection/answers.json) 提交 `软件架构师` 和 `可以远程办公。`。下一轮轮询后确认 **已收到答复** 和 **需要独立核验**。
4. 对照另一份虚构来源，核验 `Software Architect`。打开已填写的就业信息页面，确认五个值正确，并在实例活动中检查读回差异为零。保留目标表单，不执行最终提交。
5. 在 **问卷操作** 中点击 **恢复答复** 两次。确认只接受了一次答复，并且只执行了一次自动填写。用 Ctrl+C 停止后台进程，再用相同命令和状态目录启动。确认实例及问卷仍在，已保存的授权可恢复轮询，并且未重复填写。
6. 在 **问卷操作** 中点击 **关闭问卷** 并明确批准。确认答复网址不再接受答复，且 Forms 编辑器仍保留之前的答复。核流完整核对待处理答复后才关闭本地接收。

## 恢复和命令行

- **创建结果不确定。** 请先检查状态。已知表单 ID 时可检查或继续同一草稿。如果收到表单 ID 前连接中断，请在 Drive 按带请求 ID 的草稿名称查找。确认草稿不存在才重试。找到的孤立草稿可在 Google 中手动管理。
- **轮询与编辑。** 每轮都会跟进所有分页令牌，包括空页，并在关闭本地接收前逐条核对答复。相同答复会去重。编辑后的答复需要复核，接受后会撤销受影响字段的核验。如果该记录已自动填写，修改后需要人工重新入队。验证码和账号授权应在常用浏览器处理。
- **校验。** Forms 控件通过文字提示邮件地址、日期和数字的格式。核流执行原生校验，并将显示的选项映射到原生 ID。无效答复保留在 Google Forms 中供更正，收件箱会标记。未解决的冲突和无效答复会阻止关闭本地接收。
- **提供方标识。** REST 和 Apps Script 均对表单 ID 和 Google 答复 ID 取哈希。两种导出与提供方相关。请使用独立的原生请求，不要假定不同提供方的答复 ID 可以互换。

第 5.2 阶段的命令行会按相同的默认工作区或 `--state` 查找工作进程。首次配置使用 `workflow-provider configure --credentials <桌面 OAuth 客户端 JSON>`。需要授权时执行 `workflow-provider connect`，并在工作进程所在设备的浏览器中打开私有授权链接。`workflow-provider test` 会明确测试授权。使用 `workflow-questionnaire <实例 ID> create|inspect|publish|recover|close` 管理问卷。已有请求使用 `--request-id`，获准发布、关闭或复核后获准重试时使用 `--acknowledge`。

提供方不可用时，可以等待恢复，或选择独立问卷或翻译消息。尚未检查的连接仍可能持有有效授权。若已验证的授权无法使用，核流会提示重新授权。Google 的响应可能无法区分过期与撤销。旧工作区未保存授权状态时，须检查才能确认。较早的工作进程在默认工作区仍使用私有的 `VERAFLOW_WORKER_KEY`。
