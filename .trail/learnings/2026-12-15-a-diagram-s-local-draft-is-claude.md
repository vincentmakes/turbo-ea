---
title: "A diagram's local draft is the whole file, written only while there are unsaved changes; a one-page draft once replaced a multi-page diagram on Restore"
author: Claude
date: 2026-12-15
branch: claude/sleepy-babbage-k2k43h
cost: { minutes: 17, tokens: 282623 }
id: l-629badca
scope: repo
status: active
src: agent
touches:
  - frontend/e2e/diagram-draft.spec.ts
  - frontend/src/features/diagrams/DiagramEditor.notation.test.tsx
  - frontend/src/features/diagrams/DiagramEditor.tsx
  - frontend/src/features/diagrams/diagramDraft.test.ts
  - frontend/src/features/diagrams/diagramDraft.ts
  - Dockerfile
  - backend/tests/services/test_publish_image_matrix.py
---

## Decided
Discussion 1526 (15 Dec 2026): a five-page diagram came back with one page after the user edited and saved it the next morning. Reproduced on the real DrawIO with a two-page diagram. The editor's local draft held only the page on screen, was written every 5 seconds whether or not anything had changed, and was written again after a save had removed it. On the next open it never matched the saved file, so Restore was offered; restoring loaded the one page and the next Save stored it over the whole file.
The draft is now the whole file from DrawIO's own Save serialiser, written only while the editor reports unsaved changes. On load it is compared with the saved file page by page, and a one-page draft of a multi-page diagram is thrown away, which also clears the old drafts already sitting in users' browsers.

## Tried and ruled out
Comparing draft and saved file as strings: the saved file carries wrapper attributes and formatting that differ from a fresh serialisation, so they never match and Restore is offered every time.
Seeding the editor's card and relation tracking from every page of a restored file: cells of a page that is not on screen are not in the live model, so their relation lines would read as deleted and raise a false "Delete this relation?" prompt. Only the page DrawIO shows is seeded.

## Watch out
- In the embedded editor Ctrl+S is Save and Exit; Ctrl+Shift+S or the Save button saves and stays. A browser test that must keep the editor open after a save needs the second one.
- DrawIO clears its unsaved flag when it posts a save, before our request to the server finishes. If that request fails the flag is set again, or the change would stop being drafted.
- Opening a diagram that holds cards marks it as changed with no user edit (the display passes on load), so a draft and a Restore offer still appear. Harmless for pages now, but not fixed.
- Not tested, inferred from the same mechanism: switching pages in a multi-page diagram with relation lines may raise false "Delete this relation?" prompts.
- A draft is not compared with a newer save made elsewhere; restoring it can roll that save back.

In the code: `frontend/src/features/diagrams/diagramDraft.ts` (`pageCount`, `isPartialDraft`, `isRestorableDraft`, `pageModelXml`); the autosave effect, the load check and `acceptRestore` in `frontend/src/features/diagrams/DiagramEditor.tsx` (`win.__turboUi`, `ui.getFileData(true, null, null, null, true, false, null, null, null, true)`, `ui.editor.modified`, localStorage key `turbo-ea-diagram-draft-<id>`). Pinned DrawIO v32.7.10: `EditorUi.prototype.getFileData` and `getXmlFileData` in `js/diagramly/EditorUi.js`. Tests: `diagramDraft.test.ts`, the "local draft" block in `DiagramEditor.notation.test.tsx`, `frontend/e2e/diagram-draft.spec.ts`.
