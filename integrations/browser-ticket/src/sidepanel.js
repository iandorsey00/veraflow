import { installDiscovery } from "./discovery.js";
import {
  isNativeTransportFailure,
  nativeEnabled,
  nativeRequired,
} from "./native-link.js";
import profile, { choiceKeys, fitsProfile, textKeys } from "./profile.js";
import { routeRule, withRoutingDefaults } from "./routing.js";
import {
  multilineTicketKeys,
  ticketBindingCurrent,
  validateTicketDraft,
} from "ticket-contract";
import {
  loadDraft,
  saveObservation,
  saveExistingTicketReadback,
} from "./file-transfer.js";

const byId = (id) => document.getElementById(id);
const auth = byId("auth");
const fields = byId("fields");
const draftFile = byId("draft");
let connected = false;
let armed = false;
let draft;
let observation;
let busy;
let port;
let connectedDraft = false;
let fileMode = false;
let nativeState = "";
let pairing = false;
let pairingFeedback = "";
let checkingNative = false;
let existingTicket = false;
let existingReadback;
let lookupConfirmation;
if (nativeEnabled) {
  byId("native-connection").hidden = false;
  byId("file-fallback").append(byId("file-draft-controls"), byId("save"));
  byId("file-fallback").hidden = false;
}

const statusMessages = {
  ready_to_apply: "Apply to Ticket is ready inside the test ticket.",
  ticket_dialog_not_identified:
    "A single matching ticket detail could not be identified. Reopen the test ticket or check Diagnostics.",
  draft_profile_mismatch:
    "The draft is expired or contains a field or option outside this test profile.",
  preview_blocked:
    "The form check blocked Apply. Open Diagnostics for field statuses.",
  partial_stop_inspect_ticket:
    "Apply stopped. Review the ticket and the field results in Diagnostics.",
  sales_model_observed: "Sales Model observed.",
  sales_model_not_observed_before_timeout:
    "The model did not appear before timeout. Inspect the ticket. Read existing model checks again without changing fields.",
  readback_blocked:
    "Readback requires the exact serial already present in the ticket.",
  serial_readback_mismatch:
    "The ticket serial changed during readback. Inspect the ticket.",
  interrupted_inspect_ticket:
    "The operation was interrupted. Inspect the ticket before continuing.",
  live_panel_required: "Authorize the current draft in the open side panel.",
  control_not_authorized: "Reconnect the active ticket using the toolbar icon.",
  native_readback_fallback:
    "Sales Model observed. Reconnect VeraFlow or save a readback file.",
  native_claim_rejected:
    "This Chrome draft was withdrawn or is no longer available.",
  readback_only:
    "Inspect the ticket, then use Read existing model to check it.",
  tab_changed:
    "The active tab changed. Return to the selected ticket tab to resume.",
};
const showStatus = (code) => {
  byId("status").textContent =
    statusMessages[code] ?? "Inspect the ticket and check Diagnostics.";
};
function send(message) {
  try {
    if (!port) return false;
    port.postMessage(message);
    return true;
  } catch {
    showStatus("control_not_authorized");
    return false;
  }
}
function showResult(report, value, returned = false) {
  observation = value;
  byId("observed").hidden = !observation;
  byId("model").textContent = observation?.salesModel ?? "";
  byId("report").textContent = report ? JSON.stringify(report, null, 2) : "";
  byId("observed-help").textContent = returned
    ? "Sent to VeraFlow for Mac. Confirm it in the original case."
    : "Compare the model with the ticket, then import the readback into the original VeraFlow case to confirm it.";
}
function showExistingTicket(result) {
  showLookupConfirmation();
  existingTicket = Boolean(result);
  const snapshot = result?.snapshot;
  existingReadback = snapshot;
  byId("existing-save").hidden = !snapshot;
  byId("existing-save").disabled = false;
  byId("existing-ticket").hidden = !existingTicket;
  byId("existing-title").textContent = result?.list
    ? "Verify new ticket"
    : snapshot?.creation
      ? "New ticket verified"
      : "Existing ticket";
  byId("existing-refresh").textContent = result?.list
    ? "Verify list match"
    : "Refresh ticket";
  byId("existing-summary").hidden = !snapshot;
  byId("existing-message").textContent = snapshot
    ? result.needsReview
      ? "The ticket changed since your review. Check these details before saving."
      : snapshot.creation
        ? "Success notice, exact list result and ticket detail verified. Save the readback and choose Link Ticket in the original VeraFlow case."
        : "Read from the selected fictional ticket."
    : existingTicket
      ? (result.message ??
        "Couldn’t verify the ticket details. Check the ticket and refresh.")
      : "";
  byId("existing-number").textContent = snapshot?.ticketNumber ?? "";
  byId("existing-path-id").textContent = snapshot?.pathId ?? "";
  byId("existing-status").textContent = snapshot?.status ?? "";
  byId("existing-assignee").textContent = snapshot?.assignee ?? "";
  byId("existing-empty").hidden = snapshot?.details.length !== 0;
  const table = byId("existing-products");
  table.hidden = !snapshot?.details.length;
  const rows = (snapshot?.details ?? []).map(
    ({ serial, salesModel, status }) => {
      const row = document.createElement("tr");
      for (const value of [serial, salesModel ?? "Unavailable", status])
        row.insertCell().textContent = value;
      return row;
    },
  );
  table.tBodies[0].replaceChildren(...rows);
}
function showLookupConfirmation(confirmation) {
  lookupConfirmation = confirmation;
  byId("confirm-ticket-lookup").hidden = !confirmation;
}
function updateControls() {
  draftFile.disabled = !connected || !!busy;
  byId("case").hidden = existingTicket || !draft;
  byId("native-connection").hidden = !nativeEnabled;
  byId("file-fallback").hidden = existingTicket || !nativeEnabled;
  byId("file-draft-controls").hidden = existingTicket;
  byId("observed").hidden = existingTicket || !observation;
  byId("status").hidden = existingTicket;
  byId("scan").disabled = !connected || !!busy;
  byId("clear").disabled = !!busy;
  byId("clear").hidden = nativeEnabled && !fileMode;
  auth.disabled = !connected || !draft || connectedDraft;
  byId("file-authorization").hidden = connectedDraft;
  byId("native-use").hidden = !nativeEnabled || !fileMode || existingTicket;
  byId("read").disabled = !armed || !!busy || !(connectedDraft || auth.checked);
  byId("save").hidden = !observation;
  for (const input of fields.querySelectorAll("input,textarea,select"))
    input.disabled = !!busy || connectedDraft;
}
function chooseDraft(value) {
  draft = value && {
    ...value,
    fields: withRoutingDefaults(profile, value.fields),
  };
  fields.replaceChildren();
  byId("serial").textContent = draft?.binding.serial ?? "";
  if (!draft) return;
  const rule = routeRule(profile, draft.fields.country);
  for (const key of [...textKeys, ...choiceKeys]) {
    if (
      !Object.hasOwn(draft.fields, key) &&
      !(rule?.state === "select" && key === "customerState")
    )
      continue;
    const choices =
      key === "assignee" && rule?.assignment === "select"
        ? (rule.assignees ?? [rule.assignee])
        : profile.options[key];
    const input = document.createElement(
      choices ? "select" : multilineTicketKeys.has(key) ? "textarea" : "input",
    );
    input.id = `draft-${key}`;
    if (choices) {
      if (key === "customerState") input.add(new Option("Choose a state", ""));
      for (const value of choices) input.add(new Option(value, value));
    } else if (input.tagName === "INPUT") {
      input.type = "text";
      input.maxLength = 500;
    } else {
      input.rows = 3;
      input.maxLength = 8000;
    }
    input.value = draft.fields[key] ?? "";
    const label = document.createElement("label");
    label.htmlFor = input.id;
    label.textContent = profile.labels[key];
    fields.append(label, input);
  }
}
function currentFields() {
  const values = {};
  for (const key of [...textKeys, ...choiceKeys]) {
    const input = byId(`draft-${key}`);
    if (input?.value.trim()) values[key] = input.value;
  }
  return values;
}
function currentDraft() {
  if (!draft) throw Error("invalidTicketExchange");
  const fields = withRoutingDefaults(profile, currentFields());
  const candidate = validateTicketDraft({ ...draft, fields });
  if (!fitsProfile(candidate) || !ticketBindingCurrent(candidate.binding))
    throw Error("invalidTicketExchange");
  return candidate;
}

