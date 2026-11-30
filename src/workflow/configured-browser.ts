import { setTimeout as delay } from "node:timers/promises";
import type { BrowserContext, ElementHandle, Locator, Page } from "playwright";
import {
  destinationPages,
  planDestination,
  verifyDestinationPin,
  type ConfiguredDestination,
  type DestinationConfig,
  type DestinationField,
  type DestinationOperation,
  type DestinationPage,
  type DestinationTransition,
  type DestinationProgress,
} from "./destination-spec";
import type { Claim, Outcome } from "./engine";

type Opened = { context: BrowserContext; page: Page; review: () => void };
type Target = ReturnType<typeof planDestination>[number];
const failureCodes = new Set([
  "destinationPageChanged",
  "destinationBrowserUnavailable",
  "destinationBrowserClosed",
  "destinationNavigation",
  "destinationLocatorMissing",
  "destinationLocatorAmbiguous",
  "destinationControlIncompatible",
  "destinationStaleValue",
  "destinationMissingInput",
  "destinationMappingMissing",
  "destinationPinMismatch",
  "destinationAuthorizationRequired",
  "invalidDestination",
  "executionInterrupted",
  "destinationTimedOut",
  "destinationTransitionUnavailable",
  "destinationTransitionTimedOut",
]);

export function destinationFailure(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return failureCodes.has(code) ? code : "destinationInteractionFailed";
}

export function browserPageAvailable(page: Page) {
  return !page.isClosed() && page.context().browser()?.isConnected() !== false;
}

function css(page: Page, value: string) {
  return page.locator("css=" + value);
}

export function locate(page: Page, field: Pick<DestinationField, "locator">) {
  return field.locator.by === "label"
    ? page.getByLabel(field.locator.value, { exact: true })
    : css(page, field.locator.value);
}

function radioValue(page: Page, value: string) {
  const escaped = Array.from(
    value,
    (char) => "\\" + char.codePointAt(0)!.toString(16) + " ",
  ).join("");
  return css(page, 'input[type="radio"][value="' + escaped + '"]');
}

async function unique(
  locator: Locator,
  timeout: number,
  guard: () => void,
  optional = false,
) {
  const until = performance.now() + timeout;
  do {
    guard();
    const count = await locator.count();
    guard();
    if (count > 1) throw Error("destinationLocatorAmbiguous");
    if (count === 1) return locator;
    if (optional) return undefined;
    if (performance.now() >= until) break;
    await delay(40);
  } while (true);
  throw Error("destinationLocatorMissing");
}

async function checkControl(
  locator: Locator,
  action: DestinationField["action"],
  value: string,
  timeout: number,
) {
  if (!(await locator.isVisible()) || !(await locator.isEnabled({ timeout })))
    throw Error("destinationControlIncompatible");
  const compatible = await locator.evaluate(
    (element, { action, value }) => {
      if (action === "fill")
        return (
          (element instanceof HTMLTextAreaElement && !element.readOnly) ||
          (element instanceof HTMLInputElement &&
            !element.readOnly &&
            ["text", "email", "url", "tel", "search"].includes(element.type))
        );
      if (action === "select") {
        if (!(element instanceof HTMLSelectElement) || element.multiple)
          return false;
        const matches = [...element.options].filter(
          (option) => option.value === value,
        );
        return matches.length === 1 && !matches[0].matches(":disabled");
      }
      return element instanceof HTMLInputElement && element.type === action;
    },
    { action, value },
    { timeout },
  );
  if (!compatible) throw Error("destinationControlIncompatible");
}

async function hasStaleValue(
  locator: Locator,
  action: DestinationField["action"],
  timeout: number,
) {
  return locator.evaluate(
    (element, action) => {
      if (
        action === "checkbox" &&
        element instanceof HTMLInputElement &&
        element.type === "checkbox"
      )
        return element.checked;
      if (
        action === "select" &&
        element instanceof HTMLSelectElement &&
        !element.multiple
      )
        return !!element.value;
      if (
        action === "fill" &&
        (element instanceof HTMLTextAreaElement ||
          (element instanceof HTMLInputElement &&
            ["text", "email", "url", "tel", "search"].includes(element.type)))
      )
        return element.value !== "";
      return null;
    },
    action,
    { timeout },
  );
}

