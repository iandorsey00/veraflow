import {
  readTicketDraft,
  ticketFileLimit,
  validateExistingTicketReadback,
} from "ticket-contract";

export async function loadDraft(file) {
  if (!file || file.size > ticketFileLimit)
    throw Error("invalidTicketExchange");
  return readTicketDraft(
    new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
  );
}

export async function saveObservation(observation) {
  const filename = "veraflow-ticket-readback.json";
  const contents = JSON.stringify(observation, null, 2) + "\n";
  if (typeof window.showSaveFilePicker === "function") {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: "VeraFlow readback JSON",
            accept: { "application/json": [".json"] },
          },
        ],
      });
    } catch (error) {
      if (error.name === "AbortError") return false;
      if (error.name !== "SecurityError" && error.name !== "NotAllowedError")
        throw error;
    }
    if (handle) {
      const file = await handle.createWritable();
      await file.write(contents);
      await file.close();
      return true;
    }
  }
  downloadJSON(contents, filename);
  return true;
}

export function saveExistingTicketReadback(snapshot) {
  const reviewed = validateExistingTicketReadback(snapshot);
  downloadJSON(
    JSON.stringify(reviewed, null, 2) + "\n",
    reviewed.creation
      ? `veraflow-created-ticket-${reviewed.ticketNumber.replace(/[^a-z0-9-]/giu, "-")}.json`
      : "veraflow-existing-ticket-readback.json",
  );
}

function downloadJSON(contents, filename) {
  const url = URL.createObjectURL(
    new Blob([contents], { type: "application/json" }),
  );
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
