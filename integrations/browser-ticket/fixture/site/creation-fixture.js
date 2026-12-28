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
  const existing = [
    { number: "DEMO-TK-0147", id: "fixture-us-0147" },
    { number: "DEMO-TK-0228", id: "fixture-ca-0228" },
  ];
  const salesModels = new Map([
    ["DEMO-0147", "Juniper J-42"],
    ["DEMO-0148", "Cedar Q-19"],
    ["DEMO-CA-0228", "Juniper C-28"],
    ["DEMO-0316", "Juniper J-42"],
  ]);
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

  const ticket = [...tickets, ...existing].find(
    ({ id }) => location.pathname === base + id,
  );
  const main = document.querySelector("main");
  const table = main?.querySelector("[data-ticket-details]");
  if (!ticket || !table || ticket.id === "fixture-ca-0228") return;
  if (ticket.serial) {
    const details = saved(ticket);
    if (!details) return;
    main.dataset.veraflowExistingTicket = ticket.id;
    byId("detail-ticket-number").textContent = ticket.number;
    byId("detail-assignee").textContent = details.assignee;
    byId("detail-serial").textContent = ticket.serial;
    byId("detail-model").textContent = details.model;
    byId("missing-ticket").hidden = true;
    main.querySelector("[data-ticket-header]").hidden = false;
    table.hidden = false;
  }
  if (main.dataset.veraflowExistingTicket !== ticket.id) return;
  const ticketStatus = main.querySelector(
    "[data-ticket-header] [data-ticket-status]",
  );
  if (!ticketStatus) return;
  const ticketLock = `fictional-ticket-${ticket.id}`;
  const closedKey = ticketLock + ":closed";
  const isClosed = () => localStorage.getItem(closedKey) === "1";

  const body = table.tBodies[0];
  const originalCount = Number(table.dataset.ticketDetails);
  if (!body || body.rows.length !== originalCount) return;
  const originalSerials = new Set(
    Array.from(body.rows, (row) => row.cells[0].textContent.trim()),
  );
  // Each added serial has its own ticket-scoped key. Repeating a save across
  // tabs cannot duplicate a row or overwrite a different serial.
  const keyPrefix = `fictional-ticket-serial-${ticket.id}:`;
  const wasAdded = (serial) => localStorage.getItem(keyPrefix + serial) === "1";
  const updateRows = () => {
    const added = [...salesModels].filter(
      ([serial]) => !originalSerials.has(serial) && wasAdded(serial),
    );
    for (const row of body.querySelectorAll("[data-fixture-added-serial]"))
      row.remove();
    for (const [serial, model] of added) {
      const row = body.insertRow();
      row.dataset.fixtureAddedSerial = "";
      for (const value of [serial, model, "Awaiting details"])
        row.insertCell().textContent = value;
    }
    table.dataset.ticketDetails = String(originalCount + added.length);
  };
  updateRows();

  const editor = document.createElement("details");
  editor.className = "ticket-serial-editor";
  editor.innerHTML = `
    <summary>Add Serial Number</summary>
    <form>
      <label for="additional-serial">Serial number</label>
      <input id="additional-serial" autocomplete="off" spellcheck="false" required maxlength="32">
      <p class="ticket-serial-model" aria-live="polite"></p>
      <button type="submit">Add serial</button>
      <p class="ticket-serial-status" role="status"></p>
    </form>
  `;
  table.after(editor);
  const input = editor.querySelector("input");
  const modelPreview = editor.querySelector(".ticket-serial-model");
  const status = editor.querySelector(".ticket-serial-status");
  const serialValue = () => input.value.trim().toUpperCase();
  input.addEventListener("input", () => {
    const model = salesModels.get(serialValue());
    modelPreview.textContent = model ? `Sales Model · ${model}` : "";
    status.textContent = "";
  });
  editor.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!event.isTrusted) return;
    const serial = serialValue();
    const model = salesModels.get(serial);
    if (!model) {
      status.textContent = "Enter a serial number from this fictional fixture.";
      return;
    }
    try {
      await navigator.locks.request(ticketLock, () => {
        if (isClosed()) return;
        if (originalSerials.has(serial) || wasAdded(serial)) {
          status.textContent = `${serial} is already on this ticket.`;
          return;
        }
        localStorage.setItem(keyPrefix + serial, "1");
        updateRows();
        status.textContent = `Added ${serial} · ${model}`;
        input.value = "";
        modelPreview.textContent = "";
      });
    } catch {
      status.textContent = "Review Chrome could not save the serial number.";
    }
  });
  window.addEventListener("storage", (event) => {
    if (event.storageArea === localStorage && event.key?.startsWith(keyPrefix))
      updateRows();
  });

  function ticketHistory(key, list, marker, status, unavailable, renderEntry) {
    const read = () => {
      const entries = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (!Array.isArray(entries)) throw Error("Invalid ticket history.");
      return entries;
    };
    const render = (entries) => {
      const rows = entries.map(renderEntry);
      list.replaceChildren(...rows);
      list.dataset[marker] = String(rows.length);
    };
    const reload = () => {
      try {
        render(read());
      } catch {
        list.dataset[marker] = "unavailable";
        status.textContent = unavailable;
      }
    };
    reload();
    window.addEventListener("storage", (event) => {
      if (event.storageArea === localStorage && event.key === key) reload();
    });
    return (limit, entry, sameAsLatest) =>
      navigator.locks.request(ticketLock, () => {
        if (isClosed()) return "closed";
        const entries = read();
        if (entries.length && sameAsLatest(entries.at(-1))) return "duplicate";
        if (entries.length >= limit) return "full";
        entries.push({ id: crypto.randomUUID(), ...entry() });
        localStorage.setItem(key, JSON.stringify(entries));
        render(entries);
        return "saved";
      });
  }
  const unsafeMultiline = /[^\P{Cc}\n\t]|[\p{Zl}\p{Zp}]/u;

  const notes = document.createElement("section");
  notes.className = "ticket-note-editor";
  notes.innerHTML = `
    <details>
      <summary>Add Ticket Note</summary>
      <form>
        <label for="ticket-note">Note</label>
        <textarea id="ticket-note" rows="3" maxlength="500" required></textarea>
        <button type="submit">Save note</button>
      </form>
    </details>
    <p role="status"></p>
    <ol data-ticket-notes></ol>
  `;
  editor.after(notes);
  const noteInput = notes.querySelector("textarea");
  const noteStatus = notes.querySelector("[role=status]");
  const appendNote = ticketHistory(
    `fictional-ticket-notes-${ticket.id}`,
    notes.querySelector("ol"),
    "ticketNotes",
    noteStatus,
    "Review Chrome could not read the ticket notes.",
    ({ id, body, createdAt }) => {
      const row = document.createElement("li");
      row.dataset.ticketNote = id;
      row.dataset.createdAt = createdAt;
      const paragraph = document.createElement("p");
      paragraph.dataset.ticketNoteBody = "";
      paragraph.textContent = body;
      row.append(paragraph);
      return row;
    },
  );
  const noteForm = notes.querySelector("form");
  const saveNote = noteForm.querySelector("button");
  noteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!event.isTrusted || saveNote.disabled) return;
    const note = noteInput.value.trim();
    if (!note || note.length > 500 || unsafeMultiline.test(note)) {
      noteStatus.textContent = "Enter a note of up to 500 characters.";
      return;
    }
    saveNote.disabled = true;
    try {
      const result = await appendNote(
        20,
        () => ({ body: note, createdAt: Date.now() }),
        (latest) => latest.body === note,
      );
      if (result === "saved" && noteInput.value.trim() === note)
        noteInput.value = "";
      noteStatus.textContent = {
        saved: "Note saved.",
        duplicate: "This is already the latest note.",
        full: "This fictional ticket already has 20 notes.",
        closed: "This ticket is closed.",
      }[result];
    } catch {
      noteStatus.textContent = "Review Chrome could not save the ticket note.";
    } finally {
      saveNote.disabled = false;
    }
  });
  const emails = document.createElement("section");
  emails.className = "ticket-email-editor";
  emails.innerHTML = `
    <details>
      <summary>Add Ticket Email</summary>
      <form>
        <p>This sends only to the fictional ticket history.</p>
        <label for="ticket-email-to">To</label>
        <input id="ticket-email-to" type="email" value="customer@example.test" autocomplete="off" spellcheck="false" maxlength="128" required>
        <label for="ticket-email-subject">Subject</label>
        <input id="ticket-email-subject" type="text" maxlength="160" required>
        <label for="ticket-email-body">Message</label>
        <textarea id="ticket-email-body" rows="4" maxlength="1000" required></textarea>
        <button type="submit">Send email</button>
      </form>
    </details>
    <p role="status"></p>
    <ol data-ticket-emails></ol>
  `;
  notes.after(emails);
  const emailStatus = emails.querySelector("[role=status]");
  const appendEmail = ticketHistory(
    `fictional-ticket-emails-${ticket.id}`,
    emails.querySelector("ol"),
    "ticketEmails",
    emailStatus,
    "Review Chrome could not read the ticket emails.",
    ({ id, to, subject, body, sentAt }) => {
      const row = document.createElement("li");
      row.dataset.ticketEmail = id;
      row.dataset.sentAt = sentAt;
      const heading = document.createElement("strong");
      heading.dataset.ticketEmailSubject = "";
      heading.textContent = subject;
      const recipient = document.createElement("div");
      recipient.append("To ");
      const address = document.createElement("span");
      address.dataset.ticketEmailTo = "";
      address.textContent = to;
      recipient.append(address);
      const paragraph = document.createElement("p");
      paragraph.dataset.ticketEmailBody = "";
      paragraph.textContent = body;
      row.append(heading, recipient, paragraph);
      return row;
    },
  );
  const emailForm = emails.querySelector("form");
  const sendEmail = emailForm.querySelector("button");
  const emailInputs = ["to", "subject", "body"].map((name) =>
    byId("ticket-email-" + name),
  );
  emailForm.addEventListener("submit", (event) => event.preventDefault());
  sendEmail.addEventListener("click", async (event) => {
    event.preventDefault();
    if (!event.isTrusted || sendEmail.disabled || !emailForm.reportValidity())
      return;
    const [to, subject, body] = emailInputs.map(({ value }) => value.trim());
    if (
      to.length > 128 ||
      !/^[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9][a-z0-9.-]*\.(?:example|test)$/iu.test(
        to,
      )
    ) {
      emailStatus.textContent =
        "Use a fictional address ending in .example or .test.";
      return;
    }
    if (
      !subject ||
      subject.length > 160 ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(subject) ||
      !body ||
      body.length > 1000 ||
      unsafeMultiline.test(body)
    ) {
      emailStatus.textContent =
        "Enter a subject and a message of up to 1,000 characters.";
      return;
    }
    sendEmail.disabled = true;
    try {
      const result = await appendEmail(
        10,
        () => ({ to, subject, body, sentAt: Date.now() }),
        (latest) =>
          latest.to === to &&
          latest.subject === subject &&
          latest.body === body,
      );
      if (
        result === "saved" &&
        emailInputs.every(
          (field, index) => field.value.trim() === [to, subject, body][index],
        )
      )
        emailForm.reset();
      emailStatus.textContent = {
        saved: "Fictional email sent to this ticket.",
        duplicate: "This is already the latest email on this ticket.",
        full: "This fictional ticket already has 10 emails.",
        closed: "This ticket is closed.",
      }[result];
    } catch {
      emailStatus.textContent =
        "Review Chrome could not save the fictional email.";
    } finally {
      sendEmail.disabled = false;
    }
  });

  const closure = document.createElement("section");
  closure.className = "ticket-close-editor";
  closure.innerHTML = `
    <details>
      <summary>Close Ticket</summary>
      <p>Mark this fictional ticket closed. Its product details and history stay available to review.</p>
      <button type="button">Close ticket</button>
    </details>
    <p role="status"></p>
  `;
  emails.after(closure);
  const closeButton = closure.querySelector("button");
  const closeStatus = closure.querySelector("[role=status]");
  const showTicketStatus = () => {
    const closed = isClosed();
    ticketStatus.textContent = closed ? "Closed" : "Open";
    editor.hidden = closed;
    notes.querySelector("details").hidden = closed;
    emails.querySelector("details").hidden = closed;
    closure.querySelector("details").hidden = closed;
    if (closed) closeStatus.textContent = "Fictional ticket closed.";
  };
  showTicketStatus();
  closeButton.addEventListener("click", async (event) => {
    if (!event.isTrusted || closeButton.disabled) return;
    closeButton.disabled = true;
    try {
      await navigator.locks.request(ticketLock, () => {
        if (!isClosed()) localStorage.setItem(closedKey, "1");
        showTicketStatus();
      });
    } catch {
      closeStatus.textContent = "Review Chrome could not close this ticket.";
    } finally {
      closeButton.disabled = false;
    }
  });
  window.addEventListener("storage", (event) => {
    if (event.storageArea === localStorage && event.key === closedKey)
      showTicketStatus();
  });
})();