draftFile.addEventListener("change", async () => {
  const file = draftFile.files[0];
  draftFile.value = "";
  if (!file) return;
  try {
    const loaded = await loadDraft(file);
    if (!fitsProfile(loaded) || !ticketBindingCurrent(loaded.binding))
      throw Error("invalidTicketExchange");
    auth.checked = false;
    armed = false;
    connectedDraft = false;
    fileMode = true;
    send({ type: "disarm" });
    chooseDraft(loaded);
    showResult();
    send({ type: "draft", draft: loaded });
    byId("status").textContent = "Draft imported. Review and authorize it.";
    updateControls();
  } catch {
    showStatus("draft_profile_mismatch");
  }
});

fields.addEventListener("input", (event) => {
  showResult();
  try {
    if (event.target.id === "draft-country" && profile.routing) {
      const values = currentFields();
      const rule = routeRule(profile, values.country);
      if (rule?.state === "disabled") delete values.customerState;
      if (
        rule?.assignment === "automatic" ||
        !(rule?.assignees ?? [rule?.assignee]).includes(values.assignee)
      )
        delete values.assignee;
      chooseDraft({ ...draft, fields: values });
      byId("draft-country")?.focus();
    }
    send({ type: "draft", draft: currentDraft() });
  } catch {
    showStatus("draft_profile_mismatch");
  }
});
auth.addEventListener("change", () => {
  if (!auth.checked) {
    armed = false;
    send({ type: "disarm" });
    byId("status").textContent = "Authorization cleared.";
  } else {
    try {
      send({ type: "arm", draft: currentDraft() });
    } catch {
      auth.checked = false;
      showStatus("draft_profile_mismatch");
    }
  }
  updateControls();
});
byId("read").onclick = () => send({ type: "readback" });
byId("existing-refresh").onclick = () =>
  send({ type: "refresh-existing-ticket" });
