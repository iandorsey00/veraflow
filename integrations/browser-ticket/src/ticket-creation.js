// Chrome serializes these readers before injecting them into an authorized document.
export function watchTicketCreation(expectedUrl, serial, watchId, expiresAt) {
  if (window !== window.top || location.href !== expectedUrl) return false;
  const form = document.querySelector("form#ticket");
  const notices = document.querySelector("#ticket-notices");
  const serialInput = form?.querySelector("input#serial");
  const submitter = form?.querySelector("button[type=submit]");
  if (!notices || serialInput?.value !== serial || !submitter) return false;

  globalThis.stopVeraFlowCreationWatch?.();
  const baseline = new Set(notices.children);
  let clicked = false;
  let submitted = false;
  let settle;
  const appeared = new Set();
  const stop = () => {
    clearTimeout(timer);
    clearTimeout(settle);
    observer.disconnect();
    form.removeEventListener("click", click, true);
    form.removeEventListener("submit", submit, true);
    window.removeEventListener("pagehide", stop);
    delete globalThis.stopVeraFlowCreationWatch;
  };
  const click = (event) => {
    clicked = event.isTrusted && event.composedPath().includes(submitter);
    setTimeout(() => {
      clicked = false;
    }, 0);
  };
  const submit = (event) => {
    if (!clicked || !event.isTrusted || event.submitter !== submitter) return;
    if (submitted || serialInput.value !== serial || Date.now() >= expiresAt) {
      stop();
      return;
    }
    // Reject notices already present when the manual submission began.
    for (const notice of notices.children) baseline.add(notice);
    submitted = true;
  };
  const observer = new MutationObserver((changes) => {
    if (!submitted) return;
    for (const change of changes)
      for (const node of change.addedNodes)
        if (
          node instanceof HTMLElement &&
          node.matches("[role=status][data-created-ticket-notice]") &&
          !baseline.has(node)
        )
          appeared.add(node);
    if (!appeared.size || settle) return;
    settle = setTimeout(() => {
      const [notice] = appeared;
      const observedAt = Date.now();
      const match =
        appeared.size === 1 &&
        notice.parentElement === notices &&
        notice.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }) &&
        /^Created ticket (DEMO-TK-74[0-9]{2})$/u.exec(notice.innerText);
      stop();
      if (observedAt >= expiresAt || location.href !== expectedUrl) return;
      void chrome.runtime
        .sendMessage({
          type: "ticket_creation_notice",
          watchId,
          ticketNumber: match ? match[1] : null,
          observedAt,
        })
        .catch(() => {});
    }, 250);
  });
  const timer = setTimeout(
    () => {
      stop();
      void chrome.runtime
        .sendMessage({
          type: "ticket_creation_notice",
          watchId,
          ticketNumber: null,
          observedAt: Date.now(),
        })
        .catch(() => {});
    },
    Math.max(0, expiresAt - Date.now()),
  );
  globalThis.stopVeraFlowCreationWatch = stop;
  form.addEventListener("click", click, true);
  form.addEventListener("submit", submit, true);
  window.addEventListener("pagehide", stop, { once: true });
  observer.observe(notices, { childList: true });
  return true;
}

export function readTicketCreationList(
  expectedUrl,
  expectedNumber,
  detailPath,
) {
  if (window !== window.top || location.href !== expectedUrl) return null;
  const [list, extra] = document.querySelectorAll("main[data-ticket-list]");
  if (
    !list ||
    extra ||
    list.querySelector("#ticket-search")?.value !== expectedNumber
  )
    return null;
  const [results, another] = list.querySelectorAll("ul[data-ticket-results]");
  if (!results || another) return null;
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
    !/^fixture-created-[a-z0-9]{5}$/u.test(pathId)
  )
    return null;
  return { ticketNumber: expectedNumber, pathId };
}
