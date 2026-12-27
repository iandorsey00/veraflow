import {
  checkNativeConnection,
  closeNative,
  initializeNative,
  isNativeTransportFailure,
  nativeCall,
  nativeEnabled,
  pairNative,
} from "./native-link.js";
import profile, { choiceKeys, fitsProfile, textKeys } from "./profile.js";
import { existingTicketId, readExistingTicket } from "./existing-ticket.js";
import { readTicketCreationList } from "./ticket-creation.js";
import { withRoutingDefaults } from "./routing.js";
import {
  multilineTicketKeys,
  validateExistingTicketReadback,
  validateTicketObservation,
  sameTicketBinding,
  ticketBindingCurrent,
  ticketLookupLifetimeMs,
  validateTicketLookupRequest,
  validateTicketDraft,
} from "ticket-contract";

const storage = chrome.storage.session;
const markerKey = (windowId) => `ticket-window-${windowId}`;
const draftKey = (tabId) => `ticket-draft-${tabId}`;
const lookupKey = (tabId) => `ticket-lookup-${tabId}`;
const creationListURL =
  profile.creationListPath &&
  new URL(profile.creationListPath, profile.url).href;
const existingTicketPrefix =
  profile.existingTicketPath &&
  new URL(profile.existingTicketPath, profile.url).href;
const isFixtureURL = (url) =>
  url === profile.url ||
  url === creationListURL ||
  Boolean(existingTicketId(profile, url));
const isCreatedPath = (pathId) =>
  /^fixture-created-[a-z0-9]{5}$/u.test(pathId ?? "");
const nativeWindowKey = "ticket-native-window";
const panels = new Set();
const running = new Map();
const bindingChanges = new Map();
const fixtureReconnect = nativeEnabled && profile.kind === "fixture";
const reviewLookup = {};
const listRequests = new Map();

let pollingNative = false;
let pairingNative = false;
let pairingGeneration = 0;

function nativeContext(armed, draft, operationId) {
  return {
    requestId: draft.binding.requestId,
    document: armed.binding.documentId,
    operationId,
  };
}

async function pollNative() {
  if (
    !nativeEnabled ||
    (!panels.size && !fixtureReconnect) ||
    pollingNative ||
    pairingNative
  )
    return;
  pollingNative = true;
  const generation = pairingGeneration;
  try {
    const preferred = fixtureReconnect
      ? await stored(nativeWindowKey)
      : undefined;
    const openPanels = [...panels];
    if (
      preferred !== undefined &&
      !openPanels.some((panel) => panel.windowId === preferred)
    ) {
      reviewLookup.windowId = preferred;
      openPanels.push(reviewLookup);
    }
    const eligible = (
      await Promise.all(
        openPanels.map(async (panel) => {
          const form = await active(panel);
          return {
            panel,
            binding: panel === reviewLookup || panel.fileMode ? null : form,
            lookup:
              form ??
              (await active(panel, "list")) ??
              (await active(panel, "detail")),
          };
        }),
      )
    ).filter(({ binding, lookup }) => binding || lookup);
    const selected =
      preferred === undefined
        ? eligible.length === 1
          ? eligible[0]
          : undefined
        : eligible.find(({ panel }) => panel.windowId === preferred);
    if (!selected && !panels.size) {
      closeNative();
      return;
    }
    const initialized = await initializeNative();
    if (pairingNative || generation !== pairingGeneration) return;
    if (!initialized) {
      for (const panel of panels)
        send(panel, { type: "native-state", status: "pairing_required" });
      return;
    }
    const response = await nativeCall({
      type: "poll",
      targetId: profile.id,
      document: selected?.binding?.documentId ?? null,
      ...(selected?.lookup && { lookupDocument: selected.lookup.documentId }),
    });
    if (pairingNative || generation !== pairingGeneration) return;
    for (const panel of panels) {
      let status = response.status;
      if (
        status === "bind_ticket_tab" &&
        panel === selected?.panel &&
        selected.lookup
      ) {
        if (selected.lookup.creationList || selected.lookup.existingTicket)
          status = "lookup_idle";
        else if (panel.fileMode) status = "native_file_mode";
      }
      if (
        [
          "connected",
          "draft_available",
          "bind_ticket_tab",
          "lookup_available",
        ].includes(status) &&
        panel !== selected?.panel
      ) {
        status = panel.fileMode
          ? "native_file_mode"
          : preferred !== undefined && panel.windowId !== preferred
            ? "native_other_ticket"
            : "bind_ticket_tab";
        if (panel.armed?.native) disarm(panel);
      }
      send(panel, { type: "native-state", status });
    }
    if (
      isNativeTransportFailure(response.status) ||
      ["pairing_required", "wrong_target"].includes(response.status)
    ) {
      for (const panel of panels) if (panel.armed?.native) disarm(panel);
      return;
    }
    if (!selected || selected.panel.closed) return;
    if (selected.lookup && response.status === "lookup_available") {
      await changeBinding(selected.panel.windowId, () =>
        processLookup(selected.panel, selected.lookup, response.lookup),
      ).catch(() =>
        send(selected.panel, {
          type: "lookup-state",
          message:
            "Chrome could not complete this lookup. Refresh this ticket tab and try the exact result again.",
        }),
      );
      return;
    }
    if (!selected.binding || selected.panel.fileMode) return;
    const { panel, binding } = selected;
    if (running.has(binding.tabId)) return;
    if (response.status !== "draft_available") {
      if (panel.armed?.native) disarm(panel);
      return;
    }
    const draft = checkedDraft(response.draft);
    const canApply = response.canApply === true;
    if (
      panel.armed?.native &&
      panel.armed.binding.documentId === binding.documentId &&
      sameTicketBinding(panel.armed.draftBinding, draft.binding) &&
      panel.armed.native.canApply === canApply
    )
      return;
    disarm(panel);
    send(panel, { type: "native-draft", draft, canApply });
    await arm(panel, binding, draft.binding, panel.generation, {
      draft,
      canApply,
    });
  } finally {
    pollingNative = false;
  }
}
function wakeNative() {
  void pollNative().catch(() => {});
}
if (nativeEnabled) setInterval(wakeNative, 500);

