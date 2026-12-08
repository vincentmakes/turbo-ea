---
title: "Dashboard charts gain radar, stacked bar, area and bubble; TIME model ships as a donut preset and on the seeded Overview, not as a radar"
author: Claude
date: 2026-12-08
branch: claude/relaxed-keller-e3fkh6
cost: { minutes: 77, tokens: 665639 }
id: l-0c9e2c1b
scope: repo
status: active
src: agent
touches:
  - backend/app/services/dashboard_defaults.py
  - frontend/src/features/dashboard/charts/buildOption.ts
  - backend/app/schemas/dashboard.py
  - frontend/src/features/dashboard/charts/dimensions.ts
  - frontend/src/features/dashboard/widgets/chartConfig.ts
  - frontend/src/components/charts/EChart.tsx
  - backend/app/services/dashboard_query.py
  - backend/app/services/dashboard_service.py
  - backend/app/services/seed.py
  - frontend/src/features/dashboard/customize/catalogue.ts
---

## Decided
- The owner asked (2026-12-08) for more dashboard chart kinds, radar first, and for a TIME model widget by default. Chosen: four new kinds on the existing chart widget (radar, horizontal stacked bar, area, bubble). All are native to ECharts, so no new dependency and no new widget type.
- TIME model is shown as a donut in the option colours, not as a radar: four categories that add up to a whole read best as a donut. Radar is for profiles on a shared scale; the one seeded is average data quality by card type.
- Ready-made entries in the Add widget drawer: Applications by TIME model (donut) and Functional vs technical fit (heatmap, the 4x4 grid TIME is derived from). Both are offered only when the Application type has the fields.
- The seeded Overview gains the TIME donut and the data quality radar, three across with the leaderboard. Seeding stays insert-only, so existing installs get them through Add widget or Reset to default.
- The bubble chart reads its own endpoint, because its rows are cards placed on two measures, not aggregated keys (the leaderboard precedent). It reuses the per-card reader so costs, the fiscal year and the read scope behave as in every other chart.
- A seeded default that names a card type or field is dropped at seed and at reset when the metamodel no longer has it, so a reset never seeds a broken tile.
- The owner asked (2026-12-08) for a calendar heatmap of cards updated over the last three months. It counts distinct cards per UTC day from the persisted event log, not from the card's last-updated timestamp, which keeps only the latest update and would empty earlier days as cards are edited again.
- Only events that change the card itself count: the card (created, edited, archived, restored, approval status), its logo, relations, tags, stakeholders, documents and files. Code review caught the first version counting every event filed on a card, so a survey sent to 300 cards read as 300 cards updated.
- The calendar's total is distinct cards over the window, not the sum of the days. Its stored query may hold a card type and nothing else. It is a preset in Add widget, not on the seeded Overview.
- A radar with one or two categories is drawn as bars (stacked bars for two groupings). The seeded Overview radar would otherwise show configuration advice to every reader of an install with cards of one or two types, who cannot act on it.
- A missing cell of a two-grouping radar is drawn at the centre but reads as a dash in the tooltip: on an average, zero would claim "0%" where there are simply no cards.

## Tried and ruled out
- TIME model as a radar: four counts on four axes say less than a donut and hide the part-to-whole reading.
- Carrying a second and third measure inside the shared dashboard query: it would ripple into the KPI snapshot key and the SQL / Python parity path for one chart kind.
- TIME by criticality and TIME per organization presets: offered to the owner, not picked for this round.
- A bubble of one disc per option pair for the TIME quadrant: the two suitability fields are four-level selects, so the heatmap already is that chart.
- An index on the event log's creation time, and a GROUP BY fast path for averages (the Overview radar reads every card, as the lifecycle chart already does): both real, both left out because the approved plan had no schema change; reported to the owner as follow-ups.
- Showing "a radar needs three categories" in the widget: kept nowhere, the text and its key are gone.
- Mirroring the calendar in right-to-left languages: the chart library's calendar cannot be mirrored, so time runs left to right and only the weekday names move to the right.

## Watch out
- A radar click does not say which axis was clicked, so the radar has no click-through.
- A sum reads a card with no value as 0, so a per-card plot must read the raw per-card value and leave a card out when either measure is missing.

In the code:
- Backend: `CHART_KINDS`, `TWO_DIMENSION_CHARTS`, `_OVERVIEW` in `backend/app/services/dashboard_defaults.py`; `_chart_problem`, `resolvable_widgets` in `dashboard_service.py`; `dashboard_points.py`; `GET /dashboards/points` in `api/v1/dashboards.py`.
- Frontend: `frontend/src/features/dashboard/charts/buildOption.ts`, `widgets/chartConfig.ts`, `customize/catalogue.ts` (`presetsFor`, `CHART_PRESETS`), `components/charts/EChart.tsx`.
- Stored bubble config: `{chart: "bubble", query: {card_type, group_by: "card", metric: "sum", metric_field, group_by_2?}, y_field, size_field?}`.
- A new event type that edits a card must be added to the prefix list or the calendar will not see it; a new type that merely names a card must not match a prefix. Each prefix ends with its dot, and the underscore is a LIKE wildcard, so the SQL uses an escaped starts-with.
- The weekday column is sized from the names: at a fixed 30 px every Arabic weekday name was cut to two letters. Widening it narrows the cells, so the right edge also reserves room for the last month name or the render guard fails at small sizes.
- Tests of the two endpoints pin the service module's clock; a date frozen at import fails when the test session crosses midnight UTC.
- In this container the Vite dev server threw one "Maximum update depth exceeded" on its very first page load, while it was pre-bundling dependencies; five later runs, one after a restart, did not reproduce it.

- `CARD_CHANGE_EVENT_PREFIXES`, `is_card_change`, `card_change_condition`, `run_calendar` in `backend/app/services/dashboard_calendar.py`; `GET /dashboards/calendar` in `backend/app/api/v1/dashboards.py`.
- `drawnKind`, `radarSeries`, `radarScale`, `buildCalendar`, `calendarDayLabelInset`, `calendarMonthOverhang` in `frontend/src/features/dashboard/charts/buildOption.ts`; `QueryChart` / `SourceChart` in `widgets/ChartWidget.tsx`.
- Tests: `backend/tests/api/test_dashboards_calendar.py` (`TestWhatCountsAsAChange`), `backend/tests/services/test_dashboard_calendar.py`, `frontend/src/features/dashboard/charts/renderGuard.test.ts`.
