import { labels, norm, visible, sleep } from "./page-scope.js";

/* Self-contained for chrome.scripting.executeScript. No fetch, storage, submission,
   navigation, selector or option export. The host site may react to input events. */
export async function operateTicketText(req, root, canContinue) {
  "use strict";
  const schema = "veraflow.ticket-text-autofill-pilot/1";
  const PLAN = "__veraflow_ticket_text_pilot_plan_020";
  const map = req.profile.labels;
  const allowed = req.textKeys;
  const multiline = new Set(req.multilineKeys);
  const base = {
    schema,
    version: "0.2.0",
    phase: req?.phase === "apply" ? "apply" : "preview",
    submitted: false,
    networkRequestsByPilot: false,
    valuesIncluded: false,
  };
  const fail = (status, fields = []) => ({ ...base, status, fields });
  if (!canContinue()) return fail("scope_not_authorized");
  const input = req.record;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !allowed.includes(k))
  )
    return fail("invalid_record");
  const data = allowed
    .filter((key) => Object.hasOwn(input, key))
    .map((key) => ({ k: key, label: map[key], value: input[key] }));
  if (
    !data.length ||
    data.some(
      (x) =>
        typeof x.value !== "string" ||
        !x.value.trim() ||
        x.value.length > (multiline.has(x.k) ? 8000 : 500) ||
        /\0/u.test(x.value) ||
        (!multiline.has(x.k) && /[\r\n]/u.test(x.value)),
    )
  )
    return fail("invalid_record");
  const controls = [...root.querySelectorAll("input,textarea")].filter(visible);
  function applicable(el, key) {
    if (
      !visible(el) ||
      el.matches(":disabled") ||
      el.readOnly ||
      el.closest(
        "[aria-disabled=true],[aria-readonly=true],[inert],[role=combobox],[contenteditable=true]",
      )
    )
      return false;
    if (
      el.getAttribute("aria-disabled") === "true" ||
      el.getAttribute("aria-readonly") === "true"
    )
      return false;
    if (multiline.has(key)) return el.tagName === "TEXTAREA";
    return el.tagName === "INPUT" && ["text", "email", "tel"].includes(el.type);
  }
  const candidates = data.map((row) => {
    const matches = controls.filter((el) =>
      labels(el, root).includes(norm(row.label)),
    );
    const el = matches.length === 1 ? matches[0] : null;
    const status = !el
      ? matches.length
        ? "ambiguous"
        : "missing"
      : !applicable(el, row.k)
        ? "ineligible"
        : el.value === row.value
          ? "already_matches"
          : el.value !== ""
            ? "nonempty_conflict"
            : el.maxLength >= 0 && row.value.length > el.maxLength
              ? "too_long"
              : "ready";
    return { ...row, el, status };
  });
  const summarize = (row, status = row.status) => ({ fieldKey: row.k, status });
  const fields = candidates.map((r) => summarize(r));
  const canApply = candidates.every((r) =>
    ["ready", "already_matches"].includes(r.status),
  );
  if (req.phase === "preview") {
    delete globalThis[PLAN];
    if (!canApply) return fail("preview_blocked", fields);
    globalThis[PLAN] = {
      token: req.token,
      target: req.target,
      url: req.expectedUrl,
      root,
      expires: Date.now() + 120000,
      rows: candidates.map(({ k, value, el, status }) => ({
        k,
        value,
        el,
        status,
      })),
    };
    return {
      ...base,
      status: "preview_ready",
      fields,
      plannedChanges: fields.filter((f) => f.status === "ready").length,
    };
  }
  const saved = globalThis[PLAN];
  delete globalThis[PLAN];
  if (
    !saved ||
    saved.token !== req.token ||
    saved.target !== req.target ||
    saved.url !== req.expectedUrl ||
    saved.root !== root ||
    saved.expires < Date.now()
  )
    return fail("preview_missing_or_expired");
  if (
    !canApply ||
    saved.rows.length !== candidates.length ||
    !candidates.every((r, i) => {
      const old = saved.rows[i];
      return (
        old.k === r.k &&
        old.value === r.value &&
        old.el === r.el &&
        old.status === r.status
      );
    })
  )
    return fail("form_changed_since_preview", fields);
  const results = [];
  let stop = false;
  for (const row of candidates) {
    if (stop) {
      results.push(summarize(row, "not_attempted"));
      continue;
    }
    const el = row.el;
    const sameScope =
      canContinue() &&
      root.isConnected &&
      root.contains(el) &&
      location.href === req.expectedUrl;
    if (
      !sameScope ||
      !applicable(el, row.k) ||
      [...root.querySelectorAll("input,textarea")].filter(
        (node) => visible(node) && labels(node, root).includes(norm(row.label)),
      ).length !== 1 ||
      !labels(el, root).includes(norm(row.label))
    ) {
      results.push(summarize(row, "changed_before_write"));
      stop = true;
      continue;
    }
    if (row.status === "already_matches") {
      if (el.value === row.value)
        results.push(summarize(row, "already_matches"));
      else {
        results.push(summarize(row, "changed_before_write"));
        stop = true;
      }
      continue;
    }
    if (el.value !== "") {
      results.push(summarize(row, "changed_before_write"));
      stop = true;
      continue;
    }
    try {
      const proto =
        el.tagName === "TEXTAREA"
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, row.value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      if (!canContinue() || !applicable(el, row.k) || el.value !== row.value) {
        results.push(summarize(row, "write_uncertain"));
        stop = true;
        continue;
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
      // Do not focus, blur, press Enter, click, navigate or submit.
      await sleep(80);
      if (!el.isConnected || el.value !== row.value) {
        results.push(summarize(row, "readback_mismatch"));
        stop = true;
      } else results.push(summarize(row, "filled_and_verified"));
    } catch (_) {
      results.push(summarize(row, "write_uncertain"));
      stop = true;
    }
  }
  await sleep(250);
  for (let i = 0; i < results.length; i++) {
    if (
      ["already_matches", "filled_and_verified"].includes(results[i].status)
    ) {
      const row = candidates[i];
      if (
        !canContinue() ||
        !row.el.isConnected ||
        !root.contains(row.el) ||
        row.el.value !== row.value
      ) {
        results[i].status = "final_readback_mismatch";
        stop = true;
      }
    }
  }
  return {
    ...base,
    status: stop ? "review_required" : "fill_verified",
    fields: results,
    verified: results.filter((x) =>
      ["already_matches", "filled_and_verified"].includes(x.status),
    ).length,
  };
}
