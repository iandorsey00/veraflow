export function existingTicketId(profile, href) {
  if (profile.kind !== "fixture" || !profile.existingTicketPath || !href)
    return;
  const { origin } = new URL(profile.url);
  const prefix = origin + profile.existingTicketPath;
  if (!href.startsWith(prefix)) return;
  const id = href.slice(prefix.length);
  if (/^[a-z0-9][a-z0-9-]{0,79}$/u.test(id)) return id;
}

// Chrome serializes this function when it injects it into the selected document.
export function readExistingTicket(expectedUrl, expectedId) {
  if (window !== window.top || location.href !== expectedUrl) return null;
  const [ticket, extra] = document.querySelectorAll(
    "main[data-veraflow-existing-ticket]",
  );
  if (extra || ticket?.dataset.veraflowExistingTicket !== expectedId)
    return null;

  const read = (element) => {
    if (
      !element?.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      })
    )
      return null;
    const value = element.innerText.trim();
    return value.length > 0 &&
      value.length <= 128 &&
      !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
      ? value
      : null;
  };
  const unique = (selector) => {
    const [value, duplicate] = ticket.querySelectorAll(selector);
    return duplicate ? null : value;
  };
  const ticketNumber = read(unique("[data-ticket-number]"));
  const status = read(unique("[data-ticket-status]"));
  const list = unique("ul[data-ticket-serials]");
  if (!ticketNumber || !status || !list || list.children.length > 100)
    return null;
  const serials = Array.from(list.children, (item) =>
    item.tagName === "LI" ? read(item) : null,
  );
  if (serials.includes(null) || new Set(serials).size !== serials.length)
    return null;
  return { pathId: expectedId, ticketNumber, status, serials };
}
