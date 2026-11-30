---
title: "ArchiMate support targets ArchiMate 4, is chosen per diagram, and keeps one admin-editable mapping from card and relation types to ArchiMate"
author: Claude
date: 2026-11-30
branch: claude/happy-cori-8qcdzg
cost: { minutes: 45, tokens: 280995 }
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

## Tried and ruled out

- ArchiMate 3.2 (the original plan) and "both versions, chosen per diagram": the second roughly doubles the style table, the conversion paths and the browser checks.
- One instance-wide notation switch: all-or-nothing, and teams could not mix notations.
- A fixed, code-only mapping for the built-in types: custom types would stay plain boxes and nobody could correct a mapping they disagree with.
- Writing the library's pale fills to the card type colour app-wide: the type colour is drawn as icons, dots, bars and tints on a white page in roughly 27 places, where those fills fail the colour picker's own low-contrast warning.
- Showing the reverse verb on lines whose ArchiMate direction is flipped: more label logic in three places and in both directions of the conversion.
- Storing the mapping in the general settings blob, or as one JSON column on the type: relation types have no home in the first, and the second needs a new audit item kind and leaves orphan keys when a subtype is deleted.
- Delivering it as an extension or content pack: extensions have no diagram hook and cannot tag a built-in type.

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
