import {
  browserPageAvailable,
  destinationFailure,
  executeConfigured,
  testConfigured,
} from "./configured-browser";
import {
  verifyDestinationPin,
  isPdfDestination,
  isManualDestination,
  type DestinationProgress,
} from "./destination-spec";
import { readFile } from "node:fs/promises";
import type { Browser, BrowserContext, Page } from "playwright";
import {
  employmentValues,
  fillEmployment,
} from "../../examples/source/collection/destination-adapter";
import type { Claim, Outcome } from "./engine";
import type { Workflow } from "./spec";

export interface DestinationAdapter {
  inspectionContext?(): Promise<BrowserContext>;
  test(destination: Workflow["destination"]): Promise<void>;
  execute(
    claim: Claim,
    mayContinue: () => boolean,
    signal: AbortSignal,
    checkpoint?: (progress: DestinationProgress) => Promise<void>,
  ): Promise<Outcome>;
  reveal(instanceId: string): Promise<void>;
  release(instanceId: string): Promise<void>;
  close(): Promise<void>;
}

const fixture = new URL(
  "../../examples/source/collection/destination.html",
  import.meta.url,
);
const destinationUrl = "https://employment.veraflow.invalid/intake";
const targets = new Set([
  "full_name",
  "employment_status",
  "employer",
  "job_title",
  "business",
  "incorporated",
  "registration",
  "seeking_role",
  "comments",
]);

export function validateDestination(destination: Workflow["destination"]) {
  if (isManualDestination(destination)) return;
  if (destination.config || isPdfDestination(destination))
    return verifyDestinationPin(destination);
  if (
    destination.adapter !== "playwright-employment" ||
    destination.id !== "fictional-employment" ||
    destination.pages.length !== 1 ||
    destination.pages[0] !== "intake" ||
    !Object.hasOwn(destination.fields, "full_name") ||
    !Object.hasOwn(destination.fields, "employment_status") ||
    Object.keys(destination.fields).some((field) => !targets.has(field))
  )
    throw Error("unsupportedWorkflowDestination");
}

type BrowserOptions = {
  headless?: boolean;
  // Integration tests exercise unexpected layout changes without contacting a website.
  fixtureHtml?: string;
  stateFolder?: string;
};

export class BrowserDestination implements DestinationAdapter {
  private browsers = new Map<boolean, Promise<Browser>>();
  private reviews = new Map<
    string,
    {
      context: BrowserContext;
      page: Page;
      available?: () => boolean;
      review?: () => void;
    }
  >();

  constructor(private options: BrowserOptions = {}) {}

  private async browser(configured: boolean): Promise<Browser> {
    const current = this.browsers.get(configured);
    if (current) {
      const browser = await current;
      if (browser.isConnected()) return browser;
      if (this.browsers.get(configured) !== current)
        return this.browser(configured);
    }
    const launch = import("playwright").then(({ chromium }) =>
      chromium.launch({
        headless: this.options.headless ?? false,
        timeout: 15000,
        chromiumSandbox: configured,
      }),
    );
    this.browsers.set(configured, launch);
    try {
      return await launch;
    } catch (error) {
      if (this.browsers.get(configured) === launch)
        this.browsers.delete(configured);
      throw error;
    }
  }

