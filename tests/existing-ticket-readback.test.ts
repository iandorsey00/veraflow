import assert from "node:assert/strict";
import { test } from "node:test";
import { readExistingTicketReadback } from "../src/core/ticket-contract";

test("existing-ticket readbacks retain separate identifiers and per-row evidence", () => {
  const details = [
    { serial: "DEMO-0147", salesModel: "Juniper J-42", status: "Under review" },
    { serial: "DEMO-0148", status: "Awaiting details" },
  ];
  const readback = {
    format: "veraflow-existing-ticket-readback",
    version: 1,
    observationId: "6d6583da-f076-40d5-ab5d-bfd9aa45ab79",
    observedAt: 1735214400000,
    targetId: "fixture-native-ticket-v1",
    pathId: "fixture-us-0147",
    ticketNumber: "DEMO-TK-0147",
    status: "Open",
    assignee: "Robin.Example",
    details,
  };
  assert.deepEqual(
    readExistingTicketReadback(JSON.stringify(readback)),
    readback,
  );

  for (const malformed of [
    { ...readback, pathId: "fixture-us-0147?other=true" },
    { ...readback, details: [details[0], details[0]] },
    { ...readback, details: [{ ...details[0], serial: "" }] },
    { ...readback, details: [{ ...details[0], serial: "unknown" }] },
    { ...readback, details: [{ ...details[1], salesModel: "unknown" }] },
    { ...readback, details: [{ ...details[1], status: "" }] },
    { ...readback, recordId: "fictional-record-id" },
  ]) {
    assert.throws(
      () => readExistingTicketReadback(JSON.stringify(malformed)),
      /invalidTicketExchange/u,
    );
  }
  assert.throws(
    () =>
      readExistingTicketReadback(
        JSON.stringify(readback).replace(
          '"ticketNumber":',
          '"ticketNumber":"other","ticketNumber":',
        ),
      ),
    /invalidTicketExchange/u,
  );
});

