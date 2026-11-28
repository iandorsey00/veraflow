# VeraFlow Integrations

[简体中文](README.zh-CN.md)

Optional external adapters for VeraFlow. Start with the [Google Forms REST connector](forms-rest/README.md) from this **v0.2.0 source checkout** alongside VeraFlow **v0.28.0** and Node.js 24. It retrieves answers directly. The manual Apps Script adapter remains available.

The manual Google Forms adapter turns VeraFlow collection requests into unpublished Google Forms and exports submissions as VeraFlow collection response JSON files to a private Drive folder.

VeraData stores reusable information. VeraFlow identifies gaps, creates requests, reviews responses, and handles verification and approval. This repository connects that workflow to an external service. Keep the private working record in VeraFlow and upload only the collection request to the adapter.

- [Release notes](CHANGELOG.md)
- [Google Forms setup, deployment, and operations](docs/google-forms.md)
- [Native compatibility and platform limitations](docs/compatibility.md)
- [Fictional request covering all eight question types](examples/collection-request.json) and [example response](examples/collection-response.json)

Run local checks with Node.js 20 or newer.

```sh
npm ci
npm run check
npm run check:contract -- ../veraflow
```

The compatibility check uses a local VeraFlow checkout containing revision `8c43c11` with its dependencies already installed. The ordinary suite uses only fictional data and mocked Google services. See the setup guide for separate live acceptance steps.

[MIT license](LICENSE). The vendored strict JSON parser has its own [license and attribution](docs/third-party.md).

[Forms REST provider](forms-rest/README.md)
