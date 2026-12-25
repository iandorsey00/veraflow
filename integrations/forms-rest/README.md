# Google Forms REST provider

VeraFlow Workflows loads this source package from `integrations/forms-rest`. Use Node.js 24 and run `npm ci` here. Configure a Desktop OAuth client in VeraFlow and authorize it in a regular browser. The app requests `drive.file`, uses PKCE and a loopback callback, and persists the client and refresh token in the platform keyring. Use Google’s Forms API in your own project. External Testing grants using this scope normally expire after seven days.

The adapter maps Forms items and choices to native field IDs, follows all response pages, and passes answers to VeraFlow’s native validation. It publishes and closes a form only on an approved lifecycle request. Respondent sharing is configured in Google Forms. The manual [Apps Script provider](../docs/google-forms.md) is also available.

See the [VeraFlow questionnaire setup](../../docs/questionnaire-connection.md). Run `npm test` here for mocked OAuth coverage. Run `VERAFLOW_TEST_FORMS_REST=1 npm test` from the VeraFlow root to include the native REST contract tests.
