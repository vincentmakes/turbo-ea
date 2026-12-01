---
title: "ArchiMate support targets ArchiMate 4, is chosen per diagram, and keeps one admin-editable mapping from card and relation types to ArchiMate"
author: Claude
date: 2026-11-30
branch: claude/happy-cori-8qcdzg
cost: { minutes: 322, tokens: 2254488 }
id: l-2a4d1f09
scope: repo
status: active
src: agent
touches:
  - scripts/e2e/install-drawio.sh
  - frontend/src/features/diagrams/drawio-shapes.ts
  - ".github/workflows/ci.yml"
  - frontend/src/components/ColorPicker.tsx
  - frontend/src/features/diagrams/DiagramEditor.tsx
  - docs/admin/metamodel.ar.md
  - docs/admin/metamodel.da.md
  - docs/admin/metamodel.de.md
  - docs/admin/metamodel.es.md
  - docs/admin/metamodel.fr.md
---

## Decided
The owner asked (2026-11-30) for ArchiMate support after many user requests and took these decisions:

- The target is ArchiMate 4, not 3.2. The DrawIO release the image pins ships both libraries; the owner picked 4 once that was visible.
- The first release covers a colour palette, ArchiMate shapes for cards in DrawIO diagrams, and ArchiMate relation lines. Importing and exporting the ArchiMate exchange file is a follow-up.
- Notation is a property of each diagram, with an admin default for new diagrams. An existing diagram changes only when someone runs the explicit apply-notation action; reading a diagram without a stored notation means standard, never the admin default.
- There is one mapping, stored as metamodel data and editable by an admin: card type (and subtype) to ArchiMate element, relation type to ArchiMate relationship plus an inverse flag. Defaults ship for the built-in types. The palette, the cell shape and the line style all derive from it, and a later exchange-file adapter is meant to read the same fields.
- The palette has two tones per layer: the library's own fill inside ArchiMate diagrams, and a readable mid-tone written to the card type's colour for the rest of the app.
- Relation verbs are hidden on ArchiMate diagrams. The stored label stays the forward verb, so switching back loses nothing.
- Delivery for this work: committed to the session branch, no pull request opened by the agent.
- A relation line drawn as an ArchiMate relationship records that relationship and its inverse flag in its own style. The notation action and the verb rule read that record, never the relation type's current mapping. The mapping can change after a line is drawn, and then the live mapping says nothing true about the line on the canvas.
- A card or line whose type the loaded metamodel does not contain (an admin hid it) is left as drawn when converting toward ArchiMate. Going back to standard, a line is redrawn from its own record. The message tells the user how many were left.
- The notation actions are available once the card types have loaded. Relation types are not required: a workspace may have every one hidden.
- With no CI on a branch without a pull request, the branch was verified locally end to end, and that run found a defect no unit test and no review pass had: the editor's expand chevron sat on top of the ArchiMate corner icon.
The owner tried the first build (2026-11-30) and reversed three of its choices. These replace what the earlier part of this learning says on the same points.

- There is no instance-wide default notation. A new diagram starts standard unless ArchiMate is picked in the New Diagram dialog or in the dependency view's Create diagram menu; an existing one changes through the editor's notation actions. The owner wants notation chosen when needed, not configured.
- Shapes on ArchiMate diagrams are ArchiMate 4 stencils filled with the classic bright layer colours of DrawIO's ArchiMate 3.2 library. The ArchiMate 4 library's own fills read as muted and "far from ArchiMate" to the owner. The mid-tone accent colours the app uses for a card type's pills were judged fine and kept, so an accent no longer shares a hue with its layer's fill; that mismatch is accepted.
- Create diagram in the dependency view offers standard or ArchiMate notation. The view on screen stays in the house notation.
- An ArchiMate element can be assigned where a card type is created, where a subtype is added, and from a chip on each type in the metamodel list; the picker shows a small drawing of each element.
The owner reversed round two's colour change (2026-12-01). Shapes on ArchiMate diagrams are filled with the colours DrawIO's own ArchiMate 4 library gives each layer. This replaces what the round-two part of this learning says about fills.

