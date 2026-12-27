"""The mutation gate's CI wiring: the PR jobs, the nightly, and the files they share.

Reads the workflows and configs off disk like ``test_ci_workflow_sharding.py``.
What must not drift: the PR jobs are diff-scoped and PR-only, the backend job
cannot pass on a missing database, a PR-controlled file name never reaches a
shell through ``${{ }}``, the caches the PR jobs restore are the ones the
nightly saves, and the nightly measures the existing code resumably and
reports it through the same gate.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
CI = ROOT / ".github" / "workflows" / "ci.yml"
NIGHTLY = ROOT / ".github" / "workflows" / "mutation-nightly.yml"


def jobs(path: Path) -> dict[str, str]:
    """Job id → its raw YAML body (text between two top-level job keys)."""
    text = path.read_text().split("\njobs:\n", 1)[1]
    parts = re.split(r"^  ([a-z][a-z0-9-]*):\n", text, flags=re.M)
    return {parts[i]: parts[i + 1] for i in range(1, len(parts), 2)}


PR_JOBS = [
    pytest.param("backend-mutation", "Backend Mutation Tests", "backend", id="backend"),
    pytest.param("mcp-mutation", "MCP Mutation Tests", "mcp", id="mcp"),
    pytest.param("frontend-mutation", "Frontend Mutation Tests", "frontend", id="frontend"),
]


@pytest.mark.parametrize("job_id, name, suite", PR_JOBS)
def test_each_suite_has_a_diff_scoped_pr_gate(job_id, name, suite):
    body = jobs(CI)[job_id]
    assert f"name: {name}\n" in body
    assert "needs: changes" in body
    assert (
        "if: >-\n      github.event_name == 'pull_request' &&\n"
        f"      (needs.changes.outputs.{suite} == 'true'"
        " || needs.changes.outputs.mutation == 'true')\n"
    ) in body
    assert "fetch-depth: 0" in body  # changed_lines.py needs the merge base
    assert "scripts/mutation/changed_lines.py" in body
    assert f"scripts/mutation/gate.py --suite {suite} --scope diff" in body
    assert '--summary "$GITHUB_STEP_SUMMARY"' in body
    assert "continue-on-error" not in body
    if suite != "frontend":  # stop cleanly before the job timeout, with a summary
        assert "--budget " in body


def test_the_backend_gate_cannot_pass_on_a_missing_database():
    body = jobs(CI)["backend-mutation"]
    assert 'TEST_DB_REQUIRED: "1"' in body
    assert "image: postgres:16-alpine" in body
    conftest = (ROOT / "backend" / "tests" / "conftest.py").read_text()
    assert 'os.getenv("TEST_DB_REQUIRED")' in conftest


def test_no_mutation_job_interpolates_step_output_into_a_script():
    """`--mutate` is built from file names a PR controls."""
    for job_id in ("backend-mutation", "mcp-mutation", "frontend-mutation"):
        assert "${{ steps." not in jobs(CI)[job_id]
    # the nightly's only step outputs are the shard counts its jobs export
    for line in NIGHTLY.read_text().splitlines():
        if "${{ steps." in line:
            assert (
                line.strip()
                == "count: ${{ steps.meta.outputs.count }} # every leg writes the same value"
            )


def _filter_entries(name: str) -> str:
    rest = CI.read_text().split(f"            {name}:\n", 1)[1]
    return re.match(r"((?:              .*\n)+)", rest).group(1)


def test_a_change_to_the_scripts_has_its_own_filter():
    # The scripts and floors are read by the three mutation jobs and tested by
    # Backend Unit Tests, and by nothing else: a floor bump booted every suite
    # while the path sat in the backend, frontend and mcp filters.
    assert _filter_entries("mutation") == "              - 'scripts/mutation/**'\n"
    for name in ("backend", "frontend", "mcp"):
        assert "scripts/mutation" not in _filter_entries(name)
    assert (
        "      mutation: ${{ steps.filter.outputs.mutation == 'true'"
        " || steps.filter.outputs.ci == 'true' }}\n"
    ) in CI.read_text()


@pytest.mark.parametrize(
    "job_id", ["backend-test-unit", "backend-mutation", "mcp-mutation", "frontend-mutation"]
)
def test_a_change_to_the_scripts_reruns_every_gate(job_id):
    assert "needs.changes.outputs.mutation == 'true'" in jobs(CI)[job_id]


def test_nothing_else_runs_on_a_change_to_the_scripts():
    readers = {
        job_id for job_id, body in jobs(CI).items() if "needs.changes.outputs.mutation" in body
    }
    assert readers == {
        "backend-test-unit",
        "backend-mutation",
        "mcp-mutation",
        "frontend-mutation",
    }


@pytest.mark.parametrize(
    "pr_job, path, prefix",
    [
        ("backend-mutation", ".mutation/backend/backend", "mutmut-backend-shard"),
        ("mcp-mutation", ".mutation/mcp-server/mcp-server", "mutmut-mcp-shard"),
    ],
)
def test_pr_jobs_restore_the_cache_the_nightly_saves(pr_job, path, prefix):
    body = jobs(CI)[pr_job]
    assert f"path: {path}" in body
    assert f"restore-keys: {prefix}1-" in body
    nightly = NIGHTLY.read_text()
    assert f"path: {path}" in nightly
    assert f"key: {prefix}" in nightly
    assert "actions/cache/save@" in nightly and "actions/cache/save@" not in body


def test_the_nightly_measures_every_suite_resumably():
    j = jobs(NIGHTLY)
    assert {"backend", "mcp", "frontend", "report"} <= set(j)
    assert "shard: [1, " in j["backend"] and '--shard "$SHARD"' in j["backend"]
    assert "shard: [1, " in j["frontend"] and "stryker_scope.py nightly" in j["frontend"]
    assert '--budget "$HALF_BUDGET"' in j["frontend"] and "collect --state" in j["frontend"]
    assert "--shard 1/1" in j["mcp"]
    assert '--budget "$HALF_BUDGET"' in j["backend"]
    assert '--budget "$BUDGET"' in j["mcp"]
    assert 'TEST_DB_REQUIRED: "1"' in j["backend"]
    text = NIGHTLY.read_text()
    assert 'cron: "' in text and "workflow_dispatch:" in text
    # caches are written by main only, and only the two a PR job reads
    assert "SAVE_CACHE: ${{ github.event_name != 'pull_request' && github.ref == " in text
    assert text.count("if: always() && env.SAVE_CACHE == 'true'") == 2


@pytest.mark.parametrize("job", ["backend", "frontend"])
def test_a_lost_runner_loses_half_a_night_not_all_of_it(job):
    """A runner that disappears mid-job runs no later step, not even an always()
    one; the checkpoint between two halves of the budget keeps the first half's
    state and the shard's records as artifacts, under the names the end of the
    job overwrites."""
    body = jobs(NIGHTLY)[job]
    assert body.count('--budget "$HALF_BUDGET"') == 2
    assert "first half of the budget" in body and "second half of the budget" in body
    first = body.index("first half of the budget")
    checkpoint = body.index("Checkpoint the shard's state")
    second = body.index("second half of the budget")
    final = body.index("Keep the shard's state")
    assert first < checkpoint < second < final
    state = f"name: nightly-state-{job}-${{{{ matrix.shard }}}}\n"
    assert body[checkpoint:second].count(state) == 1
    assert body[final:].count(state) == 1
    # the state and the records, each written twice under one name
    assert body.count("overwrite: true") == 4


STATE_DIRS = [
    pytest.param(
        "backend", '"nightly-state-backend-${{ matrix.shard }}"', ".mutation/backend/backend", 2
    ),
    pytest.param("mcp", "nightly-state-mcp-1", ".mutation/mcp-server/mcp-server", 1),
    pytest.param("frontend", '"nightly-state-frontend-${{ matrix.shard }}"', '"$STATE"', 2),
]


@pytest.mark.parametrize("job, name, directory, packs", STATE_DIRS)
def test_each_shard_keeps_its_state_as_an_artifact(job, name, directory, packs):
    """The state used to be an Actions cache, and the repository's 10 GB limit
    evicts caches least recently used first: run 35 found 13 of its 15 shards'
    gone and the frontend restarted a complete baseline. An artifact is kept
    for its retention period. It is a tarball, because mutmut's state is full
    of symlinks an artifact would follow (nightly_state.py)."""
    body = jobs(NIGHTLY)[job]
    assert "permissions:\n      contents: read\n      actions: read" in body
    restore = body.index("nightly_state.py restore")
    assert f"--name {name} --into {directory}" in body[restore : restore + 200]
    assert "GH_TOKEN: ${{ github.token }}" in body[body.rindex("- name:", 0, restore) : restore]
    # the old cache only when no artifact was found
    cache = body.index("actions/cache/restore@")
    assert restore < cache
    assert "if: steps.state.outputs.restored != 'true'" in body[cache : cache + 200]
    first_run = min(
        body.index(cmd)
        for cmd in ("mutmut_scope.py run", "stryker_scope.py nightly")
        if cmd in body
    )
    assert cache < first_run
    # packed, then uploaded under the shard's name, kept for a fixed period
    assert body.count(f"nightly_state.py pack --dir {directory}") == packs
    artifact = name.strip('"')
    assert body.count(f"name: {artifact}\n") == packs
    for start in [m.start() for m in re.finditer(re.escape(f"name: {artifact}\n"), body)]:
        upload = body[start : start + 200]
        assert "path: nightly-state.tgz" in upload
        assert "retention-days: 14" in upload
        assert "overwrite: true" in upload
        assert body.rindex("nightly_state.py pack", 0, start) < start


def test_only_the_caches_a_pr_job_reads_are_saved():
    """Every other cache was written for the next night only, and nothing reads
    a cache the artifact already carries; the checkpoint caches doubled the
    nightly's share of the 10 GB besides."""
    j = jobs(NIGHTLY)
    assert "actions/cache/save@" not in j["frontend"]
    assert "-checkpoint" not in NIGHTLY.read_text()
    backend = j["backend"][j["backend"].index("actions/cache/save@") :]
    assert j["backend"].count("actions/cache/save@") == 1
    assert "if: always() && env.SAVE_CACHE == 'true' && matrix.shard == 1" in backend
    assert j["mcp"].count("actions/cache/save@") == 1


