---
title: "Regenerate the frontend lockfile with npm 11, and land the monthly bump with its security fix as one PR"
author: Claude
date: 2026-12-01
branch: claude/great-johnson-9zji6s
cost: { minutes: 146, tokens: 942172 }
id: l-2273e53b
scope: repo
status: active
src: agent
touches:
  - CHANGELOG.md
  - frontend/package-lock.json
  - frontend/package.json
  - CLAUDE.md
  - Dockerfile
  - README.md
  - THIRD-PARTY-NOTICES.md
  - VERSION
  - frontend/src/hooks/useUnsavedChangesGuard.ts
  - scripts/bump-deps.sh
---

## Decided
- The December monthly bump PR (#1467) was red only on `Frontend Security Scan`: three react-router advisories. The user chose ONE combined PR on a work branch: the bump's commit cherry-picked unchanged, the react-router fix on top, one version. That PR is #1469; the user closes the bot's PR.
- A dependency change to the frontend lockfile is made with npm 11, the version CI's Node 24 ships.
- A dev-only advisory that `npm audit` reports (cross-spawn here) is fixed in the lockfile in the same change even though the CI gate skips dev dependencies; it takes no changelog line.
- Issue #1470 (Inventory "Created by" filter matched nothing) was one case of about 35 columns in six of ten grids: AG Grid's text filter, quick filter and sort read a column's raw value, never its `valueFormatter` or `cellRenderer`. The owner rejected a two-column patch and asked for every column of every grid, with a guard for future columns.
- One mapper, called by every grid, makes `valueFormatter` the column's text for filter, quick filter and sort. Explicit `filterValueGetter` / `comparator` / `getQuickFilterText` win (rank order, a separate sort key, filter text wider than the cell).
- A sidebar facet holds keys, a column filter holds labels. The cell menu context carries both (`rawValue`, `filterValue`). "Show matching" on a translated column sets the facet only; a person's name or an admin-entered role label still mirrors a column filter.
- Column filters stored before 2.227.0 hold keys and ids. They are translated on load / apply from an explicit key-to-label vocabulary. A model the user edited is stored with the reserved key `__displayText` and never translated again.
- Accepted limit: a column filter is language-dependent; the sidebar is not.

## Tried and ruled out
- Installing with the container's npm 10.9: for a three-package bump it re-resolved the whole Babel dev tree (28 packages added, 21 removed, 16 versions changed) and stripped every `libc` field. Reverted and redone with npm 11, which touched only the packages asked for.
- A fix-only PR followed by re-running the Dependency Bump workflow: two releases and a VERSION / CHANGELOG conflict on the bot's PR.
- Pushing the fix onto the bot's branch: the workflow force-rewrites that branch on its next run, and a session only pushes to its own branch.
- Taking the AG Grid major the bump PR lists as available: it gets its own hand-tested PR.
- A blanket `defaultColDef` / global grid default: AG Grid infers a column's data type from its first row and picks a number or date filter for `filter: true`; a filter getter then feeds that filter a label. The mapper decides per column and pins `cellDataType: false`.
- `cellDataType: "object"` (AG Grid's own "filter on formatted value"): its comparator calls the formatter with a null node and it nulls edits.
- Running the column's formatter over stored filter text: several formatters are catch-alls ("anything not ARCHIVED is Active") and would corrupt a model.
- Installing both a filter getter and a quick-filter getter: the quick filter already reads the filter getter, so the text was formatted twice.
- A contract that only checked "the filter text appears in the cell": a cell reading "w1 gadgets" over a filter reading "w1" passed. It now requires the cell to show exactly its filter text, with named `decorated` exceptions and stale-entry checks.

## Watch out
- `npm audit` with no flags also reports dev dependencies; the CI gate (`audit-ci`, `skip-dev`) does not, so the two can disagree.
- React Router 8.4 changed some exported `UNSAFE_` contexts. `UNSAFE_NavigationContext` still carries `navigator` in 8.5.3, which the unsaved-changes guard patches; check that again on the next router bump.

In the code:
- `cd frontend && npx -y npm@11 install --no-audit --no-fund react-router@^8.5.3`, then `npx -y npm@11 update cross-spawn`, then `npx -y npm@11 ci`.
- Gate: `npx audit-ci@^7 --config ../.github/audit-ci.jsonc`.
- `frontend/src/hooks/useUnsavedChangesGuard.ts` reads `UNSAFE_NavigationContext`.
- `scripts/bump-deps.sh`, `.github/workflows/dependency-bump.yml`.
- `"agSetColumnFilter"` is Enterprise-only. On Community it throws when the filter opens (error #200); a code comment said it degraded to text for two years, on eight columns.
- AG Grid rows are not in DOM order: a browser check of sort order must sort rows by their `row-index` attribute.
- The grid test stub neither filters nor sorts. Only the real-grid integration test and a browser run prove a filter matches.
- Found and left: an option whose key equals another option's label makes a legacy key filter ambiguous (label wins).

- `frontend/src/components/grid/displayColumns.ts`, `displayColumns.integration.test.tsx`, `displayColumns.sourceScan.test.ts`
- `frontend/src/test/displayTextContract.tsx` (`expectDisplayTextContract`, options `skip`, `decorated`, `extraRows`)
- `frontend/src/features/inventory/filterModelDisplay.ts`
- `frontend/src/components/grid/useCellContextMenu.tsx` (`rawValue`), `facetColumnSync.ts` (`nonBlankFacetValue`)
- `.claude/rules/frontend-grids.md`, `frontend/UI_GUIDELINES.md` §3.6
