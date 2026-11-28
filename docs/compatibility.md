# VeraFlow compatibility

[简体中文](compatibility.zh-CN.md)

VeraFlow revision `8c43c11` defines `veraflow-collection-request` v1 and `veraflow-collection-response` v1. The reference is `src/core/collection.ts`, `src/core/exchange-json.ts`, `src/core/record-state.ts`, `src/core/source-record.ts`, `src/core/form.ts`, `tests/collection.test.ts`, and `apps/web/docs/collection.md`. Run `npm run check:contract -- ../veraflow` to compare the pinned native reader and answer validator with this adapter.

- Requests accept strict UTF-8 JSON with one optional leading BOM, up to 1 MiB including the BOM. Duplicate keys, including escaped equivalents, unknown properties, depths greater than 12, and nonfinite JSON numbers are rejected.
- Native requests allow 1–1,000 questions and up to 100 options per choice question. The adapter limits a form to 150 questions, question titles to 300 UTF-16 code units, and instructions to 900. Large field IDs and choice mappings can hit the metadata budget below 150 questions. Split these requests in VeraFlow.
- Choice labels must be distinct under NFC normalization, trimmed, single-line, and at most 300 UTF-16 code units. The export expects the exact registered display label and writes its stable option ID. Changing the form’s questions, choices, or required flags after registration can invalidate exports.
- Response JSON allows up to 1 MiB and uses UTC ISO timestamps. The export keeps non-null values as strings. The filename is `<requestId>_<responseId>.json`. The response ID is the same lowercase SHA-256 of `formId:submissionId` used by the experimental adapter.
- Equivalent request property ordering, JSON escaping, whitespace between JSON tokens, and a leading BOM leave the fingerprint unchanged. Question and option array order, labels, and explicit answer settings contribute to the fingerprint. Review and verification remain user actions in VeraFlow.

| Native type | Form control | Export behavior |
| --- | --- | --- |
| `text` | Short answer or paragraph when explicitly multiline | Applies native text-layout rules |
| `textarea` | Paragraph by default, short answer for explicit `multiline: false` | Applies native text-layout rules |
| `email` | Short answer with pattern validation | Revalidates the native email syntax |
| `date` | Short answer with a `YYYY-MM-DD` prompt and format pattern | Checks calendar validity and retains the ISO date string |
| `number` | Short answer with a numeric pattern | Checks finite decimal/exponent syntax and preserves the original string |
| `boolean` | Multiple choice | Writes the ID `true` or `false` as a string |
| `radio` | Multiple choice | Writes the stable option ID |
| `dropdown` | Dropdown | Writes the stable option ID |

Date text avoids locale and time-zone conversions. Google’s client-side patterns screen input. The export applies the full native rules, including calendar validity, numeric finiteness, Unicode line boundaries, blank-line removal, and required answers. It preserves the string and line endings Google supplies unless native normalization is required. Google Forms represents unanswered text as an empty string and excludes unanswered choices, so the adapter omits blank optional controls and cannot distinguish intentional empty text from an untouched control. A non-empty answer that normalizes to an empty string is preserved as an empty string if the field is optional.

### Operational limits

- The adapter reserves storage against Apps Script's 9 KB per property and 500 KB per property store. Each new form also needs one submission trigger. Scheduled recovery needs one more trigger. Apps Script permits 20 triggers per user per script, including unrelated triggers. Account quotas and service availability may further limit throughput. [Google Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)
- Native Forms publishing is required for new drafts. Existing legacy forms can also use the older “accepting responses” switch. Google Form publication and responder access are managed independently of the private administrative web app.
- Apps Script's Forms service returns a response array from a lower-bound timestamp with no server-side page size. Recovery bounds **processing** and checkpoints progress, but high-volume forms may still hit retrieval, execution, or Drive quotas. Keep questionnaires short-lived and use distinct requests for large campaigns. [Apps Script Form reference](https://developers.google.com/apps-script/reference/forms/form)
- Google Forms and Drive process and store the information on Google's infrastructure. Anonymous links do not establish identity. Use the local VeraFlow workflow when cloud collection is inappropriate.
