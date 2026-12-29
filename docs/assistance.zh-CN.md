# 离线助手 API v1

[English](assistance.md)

在原生客户端中，操作员可以针对当前 App 记录提问，查看依据，并选择是否接受字段更改。示例使用虚构的台灯和内置指南。运行时无需网络、账号或模型。

## 试用台灯示例

在项目根目录用 Node.js 24 运行 `npm ci`。首次构建可能需要下载依赖项。

Windows 需要 PowerShell 和 .NET 10 SDK。

```powershell
./apps/windows/build.ps1 -Smoke
& "./apps/windows/.build/win-x64/VeraFlow.Windows.exe"
```

macOS 需要 Xcode。启动后如看到应用列表，请选择“表单与文件”。

```sh
./apps/macos/test.sh
./apps/macos/build.sh
open "apps/macos/.build/VeraFlow Swift.app"
```

1. 选择“文件”中的“打开 App 记录”，依次打开 `examples/apps/lamp.app.json` 和 `examples/apps/lamp.record.json`，选择 **Lamp support** 工作区。
2. 在审核界面的“助手”中选择“提问”。查看是否已换用其他插座的问题和虚构的 Lumen 7 指南。选择“忽略”后，Notes 保持不变。
3. 在 Outlet 中填写“是”或 `yes`，再提问。助手会询问是否仍然闪烁。比较更改前后的内容，选择“接受更改”。该操作不会核对字段或执行应用动作。
4. 选择“存储副本”，使用新的文件名。重新打开同一个 App 和记录副本，检查 Outlet 和 Notes。
5. 将 Model 改为 `Unknown` 后再提问。助手会请求补充信息，不提出修改。选择 **Archive** 工作区时不显示助手。

## 契约与权限

宿主在 [host.ts](../src/assistance/host.ts) 中按 App ID、已验证的软件包修订号和工作区显式注册提供程序，并指定任务、可读字段、可编辑字段和可信文章。软件包和记录格式均不变。

[请求](../src/assistance/contract.ts) 只包含版本、请求 ID、任务、语言和允许的字段。每个输入最多 500 个 UTF-16 代码单元。记录标识、历史及修订快照留在宿主中。响应包含简短回答、后续问题、有序建议、依据及最多一项修改。每条依据必须匹配可信文章的标识、语言、修订号、标题和可选章节。依据不足时仅可回答和提问。

宿主将响应视为纯文本，验证后才显示。编辑、切换记录、取消和重试都会使旧请求失效。回答期限为十秒，审核期限从提问开始计算为五分钟。同步示例开始执行前可取消，执行中无法抢占。接受更改后仍需手动保存。

添加本地适配器时，在独立模块中实现 `Registration.provide`，先使用固定的本地文章集合。耗时检索应移出界面线程，返回结果时重新检查身份、期限和取消状态。不要添加云端回退。运行 `node --import tsx --test tests/assistance.test.ts` 验证契约。
