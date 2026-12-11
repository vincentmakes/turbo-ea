---
title: Free-draw diagram changes in Recent activity open the diagram and are shown only to people who can view diagrams
author: Claude
date: 2026-12-11
branch: claude/pensive-galileo-44kggl
cost: { minutes: 13, tokens: 191717 }
id: l-cbb5b46c
scope: repo
status: active
src: agent
touches:
  - frontend/src/features/dashboard/formatActivityEvent.ts
  - backend/app/services/document_event_scope.py
  - backend/tests/api/test_document_event_feeds.py
  - frontend/src/features/dashboard/widgets/RecentActivityWidget.tsx
  - frontend/src/features/dashboard/RecentActivity.tsx
  - frontend/src/features/dashboard/formatActivityEvent.test.ts
---

## Decided
Issue #1517 (11 Dec 2026): a diagram change in the dashboard's Recent activity opened "Card not found". Diagram events name no card; their payload `id` is the diagram's, and the feed used any payload `id` as a card id. The row now links to the diagram (a deleted one is named without a link).
The owner also chose to show diagram events only to readers who hold `diagrams.view`, the same rule decision and SoAW events follow with `adr.view` / `soaw.view`. Before, every dashboard reader saw diagram names, and the new link would have sent someone without the permission to a page they cannot open.

## Tried and ruled out
Fixing only the link on the frontend: smallest change, but it left diagram names visible to readers who may not open diagrams. The owner preferred the backend filter as well.

## Watch out
- A payload `id` is read as a card id only on `card.*` events (old rows with no `card_id`). Any other card-less family shows its name with no link unless it is given its own target, as decisions, SoAWs and diagrams have.
- `process_diagram.*` is a card event (a process's BPMN) and is not matched by the `diagram.` prefix; the card's read scope governs it.

In the code: `diagramTarget` and the `card.`-only fallback in `frontend/src/features/dashboard/formatActivityEvent.ts`; `("diagram.", "diagrams.view")` in `DOCUMENT_EVENT_FAMILIES`, `backend/app/services/document_event_scope.py`, which every activity feed already applies. Tests: `backend/tests/api/test_document_event_feeds.py`, `formatActivityEvent.test.ts`, `RecentActivity.test.tsx`.
