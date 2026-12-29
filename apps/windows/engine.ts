import {
  Assistant,
  registration,
  type Command,
} from "../../src/assistance/host";
import {
  applyCollectionResponse,
  closeCollection,
  collectionQuestions,
  prepareCollectionRequest,
  readCollectionResponse,
  rememberCollection,
  reviewCollectionResponse,
} from "../../src/core/collection";
import { currentRecordScope } from "../../src/core/gaps";
import { checkAppActionRequirements } from "../../src/core/app-package";
import { emailDraftText } from "../../src/core/email-draft";
import {
  browseDesktopLibraryMigration,
  openDesktopLibraryRecord,
  openDesktopLibraryTemplate,
  prepareDesktopLibraryMigration,
  readDesktopLibrarySnippet,
} from "../../src/core/desktop-library-migration";
import { defaultPreferences, type Session } from "../../src/core/model";
import {
  createNativeAppRecord,
  inspectNativeAppPackage,
  inspectNativeAppRecord,
  openNativeAppRecord,
} from "../../src/core/native-app-record";
import {
  activateFormStep,
  activeSourceFields,
  applyRecordChanges,
  currentFormStep,
  fieldRequiresVerification,
  formAttention,
  guidedItems,
  noteStepPrepared,
  noteStepTransfer,
  prepareSections,
  prepareWorkflow,
  previewSections,
  sectionText,
  spreadsheetRow,
  startSession,
  verify,
} from "../../src/core/session";
import {
  planRecordValues,
  prefilledContent,
  readRecordInput,
  recordFormSource,
  recordValues,
  selectedSourceOutput,
  sourceFilename,
} from "../../src/core/source-record";
import {
  forgetSource,
  parseSource,
  sourceOutput,
  sourceParts,
  SourceSyntaxError,
} from "../../src/core/source";
import {
  candidateFields,
  candidateFromEvidence,
  extractCandidates,
  extractionFields,
  importCandidateFile,
  type Candidate,
} from "../../src/core/candidates";
import {
  previewStructuredProfile,
  readSourceProfile,
  type ProfileTables,
} from "../../src/core/source-profile";
import {
  csvRecord,
  csvRecords,
  delimitedRow,
  planCSVAppend,
  spreadsheetText,
  type CSVRecords,
} from "../../src/core/csv";
import { normalizeText } from "../../src/core/form";
import { en } from "../../src/locales/en";
import { zh } from "../../src/locales/zh-CN";

declare function hostReadTables(html: string, heading: string): string;
declare function hostSha256(text: string): string;

type Values = [string, string | null][];
type LinkedAppRecord = ReturnType<typeof openNativeAppRecord>;
type CsvContext = { data: CSVRecords; index: number };
type Request =
  | Command
  | {
      action: "desktop-library-prepare" | "desktop-library-browse";
      content: string;
    }
  | {
      action:
        | "desktop-library-template"
        | "desktop-library-record"
        | "desktop-library-snippet";
      content: string;
      id: string;
    }
  | {
      action:
        | "close"
        | "save"
        | "export-record"
        | "prepare-output"
        | "preview-output"
        | "extraction-fields"
        | "spreadsheet"
        | "collection-questions"
        | "collection-requests"
        | "commit-draft";
    }
  | { action: "inspect"; content: string }
  | { action: "inspect-app-package"; app: string }
  | { action: "create-app-record"; app: string; workspace: string }
  | { action: "inspect-app-record"; app: string; record: string }
  | {
      action: "open-app-record";
      app: string;
      record: string;
      workspace: string;
    }
  | { action: "open"; content: string; name: string; csv?: string }
  | { action: "open-json" | "open-csv"; text: string; name: string }
  | { action: "new-form"; fields: string[]; name: string }
  | { action: "edit"; values: Values }
  | { action: "verify"; field: string; value: string }
  | { action: "output"; id: string }
  | { action: "transfer"; id?: string }
  | { action: "step"; offset: -1 | 1 }
  | { action: "csv-row"; index: number }
  | { action: "plan-append"; text: string }
  | { action: "snippet"; id: string; selection?: string; clipboard?: string }
  | { action: "profile"; definition: string }
  | { action: "labeled"; text: string }
  | { action: "candidate-file"; definition: string; text?: string }
  | { action: "record-file"; text: string }
  | { action: "collection-export" | "collection-apply"; selected: string[] }
  | { action: "collection-review"; text: string }
  | { action: "collection-close"; selected: string[] }
  | { action: "profile-paste"; definition: string; text: string; html?: string }
  | { action: "profile-row"; index: number; mapping: [string, string][] }
  | { action: "validate-candidates" | "apply"; values: Values };

