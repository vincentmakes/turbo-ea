---
title: "The Excel import compares a workbook with cards it loads itself from the server, never with the rows the Inventory grid is showing"
author: Claude
date: 2026-12-04
branch: claude/gracious-sagan-44axom
cost: { minutes: 27, tokens: 101007 }
id: l-57c09316
scope: repo
status: active
replaces: l-b7610d5d
src: agent
touches:
  - CHANGELOG.md
  - VERSION
  - docs/guide/inventory.ar.md
  - docs/guide/inventory.da.md
  - docs/guide/inventory.de.md
  - docs/guide/inventory.es.md
  - docs/guide/inventory.fr.md
  - docs/guide/inventory.it.md
  - docs/guide/inventory.md
  - docs/guide/inventory.pt.md
---

## Decided
Issue #1488: a workbook exported under one Inventory filter and imported under another listed every row as a new card, because the import dialog was handed the grid's rows (narrowed by card type, search, view, and capped at 10,000) as "the cards that exist". The owner approved (4 Dec 2026) that the dialog loads its own reference cards: every active card of the card types the workbook names, plus any card the file names by id (any status), plus those cards' ancestors. The grid's rows are no longer passed in.

A row's id matches its card whatever its status. Parents follow three rules, added after review:
- An archived card is never picked as a new parent, by path or by id. A row that tries gets its own error naming the archived parent.
- A row matched by id keeps the parent it already has when the file still names it: the stored parent sits at that path, or the file's row at that path is the stored parent.
- The "archived" warning shows only on a row the file changes.

## Tried and ruled out
- Putting archived cards in the name-and-parent lookup with "active wins": an active orphan was re-parented under an archived card, and an untouched archived-view export moved children to a newer active card of the same name.
- Keeping the grid's rows and topping them up: the result still depended on the filter.
- A new backend endpoint: the card list already takes several types, pages and ids.

## Watch out
- If the reference cards cannot be loaded the import stops with a message. An empty list turns every row into a create, which is this bug.
- A filtered export cuts a parent path at an ancestor it did not export. The stored-parent rule is what keeps such a file a no-op; do not remove it as redundant.
- The grid's selected card type is loaded only when a sheet really falls back to it (no type in the sheet name, empty type cell). Loading it always pages in every card of that type for nothing.
- The dialog's file load has many awaits: a generation token drops the result of an older pick or a cancelled load.
- Left as is: relation cells on a row matched to an archived card are previewed as additions and a removed target is not deleted; a failed relations lookup still compares against nothing.

In the code:
- `frontend/src/features/inventory/importReferenceCards.ts` (`loadImportReferenceCards`), called from `ImportDialog.tsx` (`loadFile`, `fileGeneration`).
- `frontend/src/features/inventory/excelImport.ts`: `indexCardsByPath` (`byPath` active only, `keys` any status), `keepsStoredParent` and `import.errors.parentArchived` in `validateImport`.
- `backend/app/api/v1/cards.py` `list_cards`: active only unless `ids` is given.
