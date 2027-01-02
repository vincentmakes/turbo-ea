---
title: "A card's links and files are not ordered by hand: they are grouped by type in the admin's order, with a sort each person picks"
author: Claude
date: 2027-01-02
branch: claude/focused-cerf-4snd0m
cost: { minutes: 10, tokens: 126238 }
id: l-28976bcb
scope: repo
status: active
src: agent
touches:
  - backend/app/api/v1/documents.py
  - frontend/src/features/cards/sections/ResourcesTab.tsx
---

## Decided
Discussion 1573 asked for drag-and-drop ordering of the document links on a card's Resources tab. On 2 January 2027 the owner decided against a manual order per card: people will not realistically keep one up to date card by card. Instead, links and files are grouped by their type (link type, file category) in the order the admin already sets for resource types, each of the two sections has a sort (name, newest, oldest) that is remembered per person in the browser, and rows show more detail (where the link points, when it was added, who added it). The diagrams and ServiceNow sections stay as they were.

While looking, we found that the list of links had no defined order at all, so a link could move after being edited. That is fixed as part of the same change and is worth keeping even if the display changes again.

## Tried and ruled out
- Manual drag-and-drop order per card: needs a position column, a migration, a reorder endpoint, workspace-transfer and history handling, and two editors of the same card would fight over it.
- A flat list with "type" as one more sort option: the owner preferred group headers, since the admin's type order then does the organising once for every card.
- Only fixing the order on the server, with no sort menu: too little for what the discussion asked.
- A filter box on long sections: left out; a single card rarely has enough entries, and the repository-wide search is in the admin settings.
- Giving the diagrams list the same treatment: left out, it is usually a handful of thumbnails.

## Watch out
- The sort choice is a per-person browser preference, not something stored on the card. A request to "save the order for everyone" is the manual ordering that was ruled out; the shared lever is the admin's order of resource types.
- A link saved with the old default type, or a file with no category, has no group of its own and goes last.
- Nothing is posted on the discussion by an agent; the owner replies there.

In the code:
- `backend/app/api/v1/documents.py` `list_documents` had no `ORDER BY`; files in `file_attachments.py` were newest-first with no tie-break.
- Group order comes from `ResourceType.sort_order`, read on the client through `useResourceTypes()` (`byKindKey` includes disabled types).
- The legacy untyped link value is `type == "link"` (the `DocumentCreate` default).
- Tab: `frontend/src/features/cards/sections/ResourcesTab.tsx`.
