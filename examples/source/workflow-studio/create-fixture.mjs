import { writeFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";

const document = await PDFDocument.create({ updateMetadata: false });
const page = document.addPage([450, 315]);
const form = document.getForm();
page.drawText("Fictional support intake", { x: 34, y: 266, size: 24 });
page.drawText("Ticket ID", { x: 34, y: 215, size: 12 });
form
  .createTextField("Ticket")
  .addToPage(page, { x: 34, y: 177, width: 382, height: 29 });
page.drawText("Summary", { x: 34, y: 147, size: 12 });
const summary = form.createTextField("Summary");
summary.enableMultiline();
summary.addToPage(page, { x: 34, y: 54, width: 382, height: 84 });
summary.setFontSize(12);
form
  .createCheckBox("Blocked")
  .addToPage(page, { x: 34, y: 24, width: 15, height: 15 });
page.drawText("Service is blocked", { x: 57, y: 26, size: 12 });

await writeFile(
  new URL("support-intake.pdf", import.meta.url),
  await document.save(),
);
