---
title: "Uploaded files are previewed in the browser from the download route: no inline serving, no server conversion, and pdf.js stays inside the security policy"
author: Claude
date: 2026-12-09
branch: claude/gallant-hopper-lx27e1
cost: { minutes: 81, tokens: 651007 }
id: l-51edff7f
scope: repo
status: active
src: agent
touches:
  - frontend/src/lib/filePreview.ts
  - frontend/src/lib/fileDownload.ts
  - frontend/src/components/filePreview/sheetData.ts
  - frontend/src/components/filePreview/pdfjs.ts
  - frontend/src/components/filePreview/ImagePreview.tsx
  - frontend/src/components/filePreview/PreviewUnavailable.tsx
  - frontend/src/components/filePreview/TextPreview.tsx
  - frontend/src/components/filePreview/PreviewLoading.tsx
  - frontend/src/components/filePreview/SheetPreview.tsx
  - frontend/src/components/filePreview/PdfPreview.tsx
---

## Decided
The owner asked (9 Dec 2026) to preview uploaded resource files, PDF and pictures at minimum. A preview is rendered in the browser from the bytes the ordinary download route already serves, in one shared dialog used by the card Resources tab, the admin Resources grid and a decision's Files section. So there is no backend change: permissions stay those of a download, the download routes keep sending files as attachments, and the backend still never opens an upload (the 8 Dec decision holds).

The owner chose, when asked:
- PDF through a bundled pdf.js, loaded only when a PDF is opened, with no change to the Content-Security-Policy.
- First release covers pictures, PDF, text (TXT, Markdown, JSON, XML shown as source) and spreadsheets (CSV, XLSX, XLS, ODS). Word is a follow-up.
- Clicking a file's name opens the preview when the format has one and downloads otherwise; the download button stays.

Word, PowerPoint, OpenDocument text, mail and archives stay download-only: nothing in a browser renders them well.
- pdf.js is imported from its legacy build (library and worker). The default build of pdfjs-dist 6.x calls Map.prototype.getOrInsertComputed, Math.sumPrecise and Promise.try with no polyfill, so a browser about a year old draws no page while the rest of the app works. The legacy build stays inside the production CSP: checked in Chromium with zero violations.
- A CSV is parsed by a small parser of our own, never by SheetJS. Given text, SheetJS guesses a format from the first characters before trying CSV: a header starting TABLE_NAME is read as DIF and comes back as an empty sheet, ID as SYLK, "<" as HTML.
- Which spreadsheet reader a file gets is decided by its leading bytes (zip or OLE2 = workbook, anything else = delimited text), not the stored MIME type. A .csv stored before MIME types were canonical can carry application/vnd.ms-excel, and SheetJS decodes CSV bytes as Latin-1 (accents garbled).
- JSON in the text preview is re-indented token by token after JSON.parse only validates it. A preview must show what the file says.
- A PDF page's canvas is capped at 16 million pixels and 16,000 per side by lowering the pixel ratio; the canvas is CSS-sized so it only gets softer.
- Zooming a PDF scales the scroll position by new scale / old scale, and the scroll box reserves its scrollbar gutter.

## Tried and ruled out
- The browser's own PDF viewer in a frame: the policy blocks blob: frames and object/embed, so it would need a route serving attachments inline plus a guard-test change, and it behaves differently per browser. Serving attachments inline is still forbidden while SVG and XML uploads are accepted.
- Loosening the policy for pdf.js (blob: worker, WebAssembly): not needed. A same-origin worker file works, and pdf.js falls back to JavaScript decoders for JPEG 2000 and JBIG2 when told not to use WebAssembly. Checked in Chromium against a build served with the production policy: text, scanned, CJK and JPEG 2000 PDFs drew with no policy violation.
- Converting Office files on the server (LibreOffice): contradicts the 8 Dec decision.
- Rendering Markdown: no renderer in the app, and source text needs no sanitiser.
- JSON.stringify(JSON.parse(text), null, 2) for the JSON preview: rounds integers past 2^53, turns 1.0 into 1 and drops a repeated key.
- XLSX.read(text, { type: "string", raw: true }) for CSV: the format sniffing above; there is no option that forces CSV.
- IntersectionObserver with the default root and a rootMargin to draw pages ahead: the pages sit in a nested overflow box, which clips each target before the margin applies, so every page arrived blank. The root must be the scroll box.
- Sizing the canvas as page size x zoom x device pixel ratio: an A1 drawing at 400% on a 2x screen asks for 257 million pixels and comes out blank; iOS Safari refuses a canvas past about 16.7 million.
- Moving the workbook parse to a web worker in this change: not done. SheetJS still unpacks a whole workbook before sheetRows applies, so a very large XLSX blocks the tab for seconds. Known limit.

## Watch out
- The Vite dev server sends no Content-Security-Policy. A change to the PDF preview has to be checked against a production build served with the real header, or it will pass locally and break when deployed.
- The static server caches .js for a year, so pdf.js' data files sit under a path that carries its version. An un-versioned path would serve a stale decoder after an upgrade.
- nginx may not serve .mjs as JavaScript, so the worker is emitted as .js through Vite's worker import, not copied as the .mjs the package ships.
- MUI gives a dialog's title bar the dialog's label id. A title bar holding buttons then names the dialog after all of them, so the bar gets its own id.
- jsdom's Blob has no arrayBuffer(); the test setup adds it.
- pdf.js refuses a second render into a canvas whose cancelled render has not finished, so a page's canvas is replaced on every zoom change.

In the code:
- frontend/src/lib/filePreview.ts (previewKindFor), frontend/src/lib/fileDownload.ts
- frontend/src/components/filePreview/ (FilePreviewDialog, pdfjs.ts, sheetData.ts)
- frontend/vite.config.ts (pdfjsAssets plugin, worker.format "es")
- .claude/rules/uploads.md, "Previewing an uploaded file"
- Measuring the fit-to-width scale from a scroll box's clientWidth without scrollbar-gutter: stable loops on classic scrollbars: the bar appears, the box narrows, the page shrinks and fits, the bar goes, and so on every frame.
- AG Grid virtualises columns: in the admin Resources grid at 1440 px the Actions column is not in the DOM until scrolled to, so a browser script must click the file name or scroll the grid first.
- A scratch Postgres data directory under the session scratchpad stops being reachable by the postgres user when the scratchpad's parent goes back to mode 0700; keep it under /var/lib/postgresql instead.

- frontend/src/components/filePreview/pdfjs.ts (pdfjs-dist/legacy/build/pdf.mjs, pdf.worker.min.mjs?worker&url), pdfZoom.ts (backingRatio, MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE), PdfPreview.tsx (root: scrollRef.current, scrollbarGutter, drawnScale)
- frontend/src/components/filePreview/delimitedText.ts (parseDelimited, detectDelimiter), sheetData.ts (isWorkbookContainer, MAX_DELIMITED_BYTES)
- frontend/src/lib/filePreview.ts (prettyJson)
- .claude/rules/uploads.md, section "Previewing an uploaded file"
