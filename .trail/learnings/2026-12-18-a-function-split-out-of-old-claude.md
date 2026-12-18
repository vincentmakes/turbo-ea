---
title: "A function split out of old code is linked only to its pull request's new tests in the nightly's test map, so its mutants survive although the older tests kill…"
author: Claude
date: 2026-12-18
branch: claude/brave-mccarthy-nroevb
cost: { minutes: 20, tokens: 365411 }
id: l-ead6657b
scope: repo
status: active
src: agent
touches:
  - ".github/pull_request_template.md"
  - CLAUDE.md
  - CHANGELOG.md
  - VERSION
  - backend/app/api/v1/users.py
  - backend/tests/api/test_users.py
  - docs/admin/extension-authoring.md
  - docs/admin/extensions.ar.md
  - docs/admin/extensions.da.md
  - docs/admin/extensions.de.md
---

## Decided
- The mutation nightly of 17 December 2026 was red because `workspace_io/applier.py`, a critical module with a 97% floor, fell from 99.5% to 95.6%. It was not a gap in the tests. #1538 moved the body of the import engine's `_run` into a new `_run_sections`. mutmut records which functions a test runs once, the first time it sees the test, so the cached map linked `_run_sections` to the 41 tests that pull request added and not to the 265 that had run the same code the night before (130 killed, 2 survived). 104 of its 167 mutants survived.
- The nightly's relinking step used to act only on a function the map links to NO test. It now looks at every function with an open verdict (unchecked, no tests, survived), collects again the tests of its callers and of its module that the map does not link to it, and re-tests the survivors only of the functions that gained a test.
- The PR job passed #1538 because it scores changed lines only, and the new tests cover those. The same rule now runs there, so a new function's changed-line mutants are scored against the older tests as well.

## Tried and ruled out
- Writing more tests for the applier: the tests exist; the previous night's verdicts for the same code prove it.
- Re-testing the survivors of every function that was looked at: most of a module's tests do not run a given function, so that would be about 13,000 of the slowest mutants. Only a function whose link set grew is reopened, which needs the collection to happen before naming (a second generate-only pass).
- Detecting "new function" from the hashes before and after generating: it misses a file dealt to another shard later, whose cache never relinked it, and it would not have repaired `_run_sections`, already a night old.
- Limiting the PR job to new functions for cost: the median function lacks 65 candidate tests and the whole suite is about 25 minutes of test time for 20,000 tests, so a pull request pays about a minute.

## Watch out
- The proof: in the shard's state archive, `tests_by_mangled_function_name` for the new function lists only test modules the pull request added, while its caller (the old name) lists the old ones. Compare per-mutant records of the two nights in the `mutation-baseline` artifact: the old function's mutants are "gone", the new one's are "absent → survived".
- The other "score fell" flags that night (deps.py, eol.py, main.py, brand_icons.py, card_completeness.py) were all files that had just moved shard, with a handful of killed → survived flips and no code change: each shard has its own map, and they differ (456 against 470 tests for the same function). None was under a floor.
- The first night a shard runs the wider rule it looks at every function with a survivor: on shard 6 that was 199 functions and 3,582 tests to collect again, about ten minutes.
- `TestNightlyState::test_a_packed_state_comes_back_with_its_links_still_links` fails in the cloud sandbox on unmodified main (a symlink does not come back from tar there); it passes in CI.

In the code: scripts/mutation/mutmut_scope.py (relink_underlinked, linked_tests, generate, reset_verdicts, _OPEN; run() generates a second time when something was dropped), scripts/mutation/README.md ("A new function is linked to the tests that already run it"), backend/tests/core/test_mutation_scripts.py (TestRelinkUnderlinked; "a shard reopens the survivors of a function linked only to new tests"). Evidence: run 50117565708, nightly-state-backend-6 (mutmut-stats.json, app/services/workspace_io/applier.py.meta), mutation-baseline of runs 49862966158 and 50117565708.
