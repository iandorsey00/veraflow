import { setTimeout as delay } from "node:timers/promises";
import type { BrowserContext, Locator, Page } from "playwright";
import {
  planDestination,
  verifyDestinationPin,
  type ConfiguredDestination,
  type DestinationConfig,
  type DestinationField,
  type DestinationOperation,
  type DestinationProgress,
} from "./destination-spec";
import type { Claim, Outcome } from "./engine";

type Opened = { context: BrowserContext; page: Page; review: () => void };
type Target = ReturnType<typeof planDestination>[number];
const failureCodes = new Set([
  "destinationPageChanged",
  "destinationBrowserUnavailable",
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
]);

export function destinationFailure(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return failureCodes.has(code) ? code : "destinationInteractionFailed";
}

function css(page: Page, value: string) {
  return page.locator("css=" + value);
}

export function locate(page: Page, field: DestinationField) {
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
) {
  const page = await context.newPage();
  const origin = new URL(config.url).origin;
  let initial = true;
  let navigating = false;
  let reviewing = false;
  const check = () => {
    guard();
    if (navigating || page.url() !== config.url)
      throw Error("destinationNavigation");
  };
  context.on("page", (popup) => {
    if (popup !== page) void popup.close().catch(() => {});
  });
  page.on("framenavigated", (frame) => {
    if (!reviewing && frame === page.mainFrame() && frame.url() !== config.url)
      navigating = true;
  });
  page.on("request", (request) => {
    if (
      !reviewing &&
      request.isNavigationRequest() &&
      request.url() !== config.url
    ) {
      // An initial frame may not exist yet. The context route also rejects the transition.
      try {
        if (request.frame() === page.mainFrame()) navigating = true;
      } catch {}
    }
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
        (!initial || request.url() !== config.url || request.method() !== "GET")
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
      if (navigation && top) initial = false;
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
      } else await route.fulfill({ response });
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
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  check();
  return {
    context,
    page,
    check,
    review: () => {
      reviewing = true;
    },
  };
}

async function checkIdentity(
  page: Page,
  config: DestinationConfig,
  check: () => void,
) {
  check();
  const title = await page.title();
  const markers = await css(page, config.identity.selector).count();
  check();
  if (title !== config.identity.title || markers !== 1)
    throw Error("destinationPageChanged");
}

async function checkSelectors(page: Page, config: DestinationConfig) {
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
  await checkIdentity(page, config, check);
  await checkSelectors(page, config);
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
  const timeout = () =>
    Math.max(
      1,
      Math.min(config.timeouts.fieldMs, deadline - performance.now()),
    );
  let context: BrowserContext | undefined;
  let retain = false;
  let writing = false;
  let operation: DestinationOperation | undefined;
  const report = { checked: [] as string[], mismatches: [] as string[] };
  const cancel = () => {
    void context?.close().catch(() => {});
  };
  const guard = () => {
    if (signal.aborted || !mayContinue()) throw Error("executionInterrupted");
    if (performance.now() >= deadline) throw Error("destinationTimedOut");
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
    const plan = planDestination(config, claim.record.fields);
    await checkpoint(
      plan.map(({ field, plan }) => ({ field: field.fieldId, plan })),
    );
    guard();
    context = await newContext();
    signal.addEventListener("abort", cancel, { once: true });
    const opened = await openConfigured(context, config, guard, true, signal);
    const { page, check } = opened;
    const identity = () => checkIdentity(page, config, check);
    await identity();
    await checkSelectors(page, config);

    for (const target of plan) {
      if (target.field.dynamic) continue;
      operation = { field: target.field.fieldId, plan: target.plan };
      await resolveOperation(page, target, timeout(), check);
    }
    for (const target of plan) {
      operation = { field: target.field.fieldId, plan: target.plan };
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
    if (config.ready) {
      const ready = (await unique(css(page, config.ready), timeout(), check))!;
      await ready.waitFor({ state: "visible", timeout: timeout() });
    }
    for (const target of plan) {
      operation = { field: target.field.fieldId, plan: target.plan };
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
    const code = signal.aborted
      ? "executionInterrupted"
      : performance.now() >= deadline
        ? "destinationTimedOut"
        : destinationFailure(error);
    if (operation && checkpoint) {
      // Keep the original failure if the store is unavailable during recovery.
      await checkpoint({
        ...operation,
        result: writing ? "uncertain" : "failed",
      }).catch(() => {});
    }
    return {
      kind: writing ? "uncertain" : "failed",
      report,
      issue: { code, ...(operation ? { fields: [operation.field] } : {}) },
    };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    if (!retain) await context?.close().catch(() => {});
  }
}