async function stored(key) {
  return (await storage.get(key))[key];
}
function send(panel, message) {
  try {
    if (!panel.closed) panel.port?.postMessage(message);
  } catch {
    // The port can close between the state check and delivery.
  }
}
function targeted(binding, func, args = []) {
  return chrome.scripting
    .executeScript({
      target: { tabId: binding.tabId, documentIds: [binding.documentId] },
      func,
      args,
    })
    .then(([entry]) => entry?.result);
}
function setup(binding, action, token) {
  return targeted(
    binding,
    (request) => globalThis.veraflowTicketSetup?.(request),
    [{ action, token, expectedUrl: profile.url, profile }],
  );
}

function changeBinding(windowId, action) {
  const previous = bindingChanges.get(windowId) ?? Promise.resolve();
  const next = previous.then(action, action);
  bindingChanges.set(windowId, next);
  return next.finally(() => {
    if (bindingChanges.get(windowId) === next) bindingChanges.delete(windowId);
  });
}

async function captureTab(tabId, windowId, resume = false) {
  const key = markerKey(windowId);
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.active || tab.windowId !== windowId) {
    if (!resume) await storage.remove(key);
  } else {
    try {
      const target = { tabId, frameIds: [0] };
      let url = tab.url;
      let probed;
      if (fixtureReconnect && !url) {
        // Chrome can omit tab URL metadata during a navigation. The existing
        // activeTab grant still gates scripting, and only fixture URLs leave the page.
        [probed] = await chrome.scripting.executeScript({
          target,
          func: (form, list, prefix) => {
            if (window !== window.top) return null;
            const href = location.href;
            return href === form ||
              href === list ||
              (prefix &&
                href.startsWith(prefix) &&
                /^[a-z0-9][a-z0-9-]{0,79}$/u.test(href.slice(prefix.length)))
              ? href
              : null;
          },
          args: [profile.url, creationListURL, existingTicketPrefix],
        });
        url = probed?.result;
      }
      if (!url || !isFixtureURL(url)) throw Error("unavailable");
      const pathId = existingTicketId(profile, url);
      const list = url === creationListURL;
      const [entry] = await chrome.scripting.executeScript(
        list || (pathId && fixtureReconnect)
          ? {
              target,
              func: (url) => location.href === url && window === window.top,
              args: [url],
            }
          : pathId
            ? {
                target,
                func: readExistingTicket,
                args: [url, pathId, profile.existingTicketLabels],
              }
            : { target, files: ["page.js"] },
      );
      const binding = {
        tabId,
        documentId: entry.documentId,
        windowId,
        capturedAt: resume ? undefined : Date.now(),
      };
      if (pathId) binding.existingTicket = { url, pathId };
      if (list) binding.creationList = url;
      if (
        !binding.documentId ||
        (probed && probed.documentId !== binding.documentId) ||
        (pathId || list
          ? !entry.result
          : (await setup(binding, "probe"))?.status !== "available")
      )
        throw Error("unavailable");
      const updates = { [key]: binding };
      if (fixtureReconnect && !resume) updates[nativeWindowKey] = windowId;
      await storage.set(updates);
    } catch {
      await storage.remove(key);
    }
  }
  for (const panel of panels) {
    if (panel.windowId !== windowId) continue;
    disarm(panel);
    await refresh(panel).catch(() =>
      send(panel, { type: "state", connected: false }),
    );
  }
  wakeNative();
}

