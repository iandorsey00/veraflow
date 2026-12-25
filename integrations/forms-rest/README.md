# Google Forms REST provider

VeraFlow v0.28.0 Workflows loads this source package from the sibling VeraFlow Integrations v0.2.0 checkout. Use Node.js 24 and run `npm ci` here. Configure a Desktop OAuth client in VeraFlow and authorize it in a regular browser. The app requests `drive.file`, uses PKCE and a loopback callback, and persists the client and refresh token in the platform keyring. Use Google’s Forms API in your own project. External Testing grants using this scope normally expire after seven days.

The adapter maps Forms items and choices to native field IDs, follows all response pages, and passes answers to VeraFlow’s native validation. It publishes and closes a form only on an approved lifecycle request. Respondent sharing is configured in Google Forms. The manual [Apps Script provider](../docs/google-forms.md) is also available.

See `docs/questionnaire-connection.md` in the VeraFlow checkout for setup and Experiment 13. Run `npm test` here for mocked OAuth coverage. VeraFlow’s `VERAFLOW_TEST_FORMS_REST=1 npm test` covers the REST contract with the native fixtures.
