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
  controls: InspectionControl[];
  markers: { selector: string; tag: string }[];
  unsupported: number;
  transitions: { selector: string; label: string }[];
};
