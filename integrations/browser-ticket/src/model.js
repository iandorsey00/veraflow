import { labels, norm, visible, sleep } from "./page-scope.js";

/* Explicit test pilot. Only the existing site performs its lookup. No network
   calls, no independent lookup, no submission, no storage or navigation. */
export async function operateTicketModel(req, root, canContinue) {
  "use strict";
  const schema = "veraflow.ticket-model-readback-pilot/1",
    PLAN = "__veraflow_ticket_model_pilot_plan_047";
  const delayMs = req?.profile?.serialBlurDelayMs ?? 500;
  if (![500, 1000, 1500, 2000, 3000, 5000].includes(delayMs))
    throw Error("invalid_serial_delay");
  const phase = ["preview", "apply", "readback"].includes(req?.phase)
    ? req.phase
    : "preview";
  const base = {
    schema,
    version: "0.4.7",
    phase,
    focusCycleEnabled: false,
    focusCycleMaxDepartures: 0,
    focusStrategy: "live_draft_then_trusted_in_page_apply_single_departure",
    focusDelayMs: delayMs,
    testTarget:
      req?.target === "fixture"
        ? "fixture"
        : req?.target === "approved_test"
          ? "approved_test"
          : "unknown",
    submitted: false,
    networkRequestsByPilot: false,
    rawValuesIncludedInReport: false,
    modelSource: "ticketing_system",
    authoritativeLookupCompletionConfirmed: false,
  };
  // The localSalesModel is a separately displayed, local-only output; never
  // copied to the diagnostic report.
  const reply = (status, extra = {}, localSalesModel = null) => ({
    report: { ...base, status, ...extra },
    localSalesModel,
  });
  if (!canContinue()) return reply("scope_not_authorized");
  const serial = req.serial;
  if (
    typeof serial !== "string" ||
    !serial.trim() ||
    serial.length > 128 ||
    serial !== serial.trim() ||
    /[\x00-\x1f\x7f]/u.test(serial)
  )
    return reply("invalid_serial");
  function locate(label) {
    const list = [...root.querySelectorAll("input,textarea")].filter(
      (el) =>
        visible(el) &&
        !el.closest('[role="combobox"],[contenteditable=true]') &&
        labels(el, root).includes(norm(label)),
    );
    if (list.length !== 1)
      return { error: list.length ? "ambiguous_control" : "missing_control" };
    const el = list[0];
    if (el.tagName !== "INPUT" || el.type !== "text")
      return { error: "unsupported_control_type" };
    return { el };
  }
  const scopeValid = () =>
    canContinue() &&
    root.isConnected &&
    visible(root) &&
    location.href === req.expectedUrl;
  function fields() {
    if (!scopeValid()) return { error: "scope_changed" };
    const sn = locate(req.profile.labels.serialNumber),
      model = locate(req.profile.labels.salesModel);
    if (!sn.el) return { error: "serial_" + sn.error };
    if (!model.el) return { error: "sales_model_" + model.error };
    return { sn: sn.el, model: model.el };
  }
  function writable(el) {
    return (
      !!el &&
      visible(el) &&
      !el.matches(":disabled") &&
      !el.readOnly &&
      !el.closest('[aria-disabled="true"],[aria-readonly="true"],[inert]') &&
      el.getAttribute("aria-disabled") !== "true" &&
      el.getAttribute("aria-readonly") !== "true"
    );
  }
  function canFocus(el) {
    return (
      !!el &&
      visible(el) &&
      !el.matches(":disabled") &&
      !el.closest('[aria-disabled="true"],[inert]') &&
      el.getAttribute("aria-disabled") !== "true"
    );
  }
  function focusDestination(f) {
    // A read-only model input may still receive focus; never change its value.
    if (canFocus(f.model)) return { el: f.model, label: "salesModel" };
    const customer = locate(req.profile.labels.customerName);
    if (canFocus(customer.el))
      return { el: customer.el, label: "customerName" };
    return null;
  }
  function modelAvailable(v) {
    return (
      typeof v === "string" &&
      v.trim().length > 0 &&
      v.length <= 500 &&
      !/[\x00-\x1f\x7f]/u.test(v) &&
      !/^[-–—?\s]+$|^(?:n\/?a|unknown|null|undefined|not found)$/iu.test(
        v.trim(),
      )
    );
  }
  function inspect(f) {
    const state = {
      serialState:
        f.sn.value === ""
          ? "blank"
          : f.sn.value === serial
            ? "matches"
            : "conflict",
      modelState:
        f.model.value === ""
          ? "blank"
          : modelAvailable(f.model.value)
            ? "present"
            : "unavailable_marker",
      serialWritable: writable(f.sn),
      salesModelReadOnly:
        f.model.readOnly === true || f.model.disabled === true,
      focusDestination: focusDestination(f)?.label || null,
    };
    return state;
  }
  const live = fields();
  if (live.error) return reply(live.error);
  const state = inspect(live);
  const stage = () => {
    if (state.serialState === "conflict") return "serial_conflict";
    if (state.serialState === "matches") {
      if (state.modelState === "blank") {
        if (!state.serialWritable) return "serial_not_writable";
        if (!state.focusDestination) return "no_safe_focus_destination";
        return "ready_to_transfer_existing_serial";
      }
      return "ready_to_read_existing_serial";
    }
    if (state.modelState !== "blank")
      return "existing_model_without_matching_serial";
    if (!state.serialWritable) return "serial_not_writable";
    if (!state.focusDestination) return "no_safe_focus_destination";
    if (live.sn.maxLength >= 0 && serial.length > live.sn.maxLength)
      return "serial_too_long";
    return "ready_to_enter_serial";
  };
  if (phase === "preview") {
    delete globalThis[PLAN];
    const status = stage();
    if (!status.startsWith("ready_"))
      return reply("preview_blocked", { reason: status, ...state });
    globalThis[PLAN] = {
      token: req.token,
      target: req.target,
      url: req.expectedUrl,
      root,
      serial,
      delayMs,
      expires: Date.now() + 120000,
      sn: live.sn,
      model: live.model,
      state: JSON.stringify(state),
      modelValue: live.model.value,
    };
    return reply("preview_ready", { next: status, ...state });
  }
  async function awaitModel(
    serialWritten,
    focus = { focusTransferred: false, focusDestination: null },
  ) {
    const now = Date.now(),
      deadline = now + 12000;
    let observed = null,
      firstSeen = 0,
      samples = 0;
    while (Date.now() <= deadline) {
      const f = fields();
      if (f.error || f.sn !== live.sn || f.model !== live.model)
        return reply("readback_interrupted", {
          reason: f.error ?? "controls_changed",
          serialWritten,
          ...focus,
        });
      if (f.sn.value !== serial)
        return reply("serial_readback_mismatch", { serialWritten, ...focus });
      const v = f.model.value;
      if (modelAvailable(v)) {
        if (v !== observed) {
          observed = v;
          firstSeen = Date.now();
          samples = 1;
        } else samples++;
        // A stable visible value is evidence of a model being present, but is
        // not proof of an undocumented lookup-completion signal.
        if (samples >= 3 && Date.now() - firstSeen >= 750) {
          return reply(
            "sales_model_observed",
            {
              serialWritten,
              ...focus,
              serialMatched: true,
              salesModelPresent: true,
              stableForMs: Date.now() - firstSeen,
              elapsedMs: Date.now() - now,
              operatorConfirmationRequired: true,
            },
            v.trim(),
          );
        }
      } else {
        observed = null;
        samples = 0;
      }
      await sleep(150);
    }
    return reply("sales_model_not_observed_before_timeout", {
      serialWritten,
      ...focus,
      serialMatched: true,
      salesModelPresent: false,
      elapsedMs: Date.now() - now,
      operatorConfirmationRequired: true,
    });
  }
  if (phase === "readback") {
    if (state.serialState !== "matches")
      return reply("readback_blocked", {
        reason: "serial_must_match",
        ...state,
      });
    return awaitModel(false);
  }
  const saved = globalThis[PLAN];
  delete globalThis[PLAN];
  if (
    !saved ||
    saved.token !== req.token ||
    saved.target !== req.target ||
    saved.url !== req.expectedUrl ||
    saved.root !== root ||
    saved.serial !== serial ||
    saved.delayMs !== delayMs ||
    saved.expires < Date.now()
  )
    return reply("preview_missing_or_expired");
  if (
    saved.sn !== live.sn ||
    saved.model !== live.model ||
    saved.modelValue !== live.model.value ||
    saved.state !== JSON.stringify(state) ||
    !stage().startsWith("ready_")
  )
    return reply("form_changed_since_preview", state);
  if (req.trustedPageApply !== true)
    return reply("trusted_page_apply_required");
  if (state.serialState === "matches" && state.modelState !== "blank")
    return awaitModel(false, { trustedApplyClick: true, focusDepartures: 0 });
  // Worker passes this authorization only after a genuine click in the
  // extension-controlled page button and a fresh response from the live panel.
  const start = Date.now(),
    documentFocusedAtStart = document.hasFocus();
  let written = false,
    departures = 0,
    transferred = false,
    destinationLabel = null,
    destNode = null,
    pageFocusConfirmed = false,
    applyShown = true,
    trustedApplyClick = true;
  const snNode = live.sn,
    timeline = [];
  const counts = {
    serialFocus: 0,
    serialBlur: 0,
    serialInput: 0,
    serialChange: 0,
    destinationFocus: 0,
    destinationBlur: 0,
    trustedSerialBlur: 0,
  };
  function log(e) {
    const side =
      e.target === snNode
        ? "serial"
        : e.target === destNode
          ? "destination"
          : null;
    if (!side) return;
    const k = side + e.type[0].toUpperCase() + e.type.slice(1);
    if (!Object.hasOwn(counts, k)) return;
    counts[k]++;
    if (k === "serialBlur" && e.isTrusted) counts.trustedSerialBlur++;
    if (timeline.length < 24)
      timeline.push({
        event: k,
        elapsedMs: Date.now() - start,
        trusted: e.isTrusted,
      });
  }
  for (const type of ["focus", "blur", "input", "change"])
    root.addEventListener(type, log, true);
  const diag = () => ({
    serialWritten: written,
    focusDepartures: departures,
    focusTransferred: transferred,
    focusDestination: destinationLabel,
    documentFocusedAtStart,
    documentFocusedAtEnd: document.hasFocus(),
    pageFocusConfirmedBeforeWrite: pageFocusConfirmed,
    inPageApplyControlShown: applyShown,
    trustedApplyClick,
    focusEvents: { ...counts },
    focusTimeline: [...timeline],
  });
  const stop = (status, extra = {}) => reply(status, { ...diag(), ...extra });
  try {
    if (!document.hasFocus()) return stop("page_focus_unconfirmed_after_apply");
    const focusedForm = fields();
    if (
      focusedForm.error ||
      focusedForm.sn !== snNode ||
      focusedForm.model !== live.model ||
      JSON.stringify(inspect(focusedForm)) !== saved.state
    )
      return stop("form_changed_before_serial_focus");
    snNode.focus({ preventScroll: true });
    if (!document.hasFocus() || document.activeElement !== snNode)
      return stop("serial_focus_unconfirmed");
    pageFocusConfirmed = true;
    // Focus on the exact intended input is now verified before any mutation.
    const f = fields();
    if (
      f.error ||
      f.sn !== snNode ||
      !writable(snNode) ||
      JSON.stringify(inspect(f)) !== saved.state ||
      !document.hasFocus() ||
      document.activeElement !== snNode
    )
      return stop("form_changed_before_write");
    if (state.serialState === "blank") {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set;
      setter.call(snNode, serial);
      written = true;
      snNode.dispatchEvent(new Event("input", { bubbles: true }));
      if (
        !canContinue() ||
        !writable(snNode) ||
        snNode.value !== serial ||
        document.activeElement !== snNode
      )
        return stop("serial_write_unconfirmed");
      snNode.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const departureAt = Date.now() + delayMs;
    while (true) {
      const replay = fields();
      if (replay.error || replay.sn !== snNode || replay.sn.value !== serial)
        return stop("serial_write_unconfirmed");
      if (!document.hasFocus() || document.activeElement !== snNode)
        return stop("serial_focus_changed_during_delay");
      if (Date.now() >= departureAt) break;
      await sleep(Math.min(100, Math.max(0, departureAt - Date.now())));
    }
    const replay = fields();
    if (
      replay.error ||
      replay.sn !== snNode ||
      replay.sn.value !== serial ||
      !document.hasFocus() ||
      document.activeElement !== snNode
    )
      return stop("serial_focus_changed_before_departure");
    const destination = focusDestination(replay);
    if (!destination) return stop("focus_destination_unavailable");
    destNode = destination.el;
    destinationLabel = destination.label;
    destNode.focus({ preventScroll: true });
    departures = counts.serialBlur;
    transferred = document.activeElement === destNode && destNode !== snNode;
    if (!transferred) return stop("focus_transfer_unconfirmed");
    // Wait only; no more focus changes or writes.
    const result = await awaitModel(written, diag());
    return { ...result, report: { ...result.report, ...diag() } };
  } catch (_) {
    return stop("single_departure_uncertain");
  } finally {
    for (const type of ["focus", "blur", "input", "change"])
      root.removeEventListener(type, log, true);
  }
}
