import { readCollectionResponse } from "../core/collection";
import { recordGaps } from "../core/gaps";
import { recordHistory } from "../core/record-state";
import { fieldRequiresVerification } from "../core/session";
import { parseSource } from "../core/source";
import { definition, findInstance, type WorkflowStore } from "./engine";
import { workflowSession } from "./spec";

function fieldLabel(id: string, label?: string) {
  if (label) return label;
  const words = id.replace(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Status refreshes contain only definition labels. Values are fetched on demand.
export function dashboardFieldLabels(store: WorkflowStore) {
  return store.definitions.map(({ workflow, form }) => {
    const source = parseSource(form);
    return {
      id: workflow.id,
      revision: workflow.revision,
      labels: Object.fromEntries(
        source.fields.map((id) => [
          id,
          fieldLabel(id, source.controls.get(id)?.label),
        ]),
      ),
    };
  });
}

export function inspectDashboardRecord(store: WorkflowStore, id: string) {
  const instance = findInstance(store, id);
  const { workflow } = definition(
    store,
    instance.workflowId,
    instance.revision,
  );
  const session = workflowSession(workflow, instance.form, instance.created);
  const gaps = recordGaps(session, workflow.scope);
  const fields = new Map(session.fields.map((field) => [field.name, field]));
  const conflicts = new Set<string>();
  for (const receipt of instance.receipts) {
    if (receipt.disposition === "conflict" && receipt.pendingText) {
      for (const field of readCollectionResponse(
        receipt.pendingText,
      ).fields.keys())
        conflicts.add(field);
    }
  }
  return gaps.fields.map(({ id, status, presence, pendingVerification }) => {
    const field = fields.get(id)!;
    const control = session.controls?.get(id);
    const history = recordHistory(session.recordState, id);
    const value = presence === "omitted" ? null : field.value;
    const verification = pendingVerification
      ? "verificationRequired"
      : status === "known" && field.status === "verified"
        ? "verified"
        : status === "known" && !fieldRequiresVerification(session, field)
          ? "verificationNotRequired"
          : undefined;
    return {
      id,
      label: fieldLabel(id, control?.label),
      status,
      presence,
      value,
      displayValue:
        value === null ? null : (control?.options?.get(value) ?? value),
      verification,
      conflict: conflicts.has(id),
      history,
      multiline: control?.kind === "textarea" || control?.multiline === true,
      options:
        control?.options &&
        [...control.options].map(([id, output]) => [
          id,
          control.optionLabels?.get(id) ?? output,
        ]),
      instructions: control?.instructions,
    };
  });
}
