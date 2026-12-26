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
export function readExistingTicket(expectedUrl, expectedId, labels) {
  if (window !== window.top || location.href !== expectedUrl) return null;
  const unique = (root, selector) => {
    const [element, extra] = root.querySelectorAll(selector);
    return extra ? null : element;
  };
  const ticket = unique(document, "main[data-veraflow-existing-ticket]");
  if (ticket?.dataset.veraflowExistingTicket !== expectedId) return null;
  const header = unique(ticket, "header[data-ticket-header]");
  const table = unique(ticket, "table[data-ticket-details]");
  if (
    !header ||
    !table ||
    table.tHead?.rows.length !== 1 ||
    table.tBodies.length !== 1
  )
    return null;

  const visible = (element) =>
    element?.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    });
  const text = (element) => {
    if (
      !visible(element) ||
      element.querySelector("a,button,input,textarea,select,[role=button]")
    )
      return null;
    const value = element.innerText.trim();
    return value.length <= 128 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
      ? value
      : null;
  };
  const display = (label) => {
    const markers = [...header.querySelectorAll("div > span")].filter(
      (candidate) => text(candidate) === label,
    );
    if (markers.length !== 1) return null;
    const marker = markers[0];
    const value = marker.nextElementSibling;
    if (
      marker !== marker.parentElement.firstElementChild ||
      marker.parentElement.children.length !== 2 ||
      value?.tagName !== "SPAN"
    )
      return null;
    const read = text(value);
    return read && !Object.values(labels).includes(read) ? read : null;
  };
  const ticketNumber = display(labels.ticketNumber);
  const status = display(labels.status);
  const assignee = display(labels.assignee);
  if (!ticketNumber || !status || !assignee) return null;

  const headers = Array.from(table.tHead.rows[0].cells);
  const columns = headers.map(
    (cell) =>
      cell.tagName === "TH" &&
      cell.colSpan === 1 &&
      cell.rowSpan === 1 &&
      text(cell),
  );
  if (
    columns.some((caption) => !caption) ||
    new Set(columns).size !== columns.length
  )
    return null;
  const serialColumn = columns.indexOf(labels.serial);
  const modelColumn = columns.indexOf(labels.salesModel);
  const detailStatusColumn = columns.indexOf(labels.detailStatus);
  if (
    [serialColumn, modelColumn, detailStatusColumn].some((index) => index < 0)
  )
    return null;

  const body = table.tBodies[0];
  // The fictional fixture publishes the total independently of its rendered rows.
  // A real profile needs verified evidence of completeness before enabling this reader.
  const expectedRows = table.dataset.ticketDetails;
  if (
    !/^(?:0|[1-9][0-9]{0,2})$/u.test(expectedRows) ||
    Number(expectedRows) !== body.rows.length ||
    body.rows.length > 100
  )
    return null;
  const details = [];
  const seen = new Set();
  for (const row of body.rows) {
    if (
      !visible(row) ||
      row.cells.length !== columns.length ||
      [...row.cells].some(
        (cell) =>
          cell.tagName !== "TD" || cell.colSpan !== 1 || cell.rowSpan !== 1,
      )
    )
      return null;
    const serial = text(row.cells[serialColumn]);
    const salesModel = text(row.cells[modelColumn]);
    const detailStatus = text(row.cells[detailStatusColumn]);
    if (!serial || salesModel === null || !detailStatus || seen.has(serial))
      return null;
    seen.add(serial);
    details.push({
      serial,
      salesModel: salesModel || undefined,
      status: detailStatus,
    });
  }
  return { pathId: expectedId, ticketNumber, status, assignee, details };
}
