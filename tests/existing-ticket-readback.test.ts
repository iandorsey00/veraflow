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