@pytest.mark.parametrize("job", ["backend", "frontend"])
def test_a_failed_first_half_does_not_cost_the_second_half(job):
    """A test failing on unmutated code fails the half; the checkpoint and the
    second half still run, so an intermittent one costs half a night. A setup
    step that failed (a registry refusing the Postgres image) skips the first
    half, and then there is nothing to checkpoint or resume."""
    body = jobs(NIGHTLY)[job]
    second = body.index("second half of the budget")
    checkpoint = body.index("Checkpoint the shard's verdicts")
    assert body.index("id: first-half") < checkpoint
    for part in (body[checkpoint:second], body[second : second + 200]):
        assert "!cancelled() && steps.first-half.outcome != 'skipped'" in part


@pytest.mark.parametrize(
    "job, harness, runs",
    [
        ("backend", '"mutation-harness-backend-${{ matrix.shard }}.json"', 2),
        ("mcp", "mutation-harness-mcp-1.json", 1),
        ("frontend", '"mutation-harness-frontend-${{ matrix.shard }}.json"', 2),
    ],
)
def test_every_shard_names_the_tests_that_failed_on_unmutated_code(job, harness, runs):
    """The name used to sit thousands of lines deep in the step log, past what
    the Actions API returns; every run writes it to a file the report renders."""
    body = jobs(NIGHTLY)[job]
    assert body.count(f"--harness {harness}") == runs
    upload = body[body.rindex("- uses: actions/upload-artifact@") :]
    assert f"name: mutation-harness-{job}-" in upload
    assert f"path: {harness.strip(chr(34))}" in upload
    assert "if: always()" in upload
    assert "if-no-files-found: ignore" in upload  # nothing failed: nothing to upload
    report = jobs(NIGHTLY)["report"]
    assert "pattern: mutation-harness-*" in report
    assert "harness.py report --dir harness" in report
    assert '--summary "$GITHUB_STEP_SUMMARY" --output harness.md' in report
    # the section tops both the summary and the issue
    assert report.index("harness.py report") < report.index("Score every suite")
    assert report.index("cat harness.md") < report.index('echo "**Nightly mutation report**')
    assert "harness.md" in report[report.index("name: mutation-survivors") :]


