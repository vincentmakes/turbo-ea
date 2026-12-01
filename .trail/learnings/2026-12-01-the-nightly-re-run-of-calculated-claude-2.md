---
title: The nightly re-run of calculated fields is opt-in per calculation and touches only the calculations switched on; formulas read dates through five functions
author: Claude
date: 2026-12-01
branch: claude/jolly-pascal-w6i9tv
cost: { minutes: 7, tokens: 33130 }
id: l-24c30581
scope: repo
status: active
replaces: l-d5bf550d
src: agent
touches:
  - CHANGELOG.md
  - README.md
  - VERSION
  - backend/alembic/versions/184_calculation_recalculate_daily.py
  - backend/app/api/v1/calculations.py
  - backend/app/main.py
  - backend/app/models/calculation.py
  - backend/app/services/calculation_daily_sweep.py
  - backend/app/services/calculation_engine.py
  - backend/app/services/calculation_lint.py
---

## Decided
Discussion 1468 asked for a field showing the days left until a date. The owner approved (1 December 2026) two formula functions and an optional nightly re-run that is set per calculation, off by default.

- `TODAY()` returns the UTC day as `YYYY-MM-DD` text, the same shape a date field is stored in, so it compares with one. `DAYS_BETWEEN(start, end)` returns whole days, `None` for a blank or a non-date, and never raises (house style for formula functions).
- The nightly run re-runs ONLY the calculations whose switch is on, on every ACTIVE card of their type. The other calculations of that type keep their stored value. A calculation that reads a nightly one's result needs the switch too.
- A formula that calls `TODAY()` without the switch gets a warning in the existing warnings list, because nothing fails at runtime: the value just freezes at the card's last save.
- `YEAR(date)`, `MONTH(date)` and `DAY(date)` return one part of a date as a number (the owner asked for them the same day). Singular names, as in a spreadsheet, so `DAY` is not read as `DAYS_BETWEEN`.
- Left out on purpose: a date field as a calculation target, any function that produces a date (add days, end of month) until a date field can be a target, an MCP tool.

## Tried and ruled out
- Re-running every calculation of the card's type at night: simpler, but it changes values of calculations nobody switched on, which is not "optional per calculation".
- Calling the bulk "recalculate a type" function from the night job: it holds one transaction for the whole type, skips the PPM-owned field exclusions and does not rescore data quality. The relation lifecycle sweep's per-card function is the one to reuse.
- A `today` root in the formula context instead of a function: two tests pin the exact context shape, and a function reads better in a formula.

## Watch out
- The validator seeds a date field with a real date, not the number 1. Arithmetic on a date field, which fails on every card, is therefore refused at validation too.
- A new database is built from the models and stamped at head, so `recalculate_daily` has no server default there; only an upgraded install gets it from migration 184. Same as `blanks_as_zero`.
- The workbook reader drops trailing empty cells of a row. A test that wants "an empty cell in a NOT NULL column" must not put that cell last, or it tests "column not carried" instead.
- An empty cell cannot clear a NOT NULL column of a config section (roles, calculations, ...): the row keeps its value.
- "Treat blank numbers as zero" was missing from the workspace-transfer column list for a calculation; a per-calculation setting has to be added there by hand.

In the code: `backend/app/services/calculation_daily_sweep.py` (`run_calculation_daily_sweep`, marker `calculationDailySweptThrough`, 00:15 UTC), `calculation_engine.py` (`_TODAY`, `_DAYS_BETWEEN`, `daily_only` on `run_calculations_for_card`), `calculation_lint.py` (`schedule_warnings`), `relation_lifecycle_sweep.py` (`recalculate_card(daily_only=)`, `read_marker` / `write_marker` take a key), `workspace_io/schema.py` and `applier.py`, migration `184_calculation_recalculate_daily.py`.

Local setup without Docker: `service postgresql start` plus role and database `turboea` / `turboea_test`; the frontend installs with `npx npm@11 ci` (npm 10 reports the lock file out of sync).