export function capture(tab) {
  if (!Number.isInteger(tab.windowId) || !Number.isInteger(tab.id))
    return Promise.resolve();
  return changeBinding(tab.windowId, () => captureTab(tab.id, tab.windowId));
}

chrome.action.onClicked.addListener((tab) => {
  // Open during the toolbar gesture. The asynchronous probe only binds the exact profile document.
  if (Number.isInteger(tab.windowId))
    void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  void capture(tab).catch(() => {});
});

async function active(panel, view = "form") {
  if (panel.closed || !Number.isInteger(panel.windowId)) return;
  const binding = await stored(markerKey(panel.windowId));
  if (
    !binding?.documentId ||
    view !==
      (binding.existingTicket
        ? "detail"
        : binding.creationList
          ? "list"
          : "form")
  )
    return;
  const tab = await chrome.tabs.get(binding.tabId).catch(() => null);
  if (!tab?.active || tab.windowId !== binding.windowId) return;
  const url =
    binding.existingTicket?.url ?? binding.creationList ?? profile.url;
  if (tab.url === url) return binding;
  if (
    fixtureReconnect &&
    !tab.url &&
    tab.status === "complete" &&
    (await targeted(
      binding,
      (expected) => window === window.top && location.href === expected,
      [url],
    ).catch(() => false))
  )
    return binding;
}

async function refresh(panel, exportId) {
  panel.lookupPrompt = undefined;
  const list = await active(panel, "list");
  if (list) {
    panel.ticketReadback = null;
    send(panel, {
      type: "state",
      connected: false,
      existingTicket: {
        list: true,
        message: "Start Link Ticket in VeraFlow to verify a result.",
      },
    });
    return;
  }
  const existing = await active(panel, "detail");
  if (existing) {
    const { url, pathId } = existing.existingTicket;
    const observed = await targeted(existing, readExistingTicket, [
      url,
      pathId,
      profile.existingTicketLabels,
    ]).catch(() => null);
    if ((await active(panel, "detail"))?.documentId === existing.documentId) {
      let snapshot = null;
      try {
        if (observed && !isCreatedPath(pathId))
          snapshot = validateExistingTicketReadback({
            ...observed,
            format: "veraflow-existing-ticket-readback",
            version: 1,
            targetId: profile.id,
            observationId: crypto.randomUUID(),
            observedAt: Date.now(),
          });
      } catch {
        // Partial or invalid observations are never offered for review.
      }
      const previous = panel.ticketReadback;
      panel.ticketReadback = snapshot && {
        documentId: existing.documentId,
        id: snapshot.observationId,
        observed: JSON.stringify(observed),
      };
      const exportable =
        exportId &&
        snapshot &&
        previous?.id === exportId &&
        previous.documentId === existing.documentId &&
        previous.observed === panel.ticketReadback.observed;
      send(panel, {
        type: "state",
        connected: false,
        existingTicket: {
          snapshot,
          needsReview: !!exportId && !exportable,
          message:
            isCreatedPath(pathId) && !snapshot
              ? "Start Link Ticket in VeraFlow to link this ticket."
              : undefined,
        },
      });
      if (exportable) send(panel, { type: "export-existing-ticket", snapshot });
      return;
    }
  }
  panel.ticketReadback = null;
  const binding = await active(panel);
  const state = binding ? await stored(draftKey(binding.tabId)) : undefined;
  send(panel, {
    type: "state",
    connected: !!binding,
    data: state && state.documentId === binding?.documentId ? state : null,
  });
}

