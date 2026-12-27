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
import {
  readTicketCreationList,
  watchTicketCreation,
} from "./ticket-creation.js";
import { withRoutingDefaults } from "./routing.js";
import {
  multilineTicketKeys,
  validateExistingTicketReadback,
  validateTicketObservation,
  sameTicketBinding,
  ticketBindingCurrent,
  ticketCreationReviewMs,
  ticketCreationWatchMs,
  validateTicketDraft,
} from "ticket-contract";

const storage = chrome.storage.session;
const markerKey = (windowId) => `ticket-window-${windowId}`;
const draftKey = (tabId) => `ticket-draft-${tabId}`;
const creationKey = (tabId) => `ticket-creation-${tabId}`;
const creationListURL =
  profile.creationListPath &&
  new URL(profile.creationListPath, profile.url).href;
const isCreatedPath = (pathId) =>
  /^fixture-created-[a-z0-9]{5}$/u.test(pathId ?? "");
const nativeWindowKey = "ticket-native-window";
const panels = new Set();
const running = new Map();
const bindingChanges = new Map();
const fixtureReconnect = nativeEnabled && profile.kind === "fixture";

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
  if (!nativeEnabled || !panels.size || pollingNative || pairingNative) return;
  pollingNative = true;
  const generation = pairingGeneration;
  try {
    const eligible = (
      await Promise.all(
        [...panels].map(async (panel) => ({
          panel,
          binding: panel.fileMode ? null : await active(panel),
        })),
      )
    ).filter(({ binding }) => binding);
    const preferred = fixtureReconnect
      ? await stored(nativeWindowKey)
      : undefined;
    const selected =
      preferred === undefined
        ? eligible.length === 1
          ? eligible[0]
          : undefined
        : eligible.find(({ panel }) => panel.windowId === preferred);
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
      document: selected?.binding.documentId ?? null,
    });
    if (pairingNative || generation !== pairingGeneration) return;
    for (const panel of panels) {
      let status = response.status;
      if (
        ["connected", "draft_available", "bind_ticket_tab"].includes(status) &&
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
    if (!selected || selected.panel.closed || selected.panel.fileMode) return;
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
    if (!panel.closed) panel.port.postMessage(message);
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
  const pathId = existingTicketId(profile, tab?.url);
  const list = creationListURL && tab?.url === creationListURL;
  if (
    !tab?.active ||
    tab.windowId !== windowId ||
    (tab.url !== profile.url && (resume || (!pathId && !list)))
  ) {
    if (!resume) await storage.remove(key);
  } else {
    try {
      const target = { tabId, frameIds: [0] };
      const [entry] = await chrome.scripting.executeScript(
        list
          ? {
              target,
              func: (url) => location.href === url && window === window.top,
              args: [creationListURL],
            }
          : pathId
            ? {
                target,
                func: readExistingTicket,
                args: [tab.url, pathId, profile.existingTicketLabels],
              }
            : { target, files: ["page.js"] },
      );
      const binding = {
        tabId,
        documentId: entry.documentId,
        windowId,
      };
      if (pathId) binding.existingTicket = { url: tab.url, pathId };
      if (list) binding.creationList = tab.url;
      if (
        !binding.documentId ||
        (pathId || list
          ? !entry.result
          : (await setup(binding, "probe"))?.status !== "available")
      )
        throw Error("unavailable");
      const updates = { [key]: binding };
      if (fixtureReconnect && !resume && !pathId && !list)
        updates[nativeWindowKey] = windowId;
      await storage.set(updates);
    } catch {
      if (!resume) await storage.remove(key);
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
  if (
    tab?.active &&
    tab.url ===
      (binding.existingTicket?.url ?? binding.creationList ?? profile.url) &&
    tab.windowId === binding.windowId
  )
    return binding;
}

async function refresh(panel, exportId) {
  const list = await active(panel, "list");
  if (list) {
    const key = creationKey(list.tabId);
    const pending = await stored(key);
    const match = creationCurrent(pending)
      ? await targeted(list, readTicketCreationList, [
          creationListURL,
          pending.notice.ticketNumber,
          profile.existingTicketPath,
        ]).catch(() => null)
      : null;
    if ((await active(panel, "list"))?.documentId !== list.documentId) return;
    if (creationCurrent(pending))
      await storage.set({
        [key]: {
          ...pending,
          list: match && { ...match, observedAt: Date.now() },
        },
      });
    panel.ticketReadback = null;
    send(panel, {
      type: "state",
      connected: false,
      existingTicket: {
        list: true,
        message: !creationCurrent(pending)
          ? "There is no current creation notice for this tab."
          : match
            ? `Exact match verified for ${match.ticketNumber}. Open that result in this tab, then click the VeraFlow toolbar icon.`
            : `Search for ${pending.notice.ticketNumber} exactly, then choose Verify list match. Continue only when VeraFlow finds one exact result.`,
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
    const pending =
      isCreatedPath(pathId) && (await stored(creationKey(existing.tabId)));
    const creation =
      creationCurrent(pending) &&
      pending.list?.pathId === pathId &&
      observed?.ticketNumber === pending.notice.ticketNumber
        ? {
            binding: pending.binding,
            operationId: pending.operationId,
            notice: pending.notice,
            list: pending.list,
          }
        : undefined;
    if ((await active(panel, "detail"))?.documentId === existing.documentId) {
      let snapshot = null;
      try {
        if (observed && (!isCreatedPath(pathId) || creation))
          snapshot = validateExistingTicketReadback({
            ...observed,
            format: "veraflow-existing-ticket-readback",
            version: 1,
            targetId: profile.id,
            observationId: crypto.randomUUID(),
            observedAt: Date.now(),
            ...(creation && { creation }),
          });
      } catch {
        // Partial or invalid observations are never offered for review.
      }
      const previous = panel.ticketReadback;
      panel.ticketReadback = snapshot && {
        documentId: existing.documentId,
        id: snapshot.observationId,
        observed: JSON.stringify({ observed, creation }),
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
              ? "Couldn’t verify this new ticket. Return to the list in this tab, verify the exact match, then open the matching detail with the case serial."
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
  const pending = binding && (await stored(creationKey(binding.tabId)));
  send(panel, {
    type: "state",
    connected: !!binding,
    data: state && state.documentId === binding?.documentId ? state : null,
    creationMessage:
      pending && pending.documentId === binding?.documentId
        ? creationMessage(pending)
        : undefined,
  });
}

function creationCurrent(pending) {
  return (
    pending?.notice &&
    Date.now() - pending.notice.observedAt < ticketCreationReviewMs
  );
}

function creationMessage(pending) {
  if (creationCurrent(pending))
    return `Chrome saw ${pending.notice.ticketNumber} created. Open the fictional ticket list in this tab, search for that number, then click the VeraFlow toolbar icon.`;
  if (!pending.notice && !pending.uncertain && Date.now() < pending.expiresAt)
    return "Ready to watch for the creation notice. Review the fictional ticket, then submit it yourself.";
  return "Ticket creation could not be verified. Check the ticket list before trying again.";
}

async function armCreation(binding, draft, operationId) {
  if (!creationListURL) return;
  const key = creationKey(binding.tabId);
  const previous = await stored(key);
  if (creationCurrent(previous)) return previous;
  const armed = {
    documentId: binding.documentId,
    binding: draft.binding,
    operationId,
    expiresAt: Date.now() + ticketCreationWatchMs,
  };
  await storage.set({ [key]: armed });
  if (
    await targeted(binding, watchTicketCreation, [
      profile.url,
      draft.binding.serial,
      operationId,
      armed.expiresAt,
    ]).catch(() => false)
  )
    return armed;
  await storage.remove(key);
}

async function captureCreationNotice(message, sender) {
  const tabId = sender.tab?.id;
  const windowId = sender.tab?.windowId;
  if (!Number.isInteger(tabId) || !Number.isInteger(windowId)) return;
  await changeBinding(windowId, async () => {
    const key = creationKey(tabId);
    const pending = await stored(key);
    const marker = await stored(markerKey(windowId));
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    const now = Date.now();
    if (
      !pending ||
      pending.notice ||
      pending.uncertain ||
      pending.operationId !== message.watchId ||
      pending.documentId !== sender.documentId ||
      marker?.documentId !== sender.documentId ||
      !tab?.active ||
      tab.url !== profile.url ||
      now >= pending.expiresAt + 5000 ||
      (message.ticketNumber !== null && now >= pending.expiresAt) ||
      !Number.isSafeInteger(message.observedAt) ||
      message.observedAt > now ||
      now - message.observedAt >= 5000
    )
      return;
    const next = /^DEMO-TK-74[0-9]{2}$/u.test(message.ticketNumber)
      ? {
          ...pending,
          notice: {
            ticketNumber: message.ticketNumber,
            observedAt: message.observedAt,
          },
        }
      : { ...pending, uncertain: true };
    await storage.set({ [key]: next });
    for (const panel of panels)
      if (panel.windowId === windowId)
        send(panel, { type: "creation-state", message: creationMessage(next) });
  });
}

async function cancelCreation(binding) {
  if (!binding || !creationListURL) return;
  await changeBinding(binding.windowId, async () => {
    const key = creationKey(binding.tabId);
    const pending = await stored(key);
    if (pending?.documentId !== binding.documentId || pending.notice) return;
    await storage.remove(key);
    await targeted(binding, () =>
      globalThis.stopVeraFlowCreationWatch?.(),
    ).catch(() => {});
  });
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
      if (action === "apply" && observation && panel.armed === armed) {
        const pending = await armCreation(binding, draft, operationId);
        if (pending)
          send(panel, {
            type: "creation-state",
            message: creationMessage(pending),
          });
      }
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
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.url !== profile.url ||
    !sender.documentId
  )
    return false;
  if (message?.type === "ticket_creation_notice" && creationListURL) {
    void captureCreationNotice(message, sender).catch(() => {});
    return false;
  }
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
      if (panel.fileMode) {
        result.diagnostic =
          "Choose Use connected drafts to leave file exchange.";
      } else if (!(await active(panel))) {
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
  if (message.type === "snapshot") {
    if (panel.waiting?.id === message.operationId)
      panel.waiting.finish(message);
    return;
  }
  if (message.type === "disarm") return disarm(panel);
  if (message.type === "refresh-existing-ticket")
    return changeBinding(panel.windowId, () => refresh(panel));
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
      await cancelCreation(binding);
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
    if (![...panels].some((other) => other.windowId === panel.windowId))
      void stored(markerKey(panel.windowId))
        .then((binding) =>
          binding?.existingTicket || binding?.creationList
            ? undefined
            : cancelCreation(binding),
        )
        .catch(() => {});
    if (!panels.size && nativeEnabled) closeNative();
  });
});

async function forgetTab(tabId, windowId, retainFixture = false, creationURL) {
  for (const panel of panels) {
    if (panel.armed?.binding.tabId === tabId) disarm(panel);
  }
  const creation = await stored(creationKey(tabId));
  if (
    creation &&
    (!creationCurrent(creation) ||
      (creationURL !== creationListURL &&
        !isCreatedPath(existingTicketId(profile, creationURL))))
  )
    await storage.remove(creationKey(tabId));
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

function resumeFixture(tabId, windowId) {
  return changeBinding(windowId, async () => {
    const binding = await stored(markerKey(windowId));
    if (binding?.tabId !== tabId || binding.documentId) return;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab?.status === "complete" && tab.active)
      await captureTab(tabId, windowId, true);
  });
}

chrome.tabs.onRemoved.addListener((tabId, info) => {
  void changeBinding(info.windowId, () =>
    forgetTab(tabId, info.windowId),
  ).catch(() => {});
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  const fixture =
    fixtureReconnect &&
    (change.url ?? tab.pendingUrl ?? tab.url) === profile.url;
  if (change.status === "loading" || (change.url && !fixture)) {
    void changeBinding(tab.windowId, () =>
      forgetTab(
        tabId,
        tab.windowId,
        fixture,
        change.url ?? tab.pendingUrl ?? tab.url,
      ),
    ).catch(() => {});
  } else if (fixture && change.status === "complete") {
    void resumeFixture(tabId, tab.windowId).catch(() => {});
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
  if (profile.existingTicketPath) {
    void stored(markerKey(windowId))
      .then((binding) => {
        if (!binding?.existingTicket && !binding?.creationList) return;
        return Promise.all(
          [...panels]
            .filter((panel) => panel.windowId === windowId)
            .map(refresh),
        );
      })
      .catch(() => {});
  }
  if (fixtureReconnect) void resumeFixture(tabId, windowId).catch(() => {});
});
