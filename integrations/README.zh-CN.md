# VeraFlow 集成

[English](README.md)

本目录提供 VeraFlow 的可选外部集成。[Google Forms REST 连接器](forms-rest/README.zh-CN.md)可直接获取答复。手动 Apps Script 适配器将答复导出到云端硬盘。本目录包含[原 VeraFlow Integrations 仓库](https://github.com/iandorsey00/veraflow-integrations)的 v0.2.0 源码与历史。

手动 Google 表单适配器把 VeraFlow 采集请求转换为未发布的 Google 表单，并将答复以 VeraFlow 采集答复 JSON 格式导出到私有的 Google 云端硬盘文件夹。

VeraData 保存可复用信息。VeraFlow 查找缺失信息、创建请求、审核答复，并负责核验和批准。适配器负责与外部服务交接。请将私有工作记录保存在 VeraFlow 中，仅向适配器上传采集请求。

- [发布说明](CHANGELOG.zh-CN.md)
- [Google 表单安装、部署与运维](docs/google-forms.zh-CN.md)
- [原生格式兼容性与平台限制](docs/compatibility.zh-CN.md)
- [涵盖八种题型的虚构请求](examples/collection-request.json)及[答复示例](examples/collection-response.json)

使用 Node.js 24，在核流仓库根目录运行离线检查。

```sh
npm ci
npm ci --prefix integrations
npm ci --prefix integrations/forms-rest
npm run --prefix integrations check
npm run --prefix integrations check:contract -- --current
npm test --prefix integrations/forms-rest
```

兼容性检查将 Apps Script 适配器与当前核流的采集格式对照。测试只使用虚构数据和模拟 Google 服务。真实环境验收步骤见安装指南。

项目采用 [MIT 许可证](LICENSE)。内置的严格 JSON 解析器使用[独立的许可证及署名](docs/third-party.md)。

[Forms REST 提供方](forms-rest/README.zh-CN.md)