async function resolveOperation(
  page: Page,
  target: Target,
  timeout: number,
  guard: () => void,
): Promise<Locator | undefined> {
  let locator = locate(page, target.field);
  const { action } = target.field;
  if (target.plan !== "fill") {
    if (action === "radio") {
      const states = await locator.evaluateAll((controls) =>
        controls.map((el) =>
          el instanceof HTMLInputElement && el.type === "radio"
            ? el.checked
            : null,
        ),
      );
      if (states.includes(null)) throw Error("destinationControlIncompatible");
      if (states.includes(true)) throw Error("destinationStaleValue");
      return;
    }
    const existing = await unique(locator, timeout, guard, true);
    if (!existing) return;
    const stale = await hasStaleValue(existing, action, timeout);
    if (stale === null) throw Error("destinationControlIncompatible");
    if (!stale) return;
    if (target.plan !== "clear") throw Error("destinationStaleValue");
    // Hidden dependent controls can be cleared only if they are still safely editable.
    await checkControl(existing, action, "", timeout);
    return existing;
  }
  if (action === "radio")
    locator = locator.and(radioValue(page, target.value!));
  const deadline = performance.now() + timeout;
  const remaining = () => Math.max(1, deadline - performance.now());
  const matched = (await unique(locator, remaining(), guard))!;
  // Some pages attach dependent controls before making them visible or enabled.
  while (target.field.dynamic && performance.now() < deadline) {
    guard();
    if (
      (await matched.isVisible()) &&
      (await matched.isEnabled({ timeout: remaining() }))
    )
      break;
    await delay(Math.min(40, remaining()));
  }
  guard();
  await checkControl(matched, action, target.value!, remaining());
  return matched;
}