const ordinaryFormActions = new Set<Request["action"]>([
  "export-record",
  "spreadsheet",
  "plan-append",
  "collection-questions",
  "collection-export",
  "collection-review",
  "collection-apply",
  "collection-requests",
  "collection-close",
  "commit-draft",
]);

const digest = (text: string) => hostSha256(text).toLowerCase();

function availableOutputs(s: Session, allowed?: ReadonlySet<string>) {
  const step = currentFormStep(s);
  const source = parseSource(s.template.content);
  const outputs = step
    ? step.outputs.map((id) => sourceOutput(source, id))
    : source.outputs;
  return allowed ? outputs.filter(({ id }) => allowed.has(id)) : outputs;
}

function selectAvailableAppOutput(s: Session, linked: LinkedAppRecord) {
  const outputs = availableOutputs(s, linked.outputIds);
  if (!outputs.some(({ id }) => id === s.outputId)) s.outputId = outputs[0]?.id;
}

export function createBridge(chinese = false) {
  const words = chinese ? zh : en;
  const message = (key: string) =>
    Object.hasOwn(words, key) ? words[key as keyof typeof en] : key;
  const assistant = new Assistant(chinese);
  let session: Session | undefined;
  let csv: CsvContext | undefined;
  let appRecord: LinkedAppRecord | undefined;
  let records: ReturnType<typeof previewStructuredProfile>["records"] = [];
  let extraction: ReadonlyMap<string, Candidate> = new Map();
  let draft: Session | undefined;
  let response: ReturnType<typeof readCollectionResponse> | undefined;

  function recordDraft(s: Session): Session {
    return {
      ...s,
      fields: s.fields.map((field) => ({ ...field })),
      recordState: s.recordState ? structuredClone(s.recordState) : undefined,
      stepOutputs: s.stepOutputs
        ? new Map(
            [...s.stepOutputs].map(([id, progress]) => [
              id,
              {
                ...progress,
                transferred: new Set(progress.transferred),
                staleSections: new Set(progress.staleSections),
              },
            ]),
          )
        : undefined,
    };
  }

  function saveDraft(next: Session) {
    const content = prefilledContent(next);
    draft = next;
    return { content, filename: sourceFilename(next, "veraflow") };
  }

  function questionScope(s: Session) {
    const scope = currentRecordScope(s);
    const { questions } = collectionQuestions(s, scope, [
      words.booleanYes,
      words.booleanNo,
    ]);
    return { scope, questions };
  }

  function snapshot(
    s: Session,
    context: { csv?: CsvContext; appRecord?: LinkedAppRecord } = {
      csv,
      appRecord,
    },
  ) {
    const source = parseSource(s.template.content);
    const step = currentFormStep(s);
    const active = activeSourceFields(s)!;
    const attention = new Map(
      formAttention(s).map((entry) => [entry.index, entry.check]),
    );
    const outputs = availableOutputs(s, context.appRecord?.outputIds);
    const output = outputs.find(({ id }) => id === s.outputId);
    return {
      title: s.template.name,
      instructions: source.instructions,
      workflow: context.csv ? "csv" : (source.workflow ?? "form"),
      appRecord: context.appRecord?.binding,
      assistantEnabled: registration(context.appRecord) ? true : undefined,
      snippets: source.snippets,
      readOnly: s.readOnlySource ?? false,
      fields: s.fields.flatMap((field, index) => {
        if (
          !active.has(field.name) ||
          (step && !step.fields.includes(field.name))
        )
          return [];
        const control = s.controls?.get(field.name);
        return [
          {
            id: field.name,
            label: control?.label ?? field.name,
            instructions: control?.instructions,
            kind: control?.kind ?? "text",
            multiline: control?.multiline ?? false,
            optional: control?.optional ?? false,
            defaultValue:
              control?.kind === "boolean" ? control.defaultValue : undefined,
            options: Array.from(control?.options ?? [], ([id, label]) => ({
              id,
              label: control?.optionLabels?.get(id) ?? label,
            })),
            value: field.value,
            status: field.status,
            needsValue: attention.get(index) === false,
            needsCheck:
              !s.readOnlySource &&
              !!field.value?.trim() &&
              field.status !== "verified" &&
              fieldRequiresVerification(s, field),
          },
        ];
      }),
      outputs: outputs.map(({ id, label }) => ({ id, label })),
      outputId: output?.id,
      outputInstructions: output?.instructions,
      items:
        output && !source.snippets
          ? guidedItems(
              s,
              context.appRecord ? { outputOnly: true } : undefined,
            ).map((item) => ({
              ...item,
              statusLabel: message(
                {
                  prepared: "guidedPrepared",
                  verified: "guidedVerified",
                  missing: "guidedMissing",
                  optional: "guidedOptional",
                  unverified: "guidedUnverified",
                  invalid: "guidedInvalid",
                  stepBlocked: "guidedStepBlocked",
                }[item.status],
              ),
            }))
          : [],
      step: step
        ? {
            title: step.title,
            index: s.stepIndex ?? 0,
            count: source.steps!.length,
            ready: attention.size === 0,
          }
        : undefined,
      csv: context.csv
        ? { index: context.csv.index, count: context.csv.data.rows.length }
        : undefined,
    };
  }

  function loadCsvRow(s: Session, data: CSVRecords, index: number) {
    const values = csvRecord(data, index);
    const parsed = parseSource(s.template.content);
    s.sourceContext = {
      ...s.sourceContext,
      csv: { row: index + 1, rows: data.rows.length, file: parsed.csv?.file },
    };
    s.fields = startSession(s.template).fields.map((field) => {
      const value = values.has(field.name)
        ? normalizeText(s.controls?.get(field.name), values.get(field.name)!)
        : field.value;
      return {
        name: field.name,
        value,
        status: value === null ? "empty" : "captured",
        recordInput: value === null ? undefined : true,
      };
    });
    s.readOnlySource = true;
  }

  function open(content: string, name: string, csvText?: string) {
    const parsed = parseSource(content);
    const title = name
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
      .slice(0, 250)
      .trim();
    const s = startSession({
      id: "windows-file",
      name: parsed.title ?? (title || (chinese ? "核流表单" : "VeraFlow form")),
      content,
      folder: "",
      fieldOrder: [],
      placeholderStyle: "source",
      verificationEnabled:
        parsed.workflow === "csv" || csvText !== undefined
          ? false
          : defaultPreferences.verificationDefault,
      comparison: defaultPreferences.comparison,
    });
    s.unifiedForm = true;
    prepareWorkflow(s, true);
    if (!parsed.steps)
      s.outputId = parsed.defaultOutput ?? parsed.outputs[0]?.id;
    let nextCsv: CsvContext | undefined;
    if (parsed.workflow === "csv" || csvText !== undefined) {
      if (csvText === undefined) throw Error("invalidCSV");
      const data = csvRecords(csvText);
      loadCsvRow(s, data, 0);
      nextCsv = { data, index: 0 };
    }
    return activate(s, nextCsv);
  }

  function activate(
    s: Session,
    nextCsv?: CsvContext,
    nextAppRecord?: LinkedAppRecord,
  ) {
    const form = snapshot(s, { csv: nextCsv, appRecord: nextAppRecord });
    session = s;
    csv = nextCsv;
    appRecord = nextAppRecord;
    draft = undefined;
    response = undefined;
    records = [];
    extraction = new Map();
    return { form };
  }

  function review(s: Session, candidates: ReadonlyMap<string, Candidate>) {
    const rows = s.fields.flatMap((field) => {
      const entry = candidates.get(field.name);
      if (!entry || entry.status === "not_found") return [];
      return [
        {
          id: field.name,
          label: s.controls?.get(field.name)?.label ?? field.name,
          current: field.value,
          ...entry,
        },
      ];
    });
    extraction = candidates;
    return { candidates: rows };
  }

  async function execute(request: Request) {
    switch (request.action) {
      case "assistant-start":
      case "assistant-answer":
      case "assistant-cancel":
      case "assistant-accept": {
        const result = assistant.run(request, appRecord);
        return "changed" in result && result.changed && appRecord
          ? { changed: true, form: snapshot(appRecord.session) }
          : result;
      }
    }
    if (
      [
        "edit",
        "apply",
        "verify",
        "accept-ticket-model",
        "open",
        "create-app-record",
        "open-app-record",
        "close",
        "step",
        "output",
      ].includes(request.action)
    )
      assistant.cancel();
    switch (request.action) {
      case "desktop-library-prepare":
        return prepareDesktopLibraryMigration(request.content);
      case "desktop-library-browse":
        return browseDesktopLibraryMigration(request.content);
      case "desktop-library-template":
        return openDesktopLibraryTemplate(request.content, request.id);
      case "desktop-library-record":
        return openDesktopLibraryRecord(request.content, request.id);
      case "desktop-library-snippet":
        return readDesktopLibrarySnippet(request.content, request.id);
      case "inspect": {
        const source = parseSource(request.content);
        return {
          source: {
            title: source.title,
            workflow: source.workflow,
            csv: source.csv?.file,
            append: source.append?.file,
          },
        };
      }
      case "inspect-app-package":
        return {
          appWorkspaces: inspectNativeAppPackage(request.app, digest)
            .workspaces,
        };
      case "inspect-app-record":
        return {
          appWorkspaces: inspectNativeAppRecord(
            request.app,
            request.record,
            digest,
          ).workspaces,
        };
      case "create-app-record":
      case "open-app-record": {
        const linked =
          request.action === "create-app-record"
            ? createNativeAppRecord(request.app, request.workspace, digest)
            : openNativeAppRecord(
                request.app,
                request.record,
                request.workspace,
                digest,
              );
        selectAvailableAppOutput(linked.session, linked);
        return activate(linked.session, undefined, linked);
      }
      case "open":
        return open(request.content, request.name, request.csv);
      case "open-json": {
        let format: unknown;
        try {
          format = JSON.parse(request.text.replace(/^\uFEFF/, ""))?.format;
        } catch {
          // Ordinary form input also supports JSON5.
        }
        if (format === "veraflow-app" || format === "veraflow-app-record")
          throw Error(
            chinese
              ? "请选择“打开 App 记录”，并指定 App 软件包及记录文件。"
              : "Use Open App Record to choose an App package and its record file.",
          );
        return open(
          recordFormSource(request.name, readRecordInput(request.text), ""),
          request.name,
        );
      }
      case "open-csv": {
        const data = csvRecords(request.text);
        const content = recordFormSource(request.name, csvRecord(data, 0), "");
        return open(content, request.name, request.text);
      }
      case "new-form":
        return open(
          recordFormSource(
            request.name,
            new Map(request.fields.map((name) => [name, null])),
            "",
          ),
          request.name,
        );
      case "close":
        session = undefined;
        draft = undefined;
        response = undefined;
        csv = undefined;
        appRecord = undefined;
        records = [];
        extraction = new Map();
        forgetSource();
        return {};
      case "profile": {
        const profile = readSourceProfile(request.definition);
        return {
          profile: {
            id: profile.id,
            name: profile.name,
            keys: Object.keys(profile.fields),
          },
        };
      }
    }

    if (!session) throw Error("invalidSource");
    const s = session;
    if (appRecord && ordinaryFormActions.has(request.action))
      throw Error("appActionUnavailable");
    switch (request.action) {
      case "edit":
      case "validate-candidates":
      case "apply": {
        const values = new Map(request.values);
        if (
          request.action !== "edit" &&
          [...values.keys()].some((id) => !extraction.has(id))
        )
          throw Error("invalidCandidateFile");
        const changes = planRecordValues(s, values);
        if (request.action === "validate-candidates") return {};
        applyRecordChanges(s, changes, {
          source: request.action === "edit" ? "manual" : "candidate",
        });
        if (request.action === "apply") extraction = new Map();
        return { form: snapshot(s), changed: changes.length > 0 };
      }
      case "verify": {
        const index = s.fields.findIndex(({ name }) => name === request.field);
        if (s.readOnlySource || index < 0 || !s.fields[index].value?.trim())
          throw Error("noValue");
        const mode = s.mode;
        s.active = index;
        s.mode = "verify";
        try {
          const matched = verify(s, request.value, false);
          return { form: snapshot(s), matched, changed: true };
        } finally {
          s.mode = mode;
        }
      }
      case "output":
        if (
          !availableOutputs(s, appRecord?.outputIds).some(
            ({ id }) => id === request.id,
          )
        )
          throw Error(appRecord ? "appActionUnavailable" : "invalidSource");
        s.outputId = request.id;
        return { form: snapshot(s) };
      case "preview-output":
      case "prepare-output": {
        if (!s.outputId) throw Error("missingValue");
        if (appRecord && !appRecord.outputIds.has(s.outputId))
          throw Error("appActionUnavailable");
        const output = selectedSourceOutput(s);
        let parts: ReturnType<typeof prepareSections>;
        try {
          checkAppActionRequirements(
            s,
            appRecord?.requirements.get(s.outputId),
          );
          parts = prepareSections(s);
        } catch (error) {
          if (request.action !== "preview-output" || !(error instanceof Error))
            throw error;
          return {
            outputPreview: {
              notice: message(error.message),
              sections: previewSections(s.template, s).map((part) => ({
                label: "label" in part ? part.label : part.key,
                tokens: part.parts,
              })),
            },
          };
        }
        if (request.action === "prepare-output") noteStepPrepared(s);
        const draft = output.emailDraft ? emailDraftText(parts) : undefined;
        const phone = parts.filter(({ text }) => text.trim());
        return {
          output: {
            id: output.id,
            label: output.label,
            sections: parts,
            clipboardText:
              draft ??
              parts.map(({ text }) => text).join(output.delivery.separator),
            textFile: {
              text: draft ?? sectionText(parts),
              filename: parseSource(s.template.content).filename
                ? sourceFilename(s, "txt")
                : "veraflow-output.txt",
            },
            iphoneFile: phone.length
              ? {
                  text: draft ?? sectionText(phone, { labelSingle: true }),
                  filename: `veraflow-${output.id.slice(0, 60)}-iphone.txt`,
                }
              : undefined,
          },
        };
      }
      case "transfer":
        if (appRecord && (!s.outputId || !appRecord.outputIds.has(s.outputId)))
          throw Error("appActionUnavailable");
        noteStepTransfer(s, request.id);
        return {};
      case "step": {
        const next = (s.stepIndex ?? 0) + request.offset;
        if (!parseSource(s.template.content).steps?.[next])
          throw Error("invalidSource");
        if (request.offset > 0) {
          const attention = formAttention(s);
          if (attention.some(({ check }) => !check)) throw Error("incomplete");
          if (attention.length) throw Error("unverified");
        }
        activateFormStep(s, next);
        if (appRecord) selectAvailableAppOutput(s, appRecord);
        return { form: snapshot(s) };
      }
      case "save":
        if (appRecord) return appRecord.save();
        return {
          content: prefilledContent(s),
          filename: sourceFilename(s, "veraflow"),
        };
      case "export-record":
        return {
          content:
            JSON.stringify(Object.fromEntries(recordValues(s)), null, 2) + "\n",
          filename: sourceFilename(s, "json"),
        };
      case "csv-row":
        if (
          !csv ||
          !Number.isInteger(request.index) ||
          !csv.data.rows[request.index]
        )
          throw Error("invalidCSV");
        loadCsvRow(s, csv.data, request.index);
        csv.index = request.index;
        return { form: snapshot(s) };
      case "spreadsheet":
        return {
          content: delimitedRow(
            [...spreadsheetRow(s).values()].map(spreadsheetText),
            "\t",
          ),
        };
      case "plan-append": {
        const data = csvRecords(request.text, true);
        const values = new Map(
          [...spreadsheetRow(s, data.headers)].map(([name, value]) => [
            name,
            spreadsheetText(value),
          ]),
        );
        const plan = planCSVAppend(
          request.text,
          data,
          values,
          parseSource(s.template.content).append?.duplicateKey,
        );
        return { append: { ...plan, headers: data.headers } };
      }
      case "snippet": {
        const source = parseSource(s.template.content);
        if (
          !source.snippets ||
          !source.outputs.some(({ id }) => id === request.id)
        )
          throw Error("invalidSource");
        const context = {
          timestamp: new Date(),
          templateName: s.template.name,
          selection: request.selection,
          clipboard: request.clipboard,
          selectionOrClipboard: request.selection ?? request.clipboard,
        };
        const tokens = sourceParts(
          source,
          new Map(),
          undefined,
          request.id,
          context,
        )[0].parts;
        const required = tokens
          .filter((token) => token.missing)
          .map((token) => token.text);
        return required.length
          ? { required }
          : { content: tokens.map((token) => token.text).join("") };
      }
      case "collection-questions": {
        const { questions } = questionScope(s);
        if (!questions.length) throw Error("collectionNoQuestions");
        return { questions };
      }
      case "collection-export": {
        if (s.readOnlySource) throw Error("readOnlyCSV");
        const { scope, questions } = questionScope(s);
        const chosen = new Set(request.selected);
        const { request: document, link } = await prepareCollectionRequest(
          s,
          scope,
          questions.filter(({ id, required }) => required || chosen.has(id)),
        );
        const next = recordDraft(s);
        rememberCollection(next, link);
        return {
          ...saveDraft(next),
          collectionFile: {
            text: JSON.stringify(document, null, 2) + "\n",
            filename: `request-${document.requestId}.json`,
          },
        };
      }
      case "collection-review": {
        response = undefined;
        const incoming = readCollectionResponse(request.text);
        const review = await reviewCollectionResponse(s, incoming);
        if (review.status === "duplicate") throw Error("collectionDuplicate");
        response = incoming;
        return {
          collectionChanges: review.changes.map(
            ({ index, previous, value }) => {
              const id = s.fields[index].name;
              return {
                id,
                label: s.controls?.get(id)?.label ?? id,
                previous,
                value,
              };
            },
          ),
        };
      }
      case "collection-apply": {
        if (!response) throw Error("invalidCollectionResponse");
        const next = recordDraft(s);
        await applyCollectionResponse(
          next,
          response,
          new Set(request.selected),
        );
        return saveDraft(next);
      }
      case "collection-requests":
        return {
          collectionRequests: (s.recordState?.requests ?? [])
            .filter((request) => !request.closed)
            .map((request) => ({
              id: request.id,
              responses: request.applied.length,
            })),
        };
      case "collection-close": {
        const next = recordDraft(s);
        for (const id of request.selected) closeCollection(next, id);
        return saveDraft(next);
      }
      case "commit-draft": {
        if (!draft) throw Error("invalidSource");
        const form = snapshot(draft);
        session = draft;
        draft = undefined;
        response = undefined;
        return { form };
      }
      case "extraction-fields":
        return { content: JSON.stringify(extractionFields(s), null, 2) + "\n" };
      case "labeled":
        return review(s, extractCandidates(candidateFields(s), request.text));
      case "candidate-file":
        return review(
          s,
          importCandidateFile(
            candidateFields(s),
            request.definition,
            request.text,
          ),
        );
      case "record-file":
        return review(
          s,
          new Map(
            [...readRecordInput(request.text)].map(([id, value]) => {
              if (!s.fields.some((field) => field.name === id))
                throw Error("recordUnknownField:" + id);
              return [
                id,
                {
                  status: "found",
                  alternatives:
                    value === null
                      ? []
                      : [
                          {
                            value,
                            origin: "direct",
                            evidence: [{ quote: value }],
                          },
                        ],
                  clear: value === null,
                } satisfies Candidate & { clear: boolean },
              ];
            }),
          ),
        );
      case "profile-paste": {
        records = [];
        const profile = readSourceProfile(request.definition);
        const preview = previewStructuredProfile(
          profile,
          request,
          (html, heading) =>
            JSON.parse(hostReadTables(html, heading)) as ProfileTables,
        );
        records = preview.records;
        return {
          preview: {
            method: preview.method,
            section: preview.section,
            issue: preview.issue && message(preview.issue),
            records: records.map((record) => ({
              ...record,
              issue: record.issue && message(record.issue),
              cells: Object.fromEntries(record.cells),
            })),
          },
        };
      }
      case "profile-row": {
        const record = records[request.index];
        if (!record || record.issue)
          throw Error(record?.issue ?? "profileSelectRecord");
        const candidates = new Map<string, Candidate>();
        for (const [key, id] of request.mapping) {
          if (
            !s.fields.some((field) => field.name === id) ||
            candidates.has(id)
          )
            throw Error("profileInvalidMapping");
          candidates.set(
            id,
            candidateFromEvidence(s.controls?.get(id), record.cells.get(key)),
          );
        }
        return review(s, candidates);
      }
    }
  }

  return async (input: string) => {
    try {
      return JSON.stringify(await execute(JSON.parse(input)));
    } catch (error) {
      const key = error instanceof Error ? error.message : "invalidSource";
      const separator = key.indexOf(":");
      return JSON.stringify({
        error:
          error instanceof SourceSyntaxError
            ? [error.line && `${words.sourceLine} ${error.line}`, error.detail]
                .filter(Boolean)
                .join(" · ")
            : separator < 0
              ? message(key)
              : `${message(key.slice(0, separator))} · ${key.slice(separator + 1)}`,
      });
    }
  };
}
