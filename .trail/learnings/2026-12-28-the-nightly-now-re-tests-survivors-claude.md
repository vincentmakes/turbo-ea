---
title: "The nightly now re-tests survivors whenever a re-link grows a function's tests anywhere in a shard's cache; two other ways the test map grows still re-test not…"
author: Claude
date: 2026-12-28
branch: claude/funny-brahmagupta-pvpopa
cost: { minutes: 1, tokens: 3892 }
id: l-39bf5f80
scope: repo
status: active
src: agent
touches:
  - scripts/mutation/mutmut_scope.py
  - backend/tests/core/test_mutation_scripts.py
  - scripts/mutation/README.md
---

## Decided
Owner, 28 December 2026: fix going forward only. After a re-link collection a shard reopens the survived and "no tests" verdicts of every function its map already held that gained a test, in every file of its cache. Mutants reopened in a file outside that night's scope stay unchecked and are tested when the file is next dealt to that shard. No one-off re-test of existing survivors.

So verdicts that were already out of date on 28 December 2026 were left as they were: `ai_suggest.py` read about 69% whenever shard 4 or 5 held it and `calculation_lint.py` about 62% on shard 1, until their code or one of their tests changes.

## Tried and ruled out
- Re-testing every backend survivor once (about 13,000): offered again because run 96 tested 22,395 mutants in one night; the owner chose the forward fix alone.
- Reopening a function only because it is new to the map: such a function can hold "no tests" verdicts but no survivor, and those are reset when its file is in scope.

## Watch out
The review of this fix found two older paths it does not cover:
- A re-link collection that fails or is cancelled loses its gains. The dropped durations and the "tried" record are written before the second collection; the next run's first collection links the tests before the map is read for comparison, and the functions are already marked tried.
- New test ids in a test module whose file did not change (a parametrize over app data, a conftest fixture) are collected with no reset: survivors are reopened by changed test module only.

Some functions gain a test at every re-link (169 on shard 4 in two periods running, some through caches that make which test reaches them depend on test order). Their survivors are re-tested each time; watch the "function(s) gained a test" line in the shard log.

Cost measured on real states: 114 to 506 survivors reopened per shard per re-link event, most of them out of scope that night.

In the code:
- scripts/mutation/mutmut_scope.py: run(), the block after the second generate (gained, elsewhere, outside); relink_underlinked writes mutmut-relinked.json before that generate
- backend/tests/core/test_mutation_scripts.py: the three tests named "...out_of_scope_that_gained...", "...gained_no_test_keeps...", "...in_scope_that_gained_a_test_on_the_side..."
- scripts/mutation/README.md: "A new function is linked to the tests that already run it"
