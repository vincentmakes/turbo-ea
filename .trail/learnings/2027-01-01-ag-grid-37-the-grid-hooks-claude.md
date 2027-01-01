---
title: "AG Grid 37: the grid hooks were re-anchored to the new DOM, and the drag-fill handle does not follow a scroll until the first fill, on 35 as on 37"
author: Claude
date: 2027-01-01
branch: claude/sharp-cori-mv6vd0
cost: { minutes: 135, tokens: 722680 }
id: l-3ef42d32
scope: repo
status: active
src: agent
touches:
  - frontend/src/components/grid/useColumnFreeze.ts
  - frontend/src/components/grid/useRowGrouping.tsx
  - CHANGELOG.md
  - VERSION
  - docs/admin/extension-authoring.md
  - frontend/UI_GUIDELINES.md
  - frontend/src/components/grid/agGridInternals.sourceScan.test.ts
  - frontend/src/components/grid/cellContextMenu.test.ts
  - frontend/src/components/grid/cellHoverTitle.test.ts
  - frontend/src/components/grid/columnFreezePersistence.test.tsx
---

## Decided
The move from AG Grid 35 to 37 keeps our own column freeze, sticky group bars and drag-fill instead of any Enterprise feature. Every AG Grid element they depend on is now one exported constant, and a guard test fails when an installed version drops one of those names. Tooltips follow AG Grid's new defaults; only the caret in an opened column filter was put back in the value box, because typing straight after opening a filter would otherwise change the operator.
The fill handle now subscribes to the grid's scroll, resize and edit events from the first focused cell, because that event brings the grid API with it. It shows exactly while its corner is on screen: hidden under the header, past the scrollbar, and under a frozen column. During a drag it waits at the edge instead, because it holds the pointer. AG Grid 37's new 8px gap before the header's filter button was taken back out, since it cut column names that fitted before. A browser spec now measures the freeze, the group bars, the fill handle, the filter caret and the cell menu on every pull request.
AG Grid pins to a physical side, so a left pin in Arabic put frozen columns and the checkboxes at the end of the row. `useColumnFreeze` now takes the grid's own direction as an option, `enableRtl`, and pins to the right when it is set. Measured in Chromium on AG Grid 37: in a right-pinned region the checkbox column stays outermost by itself, because AG Grid locks it to the right when the grid runs right to left, and the divider is drawn by the innermost frozen column. A stored layout or saved view never holds a screen side: `storedColumnState` writes "left" for the leading edge in every language, so a view saved in Arabic opens with the same columns frozen in English.

## Tried and ruled out
Cancelling the pinned region's divider with a physical right border: our right-to-left style plugin mirrors it, while AG Grid draws the divider on the right in both directions, so in Arabic it stayed. The logical inline border works both ways. AG Grid's on-screen panel for development warnings was turned off: it covers the rows and puts its text into what tests read.
Subscribing in a mount effect: it runs before the React wrapper has an API, finds none and never runs again. Polling for the API was not needed, as there is no handle before a cell is focused.
Reading the direction from the interface language inside the hook: an extension grid that does not set `enableRtl` is laid out left to right in Arabic too, and its frozen columns would have jumped to the far end. Left out, the option keeps the old left side.

## Watch out
The drag-fill handle subscribes to the grid's scroll and resize events in an effect that runs before the React wrapper has handed over the grid API, and then does not subscribe until a fill has been prepared. This was measured in the test browser on 35 and on 37, so it is older than the upgrade. Row selection rules belong inside the row selection object; beside it AG Grid ignores them, which put group headers into "select all".

In the code: useDragFill.tsx (the effect with the subscriptions list), useRowGrouping.tsx (isRowSelectable, STICKY_*), useColumnFreeze.ts (PINNED_*), agGridInternals.sourceScan.test.ts, lib/agGridSetup.ts.
Two elements rendered side by side by a page (its grid, and the sticky group bar) may not share a React key; both were keyed by writing direction. In browser checks, rows AG Grid is animating out stay in the page for about a second, a closing menu keeps covering the grid while it is already hidden from role queries, and Playwright scrolls the grid by itself when a click is blocked, so a jump in the grid's scroll position can be the test's doing.

In the code: useDragFill.tsx (subscribe, reposition), dragFill.ts (visibleColumnBand), useColumnFreeze.ts (HEADER_FILTER_BUTTON), useRowGrouping.tsx (the bar's key), e2e/grid-customizations.spec.ts.
AG Grid counts a column's `getLeft()` from the right edge when the grid runs right to left, so 0 is the outermost column there. A newly frozen column slides into place, so a browser check has to wait for its position before measuring it.
