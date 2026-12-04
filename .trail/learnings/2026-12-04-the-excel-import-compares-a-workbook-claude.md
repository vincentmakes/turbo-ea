---
title: "The Excel import compares a workbook with cards it loads itself from the server, never with the rows the Inventory grid is showing"
author: Claude
date: 2026-12-04
branch: claude/gracious-sagan-44axom
cost: { minutes: 8, tokens: 158941 }
id: l-b7610d5d
scope: repo
status: active
src: agent
touches:
  - frontend/src/features/inventory/InventoryPage.tsx
  - backend/app/api/v1/cards.py
  - frontend/src/api/cardsByIds.ts
  - frontend/src/features/inventory/ImportDialog.tsx
---

## Decided
Issue #1488: a workbook exported under one Inventory filter and imported under another listed every row as a card to create. The import dialog was handed the grid's rows as "the cards that exist", and those rows are whatever the server returned for the current card type, search, approval status, archived view, "mine", orphaned, stale, origin and query view, capped at 10,000. The owner approved (4 Dec 2026) that the dialog loads its own reference cards, scoped by what the workbook contains: every active card of the workbook's card types, plus any card the file names by id that this did not return, plus those cards' ancestors. The grid's rows are no longer passed in at all, so the defect cannot come back through that prop.

A row's id now matches its card whatever the card's status, in every view. An archived card is updated in place and the preview says so; before, it matched only while the grid was in the archived view and was "created as new" otherwise.

## Tried and ruled out
- Keeping the grid's rows and adding the missing cards to them: the result would still depend on the filter in edge cases (an archived parent visible only in the archived view).
- One request for active and archived cards of the types together: an archived card would then sit in the name-and-parent index beside an active one of the same name and cause false "ambiguous parent" warnings.
- A new backend endpoint: not needed, the card list already takes several types, pages, and a list of ids.

## Watch out
- If the reference cards cannot be loaded, the import must stop with a message. Falling back to an empty list turns every row into a create, which is this same bug.
- The card list returns active cards only unless ids are given; with ids it returns any status. That is why archived cards arrive through the by-id step.
- A cross-instance workbook names thousands of ids that do not exist here, so the by-id lookups are batched and run a few at a time: the backend has 30 database connections in all.
- Relation targets were moved to the server earlier for the same reason; card matching had been left on the grid's rows.

In the code:
- `frontend/src/features/inventory/importReferenceCards.ts` (`loadImportReferenceCards`), called from `ImportDialog.tsx` `handleFile`.
- `frontend/src/features/inventory/InventoryPage.tsx`: `<ImportDialog>` no longer takes `existingCards`; `loadData` shows which filters the server applies to the grid.
- `backend/app/api/v1/cards.py` `list_cards`: `type` (comma-separated), `page`, `ids`, and the ACTIVE default.
- `frontend/src/api/cardsByIds.ts` `fetchCardsByIds` for id lookups.
