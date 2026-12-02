---
title: "A stakeholder filter (role held by one of these people) belongs in the shared filter section, so one change reaches the reports, the PPM board and the portal p…"
author: Claude
date: 2026-12-02
branch: claude/happy-dijkstra-8it4rn
cost: { minutes: 64, tokens: 185769 }
id: l-746bc616
scope: repo
status: active
src: agent
touches:
  - frontend/src/features/reports/cardFilters.ts
  - backend/app/services/portfolio_payload.py
  - backend/app/services/portal_card_filters.py
  - CHANGELOG.md
  - VERSION
  - backend/app/api/v1/ppm_reports.py
  - backend/app/api/v1/reports.py
  - backend/app/services/stakeholder_filter_data.py
  - backend/tests/api/test_ppm_reports.py
  - backend/tests/api/test_reports_extended.py
---

## Decided
Nothing is decided yet. Discussion 1481 (2 December 2026) asks to filter cards by "role X is held by one of these people" on web portals, reports and PPM, and across all card types. This is the analysis given to the owner; the owner has not picked a scope.

Recommended, in this order:
1. One "Stakeholders" row in the shared filter section: pick a role, then several people who hold it on those cards. The three reports, the PPM board and the portal admin preset all use that one section, so a single change reaches all of them, and a saved report keeps the filter. No migration: the filters are stored as JSON.
2. The same filter on the portal visitor bar, only when the portal shows stakeholders.
3. In the inventory with all card types selected, a stakeholder column and filter. The rows already carry their stakeholders, so it is browser-only.
A cloud session has no Docker daemon, so the test script that starts a database container cannot run. The container image does ship the Postgres 16 server, and the tests only need a database on localhost:5432 with the default user, password and database name. Starting a throwaway cluster by hand makes the whole backend suite runnable, including the API tests, so implementer subagents can run their own tests instead of leaving them to CI.

## Tried and ruled out
- "Their direct reports": users have no manager or organisation hierarchy, so a list of names is the only realistic input.
- Grouping a report by stakeholder: possible once the payload carries stakeholders, but a separate feature.
- A cross-type answer inside the reports: each report works on one card type; the inventory is the place for "all types".
- The repo's test script: it needs Docker, and there is no Docker socket in the container.
- Running the server as root: Postgres refuses to start as root, so the cluster is created and started as the postgres system user.
- Installing frontend packages with the container's npm 10: it reports the lockfile as out of sync and stops.

## Watch out
- Putting stakeholders in the report payload names users, so it must be gated on the permission to see who is assigned to a card.
- A portal visitor may only filter on what the page shows. A stakeholder filter on a portal that hides stakeholders would reveal who holds what through the result count.
- Anonymous portal visitors see a stakeholder's role and display name, never a user id. Filtering by name keeps it that way but merges two people with the same name. Open question for the owner.
- A stakeholder's role is a bare text key on the assignment, and role definitions are per card type. The same key can exist on several types, which is what makes an all-types filter drop the types without that role.
- Not checked: how user ids inside a saved report or portal preset survive a workspace transfer.
- The owner asked for no reply on the discussion; nothing was posted.

In the code:
- Shared filter value and section: `frontend/src/features/reports/cardFilters.ts` (`CardFilterValue`), `CardFilterSection.tsx`; matcher `matchesStaticFilters` in `portfolioHelpers.ts`.
- One payload for the reports and the PPM board: `backend/app/services/portfolio_payload.py` (`build_portfolio_payload`), used by `GET /reports/app-portfolio`, `/reports/roadmap` and `GET /reports/ppm/filter-data`.
- Portal preset as SQL: `backend/app/services/portal_card_filters.py`; what a visitor may filter on: `portal_visibility.py` (`visitor_filter_lists`); stakeholders are the `subscribers` toggle (`BUILT_IN_TOGGLES`), published as `{role, display_name}` in `web_portals.py`.
- Inventory: per-role columns `stakeholder_<role>` only for a selected type (`InventoryPage.tsx`); `GET /cards` returns each card's stakeholders for every type; `mine=stakeholder` is the only server filter.
- One person at a time: `GET /cards/my-stakeholder?user_id=` (needs `stakeholders.view`), used by `MyRolesSection.tsx`.
- Reading a discussion from a cloud session: `gh api repos/<owner>/<repo>/discussions/<n>`.
- The cluster lives in a temporary folder and is gone with the container. It runs with durability switched off, which is fine for tests only.
- The frontend install prints a warning that esbuild's install script did not run. Vitest, lint and the build still work.
- The build needs a larger Node heap than the default.

- Database: `chown postgres <dir>; su postgres -c "/usr/lib/postgresql/16/bin/initdb -D <dir> -A trust -U postgres && /usr/lib/postgresql/16/bin/pg_ctl -D <dir> -o '-p 5432 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=200' -l <dir>/log -w start"`, then `psql -h localhost -U postgres -c "CREATE ROLE turboea LOGIN SUPERUSER PASSWORD 'turboea'" -c "CREATE DATABASE turboea_test OWNER turboea"`. The names come from `backend/tests/conftest.py`.
- Backend: `python3.12 -m venv /opt/tea-venv && /opt/tea-venv/bin/pip install -e "backend[dev]"`, then `/opt/tea-venv/bin/python -m pytest` from `backend/`.
- Frontend: `npx --yes npm@11 ci` in `frontend/`; `NODE_OPTIONS=--max-old-space-size=8192 npm run build`.
