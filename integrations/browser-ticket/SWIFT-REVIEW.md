# Reusable VeraFlow Review setup

The standalone `VeraFlow-Review.mjs` download includes the initial fictional acceptance kit. Run it with Apple Silicon Node.js 24 on the Mac.

```sh
node ~/Downloads/VeraFlow-Review.mjs
```

The first run checks the ZIP and Mac app, installs them in `~/Library/Application Support/VeraFlow Review/Workspace`, and opens the app and isolated Chrome. In Chrome, load the displayed `Chrome/Extension` folder once. Pair with VeraFlow once and use the toolbar button to select a fictional ticket.

To keep an earlier test profile and pairing, quit its isolated Chrome instance with Command-Q and stop its launcher first. Run the same command with `--reuse` followed by the full path to the previously extracted acceptance folder. The launcher remembers that folder.

Open `VeraFlow Review.command` in `~/Library/Application Support/VeraFlow Review` for routine launches. Opening the shortcut again opens VeraFlow and activates the running Review Chrome window when the fixture server is available. Quitting the isolated Chrome instance stops the launcher. The session keeps the app open so you can review your test records afterward.

## Apply another acceptance kit

With the Review Chrome window focused, press Command-Q to finish the session. Run a new standalone launcher with `--update` to install its bundled kit. For a separate ZIP, pass its path to the installed launcher.

```sh
node "$HOME/Library/Application Support/VeraFlow Review/VeraFlow-Review.mjs" --update "$HOME/Downloads/VeraFlow-NEW-ACCEPTANCE.zip"
```

The updater verifies the bundle before changing files. It retains the registered unpacked extension path and isolated Chrome profile, including the extension's pairing. If Chrome still shows the previous extension version after the update, use **Reload** on the existing extension in `chrome://extensions`. Chrome still requires a toolbar click to select a ticket tab. Use the installed workspace's `ACCEPTANCE.md` for the fictional cases. Submission stays manual.
