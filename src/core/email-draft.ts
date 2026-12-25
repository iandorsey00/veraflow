import { defaultEmailOrder, type EmailHeader } from "./model";

export const emailDraftLabels = {
  to: "To",
  subject: "Subject",
  cc: "Cc",
  bcc: "Bcc",
  body: "Body",
};

export function isEmailHeader(id: string): id is EmailHeader {
  return defaultEmailOrder.some((header) => header === id);
}

export function emailDraftText(sections: { id: string; text: string }[]) {
  const headers = sections.flatMap(({ id, text }) =>
    isEmailHeader(id)
      ? [`${emailDraftLabels[id]}:${text ? ` ${text}` : ""}`]
      : [],
  );
  const body = sections.find(({ id }) => id === "body")?.text ?? "";
  return `${headers.join("\n")}\n\n${body}`;
}