byId("confirm-ticket-lookup").onclick = (event) => {
  if (!event.isTrusted) return;
  if (
    lookupConfirmation &&
    send({ type: "confirm-ticket-lookup", ...lookupConfirmation })
  )
    showLookupConfirmation();
};
byId("existing-save").onclick = () => {
  if (
    existingReadback &&
    send({
      type: "export-existing-ticket",
      observationId: existingReadback.observationId,
    })
  )
    byId("existing-save").disabled = true;
};
byId("scan").onclick = () => send({ type: "scan" });
byId("clear").onclick = () => {
  auth.checked = false;
  armed = false;
  chooseDraft();
  showResult();
  send({ type: "clear" });
  updateControls();
};
byId("save").onclick = async () => {
  if (!observation) return;
  try {
    if (await saveObservation(observation))
      byId("status").textContent = "Readback export requested.";
  } catch {
    byId("status").textContent = "The readback file could not be saved.";
  }
};

const pairingMessages = {
  pending: "Pairing with VeraFlow for Mac…",
  paired: "Paired with VeraFlow for Mac.",
  invalid_format: "Enter the 12-character code shown in VeraFlow.",
  invalid_pairing_code:
    "VeraFlow rejected the code. Get or refresh the pairing code in VeraFlow for Mac, then try again.",
  native_permission_required:
    "Chrome needs Native Messaging permission. Click Pair again and allow the connection.",
  native_host_missing:
    "Chrome couldn’t find the VeraFlow host. Start the acceptance launcher and use the Chrome window it opens.",
  native_host_forbidden:
    "Chrome blocked the VeraFlow host. Use the Chrome window and unpacked extension from the same acceptance bundle.",
  native_host_launch_failed:
    "Chrome found the VeraFlow helper but couldn’t start it. Run the bridge check from the acceptance folder.",
  native_host_exited:
    "The VeraFlow helper exited before replying. Run the bridge check from the acceptance folder.",
  native_host_io:
    "Chrome started the helper, but communication failed. See the Chrome error below.",
  native_host_timeout:
    "The VeraFlow helper didn’t reply in time. Run the bridge check from the acceptance folder.",
  native_broker_unreachable:
    "The VeraFlow helper is running but can’t reach the local broker. Open the fixture case and run the bridge check.",
  desktop_unavailable:
    "Chrome couldn’t complete the connection to VeraFlow. See the Chrome error below.",
  native_api_unavailable:
    "Chrome hasn’t made Native Messaging available to the extension. Reload the extension in chrome://extensions and try again.",
  native_pair_in_progress:
    "A pairing attempt is already running in another VeraFlow panel.",
  native_probe_reachable: "Chrome reached VeraFlow through the signed helper.",
  panel_disconnected:
    "The extension disconnected. Reopen it from the fictional ticket tab, then try again.",
  pairing_unavailable:
    "Pairing couldn’t be saved. Refresh the pairing code in VeraFlow for Mac, then try again.",
};

