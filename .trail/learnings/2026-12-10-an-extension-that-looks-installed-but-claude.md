---
title: "An extension that looks installed but shows Install in the Store came with a workspace import: the transfer carries its fields and values, never the install"
author: Claude
date: 2026-12-10
branch: claude/beautiful-babbage-q28yov
cost: { minutes: 25, tokens: 189623 }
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
  - frontend/src/i18n/locales/ar/admin.json
  - frontend/src/i18n/locales/da/admin.json
  - frontend/src/i18n/locales/de/admin.json
---

## Decided
Issue #1515 (10 Dec 2026): a free extension showed "Install" in the Store and was missing from the Installed tab, though its section and scores were on the cards. Cause: the reporter had moved the instance to production with Workspace Transfer (their issue #1435). A bundle carries what an extension added to card types (stamped with the extension key), the values and the calculations, but not the install, its files or the licence. The Store was right; nothing told the admin. The owner chose: a workspace import (preview and result) lists the extensions the workspace uses that are not installed here, with a link to Admin → Extensions; the manual lists installed extensions under what stays behind; the Store tile of an installed extension with a newer version says "Installed X · update available"; guard tests pin that every status except removed counts as installed on both tabs.
Discussion #1514 (10 Dec 2026): a widened Name column snapped back to its minimum. Cause, confirmed against the real grid: width lived only in the saved layout snapshot, whose restore stops at the first drag, and AG Grid re-applies a column definition's width and flex every time the columns are rebuilt (card type switch, column toggle, grid edit, reorder, freeze). The owner chose a personal width per column, kept across card types, reloads and saved views. A saved view overrides it only for columns whose width its author set, and a view stores those widths only. The Columns tab has Reset widths. The snapshot carries sort only.
The reporter of #1515 said the extension had been installed by uploading the bundle file, not through the Store button. The upload path was traced end to end and holds no defect: the cause recorded earlier stands (the workspace reached the instance by Workspace Transfer, or the upload was never applied there). The path is pinned by one test instead of a code change.
- Discussion #1514 (a widened Inventory column snapped back; no hover text on a cut-off name). The owner then asked for every table to behave the same.
- A width the user sets is their own preference, kept per column by the page and stamped onto the column definitions. It is not part of a layout snapshot and, in the Inventory, a saved view only offers the widths its author changed from the default.
- Hover text shows the full text only while the cell is cut off. Cells drawn by a renderer do it themselves; plain cells get it from one listener on the table, so a new table or an extension's table has it with no wiring.
- Reset widths is an icon button with a tooltip, placed before the Columns tab's Reset. The owner found a text button crowded the tab.
- A default sort belongs in the grid's initial state, not on a column definition.
- The owner chose that the Columns tab's existing Reset opens a small menu with two named items, Reset columns and Reset widths. One shared control in every table; an item with nothing to reset is disabled. The row keeps the layout it had before any width control existed.

## Tried and ruled out
- A display bug in the status handling: both tabs read the same rows and only the Uninstall endpoint marks one removed; startup marks a broken install failed, which is still listed.
- A renamed extension key or a fresh release: the store repo shows the key unchanged since 1.0.0 and no release since September.
- Marking an uninstalled extension in the Store ("Uninstalled, data kept"): offered before the cause was known, not picked.
- Manual only: the next admin who migrates would still get no hint in the product.
- Keeping width in the snapshot and re-applying it after every rebuild: smaller, but a saved view would still replace every width, which was half of the complaint.
- Clearing flex with `undefined` or `0` when stamping a width: a column still flexing (a width arriving from a view) keeps flexing. Only `null` works.
- Reset by clearing the stored map alone: a column whose definition has no width of its own stays at the custom width, so reset also puts each column back through the grid.
- AG Grid's own tooltip for the cut-off text: it does not apply "only when cut" to cells with a renderer. A native title set on hover when the text is cut matches the neighbouring cells.
- A difference between an uploaded and a Store-installed extension: both run the same verify, preview and apply steps and write the same install row. Only the audit action name and the stored filename differ; there is no source column, and the key and version always come from the signed manifest.
- A half-installed state: an upload that is verified and previewed but not applied writes no install row, no contributed section and no pack card type. On apply the install row is committed before any content is applied, so a content failure leaves the row listed.
- A boot path that hides the row: missing files or a failed signature turn the row to failed, which both tabs still list. Only Uninstall writes removed.
- The grid's own tooltips for "only when cut off": the option is ignored with browser tooltips and for any cell that has a renderer.
- Keeping widths in the saved layout snapshot (what the decisions table did): the snapshot is re-applied over a newer width.
- Building the whole preferences object from render-time state on each write: two writes in one tick (a resize that makes the grid unpin a frozen column, then the freeze sync) drop the width. A ref holding the latest stored object, merged into on each write, does not.
- A text button "Reset widths" beside Reset: the owner found it crowded the tab.
- An icon-only button with a tooltip: the owner rejected it too. It pushed the count and Clear all onto two lines in a narrow sidebar and showed no name.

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
The repo clone used for the trace was shallow (history from 2026-11-26), so releases older than that were not read. If the symptom returns on an instance whose admin log shows an applied install and no uninstall, the cause is something this trace did not see.

- `backend/app/api/v1/extensions.py` (`_persist_upload`, the list and catalogue filters on `status != "removed"`), `backend/app/services/extensions/installer.py` (`install_bundle`, `uninstall`), `startup.py` (`_reconcile_rows`)
- Test: `test_a_manual_upload_counts_as_installed_only_once_applied` in `backend/tests/api/test_extensions_api.py`
- Audit actions that tell the two apart: `admin.extension.install.uploaded` and `admin.extension.store.installed`
- AG Grid re-applies a column definition's width, flex and sort on every column-definition update. Anything left on the definition comes back after a reorder, freeze, page or sort.
- A stored width equal to the column's default as rendered (clamped to its min / max) is the default, not a choice.
- A test on the real grid that waits on the stored preference and then reads the grid reads the old state, and only CI's race probe shows it. Three gaps cause it: a header's contents are drawn one commit after the header cell; grid events reach the page on a later timer; new column definitions reach the grid in a passive effect after the commit, while the preference is written synchronously. Wait on what the grid holds (the column definition it was given), and run the probe 15 times in a row before trusting a pass, because one pass proves nothing for a timing failure.
- jsdom measures nothing, so "cut off" is only proven by the browser spec.

In the code: `useColumnWidths` + `applyWidths` in `frontend/src/components/grid/`, pipeline `applyOrder(applyFrozen(applyWidths(displayColumns(cols))))`; `cellHoverTitle.ts` installed from `useColumnFreeze`; guard `useColumnWidths.sourceScan.test.ts`; browser check `frontend/e2e/grid-hover-title.spec.ts`; `flex: null` is needed to stop a sized column flexing; probe loop `npm run test:race -- <file>`, delay via `RACE_PROBE_DELAY_MS`.
- Do not add another control to that row; a narrow sidebar has no room for one.
- Reset now also shows when only a width is customised, so a test that expects no Reset must have no custom width either.

In the code: `ColumnsResetMenu` in `frontend/src/components/grid/ColumnsResetMenu.tsx`, used by all ten `*FilterSidebar.tsx`; labels `common:grid.resetColumns` and `common:grid.resetWidths`; exposed to extensions through `frontend/src/lib/extensionHost.tsx`.
