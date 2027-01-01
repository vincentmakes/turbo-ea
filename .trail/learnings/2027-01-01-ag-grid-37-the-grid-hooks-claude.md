---
title: "AG Grid 37: the grid hooks were re-anchored to the new DOM, and the drag-fill handle does not follow a scroll until the first fill, on 35 as on 37"
author: Claude
date: 2027-01-01
branch: claude/sharp-cori-mv6vd0
cost: { minutes: 58, tokens: 230401 }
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

## Tried and ruled out
Cancelling the pinned region's divider with a physical right border: our right-to-left style plugin mirrors it, while AG Grid draws the divider on the right in both directions, so in Arabic it stayed. The logical inline border works both ways. AG Grid's on-screen panel for development warnings was turned off: it covers the rows and puts its text into what tests read.
Subscribing in a mount effect: it runs before the React wrapper has an API, finds none and never runs again. Polling for the API was not needed, as there is no handle before a cell is focused.

## Watch out
The drag-fill handle subscribes to the grid's scroll and resize events in an effect that runs before the React wrapper has handed over the grid API, and then does not subscribe until a fill has been prepared. This was measured in the test browser on 35 and on 37, so it is older than the upgrade. Row selection rules belong inside the row selection object; beside it AG Grid ignores them, which put group headers into "select all".

In the code: useDragFill.tsx (the effect with the subscriptions list), useRowGrouping.tsx (isRowSelectable, STICKY_*), useColumnFreeze.ts (PINNED_*), agGridInternals.sourceScan.test.ts, lib/agGridSetup.ts.
Two elements rendered side by side by a page (its grid, and the sticky group bar) may not share a React key; both were keyed by writing direction. In browser checks, rows AG Grid is animating out stay in the page for about a second, a closing menu keeps covering the grid while it is already hidden from role queries, and Playwright scrolls the grid by itself when a click is blocked, so a jump in the grid's scroll position can be the test's doing.

In the code: useDragFill.tsx (subscribe, reposition), dragFill.ts (visibleColumnBand), useColumnFreeze.ts (HEADER_FILTER_BUTTON), useRowGrouping.tsx (the bar's key), e2e/grid-customizations.spec.ts.
