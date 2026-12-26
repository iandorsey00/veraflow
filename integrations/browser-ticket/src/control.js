import { visible } from "./page-scope.js";

/* Standalone function injected into the extension's isolated world.
   No case values are accepted or placed in the host DOM. */
export function ticketApplyControl(req, root) {
  "use strict";
  const KEY = "__veraflow_ticket_apply_control_047";
  const existing = globalThis[KEY];
  if (req?.action === "remove") {
    if (existing && (!req.token || existing.token === req.token))
      existing.remove();
    return { status: "control_removed" };
  }
  if (req.action !== "install" || !root || location.href !== req.expectedUrl)
    return { status: "ticket_dialog_not_identified" };
  if (
    existing?.token === req.token &&
    existing.host?.isConnected &&
    root.contains(existing.host)
  )
    return { status: "control_ready" };
  if (existing) existing.remove();
  if (root.querySelector("[data-veraflow-ticket-apply]"))
    return { status: "control_conflict" };
  const host = document.createElement("div");
  host.setAttribute("data-veraflow-ticket-apply", "1");
  host.style.cssText =
    "position:fixed!important;left:16px!important;bottom:20px!important;z-index:2147483647!important;display:block!important;max-width:calc(100% - 32px)!important;pointer-events:auto!important;";
  const shadow = host.attachShadow({ mode: "closed" }),
    card = document.createElement("div");
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", "VeraFlow approved test");
  card.style.cssText =
    "box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px 14px;width:230px;max-width:100%;border-radius:10px;border:1px solid #93b5e2;background:#fff;color:#172435;box-shadow:0 5px 22px #0003;font:13px system-ui,sans-serif;";
  const caption = document.createElement("span");
  caption.textContent =
    req.target === "fixture"
      ? "VeraFlow · Fictional fixture"
      : "VeraFlow · Approved test";
  caption.style.cssText = "font-weight:600;color:#31465c;";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Apply to Ticket";
  button.style.cssText =
    "appearance:none;font:600 13px system-ui,sans-serif;background:#225d99;color:white;border:1px solid #225d99;border-radius:6px;padding:8px 10px;cursor:pointer;";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.style.cssText = "color:#31465c;font-size:12px;";
  status.textContent = "Uses the current side-panel draft.";
  card.append(caption, button, status);
  shadow.append(card);
  root.append(host);
  let busy = false;
  const remove = () => {
    host.remove();
    if (globalThis[KEY]?.host === host) delete globalThis[KEY];
  };
  globalThis[KEY] = { token: req.token, host, remove };
  button.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.isTrusted !== true || busy) return;
    if (
      !document.hasFocus() ||
      location.href !== req.expectedUrl ||
      !visible(root) ||
      !root.contains(host)
    ) {
      status.textContent = "Page or focus changed. Reconnect the panel.";
      return;
    }
    busy = true;
    button.disabled = true;
    status.textContent = "Validating and applying…";
    try {
      const result = await chrome.runtime.sendMessage({
        type: "trusted_ticket_apply_click",
        token: req.token,
      });
      if (result?.status === "sales_model_observed") {
        status.textContent = "Model observed. Check the side panel.";
        button.textContent = "Apply to Ticket";
      } else if (
        result?.status === "live_panel_required" ||
        result?.status === "control_not_authorized"
      ) {
        status.textContent = "Open and authorize the side panel.";
        remove();
      } else status.textContent = "Inspect the side panel before retrying.";
    } catch (_) {
      status.textContent = "Operation interrupted. Inspect the ticket.";
    } finally {
      busy = false;
      button.disabled = false;
    }
  });
  for (const type of ["keydown", "keyup"])
    button.addEventListener(type, (e) => e.stopPropagation());
  return { status: "control_ready" };
}
