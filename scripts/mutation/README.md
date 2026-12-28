# Mutation testing

Line coverage says a test *ran* a line. Mutation testing says a test would
*notice the line being wrong*: the tool makes one small change at a time —
`<` to `<=`, a condition to `True`, a return value to `None` — and reruns the
tests that reach it. The mutant is **killed** when a test fails and
**survives** when every test still passes. A survivor is a change to the code
that nothing checks.

| Suite | Tool | Config |
|---|---|---|
| backend | [mutmut](https://github.com/boxed/mutmut) 3, pinned exactly | `[tool.mutmut]` in `backend/pyproject.toml` |
| MCP server | mutmut, same pin | `[tool.mutmut]` in `mcp-server/pyproject.toml` |
| frontend | [StrykerJS](https://stryker-mutator.io/) + `@stryker-mutator/vitest-runner` | `frontend/stryker.config.json` |

The rule this enforces is gate 3 of the Testing Conventions in `CLAUDE.md`.

## What runs where

**On every pull request** (`ci.yml`): `Backend Mutation Tests`,
`MCP Mutation Tests` and `Frontend Mutation Tests`, each when its suite
changed.

1. `changed_lines.py` lists the lines the PR adds or modifies (merge base vs.
   working tree; a pure deletion adds nothing to test).
2. The suite's tool mutates what those lines belong to:
   - mutmut: the mutants **on a changed line** of every top-level function
     or method the change touches (`mutmut_scope.py run --changed`). mutmut
     itself only takes whole functions, so they are generated first and then
     named one by one — the same mutants step 3 keeps.
   - Stryker: the exact **line ranges** (`stryker_scope.py args`), because its
     `--mutate` accepts `file:first-last`.
3. The collector keeps the mutants that sit **on a changed line** and writes
   them as records (`mutmut_scope.py collect`, `stryker_scope.py collect`).
4. `gate.py --scope diff` scores them: killed / (killed + survived). It fails
   under the `[diff]` floor in `floors.toml`, once at least `min_mutants` are
   in scope; below that it warns and the PR's Test Plan answers for each
   survivor. The changed lines of a file listed under `[modules]` answer to
   that module's own floor instead, however few they are: the diff floor's
   60% let #1247 add 540 mutants to a 97% module and take it under its floor,
   which only the nightly noticed. A survivor there is killed, or marked with
   a reasoned pragma when it is genuinely equivalent.

**Every working-day evening** (`mutation-nightly.yml`, Sunday to Thursday,
17:13 UTC; GitHub starts it several hours late, so the results land before the
next morning): the whole codebase, so the existing features are measured, not
just new lines.

- Every mutable file is dealt into shards (6 backend, 1 MCP, 8 frontend) and
  each shard keeps its results from one run to the next: mutmut's `mutants/`
  directory, Stryker's incremental files. They are kept as an artifact of the
  run (`nightly_state.py`), a tarball because mutmut's state is full of
  symlinks into the repository that an artifact would follow and bring back as
  stale copies. The next night restores the newest one on `main`. They used to
  be an Actions cache, and the repository's 10 GB cache limit evicts the least
  recently used first: run 35 (2026-10-15) found 13 of the 15 shards' caches
  gone and restarted the frontend's complete baseline from nothing. The cache
  restore is still there as the fallback when no artifact is found. mutmut
  saves every verdict as it lands, so a shard that
  runs out of its `--budget` stops cleanly and the next night resumes from the
  functions still unchecked (see below). Once the baseline is complete, only
  functions that changed are re-tested, plus the survivors that a changed
  test runs.
  Stryker writes its report only when a whole run completes, and when it is
  stopped it saves only a partial incremental file (the mutants it tested so
  far), so `stryker_scope.py nightly` splits each frontend shard into stable
  chunks of files, each with its own incremental file and last report, runs
  them oldest first until the budget is spent, and lets a chunk cut off by
  the budget keep its previous report. The cut chunk's next run resumes from
  its partial incremental file, so it still finishes as long as each budget
  adds to it; the nightly warns "raise CHUNKS" only when a chunk had (nearly)
  a whole budget and measured nothing new, since raising `CHUNKS` re-deals
  every file and throws that progress away.
  A chunk whose last report was made from the same inputs is skipped (see
  below). Frontend files are dealt to shards and chunks by a hash of their
  path, never by size, so a file stays where its kept verdicts are; a
  size-balanced deal moved most files to another shard every night, where
  they were scored from whatever old report that shard held. A chunk's
  report is read only for the files the chunk holds now, because Stryker's
  incremental mode copies the old mutants of a file that left the run into
  every later report.
- The `report` job runs `gate.py --scope suite --allow-pending` per suite
  against the `[suite]` floor and each `[modules]` floor. A floor applies once
  everything it covers is measured; until then the summary shows baseline
  progress. A frontend file no chunk has measured yet is one placeholder
  record (`gate.UNMEASURED_FILE`) standing for an unknown number of mutants,
  so progress counts such files apart from the mutants still to test and
  gives no percentage while any is left (a floored one otherwise, so it never
  reads 100% early). Stryker names a file in its report only when it holds a
  mutant, so a type-only module or a re-export barrel gets no placeholder once
  its chunk has run over the current tree (`_measured_on`); otherwise it would
  keep the baseline from ever reading complete. It names files whose score fell
  since the previous night.
- It keeps one open issue, **Mutation nightly: survivors by module**. It opens
  with a status block (each suite's score against its floor or its baseline
  progress, the critical modules, the files whose score fell since the previous
  run), then the backlog: critical modules first, then by survivor count, per
  function. Every run rewrites the body, so it is a report, not a bug list and
  not a place for notes: those go in a comment, a pragma or a floor.
- The PR jobs restore the nightly's mutmut cache, which is why backend shard 1
  and the MCP shard still save one beside their artifact (and no other shard
  does). That is what spares them
  mutmut's stats pass, a **serial** run of the whole suite that maps each test
  to the functions it reaches (about an hour for the backend on a runner).

## Floors

`floors.toml` holds three kinds of floor, all integer percentages:

| Section | Measured on | Enforced by |
|---|---|---|
| `[diff]` | mutants on a PR's changed lines | the PR jobs |
| `[suite]` | every mutant of a suite | the nightly |
| `[modules]` | every mutant of one critical file, and its changed lines on a PR | the nightly, and the PR jobs |

They only go up. A PR that raises a measured score raises its floor in the
same diff. Nothing ever lowers one, and the way past a floor is never to
exclude code from mutation.

A mutant that **no test reaches** counts as survived. It is the worst
finding, not an exemption.

## Running it locally

The Python suites need their dev dependencies (`pip install -e ".[dev]"`,
which brings the pinned mutmut). The backend also needs the test database:
`./scripts/test.sh` starts one, or point `POSTGRES_*` at any Postgres and set
`TEST_DB_REQUIRED=1` so a missing database fails instead of skipping.

```bash
make mutation-diff                                   # the PR gate, against origin/main
make mutation-diff BASE=origin/some-branch
make mutation-backend FILE=app/services/lifecycle.py # one module, every mutant
make mutation-mcp FILE=turbo_ea_mcp/oauth.py
make mutation-frontend FILE=src/lib/searchRank.ts
make mutation-clean
```

Then read the results:

```bash
cd backend && mutmut browse        # interactive: every mutant, its diff, re-test one
cd backend && mutmut show app.services.lifecycle.x_is_live_in_fiscal_year__mutmut_7
open frontend/reports/mutation/index.html
```

Never run `mutmut run` by hand; go through `mutmut_scope.py` (the make targets
do). It builds the shadow root (below) and passes the mutant-name patterns
that scope the run.

## Dealing with a survivor

In this order:

1. **Add the assertion it exposes.** The survivor's diff shows exactly which
   behaviour no test pins: a boundary (`<` vs `<=`), a branch nobody takes,
   a value nobody checks.
2. **Delete the code it proves dead**, when no behaviour depends on it.
3. **Suppress it with a reason**, only when the mutant is *equivalent*: it
   cannot change behaviour, so no test could ever kill it.

   ```python
   x = max(0, n)  # pragma: no mutate, equivalent: n is a count, never negative
   # pragma: no mutate block, generated lookup table, compared whole in test_x
   ```

   ```ts
   // Stryker disable next-line EqualityOperator: 0 and -0 render the same here
   ```

   The Python separator is a **comma**. mutmut splits its pragma on one, so
   `# pragma: no mutate block: why` silently degrades to a single-line pragma.
   And mutmut reads a trailing pragma only at the **end of a statement** (or a
   compound header such as `if …:`), where it covers mutants anchored on the
   statement's first line. One after an argument inside a multi-line call is
   not read at all and suppresses nothing; split the equivalent value into a
   statement of its own, or restructure so the mutant cannot exist.
   Stryker takes the reason after a colon. Every suppression carries a reason
   of real words (`test_mutation_pragmas.py` checks), and the PR's Test Plan
   names it.

A PR that only adds tests to kill survivors from the nightly issue is a
complete PR on its own: no product change, no version bump. It raises the
touched module's floor in the same diff.

## Why it is built this way

Each of these was found the hard way while wiring it up; keep them.

- **The shadow root** (`shadow_root.py`). mutmut copies the source and the
  tests into `<suite>/mutants/` and runs them from there, so every test that
  finds a file with `Path(__file__).parents[N]` — workflow guards, migration
  tests, the extension loader's `VERSION` check — looks one directory too
  deep, and the stats pass (run with `-x`) stops at the first. The script
  makes `<suite>/mutants` a link to `.mutation/<suite>/<suite>/`, inside a
  per-suite mirror of the repository made of symlinks, so the parents line up
  again. It also refreshes the data files under the source paths: mutmut never
  updates a non-Python file its copy already has, so a restored cache once kept
  `main`'s `consent_locales/en.json` and a branch's new tests failed on the keys
  it had just added.
- **Source scans are left out.** Some guard tests read `app/` as text with
  `ast` or a regex. Under mutmut `app/` is its rewritten copy, so those scans
  fail, and they could never kill a runtime mutant anyway. Mark such a test
  module with `pytestmark = pytest.mark.source_scan` (or one test with the
  decorator) and `backend/tests/mutation_plugin.py` deselects it whenever
  mutmut runs pytest. A missed one stops the stats pass, which runs with
  `-x`; the shard names it in an `::error::` annotation and in its harness
  file, like a test the clean test failed on. The plugin keys on
  `MUTANT_UNDER_TEST` being *set*: mutmut runs its clean test with it set to
  an empty string, and that clean test is the whole suite (see below).
  **The marker leaves a test out after pytest has imported its module, so the
  reading belongs inside the test** (or a fixture, or a `functools.cache`d
  function), never at the module's top level to build a `parametrize` list.
  Nightly run 95 lost all six backend shards in ten minutes to one module that
  parsed every file of `app/` on import: 0.26 GiB on the real tree, and past
  the 3 GiB cap on mutmut's copy, which is 44 times the size.
  `test_no_source_scan_reads_app_while_its_module_is_imported`
  (`tests/core/test_conftest_mutation.py`) fails such a module on the pull
  request, where the mutation job has no memory cap and passed.
- **Decorated functions are never mutated.** mutmut skips any function with
  a decorator other than a bare `@staticmethod` / `@classmethod`, which
  includes every FastAPI route handler. The PR job lists changed functions
  of that kind in its summary. Logic that should be held to a mutation score
  belongs in a plain function the handler calls, as the shared write paths
  already are (`card_write_service`, `adr_service`, `risk_service`).
- **Never scope with `only_mutate`.** It is not part of mutmut's config
  fingerprint, so changing it between runs keeps the old test-to-function
  stats, and every function newly in scope reads "no tests". Runs are scoped
  by mutant-name patterns instead, and every run generates every file.
- **Always pass patterns.** Without mutant names, mutmut's "clean test" step
  reruns the whole suite serially a second time.
- **A nightly shard names only the functions still unchecked.** mutmut keeps
  a verdict only for mutants it was *not* asked for by name: every mutant a
  pattern on its command line matches is re-tested, verdict or not. A shard
  that passed its files' patterns re-tested its whole baseline every night,
  fastest first, and once that took the whole budget, the unchecked mutants
  (the slow ones, last in mutmut's order) never came up: on 2026-10-07 the
  backend shards ran at over a mutant a second all night and the baseline
  stayed at 95%. `mutmut_scope.py run --shard` therefore runs mutmut once on
  a name that matches nothing, which regenerates the mutants, resets the
  verdicts of every function whose code changed, and stops before any test.
  It then reads the `.meta` file beside each mutated file and names only the
  functions that still have a mutant without a verdict, or, where only some
  of a function's mutants lack one, those mutants by name, so the killed
  ones are not re-run. `--files` still names everything, because there a
  re-test is what was asked for. None of this
  shrinks mutmut's clean test: a function pattern never matches the name
  mutmut files that function's tests under, so it runs the whole suite.
- **A changed test reopens the survivors it runs.** mutmut keeps a verdict
  until its function's *code* changes; a new or edited test revisits
  nothing, so a tests-only PR's kills would never reach the nightly and its
  floors would fail against the old survivors. Between generating and
  naming, `reopen_survivors` resets every survived or untested mutant whose
  function a changed test module runs (by mutmut's own stats, which the
  generate step has just updated with any new tests). "Changed" is judged
  against `mutants/mutmut-tests-digest.json`, a hash per test module that
  each run leaves in the kept directory; the first run, with no digest
  yet, asks git what changed since the commit mutmut's stats were built at,
  fetching that commit into the shallow checkout, and treats every test
  module as changed if git cannot say. The reopening covers every file in
  the shard's cache, not only the files the shard owns that night. Each
  backend shard keeps its own `mutants/`, and the digest moves on every
  night, so a file the day's merges dealt back to a shard used to arrive
  with the verdicts that shard had given it on its last visit, before the
  tests that run it changed. Nightly run 61 reported `deps.py` falling from
  53.3% to 45.9% that way: shard 1's map linked two tests to
  `get_optional_user`, yet all 23 of its mutants still read "no tests".
  Files outside the shard's scope are reopened but never named, so this
  costs no test time. For the same reason a shard also resets every "no
  tests" verdict in its scope whose function mutmut's map links to at least
  one test: mutmut writes that verdict only when the map links none, so such
  a verdict is out of date, and once re-tested it becomes a real one.
- **A new function is linked to the tests that already run it.** mutmut
  records the functions a test runs once, the first time it sees the test,
  and the PR jobs use the nightly's map. A function written after that is
  linked only to tests that are new too. A helper extracted from code the
  existing tests already ran scored "no tests" on every mutant, in its PR
  and every night after (#1222). One that came with tests of its own was
  scored against those alone: #1538 moved the body of the workspace import's
  `_run` into a new `_run_sections`, the map linked it to that pull
  request's 41 tests and not to the 265 that had run the same code the night
  before, 104 of its 167 mutants survived, and `workspace_io/applier.py`
  fell from 99.5% to 95.6%, under its 97% floor (nightly of 2026-12-17).
  Before naming, `relink_underlinked` therefore takes each function in
  scope, linked to a test or not, finds the tests linked to the functions
  that call it (resolved through imports, `self`/`cls` and module
  attributes, never a bare `obj.name`, which would make every `d.get` a
  caller of a new `get`; up through three levels of callers linked to none)
  and the tests of its module, narrowed to the test modules named after it —
  a route handler is a caller mutmut never links, being decorated — and
  drops the durations of those the map does not link to it from
  `mutmut-stats.json`: mutmut then takes them for new and collects them
  again. In a PR job that is all, since its mutants are named anyway. A
  shard looks at every function with a mutant unchecked, untested or
  **survived**, generates a second time so the collection happens before
  anything is named, and resets the survived and "no tests" verdicts of the
  functions the map now links to a test it lacked: only those, because most
  of a module's tests do not run a given function, and re-testing every
  survivor whose function was looked at would be some 13,000 of the slowest
  mutants. That covers every file in the shard's cache, not only its scope: a
  test collected again is linked to every function it runs, and the map never
  gains the same link twice, so a function in another shard's file would
  otherwise keep survivors those tests never ran against. Nightly run 96
  reported `ai_suggest.py` falling from 88.6% to 69.1% that way. A function
  that gains links only as such a side effect counts if the map already held
  it, and mutants reopened out of scope wait, untested, until the shard is
  next dealt the file. The rule acts when a link set grows, so it does not
  repair a verdict that was already out of date: shard 4's survivors for
  `ai_suggest.py` stay until its code or one of its tests changes. Each
  function is tried once per version of its code (mutmut's own hash, kept in
  `mutants/mutmut-relinked.json`), so one whose callers' tests do not reach
  it costs one extra collection, not one a night.
  The first night a shard runs this it looks at every function with a
  survivor: on shard 6's state of 2026-12-17 that was 199 functions and 3,582
  of 20,205 tests to collect again, about ten minutes of test time.
- **`TEST_DB_REQUIRED=1`.** `backend/tests/conftest.py` skips every database
  test when Postgres is unreachable. Under mutmut that reads as "nothing kills
  anything" and still exits 0, so the mutation jobs turn the skip into a
  failure.
- **One schema per mutmut worker.** mutmut forks several pytest runs at once;
  `_worker_schema()` gives each its own Postgres schema, as it already did for
  pytest-xdist.
- **Stryker's Babel.** The instrumenter needs Babel 8, while the app's
  security override pins `@babel/core` to 7 everywhere. A nested override in
  `frontend/package.json` gives the instrumenter its own; without it,
  printing any TypeScript generic crashes Stryker.
- **Stryker runs Vitest in worker threads**, where `vi.stubEnv("TZ", …)` is
  silently ignored, so a suite that pins a timezone fails Stryker's initial
  run and aborts it. `frontend/vitest.stryker.config.ts` finds those suites
  by scanning for the stub and leaves them out of mutation runs only.
- **A test that fails only in Stryker's initial run has a race the slower
  run exposed.** The mutated files are instrumented, so everything that
  renders them is slower, and a window a normal run never hits opens up.
  Read the assertion message before deciding the cause: `Unable to find an
  element …` is a wait that ran out, while `element could not be found in
  the document` means an element was found and then removed, i.e. something
  remounted it. Reproduce with `make mutation-frontend FILE=<the mutated
  file>`, which runs the same related tests the same way, then fix the race
  (in the product if the product remounts, in the test if the test reads
  too early). Raising a timeout fixes neither, and the test is never
  excluded to get past it. Three ADREditor runs failed this way: the editor
  rendered its confirmation toast inside both its loading branch and its
  loaded page, so navigating to a new decision remounted it. The sandbox
  does have a wait budget of its own: `src/test/mutationSandbox.ts` gives
  Testing Library's `findBy*` / `waitFor` 5 s there instead of the suite's
  1 s, because the instrumented single-thread run renders several times
  slower and a correct `findByText` on a large page ran out of 1 s with no
  race anywhere (CardDetail, 2026-10-08). The normal suite keeps 1 s, so a
  slow render still fails a PR; a test that still fails in the sandbox has
  a race. One such race comes from TipTap itself: its `focus()` command
  focuses the editor a frame later, inside `requestAnimationFrame`, so a
  test that simulates a blur right after `focus()` must first wait for
  `editor.isFocused`, or the late focus lands after the blur and undoes it
  (RichTextEditor, nightly run 61).
- **One kind of those races, a test that reads too early, the race probe
  reproduces in seconds.** Its shape is a `waitFor` whose condition is
  already true on its first check — `expect(api.get).toHaveBeenCalled()`,
  which proves the request was *sent* — followed by a synchronous query for
  what the *answer* renders. Testing Library then lets one zero-delay timer
  pass before the test continues, and React's scheduler posts its work
  through `setImmediate`: on a quick run React usually wins, under Stryker it
  loses about one time in twenty, and the nightly runs the suite some 130
  times. Run 68 was this (`RelationsSection.lifecycle.test.tsx`, fixed by
  `1407ad7`). `frontend/src/test/raceProbe.ts`, loaded first by
  `frontend/vitest.race.config.ts`, holds every `setImmediate` callback back
  2 ms on the real clock, so every React commit lands after that timer: a
  correct test passes as before, and that test fails 5 runs of 5.
  `cd frontend && npm run test:race -- <file>` reproduces it without
  Stryker; the `Frontend Race Probe` job runs it on every pull request's own
  tests, so a new one is caught before it merges. A wait on a mock call
  proves the request was sent, not that its answer rendered: wait for the
  element the assertion reads (`findBy*`), or put the assertion inside the
  `waitFor`. **What it does not force:** a wait that turns true later (an
  `onError` called before the `finally` that re-enables a button; run 60's
  callback asserted unwaited after the commit whose effect calls it, which
  fails under the probe 3 runs of 5), and timing that goes through
  `requestAnimationFrame` (run 61, TipTap's late focus, above).
- **The sweep is the nightly's view of the suite, in about half an hour.**
  `cd frontend && npm run test:race:sweep` (`vitest.race-sweep.config.ts`)
  holds React's work back 60 ms — above `waitFor`'s 50 ms poll, which a wait
  that turns true later needs — with what Stryker's dry run loads: the
  sandbox's 5 s wait and `MUTATION_SANDBOX=1`. A wait that only ran out of
  the suite's 1 s budget passes there, so what fails is a wrong order, as in
  the nightly. It is a diagnosis tool, run by hand, not a CI gate. A
  whole-suite run at 60 ms (the earlier probe, the 1 s wait) failed 83 tests
  in 35 files, 71 in 29 when re-run in sweep mode; the next night, run 69
  went red on one of them (`MentionPopup`'s scroll on a key, a race in the
  product). That list was re-swept file by file until it passed 3 runs of 3;
  the whole suite has not been swept clean in one run. Each failure is one of three things: an early read, fixed
  in the test; a race in the product, fixed with a regression test that
  fails on the old code at any speed when it is small and clear, reported
  otherwise; or an artifact of the delay, left alone with the reason
  written down. The probe itself was one: it delayed every `setImmediate`
  user, so fake timers' async ticks ran out of their 15 s; it now holds back
  only React's scheduler. For a test the nightly names, run the sweep on
  its file (`npm run test:race:sweep -- <file>`) before touching it.
- **A re-run re-tests the same commit.** A scheduled run takes its snapshot
  when it starts, and "Re-run failed jobs" tests that snapshot again: run 68
  failed on a test fixed on `main` an hour after the snapshot, and its re-run
  failed the same way. When the fix is already on `main`, start a new run
  (Actions → *Mutation nightly* → *Run workflow* on `main`) instead; the
  harness section of the report names the run's commit and links what `main`
  has gained since.
- **A test that fails on unmutated code is named, and the shard stays red.**
  Every red nightly of October 2026 was one such test — Stryker's initial
  run of a chunk, or mutmut's clean test of a shard — and its name sat
  thousands of lines deep in the output, past the 5,000 lines the Actions
  log API returns. `stryker_scope.py nightly` and `mutmut_scope.py run` now
  read the names off their tool's output (`harness.py`), print one
  `::error::` annotation per test, say so on the chunk's status line and
  append the entries to `mutation-harness-<suite>-<shard>.json`, which the
  shard uploads; the report job renders every such file at the top of its
  summary and of the survivors issue (both halves append, so a test that
  failed twice shows "2×", a deterministic failure rather than a one-off).
  The chunk and the shard job still fail — a chunk that measured nothing is
  not a pass — and nothing is retried: the section exists so the morning's
  job is the fix, not the dig. The backend's checkpoint and second half now
  run after a failed first half too, as the frontend's always did, so an
  intermittent clean-test failure costs half a night rather than all of it.
- **Static mutants are ignored** (`ignoreStatic`). A mutant in a module-level
  initialiser (`ROUTE_PERMISSIONS`, a lookup table, a constant) runs once at
  import, so Stryker cannot tell which tests cover it and reruns the whole
  suite for each one. On nine `lib/` files, 236 of them took an estimated
  95% of the run, about 19 hours. That is enough to keep a nightly chunk from
  ever finishing, and to time out a PR that edits one table. They are reported
  `Ignored`, and the gate counts `Ignored` as excluded. Tables like these are
  covered by the guard tests that pin them instead (`routePermissions.test.ts`
  reads `App.tsx` and the backend registry off disk).
- **Frontend source scans skip inside Stryker's sandbox.** Some Vitest
  suites read `src/` as text: the route tables parsed out of `App.tsx`, every
  literal `t()` key, the per-field label pins. In the sandbox the files being
  mutated are instrumented copies, so such a scan reads mutant switches and
  fails Stryker's initial run. Then the whole chunk is lost; the `t()` scan
  did that to the chunk holding `src/i18n/index.ts`. Wrap such a test in
  `describeSourceScan` / `itSourceScan` from `src/test/sourceScan.ts`; they
  skip under the `MUTATION_SANDBOX` flag that `vitest.stryker.config.ts` sets.
  `test_ci_workflow_mutation.py` fails any test that reads files off disk
  without them, unless it is allowlisted there with a reason.
- **An unchanged frontend chunk is skipped.** Stryker pays a full dry run,
  several minutes, for every chunk, even when it reuses every result. Each
  chunk therefore records `inputs_digest` (every file under `src/`, the
  lockfile and the Stryker, Vitest and TypeScript configs) next to its report,
  and `stryker_scope.py nightly` skips a chunk whose recorded digest matches.
  A night with no frontend change costs minutes, and the second half of the
  budget re-runs only the chunks the first half failed or did not reach. The
  digest covers all of `src/`, not just the chunk's files and the tests,
  because a mutant's tests also run every module the file imports.
- **A lost runner loses half a night, not all of it.** GitHub sometimes takes
  a runner away mid-job ("The runner has received a shutdown signal"). A job
  in that state runs no later step, not even an `always()` one, so the
  shard's state and records would never be saved. The nightly therefore splits
  each backend and frontend shard's budget into two halves. Between them a
  checkpoint uploads the state and the records under the names the end of the
  job overwrites (`overwrite: true`). Each half costs one more mutmut clean test,
  about 20 minutes, which is why there are two halves and not more. The
  shard jobs' `timeout-minutes` is GitHub's maximum, 360, so the budget
  input is the only limit: a dispatched run can take it to about 320 (two
  halves plus setup).
- **mutmut's children are memory-capped.** The nightly runs mutmut under
  `ulimit -v` (`MUTMUT_VMEM_KB`). A mutant that allocates without bound then
  dies of `MemoryError`, which counts as killed, instead of starving the runner
  until GitHub shuts it down. Stryker gets no such cap, because V8 reserves
  more address space than any sensible limit.
- **The frontend coverage tooling is in Stryker's scope too.** `stryker.config.json`
  names `scripts/app-asset.mjs`, `scripts/e2e-coverage.mjs`,
  `scripts/merge-lcov.mjs` and `scripts/pr-test-scope.mjs` beside `src/**` — the
  files `Frontend Tests` gates on (the merged figure, its floor, the diff gate's
  input, which tests a pull request runs) — so the PR
  job diffs `frontend/src` *and* `frontend/scripts`, and `mutable_files` walks
  both for the nightly. The generator scripts next to them stay out: they are
  named file by file, never as `scripts/**`.
- **Stryker's dry run** runs every test related to the mutated files, which
  for a shared `lib/` helper is a large part of the suite, and it runs them on
  ONE thread. `dryRunTimeoutMinutes` is therefore 60, not the default 5:
  measured on 2026-10-05, the dry run for `src/api/client.ts` ran its 4,027
  related tests in 27 minutes, and the whole suite (7,443 tests) extrapolates
  to about 50. A module nearly every test imports (`MaterialSymbol`, the hooks)
  sits near that upper end; under 30 minutes its chunk would time out every
  night and never be measured.
- **A PR runs, and scores, only the mutants on its changed lines.** Asking
  mutmut for the touched functions ran all of each, through every test that
  reaches the function: #1195 tested some 840 mutants (12 minutes) to score
  111. `run --changed` therefore
  generates first, like a shard, and names the mutants `collect` would keep
  (`changed_line_mutants`, through the same `placement` rule). Placing a
  mutant needs its diff, and `mutmut show` re-reads a mutated file that runs
  to megabytes in a process of its own for each one: scoring #1195 took
  24 minutes, longer than testing it. `mutant_diffs` renders the same diff in-process
  from the `.spans` line index mutmut writes beside every mutated file
  (2,343 mutants of `migration/apply.py`: identical output, 19 s against 71
  for mutmut's renderer per mutant and about half an hour as processes),
  falling back to `mutmut show` for a mutant the index cannot place, and
  `collect` diffs only the mutants of functions the change touches.
- **mutmut is pinned exactly** because `mutmut_scope.py` reads its `results`
  and `show` output, its `.spans` index and `parse_generated_function`. To
  bump it: change both pins, run
  `backend/tests/core/test_mutation_scripts.py`, then
  `make mutation-backend FILE=app/services/lifecycle.py` and check that
  `collect` still places every mutant on a source line.

## Files

| File | Role |
|---|---|
| `changed_lines.py` | lines a change adds or modifies, per file |
| `mutmut_scope.py` | runs mutmut (PR, shard, files) and turns its results into records |
| `stryker_scope.py` | `--mutate` value for a change; the chunked, resumable nightly; Stryker reports to records |
| `gate.py` | the one scorer: floors, summaries, survivor backlog, regressions |
| `harness.py` | names the tests that failed on unmutated code (Stryker's initial run, mutmut's clean test); the nightly's annotations, `mutation-harness-*.json` and the report section |
| `shadow_root.py` | the symlinked mirror mutmut's copy runs inside |
| `floors.toml` | every floor |

Tests: `backend/tests/core/test_mutation_scripts.py` (the scripts),
`backend/tests/core/test_conftest_mutation.py` (per-process schemas, `TEST_DB_REQUIRED`, `source_scan`),
`backend/tests/services/test_ci_workflow_mutation.py` (the workflows),
`backend/tests/services/test_mutation_pragmas.py` (suppression reasons).
