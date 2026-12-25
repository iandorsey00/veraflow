# VeraFlow Integrations

[简体中文](README.zh-CN.md)

Optional external adapters for VeraFlow. The [Google Forms REST connector](forms-rest/README.md) retrieves answers directly. The manual Apps Script adapter exports them to Drive. This directory includes the v0.2.0 sources and history from the [original VeraFlow Integrations repository](https://github.com/iandorsey00/veraflow-integrations).

The manual Google Forms adapter turns VeraFlow collection requests into unpublished Google Forms and exports submissions as VeraFlow collection response JSON files to a private Drive folder.

VeraData stores reusable information. VeraFlow identifies gaps, creates requests, reviews responses, and handles verification and approval. This repository connects that workflow to an external service. Keep the private working record in VeraFlow and upload only the collection request to the adapter.

- [Release notes](CHANGELOG.md)
- [Google Forms setup, deployment, and operations](docs/google-forms.md)
- [Native compatibility and platform limitations](docs/compatibility.md)
- [Fictional request covering all eight question types](examples/collection-request.json) and [example response](examples/collection-response.json)

Run the offline checks from the VeraFlow root with Node.js 24.

```sh
npm ci
npm ci --prefix integrations
npm ci --prefix integrations/forms-rest
npm run --prefix integrations check
npm run --prefix integrations check:contract -- --current
npm test --prefix integrations/forms-rest
```

The compatibility check compares the Apps Script adapter with the current VeraFlow collection contract. The tests use fictional data and mocked Google services. See the setup guide for separate live acceptance steps.

[MIT license](LICENSE). The vendored strict JSON parser has its own [license and attribution](docs/third-party.md).

[Forms REST provider](forms-rest/README.md)
