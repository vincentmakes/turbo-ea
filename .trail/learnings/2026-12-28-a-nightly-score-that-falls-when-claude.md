---
title: "A nightly score that falls when a backend file lands on another shard can be that shard's old survivors, kept because its test map grew while the file was else…"
author: Claude
date: 2026-12-28
branch: main
cost: { minutes: 1, tokens: 3462 }
id: l-f40d23c8
scope: repo
status: active
src: agent
touches:
  - scripts/mutation/mutmut_scope.py
---

## Decided
After nightly run 96 (28 December 2026), `ai_suggest.py` read 69.1% against 88.6% in run 94 and `calculation_lint.py` 62.3% against 78.1%. Neither file nor its tests had changed since 26 November and 1 December. Nothing regressed: both files had just been dealt to a shard whose cache held older verdicts for them, and that shard never re-tested them.

Proof for `ai_suggest.py`, from the shard state archives:
- Until 17 December every shard's test map linked 14 tests to `_require_ai_ready`, and every shard scored it 29 killed, 18 survived.
- 20 December, the first night of the wider relink rule (#1547), on shard 2 where the file was in scope: the map gained 11 tests, the survivors were reopened, 43 killed, 4 survived. Shards 3 and 1 then reported the same.
- By 24 December the maps of shards 4 and 5 held the same 25 tests while the file was not in their scope, with verdicts still 29 and 18.
- 27 December the file was dealt to shard 4. Its map already had the 25 tests, so the relink found nothing to gain and reopened nothing. Run 96 reports shard 4's verdicts from before 18 December.

Why: relinking makes mutmut collect a whole test again, which links that test to every function it runs, in scope or not. Only the in-scope functions that were being relinked and gained a test have their survivors reopened. A function that gains links as a side effect, in a file out of that shard's scope, keeps survivors that were never run against the new links, and nothing reopens them later because the map no longer grows.

`calculation_lint.py` on shard 1 is the same end state (map complete, `_wrapper_derived` 0 killed of 29 from 29 November or earlier, 19 killed on every other shard since 2 December). When shard 1's map gained its links is not known: those state archives had expired.

Between runs 94 and 96, 214 of 270 backend files changed shard; 159 mutants went killed to survived in 20 files and 219 went the other way in 22 files. All but 13 of the 159 are in files that changed shard.

## Tried and ruled out
- Reading the drops as lost tests: three other shards killed the same mutants with the same linked tests, and at commit ca65ba4 three of four hand-made changes to `_wrapper_derived` and `_is_data_name` fail the unit tests.
- Blaming run 95's failure or its fix: the verdicts are in shard 4's records from 29 November.
- Comparing against the previous night only: run 95 had left 22,395 backend mutants pending, which inflated its scores and made 70 files look fallen. Compare against the last night that measured everything.

## Watch out
- State archives (`nightly-state-backend-N`) expire before the `mutation-baseline` records do: on 28 December the states of 1 and 2 December were gone, the records were still there back to run 75 (29 November).
- Durations in a `.meta` file tell independent measurements apart: two shards with identical verdicts but slightly different durations each measured for themselves.
- In a `.meta` file exit code 1 is killed, 0 is survived, None is unchecked.

In the code:
- scripts/mutation/mutmut_scope.py: run() computes `gained` over `relinked` only and calls reset_verdicts with `in_scope`; relink_underlinked drops test durations so mutmut collects those tests again; reopen_survivors covers changed test modules only
- Records: mutation-baseline artifact, mutation-records-backend-N.json, per run
- Runs: 94 = 51637935246, 95 = 52146628551, 96 = 52220334953, 89 = 50117565708, 90 = 50659740235
