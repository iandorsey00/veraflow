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
  ];
  const base = "/service-access/";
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
      const notice = document.createElement("p");
      notice.setAttribute("role", "status");
      if (!ticket || !model || !assignee || saved(ticket)) {
        notice.textContent =
          "No new fictional ticket was created. Check the ticket list before retrying.";
      } else {
        localStorage.setItem(
          storageKey(ticket),
          JSON.stringify({ model, assignee }),
        );
        notice.setAttribute("data-created-ticket-notice", "");
        notice.textContent = `Created ticket ${ticket.number}`;
      }
      byId("ticket-notices").replaceChildren(notice);
      setTimeout(() => notice.remove(), 10_000);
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
    const clear = () => {
      clearTimeout(pendingSearch);
      delete results.dataset.ticketSearchFor;
      results.replaceChildren();
    };
    const run = () => {
      const query = search.value.trim();
      clear();
      if (!query) return;
      pendingSearch = setTimeout(() => {
        for (const ticket of [...existing, ...tickets.filter(saved)].filter(
          (item) => item.number.includes(query),
        )) {
          const item = document.createElement("li");
          item.dataset.ticketResult = "";
          const link = document.createElement("a");
          link.href = base + ticket.id;
          link.textContent = ticket.number;
          item.append(link);
          results.append(item);
        }
        results.dataset.ticketSearchFor = query;
      }, 300);
    };
    byId("search-tickets").addEventListener("click", run);
    search.addEventListener("input", clear);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") run();
    });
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