The reason is consistency: a card drawn by Turbo EA and a shape the user drags from DrawIO's ArchiMate 4 library onto the same diagram now have the same fill. The owner had asked for brighter colours without knowing the first ones came from that library, and chose them once that was clear.

The accent colours the app uses for a card type were derived from these fills, so each accent is again a darker tone of its layer's hue, and the test that says so is back.

## Tried and ruled out
- ArchiMate 3.2 (the original plan) and "both versions, chosen per diagram": the second roughly doubles the style table, the conversion paths and the browser checks.
- One instance-wide notation switch: all-or-nothing, and teams could not mix notations.
- A fixed, code-only mapping for the built-in types: custom types would stay plain boxes and nobody could correct a mapping they disagree with.
- Writing the library's pale fills to the card type colour app-wide: the type colour is drawn as icons, dots, bars and tints on a white page in roughly 27 places, where those fills fail the colour picker's own low-contrast warning.
- Showing the reverse verb on lines whose ArchiMate direction is flipped: more label logic in three places and in both directions of the conversion.
- Storing the mapping in the general settings blob, or as one JSON column on the type: relation types have no home in the first, and the second needs a new audit item kind and leaves orphan keys when a subtype is deleted.
- Delivering it as an extension or content pack: extensions have no diagram hook and cannot tag a built-in type.
- Asking the live mapping how a line is drawn, and reading direction from arrowheads alone: both break when a mapping is changed, cleared or inverted, and an association has no arrowhead to read.
- Adding a failed-load flag, a success broadcast and a generation token to the shared metamodel hook so the editor could tell "loading" from "failed". Three review passes each found a new race in it, in a hook about 65 files use. It was taken back to what main has; the editor decides from "not loading and no card types".
- Making a metamodel save answer cleanly for a subtype whose key is not a string. Each fix opened another gap (a save with no audit entry, other readers that index subtypes by key). Subtype keys are validated nowhere on main; the branch leaves that as it is and only guarantees its own validator does not crash. Proper validation is a change of its own.
- Trusting one helper name when extracting a list from the DrawIO sidebar source: the Influence relationship is built with a different helper than its neighbours and was missed, by two agents and by the check meant to confirm them.
- Wrapping a menu item in a tooltip: the menu then gives keyboard focus to the wrapper. A disabled item explains itself in its own secondary text.
- Re-deriving the accent colours from the new fills so they match in hue: the owner said the pills are fine as they are.
- Reproducing the 58 element drawings by hand, or shipping images: they are generated from the real DrawIO and committed, so they match what a diagram draws and can be regenerated when the DrawIO pin moves.
- A second review marathon: this round took one review pass with small findings, because each package was built to leave existing output byte-identical unless its new inputs are given.
- The classic bright fills of DrawIO's ArchiMate 3.2 library on ArchiMate 4 shapes: they looked more like the ArchiMate people remember, but cards then stood out against any shape taken from the ArchiMate 4 library, and pills no longer shared a hue with the shapes.

## Watch out
- Stencil style strings and fill colours must be copied from the pinned DrawIO checkout, never written from memory; the repo's DrawIO install script fetches it.
- GitHub CI only runs on pull requests and on pushes to main, so nothing runs on a pushed branch without a PR. Until one is opened, the mutation gate, the guard ratchet and the version check have not run.
- Dashed lines mean "not yet synced" in the standard notation, while several ArchiMate relationships are dashed by definition. Inside ArchiMate notation, pending is shown by reduced opacity instead.
- The inverse flag on a relation type is not the `reversed` attribute on a diagram edge; the edge attribute already means the relation runs against the drawn edge.
- Card logos do not appear on stencil shapes, and the Layered Dependency View stays house notation.

