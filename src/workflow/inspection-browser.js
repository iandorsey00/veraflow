// This runs in the inspected document. There is no application callback or API
// credential in this world. Anything returned by the page is untrusted metadata.
function installInspection(token) {
  const known = new WeakMap();
  let groups = new Map();
  let selected = "";
  let counter = 0;
  let manual = false;
  let permitted = null;
  let outline;
  const clean = (text, max = 256) =>
    (text ?? "")
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
      .trim()
      .slice(0, max);
  const stable = (text) =>
    text.length <= 120 &&
    /^[\p{L}\p{N}][\p{L}\p{N} ._:-]*$/u.test(text) &&
    !/[a-f0-9]{24,}/i.test(text);
  const key = (element) => {
    let id = known.get(element);
    if (!id) {
      id = "control-" + ++counter;
      known.set(element, id);
    }
    return id;
  };
  const show = (element) =>
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible";
  // Label text excludes nested controls: a textarea's initial value is a
  // text node and a wrapped select's option text is not its accessible label.
  const labelText = (element) => {
    if (
      !element ||
      element.matches(
        "input, textarea, select, button, script, style, [contenteditable]",
      )
    )
      return "";
    const copy = element.cloneNode(true);
    copy
      .querySelectorAll(
        "input, textarea, select, button, script, style, [contenteditable], [hidden]",
      )
      .forEach((node) => node.remove());
    return copy.textContent ?? "";
  };
  const fieldLabel = (input) => {
    const associated = clean(
      Array.from(input.labels ?? [], (label) => labelText(label)).join(" "),
    );
    const referenced = (input.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => labelText(document.getElementById(id)))
      .join(" ");
    return {
      label:
        clean(referenced) ||
        clean(input.getAttribute("aria-label")) ||
        associated,
      associated,
    };
  };
  const metadata = (element) =>
    ["data-testid", "data-qa", "data-field", "data-cy"].flatMap((name) => {
      const value = element.getAttribute(name);
      return value && stable(value) ? [{ name, value }] : [];
    });
  const identitySelector = (element) =>
    stable(element.id) ? "#" + CSS.escape(element.id) : "";
  const unique = (selector, expected) => {
    const matching = Array.from(document.querySelectorAll(selector));
    return (
      matching.length === expected.length &&
      matching.every((element) => expected.includes(element))
    );
  };
  const sensitive = (input) =>
    ["hidden", "password", "file"].includes(input.type) ||
    /(?:^|\s)(?:cc-[\w-]+|current-password|new-password|one-time-code|webauthn)(?:\s|$)/i.test(
      input.autocomplete,
    ) ||
    /password|passcode|api.?key|access.?key|session.?id|credential|secret|card.?number|credit.?card|security.?code|密码|验证码|信用卡|银行卡|卡号|(?:^|[\W_])(?:cvv|cvc|otp|csrf|token)(?:$|[\W_])/i.test(
      [input.id, input.name, fieldLabel(input).label].join(" "),
    );
  function highlight(id, scroll = false) {
    selected = id;
    const group = groups.get(id);
    const element = group?.find(show);
    outline?.remove();
    if (!element) return;
    if (scroll) element.scrollIntoView({ block: "nearest", inline: "nearest" });
    const rect = element.getBoundingClientRect();
    outline = document.createElement("div");
    outline.setAttribute("aria-hidden", "true");
    Object.assign(outline.style, {
      position: "fixed",
      pointerEvents: "none",
      zIndex: "2147483647",
      left: rect.left + "px",
      top: rect.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
      outline: "3px solid #0070dc",
      outlineOffset: "3px",
    });
    document.documentElement.append(outline);
  }
  const supported = (input) =>
    input instanceof HTMLTextAreaElement
      ? "fill"
      : input instanceof HTMLSelectElement
        ? input.multiple
          ? ""
          : "select"
        : input.type === "radio" || input.type === "checkbox"
          ? input.type
          : ["text", "email", "url", "tel", "search"].includes(input.type)
            ? "fill"
            : "";
  function scan() {
    const previous = selected;
    groups = new Map();
    let unsupported = 0;
    const radios = new Map();
    for (const input of Array.from(
      document.querySelectorAll("input, textarea, select"),
    ).slice(0, 1000)) {
      if (sensitive(input)) continue;
      const action = supported(input);
      if (!action) {
        unsupported++;
        continue;
      }
      if (action === "radio" && input.name) {
        if (!radios.has(input.form)) radios.set(input.form, new Map());
        const named = radios.get(input.form);
        const group = named.get(input.name) ?? [];
        group.push(input);
        named.set(input.name, group);
      } else groups.set(key(input), [input]);
    }
    for (const named of radios.values()) {
      for (const group of named.values()) groups.set(key(group[0]), group);
    }
    const controls = Array.from(groups.entries())
      .slice(0, 200)
      .map(([id, entries]) => {
        const first = entries[0];
        const action = supported(first);
        const radio = action === "radio";
        const label = radio
          ? clean(
              labelText(first.closest("fieldset")?.querySelector("legend")),
            ) ||
            (stable(first.name) ? first.name : "") ||
            fieldLabel(first).label
          : fieldLabel(first).label;
        const choices = radio
          ? entries.map((item) => ({
              label: fieldLabel(item).label,
              value: item.getAttribute("value"),
              enabled: !item.matches(":disabled"),
            }))
          : first instanceof HTMLSelectElement
            ? Array.from(first.options)
                .slice(0, 101)
                .map((item) => ({
                  label: clean(item.label),
                  value: item.value,
                  enabled: !item.matches(":disabled"),
                }))
            : [];
        // Ignore placeholder options; configured interchange does not map blank values.
        const available = choices.filter(
          ({ value }) =>
            typeof value === "string" && value.trim() && value.length <= 4096,
        );
        const nodeId = identitySelector(first);
        const tag = first.tagName.toLowerCase();
        const attrs = metadata(first);
        const formId = first.form ? identitySelector(first.form) : "";
        const qualified = (suffix) =>
          formId ? [formId + " " + suffix, suffix] : [suffix];
        const selectors = radio
          ? stable(first.name)
            ? qualified(
                'input[type="radio"][name=' + CSS.escape(first.name) + "]",
              )
            : entries.length === 1 && nodeId
              ? [nodeId]
              : []
          : [
              ...(nodeId ? [nodeId] : []),
              ...attrs.flatMap(({ name, value }) =>
                qualified(tag + "[" + name + "=" + CSS.escape(value) + "]"),
              ),
              ...(stable(first.name)
                ? qualified(tag + "[name=" + CSS.escape(first.name) + "]")
                : []),
            ];
        const candidates = [...new Set(selectors)]
          .filter(
            (selector) => selector.length <= 512 && unique(selector, entries),
          )
          .map((value) => ({ by: "css", value }));
        if (!radio && label) candidates.push({ by: "label", value: label });
        return {
          id,
          label:
            label ||
            (stable(first.name) ? first.name : "") ||
            (stable(first.id) ? first.id : "") ||
            tag,
          type: first.type,
          action,
          associated: fieldLabel(first).associated,
          elementId: stable(first.id) ? first.id : "",
          name: stable(first.name) ? first.name : "",
          attributes: attrs,
          required: entries.some((el) => el.required),
          visible: entries.some(show),
          enabled: entries.some((el) => !el.matches(":disabled")),
          readOnly:
            (first instanceof HTMLInputElement ||
              first instanceof HTMLTextAreaElement) &&
            first.readOnly,
          choices: available.slice(0, 100),
          choiceProblem:
            (radio && available.length !== entries.length) ||
            available.length > 100 ||
            new Set(available.map(({ value }) => value)).size !==
              available.length,
          candidates,
        };
      });
    const markers = Array.from(
      document.querySelectorAll(
        "form, main, [role=main], [role=region][id], section[id], h1[id], dialog[id], [role=dialog][id]",
      ),
    )
      .slice(0, 50)
      .flatMap((element) => {
        const tag = element.tagName.toLowerCase();
        if (!show(element)) return [];
        const selector = [identitySelector(element), tag]
          .filter(
            (value) =>
              value && (value.startsWith("#") || /^(?:form|main)$/.test(value)),
          )
          .find((value) => unique(value, [element]));
        return selector ? [{ selector, tag }] : [];
      });
    if (previous) highlight(groups.has(previous) ? previous : "");
    const transitions = Array.from(
      document.querySelectorAll("button[id], a[href][id]"),
    )
      .slice(0, 100)
      .flatMap((element) => {
        if (
          !show(element) ||
          element.matches(":disabled, [aria-disabled=true]") ||
          (element instanceof HTMLButtonElement && element.type !== "button")
        )
          return [];
        const selector = identitySelector(element);
        return selector && unique(selector, [element])
          ? [{ selector, label: clean(element.textContent) || selector }]
          : [];
      });
    const title = clean(document.title);
    const denied = (value) =>
      /^(?:access denied|access to this page (?:has been|was|is) denied|request blocked|automated access blocked|forbidden|permission denied|too many requests|拒绝访问|禁止访问)[.!。]?$/iu.test(
        clean(value),
      );
    const accessDenied =
      denied(title) ||
      Array.from(
        document.querySelectorAll("h1, [role=heading][aria-level='1']"),
      )
        .slice(0, 10)
        .some((element) => show(element) && denied(labelText(element)));
    return {
      title,
      accessDenied,
      controls,
      markers,
      unsupported,
      transitions,
    };
  }
  for (const event of [
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "click",
    "auxclick",
    "keydown",
    "keyup",
    "beforeinput",
    "submit",
  ]) {
    window.addEventListener(
      event,
      (event) => {
        if (manual && event.type !== "submit") return;
        if (
          permitted &&
          event.isTrusted &&
          event.target instanceof Element &&
          permitted.contains(event.target) &&
          [
            "pointerdown",
            "pointerup",
            "mousedown",
            "mouseup",
            "click",
          ].includes(event.type)
        ) {
          if (event.type === "click") permitted = null;
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type !== "pointerdown" && event.type !== "click") return;
        const element =
          event.target instanceof Element ? event.target : undefined;
        const input =
          element?.closest("label")?.control ??
          element?.closest("input, select, textarea");
        for (const [id, entries] of groups) {
          if (entries.some((entry) => entry === input)) {
            highlight(id);
            break;
          }
        }
      },
      { capture: true, passive: false },
    );
  }
  window.addEventListener(
    "scroll",
    () => {
      if (selected) highlight(selected);
    },
    true,
  );
  Object.defineProperty(window, token, {
    value: Object.freeze({
      scan,
      selected: () => selected,
      permit: (element) => {
        permitted = element;
      },
      mode: (value) => {
        manual = value;
        if (manual) outline?.remove();
      },
      highlight: (id) => {
        if (!manual && groups.has(id)) highlight(id, true);
      },
      ids: (elements) =>
        Array.from(groups).flatMap(([id, entries]) =>
          entries.length === elements.length &&
          entries.every((entry) => elements.includes(entry))
            ? [id]
            : [],
        ),
    }),
  });
}
