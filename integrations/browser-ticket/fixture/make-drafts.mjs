import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const folder = resolve(process.argv[2] ?? "Fictional drafts");
await mkdir(folder, { recursive: true });
for (const [name, routing] of [
  [
    "United States",
    {
      country: "Fictional United States",
      customerState: "California (CA)",
      assignee: "Robin.Example",
    },
  ],
  ["Canada", { country: "Fictional Canada" }],
]) {
  const draft = {
    format: "veraflow-ticket-draft",
    version: 1,
    binding: {
      caseId: randomUUID(),
      detailId: randomUUID(),
      requestId: randomUUID(),
      targetId: "fixture-ticket-v1",
      serial: "DEMO-0147",
      issuedAt: Date.now(),
    },
    fields: {
      customerName: "Ari Example",
      problemDescription: "Fictional display flicker.",
      ticketSource: "Voice",
      brand: "Juniper Labs",
      serviceType: "Assistance",
      serviceMode: "General support",
      region: "Northern zone",
      ...routing,
    },
  };
  await writeFile(
    resolve(folder, `Fictional ${name} ticket.draft.json`),
    JSON.stringify(draft, null, 2) + "\n",
    { flag: "wx" },
  );
}
