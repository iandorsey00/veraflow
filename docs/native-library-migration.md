# Native Desktop library migration rehearsal

The native Mac and Windows previews can import compatible templates from an explicitly selected VeraFlow Desktop version 1 `library.json`. The rehearsal uses a fictional library with two compatible templates, an email template, Desktop preferences, and a Workspace row and snippet. [Fictional Desktop library](../examples/migration/desktop-library.json)

1. Use **File → Import Desktop Library…** and choose the fictional library. The native client should report two imports and one unsupported template.
2. Reopen the native client and open **Packing slip** from the imported Desktop library. Enter `000184` for `reference` and `North Depot` for `destination`. The prepared output is `Pack 000184 for North Depot.`
3. Choose **Save Copy…** if you want to retain the working form as a separate file. Use **File → Roll Back Desktop Import…** to remove the imported template library. Reopen the client and confirm that the imported library is unavailable and existing native recents still open.
4. Compare the original library with the same fixture. Its templates, preferences, Workspace row, and snippet remain available to Desktop. A separately saved native form copy stays available after rollback.

This milestone copies compatible reusable form definitions, including plain legacy angle and brace templates and native-compatible `.vf` forms. Authored field rules and compatible verification requirements transfer. Saved responses and checks, Desktop preferences, Workspace data, and unsupported template features stay with the original library. The native clients keep a single isolated import so rollback leaves their existing data intact.

Run the native tests using `./apps/macos/test.sh` on macOS and `./apps/windows/build.ps1 -Smoke` on Windows. Desktop remains available while the remaining parity and migration items are verified.