def test_the_harness_report_says_which_commit_a_rerun_would_test():
    """The report names the run's commit and links it to main, so a red night
    whose fix has merged since is answered with a new run, not a re-run. Both
    values come from the runner's own variables, never `${{ }}` in the script."""
    report = jobs(NIGHTLY)["report"]
    step = report[report.index("- name: Name the tests that failed on unmutated code") :]
    step = step[: step.index("- name:", 1)]
    assert '--sha "$GITHUB_SHA" --repo-url "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"' in step
    assert "${{" not in step[step.index("run:") :]


def test_the_budget_is_the_only_limit_on_a_shard():
    """More budget on a dispatched run must not run into the job timeout."""
    for job in ("backend", "frontend"):
        assert "timeout-minutes: 360" in jobs(NIGHTLY)[job]
    top = NIGHTLY.read_text().split("\njobs:\n", 1)[0]
    assert "At most" in top and "360-minute job" in top


@pytest.mark.parametrize("job", ["backend", "mcp"])
def test_mutmut_children_are_memory_capped(job):
    body = jobs(NIGHTLY)[job]
    runs = body.count("mutmut_scope.py run")
    assert runs >= 1 and body.count('ulimit -v "$MUTMUT_VMEM_KB"') == runs
    top = NIGHTLY.read_text().split("\njobs:\n", 1)[0]
    assert re.search(r'MUTMUT_VMEM_KB: "\d+"', top)


