import { createHash } from "node:crypto";
import { composeStudioForm, inspectStudioForm } from "../core/studio-form";
import { SourceSyntaxError } from "../core/source";
import { validateDestination } from "./destination";
import { isManualDestination, isPdfDestination } from "./destination-spec";
import { definition, registerWorkflow } from "./engine";
import { validatePdf } from "./pdf-destination";
import { collectionProvider } from "./provider";
import { readWorkflow, validateWorkflowForm, type Workflow } from "./spec";
import type { WorkflowDatabase } from "./store";

export type StudioAutomation = {
  id: string;
  revision: string;
  provider: string;
  autofill: "manual" | "automatic";
  defaults: "confirm" | "allow-assumed";
  maxAttempts: number;
  transformations: NonNullable<Workflow["transformations"]>;
  keepDestination: boolean;
};

function automation(workflow: Workflow): StudioAutomation {
  return {
    id: workflow.id,
    revision: workflow.revision,
    provider: workflow.collection.provider,
    autofill: workflow.policy.autofill,
    defaults: workflow.policy.defaults,
    maxAttempts: workflow.policy.maxAttempts,
    transformations: workflow.transformations ?? {},
    keepDestination: !isManualDestination(workflow.destination),
  };
}

export function destinationConfig(destination: Workflow["destination"]) {
  if (isManualDestination(destination)) return null;
  if (isPdfDestination(destination)) return destination.pdf;
  return destination.config ?? destination;
}

function revisionKey(workflow: Workflow, form: string) {
  return createHash("sha256")
    .update(JSON.stringify([workflow, form]))
    .digest("hex");
}

function bundle(workflow: Workflow, form: string) {
  const destination = workflow.destination;
  return {
    model: inspectStudioForm(form),
    automation: automation(workflow),
    revisionKey: revisionKey(workflow, form),
    destination: isManualDestination(destination)
      ? undefined
      : {
          name: isPdfDestination(destination)
            ? destination.pdf.name
            : destination.config
              ? destination.config.name
              : destination.id,
        },
    form,
    workflow: { ...workflow, destination: destinationConfig(destination) },
  };
}

export async function studioAction(
  db: WorkflowDatabase,
  action: string,
  args: Record<string, unknown>,
) {
  try {
    if (action === "studio-inspect")
      return { model: inspectStudioForm(String(args.form)) };
    if (action === "studio-open") {
      const entry = definition(
        db.read(),
        String(args.id),
        String(args.revision),
      );
      return bundle(entry.workflow, entry.form);
    }
    if (action !== "studio-validate" && action !== "studio-register")
      throw Error("workflowUnknownAction");

    const compiled = composeStudioForm(
      args.model as Parameters<typeof composeStudioForm>[0],
    );
    const settings = args.automation as StudioAutomation;
    if (!settings || typeof settings.keepDestination !== "boolean")
      throw Error("invalidWorkflow");
    const base = args.base as
      { id?: unknown; revision?: unknown; key?: unknown } | undefined;
    const previous =
      base === undefined
        ? undefined
        : definition(db.read(), String(base.id), String(base.revision));
    if (previous && base?.key !== revisionKey(previous.workflow, previous.form))
      throw Error("studioDraftBaseChanged");
    if (previous && settings.id !== previous.workflow.id)
      throw Error("studioWorkflowIdentity");
    if (settings.keepDestination && !previous)
      throw Error("unsupportedWorkflowDestination");

    const workflow = readWorkflow(
      JSON.stringify({
        ...previous?.workflow,
        format: "veraflow-workflow",
        version: 1,
        id: settings.id,
        revision: settings.revision,
        title:
          previous &&
          compiled.model.title === inspectStudioForm(previous.form).title
            ? previous.workflow.title
            : compiled.model.title || settings.id,
        scope: previous?.workflow.scope ?? { step: null },
        collection: { provider: settings.provider },
        transformations: settings.transformations,
        destination:
          previous && settings.keepDestination
            ? destinationConfig(previous.workflow.destination)
            : null,
        policy: {
          autofill: settings.autofill,
          defaults: settings.defaults,
          maxAttempts: settings.maxAttempts,
          completion: "human-review",
        },
      }),
    );
    collectionProvider(workflow.collection.provider);
    validateWorkflowForm(workflow, compiled.form);
    validateDestination(workflow.destination);
    if (isPdfDestination(workflow.destination))
      await validatePdf(db.folder, workflow.destination);
    if (action === "studio-register")
      await db.update((state) =>
        registerWorkflow(state, workflow, compiled.form),
      );
    return bundle(workflow, compiled.form);
  } catch (error) {
    if (error instanceof SourceSyntaxError)
      return {
        issue: {
          code:
            "studioCode" in error
              ? (error.studioCode as string)
              : error.message,
          detail: error.detail,
          line: error.line,
        },
      };
    throw error;
  }
}
