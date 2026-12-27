export function readTicketCreationList(
  expectedUrl,
  expectedNumber,
  detailPath,
  requestId,
) {
  if (window !== window.top || location.href !== expectedUrl) return null;
  if (
    requestId &&
    globalThis.veraflowTicketResultListener?.requestId !== requestId
  ) {
    globalThis.veraflowTicketResultListener?.controller.abort();
    const controller = new AbortController();
    globalThis.veraflowTicketResultListener = { requestId, controller };
    document.addEventListener(
      "click",
      async (event) => {
        if (
          !event.isTrusted ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const match = readTicketCreationList(
          expectedUrl,
          expectedNumber,
          detailPath,
        );
        const link = event.target.closest(
          "ul[data-ticket-results] > li[data-ticket-result] > a",
        );
        if (
          !match ||
          !link ||
          link.href !== location.origin + detailPath + match.pathId
        )
          return;
        event.preventDefault();
        const destination = link.href;
        // Persist the list proof while this document still exists. The normal
        // detail read independently verifies the Access number and URL ID.
        await chrome.runtime
          .sendMessage({
            type: "verified_ticket_result_click",
            requestId,
            pathId: match.pathId,
          })
          .catch(() => {});
        if (
          location.href === expectedUrl &&
          link.href === destination &&
          readTicketCreationList(expectedUrl, expectedNumber, detailPath)
            ?.pathId === match.pathId
        )
          location.assign(destination);
      },
      { signal: controller.signal },
    );
  }
  const [list, extra] = document.querySelectorAll("main[data-ticket-list]");
  if (!list || extra) return null;
  const query = list.querySelector("#ticket-search")?.value.trim();
  const [results, another] = list.querySelectorAll("ul[data-ticket-results]");
  if (
    !results ||
    another ||
    (query !== "" && query !== expectedNumber) ||
    results.dataset.ticketSearchFor !== query
  )
    return null;
  const visible = (element) =>
    element.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    });
  const matches = [
    ...results.querySelectorAll(":scope > li[data-ticket-result] > a"),
  ].filter((link) => visible(link) && link.innerText === expectedNumber);
  if (matches.length !== 1) return null;
  const [link] = matches;
  const prefix = location.origin + detailPath;
  const pathId = link.href.slice(prefix.length);
  if (
    link.parentElement.children.length !== 1 ||
    link.target ||
    !link.href.startsWith(prefix) ||
    !/^[a-z0-9][a-z0-9-]{0,79}$/u.test(pathId)
  )
    return null;
  return { ticketNumber: expectedNumber, pathId };
}
