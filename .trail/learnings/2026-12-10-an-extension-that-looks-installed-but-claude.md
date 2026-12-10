---
title: "An extension that looks installed but shows Install in the Store came with a workspace import: the transfer carries its fields and values, never the install"
author: Claude
date: 2026-12-10
branch: claude/beautiful-babbage-q28yov
cost: { minutes: 6, tokens: 49336 }
id: l-3040750d
scope: repo
status: active
replaces: l-618bf5f4
src: agent
touches:
  - backend/app/services/extensions/contribution_guard.py
  - backend/app/services/workspace_io/applier.py
  - backend/app/api/v1/extensions.py
  - docs/admin/workspace-transfer.md
  - frontend/src/components/grid/columnWidths.ts
  - frontend/src/features/inventory/InventoryPage.tsx
  - frontend/src/components/grid/TruncatedText.tsx
---

## Decided
Issue #1515 (10 Dec 2026): a free extension showed "Install" in the Store and was missing from the Installed tab, though its section and scores were on the cards. Cause: the reporter had moved the instance to production with Workspace Transfer (their issue #1435). A bundle carries what an extension added to card types (stamped with the extension key), the values and the calculations, but not the install, its files or the licence. The Store was right; nothing told the admin. The owner chose: a workspace import (preview and result) lists the extensions the workspace uses that are not installed here, with a link to Admin → Extensions; the manual lists installed extensions under what stays behind; the Store tile of an installed extension with a newer version says "Installed X · update available"; guard tests pin that every status except removed counts as installed on both tabs.
Discussion #1514 (10 Dec 2026): a widened Name column snapped back to its minimum. Cause, confirmed against the real grid: width lived only in the saved layout snapshot, whose restore stops at the first drag, and AG Grid re-applies a column definition's width and flex every time the columns are rebuilt (card type switch, column toggle, grid edit, reorder, freeze). The owner chose a personal width per column, kept across card types, reloads and saved views. A saved view overrides it only for columns whose width its author set, and a view stores those widths only. The Columns tab has Reset widths. The snapshot carries sort only.

## Tried and ruled out
- A display bug in the status handling: both tabs read the same rows and only the Uninstall endpoint marks one removed; startup marks a broken install failed, which is still listed.
- A renamed extension key or a fresh release: the store repo shows the key unchanged since 1.0.0 and no release since September.
- Marking an uninstalled extension in the Store ("Uninstalled, data kept"): offered before the cause was known, not picked.
- Manual only: the next admin who migrates would still get no hint in the product.
- Keeping width in the snapshot and re-applying it after every rebuild: smaller, but a saved view would still replace every width, which was half of the complaint.
- Clearing flex with `undefined` or `0` when stamping a width: a column still flexing (a width arriving from a view) keeps flexing. Only `null` works.
- Reset by clearing the stored map alone: a column whose definition has no width of its own stays at the custom width, so reset also puts each column back through the grid.
- AG Grid's own tooltip for the cut-off text: it does not apply "only when cut" to cells with a renderer. A native title set on hover when the text is cut matches the neighbouring cells.

## Watch out
- When a user says something is installed and the product says it is not, look at their earlier issues for a migration or restore before reading more code. That is what found this.
- The warning belongs to the workspace import only. An extension's own content pack runs through the same engine and must not warn about its own stamps.

In the code:
- backend/app/services/extensions/contribution_guard.py: `stamp_of`, `_import_stamp` (an "orphan stamp" names an extension not installed here)
- backend/app/services/workspace_io/applier.py: `_apply_card_types`; `apply_selected` is the content-pack entry
- backend/app/api/v1/extensions.py: `list_extensions`, `store_catalog` filter `Extension.status != "removed"`
- docs/admin/workspace-transfer.md: "A few other things stay behind by design"
- AG Grid reports a double-click auto-size and its auto-size API under the same event source, so a page that calls that API would have its sizes saved as the user's.
- A snapshot or a view saved by an older version lists the width of every fixed column, defaults included.

- frontend/src/components/grid/columnWidths.ts, useColumnWidths.ts (`applyWidths`, `onColumnResized`, `resetWidths`); order in the memo: `applyOrder(applyFrozen(applyWidths(displayColumns(cols))))`
- frontend/src/features/inventory/InventoryPage.tsx: pref `columnWidths`, `applyColumnLayout`, the restore effect strips `width` / `flex`
- frontend/src/components/grid/TruncatedText.tsx, truncatedTitle.ts
- regression tests: useColumnWidths.integration.test.tsx, InventoryWidthPersistence.test.tsx