def test_vitest_does_not_flood_the_step_summary():
    body = jobs(NIGHTLY)["frontend"]
    assert body.count("GITHUB_STEP_SUMMARY: /dev/null") == body.count("stryker_scope.py nightly")


# A frontend test that reads files off disk, and why it may skip the marker.
READS_NO_SOURCE = {
    "src/features/reports/linkChangeGlyphs.test.ts": "reads SVG assets in node_modules",
    "src/lib/fontStylesheetLinks.test.ts": "reads frontend/index.html, which Stryker never mutates",
}


def test_frontend_source_scans_skip_inside_the_stryker_sandbox():
    """In Stryker's sandbox the files being mutated are instrumented copies, so a
    test reading src/ as text fails the initial run and aborts the chunk (the
    t() key scan did, on src/i18n/index.ts). Every such test goes through
    src/test/sourceScan.ts, which skips under the flag the Stryker config sets.
    A reader is a test calling readFileSync / readdirSync directly, or the
    shared walkSources helper (src/test/sourceScanners.ts) that wraps them."""
    frontend = ROOT / "frontend"
    stryker_vitest = (frontend / "vitest.stryker.config.ts").read_text()
    assert 'MUTATION_SANDBOX: "1"' in stryker_vitest
    helper = (frontend / "src" / "test" / "sourceScan.ts").read_text()
    assert 'process.env.MUTATION_SANDBOX === "1"' in helper
    readers = sorted(
        str(p.relative_to(frontend))
        for p in (frontend / "src").rglob("*.test.ts*")
        if re.search(r"\b(readFileSync|readdirSync|walkSources)\b", p.read_text())
    )
    assert readers, "the scan found no file reader at all"
    unmarked = [
        r
        for r in readers
        if r not in READS_NO_SOURCE and '@/test/sourceScan"' not in (frontend / r).read_text()
    ]
    assert unmarked == [], f"read src/ as text without describeSourceScan/itSourceScan: {unmarked}"
    assert set(READS_NO_SOURCE) <= set(readers), "stale READS_NO_SOURCE entry"


def test_the_nightly_report_runs_after_failed_shards_and_uses_the_gate():
    body = jobs(NIGHTLY)["report"]
    # a missing shard must not silently shrink the score
    assert "needs.backend.outputs.count" in body and "needs.frontend.outputs.count" in body
    assert "needs: [backend, mcp, frontend]" in body
    assert "if: always()" in body
    assert 'gate.py --suite "$suite" --scope suite --allow-pending' in body
    assert "issues: write" in body
    assert 'ISSUE_TITLE: "Mutation nightly: survivors by module"' in body
    # the job only fails after the issue and artifacts are written
    assert body.index("Update the survivors issue") < body.index("Fail when a suite")


