---
title: "AG Grid 37: the grid hooks were re-anchored to the new DOM, and the drag-fill handle does not follow a scroll until the first fill, on 35 as on 37"
author: Claude
date: 2027-01-01
branch: claude/sharp-cori-mv6vd0
cost: { minutes: 29, tokens: 104560 }
id: l-3ef42d32
scope: repo
status: active
src: agent
touches:
  - frontend/src/components/grid/useColumnFreeze.ts
  - frontend/src/components/grid/useRowGrouping.tsx
---

## Decided
The move from AG Grid 35 to 37 keeps our own column freeze, sticky group bars and drag-fill instead of any Enterprise feature. Every AG Grid element they depend on is now one exported constant, and a guard test fails when an installed version drops one of those names. Tooltips follow AG Grid's new defaults; only the caret in an opened column filter was put back in the value box, because typing straight after opening a filter would otherwise change the operator.

## Tried and ruled out
Cancelling the pinned region's divider with a physical right border: our right-to-left style plugin mirrors it, while AG Grid draws the divider on the right in both directions, so in Arabic it stayed. The logical inline border works both ways. AG Grid's on-screen panel for development warnings was turned off: it covers the rows and puts its text into what tests read.

## Watch out
The drag-fill handle subscribes to the grid's scroll and resize events in an effect that runs before the React wrapper has handed over the grid API, and then does not subscribe until a fill has been prepared. This was measured in the test browser on 35 and on 37, so it is older than the upgrade. Row selection rules belong inside the row selection object; beside it AG Grid ignores them, which put group headers into "select all".

In the code: useDragFill.tsx (the effect with the subscriptions list), useRowGrouping.tsx (isRowSelectable, STICKY_*), useColumnFreeze.ts (PINNED_*), agGridInternals.sourceScan.test.ts, lib/agGridSetup.ts.
