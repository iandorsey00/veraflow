import { normalizeRecordValue, readRecordInput } from "../core/source-record";
import { isPdfDestination } from "./destination-spec";
import {
  pdfFileLimit,
  pinPdf,
  type PdfDestination,
} from "./pdf-destination-spec";
import {
  storePdfFont,
  storePdfTemplate,
  storedPdfSetup,
  previewVisualPdf,
  validatePdf,
} from "./pdf-destination";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { BrowserContext, Page } from "playwright";
import { parseSource } from "../core/source";
import {
  advanceConfigured,
  openConfigured,
  locate,
  transitionControl,
} from "./configured-browser";
import {
  destinationUrl,
  destinationPages,
  pinDestination,
  validateBrowserInspection,
  DestinationSchemaError,
  type DestinationField,
  type DestinationPage,
  type DestinationTransition,
  type ConfiguredDestination,
} from "./destination-spec";
import {
  discoveryReport,
  observedState,
  type InspectionPage,
  type InspectionSnapshot,
} from "./inspection-page";
import {
  readDestination,
  readWorkflow,
  readWorkflowJSON,
  type Workflow,
} from "./spec";
import { definition, registerWorkflow } from "./engine";
import type { WorkflowDatabase } from "./store";

const idleMs = 15 * 60_000;
const timeouts = { fieldMs: 2500, runMs: 30000 };
const browserScript = new URL("./inspection-browser.js", import.meta.url);
const browserErrorTypes = new Set([
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "RangeError",
  "Error",
]);
const inspectionFailures = {
  startup: "destinationBrowserUnavailable",
  navigation: "inspectionNavigationFailed",
  initialization: "inspectionInitializationFailed",
  discovery: "inspectionDiscoveryFailed",
} as const;
const text = (value: unknown) => {
  if (typeof value !== "string" || !value)
    throw Error("workflowMissingArgument");
  return value;
};
type Opened = Awaited<ReturnType<typeof openConfigured>>;
type Issue = {
  code: string;
  field?: string;
  otherField?: string;
  optionId?: string;
  property?: string;
  page?: string;
};
type Mapping = DestinationField;
function checkableMapping(
  value: unknown,
): value is Pick<Mapping, "fieldId" | "locator"> {
  const item = value as Partial<Mapping> | null;
  return (
    typeof item?.fieldId === "string" &&
    (item.locator?.by === "css" || item.locator?.by === "label") &&
    typeof item.locator.value === "string" &&
    item.locator.value.length <= 512 &&
    (item.locator.by === "label" || !item.locator.value.includes(">>"))
  );
}

function nativeFields(form: string) {
  const source = parseSource(form);
  if (
    source.snippets ||
    source.workflow === "csv" ||
    source.workflow === "append" ||
    source.responses.size ||
    source.verification.size ||
    source.recordState
  )
    throw Error("workflowNeedsBlankForm");
  return source.fields.map((id) => {
    const control = source.controls.get(id);
    return {
      id,
      label: control?.label ?? id,
      kind: control?.kind ?? "text",
      options:
        control?.kind === "boolean"
          ? [
              { id: "true", label: "true" },
              { id: "false", label: "false" },
            ]
          : [...(control?.options ?? [])].map(([id, label]) => ({
              id,
              label: control?.optionLabels?.get(id) ?? label,
            })),
    };
  });
}

type Session = {
  id: string;
  token: string;
  url: string;
  abort: AbortController;
  expiry?: ReturnType<typeof setTimeout>;
  context?: BrowserContext;
  opened?: Opened;
  snapshot?: InspectionSnapshot;
  manual: boolean;
};

export class DestinationAuthoring {
  private session?: Session;
  private readonly checkedPages = new Map<
    string,
    { required: string[]; native: string[] }
  >();

  constructor(
    private db: WorkflowDatabase,
    private newContext: () => Promise<BrowserContext>,
    private report: (diagnostic: string) => void = console.error,
  ) {}

  async close() {
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    clearTimeout(session.expiry);
    session.abort.abort();
    await session.context?.close().catch(() => {});
  }