async function processLookup(panel, binding, rawRequest) {
  let request;
  try {
    request = validateTicketLookupRequest(rawRequest);
  } catch {
    send(panel, {
      type: "lookup-state",
      message:
        "Chrome could not verify the lookup request from VeraFlow. Cancel the lookup and start it again from the case.",
    });
    return;
  }
  const now = Date.now();
  if (
    request.targetId !== profile.id ||
    request.issuedAt > now ||
    now - request.issuedAt >= ticketLookupLifetimeMs
  )
    return;
  const view = binding.creationList
    ? "list"
    : binding.existingTicket
      ? "detail"
      : "form";
  const current = async () =>
    (await active(panel, view))?.documentId === binding.documentId;
  if (!(await current())) return;
  const key = lookupKey(binding.tabId);
  const storedLookup = await stored(key);
  const prior =
    storedLookup?.requestId === request.requestId ? storedLookup : null;
  if (request.reuseTab && fixtureReconnect && !prior?.tabReady) {
    const destination = request.pathId
      ? new URL(profile.existingTicketPath + request.pathId, profile.url).href
      : creationListURL;
    if (!destination || !(await current())) return;
    const sourceURL =
      binding.existingTicket?.url ?? binding.creationList ?? profile.url;
    const navigate = destination !== sourceURL;
    if (navigate) {
      const scheduled = await targeted(
        binding,
        (source, target) => {
          if (
            window !== window.top ||
            location.href !== source ||
            new URL(target).origin !== location.origin
          )
            return false;
          setTimeout(() => {
            if (location.href === source) location.assign(target);
          }, 0);
          return true;
        },
        [sourceURL, destination],
      ).catch(() => false);
      if (!scheduled) return;
    }
    const answer = await nativeCall({
      type: "acknowledgeLookupTab",
      requestId: request.requestId,
      document: binding.documentId,
    });
    if (answer.status === "lookup_tab_ready") {
      await storage.set({
        [key]: {
          requestId: request.requestId,
          list: prior?.list ?? null,
          tabReady: true,
        },
      });
      void chrome.windows
        .update(binding.windowId, { focused: true })
        .catch(() => {});
    }
    if (navigate || !(await current())) return;
  }
  if (view === "form") return;
  if (view === "list") {
    listRequests.set(binding.tabId, { request, binding });
    const match =
      request.ticketNumber && !request.pathId
        ? await targeted(binding, readTicketCreationList, [
            creationListURL,
            request.ticketNumber,
            profile.existingTicketPath,
            request.requestId,
          ]).catch(() => null)
        : null;
    if (!(await current())) return;
    const list = match ? { ...match, observedAt: Date.now() } : null;
    const route = await stored(key);
    await storage.set({
      [key]: {
        requestId: request.requestId,
        list,
        tabReady:
          route?.requestId === request.requestId && route.tabReady === true,
      },
    });
    send(panel, {
      type: "lookup-state",
      message: match
        ? `Exact match verified for ${match.ticketNumber}. Open the result in this tab.`
        : request.ticketNumber && !request.pathId
          ? `Search for ${request.ticketNumber}, then open the single exact result in this tab.`
          : "Open the ticket detail in this tab.",
    });
    return;
  }

  const list = prior?.list;
  const { url, pathId } = binding.existingTicket;
  if (
    (request.pathId && request.pathId !== pathId) ||
    (request.ticketNumber && !request.pathId && list?.pathId !== pathId)
  ) {
    send(panel, {
      type: "lookup-state",
      message: request.pathId
        ? "This detail was not selected by the lookup. Open the linked ticket."
        : `This detail was not selected by the lookup. Return to the list in this tab, search for ${request.ticketNumber}, and open the exact result.`,
    });
    return;
  }
  const observed = await targeted(binding, readExistingTicket, [
    url,
    pathId,
    profile.existingTicketLabels,
  ]).catch(() => null);
  if (!(await current())) return;
  if (
    !observed ||
    (request.ticketNumber && observed.ticketNumber !== request.ticketNumber)
  ) {
    send(panel, {
      type: "lookup-state",
      message:
        "The ticket identity could not be verified. Check the Access number and open the matching ticket.",
    });
    return;
  }
  if (!request.ticketNumber && !(binding.capturedAt >= request.issuedAt)) {
    if (panel === reviewLookup) return;
    const { requestId } = request;
    const { documentId } = binding;
    const { ticketNumber } = observed;
    const approved = panel.approvedLookup;
    if (
      approved?.requestId !== requestId ||
      approved.documentId !== documentId ||
      approved.ticketNumber !== ticketNumber
    ) {
      panel.lookupPrompt = { requestId, documentId, ticketNumber };
      send(panel, {
        type: "lookup-state",
        message: `Confirm ${ticketNumber} is the ticket you want to link.`,
        confirmation: panel.lookupPrompt,
      });
      return;
    }
  }
  panel.lookupPrompt = undefined;
  const readback = validateExistingTicketReadback({
    ...observed,
    format: "veraflow-existing-ticket-readback",
    version: 1,
    targetId: profile.id,
    observedAt: Date.now(),
    observationId: crypto.randomUUID(),
    lookup: {
      request,
      ...(request.ticketNumber && !request.pathId && { list }),
    },
  });
  if (!(await current())) return;
  const answer = await nativeCall({
    type: "returnLookup",
    document: binding.documentId,
    readback,
  });
  if (answer.status === "received") {
    send(panel, {
      type: "lookup-state",
      message: `${readback.ticketNumber} verified and sent to VeraFlow.`,
    });
  } else if (
    isNativeTransportFailure(answer.status) ||
    answer.status === "pairing_required"
  ) {
    send(panel, { type: "native-state", status: answer.status });
  } else if (
    answer.status === "stale_request" ||
    answer.status === "stale_operation"
  ) {
    send(panel, {
      type: "lookup-state",
      message:
        "VeraFlow could not accept this readback. Keep this ticket open and check the lookup in VeraFlow.",
    });
  }
}

