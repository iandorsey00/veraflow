export type InspectionPage = Record<
  string,
  {
    scan: () => InspectionSnapshot;
    selected: () => string;
    mode: (manual: boolean) => void;
    permit: (control: Element | null) => void;
    highlight: (id: string) => void;
    ids: (elements: Element[]) => string[];
  }
>;
export type InspectionCandidate = { by: "css" | "label"; value: string };
export type InspectionControl = {
  id: string;
  label: string;
  type: string;
  action: string;
  associated: string;
  elementId: string;
  name: string;
  attributes: { name: string; value: string }[];
  required: boolean;
  visible: boolean;
  enabled: boolean;
  readOnly: boolean;
  choices: { label: string; value: string; enabled: boolean }[];
  choiceProblem: boolean;
  candidates: InspectionCandidate[];
};
export type InspectionSnapshot = {
  title: string;
  accessDenied?: boolean;
  controls: InspectionControl[];
  markers: { selector: string; tag: string }[];
  unsupported: number;
  transitions: { selector: string; label: string }[];
};

// Reports share public control metadata only. Snapshot data used for selecting
// and highlighting controls stays inside the inspection UI.
export function observedState(
  snapshot: InspectionSnapshot,
  address: string,
  page?: string,
) {
  const url = new URL(address);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return {
    page,
    url: url.href,
    title: snapshot.title,
    controls: snapshot.controls.map(
      ({
        id,
        label,
        type,
        action,
        required,
        visible,
        enabled,
        readOnly,
        choices,
        choiceProblem,
        candidates,
      }) => ({
        id,
        label,
        type,
        action,
        required,
        visible,
        enabled,
        readOnly,
        choices: choices.map(({ label, value, enabled }) => ({
          label,
          value,
          enabled,
        })),
        choiceProblem,
        candidates: candidates.map(({ by, value }) => ({ by, value })),
      }),
    ),
    markers: snapshot.markers.map(({ selector, tag }) => ({ selector, tag })),
    unsupported: snapshot.unsupported,
    transitions: snapshot.transitions.map(({ selector, label }) => ({
      selector,
      label,
    })),
  };
}

export function discoveryReport(pages: ReturnType<typeof observedState>[]) {
  return {
    format: "veraflow-destination-discovery",
    version: 1,
    kind: "observations",
    pages,
  };
}
