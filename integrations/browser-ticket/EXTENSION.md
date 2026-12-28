# Browser ticket infrastructure

The development extension targets a fictional site. Its fixture profile and tests use invented records. A private adapter can bundle the structure inspector from `src/discovery.js` for an explicitly authorized origin. Keep vendor selectors, routing labels, artwork, live captures, extension registration and user settings outside this repository.

The macOS native host in `native/ticket-summary-host.mjs` handles one framed JSON request per invocation. Register only the intended extension origin with Chrome. A connected helper still needs an active request from the native client. Sync binds the readback to that request and checks ticket identity. An accepted delivery requires a separate successful save in the native client. Never retry an uncertain submission automatically.

## Regression checks

From the repository root with dependencies installed, run the following commands. Set VERAFLOW_CHROMIUM_EXECUTABLE to an installed Chromium binary if needed.

```sh
node integrations/browser-ticket/tests/discovery.mjs
node integrations/browser-ticket/tests/ticket-summary-host.mjs
node integrations/browser-ticket/tests/creation-fixture.mjs
node integrations/browser-ticket/tests/routing-fixture.mjs
node --import tsx --test tests/existing-ticket-readback.test.ts
```