function disarm(panel) {
  panel.generation++;
  panel.waiting?.finish(null);
  const armed = panel.armed;
  panel.armed = undefined;
  panel.cancelOperation?.();
  if (armed) void setup(armed.binding, "remove", armed.token).catch(() => {});
}

function checkedDraft(value) {
  const draft = validateTicketDraft(value);
  if (!ticketBindingCurrent(draft.binding) || !fitsProfile(draft))
    throw Error("draft_profile_mismatch");
  return { ...draft, fields: withRoutingDefaults(profile, draft.fields) };
}

async function saveDraft(panel, message, binding) {
  const draft = checkedDraft(message.draft);
  const key = draftKey(binding.tabId);
  const previous = await stored(key);
  if (
    panel.closed ||
    running.has(binding.tabId) ||
    (await active(panel))?.documentId !== binding.documentId ||
    panel.latestDraft !== message
  )
    return;
  const same =
    previous?.documentId === binding.documentId &&
    sameTicketBinding(previous.draft.binding, draft.binding) &&
    JSON.stringify(previous.draft.fields) === JSON.stringify(draft.fields);
  if (!same) {
    await storage.set({ [key]: { documentId: binding.documentId, draft } });
  }
}

async function arm(panel, binding, draftBinding, generation, native) {
  if (
    panel.armed ||
    panel.arming === generation ||
    generation !== panel.generation
  )
    return;
  panel.arming = generation;
  const token = crypto.randomUUID();
  let result;
  try {
    result = await setup(
      binding,
      native?.canApply === false ? "bind-readback" : "install",
      token,
    );
  } finally {
    if (panel.arming === generation) panel.arming = undefined;
  }
  if (result?.status !== "control_ready") {
    send(panel, {
      type: "status",
      status: result?.status ?? "ticket_dialog_not_identified",
    });
    return;
  }
  if (generation !== panel.generation || panel.closed) {
    await setup(binding, "remove", token);
    return;
  }
  panel.armed = { binding, token, draftBinding, native };
  send(panel, {
    type: "status",
    status: native?.canApply === false ? "readback_only" : "ready_to_apply",
    armed: true,
  });
}

function snapshot(panel, operationId) {
  return new Promise((resolve) => {
    const finish = (value) => {
      if (panel.waiting?.id !== operationId) return;
      clearTimeout(timer);
      panel.waiting = undefined;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 2500);
    panel.waiting = { id: operationId, finish };
    send(panel, { type: "snapshot-request", operationId });
  });
}

function executePage(panel, armed, draft, action) {
  return new Promise((resolve) => {
    const port = chrome.tabs.connect(armed.binding.tabId, {
      name: "veraflow-ticket-operation",
      documentId: armed.binding.documentId,
    });
    const finish = (value) => {
      clearTimeout(timer);
      panel.cancelOperation = undefined;
      port.disconnect();
      resolve(value);
    };
    const stopped = () =>
      finish({ report: { status: "interrupted_inspect_ticket" } });
    const timer = setTimeout(stopped, 45_000);
    panel.cancelOperation = stopped;
    port.onDisconnect.addListener(stopped);
    port.onMessage.addListener(finish);
    port.postMessage({
      token: armed.token,
      draft,
      action,
      textKeys,
      choiceKeys,
      multilineKeys: [...multilineTicketKeys],
    });
  });
}

