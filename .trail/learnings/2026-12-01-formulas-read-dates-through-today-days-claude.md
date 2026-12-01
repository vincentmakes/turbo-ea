---
title: "Formulas read dates through TODAY, DAYS_BETWEEN, date parts and EARLIEST/LATEST, on the card, its neighbours and its relations; the nightly re-run is opt-in pe…"
author: Claude
date: 2026-12-01
branch: claude/jolly-pascal-w6i9tv
cost: { minutes: 39, tokens: 178285 }
id: l-affc25f8
scope: repo
status: active
replaces: l-24c30581
src: agent
touches:
  - backend/app/services/workspace_io/applier.py
  - backend/tests/services/test_calculation_related_dates.py
  - backend/app/services/calculation_daily_sweep.py
---

## Decided
Discussion 1468 asked for a field showing the days left until a date. The owner approved (1 December 2026) two formula functions and an optional nightly re-run that is set per calculation, off by default.

- `TODAY()` returns the UTC day as `YYYY-MM-DD` text, the same shape a date field is stored in, so it compares with one. `DAYS_BETWEEN(start, end)` returns whole days, `None` for a blank or a non-date, and never raises (house style for formula functions).
- The nightly run re-runs ONLY the calculations whose switch is on, on every ACTIVE card of their type. The other calculations of that type keep their stored value. A calculation that reads a nightly one's result needs the switch too.
- A formula that calls `TODAY()` without the switch gets a warning in the existing warnings list, because nothing fails at runtime: the value just freezes at the card's last save.
- `YEAR(date)`, `MONTH(date)` and `DAY(date)` return one part of a date as a number (the owner asked for them the same day). Singular names, as in a spreadsheet, so `DAY` is not read as `DAYS_BETWEEN`.
- A formula reads lifecycle dates everywhere a card appears (the owner asked for it the same day): its own under `data.lifecycle`, and each related, child and parent entry carries that card's `lifecycle`; a relation entry also carries the relation's own `rel_lifecycle`. `EARLIEST(list)` / `LATEST(list)` take the first and last date of a list, because `MIN` / `MAX` skip everything that is not a number and changing that would alter existing formulas.
- Left out on purpose: a date field as a calculation target, any function that produces a new date (add days, end of month) until a date field can be a target, a warning for a misspelt phase key, an MCP tool.

## Tried and ruled out
- Re-running every calculation of the card's type at night: simpler, but it changes values of calculations nobody switched on, which is not "optional per calculation".
- Calling the bulk "recalculate a type" function from the night job: it holds one transaction for the whole type, skips the PPM-owned field exclusions and does not rescore data quality. The relation lifecycle sweep's per-card function is the one to reuse.
- A `today` root in the formula context instead of a function: two tests pin the exact context shape, and a function reads better in a formula.

## Watch out
- `relations.<key>` lists only relations in effect today, so `rel_lifecycle` is only ever read on a current relation.
- The validator's sample card has a real date in every lifecycle phase, and so has its sample parent.
- A surviving mutant that turned out equivalent was answered by deleting the redundant code it pointed at (an explicit column type the left operand already implies), not with a pragma.
- The validator seeds a date field with a real date, not the number 1. Arithmetic on a date field, which fails on every card, is therefore refused at validation too.
- The workbook reader drops trailing empty cells of a row. A test that wants "an empty cell in a NOT NULL column" must not put that cell last, or it tests "column not carried" instead.
- An empty cell cannot clear a NOT NULL column of a config section (roles, calculations, ...): the row keeps its value.

In the code: `backend/app/services/calculation_daily_sweep.py` (`run_calculation_daily_sweep`, marker `calculationDailySweptThrough`, 00:15 UTC), `calculation_engine.py` (`_TODAY`, `_DAYS_BETWEEN`, `daily_only` on `run_calculations_for_card`), `calculation_lint.py` (`schedule_warnings`), `relation_lifecycle_sweep.py` (`recalculate_card(daily_only=)`, `read_marker` / `write_marker` take a key), `workspace_io/schema.py` and `applier.py`, migration `184_calculation_recalculate_daily.py`.
