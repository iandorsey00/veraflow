import {
  degrees,
  PDFArray,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import {
  pdfDigest,
  pdfPlacementScale,
  type PdfPlacement,
} from "./pdf-destination-spec";

export function visualPage(page: PDFPage) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const w = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const h = Math.min(media.y + media.height, crop.y + crop.height) - y;
  // PDF readers use the intersection of the CropBox and MediaBox and
  // fall back to the MediaBox when those rectangles do not intersect.
  const box = w > 0 && h > 0 ? { x, y, width: w, height: h } : media;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const unit =
    page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
  if (
    !Object.values(box).every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0 ||
    rotation % 90 !== 0 ||
    !Number.isFinite(unit) ||
    unit <= 0
  )
    throw Error("pdfPageGeometry");
  return { ...box, rotation, unit };
}

export function placementArea(page: PDFPage, box: PdfPlacement["box"]) {
  const view = visualPage(page);
  const sideways = view.rotation % 180 !== 0;
  const width = sideways ? view.height : view.width;
  const height = sideways ? view.width : view.height;
  const x = (width * box.x) / pdfPlacementScale;
  const y =
    (height * (pdfPlacementScale - box.y - box.height)) / pdfPlacementScale;
  return {
    width: (width * box.width) / pdfPlacementScale,
    height: (height * box.height) / pdfPlacementScale,
    rotation: view.rotation,
    unit: view.unit,
    // The editor measures down from the rendered top-left. The drawing space
    // measures up from its bottom-left and is rotated into PDF user space.
    point(dx: number, dy: number) {
      const u = x + dx;
      const v = y + dy;
      switch (view.rotation) {
        case 90:
          return { x: view.x + view.width - v, y: view.y + u };
        case 180:
          return { x: view.x + view.width - u, y: view.y + view.height - v };
        case 270:
          return { x: view.x + v, y: view.y + view.height - u };
        default:
          return { x: view.x + u, y: view.y + v };
      }
    },
  };
}

function wrapLine(line: string, fits: (input: string) => boolean) {
  const lines: string[] = [];
  let current = "";
  for (const word of line.match(/\s+|\S+/gu) ?? []) {
    if (fits(current + word)) {
      current += word;
      continue;
    }
    if (current) {
      lines.push(current);
      current = "";
    }
    for (const char of word) {
      if (!fits(current + char) && current) {
        lines.push(current);
        current = "";
      }
      current += char;
    }
  }
  lines.push(current);
  return lines;
}

function layout(
  font: PDFFont,
  value: string,
  row: Extract<PdfPlacement, { fontSize: number }>,
  width: number,
  height: number,
  unit: number,
) {
  const trySize = (size: number) => {
    const measure = (text: string) => font.widthOfTextAtSize(text, size);
    const paragraphs = value.split("\n");
    const lines = row.wrap
      ? paragraphs.flatMap((line) =>
          wrapLine(line, (text) => measure(text) <= width),
        )
      : paragraphs;
    const fullHeight = font.heightAtSize(size);
    const ascent = font.heightAtSize(size, { descender: false });
    const leading = fullHeight * 1.2;
    const widths = lines.map(measure);
    return widths.some((line) => line > width) ||
      fullHeight + (lines.length - 1) * leading > height
      ? undefined
      : { lines, widths, leading, ascent, size };
  };
  const size = row.fontSize / unit;
  const full = trySize(size);
  if (full) return full;
  if (row.fit !== "shrink") throw Error("pdfTextOverflow");
  let low = 6 / unit;
  let high = size;
  let best = trySize(low);
  if (!best) throw Error("pdfTextOverflow");
  for (let index = 0; index < 10; index++) {
    const mid = (low + high) / 2;
    const candidate = trySize(mid);
    if (candidate) {
      best = candidate;
      low = mid;
    } else high = mid;
  }
  return best;
}

export type OverlayProof = { page: number; stream: PDFRef; digest: string };

export function drawPlacement(
  page: PDFPage,
  row: PdfPlacement,
  value: string,
  font: PDFFont,
  checkCharacters: (value: string) => void,
): OverlayProof | undefined {
  const area = placementArea(page, row.box);
  if (row.kind === "mark") {
    if (value !== row.equals) return;
    const edge = Math.min(area.width, area.height);
    const x = (area.width - edge) / 2;
    const y = (area.height - edge) / 2;
    const a = area.point(x + edge * 0.15, y + edge * 0.5);
    const b = area.point(x + edge * 0.39, y + edge * 0.26);
    const c = area.point(x + edge * 0.85, y + edge * 0.78);
    page.resetPosition();
    page.drawLine({ start: a, end: b, thickness: edge * 0.085 });
    page.drawLine({ start: b, end: c, thickness: edge * 0.085 });
  } else {
    if (value.length > 4096) throw Error("pdfTextOverflow");
    if (
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value.replaceAll("\n", "")) ||
      (row.kind === "text" && value.includes("\n"))
    )
      throw Error("pdfUnsupportedText");
    checkCharacters(value);
    const pad = 2 / area.unit;
    const width = area.width - 2 * pad;
    const height = area.height - 2 * pad;
    if (width <= 0 || height <= 0) throw Error("pdfTextOverflow");
    const sized = layout(font, value, row, width, height, area.unit);
    page.resetPosition();
    for (const [index, text] of sized.lines.entries()) {
      const spare = width - sized.widths[index];
      const offset =
        row.align === "right" ? spare : row.align === "center" ? spare / 2 : 0;
      page.drawText(text, {
        ...area.point(
          pad + offset,
          pad + height - sized.ascent - index * sized.leading,
        ),
        rotate: degrees(area.rotation),
        size: sized.size,
        font,
      });
    }
  }
  // A new stream for each placement gives readback independent page membership
  // and bytes to check without relying on text extraction or raster comparison.
  const streams = page.node.Contents();
  const stream =
    streams instanceof PDFArray ? streams.get(streams.size() - 1) : streams;
  if (!(stream instanceof PDFRef)) throw Error("pdfGenerationFailed");
  return {
    page: row.page,
    stream,
    digest: pdfDigest(page.doc.context.lookup(stream, PDFStream).getContents()),
  };
}

export function checkOverlay(doc: PDFDocument, proof: OverlayProof) {
  const page = doc.getPages()[proof.page - 1];
  const streams = page?.node.Contents();
  const references =
    streams instanceof PDFArray ? streams.asArray() : [streams];
  if (!references.some((ref) => ref === proof.stream)) return false;
  const stream = doc.context.lookupMaybe(proof.stream, PDFStream);
  return !!stream && pdfDigest(stream.getContents()) === proof.digest;
}