async function operate(panel, armed, action) {
  const { binding } = armed;
  if (running.has(binding.tabId)) return { status: "operation_in_progress" };
  const operationId = crypto.randomUUID();
  running.set(binding.tabId, operationId);
  let status = "interrupted_inspect_ticket";
  let nativeClaim;
  let nativeCompleted = false;
  let keepClaim;
  try {
    const data = await snapshot(panel, operationId);
    if (data?.authorized !== true || panel.armed !== armed) {
      status = "live_panel_required";
      return { status };
    }
    const draft = checkedDraft(armed.native?.draft ?? data.draft);
    if (!sameTicketBinding(draft.binding, armed.draftBinding))
      return { status };
    const current = await active(panel);
    if (current?.documentId !== binding.documentId || panel.armed !== armed) {
      status = "control_not_authorized";
      return { status };
    }
    if (armed.native) {
      if (!armed.native.canApply && action === "apply")
        return { status: "readback_only" };
      const claim = nativeContext(armed, draft, operationId);
      const answer = await nativeCall({
        type: "claim",
        ...claim,
        readOnly: action === "readback",
      });
      if (answer.status !== "claimed") {
        status = "native_claim_rejected";
        disarm(panel);
        return { status };
      }
      nativeClaim = claim;
      if (
        panel.armed !== armed ||
        (await active(panel))?.documentId !== binding.documentId
      )
        return { status };
      let checking = false;
      keepClaim = setInterval(async () => {
        if (checking || panel.armed !== armed) return;
        checking = true;
        try {
          const answer = await nativeCall({ type: "check", ...claim });
          if (answer.status !== "claimed" && panel.armed === armed)
            disarm(panel);
        } finally {
          checking = false;
        }
      }, 175);
    }
    const key = draftKey(binding.tabId);
    await storage.set({ [key]: { documentId: binding.documentId, draft } });
    if (panel.armed !== armed) return { status };
    const { report, localSalesModel } = await executePage(
      panel,
      armed,
      draft,
      action,
    );
    clearInterval(keepClaim);
    status = report.status;
    let observation;
    if (status === "sales_model_observed" && panel.armed === armed) {
      observation = validateTicketObservation({
        format: "veraflow-ticket-observation",
        version: 1,
        binding: draft.binding,
        operationId,
        source: "visible-ticket-field",
        observedAt: Date.now(),
        salesModel: localSalesModel,
      });
    }
    if (
      (await active(panel))?.documentId === binding.documentId &&
      panel.armed === armed
    ) {
      const result = {
        documentId: binding.documentId,
        draft,
        report,
        observation,
      };
      await storage.set({ [key]: result });
      let returned = false;
      if (observation && nativeClaim) {
        const message = {
          type: "return",
          document: nativeClaim.document,
          observation,
        };
        let answer = await nativeCall(message);
        if (isNativeTransportFailure(answer.status) && panel.armed === armed)
          answer = await nativeCall(message);
        returned = answer.status === "received";
        nativeCompleted = returned;
        if (!returned) status = "native_readback_fallback";
      }
      send(panel, { type: "result", report, observation, returned });
    }
  } catch {
    status = "interrupted_inspect_ticket";
  } finally {
    clearInterval(keepClaim);
    if (nativeClaim && !nativeCompleted)
      void nativeCall({ type: "stop", ...nativeClaim });
    if (armed.native && panel.armed === armed) disarm(panel);
    running.delete(binding.tabId);
    send(panel, { type: "finished", operationId, status });
  }
  return { status };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    fixtureReconnect &&
    sender.id === chrome.runtime.id &&
    sender.frameId === 0 &&
    sender.url === creationListURL &&
    message?.type === "verified_ticket_result_click"
  ) {
    const pending = listRequests.get(sender.tab?.id);
    if (
      !pending ||
      pending.binding.documentId !== sender.documentId ||
      pending.request.requestId !== message.requestId
    )
      return false;
    const { binding, request } = pending;
    void changeBinding(binding.windowId, async () => {
      if (
        listRequests.get(binding.tabId)?.request.requestId !==
          request.requestId ||
        Date.now() - request.issuedAt >= ticketLookupLifetimeMs ||
        (await active(binding, "list"))?.documentId !== binding.documentId
      )
        return null;
      const match = await targeted(binding, readTicketCreationList, [
        creationListURL,
        request.ticketNumber,
        profile.existingTicketPath,
      ]);
      if (!match || match.pathId !== message.pathId) return null;
      const key = lookupKey(binding.tabId);
      const prior = await stored(key);
      await storage.set({
        [key]: {
          requestId: request.requestId,
          list: { ...match, observedAt: Date.now() },
          tabReady:
            prior?.requestId === request.requestId && prior.tabReady === true,
        },
      });
      return match.pathId;
    }).then(respond, () => respond(null));
    return true;
  }
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.url !== profile.url ||
    !sender.documentId
  )
    return false;
  if (message?.type !== "trusted_ticket_apply_click") return false;
  const panel = [...panels].find(
    ({ armed }) =>
      armed?.token === message.token &&
      armed.binding.tabId === sender.tab?.id &&
      armed.binding.documentId === sender.documentId,
  );
  if (!panel) {
    respond({ status: "control_not_authorized" });
    return false;
  }
  operate(panel, panel.armed, "apply").then(respond, () =>
    respond({ status: "interrupted_inspect_ticket" }),
  );
  return true;
});