function updatePairing() {
  const feedback = byId("native-pair-feedback");
  feedback.textContent = pairingMessages[pairingFeedback] ?? "";
  feedback.hidden = !feedback.textContent;
  byId("native-pair").disabled = pairing || checkingNative;
  byId("native-probe").hidden = !nativeEnabled;
  byId("native-probe").disabled = pairing || checkingNative || !port;
  byId("native-code").readOnly = pairing;
  byId("native-pairing").hidden = !(
    pairing ||
    (pairingFeedback && pairingFeedback !== "paired") ||
    (nativeState === "pairing_required" && pairingFeedback !== "paired")
  );
}

function showNativeDiagnostic(text = "") {
  const detail = byId("native-diagnostic");
  detail.textContent = text;
  detail.hidden = !text;
}

byId("native-code").addEventListener("input", () => {
  pairingFeedback = "";
  updatePairing();
});

function finishPairing(status) {
  pairing = false;
  pairingFeedback = Object.hasOwn(pairingMessages, status)
    ? status
    : "pairing_unavailable";
  if (status === "paired") {
    byId("native-code").value = "";
    if (fileMode) {
      fileMode = false;
      auth.checked = false;
      armed = false;
      chooseDraft();
      showResult();
    }
  }
  updatePairing();
}

byId("native-pair").onclick = async () => {
  if (pairing || checkingNative) return;
  showNativeDiagnostic();
  const input = byId("native-code");
  const code = input.value.trim().toLowerCase();
  if (!/^[a-f0-9]{12}$/u.test(code)) {
    finishPairing("invalid_format");
    return;
  }
  const pairingPort = port;
  if (!pairingPort) {
    finishPairing("panel_disconnected");
    return;
  }
  pairing = true;
  pairingFeedback = "pending";
  updatePairing();
  try {
    const granted =
      nativeRequired ||
      (await chrome.permissions.request({
        permissions: ["nativeMessaging"],
      }));
    if (port !== pairingPort) return;
    if (!granted) finishPairing("native_permission_required");
    else if (!send({ type: "native-pair", code }))
      finishPairing("panel_disconnected");
  } catch {
    if (port === pairingPort) finishPairing("native_permission_required");
  }
};
byId("native-probe").onclick = () => {
  if (pairing || checkingNative) return;
  checkingNative = send({ type: "native-probe" });
  showNativeDiagnostic(
    checkingNative
      ? "Checking the connection from Chrome…"
      : pairingMessages.panel_disconnected,
  );
  updatePairing();
};
byId("native-use").onclick = () => {
  fileMode = false;
  connectedDraft = false;
  auth.checked = false;
  armed = false;
  chooseDraft();
  showResult();
  send({ type: "native-use" });
  updateControls();
};

function nativeStatus(status) {
  if (nativeState === status) return;
  nativeState = status;
  const labels = {
    pairing_required: "Pair with VeraFlow for Mac using its pairing code.",
    paired: "Paired with VeraFlow for Mac.",
    bind_ticket_tab:
      "VeraFlow is paired. Select the fictional ticket tab and click its VeraFlow toolbar icon to connect it.",
    native_file_mode:
      "Choose Use connected drafts to receive the case from VeraFlow.",
    native_other_ticket:
      "Another ticket window was selected. Click the VeraFlow toolbar icon in this ticket to select it.",
    lookup_idle:
      "Connected to VeraFlow for Mac. Start Link Ticket or Synchronize Ticket in the case.",
    lookup_available: "VeraFlow for Mac is checking this ticket.",
    connected: "Connected to VeraFlow for Mac.",
    draft_available: "Reviewed draft received from VeraFlow for Mac.",
    desktop_unavailable:
      "Open the VeraFlow for Mac preview to resume the connection.",
    pairing_unavailable: "VeraFlow could not save this pairing.",
  };
  byId("native-status").textContent =
    labels[status] ??
    pairingMessages[status] ??
    "Check the VeraFlow for Mac connection.";
  if (status !== "lookup_available") showLookupConfirmation();
  if (pairingFeedback === "paired" && status === "pairing_required")
    pairingFeedback = "";
  updatePairing();
  if (
    connectedDraft &&
    (isNativeTransportFailure(status) ||
      [
        "pairing_required",
        "wrong_target",
        "bind_ticket_tab",
        "native_file_mode",
        "native_other_ticket",
      ].includes(status))
  ) {
    armed = false;
    byId("status").textContent = "";
  }
}