  private touch(session: Session) {
    clearTimeout(session.expiry);
    session.expiry = setTimeout(() => {
      if (this.session === session) void this.close();
    }, idleMs);
    session.expiry.unref();
  }

  private get(id: unknown) {
    const session = this.session;
    if (
      !session ||
      session.id !== id ||
      !session.opened ||
      !session.opened.available()
    )
      throw Error("inspectionClosed");
    return session as Session & { opened: Opened };
  }

  private async inspect<T>(session: Session, operation: () => Promise<T>) {
    // A site's JavaScript can stop responding. Close only its inspection
    // context so the dashboard and execution contexts can keep working.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(Error("inspectionTimedOut"));
            if (this.session === session) void this.close();
          }, 10000);
          timer.unref();
        }),
      ]);
    } catch (error) {
      if (
        session.opened?.available() === false &&
        !(error instanceof Error && error.message === "inspectionTimedOut")
      )
        throw Error("inspectionClosed");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async open(raw: unknown, localOrigin: string, approved: unknown) {
    if (approved !== true) throw Error("inspectionApprovalRequired");
    const url = destinationUrl(raw);
    if (!url || url.origin === localOrigin) throw Error("inspectionInvalidUrl");
    await this.close();
    const session: Session = {
      id: crypto.randomUUID(),
      token: "__veraflowInspection_" + crypto.randomUUID(),
      url: url.href,
      abort: new AbortController(),
      manual: false,
    };
    this.session = session;
    let stage: keyof typeof inspectionFailures = "startup";
    let firstPage: Page | undefined;
    let browserErrorType: string | undefined;
    const recordPageError = (error: Error) => {
      if (!browserErrorType && browserErrorTypes.has(error.name))
        browserErrorType = error.name;
    };
    try {
      const context = await this.newContext();
      session.context = context;
      const guard = () => {
        if (this.session !== session || session.abort.signal.aborted)
          throw Error("inspectionClosed");
      };
      guard();
      stage = "initialization";
      // Load raw JavaScript as an asset so no Node-side loader can inject a
      // helper into browser code. Install before the destination's own scripts.
      const source = await readFile(browserScript, "utf8");
      context.once("page", (page) => {
        firstPage = page;
        page.on("pageerror", recordPageError);
      });
      await context.addInitScript({
        content: `(() => {\n${source}\ninstallInspection(${JSON.stringify(session.token)});\n})();`,
      });
      stage = "navigation";
      const opened = await openConfigured(
        context,
        { url: url.href, timeouts },
        guard,
        false,
        session.abort.signal,
        true,
      );
      session.opened = opened;
      const ended = () => {
        if (this.session === session) void this.close();
      };
      opened.page.once("close", ended);
      opened.page.once("crash", ended);
      stage = "initialization";
      const ready = await this.inspect(session, () =>
        opened.page.evaluate((key) => {
          const inspection = (window as unknown as Partial<InspectionPage>)[
            key
          ];
          return (
            !!inspection &&
            ["scan", "selected", "mode", "highlight", "ids", "permit"].every(
              (method) =>
                typeof inspection[method as keyof typeof inspection] ===
                "function",
            )
          );
        }, session.token),
      );
      if (!ready) throw Error("inspectionInitializationFailed");
      stage = "discovery";
      this.touch(session);
      return await this.inspect(session, () => this.scan(this.get(session.id)));
    } catch (error) {
      const cause = error instanceof Error ? error.message : "";
      let code: string = inspectionFailures[stage];
      if (
        [
          "inspectionTimedOut",
          "destinationNavigation",
          "inspectionAccessDenied",
        ].includes(cause)
      )
        code = cause;
      else if (
        cause === "inspectionClosed" ||
        cause === "destinationBrowserClosed" ||
        session.abort.signal.aborted ||
        firstPage?.isClosed()
      )
        code = "inspectionClosed";
      const detail =
        stage === "initialization" && browserErrorType
          ? ` (${browserErrorType})`
          : "";
      this.report(
        `veraflow: destination inspection ${stage}: ${code}${detail}`,
      );
      if (this.session === session) await this.close();
      else await session.context?.close().catch(() => {});
      throw Error(code);
    } finally {
      firstPage?.off("pageerror", recordPageError);
    }
  }

  private async scan(session: ReturnType<DestinationAuthoring["get"]>) {
    const { page, check, documentStatus } = session.opened;
    check();
    if ([401, 403, 429].includes(documentStatus() ?? 0))
      throw Error("inspectionAccessDenied");
    this.touch(session);
    const snapshot = await page.evaluate((key) => {
      const inspection = (window as unknown as InspectionPage)[key];
      return { ...inspection.scan(), selected: inspection.selected() };
    }, session.token);
    if (snapshot.accessDenied) throw Error("inspectionAccessDenied");
    for (const control of snapshot.controls) {
      // CSS candidates are checked in the document. Exact-label candidates
      // also use the same Playwright locator semantics as the executor.
      const candidate = control.candidates.find(({ by }) => by === "label");
      if (!candidate) continue;
      const ids = await this.locatorIds(session, candidate);
      if (ids.length !== 1 || ids[0] !== control.id)
        control.candidates = control.candidates.filter(
          ({ by }) => by !== "label",
        );
    }
    check();
    session.snapshot = snapshot;
    return {
      session: session.id,
      url: session.url,
      ...snapshot,
      discovery: discoveryReport([observedState(snapshot, session.url)]),
    };
  }

  private async refreshControls(
    session: ReturnType<DestinationAuthoring["get"]>,
  ) {
    try {
      return await this.scan(session);
    } catch (error) {
      if (error instanceof Error && error.message === "inspectionAccessDenied")
        throw error;
      session.opened.check();
      if (session.opened.page.isClosed()) throw Error("inspectionClosed");
      this.report(
        "veraflow: destination inspection discovery: inspectionDiscoveryFailed",
      );
      throw Error("inspectionDiscoveryFailed");
    }
  }

  private async locatorIds(
    session: ReturnType<DestinationAuthoring["get"]>,
    locator: DestinationField["locator"],
  ) {
    const { page, check } = session.opened;
    check();
    const ids = await locate(page, {
      locator,
    }).evaluateAll(
      (elements, key) =>
        (window as unknown as InspectionPage)[key].ids(elements),
      session.token,
    );
    check();
    return ids;
  }

  private form(args: Record<string, unknown>) {
    return args.workflow !== undefined
      ? definition(
          this.db.read(),
          text(args.workflow),
          text(args.workflowRevision),
        ).form
      : text(args.form);
  }

  private pageKey(
    form: string,
    page: DestinationPage,
    fieldMs: number,
    next?: Pick<DestinationPage, "url" | "identity">,
  ) {
    return createHash("sha256")
      .update(
        JSON.stringify([
          form,
          page.id,
          page.name,
          page.url,
          page.identity,
          page.ready,
          page.fields,
          page.timeoutMs,
          page.transition,
          fieldMs,
          next?.url,
          next?.identity,
        ]),
      )
      .digest("hex");
  }

  private revisionIssue(pinned: ConfiguredDestination, baseline: unknown) {
    const sameRevisionChanged = (old: ConfiguredDestination) =>
      old.config.id === pinned.config.id &&
      old.config.revision === pinned.config.revision &&
      old.fingerprint !== pinned.fingerprint;
    return (baseline !== undefined &&
      sameRevisionChanged(pinDestination(baseline))) ||
      this.db
        .read()
        .definitions.some(
          ({ workflow }) =>
            workflow.destination.config &&
            sameRevisionChanged(workflow.destination),
        )
      ? { code: "destinationRevisionExists" }
      : undefined;
  }

  private review(args: Record<string, unknown>) {
    const form = this.form(args);
    const pinned = pinDestination(args.config);
    if (pinned.config.version !== 2) throw Error("invalidDestination");
    const { pages, timeouts } = pinned.config;
    const issues: Issue[] = [];
    const revision = this.revisionIssue(pinned, args.baseline);
    if (revision) issues.push(revision);
    const pageChecks = pages.flatMap((page, index) => {
      const warnings = this.checkedPages.get(
        this.pageKey(form, page, timeouts.fieldMs, pages[index + 1]),
      );
      if (warnings) return [{ page: page.id, warnings }];
      issues.push({ code: "inspectionPageUnchecked", page: page.id });
      return [];
    });
    return { issues, pageChecks, ...(issues.length ? {} : { pinned }), form };
  }

  private async validate(args: Record<string, unknown>): Promise<{
    issues: Issue[];
    warnings?: { required: string[]; native: string[] };
    pinned?: ConfiguredDestination;
    form?: string;
    pageValidated?: string;
  }> {
    const session = this.get(args.session);
    const form = this.form(args);
    const partial = args.pageOnly === true;
    let pinned: ConfiguredDestination | undefined;
    let definition;
    try {
      if (partial && args.next)
        definition = validateBrowserInspection(args.config);
      else {
        pinned = pinDestination(args.config);
        definition = pinned.config;
      }
    } catch (error) {
      return {
        issues: [
          error instanceof DestinationSchemaError
            ? {
                code: "inspectionSchemaProperty",
                field: error.field,
                property: error.property,
              }
            : { code: "invalidDestination" },
        ],
      };
    }
    const snapshot = await this.refreshControls(session);
    const pages = destinationPages(definition);
    const config =
      args.pageOnly === true
        ? { ...pages[0], ...(args.page as DestinationPage) }
        : definition.version === 2
          ? pages.find(({ id }) => id === args.pageId)
          : pages[0];
    if (!config) return { issues: [{ code: "destinationPageChanged" }] };
    // In a partial draft, check only the active page. Registration still
    // parses the whole pinned destination and requires evidence for every page.
    if (
      partial &&
      (definition.version !== 1 ||
        JSON.stringify([
          config.url,
          config.identity,
          config.fields,
          config.ready,
        ]) !==
          JSON.stringify([
            pages[0].url,
            pages[0].identity,
            pages[0].fields,
            pages[0].ready,
          ]))
    )
      throw Error("invalidDestination");
    const next = partial
      ? (args.next as DestinationPage | undefined)
      : pages[pages.indexOf(config) + 1];
    const pagePath =
      partial || definition.version === 2 ? config.id : undefined;
    const issues: Issue[] = [];
    const marker = await session.opened.page
      .locator("css=" + config.identity.selector)
      .evaluateAll(
        (elements) =>
          elements.length === 1 &&
          (elements[0].matches(
            "form, main, section, article, h1, h2, dialog, [role=dialog], [role=main], [role=region]",
          ) ||
            (elements[0].matches("div") &&
              !!elements[0].querySelector("input, select, textarea"))),
      )
      .catch(() => false);
    if (
      config.url !== session.url ||
      config.identity.title !== snapshot.title ||
      config.identity.title !== (await session.opened.page.title()) ||
      !marker
    )
      issues.push({ code: "destinationPageChanged" });
    if (
      config.ready &&
      (await session.opened.page
        .locator("css=" + config.ready)
        .count()
        .catch(() => -1)) < 0
    )
      issues.push({ code: "inspectionInvalidReady" });
    if (!partial && pinned) {
      const revision = this.revisionIssue(pinned, args.baseline);
      if (revision) issues.push(revision);
    }

    const fields = nativeFields(form);
    const native = new Map(fields.map((field) => [field.id, field]));
    const assigned = new Map<string, string>();
    for (const row of config.fields) {
      const warn = (code: string) => issues.push({ field: row.fieldId, code });
      const field = native.get(row.fieldId);
      if (!field) {
        warn("workflowUnknownField");
        continue;
      }
      const ids = await this.locatorIds(session, row.locator).catch(() => []);
      const control =
        ids.length === 1 && snapshot.controls.find(({ id }) => id === ids[0]);
      if (!control || (row.when && (!control.visible || !control.enabled))) {
        warn("inspectionLocator");
        continue;
      }
      const previous = assigned.get(control.id);
      if (previous)
        issues.push({
          code: "inspectionDuplicateControl",
          field: row.fieldId,
          otherField: previous,
        });
      else assigned.set(control.id, row.fieldId);
      if (
        row.action !== control.action ||
        control.readOnly ||
        !control.visible ||
        !control.enabled ||
        (row.action === "checkbox" && field.kind !== "boolean") ||
        (row.action === "fill" && field.kind === "boolean")
      )
        warn("destinationControlIncompatible");
      if (row.action === "select" || row.action === "radio") {
        if (
          control.choiceProblem ||
          (field.options.length &&
            Object.keys(row.valueMap ?? {}).some(
              (id) => !field.options.some((option) => option.id === id),
            ))
        )
          warn("inspectionChoiceMapping");
        const options = field.options.length
          ? field.options.map(
              ({ id }) =>
                [
                  id,
                  row.valueMap
                    ? Object.hasOwn(row.valueMap, id)
                      ? row.valueMap[id]
                      : undefined
                    : id,
                ] as const,
            )
          : Object.entries(row.valueMap ?? {});
        for (const [id, mapped] of options)
          if (
            !control.choices.some(
              ({ value, enabled }) => enabled && value === mapped,
            )
          )
            issues.push({
              code: "inspectionChoiceMapping",
              field: row.fieldId,
              optionId: id,
              property: "valueMap",
            });
      }
      if (row.when) {
        const controller = native.get(row.when.fieldId);
        if (
          controller?.options.length &&
          !controller.options.some(({ id }) => id === row.when?.equals)
        )
          warn("inspectionConditionValue");
      }
    }
    if (config.transition) {
      try {
        if (
          !next ||
          !destinationUrl(next.url) ||
          new URL(next.url).origin !== new URL(config.url).origin
        )
          throw Error("inspectionNextUrl");
        if (
          config.transition.approved !== true ||
          !checkableMapping({
            fieldId: "transition",
            locator: config.transition.locator,
          }) ||
          config.transition.locator.by !== "css"
        )
          throw Error("inspectionApprovalRequired");
        const control = await transitionControl(
          session.opened.page,
          config.transition,
          next.url,
          100,
          session.opened.check,
        );
        await control.dispose();
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        issues.push({
          code: ["inspectionNextUrl", "inspectionApprovalRequired"].includes(
            code,
          )
            ? code
            : "destinationTransitionUnavailable",
        });
      }
    }
    session.opened.check();
    const pageValidated = pagePath && !issues.length ? pagePath : undefined;
    const warnings = {
      required: snapshot.controls
        .filter(
          ({ required, visible, id }) =>
            required && visible && !assigned.has(id),
        )
        .map(({ label }) => label),
      native: fields
        .filter(
          ({ id }) =>
            !pages.some(({ fields }) =>
              fields.some(({ fieldId }) => id === fieldId),
            ),
        )
        .map(({ label }) => label),
    };
    if (pagePath) {
      const key = (page: DestinationPage, following?: DestinationPage) =>
        this.pageKey(form, page, definition.timeouts.fieldMs, following);
      // A different layout or mapping must pass live checks again. Evidence
      // is session-local and contains no site metadata or source values.
      if (!issues.length) {
        if (this.checkedPages.size >= 128)
          this.checkedPages.delete(this.checkedPages.keys().next().value!);
        this.checkedPages.set(key(config, next), warnings);
      } else this.checkedPages.delete(key(config, next));
      for (const issue of issues) issue.page = pagePath;
      if (!partial)
        for (const [index, page] of pages.entries())
          if (
            page !== config &&
            !this.checkedPages.has(key(page, pages[index + 1]))
          )
            issues.push({ code: "inspectionPageUnchecked", page: page.id });
    }
    return {
      issues,
      warnings,
      pageValidated,
      ...(!partial && !issues.length ? { pinned } : {}),
      form,
    };
  }

  private inspectionIdentity(
    raw: unknown,
    next = false,
  ): Pick<DestinationPage, "url" | "identity" | "ready"> {
    const item = raw as Partial<DestinationPage> | null;
    if (!item || !destinationUrl(item.url))
      throw Error(next ? "inspectionNextUrl" : "inspectionInvalidUrl");
    if (
      !item.identity ||
      typeof item.identity.title !== "string" ||
      !item.identity.title.trim() ||
      item.identity.title.length > 512 ||
      typeof item.identity.selector !== "string" ||
      !item.identity.selector.trim() ||
      item.identity.selector.length > 512 ||
      item.identity.selector.includes(">>")
    )
      throw Error(
        next ? "inspectionNextIdentity" : "inspectionCurrentIdentity",
      );
    if (
      item.ready !== undefined &&
      !checkableMapping({
        fieldId: "ready",
        locator: { by: "css", value: item.ready },
      })
    )
      throw Error("inspectionInvalidReady");
    return { url: item.url!, identity: item.identity, ready: item.ready };
  }

  private async selection(session: ReturnType<DestinationAuthoring["get"]>) {
    const { page, check } = session.opened;
    const selected = await page.evaluate(
      (key) => (window as unknown as InspectionPage)[key].selected(),
      session.token,
    );
    check();
    return selected;
  }

  private async register(
    args: Record<string, unknown>,
    form: string,
    config: unknown,
  ) {
    const prior =
      args.workflow !== undefined
        ? definition(
            this.db.read(),
            text(args.workflow),
            text(args.workflowRevision),
          ).workflow
        : undefined;
    const initial: Omit<Workflow, "destination"> = prior ?? {
      format: "veraflow-workflow",
      version: 1,
      id: text(args.id),
      revision: text(args.revision),
      title: text(args.title),
      scope: { step: null },
      collection: { provider: "native-file" },
      policy: {
        autofill: "manual",
        defaults: "confirm",
        maxAttempts: 2,
        completion: "human-review",
      },
    };
    const workflow = {
      ...initial,
      revision: text(args.revision),
      destination: config,
    };
    // The normal workflow parser and registration validate the full definition.
    const parsed = readWorkflow(JSON.stringify(workflow));
    await this.db.update((state) => registerWorkflow(state, parsed, form));
    return { id: parsed.id, revision: parsed.revision };
  }

  private async handlePdf(action: string, args: Record<string, unknown>) {
    if (action === "builder-pdf-upload" || action === "builder-pdf-font") {
      const data = text(args.data);
      if (
        data.length > Math.ceil(pdfFileLimit / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
      )
        throw Error("pdfLimit");
      const bytes = Buffer.from(data, "base64");
      return action === "builder-pdf-font"
        ? storePdfFont(this.db.folder, bytes)
        : storePdfTemplate(this.db.folder, bytes, args.visual === true);
    }
    if (action === "builder-pdf-import") {
      const { pdf: config } = pinPdf(
        readWorkflowJSON(text(args.source), true, "invalidPdfDestination"),
      );
      return {
        config,
        ...(await storedPdfSetup(this.db.folder, config)),
      };
    }
    if (action === "builder-pdf-load") {
      const { workflow } = definition(
        this.db.read(),
        text(args.workflow),
        text(args.workflowRevision),
      );
      if (!isPdfDestination(workflow.destination))
        throw Error("invalidPdfDestination");
      const { pdf: config } = workflow.destination;
      return {
        config,
        ...(await storedPdfSetup(this.db.folder, config)),
      };
    }
    if (action !== "builder-pdf-validate" && action !== "builder-pdf-register")
      throw Error("workflowUnknownAction");
    const form = this.form(args);
    const pinned = pinPdf(args.config);
    const { pdf: config, fingerprint } = pinned;
    const duplicateRevision = ({
      pdf,
      fingerprint: previous,
    }: PdfDestination) =>
      pdf.id === config.id &&
      pdf.revision === config.revision &&
      previous !== fingerprint;
    if (
      this.db
        .read()
        .definitions.some(
          ({ workflow }) =>
            isPdfDestination(workflow.destination) &&
            duplicateRevision(workflow.destination),
        )
    )
      throw Error("destinationRevisionExists");
    const { controls } = await validatePdf(this.db.folder, pinned);
    const native = new Map(
      nativeFields(form).map((field) => [field.id, field]),
    );
    for (const mapping of config.fields) {
      const { fieldId, target } = mapping;
      const field = native.get(fieldId);
      if (!field) throw Error("workflowUnknownField");
      if ("kind" in mapping) {
        if (
          mapping.kind === "mark" &&
          !field.options.some(({ id }) => id === mapping.equals)
        )
          throw Error("pdfChoiceMapping");
        continue;
      }
      const { choices } = mapping;
      if (
        controls.find(({ name }) => name === target)?.choices &&
        (!field.options.length ||
          !choices ||
          field.options.some(({ id }) => !Object.hasOwn(choices, id)) ||
          Object.keys(choices).length !== field.options.length)
      )
        throw Error("pdfChoiceMapping");
    }
    return {
      config,
      fingerprint,
      ...(action === "builder-pdf-register"
        ? { registered: await this.register(args, form, config) }
        : {}),
    };
  }

  async visualPreview(args: Record<string, unknown>) {
    const destination = pinPdf(args.config);
    if (destination.adapter !== "pdf-overlay")
      throw Error("invalidPdfDestination");
    const form = this.form(args);
    const fields = nativeFields(form);
    const controls = parseSource(form).controls;
    const input =
      args.sample !== undefined
        ? readRecordInput(text(args.sample))
        : undefined;
    const values = Object.fromEntries(
      fields.map(({ id, kind, options }) => [
        id,
        input
          ? normalizeRecordValue({ controls }, id, input.get(id) ?? null)
          : (options[0]?.id ??
            (kind === "number"
              ? "+001.250e2"
              : kind === "date"
                ? "2026-11-29"
                : kind === "textarea"
                  ? "Example\nSecond line"
                  : "Example")),
      ]),
    );
    return previewVisualPdf(this.db.folder, destination, values);
  }

  async handle(action: string, args: Record<string, unknown>, origin: string) {
    if (action.startsWith("builder-pdf-")) return this.handlePdf(action, args);
    if (action === "builder-open")
      return this.open(args.url, origin, args.approved);
    if (action === "builder-fields")
      return { fields: nativeFields(this.form(args)) };
    if (action === "builder-import") {
      try {
        return readDestination(text(args.source), true);
      } catch (error) {
        if (error instanceof DestinationSchemaError)
          return {
            issues: [
              {
                code: "inspectionSchemaProperty",
                field: error.field,
                property: error.property,
              },
            ],
          };
        throw error;
      }
    }
    if (
      action === "builder-validate" ||
      action === "builder-validate-page" ||
      action === "builder-review" ||
      action === "builder-register"
    ) {
      const sequence =
        (args.config as { version?: number } | undefined)?.version === 2;
      const { form, ...result } = await (async () => {
        if (
          action === "builder-review" ||
          (action === "builder-register" && sequence)
        ) {
          try {
            return this.review(args);
          } catch (error) {
            if (error instanceof DestinationSchemaError)
              return {
                issues: [
                  {
                    code: "inspectionSchemaProperty",
                    field: error.field,
                    property: error.property,
                  },
                ],
                form: undefined,
              };
            throw error;
          }
        }
        const session = this.get(args.session);
        return this.inspect(session, () =>
          this.validate({
            ...args,
            pageOnly: action === "builder-validate-page",
          }),
        );
      })();
      if (action !== "builder-register" || !result.pinned || !form)
        return result;
      return {
        ...result,
        registered: await this.register(args, form, result.pinned.config),
      };
    }
    if (action === "builder-close") {
      if (this.session?.id === args.session) await this.close();
      return { ok: true };
    }
    const session = this.get(args.session);
    const { page, check } = session.opened;
    check();
    switch (action) {
      case "builder-transition": {
        if (args.approved !== true || session.manual)
          throw Error("inspectionApprovalRequired");
        const current = this.inspectionIdentity(args.current);
        const next = this.inspectionIdentity(args.next, true);
        if (current.url !== session.url)
          throw Error("inspectionCurrentIdentity");
        if (new URL(next.url).origin !== new URL(current.url).origin)
          throw Error("inspectionNextUrl");
        const locator = args.locator;
        if (
          !checkableMapping({ fieldId: "transition", locator }) ||
          (locator as { by: string }).by !== "css"
        )
          throw Error("destinationTransitionUnavailable");
        const transition: DestinationTransition = {
          approved: true,
          locator: locator as DestinationTransition["locator"],
          timeoutMs: 5000,
        };
        try {
          await this.inspect(session, () =>
            advanceConfigured(
              session.opened,
              {
                ...current,
                ...(Array.isArray((args.current as DestinationPage).fields) &&
                !(args.current as DestinationPage).fields.length
                  ? { fields: [] }
                  : {}),
              },
              next,
              transition,
              5000,
              (control) =>
                control.evaluate(
                  (element, key) =>
                    (window as unknown as InspectionPage)[key].permit(element),
                  session.token,
                ),
            ),
          );
        } catch (error) {
          // A failed click may have side effects. Close the context instead
          // of offering an implicit second attempt or obscuring navigation.
          if (this.session === session) await this.close();
          const code = error instanceof Error ? error.message : "";
          throw Error(
            [
              "destinationTransitionUnavailable",
              "destinationTransitionTimedOut",
              "destinationLocatorMissing",
              "destinationLocatorAmbiguous",
              "inspectionClosed",
              "inspectionTimedOut",
              "destinationPageChanged",
            ].includes(code)
              ? code
              : "destinationNavigation",
          );
        } finally {
          await page
            .evaluate(
              (key) => (window as unknown as InspectionPage)[key].permit(null),
              session.token,
            )
            .catch(() => {});
        }
        session.url = next.url;
        return this.inspect(session, () => this.refreshControls(session));
      }
      case "builder-refresh":
        return this.inspect(session, () => this.refreshControls(session));
      case "builder-mode":
        if (args.manual === true && args.approved !== true)
          throw Error("inspectionApprovalRequired");
        session.manual = args.manual === true;
        await this.inspect(session, () =>
          page.evaluate(
            ({ key, manual }) =>
              (window as unknown as InspectionPage)[key].mode(manual),
            { key: session.token, manual: session.manual },
          ),
        );
        this.touch(session);
        break;
      case "builder-select":
        if (
          !session.snapshot?.controls.some(({ id }) => id === args.control) ||
          session.manual
        )
          throw Error("inspectionLocator");
        await this.inspect(session, () =>
          page.evaluate(
            ({ key, control }) =>
              (window as unknown as InspectionPage)[key].highlight(control),
            { key: session.token, control: text(args.control) },
          ),
        );
        this.touch(session);
        break;
      case "builder-selection":
        return {
          selected: await this.inspect(session, () => this.selection(session)),
        };
      case "builder-check-mapping": {
        const { row, others } = args;
        if (
          !checkableMapping(row) ||
          !Array.isArray(others) ||
          others.length > 100
        )
          throw Error("invalidDestination");
        return this.inspect(session, async () => {
          const ids = await this.locatorIds(session, row.locator).catch(
            () => [],
          );
          if (
            args.selection &&
            (session.manual ||
              args.selection !== (await this.selection(session)))
          )
            throw Error("selectionChanged");
          if (ids.length !== 1 || ids[0] !== args.control)
            throw Error("locatorChangedTarget");
          for (const other of others.filter(checkableMapping)) {
            const target = await this.locatorIds(session, other.locator).catch(
              () => [],
            );
            if (target.length === 1 && target[0] === ids[0])
              return {
                issues: [
                  {
                    code: "inspectionDuplicateControl",
                    field: row.fieldId,
                    otherField: other.fieldId,
                  },
                ],
              };
          }
          if (
            args.selection &&
            args.selection !== (await this.selection(session))
          )
            throw Error("selectionChanged");
          return { issues: [] };
        });
      }
      default:
        throw Error("workflowUnknownAction");
    }
    check();
    return { ok: true };
  }
}
