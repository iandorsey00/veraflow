export function norm(value) {
  return typeof value === "string" && value.length < 160
    ? value
        .replace(/^[\s*＊]+|[\s*＊:：]+$/gu, "")
        .replace(/\s+/gu, " ")
        .trim()
        .toLowerCase()
    : "";
}

export function visible(element) {
  if (!element?.isConnected) return false;
  for (
    let parent = element;
    parent instanceof Element;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    if (
      parent.hidden ||
      parent.getAttribute("aria-hidden") === "true" ||
      style.display === "none" ||
      ["hidden", "collapse"].includes(style.visibility) ||
      style.opacity === "0"
    )
      return false;
  }
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0;
}

export function labels(element, root) {
  const names = [norm(element.getAttribute("aria-label"))];
  for (const label of element.labels ?? []) {
    if (root.contains(label)) names.push(norm(label.textContent));
  }
  const ids = element.getAttribute("aria-labelledby");
  if (ids && ids.length <= 1024) {
    for (const id of ids.trim().split(/\s+/u)) {
      const matches = document.querySelectorAll("#" + CSS.escape(id));
      if (matches.length === 1 && root.contains(matches[0]))
        names.push(norm(matches[0].textContent));
    }
  }
  return [...new Set(names.filter(Boolean))];
}

export function matchingControls(
  root,
  label,
  selector = "input,textarea,select,[role=combobox]",
) {
  const found = [...root.querySelectorAll(selector)].filter(
    (element) =>
      visible(element) && labels(element, root).includes(norm(label)),
  );
  return found.filter(
    (outer) =>
      !found.some(
        (inner) =>
          inner !== outer &&
          outer.contains(inner) &&
          outer.getAttribute("role") === "combobox",
      ),
  );
}

export function ticketDialog(profile) {
  const title = norm(profile.dialogTitle);
  const dialogs = [
    ...document.querySelectorAll('dialog,[role="dialog"],[aria-modal="true"]'),
  ].filter(
    (element) =>
      visible(element) &&
      (norm(element.getAttribute("aria-label")) === title ||
        [
          ...element.querySelectorAll(
            "h1,h2,h3,h4,h5,h6,[role=heading],div,span",
          ),
        ].some(
          (node) =>
            visible(node) &&
            node.children.length <= 2 &&
            !node.querySelector("input,textarea,select") &&
            norm(node.textContent) === title,
        )),
  );
  const inner = dialogs.filter(
    (outer) =>
      !dialogs.some((nested) => nested !== outer && outer.contains(nested)),
  );
  if (inner.length !== 1) return null;
  const root = inner[0];
  const required = ["serialNumber", "salesModel", ...profile.identity];
  // Count serial/model independently of the fields present in the draft.
  if (
    required.some(
      (key) => matchingControls(root, profile.labels[key]).length !== 1,
    )
  )
    return null;
  return root;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
