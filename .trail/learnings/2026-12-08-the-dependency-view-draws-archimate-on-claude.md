---
title: "The dependency view draws ArchiMate on screen as a per-user View option, Standard by default"
author: Claude
date: 2026-12-08
branch: claude/practical-edison-88u87s
cost: { minutes: 238, tokens: 1182654 }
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
  - frontend/src/features/reports/LayeredDependencyView.tsx
  - frontend/src/features/reports/archimateSvg.ts
  - frontend/src/lib/archimate.test.ts
---

## Decided
On 2026-12-08 the owner reversed the earlier rule that the Layered Dependency View stays in house notation on screen. The view now has a View option "Notation" (`settings.notation`, `ldvDisplaySettings.ts`): Standard by default, ArchiMate on request. It is kept per user in the browser with the other view options and is not stored in a saved report.

The owner made two choices about how an ArchiMate card looks:
- A timeline state recolours the stencil's own outline (`archimateOutline` in `ldvViewModel.ts`) rather than drawing a separate border.
- The card carries the element glyph top-right and the lifecycle dot top-left, with no logo and no card-type icon, as on an ArchiMate diagram.

Shapes, relationship markers and line dashes are generated from the pinned DrawIO by `npm run gen:archimate-icons` into `lib/archimateNodeShapes.ts`. They hold no colours (paint roles only, filled from tokens at render time), and nothing is drawn by hand.
- The Layered Dependency View skips its display-data patch only when the live nodes already carry the very `cardDisplayData` they were built with (`displayAppliedRef`). The old one-shot `skipPatchRef`, set on every rebuild, outlived a rebuild that changed the layout alone (Show relationship values, Aggregate relations, hiding a relation type that drops no card) and swallowed the next display change: a Notation switch then decorated the lines but left every card in the old notation. This bug was on main before the ArchiMate option made it visible.
- Switching a card between the house look and an ArchiMate stencil changes its CSS border (1.5 to 2px versus none) but not its size, and React Flow measures a node's handles only on mount and resize. The view calls `updateNodeInternals` for exactly the cards present before and after whose look flipped (`flippedCardLooks`); a card that arrives is measured by its mount, so navigating, expanding or filtering re-measures nothing. Without it, lines ended where the previous notation's handles were, and verb labels sat up to about 1px (flow units) away from where a fresh load puts them.
- A stencil card draws no used-handle dots: the dot sat on every marker's tip and on Assignment's ball. Markers are moved back by `markerOverhang`, read from the marker geometry, so a marker centred on its terminal (the oval) stays wholly outside the card.
- React Flow ends an edge on the OUTER edge of its 5px handle, 2.5px outside the card; on a house card the used-handle dot bridges that gap. With the dots gone from stencils every line stopped 2.5px short (measured in the browser: 136 of 136 path ends at 2.5 flow units). The drawn path is extended by a collinear piece to the outline at each stencil end (`extendPathToOutline`), not the routed endpoints, so routing and label placement do not move. The edge reads 'is this end a stencil' from React Flow's store (`useStore` + `isStencilCard`), not edge data, so Standard edges stay the very same objects.
- `markerOverhang` parses marker path data per command (absolute M / L / Z) and throws on anything else; `archimateNodeShapes.test.ts` asserts the generated markers use only those.
PR #1503's Frontend Mutation Tests run scored 31.4%: 1,069 survivors were the generated `lib/archimateNodeShapes.ts` tables, static mutants whose only covering test is `extensionHost.test.tsx`'s loadDependencyView (it imports the LDV inside a test body, so Stryker's `ignoreStatic` treats them as hybrid and runs only that test with the mutant switched on after the table was built). The fix is a digest, not an exclusion: the generator writes `ARCHIMATE_NODE_SHAPES_DIGEST` (SHA-256 of a key-sorted JSON of the four tables) and `archimateNodeShapes.test.ts` loads the module fresh (`vi.resetModules()` + `import()`) and recomputes it, which also fails a hand edit or bad merge of the generated file. Other module-level constants got one fresh-import case each in their own test file, asserting what the constant drives.

## Tried and ruled out
- Shortening the edge path under a marker: markers are painted on top of the full path instead, and hollow ones get an opaque paper backdrop.
- SVG `<marker>` defs.
- Scaling up the 36×24 admin preview icons to card size.
- Loading DrawIO at runtime to draw the shapes.
- Letting state dashes or Line style apply on a mapped line: the ArchiMate dash always wins. A planned, ended or severed relation shows only through colour and opacity.
- Pinning the stencil's dot through `sx`: the RTL emotion cache (`stylis-plugin-rtl`) flips `left` to `right`, and the stencil svg is not mirrored, so the dot landed on the glyph. It is an inline `style` now.
- Lifting the text block above the stencil with `position: relative`: as the last child it stacked over the connection-change icons and stole their hover titles. The stencil sits at `z-index: -1` inside the card's `isolation: isolate` instead.

## Watch out
- The demo metamodel maps every relation type, so the browser test never sees an unmapped LDV line. That case is covered by unit tests only (`ldvArchimateEdges.test.ts`, `ldvLineStyle.test.ts`).
- The marker scale 1.4 (`LDV_ARCHIMATE_MARKER_SCALE`) was chosen by eye.
- DrawIO draws the `open` end used by Serving unfilled. That is DrawIO's own rendering, not a bug.

In the code: `frontend/src/features/reports/ldvViewModel.ts` (`ldvCardLook`, `archimateOutline`), `frontend/src/features/reports/ldvArchimateEdges.ts`, `frontend/src/features/reports/LdvArchimateMarkers.tsx`, `frontend/src/lib/archimate.ts` (`archimateTargetEnds`), `frontend/scripts/gen-archimate-icons.mjs`, `.claude/rules/diagrams.md`
- In jsdom, `getComputedStyle` does read emotion's rules, including what the RTL cache flips, so render under `<CacheProvider value={rtlCache}>` to test RTL placement.
- Vitest runs a SKIPPED describe's body to collect it. A `describeSourceScan` that read `backend/...` in its body (not inside an `it`) threw at collection in Stryker's sandbox, which has no `backend/` beside the frontend copy, and Stryker silently dropped the whole file: `src/lib/archimate.test.ts` killed nothing, so mutants its assertions plainly pin (archimate.ts L382/384/406) survived. Read files inside the `it`. Check a file is in the run: its path appears in `mutation.json`'s `testFiles`.
- Reproduce the sandbox without Stryker: copy `src`, the configs and VERSION into a scratch dir, symlink node_modules, run `npx vitest run --config vitest.stryker.config.ts <file>` there.
- A static mutant is only killed by the test that re-evaluates the module; when hand-checking one, run with `-t` on that fresh-import case alone, because a plain edit is also seen by every other test.