function onMessage(message) {
  switch (message.type) {
    case "state":
      showExistingTicket(message.existingTicket);
      connected = message.connected;
      connectedDraft = false;
      auth.checked = false;
      armed = false;
      chooseDraft(message.data?.draft);
      showResult(message.data?.report, message.data?.observation);
      if (message.data?.report) showStatus(message.data.report.status);
      else byId("status").textContent = "";
      byId("connection").textContent = existingTicket
        ? "Viewing the selected fictional ticket."
        : connected
          ? profile.kind === "fixture"
            ? "Connected to the fictional ticket fixture."
            : "Connected to the approved test ticket."
          : "Open the configured test ticket and click the extension toolbar icon in that tab.";
      break;
    case "lookup-state":
      byId("existing-message").textContent = message.message;
      showLookupConfirmation(message.confirmation);
      showNativeDiagnostic();
      break;
    case "status":
      armed = message.armed === true;
      if (!armed) auth.checked = false;
      showStatus(message.status);
      break;
    case "export-existing-ticket":
      if (existingReadback?.observationId !== message.snapshot.observationId)
        break;
      // The worker just re-read the same selected document. Download through
      // a local blob because the original transient gesture may have expired.
      saveExistingTicketReadback(message.snapshot);
      byId("existing-message").textContent = "Readback download requested.";
      break;
    case "snapshot-request": {
      let current;
      try {
        current = currentDraft();
      } catch {
        showStatus("draft_profile_mismatch");
      }
      const authorized =
        connected &&
        armed &&
        !busy &&
        (connectedDraft || (auth.checked && !!current));
      if (authorized) {
        busy = message.operationId;
        showResult();
        byId("status").textContent = "Checking the current ticket and draft…";
      }
      send({
        type: "snapshot",
        operationId: message.operationId,
        authorized,
        draft: current,
      });
      break;
    }
    case "result":
      showResult(message.report, message.observation, message.returned);
      break;
    case "finished":
      if (busy === message.operationId) busy = undefined;
      if (connectedDraft) armed = false;
      showStatus(message.status);
      break;
    case "native-state":
      nativeStatus(message.status);
      break;
    case "native-pair-result":
      if (pairing) {
        finishPairing(message.status);
        showNativeDiagnostic(message.diagnostic);
      }
      break;
    case "native-probe-result":
      checkingNative = false;
      showNativeDiagnostic(
        [pairingMessages[message.status], message.diagnostic]
          .filter(Boolean)
          .join(" ") || pairingMessages.desktop_unavailable,
      );
      updatePairing();
      break;
    case "native-draft":
      if (existingTicket) break;
      connected = true;
      connectedDraft = true;
      auth.checked = false;
      chooseDraft(message.draft);
      byId("connection").textContent =
        "Connected to the fictional ticket fixture.";
      break;
    case "scan":
      byId("report").textContent = JSON.stringify(message.report, null, 2);
      break;
  }
  updateControls();
}

async function connect() {
  const window = await chrome.windows.getCurrent();
  port = chrome.runtime.connect({ name: "veraflow-ticket-panel" });
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener(() => {
    port = undefined;
    showExistingTicket();
    if (pairing) finishPairing("panel_disconnected");
    if (checkingNative) {
      checkingNative = false;
      showNativeDiagnostic(pairingMessages.panel_disconnected);
    }
    nativeStatus("");
    updatePairing();
    busy = undefined;
    connected = false;
    armed = false;
    auth.checked = false;
    updateControls();
    showStatus("control_not_authorized");
    setTimeout(() => void connect().catch(() => {}), 500);
  });
  send({ type: "connect", windowId: window.id });
}
void connect().catch(() => showStatus("control_not_authorized"));
if (byId("discovery")) installDiscovery(byId("discovery"), profile.url);
