import type { StudioForm } from "./core/studio-form";
import type { StudioAutomation } from "./workflow/studio";

type Revision = { id: string; revision: string };
type Issue = { code: string; detail?: string; line?: number };

export function workflowStudio(
  dialog: HTMLDialogElement,
  services: {
    escape(value: string): string;
    chinese(): boolean;
    translate?(key: string): string;
    advanced?: boolean;
    inspect(form: string): Promise<{ model: StudioForm } | { issue: Issue }>;
    validate(
      model: StudioForm,
      automation: StudioAutomation,
      base?: Revision,
      register?: boolean,
    ): Promise<{ form: string; model: StudioForm } | { issue: Issue }>;
    save(form: string, title: string): Promise<boolean>;
    use?(form: string, title: string): Promise<void>;
  },
): { show(existing?: Revision): Promise<void> };
