---
title: "The stakeholder filter is user ids for signed-in people and display names for portal visitors, and a portal preset fails closed: a portal manager who cannot se…"
author: Claude
date: 2026-12-03
branch: claude/happy-dijkstra-8it4rn
cost: { minutes: 113, tokens: 242387 }
id: l-94258a07
scope: repo
status: active
replaces: l-746bc616
src: agent
touches:
  - backend/app/api/v1/web_portals.py
  - backend/app/services/portal_card_filters.py
  - backend/app/services/portal_stakeholders.py
  - backend/tests/api/test_web_portals_stakeholders.py
  - backend/tests/services/test_portal_card_filters.py
  - backend/tests/services/test_portal_stakeholders.py
  - docs/admin/web-portals.ar.md
  - docs/admin/web-portals.da.md
  - docs/admin/web-portals.de.md
  - docs/admin/web-portals.es.md
---

## Decided
Discussion 1481, shipped as one pull request in three stages after the owner approved the plan on 2 December 2026.
- One rule everywhere: per role, any of the picked people, or "(empty)" for nobody; roles combine with AND. Reports, the PPM board, a portal preset and the inventory pick user ids. A portal visitor picks display names, because no user id or email may reach an anonymous page. Two people with one name merge there; the owner accepted that.
- Reports and the PPM board get who-holds-what only for a reader allowed to see who is assigned to a card. Without it the filter is neither applied, counted nor shown.
- A portal preset is applied literally, so archiving a role or deleting a user can only publish fewer cards. A value of the wrong shape is refused on save and matches no card when already stored.
- A portal manager who may not see stakeholders gets a role count instead of the preset, cannot send one (even the stored one: accepting an equal one let them recover it by guessing), cannot change the view or card type of a portal that has one, and cannot switch on the visitors' filter.
- Visitors can filter by name only where the admin ticked it, so untouched portals publish exactly what they did before.
- Inventory: columns per role across card types reuse the per-type column ids; a pick only matches cards whose type has the role; a stored pick that cannot be applied stays listed and removable.
- Fill-down now skips rows whose cell cannot be edited, on every grid, and counts a refused stakeholder write as failed.

## Tried and ruled out
- Ignoring a preset pick for a role that is no longer defined: an archived role would have published more cards on a public page.
- Silently stripping a preset the caller may not set: the caller got a wider page than they asked for. Refused with an error instead.
- Letting visitors filter wherever the portal shows stakeholders: it changed every existing portal's lists.
- A separate public route for the visitors' name list: it is part of the portal payload, so no new public surface.
- Recapturing the inventory filter screenshot: the new section is below the fold.
- Changing the role selects' accessible name and chip click in the inventory: the Tags filter behaves the same, so it is a change to both, left to the owner.

## Watch out
- Role keys may be words like "constructor". Any record keyed by role must be read by own property only, or the page crashes.
- A filter value arrives before its options on the PPM board and in the inventory. Anything that decides "is a filter active" from the applied count reads zero until then; use the raw picks.
- Two implementers in one working tree must never stash or restore files; it happened once here without damage.
- The screenshot script picked an arbitrary demo portal because the seeded portals share one creation time; the entry now names the portal.
- Left for the owner, not changed: the card list already returns stakeholder names and emails without the permission; the public card list answers for board portals too; a null card type on a portal update is a server error.

In the code:
- Rule: `frontend/src/lib/stakeholderFilters.ts` (`matchesStakeholderFilters`, `roleList`, `hasStakeholderPicks`); SQL twin `stakeholder_role_conditions` / `stakeholder_name_conditions` in `backend/app/services/portal_card_filters.py` (`UNUSABLE_PICK`).
- Report payload: `backend/app/services/stakeholder_filter_data.py`. Portal guards and shaping: `backend/app/services/portal_stakeholders.py` (`guard_stakeholder_preset`, `guard_scope_change`, `guard_visitor_stakeholder_filter`, `shape_admin_portals`). Visitor token `subscribers` in `portal_visibility.py`.
- Inventory: `features/inventory/stakeholderColumns.ts`, `InventoryStakeholderFacet.tsx`, `GET /metamodel/stakeholder-roles`, URL `stakeholder_<role>=<userId>`, saved view `filters.stakeholders`.
- Workspace transfer remaps the user ids: `REPORT_USER_ID_MAP_KEYS` in `workspace_io/remap.py`.
- Screenshots from a cloud session: `PLAYWRIGHT_EXECUTABLE_PATH` to the preinstalled Chromium binary, `SCREENSHOT_BROWSER_ARGS` with the proxy and its certificate pin, `npx tsx capture.ts --base-url http://127.0.0.1:5173 --only 102`.