def test_the_nightly_issue_opens_with_the_status_and_says_what_it_is():
    """The issue is a report, not a bug list: its first screen says whether a
    floor holds, how far the baseline is and what fell, before any module."""
    body = jobs(NIGHTLY)["report"]
    score = body[body.index("Score every suite") : body.index("Update the survivors issue")]
    assert "--status status.md" in score
    assert ": > status.md" in score
    # the verdict reaches the issue step through a file, never `${{ steps.* }}`
    assert 'echo "$failed" > floors-breached' in score
    issue = body[body.index("Update the survivors issue") : body.index("Fail when a suite")]
    assert "${{ steps." not in issue
    assert "cat floors-breached" in issue
    assert "not a bug list" in issue
    assert "rewrites this body" in issue
    assert issue.index('echo "## Status"') < issue.index("cat status.md")
    assert issue.index("cat status.md") < issue.index('echo "## Survivors by module"')
    assert issue.index('echo "## Survivors by module"') < issue.index("cat survivors.md")
    assert "status.md" in body[body.index("name: mutation-survivors") :]


def test_the_nightly_renames_its_old_issue_instead_of_opening_a_second():
    body = jobs(NIGHTLY)["report"]
    assert "LEGACY_ISSUE_TITLE: Mutation survivors (nightly)" in body
    issue = body[body.index("Update the survivors issue") : body.index("Fail when a suite")]
    assert issue.index("env.ISSUE_TITLE") < issue.index("env.LEGACY_ISSUE_TITLE")
    assert issue.index("env.LEGACY_ISSUE_TITLE") < issue.index(
        '--title "$ISSUE_TITLE" --body-file body.md'
    )
    assert issue.count("gh issue create") == 1


def test_the_nightly_alone_may_write_issues():
    assert "issues: write" not in CI.read_text()
    top = NIGHTLY.read_text().split("\njobs:\n", 1)[0]
    assert "permissions:\n  contents: read\n" in top


def test_stryker_config_leaves_the_floor_to_the_gate():
    config = json.loads((ROOT / "frontend" / "stryker.config.json").read_text())
    assert config["testRunner"] == "vitest"
    # Stryker's threads pool ignores vi.stubEnv("TZ"); its config leaves those suites out
    assert config["vitest"]["configFile"] == "vitest.stryker.config.ts"
    stryker_vitest = (ROOT / "frontend" / "vitest.stryker.config.ts").read_text()
    assert "stubEnv" in stryker_vitest and "configDefaults.exclude" in stryker_vitest
    # the sandbox's own wait budget, never the normal suite's
    assert 'setupFiles: ["./src/test/mutationSandbox.ts"]' in stryker_vitest
    assert "mutationSandbox" not in (ROOT / "frontend" / "vitest.config.ts").read_text()
    assert config["thresholds"]["break"] is None  # the floor lives in floors.toml
    assert config["jsonReporter"]["fileName"] == "reports/mutation/mutation.json"
    assert config["incrementalFile"] == "reports/stryker-incremental.json"
    # A static mutant has no per-test coverage, so each one reruns the whole
    # suite: left on, they cost a nine-file run 95% of its time.
    assert config["ignoreStatic"] is True
    # The dry run is single-threaded over every test related to the mutated
    # files: the whole suite extrapolated to ~50 minutes on 2026-10-05, so a
    # widely imported module's chunk needs this much or it never finishes.
    assert config["dryRunTimeoutMinutes"] >= 60
    # ... and the PR job must leave the mutants room after a dry run that long,
    # or it dies on the job timeout with no verdict instead of a clear one.
    job = jobs(CI)["frontend-mutation"]
    timeout = int(re.search(r"^    timeout-minutes: (\d+)$", job, flags=re.M).group(1))
    assert timeout >= config["dryRunTimeoutMinutes"] + 60
    # The coverage tooling Frontend Tests gates on is mutated like the app.
    for script in (
        "scripts/app-asset.mjs",
        "scripts/e2e-coverage.mjs",
        "scripts/merge-lcov.mjs",
        "scripts/pr-test-scope.mjs",
    ):
        assert script in config["mutate"]
    assert "frontend/scripts" in job and "frontend/src" in job
    # gitignore-style: an unanchored "reports" also drops src/features/reports,
    # tests and all, from Stryker's sandbox — silently.
    assert config["ignorePatterns"] and all(p.startswith("/") for p in config["ignorePatterns"])
    # the nightly keeps one incremental file and report per chunk, cached
    assert "path: frontend/reports/nightly" in NIGHTLY.read_text()


