// Runs in the extension's isolated world. Never return page strings or attribute values.
export function inspectStructure(origin, mode, token) {
  if (location.origin !== origin || window !== top) return null;
  const slot = "__vfStructureObserver";
  if (mode === "cancel") {
    if (globalThis[slot]?.token === token) globalThis[slot].stop();
    return null;
  }
  if (globalThis[slot]) return null;
  const controls =
    "input:not([type=hidden]):not([type=password]),textarea,select,button,[role=combobox],[role=button],[contenteditable=true]";
  const visible = (e) =>
    e.getClientRects().length > 0 &&
    getComputedStyle(e).visibility === "visible" &&
    !e.closest("[hidden],[aria-hidden=true]");
  const pick = (s, root = document) =>
    Array.from(root.querySelectorAll(s)).filter(visible);
  const kind = (e) =>
    e.matches("[role=combobox]")
      ? "combo"
      : e.matches("button,[role=button]")
        ? "button"
        : e.matches("select")
          ? "select"
          : e.matches("textarea,[contenteditable=true]")
            ? "multiline"
            : e.matches("[type=checkbox],[type=radio]")
              ? "choice"
              : "input";
  function snapshot() {
    if (document.getElementsByTagName("*").length > 20000) return { truncated: true };
    const fields = pick(controls);
    const tables = pick("table,[role=grid],[role=table]");
    const groups = new Map();
    for (const group of pick("fieldset,[role=group],form,.ant-form-item")) {
      const shape = pick(controls, group).slice(0, 80).map(kind).join(",");
      if (shape) groups.set(shape, (groups.get(shape) || 0) + 1);
    }
    const options = pick("[role=listbox],.ant-select-dropdown");
    return {
      truncated:
        fields.length > 80 ||
        tables.length > 12 ||
        groups.size > 30 ||
        options.length > 12,
      ...(mode !== "table" &&
        mode !== "repeated" && {
          fields: fields.slice(0, 80).map((e) => ({
            kind: kind(e),
            label: e.labels?.length
              ? "label"
              : e.hasAttribute("aria-labelledby")
                ? "labelledby"
                : e.hasAttribute("aria-label")
                  ? "aria"
                  : e.closest(".ant-form-item")
                    ? "container"
                    : "unknown",
            required: e.matches(":required,[aria-required=true]"),
            disabled: e.matches(":disabled,[aria-disabled=true]"),
            readOnly: e.matches("[readonly],[aria-readonly=true]"),
            linkedPopup:
              !!e.getAttribute("aria-controls") &&
              !!document.getElementById(e.getAttribute("aria-controls")),
          })),
        }),
      ...(mode !== "dropdown" && {
        tables: tables
          .slice(0, 12)
          .map((t) => ({
            headers: pick("th,[role=columnheader]", t).length,
            rows: pick("tr,[role=row]", t).length,
          })),
        repeated: [...groups]
          .slice(0, 30)
          .filter(([, count]) => count > 1)
          .map(([shape, count]) => ({ shape, count })),
      }),
      popups: options
        .slice(0, 12)
        .map((e) => ({
          options: pick("[role=option],.ant-select-item-option", e).length,
          virtualized: !!e.querySelector(".rc-virtual-list"),
        })),
      dialogs: pick("dialog,[role=dialog],.ant-modal").length,
      notices: pick("[role=alert],[role=status],.ant-message").length,
    };
  }
  if (!["interaction", "workflow", "dropdown"].includes(mode))
    return snapshot();
  return new Promise((resolve) => {
    const events = [],
      start = location.href;
    let changes = 0,
      settle,
      finished = false;
    const handlers = new AbortController();
    function finish(reason) {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      clearTimeout(settle);
      observer.disconnect();
      handlers.abort();
      delete globalThis[slot];
      resolve(
        reason === "cancel" || location.origin !== origin
          ? null
          : {
              ...snapshot(),
              events,
              changes,
              reason,
              pathChanged: start !== location.href,
            },
      );
    }
    const observer = new MutationObserver(() => {
      changes = Math.min(999, changes + 1);
    });
    const limit = setTimeout(
      () => finish("timeout"),
      mode === "workflow" ? 30000 : 15000,
    );
    globalThis[slot] = { token, stop: () => finish("cancel") };
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-expanded", "disabled", "hidden"],
    });
    for (const type of [
      "click",
      "change",
      "input",
      "focusin",
      "focusout",
      "submit",
    ]) {
      document.addEventListener(
        type,
        (e) => {
          if (
            !e.isTrusted ||
            !(e.target instanceof Element) ||
            e.target.matches("[type=password]")
          )
            return;
          const control = e.target.closest(controls);
          const action =
            type +
            "-" +
            (control
              ? kind(control)
              : e.target.closest("a")
                ? "link"
                : "other");
          if (events.at(-1) !== action) events.push(action);
          if (events.length >= 40) finish("limit");
          else if (
            mode !== "workflow" &&
            ["click", "input", "change"].includes(type) &&
            !settle
          )
            settle = setTimeout(() => finish("observed"), 650);
        },
        { capture: true, passive: true, signal: handlers.signal },
      );
    }
    window.addEventListener("pagehide", () => finish("navigation"), {
      signal: handlers.signal,
    });
  });
}

