# VeraFlow Compatibility

## Reference implementation

- VeraFlow revision: 8c43c11
- Collection request format: veraflow-collection-request
- Collection response format: veraflow-collection-response
- Exchange version: 1

## Authoritative source files

- src/core/collection.ts
- src/core/exchange-json.ts
- src/core/record-state.ts
- src/core/source-record.ts
- src/core/form.ts

## Design principles

- VeraFlow defines the exchange contract.
- Integrations must not redefine the native format.
- Reject unsupported requests before creating questionnaires.
- Preserve stable field and option identifiers.
- Preserve numeric values as strings.
- Document platform-specific limitations.
- Maintain least-privilege OAuth permissions.
- Test compatibility before deployment.
