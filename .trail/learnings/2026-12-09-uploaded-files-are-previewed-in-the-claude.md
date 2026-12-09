---
title: "Uploaded files are previewed in the browser from the download route: no inline serving, no server conversion, and pdf.js stays inside the security policy"
author: Claude
date: 2026-12-09
branch: claude/gallant-hopper-lx27e1
cost: { minutes: 46, tokens: 423885 }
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

## Tried and ruled out
- The browser's own PDF viewer in a frame: the policy blocks blob: frames and object/embed, so it would need a route serving attachments inline plus a guard-test change, and it behaves differently per browser. Serving attachments inline is still forbidden while SVG and XML uploads are accepted.
- Loosening the policy for pdf.js (blob: worker, WebAssembly): not needed. A same-origin worker file works, and pdf.js falls back to JavaScript decoders for JPEG 2000 and JBIG2 when told not to use WebAssembly. Checked in Chromium against a build served with the production policy: text, scanned, CJK and JPEG 2000 PDFs drew with no policy violation.
- Converting Office files on the server (LibreOffice): contradicts the 8 Dec decision.
- Rendering Markdown: no renderer in the app, and source text needs no sanitiser.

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
