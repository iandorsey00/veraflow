import { labels, norm, visible, sleep } from "./page-scope.js";
import { routeKeys, routeRule, validRoutingFields } from "./routing.js";

/* Explicit, test-only pilot. No network requests, no global keyboard shortcuts, no Submit.
   A site may react to selection events or save drafts. The fixture is the first test. */
export async function operateTicketDropdowns(req, root, canContinue) {
  "use strict";
  const schema = "veraflow.ticket-dropdown-pilot/1",
    PLAN = "__veraflow_ticket_dropdown_plan_032";
  const modes = req.profile.modes;
  const fields = req.choiceKeys
    .filter((key) => Object.hasOwn(req.profile.options, key))
    .map((key) => ({
      key,
      label: req.profile.labels[key],
      options: req.profile.options[key],
    }));
  const phase = req?.phase === "apply" ? "apply" : "preview";
  const base = {
    schema,
    version: "0.3.2",
    phase,
    submitted: false,
    networkRequestsByPilot: false,
    rawValuesIncluded: false,
  };
  const fail = (status, fields = []) => ({ ...base, status, fields });
  if (!canContinue()) return fail("scope_not_authorized");
  const record = req.record;
  if (
    !record ||
    typeof record !== "object" ||
    Array.isArray(record) ||
    Object.keys(record).some((key) => !fields.some((f) => f.key === key)) ||
    !Object.keys(record).length ||
    fields.some(
      (f) => Object.hasOwn(record, f.key) && !f.options.includes(record[f.key]),
    )
  )
    return fail("invalid_record");
  if (!validRoutingFields(req.profile, record, true))
    return fail("invalid_routing");
  const routing = routeRule(req.profile, record.country);
  if (
    Object.hasOwn(record, "serviceMode") &&
    (!Object.hasOwn(record, "serviceType") ||
      !modes[record.serviceType]?.includes(record.serviceMode))
  )
    return fail("invalid_dependent_mode");
  if (
    Object.hasOwn(record, "serviceType") &&
    !Object.hasOwn(record, "serviceMode")
  )
    return fail("service_mode_required");
  const text = (element) => norm(element?.textContent);
  const exact = (field, value) =>
    routing && routeKeys.includes(field.key)
      ? typeof value === "string"
        ? value.replace(/\s+/gu, " ").trim()
        : ""
      : norm(value);
  const parentOf = (field) =>
    routing &&
    (field.key === "country"
      ? "region"
      : ["customerState", "assignee"].includes(field.key)
        ? "country"
        : null);
  function locate(field) {
    const candidates = [...root.querySelectorAll('[role="combobox"],select')]
      .filter(visible)
      .filter((el) => labels(el, root).includes(norm(field.label)));
    // A role on a wrapper and its input is safely treated as a single widget only
    // if the wrapper contains the matching input.
    const list = candidates.filter(
      (a) => !candidates.some((b) => a !== b && a.contains(b)),
    );
    return list.length === 1
      ? { el: list[0] }
      : { error: list.length ? "ambiguous_control" : "missing_control" };
  }
  function linkedList(el) {
    const ids = [el.getAttribute("aria-controls"), el.getAttribute("aria-owns")]
      .filter((v) => typeof v === "string" && v.length <= 1024)
      .flatMap((v) => v.trim().split(/\s+/u));
    const all = ids.map((id) =>
      document.querySelectorAll("#" + CSS.escape(id)),
    );
    if (all.some((matches) => matches.length > 1)) return null;
    const targets = [...new Set(all.flatMap((matches) => [...matches]))];
    const lists = targets.flatMap((t) =>
      t.getAttribute("role") === "listbox"
        ? [t]
        : [...t.querySelectorAll('[role="listbox"]')],
    );
    const unique = [...new Set(lists)];
    return unique.length === 1 ? unique[0] : null;
  }
  const LEGACY_PLACEHOLDER =
    ".ant-select-selection-placeholder,.rc-select-selection-placeholder";
  const MODERN_PLACEHOLDER = ".ant-select-placeholder,.rc-select-placeholder";
  const LEGACY_VALUE = ".ant-select-selection-item,.rc-select-selection-item";
  const MODERN_CONTENT = ".ant-select-content,.rc-select-content";
  const MODERN_VALUE =
    ".ant-select-content-value,.rc-select-content-value,.ant-select-item-content,.rc-select-item-content";
  function antBox(el) {
    return el.closest(".ant-select,.rc-select");
  }
  function visibleWithin(box, selector) {
    return [...box.querySelectorAll(selector)].filter(visible);
  }
  function modernSingle(box) {
    return (
      box.classList.contains("ant-select-single") ||
      box.classList.contains("rc-select-single")
    );
  }
  function disabled(el) {
    return (
      el.matches(":disabled") ||
      el.getAttribute("aria-disabled") === "true" ||
      !!el.closest(
        '[aria-disabled="true"],[aria-readonly="true"],[inert],.ant-select-disabled,.rc-select-disabled',
      )
    );
  }
  function readState(el, field) {
    if (!el) return { kind: "unknown" };
    const options = field.options,
      lookup = new Map(options.map((o) => [exact(field, o), o]));
    const readLabel = (node) => {
      const liveText = exact(field, node.textContent);
      const title = exact(field, node.getAttribute("title"));
      return routing && routeKeys.includes(field.key)
        ? lookup.get(liveText || title)
        : lookup.get(liveText) || lookup.get(title);
    };
    if (el.tagName === "SELECT") {
      if (el.selectedOptions.length !== 1) return { kind: "unknown" };
      const opt = el.selectedOptions[0];
      if (opt.value === "") return { kind: "blank" };
      const found = lookup.get(exact(field, opt.textContent));
      return found ? { kind: "selected", option: found } : { kind: "unknown" };
    }
    // Only explicitly supported selected-state markers. The combobox search
    // input's empty value is not evidence that selection is empty.
    const valueText = el.getAttribute("aria-valuetext");
    if (valueText !== null) {
      const k = exact(field, valueText);
      if (!k) return { kind: "blank" };
      const found = lookup.get(k);
      return found ? { kind: "selected", option: found } : { kind: "unknown" };
    }
    const box = antBox(el);
    if (box) {
      if (
        box.classList.contains("ant-select-multiple") ||
        box.classList.contains("rc-select-multiple")
      )
        return { kind: "unknown" };
      const legacy = visibleWithin(box, LEGACY_VALUE);
      const placeholders = visibleWithin(
        box,
        LEGACY_PLACEHOLDER + "," + MODERN_PLACEHOLDER,
      );
      const contents = visibleWithin(box, MODERN_CONTENT);
      // Older and newer Ant/RC layouts both have an explicit placeholder.
      // A visible selection and placeholder together are conflicting evidence.
      if (legacy.length > 1 || (legacy.length && placeholders.length))
        return { kind: "unknown" };
      if (legacy.length === 1) {
        const found = readLabel(legacy[0]);
        return found
          ? { kind: "selected", option: found }
          : { kind: "unknown" };
      }
      if (contents.length === 1 && modernSingle(box)) {
        const content = contents[0];
        const selected = visibleWithin(content, MODERN_VALUE);
        if (selected.length > 1 || (selected.length && placeholders.length))
          return { kind: "unknown" };
        if (selected.length === 1) {
          const found = readLabel(selected[0]);
          return found
            ? { kind: "selected", option: found }
            : { kind: "unknown" };
        }
        // A modern single-select may render its label directly in the unique
        // content container. Accept an exact known option, never arbitrary text.
        if (!placeholders.length) {
          const found = lookup.get(exact(field, content.textContent));
          if (found) return { kind: "selected", option: found };
        }
      }
      if (placeholders.length === 1) return { kind: "blank" };
      return { kind: "unknown" };
    }
    return { kind: "unknown" };
  }
  function modernUnmarkedEmpty(el) {
    const box = antBox(el);
    if (
      !box ||
      !modernSingle(box) ||
      box.classList.contains("ant-select-multiple") ||
      box.classList.contains("rc-select-multiple")
    )
      return false;
    if (
      visibleWithin(
        box,
        LEGACY_PLACEHOLDER +
          "," +
          MODERN_PLACEHOLDER +
          "," +
          LEGACY_VALUE +
          "," +
          MODERN_VALUE,
      ).length
    )
      return false;
    if (visibleWithin(box, ".ant-select-clear,.rc-select-clear").length)
      return false;
    const contents = visibleWithin(box, MODERN_CONTENT);
    if (contents.length !== 1) return false;
    const content = contents[0];
    const raw = content.textContent;
    return (
      typeof raw === "string" &&
      raw.length <= 120 &&
      raw.replace(/[\u200B\uFEFF]/gu, "").trim() === ""
    );
  }
  function verifiedChoice(key) {
    const field = fields.find((f) => f.key === key);
    if (!field) return false;
    const located = locate(field);
    if (!located.el) return false;
    const state = readState(located.el, field);
    return state.kind === "selected" && state.option === record[key];
  }
  const verifiedType = () => verifiedChoice("serviceType");
  function unmarkedModeEligible(el, field) {
    return (
      field.key === "serviceMode" &&
      modes[record.serviceType]?.length === 1 &&
      modes[record.serviceType][0] === record.serviceMode &&
      verifiedType() &&
      modernUnmarkedEmpty(el)
    );
  }
  function evidence(el) {
    const box = antBox(el),
      list = linkedList(el);
    return {
      adapter:
        el.tagName === "SELECT"
          ? "native_select"
          : box
            ? "ant_or_rc_select"
            : "aria_combobox",
      expanded: el.getAttribute("aria-expanded") === "true",
      hasLinkedList: !!list,
      explicitValueText: el.hasAttribute("aria-valuetext"),
      knownPlaceholder:
        !!box &&
        visibleWithin(box, LEGACY_PLACEHOLDER + "," + MODERN_PLACEHOLDER)
          .length > 0,
      legacyPlaceholderCount: box
        ? visibleWithin(box, LEGACY_PLACEHOLDER).length
        : 0,
      modernPlaceholderCount: box
        ? visibleWithin(box, MODERN_PLACEHOLDER).length
        : 0,
      legacyValueCount: box ? visibleWithin(box, LEGACY_VALUE).length : 0,
      modernContentCount: box ? visibleWithin(box, MODERN_CONTENT).length : 0,
      modernValueCount: box ? visibleWithin(box, MODERN_VALUE).length : 0,
      unmarkedEmptyContent: modernUnmarkedEmpty(el),
      singleSelectClass: !!box && modernSingle(box),
      inputReadOnly: el.readOnly === true,
      linkedListVisible: !!list && visible(list),
      linkedPopoverPresent:
        !!list && !!list.closest(".ant-select-dropdown,.rc-select-dropdown"),
    };
  }
  function inspect(field) {
    const { el, error } = locate(field);
    const parent = parentOf(field);
    if (!el)
      return {
        field,
        status:
          error === "missing_control" &&
          (parent ||
            (field.key === "serviceMode" &&
              Object.hasOwn(record, "serviceType")))
            ? "deferred_dependency"
            : error,
        el: null,
      };
    const state = readState(el, field),
      info = evidence(el);
    const selectedMarker =
      info.legacyValueCount ||
      info.modernValueCount ||
      (info.explicitValueText && el.getAttribute("aria-valuetext")?.trim());
    if (info.expanded && parent)
      return { field, el, status: "dropdown_already_open", info };
    if (field.check === "disabled") {
      const status =
        state.kind === "selected" ||
        (state.kind === "unknown" && selectedMarker)
          ? "nonempty_conflict"
          : disabled(el) && verifiedChoice(parent)
            ? "already_matches"
            : "deferred_dependency";
      return { field, el, status, info };
    }
    if (field.check === "automatic") {
      const status =
        state.kind === "selected"
          ? state.option === routing.assignee
            ? verifiedChoice(parent)
              ? "already_matches"
              : "deferred_dependency"
            : "nonempty_conflict"
          : selectedMarker
            ? "nonempty_conflict"
            : state.kind === "blank" || disabled(el)
              ? "deferred_dependency"
              : "selected_state_unknown";
      return { field, el, status, info };
    }
    if (state.kind === "selected" && state.option === record[field.key])
      return { field, el, status: "already_matches", info };
    if (state.kind === "selected")
      return { field, el, status: "nonempty_conflict", info };
    if (state.kind === "unknown") {
      if (el.getAttribute("aria-expanded") === "true")
        return { field, el, status: "dropdown_already_open", info };
      if (parent && disabled(el))
        return { field, el, status: "deferred_dependency", info };
      if (unmarkedModeEligible(el, field)) {
        return {
          field,
          el,
          status: disabled(el) ? "deferred_dependency" : "ready_unmarked_mode",
          info,
        };
      }
      return { field, el, status: "selected_state_unknown", info };
    }
    if (disabled(el))
      return {
        field,
        el,
        status:
          parent || field.key === "serviceMode"
            ? "deferred_dependency"
            : "disabled_control",
        info,
      };
    if (info.expanded)
      return { field, el, status: "dropdown_already_open", info };
    return { field, el, status: "ready", info };
  }
  const requested = fields.flatMap((f) => {
    if (Object.hasOwn(record, f.key)) return [f];
    if (f.key === "customerState" && routing?.state === "disabled")
      return [{ ...f, check: "disabled" }];
    if (f.key === "assignee" && routing?.assignment === "automatic")
      return [{ ...f, check: "automatic" }];
    return [];
  });
  const rows = requested.map(inspect);
  function summarize(row, status = row.status) {
    return {
      fieldKey: row.field.key,
      status,
      ...(row.info ? { structure: row.info } : {}),
    };
  }
  const safe = (row) =>
    [
      "ready",
      "ready_unmarked_mode",
      "already_matches",
      "deferred_dependency",
    ].includes(row.status) &&
    (row.status !== "deferred_dependency" ||
      parentOf(row.field) ||
      (row.field.key === "serviceMode" && record.serviceType !== undefined));
  if (phase === "preview") {
    delete globalThis[PLAN];
    if (!rows.every(safe))
      return fail(
        "preview_blocked",
        rows.map((r) => summarize(r)),
      );
    globalThis[PLAN] = {
      token: req.token,
      url: req.expectedUrl,
      target: req.target,
      root,
      expires: Date.now() + 120000,
      entries: rows.map((r) => ({
        key: r.field.key,
        el: r.el,
        status: r.status,
        value: record[r.field.key],
      })),
    };
    return {
      ...base,
      status: "preview_ready",
      fields: rows.map((r) => summarize(r)),
    };
  }
  const saved = globalThis[PLAN];
  delete globalThis[PLAN];
  if (
    !saved ||
    saved.token !== req.token ||
    saved.url !== req.expectedUrl ||
    saved.target !== req.target ||
    saved.root !== root ||
    saved.expires < Date.now()
  )
    return fail("preview_missing_or_expired");
  if (
    !rows.every(safe) ||
    saved.entries.length !== rows.length ||
    !rows.every((r, i) => {
      const old = saved.entries[i];
      return (
        old.el === r.el &&
        old.key === r.field.key &&
        old.status === r.status &&
        old.value === record[r.field.key]
      );
    })
  )
    return fail(
      "form_changed_since_preview",
      rows.map((r) => summarize(r)),
    );
  async function waitFor(fn, ms = 2000) {
    const end = Date.now() + ms;
    do {
      if (!canContinue()) return null;
      const result = fn();
      if (result) return result;
      await sleep(50);
    } while (Date.now() < end);
    return null;
  }
  function stableField(field) {
    let previous;
    let since = 0;
    return waitFor(() => {
      if (!verifiedChoice(parentOf(field))) {
        previous = undefined;
        return null;
      }
      const row = inspect(field);
      if (row.status === "nonempty_conflict") return row;
      if (!["ready", "already_matches"].includes(row.status)) {
        previous = undefined;
        return null;
      }
      if (
        !previous ||
        previous.el !== row.el ||
        previous.status !== row.status
      ) {
        previous = row;
        since = Date.now();
        return null;
      }
      return Date.now() - since >= 150 ? row : null;
    }, 2500);
  }
  function optionTargets(el, field, want) {
    const linked = linkedList(el);
    if (!linked) return [];
    // Standard ARIA listbox options; require an exact, visible, enabled option.
    const strict = routing && routeKeys.includes(field.key);
    const same = (node) => {
      const visibleLabel = exact(field, node.textContent);
      const accessible = exact(field, node.getAttribute("aria-label"));
      return strict
        ? (visibleLabel || accessible) === exact(field, want)
        : visibleLabel === exact(field, want) ||
            accessible === exact(field, want);
    };
    const enabled = (node) =>
      node.getAttribute("aria-disabled") !== "true" &&
      !node.disabled &&
      !node.closest(
        '.ant-select-item-option-disabled,.rc-select-item-option-disabled,[aria-disabled="true"]',
      );
    const a = [...linked.querySelectorAll('[role="option"]')].filter(
      (n) => visible(n) && same(n) && (strict || enabled(n)),
    );
    if (a.length) return strict && a.length === 1 && !enabled(a[0]) ? [] : a;
    // Some Ant/RC virtual listboxes use a hidden accessibility list; click only
    // a visible option in the popover that owns that exact linked list.
    const popover = linked.closest(".ant-select-dropdown,.rc-select-dropdown");
    if (!popover || !visible(popover)) return [];
    const b = [
      ...popover.querySelectorAll(
        ".ant-select-item-option,.rc-select-item-option",
      ),
    ].filter((n) => {
      const content =
        n.querySelector(
          ".ant-select-item-option-content,.rc-select-item-option-content",
        ) || n;
      return visible(n) && (strict || enabled(n)) && same(content);
    });
    return strict && b.length === 1 && !enabled(b[0]) ? [] : b;
  }
  function soleUnselectedOption(el, want) {
    const linked = linkedList(el);
    if (!linked) return false;
    const aria = [...linked.querySelectorAll('[role="option"]')];
    const popover = linked.closest(".ant-select-dropdown,.rc-select-dropdown");
    const visual = popover
      ? [
          ...popover.querySelectorAll(
            ".ant-select-item-option,.rc-select-item-option",
          ),
        ].filter(visible)
      : [];
    const groups = [aria, visual].filter((group) => group.length > 0);
    if (!groups.length) return false;
    return groups.every((group) => {
      if (group.length !== 1) return false;
      const opt = group[0],
        content =
          opt.querySelector(
            ".ant-select-item-option-content,.rc-select-item-option-content",
          ) || opt;
      const matches =
        text(content) === norm(want) ||
        norm(opt.getAttribute("aria-label")) === norm(want);
      const selected =
        opt.getAttribute("aria-selected") === "true" ||
        opt.classList.contains("ant-select-item-option-selected") ||
        opt.classList.contains("rc-select-item-option-selected");
      const unavailable =
        opt.getAttribute("aria-disabled") === "true" ||
        opt.classList.contains("ant-select-item-option-disabled") ||
        opt.classList.contains("rc-select-item-option-disabled");
      return matches && !selected && !unavailable;
    });
  }
  async function select(row) {
    const { el, field } = row,
      want = record[field.key];
    if (!canContinue() || locate(field).el !== el || disabled(el))
      return "scope_changed_before_selection";
    const parent = parentOf(field);
    if (parent && !verifiedChoice(parent)) return "routing_dependency_changed";
    const requireSole = row.status === "ready_unmarked_mode";
    if (requireSole && !unmarkedModeEligible(el, field))
      return "dependent_blank_state_changed";
    if (el.tagName === "SELECT") {
      const choices = [...el.options].filter(
        (o) =>
          ((routing && routeKeys.includes(field.key)) || !o.disabled) &&
          exact(field, o.textContent) === exact(field, want),
      );
      if (choices.length !== 1 || choices[0].disabled)
        return "exact_option_unavailable";
      el.selectedIndex = choices[0].index;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const box = antBox(el);
      const opener =
        box?.querySelector(".ant-select-selector,.rc-select-selector") ||
        box?.querySelector(MODERN_CONTENT) ||
        box ||
        el;
      if (!visible(opener) || disabled(el)) return "opener_unavailable";
      // Ant select commonly listens to mousedown on the selector. Standard ARIA
      // widgets may use click. Try click only if the first explicit opening attempt
      // did not open anything. Never click outside the associated widget/listbox.
      opener.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0 }),
      );
      let open = await waitFor(
        () => el.getAttribute("aria-expanded") === "true",
        350,
      );
      if (!open && canContinue() && locate(field).el === el) {
        opener.click();
        open = await waitFor(
          () => el.getAttribute("aria-expanded") === "true",
          1000,
        );
      }
      if (!open) return "could_not_open_dropdown";
      const shouldSearch =
        routing && req.profile.routing.searchable.includes(field.key);
      if (shouldSearch) {
        const linked = await waitFor(
          () => locate(field).el === el && linkedList(el),
          650,
        );
        if (
          el.tagName !== "INPUT" ||
          el.readOnly ||
          disabled(el) ||
          !visible(el) ||
          (el.value && el.value !== want) ||
          !linked ||
          linkedList(el) !== linked ||
          !canContinue() ||
          locate(field).el !== el ||
          (parent && !verifiedChoice(parent))
        )
          return "search_control_unavailable";
        const valueSetter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set;
        if (!valueSetter) return "search_control_unavailable";
        valueSetter.call(el, want);
        el.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            data: want,
            inputType: "insertText",
          }),
        );
      }
      let lastOption;
      let since = 0;
      const option = await waitFor(() => {
        const opts = optionTargets(el, field, want);
        if (
          opts.length !== 1 ||
          (requireSole && !soleUnselectedOption(el, want)) ||
          (shouldSearch && el.value !== want)
        ) {
          lastOption = undefined;
          return null;
        }
        if (!shouldSearch) return opts[0];
        if (lastOption !== opts[0]) {
          lastOption = opts[0];
          since = Date.now();
          return null;
        }
        return Date.now() - since >= 150 ? opts[0] : null;
      }, 1500);
      if (!option)
        return requireSole
          ? "sole_unselected_mode_not_confirmed"
          : "exact_linked_option_unavailable";
      if (
        !canContinue() ||
        locate(field).el !== el ||
        !root.isConnected ||
        !root.contains(el) ||
        location.href !== req.expectedUrl ||
        (parent && !verifiedChoice(parent)) ||
        (shouldSearch && el.value !== want) ||
        optionTargets(el, field, want).length !== 1 ||
        optionTargets(el, field, want)[0] !== option ||
        (requireSole && (!verifiedType() || !soleUnselectedOption(el, want)))
      )
        return "scope_changed_before_selection";
      const state = readState(el, field);
      if (
        disabled(el) ||
        (requireSole
          ? !unmarkedModeEligible(el, field)
          : state.kind !== "blank")
      )
        return "selected_state_changed_before_selection";
      option.click();
    }
    const verified = await waitFor(() => {
      const again = locate(field);
      if (!again.el) return null;
      const state = readState(again.el, field);
      return (
        state.kind === "selected" &&
        state.option === want &&
        again.el.getAttribute("aria-expanded") !== "true"
      );
    }, 2000);
    return verified
      ? "selected_and_verified"
      : "selection_readback_unconfirmed";
  }
  const result = [];
  let stopped = false;
  for (const original of rows) {
    if (stopped) {
      result.push(summarize(original, "not_attempted"));
      continue;
    }
    if (
      !canContinue() ||
      !root.isConnected ||
      location.href !== req.expectedUrl
    ) {
      result.push(summarize(original, "scope_changed"));
      stopped = true;
      continue;
    }
    // Re-resolve the dependent mode after the site's service type selection.
    let current = inspect(original.field);
    const routeParent = parentOf(original.field);
    const permittedDependentChange =
      original.field.key === "serviceMode" &&
      original.status !== "already_matches" &&
      verifiedType();
    if (routeParent) {
      const ready = await stableField(original.field);
      if (!ready) {
        result.push(
          summarize(inspect(original.field), "routing_dependency_unconfirmed"),
        );
        stopped = true;
        continue;
      }
      current = ready;
    } else if (
      permittedDependentChange &&
      [
        "deferred_dependency",
        "missing_control",
        "selected_state_unknown",
      ].includes(current.status)
    ) {
      const ready = await waitFor(() => {
        const r = inspect(original.field);
        return ["ready", "ready_unmarked_mode", "already_matches"].includes(
          r.status,
        )
          ? r
          : null;
      }, 2000);
      if (ready) current = ready;
    }
    if (
      !routeParent &&
      !permittedDependentChange &&
      (current.el !== original.el || current.status !== original.status)
    ) {
      result.push(summarize(current, "changed_before_selection"));
      stopped = true;
      continue;
    }
    if (current.status === "already_matches") {
      result.push(summarize(current));
      continue;
    }
    if (!["ready", "ready_unmarked_mode"].includes(current.status)) {
      result.push(
        summarize(current, "changed_before_selection_" + current.status),
      );
      stopped = true;
      continue;
    }
    let status;
    try {
      status = await select(current);
    } catch (_) {
      status = "selection_uncertain";
    }
    const latest = locate(current.field);
    if (latest.el) current = { ...current, info: evidence(latest.el) };
    result.push(summarize(current, status));
    if (status !== "selected_and_verified") stopped = true;
  }
  await sleep(150);
  for (const r of result)
    if (["already_matches", "selected_and_verified"].includes(r.status)) {
      const f = requested.find((f) => f.key === r.fieldKey);
      if (
        !canContinue() ||
        inspect(f).status !== "already_matches" ||
        (parentOf(f) && !verifiedChoice(parentOf(f)))
      ) {
        r.status = "final_readback_mismatch";
        stopped = true;
      }
    }
  return {
    ...base,
    status: stopped ? "review_required" : "dropdowns_verified",
    fields: result,
    verified: result.filter((f) =>
      ["already_matches", "selected_and_verified"].includes(f.status),
    ).length,
  };
}