export async function openConfigured(
  context: BrowserContext,
  config: Pick<DestinationConfig, "url" | "timeouts">,
  guard: () => void,
  allowWrites: boolean,
  signal?: AbortSignal,
  multipage = false,
) {
  const page = await context.newPage();
  const origin = new URL(config.url).origin;
  let crashed = false;
  page.on("crash", () => (crashed = true));
  const available = () => !crashed && browserPageAvailable(page);
  let initial = true;
  let navigating = false;
  let reviewing = false;
  let currentUrl = config.url;
  let nextUrl: string | undefined;
  let requested = false;
  let documentStatus: number | undefined;
  const check = () => {
    guard();
    if (!available()) throw Error("destinationBrowserClosed");
    if (navigating || (page.url() !== currentUrl && page.url() !== nextUrl))
      throw Error("destinationNavigation");
  };
  context.on("page", (popup) => {
    if (popup !== page) {
      if (multipage && !reviewing) navigating = true;
      void popup.close().catch(() => {});
    }
  });
  page.on("framenavigated", (frame) => {
    if (
      !reviewing &&
      frame === page.mainFrame() &&
      frame.url() !== currentUrl &&
      frame.url() !== nextUrl
    )
      navigating = true;
  });
  page.on("request", (request) => {
    if (
      reviewing ||
      !request.isNavigationRequest() ||
      request.url() === currentUrl ||
      request.url() === nextUrl
    )
      return;
    // A frame might not be registered yet for the first request.
    try {
      if (request.frame() === page.mainFrame()) navigating = true;
    } catch {}
  });
  await context.routeWebSocket("**/*", (route) => route.close());
  await context.route("**/*", async (route) => {
    try {
      const request = route.request();
      const url = new URL(request.url());
      const top = request.frame() === page.mainFrame();
      const navigation = request.isNavigationRequest();
      if (
        navigation &&
        top &&
        !reviewing &&
        (request.method() !== "GET" ||
          (initial
            ? request.url() !== currentUrl
            : !nextUrl ||
              nextUrl === currentUrl ||
              request.url() !== nextUrl ||
              requested))
      ) {
        navigating = true;
        await route.abort();
        return;
      }
      if (
        !top ||
        url.origin !== origin ||
        (!allowWrites && request.method() !== "GET")
      ) {
        await route.abort();
        return;
      }
      if (navigation && top) {
        if (!initial && !reviewing) requested = true;
        initial = false;
      }
      // Fetch without following redirects, including redirects from background requests.
      if (!reviewing) guard();
      const response = await route.fetch({
        maxRedirects: 0,
        timeout: Math.min(10000, config.timeouts.runMs),
      });
      if (
        response.status() >= 300 &&
        response.status() < 400 &&
        response.headers().location
      ) {
        if (navigation && top && !reviewing) navigating = true;
        await route.abort();
      } else {
        if (navigation && top) documentStatus = response.status();
        await route.fulfill({ response });
      }
    } catch {
      await route.abort().catch(() => {});
    }
  });
  guard();
  const cancel = () => {
    void context.close().catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    guard();
    await page.goto(config.url, {
      waitUntil: "domcontentloaded",
      timeout: Math.min(10000, config.timeouts.runMs),
    });
  } catch (error) {
    if (navigating) throw Error("destinationNavigation");
    guard();
    if (!available()) throw Error("destinationBrowserClosed");
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  check();
  return {
    context,
    page,
    check,
    available,
    documentStatus: () => documentStatus,
    armTransition(url: string) {
      check();
      if (!multipage || nextUrl || new URL(url).origin !== origin)
        throw Error("destinationNavigation");
      nextUrl = url;
      requested = false;
    },
    finishTransition() {
      check();
      if (!nextUrl || page.url() !== nextUrl)
        throw Error("destinationNavigation");
      currentUrl = nextUrl;
      nextUrl = undefined;
    },
    review: () => {
      reviewing = true;
    },
  };
}

async function checkIdentity(
  page: Page,
  config: DestinationPage,
  check: () => void,
  visible = false,
) {
  check();
  const title = await page.title();
  const marker = css(page, config.identity.selector);
  const markers = await marker.count();
  const shown = !visible || (markers === 1 && (await marker.isVisible()));
  check();
  if (title !== config.identity.title || markers !== 1 || !shown)
    throw Error("destinationPageChanged");
}

async function checkSelectors(page: Page, config: DestinationPage) {
  // Parse even staged locators before any controls are populated.
  try {
    for (const field of config.fields) await locate(page, field).count();
    if (config.ready) await css(page, config.ready).count();
  } catch {
    throw Error("invalidDestination");
  }
}

export async function testConfigured(
  context: BrowserContext,
  destination: ConfiguredDestination,
) {
  verifyDestinationPin(destination);
  const { config } = destination;
  const { page, check } = await openConfigured(
    context,
    config,
    () => {},
    false,
  );
  const [first] = destinationPages(config);
  await checkIdentity(page, first, check, config.version === 2);
  await checkSelectors(page, first);
}

const readbackFailures = new Set([
  "destinationLocatorMissing",
  "destinationLocatorAmbiguous",
  "destinationControlIncompatible",
  "destinationStaleValue",
]);

async function matchesReadback(
  page: Page,
  target: Target,
  timeout: number,
  check: () => void,
) {
  try {
    if (target.plan !== "fill") {
      await resolveOperation(page, { ...target, plan: "skip" }, timeout, check);
      return true;
    }
    const locator = (await resolveOperation(page, target, timeout, check))!;
    const value = target.value!;
    return target.field.action === "radio" || target.field.action === "checkbox"
      ? (await locator.isChecked({ timeout })) ===
          (target.field.action === "radio" || value === "true")
      : (await locator.inputValue({ timeout })) === value;
  } catch (error) {
    check();
    if (readbackFailures.has(destinationFailure(error))) return false;
    throw error;
  }
}

// Only explicit non-submit buttons and ordinary same-tab links qualify.
// Author approval addresses side effects that DOM inspection cannot establish.
export async function transitionControl(
  page: Page,
  transition: DestinationTransition,
  nextUrl: string,
  timeout: number,
  check: () => void,
) {
  const locator = (await unique(locate(page, transition), timeout, check))!;
  if (!(await locator.isVisible()) || !(await locator.isEnabled({ timeout })))
    throw Error("destinationTransitionUnavailable");
  const handle = await locator.elementHandle({ timeout });
  const safe = await handle.evaluate((element, next) => {
    if (element.closest("[inert], [aria-disabled=true]")) return false;
    // A concrete final-action hint is a veto. Its absence is not approval.
    const hints = [
      element.id,
      element.getAttribute("name"),
      element.getAttribute("aria-label"),
      element.textContent,
    ].join(" ");
    if (
      /\b(submit|payment|purchase|pay now|place order|sign here|finalize)\b|提交|支付|付款|签名|下单/iu.test(
        hints,
      )
    )
      return false;
    if (element instanceof HTMLButtonElement)
      return element.type === "button" && !element.disabled;
    return (
      element instanceof HTMLAnchorElement &&
      element.hasAttribute("href") &&
      element.href === next &&
      !element.hasAttribute("download") &&
      (!element.target || element.target === "_self") &&
      !document.querySelector("base[target]:not([target='_self'])")
    );
  }, nextUrl);
  if (!safe) {
    await handle.dispose();
    throw Error("destinationTransitionUnavailable");
  }
  check();
  return handle;
}

async function pageIsReady(
  page: Page,
  step: Pick<DestinationPage, "url" | "identity" | "ready">,
) {
  if (page.url() !== step.url || (await page.title()) !== step.identity.title)
    return false;
  const marker = css(page, step.identity.selector);
  if ((await marker.count()) !== 1 || !(await marker.isVisible())) return false;
  if (!step.ready) return true;
  const ready = css(page, step.ready);
  return (await ready.count()) === 1 && (await ready.isVisible());
}

export async function advanceConfigured(
  opened: Awaited<ReturnType<typeof openConfigured>>,
  current: Pick<DestinationPage, "url" | "identity"> &
    Partial<Pick<DestinationPage, "fields">>,
  next: Pick<DestinationPage, "url" | "identity" | "ready">,
  transition: DestinationTransition,
  timeout: number,
  beforeClick: (handle: ElementHandle<Element>) => Promise<void>,
) {
  const { page, check } = opened;
  const overlapping = current.fields?.length === 0 && current.url === next.url;
  const nextMarker = css(page, next.identity.selector);
  const atStart = async () => {
    if (!(await pageIsReady(page, current))) return false;
    if (current.url !== next.url) return true;
    if (!overlapping)
      return !(await pageIsReady(page, { ...next, ready: undefined }));
    const count = await nextMarker.count();
    return count === 0 || (count === 1 && !(await nextMarker.isVisible()));
  };
  const deadline = performance.now() + timeout;
  const remaining = () => Math.max(1, deadline - performance.now());
  const handle = await transitionControl(
    page,
    transition,
    next.url,
    remaining(),
    check,
  );
  try {
    if (!(await atStart())) throw Error("destinationPageChanged");
    await beforeClick(handle);
    check();
    if (!(await atStart())) throw Error("destinationPageChanged");
    if (performance.now() >= deadline)
      throw Error("destinationTransitionTimedOut");
    opened.armTransition(next.url);
    try {
      await handle.click({ timeout: remaining(), noWaitAfter: true });
    } catch (error) {
      check();
      if (error instanceof Error && error.name === "TimeoutError")
        throw Error("destinationTransitionTimedOut");
      throw error;
    }
    do {
      check();
      // A successful document navigation can invalidate an in-flight observation.
      const arrived = await pageIsReady(page, next).catch(() => false);
      const previousStillVisible =
        arrived &&
        !overlapping &&
        current.url === next.url &&
        (await pageIsReady(page, current).catch(() => true));
      if (arrived && !previousStillVisible && performance.now() < deadline) {
        opened.finishTransition();
        return;
      }
      if (performance.now() >= deadline) break;
      await delay(Math.min(40, remaining()));
    } while (true);
    if (
      current.url !== next.url &&
      page.url() === next.url &&
      (await page.title().catch(() => "")) !== next.identity.title
    )
      throw Error("destinationPageChanged");
    throw Error("destinationTransitionTimedOut");
  } finally {
    await handle.dispose().catch(() => {});
  }
}

export async function executeConfigured(
  claim: Claim,
  destination: ConfiguredDestination,
  newContext: () => Promise<BrowserContext>,
  mayContinue: () => boolean,
  signal: AbortSignal,
  checkpoint: ((progress: DestinationProgress) => Promise<void>) | undefined,
  keepReview: (opened: Opened) => void,
): Promise<Outcome> {
  const { config } = destination;
  const deadline = performance.now() + config.timeouts.runMs;
  let pageDeadline = deadline;
  const timeout = () =>
    Math.max(
      1,
      Math.min(config.timeouts.fieldMs, pageDeadline - performance.now()),
    );
  let context: BrowserContext | undefined;
  let retain = false;
  let writing = false;
  let operation: DestinationOperation | undefined;
  let available: (() => boolean) | undefined;
  let activePage: string | undefined;
  let transitionAttempted = false;
  let pageTimer: ReturnType<typeof setTimeout> | undefined;
  const report = { checked: [] as string[], mismatches: [] as string[] };
  const cancel = () => {
    void context?.close().catch(() => {});
  };
  const guard = () => {
    if (signal.aborted || !mayContinue()) throw Error("executionInterrupted");
    if (performance.now() >= pageDeadline) throw Error("destinationTimedOut");
  };
  const timer = setTimeout(cancel, config.timeouts.runMs);
  try {
    verifyDestinationPin(destination);
    if (!checkpoint || claim.authorizedFingerprint !== destination.fingerprint)
      throw Error("destinationAuthorizationRequired");
    if (
      claim.record.verification !== "requirements-met" ||
      claim.record.validation !== "complete"
    )
      throw Error("destinationMissingInput");
    const multipage = config.version === 2;
    const pages = destinationPages(config);
    const plans = pages.map((step) =>
      planDestination(step, claim.record.fields),
    );
    await checkpoint(
      plans.flatMap((plan, index) =>
        plan.map(({ field, plan }) => ({
          field: field.fieldId,
          plan,
          ...(multipage ? { page: pages[index].id } : {}),
        })),
      ),
    );
    guard();
    context = await newContext();
    signal.addEventListener("abort", cancel, { once: true });
    const opened = await openConfigured(
      context,
      config,
      guard,
      true,
      signal,
      multipage,
    );
    const { page, check } = opened;
    available = opened.available;
    for (const [index, step] of pages.entries()) {
      activePage = multipage ? step.id : undefined;
      transitionAttempted = false;
      operation = undefined;
      pageDeadline = Math.min(deadline, performance.now() + step.timeoutMs);
      clearTimeout(pageTimer);
      if (multipage)
        pageTimer = setTimeout(
          cancel,
          Math.max(1, pageDeadline - performance.now()),
        );
      const plan = plans[index];
      const identity = () => checkIdentity(page, step, check, multipage);
      if (activePage) await checkpoint({ page: activePage, stage: "started" });
      await identity();
      await checkSelectors(page, step);
      if (multipage && step.ready)
        await css(page, step.ready).waitFor({
          state: "visible",
          timeout: timeout(),
        });
      for (const target of plan) {
        if (target.field.dynamic) continue;
        operation = {
          field: target.field.fieldId,
          plan: target.plan,
          ...(activePage ? { page: activePage } : {}),
        };
        await resolveOperation(page, target, timeout(), check);
      }
      for (const target of plan) {
        operation = {
          field: target.field.fieldId,
          plan: target.plan,
          ...(activePage ? { page: activePage } : {}),
        };
        await identity();
        const locator = await resolveOperation(page, target, timeout(), check);
        if (!locator) continue;
        await identity();
        await checkpoint({ ...operation, attempted: true });
        operation.attempted = true;
        writing = true;
        check();
        const value = target.value ?? "";
        const options = { timeout: timeout() };
        if (target.field.action === "fill") await locator.fill(value, options);
        else if (target.field.action === "select")
          await locator.selectOption({ value }, options);
        else
          await locator.setChecked(
            target.field.action === "radio" || value === "true",
            options,
          );
        await checkpoint({ ...operation, applied: true });
        await identity();
      }
      if (!multipage && step.ready) {
        const ready = (await unique(css(page, step.ready), timeout(), check))!;
        await ready.waitFor({ state: "visible", timeout: timeout() });
      }
      for (const target of plan) {
        operation = {
          field: target.field.fieldId,
          plan: target.plan,
          ...(activePage ? { page: activePage } : {}),
        };
        await identity();
        const matched = await matchesReadback(page, target, timeout(), check);
        report.checked.push(operation.field);
        if (!matched) report.mismatches.push(operation.field);
        await checkpoint({
          ...operation,
          checked: true,
          result: matched ? "matched" : "mismatched",
        });
      }
      await identity();
      check();
      if (activePage) await checkpoint({ page: activePage, stage: "checked" });
      if (report.mismatches.length && multipage)
        return {
          kind: "uncertain",
          report,
          issue: {
            code: "destinationReadbackMismatch",
            fields: report.mismatches,
            page: activePage,
          },
        };
      if (step.transition && activePage) {
        operation = undefined;
        await advanceConfigured(
          opened,
          step,
          pages[index + 1],
          step.transition,
          Math.max(
            1,
            Math.min(
              step.transition.timeoutMs,
              pageDeadline - performance.now(),
            ),
          ),
          async () => {
            await checkpoint({
              page: step.id,
              stage: "checked",
              transition: "attempted",
            });
            transitionAttempted = writing = true;
          },
        );
        await checkpoint({
          page: step.id,
          stage: "verified",
          transition: "verified",
        });
        transitionAttempted = false;
      }
    }
    check();
    keepReview(opened);
    retain = true;
    if (report.mismatches.length)
      return {
        kind: "uncertain",
        report,
        issue: {
          code: "destinationReadbackMismatch",
          fields: report.mismatches,
        },
      };
    return { kind: "autofilled", report };
  } catch (error) {
    const failure = destinationFailure(error);
    const code =
      signal.aborted || failure === "executionInterrupted"
        ? "executionInterrupted"
        : performance.now() >= pageDeadline
          ? "destinationTimedOut"
          : available?.() === false
            ? "destinationBrowserClosed"
            : failure;
    if (operation && checkpoint) {
      // Keep the original failure if the store is unavailable during recovery.
      await checkpoint({
        ...operation,
        result: writing ? "uncertain" : "failed",
      }).catch(() => {});
    }
    if (activePage && checkpoint)
      await checkpoint({
        page: activePage,
        stage: transitionAttempted ? "checked" : "started",
        ...(transitionAttempted ? { transition: "uncertain" } : {}),
        issue: code,
      }).catch(() => {});
    return {
      kind: writing ? "uncertain" : "failed",
      report,
      issue: {
        code,
        ...(activePage ? { page: activePage } : {}),
        ...(operation ? { fields: [operation.field] } : {}),
      },
    };
  } finally {
    clearTimeout(timer);
    clearTimeout(pageTimer);
    signal.removeEventListener("abort", cancel);
    if (!retain) await context?.close().catch(() => {});
  }
}
