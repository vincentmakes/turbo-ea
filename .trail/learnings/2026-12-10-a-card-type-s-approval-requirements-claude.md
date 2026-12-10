---
title: "A card type's approval requirements sit on the Data quality tab and save on their own, never through the editor's Save button"
author: Claude
date: 2026-12-10
branch: claude/approval-settings-data-quality-tab
cost: { minutes: 124, tokens: 1256363 }
id: l-55e6b759
scope: repo
status: active
src: agent
touches:
  - ".dockerignore"
  - CHANGELOG.md
  - Dockerfile
  - VERSION
  - backend/app/services/geo_gazetteer.py
  - backend/tests/services/test_geo_gazetteer.py
  - backend/tests/services/test_third_party_notices_packaging.py
  - docs/guide/dashboard.ar.md
  - docs/guide/dashboard.da.md
  - docs/guide/dashboard.de.md
---

## Decided
The owner found the "Approval requirements" block (required fields must be filled, minimum data quality) bloated the card-type editor's Main tab, one release after it shipped there. It now sits at the top of the Data quality tab, above the score composition bar, and each change saves at once like the importance sliders: a switch when toggled, the minimum score on blur or Enter. The owner chose both the placement and the immediate saving (2026-12-10).

The editor's Save button no longer sends either setting. The backend reads an absent key as "unchanged", so a Save that still carried the drawer's copy would overwrite a value just set on the other tab with a stale one.

## Tried and ruled out
Keeping the settings in the drawer's state and only moving where they render: it leaves two save paths for the same two columns, and Save would then write back whatever the drawer loaded when it opened.

## Watch out
The switches read the stored type, not local state, so a failed save needs no rollback. The minimum-score field keeps its own text while edited and is re-seeded by its React key (stored value plus the panel's revision counter), not by an effect.
Turning the minimum off and on again starts from 70: the previous value is not remembered, because off is stored as null.
A PATCH with only these keys does not re-score cards, so it is quick; the slider PATCHes do re-score.

In the code: `frontend/src/features/admin/metamodel/DataQualityPanel.tsx` (`ApprovalMinField`, `parseApprovalMin`, `patch`), `TypeDetailDrawer.tsx` (`handleSaveHeader`), translation keys still under `metamodel.typeDrawer.approval.*`, manual section `docs/admin/metamodel.md#approval-requirements`.
