/* This entire function is injected into the active tab's main frame on explicit request.
   It only inspects DOM structure; it never obtains form values, dispatches events,
   clicks controls, fetches resources, or exports DOM text/attributes. */
export function scanTicketForm(profile) {
  "use strict";
  const version = "0.1.0";
  const schema = "veraflow.ticket-form-field-inventory/1";
  const definitions = Object.entries(profile.labels).map(([key, label]) => ({
    key,
    label,
    section: profile.inventory?.[key]?.section ?? "form",
    expectedRequired: !!profile.inventory?.[key]?.required,
  }));
  function normal(s) {
    // Text is compared to the fixed allowlist in memory only; unrecognized strings never leave this function.
    if (typeof s !== "string" || s.length > 120) return "";
    return s
      .replace(/^[\s*＊]+/u, "")
      .replace(/[\s*＊:：]+$/u, "")
      .replace(/\s+/gu, " ")
      .trim()
      .toLowerCase();
  }
  const known = new Map(definitions.map((d) => [normal(d.label), d]));
  const byKey = new Map(definitions.map((d) => [d.key, d]));
  const exactTitle = normal(profile.dialogTitle);
  const base = {
    schema,
    detectorVersion: version,
    mode: "authorized_readonly_scan",
    fixtureOnly: profile.kind === "fixture",
    userInitiated: true,
    mainFrameOnly: true,
    automationAuthorized: false,
    fieldBindingsConfirmed: false,
    rawValuesIncluded: false,
    selectorsIncluded: false,
    freeTextIncluded: false,
    urlIncluded: false,
    networkAccessByScanner: false,
    pageActionsPerformed: false,
  };
  const fail = (code) => ({
    ...base,
    status: code,
    scanScope: "none",
    fields: [],
  });
  function rendered(el) {
    if (!el || !(el instanceof Element) || !el.isConnected) return false;
    for (let p = el; p && p instanceof Element; p = p.parentElement) {
      if (p.hidden || p.getAttribute("aria-hidden") === "true") return false;
      const s = getComputedStyle(p);
      if (
        s.display === "none" ||
        s.visibility === "hidden" ||
        s.visibility === "collapse" ||
        s.opacity === "0"
      )
        return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function inViewport(el) {
    const r = el.getBoundingClientRect();
    let left = Math.max(0, r.left),
      top = Math.max(0, r.top),
      right = Math.min(innerWidth, r.right),
      bottom = Math.min(innerHeight, r.bottom);
    for (
      let p = el.parentElement;
      p && p !== document.body;
      p = p.parentElement
    ) {
      const s = getComputedStyle(p),
        b = p.getBoundingClientRect();
      if (/hidden|clip|scroll|auto/.test(s.overflowX)) {
        left = Math.max(left, b.left);
        right = Math.min(right, b.right);
      }
      if (/hidden|clip|scroll|auto/.test(s.overflowY)) {
        top = Math.max(top, b.top);
        bottom = Math.min(bottom, b.bottom);
      }
    }
    return right > left && bottom > top;
  }
  function direct(el) {
    let text = "";
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || "";
        if (text.length > 120) return "";
      }
    }
    return normal(text);
  }
  function smallText(el) {
    if (
      el.closest("option,[role=option],[role=listbox],[contenteditable=true]")
    )
      return "";
    const s = direct(el);
    if (s && (known.has(s) || s === exactTitle)) return s;
    // Only short, leaf-like label/heading content, never input values, and no raw text exported.
    if (
      el.children.length <= 3 &&
      !el.querySelector("input,textarea,select,[contenteditable=true]")
    ) {
      return normal(el.textContent);
    }
    return "";
  }
  const titleSelector =
    "h1,h2,h3,h4,h5,h6,[role=heading],label,span,div,p,strong";
  const scopeLabels = profile.identity;
  function anchorsFor(root) {
    const result = [];
    const all = root.querySelectorAll(
      "label,legend,span,div,p,strong,dt,th,[role=heading]",
    );
    if (all.length > 12000) return result;
    for (const el of all) {
      if (!rendered(el)) continue;
      const def = known.get(smallText(el));
      if (def) result.push({ el, def });
    }
    // Collapse duplicate nested text anchors with the same label, preferring native label.
    return result.filter(
      (a) =>
        !result.some(
          (b) =>
            a !== b &&
            a.def.key === b.def.key &&
            ((a.el.contains(b.el) && a.el.tagName !== "LABEL") ||
              (b.el.contains(a.el) && b.el.tagName === "LABEL")),
        ),
    );
  }
  function hasExpectedLabels(root) {
    const keys = new Set(anchorsFor(root).map((a) => a.def.key));
    return scopeLabels.every((k) => keys.has(k));
  }
  let root = null,
    scope = "";
  const semantic = [
    ...document.querySelectorAll("dialog,[role=dialog],[aria-modal=true]"),
  ]
    .filter(rendered)
    .filter((el) =>
      [...el.querySelectorAll(titleSelector)].some(
        (n) => rendered(n) && smallText(n) === exactTitle,
      ),
    );
  // Nested semantic dialog wrappers should be counted only once.
  const inner = semantic.filter(
    (a) => !semantic.some((b) => a !== b && a.contains(b)),
  );
  if (inner.length > 1) return fail("ambiguous_dialog");
  if (inner.length === 1) {
    root = inner[0];
    scope = "semantic_dialog";
  } else {
    const titles = [...document.querySelectorAll(titleSelector)].filter(
      (n) => rendered(n) && smallText(n) === exactTitle,
    );
    const leaves = titles.filter(
      (a) => !titles.some((b) => a !== b && a.contains(b)),
    );
    if (leaves.length !== 1)
      return fail(
        leaves.length ? "ambiguous_title" : "ticket_dialog_not_found",
      );
    // Non-semantic dialogs are accepted only at the smallest bounded ancestor containing the expected form labels.
    for (
      let p = leaves[0].parentElement, depth = 0;
      p && p !== document.body && p !== document.documentElement && depth < 14;
      p = p.parentElement, depth++
    ) {
      if (hasExpectedLabels(p)) {
        root = p;
        scope = "title_and_known_labels";
        break;
      }
    }
  }
  if (!root) return fail("ticket_dialog_not_found");
  const anchors = anchorsFor(root);
  if (!scopeLabels.every((k) => anchors.some((a) => a.def.key === k)))
    return fail("expected_labels_missing");
  const candidatesSelector =
    "input:not([type=hidden]),textarea,select,[role=combobox],[role=textbox],[role=checkbox],[role=radio],[role=spinbutton],[contenteditable=true],[aria-haspopup=listbox]";
  const raw = [...root.querySelectorAll(candidatesSelector)].filter((el) => {
    if (!rendered(el)) return false;
    const type = el.tagName === "INPUT" ? el.type : "";
    return ![
      "hidden",
      "password",
      "submit",
      "reset",
      "button",
      "image",
    ].includes(type);
  });
  // Collapse wrappers (e.g. a combobox with an inner textbox) into a single logical control.
  const controls = raw.filter(
    (el) =>
      !raw.some(
        (other) =>
          other !== el &&
          other.contains(el) &&
          (other.getAttribute("role") === "combobox" ||
            other.getAttribute("aria-haspopup") === "listbox"),
      ),
  );
  const anchorKeys = (els) => new Set(els.map((x) => x.def.key));
  function fromText(s) {
    const d = known.get(normal(s));
    return d ? d.key : null;
  }
  function unique(a) {
    return [...new Set(a.filter(Boolean))];
  }
  function safeAttrLabels(el) {
    const v = [];
    const aria = fromText(el.getAttribute("aria-label"));
    if (aria) v.push(aria);
    const ids = el.getAttribute("aria-labelledby");
    if (ids && ids.length <= 1024)
      for (const id of ids.trim().split(/\s+/u)) {
        const ref = document.getElementById(id);
        if (ref && root.contains(ref)) v.push(fromText(smallText(ref)));
      }
    if (el.labels)
      for (const label of el.labels)
        if (root.contains(label)) v.push(fromText(smallText(label)));
    return unique(v);
  }
  function placeholders(el) {
    const p = normal(el.getAttribute("placeholder"));
    const matches = [];
    for (const def of definitions) {
      const n = normal(def.label);
      if (
        [
          n,
          "enter " + n,
          "select " + n,
          "select a " + n,
          "select the " + n,
        ].includes(p)
      )
        matches.push(def.key);
    }
    // "Select a state" occurs for both state and shipping state, so it is NOT a unique mapping.
    if (p === "select a state") matches.push("shippingState");
    return unique(matches);
  }
  function locate(el) {
    const inputs = [el, ...el.querySelectorAll("input,textarea,select")];
    const accessible = unique(inputs.flatMap(safeAttrLabels));
    if (accessible.length === 1)
      return { keys: accessible, method: "accessible_label" };
    if (accessible.length > 1)
      return { keys: accessible, method: "conflicting_accessible_labels" };
    // Find the smallest ancestor containing one logical control and a known field label.
    for (
      let p = el, depth = 0;
      p && p !== root && depth < 7;
      p = p.parentElement, depth++
    ) {
      const inside = controls.filter((c) => p.contains(c));
      if (inside.length > 1) break;
      const labels = [...anchorKeys(anchors.filter((a) => p.contains(a.el)))];
      if (labels.length === 1) return { keys: labels, method: "local_label" };
      if (labels.length > 1)
        return { keys: labels, method: "conflicting_local_labels" };
    }
    const ph = unique(inputs.flatMap(placeholders));
    if (ph.length === 1) return { keys: ph, method: "known_placeholder" };
    if (ph.length > 1) return { keys: ph, method: "ambiguous_placeholder" };
    return { keys: [], method: "unassociated" };
  }
  const allowedTags = new Set([
    "INPUT",
    "TEXTAREA",
    "SELECT",
    "DIV",
    "SPAN",
    "BUTTON",
  ]);
  const allowedTypes = new Set([
    "text",
    "email",
    "tel",
    "number",
    "date",
    "datetime-local",
    "time",
    "month",
    "week",
    "search",
    "url",
    "checkbox",
    "radio",
    "file",
    "range",
    "color",
  ]);
  const allowedRoles = new Set([
    "combobox",
    "textbox",
    "checkbox",
    "radio",
    "spinbutton",
    "button",
    "listbox",
  ]);
  function controlMeta(el, method) {
    const inputs = [el, ...el.querySelectorAll("input,textarea,select")];
    const input = inputs.find((x) =>
      ["INPUT", "TEXTAREA", "SELECT"].includes(x.tagName),
    );
    const roles = inputs
      .map((x) => x.getAttribute("role"))
      .filter((x) => allowedRoles.has(x));
    // Deliberately do not read .value, checked, selected option, option text or file list.
    const role = roles.includes("combobox") ? "combobox" : roles[0] || null;
    const tag = allowedTags.has(el.tagName)
      ? el.tagName.toLowerCase()
      : "other";
    const inputType =
      input && input.tagName === "INPUT" && allowedTypes.has(input.type)
        ? input.type
        : null;
    const disabled = inputs.some(
      (x) => x.disabled === true || x.getAttribute("aria-disabled") === "true",
    );
    const readOnly = inputs.some(
      (x) => x.readOnly === true || x.getAttribute("aria-readonly") === "true",
    );
    const required = inputs.some(
      (x) => x.required === true || x.getAttribute("aria-required") === "true",
    );
    const native = input && input.tagName === "SELECT";
    return {
      association: method,
      tag,
      inputType,
      role,
      kind: native
        ? "native_select"
        : role === "combobox" || el.getAttribute("aria-haspopup") === "listbox"
          ? "custom_dropdown"
          : inputType === "file"
            ? "file_input"
            : input && input.tagName === "TEXTAREA"
              ? "textarea"
              : inputType === "date"
                ? "date_input"
                : input
                  ? "input"
                  : "other",
      disabled,
      readOnly,
      requiredAttribute: required,
      inViewport: inViewport(el),
    };
  }
  const association = controls.map((el) => ({ el, ...locate(el) }));
  const fields = definitions.map((def) => {
    const present = anchors.filter((a) => a.def.key === def.key);
    const matches = association.filter(
      (a) => a.keys.length === 1 && a.keys[0] === def.key,
    );
    const conflicts = association.filter(
      (a) => a.keys.length > 1 && a.keys.includes(def.key),
    ).length;
    const requiredMarker = present.some((a) => {
      const s = a.el.textContent || "";
      return (
        /^\s*[*＊]/u.test(s) ||
        /[*＊]\s*$/u.test(s) ||
        a.el.getAttribute("aria-required") === "true" ||
        (a.el.tagName === "LABEL" && a.el.classList.contains("required"))
      );
    });
    return {
      fieldKey: def.key,
      section: def.section,
      expectedRequired: def.expectedRequired,
      labelHints: present.length,
      requiredMarkerObserved: requiredMarker,
      matchedControls: matches.length,
      ambiguousControls: conflicts,
      controls: matches.map((a, i) => ({
        occurrence: i + 1,
        ...controlMeta(a.el, a.method),
      })),
      bindingStatus: conflicts
        ? "ambiguous"
        : matches.length
          ? "candidate"
          : present.length
            ? "label_only"
            : "not_found",
    };
  });
  const count = association.filter((a) => a.keys.length === 1).length;
  // No URLs, selectors, runtime identifiers, customer values, option strings, or extracted text.
  return {
    ...base,
    status: "ok",
    scanScope: scope,
    knownFieldCount: fields.length,
    renderedControlCount: controls.length,
    viewportControlCount: controls.filter(inViewport).length,
    associatedControlCount: count,
    ambiguousControls: association.filter((a) => a.keys.length > 1).length,
    unassociatedControls: association.filter((a) => a.keys.length === 0).length,
    repeatedDetailFields: fields.filter(
      (f) => f.section === "detail" && f.matchedControls > 1,
    ).length,
    fields,
  };
}