export function installDiscovery(root, url) {
  const origin = new URL(url).origin;
  const key = "discovery.v1." + origin;
  function add(tag, text) {
    const e = document.createElement(tag);
    e.textContent = text;
    root.append(e);
    return e;
  }
  const mode = add("select", "");
  mode.setAttribute("aria-label", "Discovery mode");
  for (const [value, label] of Object.entries({
    view: "Scan current view",
    interaction: "Observe next interaction",
    dropdown: "Inspect a dropdown",
    repeated: "Inspect a repeated form",
    table: "Inspect a table",
    workflow: "Observe a workflow",
  }))
    mode.add(new Option(label, value));
  const run = add("button", "Start"),
    cancel = add("button", "Cancel"),
    save = add("button", "Export session"),
    clear = add("button", "Clear session");
  const hint = add(
    "p",
    "Use on an authorized tab only. No field values are exported.",
  );
  hint.setAttribute("role", "status");
  const preview = add("pre", "");
  preview.style.maxHeight = "18rem";
  preview.style.overflow = "auto";
  let active;
  cancel.hidden = true;
  const read = async () => (await chrome.storage.session.get(key))[key] ?? [];
  function show(captures) {
    preview.textContent = JSON.stringify(
      { schema: "veraflow.discovery/1", captures },
      null,
      2,
    );
    save.disabled = clear.disabled = !captures.length;
  }
  read()
    .then(show)
    .catch(() => (hint.textContent = "Session unavailable."));
  function inject(job, action) {
    return chrome.scripting.executeScript({
      target: { tabId: job.id, frameIds: [0] },
      func: inspectStructure,
      args: [origin, action, job.token],
    });
  }
  function stop() {
    if (active) {
      active.cancelled = true;
      void inject(active, "cancel").catch(() => {});
      hint.textContent = "Observation canceled.";
    }
  }
  cancel.onclick = stop;
  window.addEventListener("pagehide", stop);
  run.onclick = async () => {
    run.disabled = mode.disabled = clear.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.url || new URL(tab.url).origin !== origin) throw Error();
      const job = (active = { id: tab.id, token: crypto.randomUUID() });
      cancel.hidden = false;
      hint.textContent =
        mode.value === "workflow"
          ? "Observing for 30 seconds."
          : "Inspecting… For an interaction or dropdown, act within 15 seconds.";
      const [frame] = await inject(job, mode.value);
      if (job.cancelled) return;
      if (frame?.frameId !== 0 || !frame.result) throw Error();
      const captures = await read();
      captures.push({ mode: mode.value, structure: frame.result });
      const recent = captures.slice(-24);
      await chrome.storage.session.set({ [key]: recent });
      show(recent);
      hint.textContent =
        "Saved in this Chrome session. " +
        recent.length +
        " of 24 captures retained.";
    } catch {
      hint.textContent =
        "Select the authorized tab with the toolbar icon. Restart after document changes.";
    } finally {
      active = null;
      cancel.hidden = true;
      run.disabled = mode.disabled = clear.disabled = false;
    }
  };
  clear.onclick = async () => {
    await chrome.storage.session.remove(key);
    show([]);
    hint.textContent = "Session cleared.";
  };
  save.onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([preview.textContent], { type: "application/json" }),
    );
    link.download = "veraflow-discovery.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