In the code:
- Stencils: `shape=mxgraph.archimate4.*`, library id `archimate4`, source `js/diagramly/sidebar/Sidebar-ArchiMate4.js` in DrawIO v32.6.9; fetched with `scripts/e2e/install-drawio.sh`.
- Mapping fields: `card_types.archimate_element`, `subtypes[i].archimate_element`, `relation_types.archimate_relationship`, `relation_types.archimate_inverse`.
- Per-diagram notation: `diagrams.data.notation` (`standard` | `archimate`); admin default `general_settings.diagramNotation`, served on `/settings/bootstrap` as `diagram_notation`.
- Edge builder: `relationEdgeStyle` in `frontend/src/features/diagrams/drawio-shapes.ts`.
- CI triggers: `.github/workflows/ci.yml` (`pull_request`, `push` to `main`).
- Review passes kept finding defects in the code written to fix the previous pass. What ended it was shrinking the change (two back-outs to main's code), not adding guards.
- Demo-seed diagrams carry no relation lines with a relation type, so they cannot show line conversion. A diagram built from a demo card's real relations can.
- The frontend build does not run out of memory here when Node is given a larger heap; an earlier note says it does.

- Line record: style keys `turboArchimate=<relationship>` and `turboArchimateInverse=1`, written only by `relationEdgeStyle` when given its `archimate` input; read by `readEdgeArchimate`; replaced or removed by `restyleRelationEdge` (`frontend/src/features/diagrams/drawio-shapes.ts`).
- Gate: `!loading && types.length > 0` from `useMetamodel()` in `DiagramEditor.tsx`.
- Relationship list: `backend/app/services/archimate.py`, from `Sidebar-ArchiMate4.js`; Influence is the `addEntry` one.
- Local stack: PostgreSQL 16 via `pg_ctlcluster 16 main start`, role and databases `turboea` / `turboea_test`; backend venv with `uv venv --python 3.12` and `uv pip install -e ".[dev]"`; frontend install with `npx --yes npm@11 ci`.
- Build and browser suite: `NODE_OPTIONS=--max-old-space-size=8192 npx vite build`, `scripts/e2e/install-drawio.sh frontend/dist/drawio`, backend with `SEED_DEMO=true` on port 8000, then `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --trace off`.
- CI's migration rollback check, run by hand: create the schema from the models, `alembic stamp head`, `alembic downgrade -1`, `alembic upgrade head`.
- A shape dragged from DrawIO's own ArchiMate 4 sidebar library keeps that library's muted colour and does not match the cards.
- An ArchiMate association line has no arrowhead, so converting an exported diagram back to standard leaves it as drawn; several built-in relation types map to association.
- CI has a separate backend type check that lint and tests do not cover; an earlier learning says so and it was skipped in round one.
- A popover opened from a clickable tile still sends its clicks up to the tile through React, although it is drawn elsewhere on the page.

- Removed: `GET`/`PATCH /settings/diagram-notation`, `diagram_notation` on `/settings/bootstrap`, `general_settings.diagramNotation`, `useDiagramNotation`, `DiagramNotationCard`.
- Fills: `ARCHIMATE_LAYER_FILL` in `frontend/src/theme/tokens.ts`, values from `Sidebar-ArchiMate3.js` of DrawIO v32.6.9; accents: `ARCHIMATE_LAYER_ACCENT`, unchanged.
- Export: `withArchimateInputs` in `frontend/src/features/reports/ldvDiagramExport.ts`; shared resolvers `cardArchimateLook`, `relationArchimate` in `frontend/src/features/diagrams/notation.ts`.
- Previews: `npm run gen:archimate-icons` writes `frontend/src/lib/archimateIcons.ts`; shown through `ArchimateElementIcon`.
- Tile chip: `frontend/src/features/admin/metamodel/ArchimateTypeChip.tsx`.
- Label gutter on stencil cells: `CARD_ICON_GUTTER` in `frontend/src/features/diagrams/drawio-shapes.ts`.
- Backend type check: `python -m mypy app/` from `backend/`.
- When someone says the ArchiMate colours look wrong, say where they come from before changing them. The round-two change and this reversal both came from the source not being stated up front.
- The element previews are generated with the fills, so a fill change means regenerating and committing them.

- `ARCHIMATE_LAYER_FILL` in `frontend/src/theme/tokens.ts`, copied from `js/diagramly/sidebar/Sidebar-ArchiMate4.js` of DrawIO v32.6.9; pinned, with the accent hue tie, by `frontend/src/theme/archimateTokens.test.ts`.
- `npm run gen:archimate-icons` rewrites `frontend/src/lib/archimateIcons.ts`.
