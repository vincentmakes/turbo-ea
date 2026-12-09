---
title: "Stryker dropped a whole frontend test file, and the generated ArchiMate geometry is pinned by a digest"
author: Claude
date: 2026-12-09
branch: claude/practical-edison-88u87s
cost: { minutes: 125, tokens: 574011 }
id: l-f7de36fb
scope: repo
status: active
src: agent
touches:
  - frontend/src/lib/archimate.test.ts
  - frontend/src/lib/archimateNodeShapes.test.ts
  - frontend/src/lib/archimateNodeShapes.ts
  - frontend/scripts/gen-archimate-icons.mjs
---

## Decided
- A frontend test that reads a file outside `frontend/` in a `describe` body is dropped whole from Stryker's run, so the module it tests scores as untested. Vitest runs a SKIPPED suite's body to collect it, so `describeSourceScan` does not protect a read placed there, and Stryker's sandbox has no `backend/` beside its copy of the frontend: the read throws at collection and the file is left out. `src/lib/archimate.test.ts` read `backend/app/services/archimate.py` that way, so archimate.ts L382/384/406 survived on PR #1503 although its assertions pin them. Fixed by reading inside each `it`.
- The generated `archimateNodeShapes.ts` tables (1,069 static mutants, covered only by `extensionHost.test.tsx`'s in-test import of the view) are killed by a digest: the generator writes `ARCHIMATE_NODE_SHAPES_DIGEST` (SHA-256 of JSON.stringify of the four tables, object keys sorted) and a test that loads the module fresh (`vi.resetModules()` + `import()`) recomputes it. A hand edit or bad merge of the generated file fails the suite as well.

## Tried and ruled out
- A `mutate` exclusion or a file-wide `Stryker disable` on the generated file: it narrows what is measured, which the guard ratchet refuses without a maintainer.
- Editing `extensionHost.test.tsx`, whose in-test import is what made those mutants "hybrid": changing which test owns that import graph changes what is measured for every later PR.

## Watch out
- Whether a test file ran at all: its path must be in `mutation.json`'s `testFiles`.
- How it was proved without Stryker: copy `src`, the configs and VERSION into a scratch dir, symlink node_modules, and run `npx vitest run --config vitest.stryker.config.ts src/lib/archimate.test.ts` there: 0 tests before the fix, 102 after.
- A static mutant is killed only by the test that re-evaluates its module; hand-check one with `-t` on that fresh-import case alone, since a plain edit is seen by every other test too.

In the code: frontend/src/lib/archimate.test.ts (readPy inside the tests), frontend/scripts/gen-archimate-icons.mjs (canonicalJson, shapesDigest), frontend/src/lib/archimateNodeShapes.test.ts ("its tables hash to the digest the generator wrote"), frontend/vitest.stryker.config.ts, frontend/src/test/sourceScan.ts.