async function onPanelMessage(panel, message) {
  if (message.type === "connect" && Number.isInteger(message.windowId)) {
    panel.windowId = message.windowId;
    for (const other of panels) {
      if (other !== panel && other.windowId === panel.windowId) {
        disarm(other);
        other.port.disconnect();
      }
    }
    await refresh(panel);
    return wakeNative();
  }
  if (message.type === "native-pair" && nativeEnabled) {
    if (pairingNative) {
      return send(panel, {
        type: "native-pair-result",
        status: "native_pair_in_progress",
      });
    }
    pairingNative = true;
    pairingGeneration++;
    try {
      const result = await pairNative(message.code).catch(() => ({
        status: "pairing_unavailable",
        diagnostic:
          "The extension could not read or save the pairing in Chrome storage.",
      }));
      if (result.status === "paired" && panel.fileMode) {
        panel.fileMode = false;
        disarm(panel);
      }
      send(panel, { type: "native-pair-result", ...result });
    } finally {
      pairingNative = false;
    }
    return wakeNative();
  }
  if (message.type === "native-probe" && nativeEnabled) {
    const result = await checkNativeConnection();
    if (result.status === "native_probe_reachable") {
      if (panel.fileMode && (await active(panel))) {
        result.diagnostic =
          "Choose Use connected drafts to leave file exchange.";
      } else if (
        !(await active(panel)) &&
        !(await active(panel, "list")) &&
        !(await active(panel, "detail"))
      ) {
        result.diagnostic =
          "Select the fictional ticket tab and click its VeraFlow toolbar icon to connect it.";
      } else {
        const preferred = await stored(nativeWindowKey);
        result.diagnostic =
          preferred === panel.windowId
            ? "This fictional ticket tab is selected for VeraFlow."
            : "Click the VeraFlow toolbar icon in this ticket tab to select it for VeraFlow.";
      }
    }
    return send(panel, { type: "native-probe-result", ...result });
  }
  if (message.type === "native-use" && nativeEnabled) {
    panel.fileMode = false;
    disarm(panel);
    return wakeNative();
  }
  if (message.type === "confirm-ticket-lookup" && nativeEnabled) {
    return changeBinding(panel.windowId, async () => {
      const prompt = panel.lookupPrompt;
      if (
        prompt &&
        message.requestId === prompt.requestId &&
        message.documentId === prompt.documentId &&
        message.ticketNumber === prompt.ticketNumber &&
        (await active(panel, "detail"))?.documentId === prompt.documentId
      ) {
        panel.approvedLookup = prompt;
        panel.lookupPrompt = undefined;
      }
    }).finally(wakeNative);
  }
  if (message.type === "snapshot") {
    if (panel.waiting?.id === message.operationId)
      panel.waiting.finish(message);
    return;
  }
  if (message.type === "disarm") return disarm(panel);
  if (message.type === "refresh-existing-ticket")
    return changeBinding(panel.windowId, () => refresh(panel)).finally(
      wakeNative,
    );
  if (
    message.type === "export-existing-ticket" &&
    typeof message.observationId === "string"
  )
    return changeBinding(panel.windowId, () =>
      refresh(panel, message.observationId),
    );
  const generation = panel.generation;
  if (message.type === "draft") {
    panel.fileMode = true;
    panel.latestDraft = message;
  }
  const binding = await active(panel);
  if (!binding) return send(panel, { type: "state", connected: false });
  switch (message.type) {
    case "draft":
      return saveDraft(panel, message, binding);
    case "arm":
      return arm(
        panel,
        binding,
        checkedDraft(message.draft).binding,
        generation,
      );
    case "readback":
      if (panel.armed?.binding.documentId === binding.documentId)
        return operate(panel, panel.armed, "readback");
      return;
    case "scan":
      return send(panel, {
        type: "scan",
        report: await setup(binding, "scan"),
      });
    case "clear":
      if (nativeEnabled && !panel.fileMode) return;
      panel.latestDraft = undefined;
      disarm(panel);
      await storage.remove(draftKey(binding.tabId));
      return refresh(panel);
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (
    port.name !== "veraflow-ticket-panel" ||
    port.sender?.id !== chrome.runtime.id ||
    port.sender.url !== chrome.runtime.getURL("sidepanel.html")
  )
    return;
  const panel = { port, generation: 0, closed: false };
  panels.add(panel);
  port.onMessage.addListener((message) => {
    void onPanelMessage(panel, message).catch(() =>
      send(panel, {
        type: "status",
        status:
          message.type === "draft" || message.type === "arm"
            ? "draft_profile_mismatch"
            : "interrupted_inspect_ticket",
      }),
    );
  });
  port.onDisconnect.addListener(() => {
    panel.closed = true;
    panels.delete(panel);
    disarm(panel);
    if (!panels.size && nativeEnabled && !fixtureReconnect) closeNative();
    else wakeNative();
  });
});

