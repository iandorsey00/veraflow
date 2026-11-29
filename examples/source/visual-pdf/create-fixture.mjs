import { readFile, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

const document = await PDFDocument.create({ updateMetadata: false });
const front = document.addPage([520, 680]);
front.setCropBox(20, 30, 480, 620);
const scan = await document.embedPng(
  await readFile(new URL("scan.png", import.meta.url)),
);
front.drawImage(scan, { x: 20, y: 30, width: 480, height: 620 });

const routing = document.addPage([440, 700]);
routing.setCropBox(40, 40, 360, 600);
routing.setRotation(degrees(90));
const font = await document.embedFont(StandardFonts.Helvetica);
const ink = rgb(0.08, 0.12, 0.17);
function label(text, x, y, size = 13) {
  routing.drawText(text, {
    x: 40 + y,
    y: 40 + x,
    rotate: degrees(90),
    size,
    font,
    color: ink,
  });
}
function box(x, y, w, h) {
  routing.drawRectangle({
    x: 40 + y,
    y: 40 + x,
    width: h,
    height: w,
    borderWidth: 1,
    borderColor: rgb(0.35, 0.4, 0.48),
  });
}
label("Fictional routing decision", 60, 55, 25);
label("Rotated and cropped routing sheet", 60, 81);
box(60, 108, 36, 36);
box(60, 180, 36, 36);
label("Priority", 114, 132);
label("Standard", 114, 204);
box(60, 270, 480, 43);
label("Routing note", 60, 261);
label("Fictional data only", 60, 337, 11);

await writeFile(
  new URL("shipping.pdf", import.meta.url),
  await document.save(),
);