def test_mutmut_is_pinned_identically_in_both_python_suites():
    pins = set()
    for suite in ("backend", "mcp-server"):
        data = tomllib.loads((ROOT / suite / "pyproject.toml").read_text())
        dev = data["project"]["optional-dependencies"]["dev"]
        pins |= {d for d in dev if d.startswith("mutmut")}
        mutmut = data["tool"]["mutmut"]
        assert "only_mutate" not in mutmut  # see mutmut_scope.py: it keeps stale stats
        assert data["tool"]["pytest"]["ini_options"]["testpaths"] == ["tests"]
    assert len(pins) == 1 and next(iter(pins)).startswith("mutmut==")


def test_every_floor_is_documented_in_the_rule_that_owns_it():
    # The gate is summarised in CLAUDE.md and spelled out in its path-scoped rule file.
    claude = (ROOT / "CLAUDE.md").read_text() + (
        ROOT / ".claude" / "rules" / "testing-ci.md"
    ).read_text()
    assert "scripts/mutation/floors.toml" in claude
    for job in ("Backend Mutation Tests", "Frontend Mutation Tests", "MCP Mutation Tests"):
        assert job in claude
        assert job in (ROOT / "CONTRIBUTING.md").read_text()
    template = (ROOT / ".github" / "pull_request_template.md").read_text()
    assert "Mutation" in template


def test_the_nightly_is_scheduled_in_the_evening():
    """GitHub starts this repository's scheduled runs 6-7 h late, so an
    early-morning slot ran through the working day."""
    crons = re.findall(r'cron: "([^"]+)"', NIGHTLY.read_text())
    assert len(crons) == 1
    minute, hour, day, month, weekdays = crons[0].split()
    assert 16 <= int(hour) <= 19
    # the evenings before Monday to Friday
    assert (day, month, weekdays) == ("*", "*", "0-4")


@pytest.mark.parametrize("job", ["backend", "frontend"])
def test_the_budget_is_halved_without_integer_arithmetic(job, tmp_path):
    """A dispatch hands the number input over as "280.0", and bash's $(( ))
    rejects it: run 14 failed every shard in its first second. The halving is
    one Python step, ahead of both halves, that also refuses a non-number."""
    body = jobs(NIGHTLY)[job]
    assert "$((" not in body
    split = body.index("Split the budget in two")
    assert split < body.index("first half of the budget")
    # the step's folded `run: >-` block, joined the way YAML folds it
    block = body[split:].split("run: >-\n", 1)[1].split("\n      - ", 1)[0]
    command = " ".join(line.strip() for line in block.splitlines() if line.strip())
    for budget, half in (("280", "140"), ("280.0", "140"), ("15", "7.5")):
        env_file = tmp_path / f"env-{budget}"
        env = {"PATH": os.environ["PATH"], "BUDGET": budget, "GITHUB_ENV": str(env_file)}
        subprocess.run(["bash", "-c", command], env=env, check=True)
        assert env_file.read_text() == f"HALF_BUDGET={half}\n"
    bad = subprocess.run(
        ["bash", "-c", command],
        env={"PATH": os.environ["PATH"], "BUDGET": "abc", "GITHUB_ENV": str(tmp_path / "bad")},
        capture_output=True,
    )
    assert bad.returncode != 0


def test_a_container_build_change_runs_the_guards_that_read_it():
    # The Dockerfile, edge nginx and compose guards are text scans in Backend
    # Unit Tests; without this filter a Dockerfile-only PR (a base-image bump)
    # skipped them, which is the change they exist to check.
    entries = _filter_entries("images")
    for path in ("'Dockerfile'", "'nginx/**'", "'frontend/nginx.conf'", "'docker-compose.yml'"):
        assert path in entries
    # Read by test_compose_env_passthrough.py.
    for path in ("'.env.example'", "'mcp-server/turbo_ea_mcp/**'"):
        assert path in entries
    assert "needs.changes.outputs.images == 'true'" in jobs(CI)["backend-test-unit"]
    readers = {
        job_id for job_id, body in jobs(CI).items() if "needs.changes.outputs.images" in body
    }
    assert readers == {"backend-test-unit"}
