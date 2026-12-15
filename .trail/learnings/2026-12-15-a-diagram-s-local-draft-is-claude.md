---
title: "A diagram's local draft is the whole file, written only while there are unsaved changes; a one-page draft once replaced a multi-page diagram on Restore"
author: Claude
date: 2026-12-15
branch: claude/sleepy-babbage-k2k43h
cost: { minutes: 32, tokens: 374887 }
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
  - frontend/e2e/diagram-pages.spec.ts
  - frontend/src/features/diagrams/DiagramEditor.pages.test.tsx
  - frontend/src/features/diagrams/drawio-shapes.graph.test.ts
---

## Decided
Discussion 1526 (15 Dec 2026): a five-page diagram came back with one page after the user edited and saved it the next morning. Reproduced on the real DrawIO with a two-page diagram. The editor's local draft held only the page on screen, was written every 5 seconds whether or not anything had changed, and was written again after a save had removed it. On the next open it never matched the saved file, so Restore was offered; restoring loaded the one page and the next Save stored it over the whole file.
The draft is now the whole file from DrawIO's own Save serialiser, written only while the editor reports unsaved changes. On load it is compared with the saved file page by page, and a one-page draft of a multi-page diagram is thrown away, which also clears the old drafts already sitting in users' browsers.
Checked on the real DrawIO (15 Dec 2026, while fixing discussion 1526): switching pages raised no false "Delete this relation?" prompt, but every card on a page other than the one shown when the editor opened was unlinked into a grey stub as soon as that page was shown, and Save stored it that way. A duplicated page lost its links the same way. The editor's record of which card cells and relation lines are on the canvas was filled once, from the first page; showing another page swaps the model's root with no add or remove event, so the periodic scan took that page's cards for pasted copies.
The editor now re-reads the page on screen whenever the root is swapped, and the overlays, view colours, stale check and sync panel follow it.
The owner decided (15 Dec 2026) not to repair cards that were already unlinked in diagrams saved before the fix; a repair, if wanted, is a separate change.
Deleting a page that holds relation lines stays silent and leaves the inventory relations alone, as deleting a card does.
Code review of the diagram fixes (15 Dec 2026) found the Restore offer still appeared with no user edit: the editor's own passes (view colours, card label rows, logos, the relation-verb self-heal, and the re-application on every page switch) write to the DrawIO model, and DrawIO marks the file changed on any model change. Those writes now carry DrawIO's own "ignore this edit" flag, the one DrawIO puts on a page switch, so opening a diagram or clicking through its pages writes no draft. A view or card-label choice made in our toolbar is the user's change and is marked unsaved where it is picked, since the repaint no longer does it.
Version history assumed the newest version always equals what the diagram holds. It does not after a change that alters the view but not the XML, or after a workspace import. A save or restore now first keeps the outgoing state as a version when no version holds it, and "Current" marks the newest version only while the diagram still holds it.
Save and Exit stays in the editor when the save fails.

## Tried and ruled out
Comparing draft and saved file as strings: the saved file carries wrapper attributes and formatting that differ from a fresh serialisation, so they never match and Restore is offered every time.
Seeding the editor's card and relation tracking from every page of a restored file: cells of a page that is not on screen are not in the live model, so their relation lines would read as deleted and raise a false "Delete this relation?" prompt. Only the page DrawIO shows is seeded.
Repairing stubs by matching their stored name back to a card: a name is not unique, so it risks linking the wrong card. Left out of this change by the owner.
Asking once per relation line when a page is deleted: noisy for a whole page, and a slip would delete real relations.
Saving the unsaved flag before an editor pass and putting it back after: it writes to the flag, so it can unmark a diagram and fights DrawIO's status bar. The ignore flag never touches it.
Flagging an edit whenever the helper runs: a write nested inside a user's update would hide the user's change, and mxGraph keeps an empty edit as the next one, so a flag on an empty edit would hide the next real change. The flag is set only on the outermost update and only when it holds changes.
A new version kind for "state kept before it was replaced": the existing baseline kind fits; only version 1 shows the "Before version history" chip.

## Watch out
- In the embedded editor Ctrl+S is Save and Exit; Ctrl+Shift+S or the Save button saves and stays. A browser test that must keep the editor open after a save needs the second one.
- DrawIO clears its unsaved flag when it posts a save, before our request to the server finishes. If that request fails the flag is set again, or the change would stop being drafted.
- Not tested, inferred from the same mechanism: switching pages in a multi-page diagram with relation lines may raise false "Delete this relation?" prompts.
- A draft is not compared with a newer save made elsewhere; restoring it can roll that save back.

In the code: `frontend/src/features/diagrams/diagramDraft.ts` (`pageCount`, `isPartialDraft`, `isRestorableDraft`, `pageModelXml`); the autosave effect, the load check and `acceptRestore` in `frontend/src/features/diagrams/DiagramEditor.tsx` (`win.__turboUi`, `ui.getFileData(true, null, null, null, true, false, null, null, null, true)`, `ui.editor.modified`, localStorage key `turbo-ea-diagram-draft-<id>`). Pinned DrawIO v32.7.10: `EditorUi.prototype.getFileData` and `getXmlFileData` in `js/diagramly/EditorUi.js`. Tests: `diagramDraft.test.ts`, the "local draft" block in `DiagramEditor.notation.test.tsx`, `frontend/e2e/diagram-draft.spec.ts`.
- The stale check, the sync panel and Sync All only see the page on screen; pending work on another page is listed once that page is shown.
- A line re-read after a page switch has no endpoint names, so a later deletion prompt shows "?" for them, as it does for lines read at load.
- A cell id reused on two pages was covered with test doubles only, not in the browser.

In the code: `frontend/src/features/diagrams/pageSideTables.ts` (`rootSwapWatcher`, `reseedSideTables`); `attachCellLifecycleListeners` (`onRootChanged`) and `attachParentChangeListener` in `frontend/src/features/diagrams/drawio-shapes.ts`; `shownPageEpoch` in `frontend/src/features/diagrams/DiagramEditor.tsx` (`registeredCellIdsRef`, `edgeRelationMapRef`). Tests: `frontend/e2e/diagram-pages.spec.ts`, `DiagramEditor.pages.test.tsx`, `pageSideTables.test.ts`, the root-swap tests in `drawio-shapes.graph.test.ts`.
- Editor passes still land on DrawIO's undo stack: Ctrl+Z right after opening undoes the repaint and marks the diagram changed.
- The local draft still does not carry the view, only the canvas and the notation.
- Any new place where the app, not the user, writes to the model must go through the helper, or the Restore offer comes back.

In the code: `frontend/src/features/diagrams/editorOwnedWrite.ts` (`editorOwnedWrite`, `ignoreEdit`; pinned DrawIO v32.7.10 `graphChangeListener` in `grapheditor/Editor.js`); `changeView`, `changeCardLabels`, `markUserChange`, `applyView`, `refreshCardDisplay`, `saveDiagram` in `frontend/src/features/diagrams/DiagramEditor.tsx`; `record_version`, `_newest_data`, `_current_version_no`, `is_current` in `backend/app/services/diagram_versions.py`. Tests: `editorOwnedWrite.test.ts`, `DiagramEditor.ownedWrites.test.tsx`, `frontend/e2e/diagram-draft.spec.ts`, `backend/tests/services/test_diagram_versions.py`, `backend/tests/api/test_diagram_versions.py`.