test("the Mac bridge reviews a matching ticket, persists detail IDs, and reopens its approved URL", async () => {
  const { createHash, randomUUID } = await import("node:crypto");
  const { readFile } = await import("node:fs/promises");
  const { createBridge } = await import("../src/macos-bridge");
  const original = JSON.parse(
    await readFile(
      new URL("../examples/apps/dispatch.app.json", import.meta.url),
      "utf8",
    ),
  );
  original.templates[0].source = original.templates[0].source.replace(
    "fields: {reference:",
    "fields: {serial: {type: 'text', optional: true}, sales: {type: 'text', optional: true}, ticket: {type: 'text', optional: true}, reference:",
  );
  original.experience = {
    name: "Fictional ticket linking",
    summary: "Review a ticket",
    icon: "link",
    home: {
      id: "home",
      title: "Fictional cases",
      summary: "Review a case",
      cards: [],
    },
    workspaces: [
      {
        id: "outbound",
        icon: "link",
        titleField: "ticket",
        summary: "Link a fictional ticket",
        sections: [
          {
            id: "case",
            title: "Case fields",
            fields: ["serial", "sales", "ticket"],
          },
        ],
        links: [],
        ticketProfile: {
          target: "fixture-native-ticket-v1",
          serialField: "serial",
          salesModelField: "sales",
          serials: ["DEMO-0147", "DEMO-CA-0228", "DEMO-0316"],
          writes: [],
        },
      },
    ],
  };
  const app = JSON.stringify(original);
  const workspace = "outbound";
  const bridge = () => {
    const receive = createBridge(
      false,
      (value) => createHash("sha256").update(value).digest("hex"),
      randomUUID,
    );
    return (action: string, args = {}) =>
      JSON.parse(receive(JSON.stringify({ action, ...args })));
  };
  const send = bridge();
  assert.ok(send("create-app-record", { app, workspace }).form);
  assert.ok(send("edit", { field: "serial", value: "DEMO-0147" }).changed);
  const record = send("save").content;
  const readback = {
    format: "veraflow-existing-ticket-readback",
    version: 1,
    observationId: randomUUID(),
    observedAt: Date.now(),
    targetId: "fixture-native-ticket-v1",
    pathId: "fixture-us-0147",
    ticketNumber: "DEMO-TK-0147",
    status: "Open",
    assignee: "Robin.Example",
    details: [
      {
        serial: "DEMO-0147",
        salesModel: "Juniper J-42",
        status: "Under review",
      },
      {
        serial: "DEMO-0148",
        salesModel: "Cedar Q-19",
        status: "Awaiting details",
      },
    ],
  };
  const payload = {
    app,
    workspace,
    record,
    readback: JSON.stringify(readback),
  };
  assert.deepEqual(
    send("review-existing-ticket", payload).ticketReadback,
    readback,
  );
  assert.equal(send("save").content, record);
  for (const invalid of [
    { ...readback, observedAt: Date.now() - 86_400_000 },
    { ...readback, observedAt: Date.now() + 10_000 },
    { ...readback, pathId: "fixture-ca-0228" },
    { ...readback, ticketNumber: "DEMO-TK-0228" },
    {
      ...readback,
      details: [{ ...readback.details[0], serial: "DEMO-CA-0228" }],
    },
  ]) {
    assert.ok(
      send("link-existing-ticket", {
        ...payload,
        readback: JSON.stringify(invalid),
      }).error,
    );
  }
  assert.ok(send("edit", { field: "ticket", value: "DEMO-TK-0228" }).changed);
  assert.match(
    send("review-existing-ticket", { ...payload, record: send("save").content })
      .error,
    /does not match/,
  );

  const linked = send("link-existing-ticket", payload).content;
  assert.equal(JSON.parse(linked).id, JSON.parse(record).id);
  const link = JSON.parse(linked).ticketLink;
  assert.deepEqual(link.readback, readback);
  assert.deepEqual(
    link.detailIds.map(({ serial }: { serial: string }) => serial),
    ["DEMO-0147", "DEMO-0148"],
  );
  assert.equal(
    new Set(link.detailIds.map(({ id }: { id: string }) => id)).size,
    2,
  );
  assert.ok(send("link-existing-ticket", { ...payload, record: linked }).error);

  const reopened = bridge();
  assert.ok(
    reopened("open-app-record", { app, workspace, record: linked }).form,
  );
  assert.equal(
    reopened("open-linked-ticket", { app, record: linked }).ticketURL,
    "http://127.0.0.1:4176/service-access/fixture-us-0147",
  );
  assert.ok(
    reopened("edit", { field: "sales", value: "Independently reviewed" })
      .changed,
  );
  const savedAgain = reopened("save").content;
  assert.deepEqual(JSON.parse(savedAgain).ticketLink, link);
  assert.ok(reopened("open-linked-ticket", { app, record }).error);

  const upgraded = reopened("update-managed-app", {
    previousApp: app,
    app: JSON.stringify({ ...original, release: "1.0.1" }),
    records: [savedAgain],
  });
  assert.deepEqual(JSON.parse(upgraded.migratedRecords[0]).ticketLink, link);

  const created = {
    ...readback,
    observationId: randomUUID(),
    observedAt: Date.now(),
    pathId: "fixture-created-k6p8d",
    ticketNumber: "DEMO-TK-7401",
  };
  const evidence = {
    binding: {
      caseId: JSON.parse(record).id,
      detailId: randomUUID(),
      requestId: randomUUID(),
      targetId: created.targetId,
      serial: "DEMO-0147",
      issuedAt: created.observedAt - 3000,
    },
    operationId: randomUUID(),
    notice: {
      ticketNumber: created.ticketNumber,
      observedAt: created.observedAt - 2000,
    },
    list: {
      ticketNumber: created.ticketNumber,
      pathId: created.pathId,
      observedAt: created.observedAt - 1000,
    },
  };
  const createdReadback = { ...created, creation: evidence };
  const newPayload = { ...payload, readback: JSON.stringify(createdReadback) };
  assert.deepEqual(
    send("review-existing-ticket", newPayload).ticketReadback,
    createdReadback,
  );
  for (const readbackWithoutValidProof of [
    created,
    { ...createdReadback, creation: { ...evidence, notice: undefined } },
    { ...createdReadback, creation: { ...evidence, list: undefined } },
    { ...createdReadback, pathId: "fixture-created-v3m2q" },
    {
      ...createdReadback,
      creation: {
        ...evidence,
        list: { ...evidence.list, ticketNumber: "DEMO-TK-74010" },
      },
    },
    {
      ...createdReadback,
      creation: {
        ...evidence,
        notice: {
          ...evidence.notice,
          observedAt: evidence.binding.issuedAt - 1,
        },
      },
    },
  ]) {
    assert.ok(
      send("link-existing-ticket", {
        ...newPayload,
        readback: JSON.stringify(readbackWithoutValidProof),
      }).error,
    );
  }
  const other = { ...JSON.parse(record), id: randomUUID() };
  assert.ok(
    send("link-existing-ticket", {
      ...newPayload,
      record: JSON.stringify(other),
    }).error,
  );
  const newLinked = send("link-existing-ticket", newPayload).content;
  assert.deepEqual(JSON.parse(newLinked).ticketLink.readback, createdReadback);
  assert.ok(
    send("link-existing-ticket", { ...newPayload, record: newLinked }).error,
  );
  assert.equal(
    bridge()("open-linked-ticket", { app, record: newLinked }).ticketURL,
    "http://127.0.0.1:4176/service-access/fixture-created-k6p8d",
  );
  assert.ok(
    bridge()("open-app-record", {
      app,
      workspace,
      record: JSON.stringify({ ...JSON.parse(newLinked), id: other.id }),
    }).error,
  );

  const lookup = {
    caseId: JSON.parse(record).id,
    requestId: randomUUID(),
    targetId: readback.targetId,
    issuedAt: Date.now() - 2000,
    ticketNumber: created.ticketNumber,
    reuseTab: true,
  };
  const manual = {
    ...created,
    observedAt: Date.now(),
    lookup: {
      request: lookup,
      list: {
        ticketNumber: created.ticketNumber,
        pathId: created.pathId,
        observedAt: Date.now() - 1000,
      },
    },
  };
  const manualLink = send("link-existing-ticket", {
    ...payload,
    readback: JSON.stringify(manual),
  });
  assert.ok(manualLink.content, manualLink.error);
  const savedManual = JSON.parse(manualLink.content);
  const { reuseTab, ...savedRequest } = lookup;
  assert.equal(reuseTab, true);
  assert.deepEqual(
    savedManual.ticketLink.readback,
    {
      ...manual,
      lookup: { ...manual.lookup, request: savedRequest },
    },
    "The link keeps evidence while omitting the live tab-handoff flag",
  );
  const invalidLookups = [
    { ...manual.lookup, list: undefined },
    {
      ...manual.lookup,
      list: { ...manual.lookup.list, pathId: "fixture-created-v3m2q" },
    },
    { ...manual.lookup, request: { ...lookup, caseId: randomUUID() } },
    { ...manual.lookup, request: { ...lookup, issuedAt: Date.now() + 1000 } },
  ];
  for (const invalid of invalidLookups)
    assert.ok(
      send("link-existing-ticket", {
        ...payload,
        readback: JSON.stringify({ ...manual, lookup: invalid }),
      }).error,
    );

  // Opening a verified ticket in Chrome can bootstrap a blank case with no
  // manually copied serial or ticket ID.
  assert.ok(send("create-app-record", { app, workspace }).form);
  const blank = send("save").content;
  const direct = {
    ...readback,
    observationId: randomUUID(),
    observedAt: Date.now(),
    details: [readback.details[0]],
    lookup: {
      request: {
        caseId: JSON.parse(blank).id,
        requestId: randomUUID(),
        targetId: readback.targetId,
        issuedAt: Date.now() - 1000,
      },
    },
  };
  const bootstrapped = send("link-existing-ticket", {
    ...payload,
    record: blank,
    readback: JSON.stringify(direct),
  }).content;
  const openedDirect = bridge()("open-app-record", {
    app,
    workspace,
    record: bootstrapped,
  });
  const imported = Object.fromEntries(
    openedDirect.form.fields.map(
      ({ id, value }: { id: string; value: string }) => [id, value],
    ),
  );
  assert.equal(imported.serial, "DEMO-0147");
  assert.equal(imported.sales, "Juniper J-42");
  assert.equal(imported.ticket, "DEMO-TK-0147");

  const sync = {
    ...manual,
    observationId: randomUUID(),
    status: "Closed",
    observedAt: Date.now(),
    details: [
      { ...manual.details[0], salesModel: "Juniper J-42B" },
      ...manual.details.slice(1),
    ],
    lookup: {
      request: { ...lookup, pathId: manual.pathId, requestId: randomUUID() },
    },
  };
  const synced = send("link-existing-ticket", {
    ...payload,
    record: manualLink.content,
    readback: JSON.stringify(sync),
  }).content;
  assert.equal(JSON.parse(synced).ticketLink.readback.status, "Closed");
  assert.deepEqual(
    JSON.parse(synced).ticketLink.detailIds,
    savedManual.ticketLink.detailIds,
  );
  const reopenedSync = bridge()("open-app-record", {
    app,
    workspace,
    record: synced,
  });
  assert.equal(
    reopenedSync.form.fields.find(({ id }: { id: string }) => id === "sales")
      .value,
    "Juniper J-42B",
  );
  assert.equal(
    bridge()("open-linked-ticket", { app, record: synced }).ticketURL,
    "http://127.0.0.1:4176/service-access/fixture-created-k6p8d",
  );
  assert.ok(
    send("link-existing-ticket", {
      ...payload,
      record: manualLink.content,
      readback: JSON.stringify({ ...sync, pathId: "fixture-created-v3m2q" }),
    }).error,
  );

  const replacement = {
    ...manual,
    observationId: randomUUID(),
    lookup: {
      ...manual.lookup,
      request: { ...lookup, caseId: JSON.parse(bootstrapped).id },
    },
  };
  const replacementInput = {
    ...payload,
    record: bootstrapped,
    readback: JSON.stringify(replacement),
  };
  assert.ok(send("link-existing-ticket", replacementInput).error);
  assert.ok(
    send("replace-existing-ticket", {
      ...replacementInput,
      readback: JSON.stringify({
        ...replacement,
        lookup: { request: replacement.lookup.request },
      }),
    }).error,
  );
  assert.ok(
    send("replace-existing-ticket", {
      ...replacementInput,
      readback: JSON.stringify({
        ...replacement,
        details: [{ ...readback.details[0], serial: "DEMO-CA-0228" }],
      }),
    }).error,
  );

  const replaced = send("replace-existing-ticket", replacementInput);
  assert.ok(replaced.content, replaced.error);
  const previousCase = JSON.parse(bootstrapped);
  const replacedCase = JSON.parse(replaced.content);
  assert.equal(replacedCase.id, previousCase.id);
  assert.equal(replacedCase.reference, previousCase.reference);
  assert.equal(
    replacedCase.ticketLink.readback.ticketNumber,
    manual.ticketNumber,
  );
  assert.notEqual(
    replacedCase.ticketLink.detailIds[0].id,
    previousCase.ticketLink.detailIds[0].id,
  );
  assert.ok(
    send("replace-existing-ticket", {
      ...replacementInput,
      record: replaced.content,
    }).error,
  );

  const unlinked = send("unlink-existing-ticket", {
    app,
    workspace,
    record: replaced.content,
  });
  assert.ok(unlinked.content, unlinked.error);
  assert.equal(JSON.parse(unlinked.content).id, previousCase.id);
  assert.equal(JSON.parse(unlinked.content).reference, previousCase.reference);
  assert.equal(JSON.parse(unlinked.content).ticketLink, undefined);
  assert.ok(
    bridge()("open-linked-ticket", { app, record: unlinked.content }).error,
  );
  const reopenedUnlinked = bridge()("open-app-record", {
    app,
    workspace,
    record: unlinked.content,
  });
  assert.deepEqual(
    Object.fromEntries(
      reopenedUnlinked.form.fields
        .filter(({ id }: { id: string }) =>
          ["serial", "sales", "ticket"].includes(id),
        )
        .map(({ id, value }: { id: string; value: string }) => [id, value]),
    ),
    { serial: "DEMO-0147", sales: "Juniper J-42", ticket: null },
  );

  const fresh = bridge();
  assert.ok(fresh("create-app-record", { app, workspace }).form);
  assert.ok(fresh("edit", { field: "serial", value: "DEMO-0316" }).changed);
  const freshRecord = fresh("save").content;
  const freshPath = "fixture-created-n7h5q";
  const freshNumber = "DEMO-TK-7403";
  const observedAt = Date.now();
  const freshReadback = {
    ...readback,
    pathId: freshPath,
    ticketNumber: freshNumber,
    observationId: randomUUID(),
    observedAt,
    details: [{ ...readback.details[0], serial: "DEMO-0316" }],
    lookup: {
      request: {
        ...lookup,
        caseId: JSON.parse(freshRecord).id,
        requestId: randomUUID(),
        issuedAt: observedAt - 2000,
        ticketNumber: freshNumber,
      },
      list: {
        ticketNumber: freshNumber,
        pathId: freshPath,
        observedAt: observedAt - 1000,
      },
    },
  };
  const linkFresh = (readback: unknown) =>
    fresh("link-existing-ticket", {
      app,
      workspace,
      record: freshRecord,
      readback: JSON.stringify(readback),
    });
  const result = linkFresh(freshReadback);
  assert.ok(result.content, result.error);
  assert.equal(JSON.parse(result.content).id, JSON.parse(freshRecord).id);
  assert.equal(
    bridge()("open-linked-ticket", { app, record: result.content }).ticketURL,
    "http://127.0.0.1:4176/service-access/fixture-created-n7h5q",
  );
  const refreshed = {
    ...freshReadback,
    observationId: randomUUID(),
    observedAt: Date.now(),
    status: "Closed",
    notes: [
      {
        id: randomUUID(),
        body: "Fictional follow-up complete.\nBoth Sales Models verified.",
        createdAt: observedAt,
      },
    ],
    emails: [
      {
        id: randomUUID(),
        to: "customer@example.test",
        subject: "Fictional follow-up",
        body: "We verified both fictional Sales Models.\nThank you.",
        sentAt: observedAt,
      },
    ],
    details: [
      ...freshReadback.details,
      {
        serial: "DEMO-0148",
        salesModel: "Cedar Q-19",
        status: "Awaiting details",
      },
    ],
    lookup: {
      request: {
        ...freshReadback.lookup.request,
        requestId: randomUUID(),
        pathId: freshPath,
      },
    },
  };
  const updated = fresh("link-existing-ticket", {
    app,
    workspace,
    record: result.content,
    readback: JSON.stringify(refreshed),
  });
  assert.ok(updated.content, updated.error);
  const savedUpdate = JSON.parse(updated.content);
  assert.equal(savedUpdate.id, JSON.parse(freshRecord).id);
  assert.deepEqual(savedUpdate.ticketLink.readback.details, refreshed.details);
  assert.deepEqual(savedUpdate.ticketLink.readback.notes, refreshed.notes);
  assert.deepEqual(
    savedUpdate.ticketLink.detailIds[0],
    JSON.parse(result.content).ticketLink.detailIds[0],
  );
  const reopenedUpdate = bridge();
  assert.ok(
    reopenedUpdate("open-app-record", {
      app,
      workspace,
      record: updated.content,
    }).form,
  );
  assert.deepEqual(
    JSON.parse(reopenedUpdate("save").content).ticketLink.readback.details,
    refreshed.details,
  );
  assert.deepEqual(
    JSON.parse(reopenedUpdate("save").content).ticketLink.readback.notes,
    refreshed.notes,
  );
  assert.deepEqual(
    JSON.parse(reopenedUpdate("save").content).ticketLink.readback.emails,
    refreshed.emails,
  );
  assert.equal(
    JSON.parse(reopenedUpdate("save").content).ticketLink.readback.status,
    "Closed",
  );
  const syncAgain = (changes: Partial<typeof refreshed>) =>
    bridge()("link-existing-ticket", {
      app,
      workspace,
      record: updated.content,
      readback: JSON.stringify({
        ...refreshed,
        observationId: randomUUID(),
        ...changes,
      }),
    });
  const compatible = syncAgain({ notes: undefined, emails: undefined });
  assert.ok(compatible.content, compatible.error);
  assert.deepEqual(
    JSON.parse(compatible.content).ticketLink.readback.notes,
    refreshed.notes,
  );
  assert.deepEqual(
    JSON.parse(compatible.content).ticketLink.readback.emails,
    refreshed.emails,
  );
  assert.ok(syncAgain({ notes: [] }).error);
  assert.ok(
    syncAgain({ notes: [{ ...refreshed.notes[0], body: "Changed." }] }).error,
  );
  assert.ok(
    syncAgain({ notes: [...refreshed.notes, ...refreshed.notes] }).error,
  );
  assert.ok(syncAgain({ emails: [] }).error);
  const [email] = refreshed.emails;
  assert.ok(syncAgain({ emails: [{ ...email, subject: "Changed." }] }).error);
  assert.ok(syncAgain({ emails: [email, email] }).error);
  assert.ok(
    syncAgain({
      emails: [{ ...email, to: "user@example.test, other@example.test" }],
    }).error,
  );
  assert.ok(
    syncAgain({ emails: [{ ...email, sentAt: refreshed.observedAt + 1 }] })
      .error,
  );
  assert.ok(linkFresh({ ...freshReadback, lookup: undefined }).error);
  assert.ok(linkFresh({ ...freshReadback, details: readback.details }).error);
  const otherPath = "fixture-created-v3m2q";
  assert.ok(
    linkFresh({
      ...freshReadback,
      pathId: otherPath,
      lookup: {
        ...freshReadback.lookup,
        list: { ...freshReadback.lookup.list, pathId: otherPath },
      },
    }).error,
  );
});
