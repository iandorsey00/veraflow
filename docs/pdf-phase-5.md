# Phase 5 PDF usability backlog

[简体中文](pdf-phase-5.zh-CN.md)

PDF usability work covers the following items.

- Make the loaded filename clear when a file picker resets, compact the AcroForm mapping layout, list individual choice mappings in review, and offer direct navigation to the registered workflow.
- Check remaining browser-specific help and labels in PDF workflows. Distinguish conditional placements such as Priority and Standard in the editor.
- Use human-readable placement names, page numbers, and conditions in reports. Give skipped operations their own language and distinguish placements evaluated from writes attempted.
- Report short durations more precisely and review the PDF.js install footprint and modularity.

Phase 3C already removed the duplicate template heading, labeled the template hash and destination fingerprint in both PDF modes, added PDF-specific primary review and write labels, and shows a numeric zero when no fields were left unchanged.

The local Phase 5 changes display the loaded filename, collapse the replacement picker, compact mapping rows, list choice pairs and link to the registered revision. Conditional marks display their option labels. New visual execution reports identify placements by form field, page and condition, and count evaluated placements, write attempts and omitted marks separately. Durations below 100 ms use milliseconds. Existing reports still display with their original data. The PDF.js packaging split remains deferred to Phase 6.

Importing settings preserves the loaded filename when the template is the same. A template loaded from storage without a known filename is labeled **Stored PDF**. The destination name remains separate. Placement counters appear in execution reports.
