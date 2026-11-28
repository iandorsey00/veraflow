# VeraFlow 集成

[English](README.md)

本仓库提供 VeraFlow 的可选外部集成。建议从 [Google Forms REST 连接器](forms-rest/README.zh-CN.md) 开始。使用 Node.js 24，将本仓库 **v0.2.0** 源码放在核流 **v0.28.0** 源码的相邻目录，可直接获取答复。仍可使用手动 Apps Script 适配器。

手动 Google 表单适配器把 VeraFlow 采集请求转换为未发布的 Google 表单，并将答复以 VeraFlow 采集答复 JSON 格式导出到私有的 Google 云端硬盘文件夹。

VeraData 保存可复用信息。VeraFlow 查找缺失信息、创建请求、审核答复，并负责核验和批准。适配器负责与外部服务交接。请将私有工作记录保存在 VeraFlow 中，仅向适配器上传采集请求。

- [发布说明](CHANGELOG.zh-CN.md)
- [Google 表单安装、部署与运维](docs/google-forms.zh-CN.md)
- [原生格式兼容性与平台限制](docs/compatibility.zh-CN.md)
- [涵盖八种题型的虚构请求](examples/collection-request.json)及[答复示例](examples/collection-response.json)

使用 Node.js 20 或更新版本运行本地检查。

```sh
npm ci
npm run check
npm run check:contract -- ../veraflow
```

兼容性检查需要包含修订版 `8c43c11` 且已安装依赖的本地 VeraFlow 仓库。常规测试只使用虚构数据和模拟 Google 服务。真实环境验收步骤见安装指南。

项目采用 [MIT 许可证](LICENSE)。内置的严格 JSON 解析器使用[独立的许可证及署名](docs/third-party.md)。

[Forms REST 提供方](forms-rest/README.zh-CN.md)
