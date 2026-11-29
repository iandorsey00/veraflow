# Visual PDF destinations

[简体中文](visual-pdf-destinations.zh-CN.md)

Choose **Workflows → Destination builder → Visual PDF** to place fields on a non-fillable PDF or scan. Select a blank VeraFlow form or registered workflow revision, then upload the PDF. Preview pages locally with **Previous page** and **Next page**. The builder does not need OCR.

Choose a native field, then drag on the page to draw a rectangle. Drag the rectangle to move it or its corner to resize it. **Add placement** creates a rectangle without drawing. Select a placement in the list to edit its field, choose its type, enter precise percentages under **Position and size**, or remove it.

- **Text** uses a single line. **Multiline text** preserves line breaks and can wrap. Choose the font size and horizontal alignment. **Report overflow** stops generation if text will not fit. **Shrink to fit** reduces the font as needed, down to 6 points, then reports overflow.
- **Checkmark** draws a vector mark when a Boolean or choice field matches the selected native value. Place two marks bound to the same field to represent different choices. Nonmatching marks remain blank.
- **Preview populated PDF** uses the same drawing code as generation. Choose a local JSON or JSON5 record for exact sample values, or leave it unset to use fictional values. Sample data is used only for preview and conveys no verification or authorization. Workflow transformations apply to the actual instance, so supply the values you want to see in the preview.

Review, export, and register the placement configuration. To reopen it, choose its registered workflow revision in Visual PDF and select **Open pinned destination**. To import into another worker state folder, upload the identical PDF and optional font, then use **Advanced → Import PDF destination settings**.

## Placement and output contract

Visual destinations use version 2 of `veraflow-pdf-destination`. Each placement references a native field and a one-based page number. Its rectangle stores integer units from 0 through 10,000 relative to the visible page, with the origin at the displayed top-left. The visible page is the CropBox intersected with the MediaBox, with the MediaBox used if the boxes do not intersect. Coordinates follow the displayed right-angle rotation. The order of entries determines drawing order for overlapping placements. Template bytes, placement settings, and the optional appearance font are included in the destination fingerprint. Changes require a new revision and authorization.

Rendering adds page content while keeping the original image and vector streams. The worker stores an intact copy of the template and creates a separate output atomically. It preserves existing outputs on retry. Structural readback reopens the generated document and checks that each added placement stream is present on the expected page. It cannot establish visual accuracy. Open the output in a PDF reader and check placement, visibility, and legibility before completing the instance.

The limits, font options, and recovery behavior for [fillable PDF destinations](pdf-destinations.md) also apply. Visual PDF uses the regular browser only for local preview. Neither OCR nor a browser is needed for worker generation. Complex script shaping and unusual PDF image or font encodings may render differently across readers. Use a font that covers the characters you need and check the populated preview. For PDFs with AcroForm fields, choose **Fillable PDF**.

## Fictional PDF walkthrough

Use a fresh state directory. From the VeraFlow checkout on macOS, run:

```sh
npm ci
vf_state=$(mktemp -d)
./scripts/veraflow workflow-worker --state "$vf_state" --dashboard-port 0
```

Open the dashboard link printed in the terminal. On Windows, use `node scripts/veraflow` to start the worker and supply a new temporary folder to `--state`.

1. **Author and register.** Choose **Visual PDF**, then load [shipping.vf](../examples/source/visual-pdf/shipping.vf) and [shipping.pdf](../examples/source/visual-pdf/shipping.pdf). On page 1, draw placements inside Applicant, Reference, Notes, and Include return envelope. Make Notes multiline and set the envelope mark to `true`. On page 2, place two marks using Routing, one for Priority and one for Standard. Add a Routing note placement. Load [shipping.source.json](../examples/source/visual-pdf/shipping.source.json) as the sample and preview both pages. Return to placements, review, export, and register. The supplied [placement settings](../examples/source/visual-pdf/shipping.pdf-destination.json) can be imported to check exact positions if needed.
2. **Verify, authorize, and generate.** From the registered definition choose **New instance**, load `shipping.source.json`, and independently verify Applicant against `Zoë Chen`. Authorize the exact visual destination fingerprint and queue generation. Expect **six placements checked, zero mismatches, and one skipped mark**.
3. **Inspect the output.** Download the generated PDF. Page 1 should show `Zoë Chen`, `+001.250e2`, two lines of Notes, and the envelope mark. Page 2 should retain its landscape orientation and show the Priority mark and `Return label enclosed`. Standard should be blank. Reopen the original `shipping.pdf` and confirm its fields remain blank.

Focused regression command:

```sh
node --import tsx --test tests/visual-pdf.test.ts tests/pdf-destination.test.ts && npm run test:ui -- --workers=2 visual-pdf pdf-destination
```
