---
title: "A manual recalculation that ran nothing is a warning, never a success; calculations cannot target tags or multiple select fields, and that is documented rather…"
author: Claude
date: 2026-12-04
branch: claude/bold-bohr-wdq8un
cost: { minutes: 35, tokens: 271349 }
id: l-dfd8cbdc
scope: repo
status: active
src: agent
touches:
  - CHANGELOG.md
  - VERSION
  - docs/admin/calculations.ar.md
  - docs/admin/calculations.da.md
  - docs/admin/calculations.de.md
  - docs/admin/calculations.es.md
  - docs/admin/calculations.fr.md
  - docs/admin/calculations.it.md
  - docs/admin/calculations.md
  - docs/admin/calculations.pt.md
---

## Decided
Issue #1487 (4 Dec 2026): Recalculate on a calculation that was not active showed a green "Processed 1778 cards: 0 succeeded, 0 failed". The engine was right: a run evaluates only active calculations and a new calculation is saved inactive. The defect was that the page never said nothing ran. The fix is in the page only: the row's Recalculate button is unavailable while the calculation is inactive, and a report with no calculation in it is shown as a warning (cards exist, so no calculation of the type is active) or a note (the type has no cards).

The report's second half asked for "attributes defined as Tags" as a target field. The owner chose to document what can be targeted (number, cost, percentage, text, single select, boolean) and not to add multiple select fields or tag groups as targets, because it is not clear which of the two the reporter means.
On 4 Dec 2026 the required Frontend Security Scan failed on PR #1489 because two DOMPurify advisories were published after the branch was cut. The PR changed no dependency and main would fail the same check. The owner chose to put the bump in the open PR, with a Security line in that PR's changelog entry and no second version bump.

## Tried and ruled out
Building multiple select or tag-group targets as part of this fix: a guess at the reporter's meaning. Tag groups as targets would be a feature of its own (a new target kind, a migration, the engine writing card tags, locking tags on cards, workspace transfer).
A separate PR for the bump first: the open PR stays red until it merges and main is merged back. Leaving the bump to the owner: the PR stays blocked.

## Watch out
The "no active calculations" sentence that already existed sat in the details dialog, which only opens when the report holds at least one calculation, so it could never be shown. A message for an empty result has to live where an empty result is rendered.

A disabled MUI button shows no tooltip, so the tooltip hangs on a wrapper and the button needs its own aria-label; tests find the button by that name.

In the code: frontend/src/features/admin/calculationRunReport.ts (runOutcome), frontend/src/features/admin/CalculationsAdmin.tsx (RUN_SEVERITY, recalculateLabel), docs/admin/calculations.md ("What a Calculation Can Target").
Two advisories on one package can have different fixed versions. The CI log printed one range (`<3.4.18`) and I took it for both; the high one needed 3.5.0. Read every advisory's range before naming a target version, and run the CI audit locally after the bump.

In the code: `cd frontend && npx --yes npm@11 audit --omit=dev --json` (each `via[].range`), `npx --yes audit-ci@^7 --config ../.github/audit-ci.jsonc` (the check itself), `frontend/package.json` and the two `dompurify` entries in `frontend/package-lock.json`, edited by hand.
