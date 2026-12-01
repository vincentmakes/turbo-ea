---
title: "ArchiMate notation as built: ArchiMate 4 shapes in the library's own fills, chosen per diagram with no global setting, one admin-editable mapping"
author: Claude
date: 2026-12-01
branch: claude/happy-cori-8qcdzg
cost: { minutes: 1, tokens: 4300 }
id: l-13b44cb6
scope: repo
status: active
replaces: l-2a4d1f09
src: agent
touches:
  - frontend/src/theme/tokens.ts
  - frontend/src/theme/archimateTokens.test.ts
  - frontend/src/lib/archimate.ts
  - backend/app/services/archimate.py
  - frontend/src/features/diagrams/notation.ts
  - frontend/src/features/diagrams/drawio-shapes.ts
  - frontend/src/features/reports/ldvDiagramExport.ts
  - frontend/src/lib/archimateIcons.ts
  - scripts/e2e/install-drawio.sh
---

## Decided

This is the state after three rounds with the owner (2026-11-30 to 2026-12-01). It takes over from the earlier learning, whose first two parts describe choices that were later reversed.

- The target is ArchiMate 4. Cards on an ArchiMate diagram are drawn as DrawIO's ArchiMate 4 stencils, filled with the colours that library gives each layer, so a card matches a shape the user drags from the library.
- Notation belongs to each diagram. There is no instance-wide default: a new diagram is standard unless ArchiMate is picked in the New Diagram dialog or in the dependency view's Create diagram menu, and an existing diagram changes only through the editor's notation actions. A diagram with no stored notation is standard.
- There is one mapping, stored as metamodel data and editable by an admin: card type and subtype to ArchiMate element, relation type to ArchiMate relationship plus an inverse flag. Built-in types ship mapped. An element can be assigned when a type is created, when a subtype is added, in the type's drawer, and from a chip on each type in the metamodel list.
- The app's accent colour for a card type is a darker tone of its layer's fill, written by an explicit "Apply ArchiMate colours" action; the diagram fill and the accent are separate values.
- A relation line drawn as an ArchiMate relationship records that relationship in its own style, shows no verb, and is shown at half opacity while not yet synced. An unmapped line keeps the standard arrow and its verb.
- The dependency view stays in the house notation on screen; a diagram created from it can be in either notation.

## Tried and ruled out

- ArchiMate 3.2 as the target, and offering both versions per diagram.
- An instance-wide default notation set by an admin: built, then removed because the owner wants notation chosen when needed.
- The classic bright fills of the ArchiMate 3.2 library on ArchiMate 4 shapes: built, then reverted because cards no longer matched the library's own shapes.
- A fixed, code-only mapping; storing the mapping in the settings blob or one JSON column.
- Asking the relation type's current mapping how a line is drawn: wrong once an admin changes the mapping.
- Adding failure state to the shared metamodel hook, and validating subtype keys inside this feature: both were backed out to what main has.

## Watch out

- Say where the ArchiMate colours come from before changing them: two rounds went into changing and restoring them because the source was not stated.
- Stencil styles, relationship lines and fills are copied from the pinned DrawIO checkout, never from memory. One relationship in that file is built with a different helper than its neighbours and was missed once.
- The element previews in the admin are generated from the real DrawIO and committed; regenerate them when the DrawIO version, a fill or a stencil style changes.
- An association line has no arrowhead, so converting it back to standard leaves it as drawn.
- Nothing runs in CI on a branch without a pull request. The whole stack, the browser suite included, can be run in a cloud session, and CI's backend type check and migration rollback check must be run by hand.
- A popover opened from a clickable tile still sends its clicks up to the tile.

In the code:
- Fills: `ARCHIMATE_LAYER_FILL` in `frontend/src/theme/tokens.ts`, from `js/diagramly/sidebar/Sidebar-ArchiMate4.js` of DrawIO v32.6.9; accents `ARCHIMATE_LAYER_ACCENT`; both pinned by `frontend/src/theme/archimateTokens.test.ts`.
- Stencils `shape=mxgraph.archimate4.*`, library id `archimate4`; element and relationship tables in `frontend/src/lib/archimate.ts`, ids in `backend/app/services/archimate.py`.
- Mapping: `card_types.archimate_element`, `subtypes[i].archimate_element`, `relation_types.archimate_relationship`, `relation_types.archimate_inverse` (migration 184).
- Notation: `diagrams.data.notation`; resolvers in `frontend/src/features/diagrams/notation.ts`; builders `cardCellStyle` and `relationEdgeStyle` in `frontend/src/features/diagrams/drawio-shapes.ts`; line record `turboArchimate` / `turboArchimateInverse`.
- Export: `withArchimateInputs` in `frontend/src/features/reports/ldvDiagramExport.ts`.
- Previews: `npm run gen:archimate-icons` writes `frontend/src/lib/archimateIcons.ts`.
- Local stack: `pg_ctlcluster 16 main start`; `NODE_OPTIONS=--max-old-space-size=8192 npx vite build`; `scripts/e2e/install-drawio.sh frontend/dist/drawio`; `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --trace off`; `python -m mypy app/` from `backend/`.
