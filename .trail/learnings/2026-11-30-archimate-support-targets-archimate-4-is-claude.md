---
title: "ArchiMate support targets ArchiMate 4, is chosen per diagram, and keeps one admin-editable mapping from card and relation types to ArchiMate"
author: Claude
date: 2026-11-30
branch: claude/happy-cori-8qcdzg
cost: { minutes: 232, tokens: 701504 }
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