  private async newContext(configured = false) {
    return (await this.browser(configured)).newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
    });
  }

  async inspectionContext() {
    return this.newContext(true);
  }

  private async open() {
    const html = this.options.fixtureHtml ?? (await readFile(fixture, "utf8"));
    const context = await this.newContext();
    try {
      // The demonstration origin exists only in this context. No real website
      // or form submission is reached, including subresources and redirects.
      await context.route("**/*", (route) => {
        const request = route.request();
        if (
          request.url() === destinationUrl &&
          request.method() === "GET" &&
          request.isNavigationRequest() &&
          request.frame().parentFrame() === null
        )
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body: html,
          });
        return route.abort();
      });
      await context.routeWebSocket("**/*", (route) => route.close());
      const page = await context.newPage();
      context.on("page", (popup) => {
        if (popup !== page) void popup.close().catch(() => {});
      });
      page.setDefaultTimeout(3000);
      await page.goto(destinationUrl, {
        waitUntil: "domcontentloaded",
        timeout: 10000,
      });
      return { context, page };
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }

  private async verifyPage(page: Page) {
    if (
      page.url() !== destinationUrl ||
      (await page
        .getByRole("heading", {
          name: "Fictional employment intake",
          exact: true,
        })
        .count()) !== 1 ||
      (await page.locator("form#intake").count()) !== 1 ||
      (await page.locator("#submission").textContent({ timeout: 1000 })) !== ""
    )
      throw Error("destinationPageChanged");
  }

  private pdfFolder() {
    if (!this.options.stateFolder) throw Error("pdfStorageFailed");
    return this.options.stateFolder;
  }

  async test(destination: Workflow["destination"]) {
    validateDestination(destination);
    if (isManualDestination(destination)) return;
    if (isPdfDestination(destination)) {
      const { validatePdf } = await import("./pdf-destination");
      await validatePdf(this.pdfFolder(), destination);
      return;
    }
    if (destination.config) {
      const context = await this.newContext(true).catch(() => {
        throw Error("destinationBrowserUnavailable");
      });
      try {
        await testConfigured(context, destination);
      } catch (error) {
        throw Error(destinationFailure(error));
      } finally {
        await context.close().catch(() => {});
      }
      return;
    }
    let opened;
    try {
      opened = await this.open();
      await this.verifyPage(opened.page);
    } catch (error) {
      throw Error(
        error instanceof Error && error.message === "destinationPageChanged"
          ? "destinationPageChanged"
          : "destinationBrowserUnavailable",
      );
    } finally {
      await opened?.context.close().catch(() => {});
    }
  }

  async execute(
    claim: Claim,
    mayContinue: () => boolean,
    signal: AbortSignal,
    checkpoint?: (progress: DestinationProgress) => Promise<void>,
  ): Promise<Outcome> {
    const { destination, instanceId, record } = claim;
    if (isManualDestination(destination))
      return { kind: "failed", issue: { code: "studioManualDestination" } };
    if (isPdfDestination(destination)) {
      const { executePdf } = await import("./pdf-destination");
      return executePdf(
        this.pdfFolder(),
        destination,
        claim,
        mayContinue,
        signal,
        checkpoint,
      );
    }
    if (destination.config)
      return executeConfigured(
        claim,
        destination,
        async () => {
          await this.release(instanceId);
          return this.newContext(true).catch(() => {
            throw Error("destinationBrowserUnavailable");
          });
        },
        mayContinue,
        signal,
        checkpoint,
        (opened) => this.reviews.set(instanceId, opened),
      );
    let opened: Awaited<ReturnType<BrowserDestination["open"]>> | undefined;
    let writing = false;
    let retain = false;
    const abort = () => {
      void opened?.context.close().catch(() => {});
    };
    const check = () => {
      if (signal.aborted || !mayContinue()) throw Error("executionPaused");
    };
    try {
      validateDestination(destination);
      const values = Object.fromEntries(
        Object.entries(destination.fields).flatMap(([target, source]) =>
          Object.hasOwn(record.fields, source)
            ? [[target, record.fields[source]]]
            : [],
        ),
      );
      let requiredFields;
      try {
        requiredFields = employmentValues(values);
      } catch {
        return { kind: "failed", issue: { code: "destinationMissingInput" } };
      }
      check();
      await this.release(instanceId);
      opened = await this.open();
      signal.addEventListener("abort", abort, { once: true });
      const { page, context } = opened;
      check();
      await this.verifyPage(page);
      // Validate the initial visible controls before the first write. The adapter
      // checks page identity again as branch controls become visible.
      for (const { label } of requiredFields) {
        if ((await page.getByLabel(label, { exact: true }).count()) !== 1)
          throw Error("destinationPageChanged");
      }
      const report = await fillEmployment(page, values, async (write) => {
        check();
        await this.verifyPage(page);
        check();
        if (write) writing = true;
      });
      await this.verifyPage(page);
      check();
      this.reviews.set(instanceId, { context, page });
      retain = true;
      return report.mismatches.length
        ? {
            kind: "uncertain",
            report,
            issue: {
              code: "destinationReadbackMismatch",
              fields: report.mismatches,
            },
          }
        : { kind: "autofilled", report };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      const interrupted = signal.aborted || reason === "executionPaused";
      const changed = reason === "destinationPageChanged";
      const code = interrupted
        ? "executionInterrupted"
        : changed
          ? "destinationPageChanged"
          : writing
            ? "destinationInteractionFailed"
            : "destinationBrowserUnavailable";
      return {
        kind: writing ? "uncertain" : changed ? "failed" : "transient",
        issue: { code },
      };
    } finally {
      signal.removeEventListener("abort", abort);
      if (!retain) await opened?.context.close().catch(() => {});
    }
  }

  async reveal(instanceId: string) {
    const review = this.reviews.get(instanceId);
    if (!review || !(review.available?.() ?? browserPageAvailable(review.page)))
      throw Error("workflowReviewUnavailable");
    await review.page.bringToFront().catch(() => {
      throw Error("workflowReviewUnavailable");
    });
    review.review?.();
  }

  async release(instanceId: string) {
    const review = this.reviews.get(instanceId);
    this.reviews.delete(instanceId);
    await review?.context.close().catch(() => {});
  }

  async close() {
    this.reviews.clear();
    const browsers = [...this.browsers.values()];
    this.browsers.clear();
    await Promise.allSettled(
      browsers.map(async (pending) => (await pending).close()),
    );
  }

  reviewPage(instanceId: string) {
    return this.reviews.get(instanceId)?.page;
  }
}

// The original fictional adapter remains available to existing demo callers.
export { BrowserDestination as EmploymentDestination };
