(() => {
  const tickets = [
    {
      serial: "DEMO-0147",
      number: "DEMO-TK-7401",
      id: "fixture-created-k6p8d",
    },
    {
      serial: "DEMO-CA-0228",
      number: "DEMO-TK-7402",
      id: "fixture-created-v3m2q",
    },
    {
      serial: "DEMO-0316",
      number: "DEMO-TK-7403",
      id: "fixture-created-n7h5q",
    },
  ];
  const base = "/service-access/";
  const listPath = "/ticket-list.html";
  const submittedKey = "fictional-submitted-ticket";
  const byId = (id) => document.getElementById(id);
  const storageKey = (ticket) => `fictional-created-${ticket.id}`;
  const saved = (ticket) =>
    JSON.parse(localStorage.getItem(storageKey(ticket)));
  const form = byId("ticket");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const ticket = tickets.find(
        ({ serial }) => serial === byId("serial").value,
      );
      const model = byId("model").value;
      const assignee = document.querySelector(
        "#assignee .ant-select-content-value",
      )?.innerText;
      const notice = byId("ticket-notices");
      if (!ticket) {
        notice.textContent =
          "Enter a fictional serial number before submitting.";
        return;
      }
      let existing;
      try {
        existing = saved(ticket);
        if (!existing && (!model || !assignee)) {
          notice.textContent =
            "Confirm the Sales Model and assigned specialist before submitting.";
          return;
        }
        if (!existing)
          localStorage.setItem(
            storageKey(ticket),
            JSON.stringify({ model, assignee }),
          );
      } catch {
        notice.textContent =
          "Review Chrome could not save the fictional ticket. Check the ticket list before trying again.";
        return;
      }
      try {
        sessionStorage.setItem(
          submittedKey,
          `${existing ? "existing" : "created"}:${ticket.id}`,
        );
      } catch {
        // The saved ticket still appears in the list if the tab cannot carry the receipt.
      }
      location.assign(listPath);
    });
    return;
  }
  const search = byId("ticket-search");
  if (search) {
    const results = document.querySelector("[data-ticket-results]");
    const existing = [
      { number: "DEMO-TK-0147", id: "fixture-us-0147" },
      { number: "DEMO-TK-0228", id: "fixture-ca-0228" },
    ];
    let pendingSearch;
    const resultStatus = byId("ticket-search-status");
    const clear = () => {
      clearTimeout(pendingSearch);
      delete results.dataset.ticketSearchFor;
      results.replaceChildren();
      resultStatus.textContent = "";
    };
    const showResults = (query) => {
      const matches = [...existing, ...tickets.filter(saved)].filter(
        ({ number }) => number.includes(query),
      );
      for (const ticket of matches) {
        const item = document.createElement("li");
        item.dataset.ticketResult = "";
        const link = document.createElement("a");
        link.href = base + ticket.id;
        link.textContent = ticket.number;
        item.append(link);
        results.append(item);
      }
      // An empty marker means the complete, unfiltered fixture list rendered.
      results.dataset.ticketSearchFor = query;
      if (!matches.length)
        resultStatus.textContent = "No fictional tickets match that number.";
    };
    const run = () => {
      const query = search.value.trim();
      clear();
      pendingSearch = setTimeout(() => showResults(query), 300);
    };
    byId("search-tickets").addEventListener("click", run);
    search.addEventListener("input", clear);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") run();
    });
    let receipt;
    try {
      receipt = sessionStorage.getItem(submittedKey);
      sessionStorage.removeItem(submittedKey);
    } catch {
      // Show all saved tickets when there is no receipt.
    }
    const [kind, id] = (receipt ?? "").split(":");
    const submitted = tickets.find(
      (ticket) => ticket.id === id && saved(ticket),
    );
    if (submitted) {
      byId("ticket-list-notice").textContent =
        kind === "created"
          ? `Created ticket ${submitted.number}.`
          : `Ticket ${submitted.number} already exists. No duplicate was created.`;
      search.value = submitted.number;
    }
    showResults(search.value);
    return;
  }

  const ticket = tickets.find(({ id }) => location.pathname === base + id);
  const details = ticket && saved(ticket);
  if (!details) return;
  document.querySelector("main").dataset.veraflowExistingTicket = ticket.id;
  byId("detail-ticket-number").textContent = ticket.number;
  byId("detail-assignee").textContent = details.assignee;
  byId("detail-serial").textContent = ticket.serial;
  byId("detail-model").textContent = details.model;
  byId("missing-ticket").hidden = true;
  document.querySelector("[data-ticket-header]").hidden = false;
  document.querySelector("[data-ticket-details]").hidden = false;
})();
