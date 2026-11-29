import { writeFile } from "node:fs/promises";
import { PDFDocument, PDFHexString, PDFName, rgb } from "pdf-lib";

const pdf = await PDFDocument.create();
const form = pdf.getForm();
const page = pdf.addPage([490, 525]);
page.drawText("Fictional housing application", { x: 38, y: 474, size: 23 });
page.drawText("VeraFlow Experiment 18", {
  x: 38,
  y: 449,
  size: 11,
  color: rgb(0.3, 0.3, 0.3),
});
const label = (text, y) => page.drawText(text, { x: 38, y, size: 11 });
const position = (y, height = 25) => ({ x: 38, y, width: 390, height });
label("Applicant", 416);
const applicant = form.createTextField("Personal.Applicant");
applicant.addToPage(page, position(384));
applicant.setText("Original Applicant");
label("Budget", 363);
form.createTextField("Housing.Budget").addToPage(page, position(331));
label("Property type", 310);
const property = form.createDropdown("Housing.Property");
property.setOptions(["Apartment", "House"]);
property.addToPage(page, position(278));
property.select("House");
label("Furnishing", 254);
const furnishing = form.createRadioGroup("Housing.Furnishing");
furnishing.addOptionToPage("F", page, { x: 39, y: 216, width: 16, height: 16 });
furnishing.addOptionToPage("U", page, {
  x: 187,
  y: 216,
  width: 16,
  height: 16,
});
page.drawText("Furnished", { x: 61, y: 219, size: 11 });
page.drawText("Unfurnished", { x: 210, y: 219, size: 11 });
furnishing.select("U");
const pets = form.createCheckBox("Housing.Pets");
pets.addToPage(page, { x: 39, y: 183, width: 16, height: 16 });
pets.check();
page.drawText("Pets", { x: 61, y: 186, size: 11 });
label("Review queue", 164);
const queue = form.createOptionList("Review.Queue");
queue.setOptions(["Standard", "Priority"]);
queue.addToPage(page, position(97, 60));
queue.select("Standard");
label("Notes", 78);
const notes = form.createTextField("Review.Notes");
notes.enableMultiline();
notes.addToPage(page, position(22, 48));
form.updateFieldAppearances();
notes.setFontSize(12);
queue.setFontSize(12);
form.updateFieldAppearances();
// Preserve display labels while making the property exports visibly distinct.
property.acroField.setOptions(
  ["APT", "HOUSE"].map((value, index) => ({
    value: PDFHexString.fromText(value),
    display: PDFHexString.fromText(["Apartment", "House"][index]),
  })),
);
property.acroField.dict.set(PDFName.of("V"), PDFHexString.fromText("HOUSE"));
await writeFile(
  new URL("housing.pdf", import.meta.url),
  await pdf.save({ updateFieldAppearances: false }),
);
