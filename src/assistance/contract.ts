// Plain data only. Record identity, permissions and revisions stay with the host.
export interface AssistanceRequest {
  version: 1;
  requestId: string;
  task: string;
  language: "en" | "zh-CN";
  inputs: Readonly<Record<string, string>>;
}
export interface Citation {
  articleId: string;
  language: string;
  revision: string;
  title: string;
  section?: string;
}
export interface Response {
  version: 1;
  requestId: string;
  outcome: "answer" | "insufficient";
  answer: string;
  questions: string[];
  suggestions: string[];
  evidence: Citation[];
  edits: { field: string; value: string }[];
}
export interface Registration {
  appId: string;
  revision: string;
  workspaceId: string;
  task: string;
  inputs: readonly string[];
  targets: readonly string[];
  sources: readonly (Citation & { excerpt: string })[];
  provide: (request: AssistanceRequest) => unknown;
}

function requireValid(test: unknown): asserts test {
  if (!test) throw Error("invalidAssistance");
}
function shape(value: unknown, keys: string[]) {
  requireValid(value && typeof value === "object" && !Array.isArray(value));
  const names = Object.keys(value);
  requireValid(
    names.length === keys.length && keys.every((k) => Object.hasOwn(value, k)),
  );
}
function text(value: unknown, max: number) {
  requireValid(
    typeof value === "string" &&
      value.length <= max &&
      value.trim() &&
      !/[\p{Cc}\p{Cf}]/u.test(value.replace(/\n/g, "")),
  );
}

export function validateResponse(
  raw: unknown,
  request: AssistanceRequest,
  host: Registration,
) {
  // Copy before review so a provider cannot change a pending suggestion.
  const wire = JSON.stringify(raw);
  requireValid(wire && wire.length <= 12000);
  const value: Response = JSON.parse(wire);
  shape(value, [
    "version",
    "requestId",
    "outcome",
    "answer",
    "questions",
    "suggestions",
    "evidence",
    "edits",
  ]);
  requireValid(
    value.version === 1 &&
      value.requestId === request.requestId &&
      (value.outcome === "answer" || value.outcome === "insufficient"),
  );
  text(value.answer, 600);
  for (const list of [value.questions, value.suggestions]) {
    requireValid(Array.isArray(list) && list.length <= 4);
    for (const item of list) text(item, 300);
  }
  requireValid(Array.isArray(value.edits) && value.edits.length <= 1);
  requireValid(Array.isArray(value.evidence) && value.evidence.length <= 3);
  if (value.outcome === "insufficient")
    requireValid(!value.edits.length && !value.suggestions.length);
  else requireValid(value.evidence.length);
  for (const edit of value.edits) {
    shape(edit, ["field", "value"]);
    requireValid(host.targets.includes(edit.field));
    text(edit.value, 1000);
  }
  const evidence = value.evidence.map((c) => {
    const keys = ["articleId", "language", "revision", "title"];
    if (Object.hasOwn(c, "section")) keys.push("section");
    shape(c, keys);
    const source = host.sources.find(
      (s) =>
        s.articleId === c.articleId &&
        s.language === request.language &&
        s.language === c.language &&
        s.revision === c.revision &&
        s.title === c.title &&
        s.section === c.section,
    );
    requireValid(source);
    return source;
  });
  requireValid(new Set(evidence).size === evidence.length);
  return { ...value, evidence };
}
