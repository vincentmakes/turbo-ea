---
title: "The dependency view draws ArchiMate on screen as a per-user View option, Standard by default"
author: Claude
date: 2026-12-08
branch: claude/practical-edison-88u87s
cost: { minutes: 53, tokens: 306974 }
id: l-58f71eb0
scope: repo
status: active
src: agent
touches:
  - frontend/src/features/reports/ldvDisplaySettings.ts
  - frontend/src/features/reports/ldvViewModel.ts
  - frontend/src/features/reports/LdvArchimateMarkers.tsx
  - frontend/src/features/reports/ldvArchimateEdges.ts
  - frontend/scripts/gen-archimate-icons.mjs
  - frontend/src/lib/archimateNodeShapes.ts
  - ".claude/rules/diagrams.md"
---

## Decided
On 2026-12-08 the owner reversed the earlier rule that the Layered Dependency View stays in house notation on screen. The view now has a View option "Notation" (`settings.notation`, `ldvDisplaySettings.ts`): Standard by default, ArchiMate on request. It is kept per user in the browser with the other view options and is not stored in a saved report.

The owner made two choices about how an ArchiMate card looks:
- A timeline state recolours the stencil's own outline (`archimateOutline` in `ldvViewModel.ts`) rather than drawing a separate border.
- The card carries the element glyph top-right and the lifecycle dot top-left, with no logo and no card-type icon, as on an ArchiMate diagram.

Shapes, relationship markers and line dashes are generated from the pinned DrawIO by `npm run gen:archimate-icons` into `lib/archimateNodeShapes.ts`. They hold no colours (paint roles only, filled from tokens at render time), and nothing is drawn by hand.

## Tried and ruled out
- Shortening the edge path under a marker: markers are painted on top of the full path instead, and hollow ones get an opaque paper backdrop.
- SVG `<marker>` defs.
- Scaling up the 36×24 admin preview icons to card size.
- Loading DrawIO at runtime to draw the shapes.
- Letting state dashes or Line style apply on a mapped line: the ArchiMate dash always wins. A planned, ended or severed relation shows only through colour and opacity.

## Watch out
- The demo metamodel maps every relation type, so the browser test never sees an unmapped LDV line. That case is covered by unit tests only (`ldvArchimateEdges.test.ts`, `ldvLineStyle.test.ts`).
- The marker scale 1.4 (`LDV_ARCHIMATE_MARKER_SCALE`) was chosen by eye.
- DrawIO draws the `open` end used by Serving unfilled. That is DrawIO's own rendering, not a bug.

In the code: `frontend/src/features/reports/ldvViewModel.ts` (`ldvCardLook`, `archimateOutline`), `frontend/src/features/reports/ldvArchimateEdges.ts`, `frontend/src/features/reports/LdvArchimateMarkers.tsx`, `frontend/src/lib/archimate.ts` (`archimateTargetEnds`), `frontend/scripts/gen-archimate-icons.mjs`, `.claude/rules/diagrams.md`
