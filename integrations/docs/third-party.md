# Third-party notices

[Momoa](https://github.com/humanwhocodes/momoa) 3.3.13, by Nicholas C. Zakas, is distributed under the [Apache License, Version 2.0](Apache-2.0.txt). Its CommonJS distribution is transpiled for Apps Script V8 and wrapped in a private Apps Script closure in `google-forms/Momoa.js`. The wrapper replaces the runtime dependency on a module loader and retains the upstream parser logic and attribution. The rest of this project is covered by the root MIT license.

The optional REST provider installs [google-auth-library](https://github.com/googleapis/google-auth-library-nodejs) 11.3.4 (Apache-2.0) and [@napi-rs/keyring](https://github.com/napi-rs/keyring-node) 2.1.2 (MIT), along with dependencies recorded in its lockfile. Their distributions include their own license notices. These packages are installed with npm and are not bundled with the source release.
