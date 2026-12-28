---
title: "A test left out of mutation runs is still imported there, so one that parsed all of app/ on import ran every backend nightly shard out of memory"
author: Claude
date: 2026-12-28
branch: claude/funny-brahmagupta-pvpopa
cost: { minutes: 9, tokens: 172334 }
id: l-de4b2d80
scope: repo
status: active
src: agent
touches:
  - backend/tests/services/test_compose_env_passthrough.py
  - backend/tests/core/test_conftest_mutation.py
  - scripts/mutation/mutmut_scope.py
  - ".github/workflows/mutation-nightly.yml"
---

## Decided
Nightly mutation run 95 (27 December 2026, commit 0c64575) was red on all six backend shards within ten minutes; the frontend and MCP shards and the report job were green. Cause: a guard test added the day before (#1564) built its `parametrize` list at the top of the module by parsing every file under `app/` and keeping all the trees. The `source_scan` marker leaves such a test out only after collection, so pytest still imports the module under mutmut, where `app/` is mutmut's copy. Measured on the shard's own saved state: 293 MB of source against 6.6 MB for the real tree (44 times), and the same parse under the nightly's 3 GiB address cap hits MemoryError after 196 of 397 files. On the real tree it peaks at 0.26 GiB.

The fix is in the test: the scan moved into a cached function behind a fixture, so import reads nothing. A guard now imports every module that carries the marker and fails one that opens an `app/*.py` file while importing.

Second gap found on the way: the failure happened in mutmut's collection pass, which the wrapper did not report through the harness, so the run's only annotation was "Process completed with exit code 1" and the survivors issue named no test. That pass now names its tests like a failed clean test.

## Tried and ruled out
- Blaming the nightly's memory cap or raising it: the cap did its job; the PR's own mutation job passed only because it has no cap.
- Running mutmut locally to reproduce: not needed and against the repo rule. The `nightly-state-backend-N` artifact of the red run holds mutmut's copy of `app/`; parsing it under `RLIMIT_AS` reproduces the error in seconds.
- Skipping whole marked files in the plugin before import: it would need to detect the marker from the file's text, and per-test markers would still import.

## Watch out
- A red nightly where every backend shard dies in minutes in "first half of the budget" is a collection failure, not a test failure; the test is named at the end of the mutate step's log, after "ERROR collecting".
- The state archive holds symlinks; this container's tar unpacks them as plain files, which also makes `test_a_packed_state_comes_back_with_its_links_still_links` fail locally, with or without any change.
- `ruff format` from the backend directory with `../scripts` as a target reformats files CI never checks; format `backend/` only.

In the code:
- backend/tests/services/test_compose_env_passthrough.py: _services, the service fixture
- backend/tests/core/test_conftest_mutation.py: app_sources_read_on_import, test_no_source_scan_reads_app_while_its_module_is_imported
- scripts/mutation/mutmut_scope.py: generate (on_failure), report_harness_failure (phrase), _STATS_PASS
- .github/workflows/mutation-nightly.yml: MUTMUT_VMEM_KB
- gh api repos/<owner>/<repo>/actions/runs/<run>/artifacts, then the nightly-state-backend-N zip