async function forgetTab(tabId, windowId, retainFixture = false) {
  listRequests.delete(tabId);
  for (const panel of panels) {
    if (panel.armed?.binding.tabId === tabId) disarm(panel);
  }
  // Loading notifications can still describe the previous page. Keep exact
  // list evidence for this request while the selected tab stays in the fixture.
  if (!retainFixture) await storage.remove(lookupKey(tabId));
  const key = markerKey(windowId);
  if ((await stored(key))?.tabId === tabId) {
    if (retainFixture) {
      // Preserve the explicitly selected fixture tab, but invalidate the
      // document until the new page has been checked.
      await storage.set({ [key]: { tabId, windowId, documentId: null } });
      await storage.remove(draftKey(tabId));
    } else {
      await storage.remove([key, draftKey(tabId)]);
    }
    for (const panel of panels) {
      if (panel.windowId === windowId) await refresh(panel);
    }
    wakeNative();
  } else {
    await storage.remove(draftKey(tabId));
  }
}

async function resumeFixture(tabId, windowId) {
  const binding = await stored(markerKey(windowId));
  if (binding?.tabId !== tabId || binding.documentId) return false;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.status !== "complete" || !tab.active) return false;
  if (tab.url && !isFixtureURL(tab.url)) {
    await forgetTab(tabId, windowId);
    return false;
  }
  await captureTab(tabId, windowId, true);
  return true;
}

chrome.tabs.onRemoved.addListener((tabId, info) => {
  void changeBinding(info.windowId, () =>
    forgetTab(tabId, info.windowId),
  ).catch(() => {});
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  const url = change.url ?? tab.pendingUrl ?? tab.url;
  if (change.status === "loading" || change.url) {
    void changeBinding(tab.windowId, async () => {
      const retain = fixtureReconnect && (!url || isFixtureURL(url));
      await forgetTab(tabId, tab.windowId, retain);
      if (retain) await resumeFixture(tabId, tab.windowId);
    }).catch(() => {});
  }
  if (fixtureReconnect && change.status === "complete") {
    void changeBinding(tab.windowId, () =>
      resumeFixture(tabId, tab.windowId),
    ).catch(() => {});
  }
});
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  for (const panel of panels) {
    if (
      panel.windowId === windowId &&
      panel.armed &&
      panel.armed.binding.tabId !== tabId
    ) {
      disarm(panel);
      send(panel, { type: "status", status: "tab_changed", armed: false });
    }
  }
  if (fixtureReconnect || profile.existingTicketPath) {
    void changeBinding(windowId, async () => {
      if (fixtureReconnect && (await resumeFixture(tabId, windowId))) return;
      for (const panel of panels)
        if (panel.windowId === windowId) await refresh(panel);
      wakeNative();
    }).catch(() => {});
  }
});
