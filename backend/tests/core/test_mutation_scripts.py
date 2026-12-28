"""The mutation-testing scripts under ``scripts/mutation/``.

They decide which mutants a pull request is judged on and whether it passes,
so a bug in them is a gate that waves everything through (or blocks
everything). Loaded off disk like ``test_teax_grants_lint.py`` loads the teax
CLI; the scripts import each other by bare name, so their directory goes on
``sys.path`` first.
"""

from __future__ import annotations

import ast
import difflib
import fnmatch
import importlib
import json
import os
import shutil
import subprocess
import sys
import textwrap
import time
import tomllib
import zlib
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
SCRIPTS = REPO / "scripts" / "mutation"
sys.path.insert(0, str(SCRIPTS))

changed_lines = importlib.import_module("changed_lines")
gate = importlib.import_module("gate")
harness = importlib.import_module("harness")
mutmut_scope = importlib.import_module("mutmut_scope")
nightly_state = importlib.import_module("nightly_state")
stryker_scope = importlib.import_module("stryker_scope")
shadow_root = importlib.import_module("shadow_root")


# ── changed_lines ────────────────────────────────────────────────────────────

DIFF = """\
diff --git a/backend/app/x.py b/backend/app/x.py
index 1..2 100644
--- a/backend/app/x.py
+++ b/backend/app/x.py
@@ -10,0 +11,3 @@ def f():
+    a = 1
+    b = 2
+    c = 3
@@ -20 +23 @@ def g():
-    old
+    new
@@ -30,2 +33,0 @@ def h():
-    gone
-    gone too
@@ -40,2 +40,2 @@ def i():
-    x
-    y
+    x2
+    y2
diff --git a/backend/app/new.py b/backend/app/new.py
new file mode 100644
--- /dev/null
+++ b/backend/app/new.py
@@ -0,0 +1,2 @@
+def n():
+    return 1
diff --git a/backend/app/dead.py b/backend/app/dead.py
deleted file mode 100644
--- a/backend/app/dead.py
+++ /dev/null
@@ -1,2 +0,0 @@
-def d():
-    return 0
"""


class TestChangedLines:
    def test_new_side_ranges_per_file(self):
        assert changed_lines.parse_unified_diff(DIFF) == {
            "backend/app/x.py": [(11, 13), (23, 23), (40, 41)],
            "backend/app/new.py": [(1, 2)],
        }

    def test_a_pure_deletion_contributes_no_line(self):
        ranges = changed_lines.parse_unified_diff(DIFF)["backend/app/x.py"]
        assert not changed_lines.touches(ranges, 33)

    def test_a_deleted_file_is_absent(self):
        assert "backend/app/dead.py" not in changed_lines.parse_unified_diff(DIFF)

    def test_crlf_headers_and_adjacent_hunks_merge(self):
        text = "+++ b/f.py\r\n@@ -1 +1 @@\r\n@@ -2 +2,2 @@\r\n"
        assert changed_lines.parse_unified_diff(text) == {"f.py": [(1, 3)]}

    @pytest.mark.parametrize(
        "first, last, expected",
        [(10, None, False), (11, None, True), (13, 15, True), (14, 22, False), (20, 25, True)],
    )
    def test_touches(self, first, last, expected):
        assert changed_lines.touches([(11, 13), (23, 23)], first, last) is expected

    def test_against_a_real_repository(self, tmp_path):
        def git(*args):
            subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

        git("init", "-q", "-b", "main")
        git("config", "user.email", "t@example.com")
        git("config", "user.name", "t")
        (tmp_path / "a.py").write_text("one\ntwo\nthree\n")
        git("add", ".")
        git("commit", "-qm", "base")
        git("checkout", "-qb", "feature")
        (tmp_path / "a.py").write_text("one\nTWO\nthree\nfour\n")
        git("commit", "-qam", "change")
        (tmp_path / "b.py").write_text("uncommitted\n")
        git("add", "b.py")  # staged, not committed: the working tree counts
        assert changed_lines.changed_lines("main", ["."], repo=tmp_path) == {
            "a.py": [(2, 2), (4, 4)],
            "b.py": [(1, 1)],
        }


# ── gate ─────────────────────────────────────────────────────────────────────

FLOORS = {
    "diff": {"backend": 60, "frontend": 60, "mcp": 60, "min_mutants": 4},
    "suite": {"backend": 50, "frontend": 50, "mcp": 50},
    "modules": {"backend/app/critical.py": 80},
}


def rec(status, file="backend/app/x.py", line=1, raw=None, function="f"):
    return {
        "suite": "backend",
        "file": file,
        "function": function,
        "line": line,
        "status": status,
        "raw_status": raw or status,
        "id": f"m{line}",
    }


def write(tmp_path, name, data):
    path = tmp_path / name
    path.write_text(json.dumps(data))
    return path


def floors_file(tmp_path, floors=FLOORS):
    lines = []
    for section, values in floors.items():
        lines.append(f"[{section}]")
        lines += [f'"{k}" = {v}' for k, v in values.items()]
    path = tmp_path / "floors.toml"
    path.write_text("\n".join(lines) + "\n")
    return path


class TestGate:
    def test_score_counts_killed_over_killed_plus_survived(self):
        t = gate.tally([rec("killed"), rec("killed"), rec("survived"), rec("excluded")])
        assert (t.scored, round(t.score, 1)) == (3, 66.7)

    def test_a_mutant_no_test_reaches_counts_as_survived(self):
        assert mutmut_scope.STATUS["no tests"] == "survived"
        assert stryker_scope.STATUS["NoCoverage"] == "survived"

    def test_diff_scope_fails_under_the_floor(self, tmp_path, capsys):
        records = [rec("killed", line=1), *[rec("survived", line=n) for n in (2, 3, 4)]]
        code = gate.main(
            [
                "--suite",
                "backend",
                "--scope",
                "diff",
                "--floors",
                str(floors_file(tmp_path)),
                "--records",
                str(write(tmp_path, "r.json", records)),
            ]
        )
        out = capsys.readouterr().out
        assert code == 1
        assert "**FAIL**" in out and "`backend/app/x.py:2`" in out

    def test_diff_scope_under_min_mutants_warns_instead_of_failing(self, tmp_path, capsys):
        records = [rec("survived", line=2)]
        code = gate.main(
            [
                "--suite",
                "backend",
                "--scope",
                "diff",
                "--floors",
                str(floors_file(tmp_path)),
                "--records",
                str(write(tmp_path, "r.json", records)),
            ]
        )
        assert code == 0
        assert "::warning::" in capsys.readouterr().out

    def test_a_critical_module_holds_its_changed_lines_to_its_own_floor(self):
        # 13 of 14 killed (93%) clears the 60% diff floor, but the critical
        # module's 3 of 4 (75%) is under its 80%: the change fails (#1247).
        records = [
            *[rec("killed", line=n) for n in range(10)],
            *[rec("killed", file="backend/app/critical.py", line=n) for n in (1, 2, 3)],
            rec("survived", file="backend/app/critical.py", line=4),
        ]
        verdict = gate.judge(records, "backend", "diff", FLOORS)
        assert not verdict.passed and not verdict.incomplete
        assert "pass: 92.9% of 14 mutants on changed lines killed" in verdict.lines[2]
        assert "| `backend/app/critical.py` | 3 of 4 (75.0%) | 80% | **FAIL** |" in verdict.lines
        assert "### Critical modules on changed lines" in verdict.lines

    def test_a_critical_module_at_its_floor_passes(self):
        records = [
            *[rec("killed", file="backend/app/critical.py", line=n) for n in range(4)],
            rec("survived", file="backend/app/critical.py", line=5),
        ]
        verdict = gate.judge(records, "backend", "diff", FLOORS)
        assert verdict.passed
        assert "| `backend/app/critical.py` | 4 of 5 (80.0%) | 80% | ok |" in verdict.lines

    def test_a_critical_module_has_no_min_mutants_threshold(self, tmp_path, capsys):
        # one mutant, below min_mutants: anywhere else a warning, here a failure
        records = [rec("survived", file="backend/app/critical.py")]
        code = gate.main(
            [
                "--suite",
                "backend",
                "--scope",
                "diff",
                "--floors",
                str(floors_file(tmp_path)),
                "--records",
                str(write(tmp_path, "r.json", records)),
            ]
        )
        out = capsys.readouterr().out
        assert code == 1
        assert "| `backend/app/critical.py` | 0 of 1 (0.0%) | 80% | **FAIL** |" in out
        assert "::error::mutation score under its floor" in out

    def test_a_diff_that_touches_no_critical_module_lists_none(self):
        floors = {**FLOORS, "modules": {**FLOORS["modules"], "frontend/src/c.ts": 99}}
        records = [
            *[rec("killed", line=n) for n in range(4)],
            # excluded mutants alone put nothing in scope for the module
            rec("excluded", file="backend/app/critical.py"),
        ]
        verdict = gate.judge(records, "backend", "diff", floors)
        assert verdict.passed
        assert "### Critical modules on changed lines" not in verdict.lines

    def test_a_critical_module_of_another_suite_is_not_judged_here(self):
        records = [{**rec("survived", file="frontend/src/c.ts"), "suite": "frontend"}]
        floors = {**FLOORS, "modules": {"frontend/src/c.ts": 99}}
        assert gate.changed_module_rows(records, "backend", floors) == []
        assert gate.changed_module_rows(records, "frontend", floors) == [
            (False, "| `frontend/src/c.ts` | 0 of 1 (0.0%) | 99% | **FAIL** |")
        ]

    def test_a_pending_mutant_is_an_incomplete_run(self, tmp_path):
        records = [rec("killed"), rec("pending", raw="not checked")]
        args = ["--suite", "backend", "--scope", "suite", "--floors", str(floors_file(tmp_path))]
        path = write(tmp_path, "r.json", records)
        assert gate.main([*args, "--records", str(path)]) == 2
        assert gate.main([*args, "--records", str(path), "--informational"]) == 2

    def test_a_partial_baseline_reports_progress_and_defers_its_floors(self):
        records = [
            rec("killed", line=1),
            rec("survived", line=2),
            rec("pending", line=3, raw="not checked"),
            rec("survived", file="backend/app/critical.py"),
            rec("pending", file="backend/app/critical.py", line=2, raw="not checked"),
        ]
        strict = gate.judge(records, "backend", "suite", FLOORS)
        assert strict.incomplete and not strict.passed
        partial = gate.judge(records, "backend", "suite", FLOORS, allow_pending=True)
        assert not partial.incomplete
        assert partial.passed  # 33% < 50% and 0% < 80%, but neither scope is fully measured
        text = "\n".join(partial.lines)
        assert "3 of 5 mutants measured" in text and "1 still to measure" in text

    def test_a_partial_baseline_enforces_a_fully_measured_module(self):
        records = [
            rec("pending", line=3, raw="not checked"),
            rec("survived", file="backend/app/critical.py"),
        ]
        assert not gate.judge(records, "backend", "suite", FLOORS, allow_pending=True).passed

    def test_allow_pending_does_not_relax_the_diff_gate(self):
        records = [rec("killed"), rec("pending", raw="not checked")]
        assert gate.judge(records, "backend", "diff", FLOORS, allow_pending=True).incomplete

    def test_suite_scope_enforces_module_floors(self, tmp_path):
        records = [
            *[rec("killed", line=n) for n in range(10)],
            rec("killed", file="backend/app/critical.py"),
            rec("survived", file="backend/app/critical.py", line=2),
        ]
        verdict = gate.judge(records, "backend", "suite", FLOORS)
        assert not verdict.passed  # 91.7% overall, but the critical module sits at 50%
        assert any("critical.py" in line and "**FAIL**" in line for line in verdict.lines)

    def test_a_listed_module_without_records_is_never_a_silent_pass(self):
        records = [rec("killed")]
        complete = gate.judge(records, "backend", "suite", FLOORS)
        assert not complete.passed
        assert any("not measured" in line for line in complete.lines)
        records.append(rec("pending", line=2, raw="not checked"))
        assert gate.judge(records, "backend", "suite", FLOORS, allow_pending=True).passed

    def test_module_floors_of_another_suite_are_ignored(self):
        floors = {**FLOORS, "modules": {"frontend/src/lib/a.ts": 100}}
        assert gate.judge([rec("killed")], "backend", "suite", floors).passed

    def test_informational_reports_but_passes(self, tmp_path):
        records = [rec("survived", line=n) for n in range(5)]
        args = ["--suite", "backend", "--scope", "suite", "--floors", str(floors_file(tmp_path))]
        path = write(tmp_path, "r.json", records)
        assert gate.main([*args, "--records", str(path)]) == 1
        assert gate.main([*args, "--records", str(path), "--informational"]) == 0

    def test_records_and_previous_runs_may_span_several_shard_files(self, tmp_path, capsys):
        shard1 = write(tmp_path, "s1.json", [rec("killed", line=1)])
        shard2 = write(tmp_path, "s2.json", [rec("survived", line=2)])
        before = write(tmp_path, "p1.json", [rec("killed", line=1), rec("killed", line=2)])
        code = gate.main(
            [
                "--suite",
                "backend",
                "--scope",
                "suite",
                "--floors",
                str(floors_file(tmp_path, {**FLOORS, "modules": {}})),
                "--records",
                str(shard1),
                str(shard2),
                "--previous",
                str(before),
                str(tmp_path / "missing.json"),
            ]
        )
        out = capsys.readouterr().out
        assert code == 0  # 50% meets the 50% suite floor
        assert "of 2 mutants killed" in out and "score dropped" in out

    def test_backlog_lists_critical_modules_first(self):
        records = [
            *[rec("survived", file="backend/app/busy.py", line=n) for n in range(5)],
            rec("survived", file="backend/app/critical.py", function="guard"),
        ]
        body = "\n".join(gate.backlog(records, "backend", FLOORS))
        assert body.index("critical.py") < body.index("busy.py")
        assert "`guard` (1)" in body

    def test_regressions_name_files_whose_score_fell(self):
        before = [rec("killed", line=1), rec("killed", line=2)]
        now = [rec("killed", line=1), rec("survived", line=2)]
        assert any("x.py" in line for line in gate.regressions(now, before))
        assert gate.regressions(before, before) == []
        assert gate.dropped_files(now, before) == [("backend/app/x.py", 100.0, 50.0)]
        assert gate.regressions(now, before)[-1] == "| `backend/app/x.py` | 100.0% | 50.0% |"

    def test_status_summarises_a_complete_suite_in_one_line(self):
        records = [rec("killed", line=n) for n in range(1, 11)] + [rec("survived", line=11)]
        records += [rec("killed", file="backend/app/critical.py", line=n) for n in (1, 2)]
        (line,) = gate.status(records, "backend", FLOORS, previous=records)
        assert line.startswith("- **backend**: 92.3% of 13 mutants killed; floor 50% — pass.")
        assert "Critical modules: 1 of 1 at or above floor." in line
        assert line.endswith("No file's score fell since the previous run.")

    def test_status_reports_baseline_progress_and_modules_still_to_measure(self):
        records = [
            rec("killed", line=1),
            rec("pending", line=2),
            rec("pending", line=3),
            rec("killed", file="backend/app/critical.py", line=1),
            rec("pending", file="backend/app/critical.py", line=2),
        ]
        (line,) = gate.status(records, "backend", FLOORS, allow_pending=True)
        assert "baseline 40% measured (3 mutants left for the next run)" in line
        assert "100.0% of those measured killed; the 50% floor applies once complete" in line
        assert "Critical modules: 0 of 1 at or above floor; 1 still to measure." in line
        assert "previous run" not in line  # nothing to compare with yet

    def test_status_names_a_breached_module_and_the_files_that_fell(self):
        before = [
            rec("killed", line=1),
            rec("killed", line=2),
            rec("killed", file="backend/app/critical.py", line=1),
        ]
        now = [
            rec("killed", line=1),
            rec("survived", line=2),
            rec("survived", file="backend/app/critical.py", line=1),
        ]
        (line,) = gate.status(now, "backend", FLOORS, previous=before)
        assert "33.3% of 3 mutants killed; floor 50% — **FAIL**." in line
        assert (
            "0 of 1 at or above floor; below floor: `backend/app/critical.py` (0.0% < 80%)." in line
        )
        assert line.endswith(
            "Score fell since the previous run: `backend/app/critical.py` (100.0% → 0.0%), "
            "`backend/app/x.py` (100.0% → 50.0%)."
        )

    def test_status_flags_a_floored_module_nothing_measured(self):
        (line,) = gate.status([rec("killed")], "backend", FLOORS)
        assert "not measured (check): `backend/app/critical.py`" in line
        (line,) = gate.status([rec("killed", file="mcp-server/x.py")], "mcp", FLOORS)
        assert "Critical modules: none floored." in line

    def test_status_treats_an_unfinished_run_as_incomplete_without_allow_pending(self):
        (line,) = gate.status([rec("killed"), rec("pending", line=2)], "backend", FLOORS)
        assert "**incomplete run**: 1 mutant(s) were never tested; 1 of the 1 tested" in line

    @staticmethod
    def unmeasured(file):
        return rec("pending", file=file, line=None, raw=gate.UNMEASURED_FILE, function=None)

    def test_a_file_no_chunk_has_measured_counts_as_a_file(self):
        # Nightly run 31 read "98126 of 98279 mutants measured (100%)" with
        # 153 whole files still unmeasured: each file's one placeholder record
        # was counted as one mutant.
        records = [
            rec("killed", line=1),
            rec("survived", line=2),
            rec("pending", line=3, raw="not checked"),
            self.unmeasured("backend/app/y.py"),
            self.unmeasured("backend/app/critical.py"),
        ]
        text = "\n".join(gate.judge(records, "backend", "suite", FLOORS, True).lines)
        assert (
            "Baseline in progress: 2 mutants measured; 2 files not measured yet and "
            "1 mutant still to test, left for the next run. 50.0% of those measured "
            "were killed."
        ) in text
        assert "of 5 mutants" not in text
        assert "| `backend/app/critical.py` | n/a so far | 80% | not measured yet |" in text
        (line,) = gate.status(records, "backend", FLOORS, allow_pending=True)
        assert (
            "baseline in progress (2 files not measured yet, 1 mutant still to test); "
            "50.0% of those measured killed"
        ) in line
        assert "Critical modules: 0 of 1 at or above floor; 1 still to measure." in line

    def test_only_unmeasured_files_left(self):
        records = [rec("killed", line=1), self.unmeasured("backend/app/y.py")]
        text = "\n".join(gate.judge(records, "backend", "suite", FLOORS, True).lines)
        assert "Baseline in progress: 1 mutant measured; 1 file not measured yet, left" in text
        (line,) = gate.status(records, "backend", FLOORS, allow_pending=True)
        assert "baseline in progress (1 file not measured yet);" in line

    def test_a_module_with_mutants_left_reports_them(self):
        records = [
            rec("survived", file="backend/app/critical.py"),
            rec("pending", file="backend/app/critical.py", line=2, raw="not checked"),
        ]
        text = "\n".join(gate.judge(records, "backend", "suite", FLOORS, True).lines)
        assert "| `backend/app/critical.py` | 0.0% so far | 80% | 1 still to measure |" in text

    def test_a_nearly_finished_baseline_never_reads_100_percent(self):
        records = [rec("killed", line=n) for n in range(1, 1000)]
        records.append(rec("pending", line=1000, raw="not checked"))
        text = "\n".join(gate.judge(records, "backend", "suite", FLOORS, True).lines)
        assert "999 of 1000 mutants measured (99%)" in text
        (line,) = gate.status(records, "backend", FLOORS, allow_pending=True)
        assert "baseline 99% measured (1 mutant left for the next run)" in line

    def test_stryker_writes_the_placeholder_gate_counts(self):
        assert stryker_scope.UNMEASURED_FILE is gate.UNMEASURED_FILE

    def test_main_writes_the_status_file_for_suite_scope_only(self, tmp_path):
        records = [rec("killed"), rec("killed", file="backend/app/critical.py")]
        path = write(tmp_path, "r.json", records)
        status = tmp_path / "status.md"
        args = ["--records", str(path), "--floors", str(floors_file(tmp_path))]
        assert (
            gate.main(["--suite", "backend", "--scope", "suite", "--status", str(status), *args])
            == 0
        )
        assert status.read_text().startswith(
            "- **backend**: 100.0% of 2 mutants killed; floor 50% — pass."
        )
        # appended, one line per suite, as the nightly calls it three times
        assert (
            gate.main(["--suite", "backend", "--scope", "suite", "--status", str(status), *args])
            == 0
        )
        assert status.read_text().count("- **backend**") == 2
        status.unlink()
        assert (
            gate.main(["--suite", "backend", "--scope", "diff", "--status", str(status), *args])
            == 0
        )
        assert not status.exists()

    @pytest.mark.parametrize(
        "patch",
        [
            {"diff": {**FLOORS["diff"], "backend": 101}},
            {"suite": {"backend": 50, "frontend": 50}},
            {"diff": {**FLOORS["diff"], "min_mutants": 0}},
            {"modules": {"docs/x.md": 50}},
        ],
    )
    def test_invalid_floors_are_refused(self, patch):
        with pytest.raises(ValueError):
            gate.validate_floors({**FLOORS, **patch})

    def test_the_committed_floors_are_valid(self):
        floors = gate.load_floors()
        for module in floors.get("modules", {}):
            assert (REPO / module).is_file(), f"[modules] names a missing file: {module}"


# ── mutmut_scope ─────────────────────────────────────────────────────────────

SOURCE = textwrap.dedent(
    '''\
    """Module."""

    import functools


    def plain(a, b):
        """Doc."""
        if a < b:
            return a
        return b


    # A comment that libcst hands to the next function.
    @functools.cache
    def decorated(x):
        return x + 1


    class Thing:
        def method(self, n):
            total = 0
            for i in range(n):
                total += i
            return total

        @staticmethod
        def helper(v):
            return v * 2


    @router.get("/route")
    async def route_handler(x):
        return x
    '''
)


def mutmut_style_diff(source, first, last, line, old, new):
    """What `mutmut show` prints: a unified diff of the function's own lines."""
    lines = source.splitlines()[first - 1 : last]
    mutated = list(lines)
    index = line - first
    assert mutated[index].strip() == old
    mutated[index] = mutated[index].replace(old, new)
    body = "\n".join(lines).strip().split("\n")
    changed = "\n".join(mutated).strip().split("\n")
    return "\n".join(
        difflib.unified_diff(body, changed, fromfile="x.py", tofile="x.py", lineterm="")
    )


# The mutants the generated-file helpers below write: name → (source line,
# old text, new text). mutmut numbers them per function.
GENERATED = {
    "app.x.x_plain__mutmut_1": (8, "if a < b:", "if a <= b:"),
    "app.x.x_plain__mutmut_2": (10, "return b", "return None"),
    "app.x.xǁThingǁmethod__mutmut_1": (23, "total += i", "total -= i"),
}
_FUNCTIONS = {"plain": (None, 6, 10), "method": ("Thing", 20, 24)}


def write_generated(directory, names=tuple(GENERATED), spans=True):
    """``mutants/app/x.py`` as mutmut generates it — each function's
    ``__mutmut_orig`` copy and its mutants, methods inside their class — with
    the ``.spans`` line index and the ``.meta`` verdicts beside it."""
    lines = SOURCE.splitlines()
    top, methods = [], []
    for func, (cls, first, last) in _FUNCTIONS.items():
        key = (
            f"x{mutmut_scope.CLASS_SEP}{cls}{mutmut_scope.CLASS_SEP}{func}" if cls else f"x_{func}"
        )
        copies = {f"{key}__mutmut_orig": lines[first - 1 : last]}
        for name in names:
            line, old, new = GENERATED[name]
            if name.rpartition(".")[2].startswith(key + "__mutmut_"):
                body = list(lines[first - 1 : last])
                assert body[line - first].strip() == old
                body[line - first] = body[line - first].replace(old, new)
                copies[name.rpartition(".")[2]] = body
        for generated, body in copies.items():
            renamed = [body[0].replace(f"def {func}(", f"def {generated}(", 1), *body[1:]]
            (methods if cls else top).extend([*renamed, ""])
    text = "\n".join([*top, "class Thing:", *methods]) + "\n"
    mutants = directory / "mutants" / "app"
    mutants.mkdir(parents=True, exist_ok=True)
    (mutants / "x.py").write_text(text)
    if spans:
        index = {}
        for node in ast.parse(text).body:
            for child in node.body if isinstance(node, ast.ClassDef) else [node]:
                if isinstance(child, ast.FunctionDef):
                    index[child.name] = [child.lineno, child.end_lineno]
        (mutants / "x.py.spans").write_text(json.dumps({"version": 1, "spans": index}))
    (mutants / "x.py.meta").write_text(json.dumps({"exit_code_by_key": dict.fromkeys(names)}))


class TestMutantDiffs:
    """The diffs ``collect`` and ``run`` place mutants by, rendered in-process:
    one ``mutmut show`` process per mutant made scoring a PR that touched a
    large module take longer than testing it."""

    def test_they_are_what_mutmut_show_prints(self, tmp_path, monkeypatch):
        diff_apply = pytest.importorskip("mutmut.mutation.diff_apply")
        write_generated(tmp_path)
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: pytest.fail("spawned show"))
        diffs = mutmut_scope.mutant_diffs(tmp_path, "app/x.py", list(GENERATED))
        monkeypatch.chdir(tmp_path)  # mutmut reads ``mutants/`` relative to the cwd
        assert diffs == {
            name: diff_apply.get_diff_for_mutant(name, path="app/x.py") for name in GENERATED
        }

    def test_each_lands_on_its_source_line(self, tmp_path):
        write_generated(tmp_path)
        diffs = mutmut_scope.mutant_diffs(tmp_path, "app/x.py", list(GENERATED))
        for name, (line, _old, _new) in GENERATED.items():
            _, func, cls = mutmut_scope.split_name(name)
            assert mutmut_scope.locate(SOURCE, func, cls, diffs[name])[0] == [line]

    def test_what_the_index_cannot_place_goes_to_mutmut_show(self, tmp_path, monkeypatch):
        write_generated(tmp_path, names=["app.x.x_plain__mutmut_1"])
        asked = []
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: asked.append(n) or f"shown {n}")
        missing = "app.x.x_plain__mutmut_9"
        diffs = mutmut_scope.mutant_diffs(
            tmp_path, "app/x.py", ["app.x.x_plain__mutmut_1", missing], workers=1
        )
        assert asked == [missing]
        assert diffs[missing] == f"shown {missing}"
        assert diffs["app.x.x_plain__mutmut_1"].startswith("--- app/x.py")

    @pytest.mark.parametrize("spans", [False, "stale"])
    def test_without_a_usable_index_every_mutant_goes_to_mutmut_show(
        self, tmp_path, monkeypatch, spans
    ):
        write_generated(tmp_path, spans=spans is not False)
        if spans == "stale":
            index = tmp_path / "mutants" / "app" / "x.py.spans"
            index.write_text(json.dumps({"version": 2, "spans": {}}))
        asked = []
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: asked.append(n) or "")
        mutmut_scope.mutant_diffs(tmp_path, "app/x.py", list(GENERATED), workers=1)
        assert sorted(asked) == sorted(GENERATED)


class TestMutmutNames:
    @pytest.mark.parametrize(
        "rel, module",
        [
            ("app/services/lifecycle.py", "app.services.lifecycle"),
            ("app/ext/__init__.py", "app.ext"),
        ],
    )
    def test_module_of(self, rel, module):
        assert mutmut_scope.module_of(rel) == module

    def test_patterns_cover_functions_and_methods_of_one_file_only(self):
        import fnmatch

        patterns = mutmut_scope.patterns_for("app/ext/__init__.py")
        hits = ["app.ext.x_f__mutmut_1", "app.ext.xǁCǁm__mutmut_2"]
        misses = ["app.ext.cron.x_parse__mutmut_1"]
        assert all(any(fnmatch.fnmatch(n, p) for p in patterns) for n in hits)
        assert not any(fnmatch.fnmatch(n, p) for n in misses for p in patterns)

    @pytest.mark.parametrize(
        "name, expected",
        [
            ("app.x.x_plain__mutmut_3", ("app.x", "plain", None)),
            ("app.x.xǁThingǁmethod__mutmut_12", ("app.x", "method", "Thing")),
            ("app.x.x__private__mutmut_1", ("app.x", "_private", None)),
        ],
    )
    def test_split_name(self, name, expected):
        assert mutmut_scope.split_name(name) == expected

    def test_should_mutate_mirrors_the_config(self):
        config = {
            "source_paths": ["app"],
            "do_not_mutate": ["app/services/seed*"],
        }
        assert mutmut_scope.should_mutate("app/services/lifecycle.py", config)
        assert not mutmut_scope.should_mutate("app/services/seed_demo.py", config)
        assert not mutmut_scope.should_mutate("tests/test_x.py", config)
        assert not mutmut_scope.should_mutate("app/data/x.json", config)
        assert not mutmut_scope.should_mutate("app/a.py", {**config, "only_mutate": ["app/b.py"]})


class TestScoping:
    def test_touched_functions(self):
        assert mutmut_scope.touched_functions(SOURCE, [(8, 8)]) == [("plain", None)]
        # @functools.cache: mutmut skips any decorator but staticmethod/classmethod
        assert mutmut_scope.touched_functions(SOURCE, [(14, 14), (22, 22)]) == [
            ("method", "Thing"),
        ]
        assert mutmut_scope.touched_functions(SOURCE, [(1, 3)]) == []

    def test_decorated_functions_are_reported_not_mutated(self, suite_repo, monkeypatch, capsys):
        assert mutmut_scope.touched_functions(SOURCE, [(26, 34)]) == [("helper", "Thing")]
        assert mutmut_scope.touched_functions(SOURCE, [(14, 34)], mutated=False) == [
            ("decorated", None),
            ("route_handler", None),
        ]
        summary = suite_repo / "summary.md"
        monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
        monkeypatch.setattr(mutmut_scope, "mutmut", lambda *a, **k: pytest.fail("ran mutmut"))
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[33, 34]]}, 2, suite_repo) == 0
        assert "`backend/app/x.py: route_handler`" in summary.read_text()
        assert "::notice::" in capsys.readouterr().out

    def test_function_pattern(self):
        assert mutmut_scope.function_pattern("app/x.py", "plain", None) == "app.x.x_plain__mutmut_*"
        assert (
            mutmut_scope.function_pattern("app/x.py", "method", "Thing")
            == "app.x.xǁThingǁmethod__mutmut_*"
        )

    def test_shards_partition_the_mutable_files(self, suite_repo):
        for n in range(1, 4):
            (suite_repo / "backend" / "app" / f"m{n}.py").write_text("def f():\n    return 1\n" * n)
        every = mutmut_scope.mutable_files("backend", suite_repo)
        assert "app/seed.py" not in every
        shards = [mutmut_scope.shard_files("backend", f"{k}/3", suite_repo) for k in (1, 2, 3)]
        assert sorted(f for s in shards for f in s) == every
        assert all(shards)
        with pytest.raises(ValueError):
            mutmut_scope.parse_shard("4/3")


class TestLocate:
    def test_function_spans_include_decorators(self):
        assert mutmut_scope.function_span(SOURCE, "plain", None) == (6, 10)
        assert mutmut_scope.function_span(SOURCE, "decorated", None) == (14, 16)
        assert mutmut_scope.function_span(SOURCE, "method", "Thing") == (20, 24)
        assert mutmut_scope.function_span(SOURCE, "missing", None) is None

    def test_diff_line_one_is_the_comment_above_a_function(self):
        lines = SOURCE.splitlines()
        assert mutmut_scope.diff_origin(lines, 14) == 13
        assert mutmut_scope.diff_origin(lines, 6) == 6

    @pytest.mark.parametrize(
        "func, cls, first, last, line, old, new",
        [
            ("plain", None, 6, 10, 8, "if a < b:", "if a <= b:"),
            ("decorated", None, 13, 16, 16, "return x + 1", "return x - 1"),
            ("method", "Thing", 20, 24, 23, "total += i", "total -= i"),
        ],
    )
    def test_a_mutant_lands_on_its_source_line(self, func, cls, first, last, line, old, new):
        diff = mutmut_style_diff(SOURCE, first, last, line, old, new)
        found, _ = mutmut_scope.locate(SOURCE, func, cls, diff)
        assert found == [line]

    def test_an_unplaceable_diff_returns_no_line_but_the_span(self):
        found, span = mutmut_scope.locate(SOURCE, "plain", None, "garbage")
        assert (found, span) == ([], (6, 10))


@pytest.fixture
def suite_repo(tmp_path):
    backend = tmp_path / "backend"
    (backend / "app").mkdir(parents=True)
    (backend / "tests").mkdir()
    (backend / "alembic").mkdir()
    (backend / "pyproject.toml").write_text(
        '[tool.mutmut]\nsource_paths = ["app"]\ndo_not_mutate = ["app/seed.py"]\n'
    )
    (backend / "app" / "x.py").write_text(SOURCE)
    (backend / "app" / "seed.py").write_text("def s():\n    return 1\n")
    (tmp_path / "VERSION").write_text("1.0.0\n")
    (tmp_path / "frontend").mkdir()
    (tmp_path / ".git").mkdir()
    return tmp_path


class TestMutmutRunAndCollect:
    def test_run_scopes_mutmut_to_the_changed_files(self, suite_repo, monkeypatch):
        calls = []
        monkeypatch.setattr(
            mutmut_scope,
            "mutmut",
            lambda d, *a, stream=False, budget=None: (
                calls.append(a) or subprocess.CompletedProcess(a, 0, "", "")
            ),
        )
        changed = {
            "backend/app/x.py": [[8, 8]],
            "backend/app/seed.py": [[1, 2]],
            "docs/a.md": [[1, 1]],
        }
        assert mutmut_scope.run("backend", changed, 3, repo=suite_repo) == 0
        # generated first; with no ``.meta`` to name mutants from, the touched
        # function as a whole — never the whole file
        assert calls == [
            ("run", "--max-children", "3", mutmut_scope._GENERATE_ONLY),
            ("run", "--max-children", "3", "app.x.x_plain__mutmut_*"),
        ]
        assert (suite_repo / "backend" / "mutants").is_symlink()

    @staticmethod
    def fake_mutmut(monkeypatch, calls, meta=None, generate=None, on_generate=None):
        """mutmut as the nightly sees it: the generate-only call stops on
        "nothing matches" (after writing ``meta``, as generation does)."""

        def fake(d, *a, stream=False, budget=None):
            calls.append((a, budget))
            if a[-1] == mutmut_scope._GENERATE_ONLY:
                if generate is not None:
                    return generate
                if on_generate is not None:
                    on_generate(d)
                if meta is not None:
                    path = d / "mutants" / "app" / "x.py.meta"
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(json.dumps({"exit_code_by_key": meta}))
                # captured, mutmut's assertion lands on stderr (verified on 3.8.0)
                err = f"AssertionError: {mutmut_scope._NOTHING_MATCHES}"
                return subprocess.CompletedProcess(a, 1, "Listing all tests", err)
            return subprocess.CompletedProcess(a, 0, "", "")

        monkeypatch.setattr(mutmut_scope, "mutmut", fake)

    def test_a_shard_never_generated_runs_whole_files(self, suite_repo, monkeypatch):
        calls = []
        self.fake_mutmut(monkeypatch, calls)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        generate, test = calls
        assert generate == (("run", "--max-children", "2", mutmut_scope._GENERATE_ONLY), None)
        assert test[0] == ("run", "--max-children", "2", "app.x.x_*", "app.x.xǁ*")
        assert 1 <= test[1] <= 5  # what generating took comes off the budget

    def test_a_shard_names_only_functions_with_an_unchecked_mutant(self, suite_repo, monkeypatch):
        """mutmut re-tests every mutant named on its command line, verdict or
        not: naming the shard's files re-tested its whole baseline each night,
        and the unchecked tail never came up (run 12, 2026-10-07)."""
        calls = []
        meta = {
            "app.x.x_plain__mutmut_1": 1,
            "app.x.x_plain__mutmut_2": 0,
            "app.x.x_other__mutmut_1": None,  # unchecked, or reset by a code change
            "app.x.x_other__mutmut_2": 1,
            "app.x.xǁThingǁmethod__mutmut_1": None,
            "app.x.xǁThingǁmethod__mutmut_2": None,
            "app.x.x_untested__mutmut_1": 33,  # no tests: a verdict too
        }
        self.fake_mutmut(monkeypatch, calls, meta=meta)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert calls[-1][0] == (
            "run",
            "--max-children",
            "2",
            # partly checked: the one mutant by name, so its killed sibling is not re-run
            "app.x.x_other__mutmut_1",
            # nothing checked yet: the function's pattern
            "app.x.xǁThingǁmethod__mutmut_*",
        )
        # the names pick out exactly the unchecked mutants and no others
        names = list(meta)
        picked = [n for n in names if any(fnmatch.fnmatch(n, p) for p in calls[-1][0][3:])]
        assert picked == [n for n, code in meta.items() if code is None]

    def test_a_shard_reopens_survivors_after_generating_and_before_naming(
        self, suite_repo, monkeypatch
    ):
        calls, order = [], []
        self.fake_mutmut(monkeypatch, calls, meta={"app.x.x_plain__mutmut_1": 0})

        def reopen(directory, files):
            order.append(("reopen", list(calls), files))
            meta = directory / "mutants" / "app" / "x.py.meta"
            meta.write_text(json.dumps({"exit_code_by_key": {"app.x.x_plain__mutmut_1": None}}))
            return 1

        monkeypatch.setattr(mutmut_scope, "reopen_survivors", reopen)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        (step, before, files) = order[0]
        assert [c[0][-1] for c in before] == [mutmut_scope._GENERATE_ONLY]
        assert files == ["app/x.py"]
        assert calls[-1][0][-1] == "app.x.x_plain__mutmut_*"

    def test_a_shard_reopens_every_file_of_its_cache_but_names_only_its_own(
        self, suite_repo, monkeypatch
    ):
        """A file dealt to another shard keeps its verdicts in this shard's
        cache; reopening only today's files let the digest move past a test
        change, so the file came back with stale verdicts (nightly run 61,
        ``deps.py``)."""
        (suite_repo / "backend" / "app" / "y.py").write_text("def f():\n    return 1\n")
        calls, seen = [], {}
        self.fake_mutmut(monkeypatch, calls, meta={"app.x.x_plain__mutmut_1": 1})
        real_reopen = mutmut_scope.reopen_survivors
        real_unchecked = mutmut_scope.unchecked_patterns
        monkeypatch.setattr(
            mutmut_scope,
            "reopen_survivors",
            lambda d, files: seen.setdefault("reopen", files) and real_reopen(d, files),
        )
        monkeypatch.setattr(
            mutmut_scope,
            "unchecked_patterns",
            lambda d, files: seen.setdefault("unchecked", files) and real_unchecked(d, files),
        )
        assert mutmut_scope.shard_files("backend", "1/2", suite_repo) == ["app/x.py"]
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/2", budget=5) == 0
        assert seen == {"reopen": ["app/x.py", "app/y.py"], "unchecked": ["app/x.py"]}

    def test_a_survivor_reopened_out_of_scope_is_named_once_its_file_is_in_scope(
        self, suite_repo, monkeypatch, capsys
    ):
        backend = suite_repo / "backend"
        (backend / "app" / "y.py").write_text("def f():\n    return 1\n")
        (backend / "tests" / "test_y.py").write_text("def test_f(): pass\n")

        def cache(directory):
            mutants = directory / "mutants"
            if (mutants / "mutmut-stats.json").is_file():
                return
            (mutants / "app").mkdir(parents=True, exist_ok=True)
            (mutants / "mutmut-stats.json").write_text(
                json.dumps(
                    {"tests_by_mangled_function_name": {"app.y.x_f": ["tests/test_y.py::test_f"]}}
                )
            )
            # y.py was scored here on an earlier visit: one survivor
            (mutants / "app" / "y.py.meta").write_text(
                json.dumps({"exit_code_by_key": {"app.y.x_f__mutmut_1": 0}})
            )
            # the digest the last night left, before test_y.py changed
            (mutants / mutmut_scope.TESTS_DIGEST).write_text(
                json.dumps(mutmut_scope.tests_digest(directory))
            )
            (directory / "tests" / "test_y.py").write_text("def test_f(): assert 1\n")

        calls = []
        self.fake_mutmut(monkeypatch, calls, meta={"app.x.x_plain__mutmut_1": 1}, on_generate=cache)
        # tonight y.py belongs to shard 2: reopened in the cache, not tested
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/2", budget=5) == 0
        assert len(calls) == 1
        out = capsys.readouterr().out
        assert "1 survivor(s) reopened" in out
        assert "has a verdict" in out
        # the next night y.py is in scope: its reopened survivor is named
        calls.clear()
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert calls[-1][0] == ("run", "--max-children", "2", "app.y.x_f__mutmut_*")

    def test_a_shard_resets_a_no_tests_verdict_the_map_links_a_test_to(
        self, suite_repo, monkeypatch, capsys
    ):
        """mutmut writes "no tests" only when its map links no test, so one
        with a linked test is stale (shard 1's ``get_optional_user``, run 61)."""

        def stats(directory):
            (directory / "mutants").mkdir(exist_ok=True)
            (directory / "mutants" / "mutmut-stats.json").write_text(
                json.dumps({"tests_by_mangled_function_name": {"app.x.x_plain": ["tests/t.py::t"]}})
            )

        calls = []
        meta = {
            "app.x.x_plain__mutmut_1": 33,
            "app.x.x_plain__mutmut_2": 33,
            "app.x.xǁThingǁmethod__mutmut_1": 1,
        }
        self.fake_mutmut(monkeypatch, calls, meta=meta, on_generate=stats)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert calls[-1][0] == ("run", "--max-children", "2", "app.x.x_plain__mutmut_*")
        assert '2 "no tests" verdict(s) reset' in capsys.readouterr().out

    def test_a_shard_with_every_verdict_in_place_tests_nothing(
        self, suite_repo, monkeypatch, capsys
    ):
        calls = []
        self.fake_mutmut(monkeypatch, calls, meta={"app.x.x_plain__mutmut_1": 1})
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert len(calls) == 1  # generated, then nothing to test
        assert "has a verdict" in capsys.readouterr().out

    def test_a_failure_while_generating_stops_the_shard(self, suite_repo, monkeypatch):
        calls = []
        failed = subprocess.CompletedProcess([], 2, "SyntaxError", "")
        self.fake_mutmut(monkeypatch, calls, generate=failed)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1") == 2
        assert len(calls) == 1

    def test_named_files_are_retested_on_purpose(self, suite_repo, monkeypatch):
        """``--files`` (and a PR's changed functions) still name everything:
        there a re-test is what was asked for."""
        calls = []
        self.fake_mutmut(monkeypatch, calls, meta={"app.x.x_plain__mutmut_1": 1})
        assert mutmut_scope.run("backend", None, 2, suite_repo, files=["app/x.py"]) == 0
        assert [c[0] for c in calls] == [("run", "--max-children", "2", "app.x.x_*", "app.x.xǁ*")]

    def test_a_pr_names_only_the_mutants_on_its_changed_lines(self, suite_repo, monkeypatch):
        """The line-8 mutant, not its line-10 sibling nor the untouched
        method's: what ``collect`` scores is all a PR runs."""
        calls = []
        self.fake_mutmut(monkeypatch, calls, on_generate=write_generated)
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: pytest.fail("spawned show"))
        changed = {"backend/app/x.py": [[8, 8]]}
        assert mutmut_scope.run("backend", changed, 2, suite_repo, budget=5) == 0
        generate, test = calls
        assert generate[0] == ("run", "--max-children", "2", mutmut_scope._GENERATE_ONLY)
        assert test[0] == ("run", "--max-children", "2", "app.x.x_plain__mutmut_1")
        assert 1 <= test[1] <= 5  # what generating took comes off the budget

    def test_a_pr_with_no_mutant_on_a_changed_line_tests_nothing(
        self, suite_repo, monkeypatch, capsys
    ):
        calls = []
        self.fake_mutmut(monkeypatch, calls, on_generate=write_generated)
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[9, 9]]}, 2, suite_repo) == 0
        assert len(calls) == 1
        assert "No backend mutant lands on a changed line." in capsys.readouterr().out

    def test_a_failure_while_generating_stops_a_pr(self, suite_repo, monkeypatch):
        calls = []
        failed = subprocess.CompletedProcess([], 2, "SyntaxError", "")
        self.fake_mutmut(monkeypatch, calls, generate=failed)
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[8, 8]]}, 2, suite_repo) == 2
        assert len(calls) == 1

    def test_a_pr_relinks_the_functions_of_the_mutants_it_names(self, suite_repo, monkeypatch):
        calls, seen = [], []
        self.fake_mutmut(monkeypatch, calls, on_generate=write_generated)
        monkeypatch.setattr(
            mutmut_scope,
            "relink_underlinked",
            lambda d, functions, files: seen.append((len(calls), functions, files)) or set(),
        )
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[8, 8]]}, 2, suite_repo) == 0
        # after generating, before testing, with every mutable file to find callers in
        assert seen == [(1, {"app.x.x_plain"}, ["app/x.py"])]
        assert len(calls) == 2

    @staticmethod
    def collecting(links, meta):
        """What generating leaves in ``mutants/``: the verdicts ``meta`` as the
        cache held them, the map as cached and, once a test has lost its
        duration, as mutmut collects it again — ``links`` added to what each
        function already had."""
        cached = {"app.x.xǁThingǁmethod": ["tests/test_x.py::test_method"], **links["cached"]}
        durations = {"tests/test_x.py::test_method": 0.5, "tests/test_new.py::test_plain": 0.1}

        def stats(directory):
            path = directory / "mutants" / "mutmut-stats.json"
            verdicts = directory / "mutants" / "app" / "x.py.meta"
            if not verdicts.is_file():
                verdicts.parent.mkdir(parents=True, exist_ok=True)
                verdicts.write_text(json.dumps({"exit_code_by_key": meta}))
            collected = dict(cached)
            if path.is_file() and set(json.loads(path.read_text())["duration_by_test"]) != set(
                durations
            ):
                for function, tests in links["collected"].items():
                    collected[function] = [*cached.get(function, []), *tests]
            path.write_text(
                json.dumps(
                    {
                        "tests_by_mangled_function_name": collected,
                        "duration_by_test": dict(durations),
                        "function_hashes": {"app.x.x_plain": "h1"},
                    }
                )
            )

        return stats

    @staticmethod
    def generated(calls):
        return [a[-1] == mutmut_scope._GENERATE_ONLY for a, _ in calls]

    def test_a_shard_names_a_no_tests_function_again_once_relinked(
        self, suite_repo, monkeypatch, capsys
    ):
        """No test was linked to ``plain`` when mutmut collected them: its
        module's tests are collected again and its mutants named."""
        calls = []
        meta = {"app.x.x_plain__mutmut_1": 33, "app.x.xǁThingǁmethod__mutmut_1": 1}
        stats = self.collecting(
            {"cached": {}, "collected": {"app.x.x_plain": ["tests/test_x.py::test_method"]}}, meta
        )
        self.fake_mutmut(monkeypatch, calls, on_generate=stats)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        # generated, generated again to collect, then the run
        assert self.generated(calls) == [True, True, False]
        assert calls[-1][0] == ("run", "--max-children", "2", "app.x.x_plain__mutmut_*")
        out = capsys.readouterr().out
        assert "1 test(s) to collect again" in out
        assert "1 function(s) gained a test in mutmut's map; 1 survived or untested" in out

    def test_a_shard_reopens_the_survivors_of_a_function_linked_only_to_new_tests(
        self, suite_repo, monkeypatch, capsys
    ):
        """``plain`` came with a test of its own, so the map linked it to that
        one and not to the older test that runs it too: its survivors are
        tested again once that test is collected (#1538, ``_run_sections``)."""
        calls = []
        meta = {
            "app.x.x_plain__mutmut_1": 0,
            "app.x.x_plain__mutmut_2": 1,
            "app.x.xǁThingǁmethod__mutmut_1": 0,
        }
        stats = self.collecting(
            {
                "cached": {"app.x.x_plain": ["tests/test_new.py::test_plain"]},
                "collected": {"app.x.x_plain": ["tests/test_x.py::test_method"]},
            },
            meta,
        )
        self.fake_mutmut(monkeypatch, calls, on_generate=stats)
        path = suite_repo / "backend" / "mutants" / "app" / "x.py.meta"
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert self.generated(calls) == [True, True, False]
        # the survivor by name: its killed sibling is not run again, and
        # ``method``, whose links did not change, keeps its survivor
        assert calls[-1][0] == ("run", "--max-children", "2", "app.x.x_plain__mutmut_1")
        assert json.loads(path.read_text())["exit_code_by_key"] == {
            **meta,
            "app.x.x_plain__mutmut_1": None,
        }
        out = capsys.readouterr().out
        assert "1 test(s) to collect again" in out
        assert "1 function(s) gained a test in mutmut's map; 1 survived or untested" in out

    def relinking_shard(self, suite_repo, monkeypatch, cached, collected, y_meta, x_meta=None):
        """Shard 1/2, whose scope is ``x.py``, with ``y.py`` scored in its
        cache on an earlier visit (``y_meta``). ``plain`` is linked only to its
        own new test, so ``test_method`` is collected again and gains the
        links ``collected`` on top of ``plain``'s. Returns mutmut's calls."""
        (suite_repo / "backend" / "app" / "y.py").write_text(
            "def f():\n    return 1\n\n\ndef g():\n    return 2\n"
        )
        gained = ["tests/test_x.py::test_method"]
        stats = self.collecting(
            {
                "cached": {"app.x.x_plain": ["tests/test_new.py::test_plain"], **cached},
                "collected": {"app.x.x_plain": gained, **collected},
            },
            x_meta or {"app.x.x_plain__mutmut_1": 0, "app.x.x_plain__mutmut_2": 1},
        )

        def generate(directory):
            stats(directory)
            verdicts = directory / "mutants" / "app" / "y.py.meta"
            if not verdicts.is_file():
                verdicts.write_text(json.dumps({"exit_code_by_key": y_meta}))

        calls = []
        self.fake_mutmut(monkeypatch, calls, on_generate=generate)
        assert mutmut_scope.shard_files("backend", "1/2", suite_repo) == ["app/x.py"]
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/2", budget=5) == 0
        assert self.generated(calls) == [True, True, False]
        return calls

    @staticmethod
    def cached_verdicts(suite_repo, rel):
        path = suite_repo / "backend" / "mutants" / "app" / f"{rel}.meta"
        return json.loads(path.read_text())["exit_code_by_key"]

    def test_a_shard_reopens_the_survivors_of_a_function_out_of_scope_that_gained_a_test(
        self, suite_repo, monkeypatch, capsys
    ):
        """A test collected again is linked to every function it runs. Once in
        the map a link is never gained again, so ``f`` would keep a survivor
        that test never ran against (nightly run 96, ``ai_suggest.py``)."""
        calls = self.relinking_shard(
            suite_repo,
            monkeypatch,
            cached={
                "app.y.x_f": ["tests/test_y.py::test_f"],
                "app.y.x_g": ["tests/test_y.py::test_g"],
            },
            collected={"app.y.x_f": ["tests/test_x.py::test_method"]},
            y_meta={
                "app.y.x_f__mutmut_1": 0,
                "app.y.x_f__mutmut_2": 1,
                "app.y.x_f__mutmut_3": 33,
                "app.y.x_g__mutmut_1": 0,
            },
        )
        # ``f``'s kill stands, and so does the survivor of ``g``, which gained nothing
        assert self.cached_verdicts(suite_repo, "y.py") == {
            "app.y.x_f__mutmut_1": None,
            "app.y.x_f__mutmut_2": 1,
            "app.y.x_f__mutmut_3": None,
            "app.y.x_g__mutmut_1": 0,
        }
        # reopened, not tested: tonight's run names the shard's own file only
        assert calls[-1][0] == ("run", "--max-children", "2", "app.x.x_plain__mutmut_1")
        assert (
            "2 function(s) gained a test in mutmut's map; 3 survived or untested mutant(s) of "
            "theirs reopened, 2 of them in files outside tonight's scope."
            in capsys.readouterr().out
        )
        # the night its file is dealt here, they are
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1") == 0
        assert {"app.y.x_f__mutmut_1", "app.y.x_f__mutmut_3"} <= set(calls[-1][0])
        assert not {"app.y.x_f__mutmut_2", "app.y.x_g__mutmut_1"} & set(calls[-1][0])

    @pytest.mark.parametrize(
        ("cached", "collected"),
        [
            (["tests/test_y.py::test_f"], []),
            (["tests/test_x.py::test_method"], ["tests/test_x.py::test_method"]),
            # the rule compares two readings of the map; it does not act on a first one
            (None, ["tests/test_x.py::test_method"]),
        ],
        ids=["not run by the test", "linked to it already", "absent from the map before"],
    )
    def test_a_function_out_of_scope_that_gained_no_test_keeps_its_survivors(
        self, suite_repo, monkeypatch, capsys, cached, collected
    ):
        y_meta = {"app.y.x_f__mutmut_1": 0, "app.y.x_f__mutmut_2": 1}
        self.relinking_shard(
            suite_repo,
            monkeypatch,
            cached={} if cached is None else {"app.y.x_f": cached},
            collected={"app.y.x_f": collected} if collected else {},
            y_meta=y_meta,
        )
        assert self.cached_verdicts(suite_repo, "y.py") == y_meta
        out = capsys.readouterr().out
        assert "1 function(s) gained a test in mutmut's map; 1 survived or untested" in out

    def test_a_function_in_scope_that_gained_a_test_on_the_side_is_tested_again(
        self, suite_repo, monkeypatch
    ):
        """``method`` lacked no test worth collecting for it, yet the one
        collected for ``plain`` turned out to run it."""
        x_meta = {"app.x.x_plain__mutmut_1": 1, "app.x.xǁThingǁmethod__mutmut_1": 0}
        calls = self.relinking_shard(
            suite_repo,
            monkeypatch,
            cached={"app.x.xǁThingǁmethod": ["tests/test_x.py::test_method"]},
            collected={"app.x.xǁThingǁmethod": ["tests/test_new.py::test_plain"]},
            y_meta={},
            x_meta={**x_meta, "app.x.x_plain__mutmut_2": 0},
        )
        assert calls[-1][0][3:] == ("app.x.x_plain__mutmut_2", "app.x.xǁThingǁmethod__mutmut_*")
        assert self.cached_verdicts(suite_repo, "x.py")["app.x.x_plain__mutmut_1"] == 1

    def test_a_survivor_stays_one_when_collecting_again_links_nothing_new(
        self, suite_repo, monkeypatch, capsys
    ):
        """The tests of its module do not all run a function: collecting them
        again is no reason to test its survivors again, some 13,000 mutants on
        the first night otherwise."""
        calls = []
        meta = {"app.x.x_plain__mutmut_1": 0, "app.x.xǁThingǁmethod__mutmut_1": 1}
        stats = self.collecting(
            {"cached": {"app.x.x_plain": ["tests/test_new.py::test_plain"]}, "collected": {}}, meta
        )
        self.fake_mutmut(monkeypatch, calls, on_generate=stats)
        path = suite_repo / "backend" / "mutants" / "app" / "x.py.meta"
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert self.generated(calls) == [True, True]
        assert json.loads(path.read_text())["exit_code_by_key"] == meta
        out = capsys.readouterr().out
        assert "0 function(s) gained a test in mutmut's map; 0 survived or untested" in out
        assert "Every backend mutant in this scope has a verdict." in out
        # tried once for this version of its code: the next night generates once
        calls.clear()
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert self.generated(calls) == [True]

    def test_a_function_with_every_mutant_killed_is_not_collected_again(
        self, suite_repo, monkeypatch
    ):
        calls = []
        meta = {"app.x.x_plain__mutmut_1": 1, "app.x.xǁThingǁmethod__mutmut_1": 1}
        stats = self.collecting(
            {"cached": {"app.x.x_plain": ["tests/test_new.py::test_plain"]}, "collected": {}}, meta
        )
        self.fake_mutmut(monkeypatch, calls, on_generate=stats)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 0
        assert self.generated(calls) == [True]
        assert not (suite_repo / "backend" / "mutants" / mutmut_scope.RELINKED).exists()

    def test_a_collection_that_fails_stops_the_shard(self, suite_repo, monkeypatch, capsys):
        """Collecting a test again runs it on unmutated code; one that fails
        there stops mutmut, and the shard with it."""
        calls = []
        stats = self.collecting(
            {"cached": {"app.x.x_plain": ["tests/test_new.py::test_plain"]}, "collected": {}},
            {"app.x.x_plain__mutmut_1": 0},
        )

        def fake(d, *a, stream=False, budget=None):
            calls.append((a, budget))
            if len(calls) == 1:
                stats(d)
                err = f"AssertionError: {mutmut_scope._NOTHING_MATCHES}"
                return subprocess.CompletedProcess(a, 1, "", err)
            return subprocess.CompletedProcess(a, 3, "failed to collect stats", "boom")

        monkeypatch.setattr(mutmut_scope, "mutmut", fake)
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", budget=5) == 3
        assert self.generated(calls) == [True, True]
        out = capsys.readouterr().out
        assert "failed to collect stats" in out and "boom" in out

    def test_run_and_collect_pick_the_same_mutants(self, suite_repo, monkeypatch):
        write_generated(suite_repo / "backend")
        changed = {"backend/app/x.py": [[8, 10], [23, 23]]}
        text = "\n".join(f"    {name}: survived" for name in GENERATED)
        monkeypatch.setattr(
            mutmut_scope, "mutmut", lambda *a, **k: subprocess.CompletedProcess(a, 0, text, "")
        )
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: pytest.fail("spawned show"))
        named = mutmut_scope.changed_line_mutants("backend", changed, suite_repo)
        scored = [r["id"] for r in mutmut_scope.collect("backend", changed, repo=suite_repo)]
        assert named == scored == sorted(GENERATED)

    def test_collect_needs_no_diff_for_a_function_the_change_misses(self, suite_repo, monkeypatch):
        statuses = {name: "survived" for name in GENERATED}
        text = "\n".join(f"    {k}: {v}" for k, v in statuses.items())
        monkeypatch.setattr(
            mutmut_scope, "mutmut", lambda *a, **k: subprocess.CompletedProcess(a, 0, text, "")
        )
        asked = []
        monkeypatch.setattr(mutmut_scope, "show", lambda d, n: asked.append(n) or "")
        mutmut_scope.collect("backend", {"backend/app/x.py": [[8, 8]]}, repo=suite_repo)
        # no generated file here, so every diff would be a ``mutmut show``
        assert sorted(asked) == ["app.x.x_plain__mutmut_1", "app.x.x_plain__mutmut_2"]

    def test_run_with_nothing_mutable_changed_does_not_start_mutmut(self, suite_repo, monkeypatch):
        monkeypatch.setattr(mutmut_scope, "mutmut", lambda *a, **k: pytest.fail("ran mutmut"))
        assert mutmut_scope.run("backend", {"backend/app/seed.py": [[1, 1]]}, 2, suite_repo) == 0

    def test_run_treats_a_file_without_functions_as_nothing_to_do(self, suite_repo, monkeypatch):
        out = "AssertionError: Filtered for specific mutants, but nothing matches"
        monkeypatch.setattr(
            mutmut_scope, "mutmut", lambda *a, **k: subprocess.CompletedProcess(a, 1, out, "")
        )
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[8, 8]]}, 2, suite_repo) == 0

    def test_a_change_outside_any_function_mutates_nothing(self, suite_repo, monkeypatch):
        monkeypatch.setattr(mutmut_scope, "mutmut", lambda *a, **k: pytest.fail("ran mutmut"))
        assert mutmut_scope.run("backend", {"backend/app/x.py": [[1, 3]]}, 2, suite_repo) == 0

    def test_the_budget_stops_mutmut_cleanly(self, tmp_path, monkeypatch, capsys):
        stand_in = "import time; print('started', flush=True); time.sleep(60)"
        monkeypatch.setattr(mutmut_scope, "MUTMUT", [sys.executable, "-c", stand_in])
        result = mutmut_scope.mutmut(tmp_path, stream=True, budget=0.02)
        assert result.returncode == 0
        assert "Time budget of 0.02 min reached" in capsys.readouterr().out

    def test_a_real_mutmut_failure_propagates(self, suite_repo, monkeypatch):
        monkeypatch.setattr(
            mutmut_scope, "mutmut", lambda *a, **k: subprocess.CompletedProcess(a, 1, "boom", "")
        )
        assert mutmut_scope.run("backend", None, 2, suite_repo) == 1

    @staticmethod
    def failing_clean_test(monkeypatch, stdout: str):
        """A shard never generated before (so it names whole files) whose run
        then ends non-zero with ``stdout`` — mutmut's clean test failing."""

        def fake(d, *a, stream=False, budget=None):
            if a[-1] == mutmut_scope._GENERATE_ONLY:
                err = f"AssertionError: {mutmut_scope._NOTHING_MATCHES}"
                return subprocess.CompletedProcess(a, 1, "", err)
            return subprocess.CompletedProcess(a, 1, stdout, "")

        monkeypatch.setattr(mutmut_scope, "mutmut", fake)

    def test_a_failed_clean_test_names_its_tests_and_still_fails(
        self, suite_repo, monkeypatch, capsys
    ):
        self.failing_clean_test(
            monkeypatch,
            "collected 3 items\n"
            "FAILED tests/test_a.py::test_x - AssertionError: assert 1 == 2\n"
            "ERROR tests/test_b.py - ImportError: no module named z\n"
            "1 failed, 1 error in 2.0s\n",
        )
        out = suite_repo / "harness.json"
        code = mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", harness_path=out)
        assert code == 1
        printed = capsys.readouterr().out
        assert (
            "::error::backend shard 1/1: mutmut's clean test failed on unmutated code; "
            "this run measured nothing"
        ) in printed
        assert (
            "::error::backend shard 1/1: failed on unmutated code in mutmut's clean test: "
            "tests/test_a.py::test_x — AssertionError: assert 1 == 2"
        ) in printed
        entries = json.loads(out.read_text())
        assert [(e["kind"], e["test"], e["chunk"]) for e in entries] == [
            ("test", "tests/test_a.py::test_x", None),
            ("error", "tests/test_b.py", None),
        ]
        assert entries[1]["message"] == "ImportError: no module named z"

    def test_a_run_that_dies_without_a_failed_test_is_named_too(
        self, suite_repo, monkeypatch, capsys
    ):
        self.failing_clean_test(monkeypatch, "Segmentation fault\n")
        out = suite_repo / "harness.json"
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", harness_path=out) == 1
        [entry] = json.loads(out.read_text())
        assert entry["kind"] == "error" and entry["test"] == ""
        assert entry["message"] == "mutmut exited 1 before any verdict; see the step log"
        assert "::error::backend shard 1/1: failed on unmutated code" in capsys.readouterr().out

    # Nightly run 95, shard 1: mutmut's own collection of the tests, before any
    # clean test. pytest's output is on stdout, mutmut's last word on stderr.
    COLLECTION_ERROR = subprocess.CompletedProcess(
        [],
        1,
        "tests/services/test_card_flags.py: 60\n"
        "ERROR tests/services/test_compose_env_passthrough.py - MemoryError\n"
        "!!!!!!!!!!!!!!!!!!!!!!!!!! stopping after 1 failures !!!!!!!!!!!!!!!!!!!!!!!!!!!\n",
        "Failed to collect list of tests\n",
    )

    @pytest.mark.parametrize(
        "changed", [None, {"backend/app/x.py": [[8, 8]]}], ids=["nightly-shard", "pull-request"]
    )
    def test_a_module_that_cannot_be_collected_is_named_and_still_fails(
        self, suite_repo, monkeypatch, capsys, changed
    ):
        calls = []
        self.fake_mutmut(monkeypatch, calls, generate=self.COLLECTION_ERROR)
        out = suite_repo / "harness.json"
        shard = None if changed else "1/1"
        code = mutmut_scope.run("backend", changed, 2, suite_repo, shard=shard, harness_path=out)
        assert code == 1
        assert len(calls) == 1  # nothing was tested after it
        where = "backend shard 1/1" if shard else "backend"
        printed = capsys.readouterr().out
        assert "Failed to collect list of tests" in printed
        assert (
            f"::error::{where}: mutmut's test collection failed on unmutated code; "
            "this run measured nothing"
        ) in printed
        assert (
            f"::error::{where}: failed on unmutated code in mutmut's test collection: "
            "tests/services/test_compose_env_passthrough.py — MemoryError"
        ) in printed
        [entry] = json.loads(out.read_text())
        assert (entry["kind"], entry["test"], entry["message"], entry["shard"]) == (
            "error",
            "tests/services/test_compose_env_passthrough.py",
            "MemoryError",
            shard,
        )

    def test_a_collection_that_dies_without_naming_a_test_is_reported_too(
        self, suite_repo, monkeypatch, capsys
    ):
        failed = subprocess.CompletedProcess([], 2, "SyntaxError", "")
        self.fake_mutmut(monkeypatch, [], generate=failed)
        out = suite_repo / "harness.json"
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", harness_path=out) == 2
        [entry] = json.loads(out.read_text())
        assert (entry["kind"], entry["test"]) == ("error", "")
        assert entry["message"] == "mutmut exited 2 before any verdict; see the step log"
        assert "failed on unmutated code in mutmut's test collection" in capsys.readouterr().out

    def test_generating_that_stops_where_it_should_names_nothing(self, suite_repo, monkeypatch):
        self.fake_mutmut(monkeypatch, [], meta={"app.x.x_plain__mutmut_1": 1})
        out = suite_repo / "harness.json"
        assert mutmut_scope.run("backend", None, 2, suite_repo, shard="1/1", harness_path=out) == 0
        assert not out.exists()

    def test_a_budget_stop_writes_no_harness_file(self, tmp_path, monkeypatch):
        stand_in = "import time; print('started', flush=True); time.sleep(60)"
        monkeypatch.setattr(mutmut_scope, "MUTMUT", [sys.executable, "-c", stand_in])
        result = mutmut_scope.mutmut(tmp_path, stream=True, budget=0.02)
        assert result.returncode == 0  # so ``run`` never reaches the harness report
        assert harness.pytest_failures(result.stdout) == []

    def test_collect_keeps_only_mutants_on_changed_lines(self, suite_repo, monkeypatch):
        on_line = mutmut_style_diff(SOURCE, 6, 10, 8, "if a < b:", "if a <= b:")
        off_line = mutmut_style_diff(SOURCE, 6, 10, 10, "return b", "return None")
        method = mutmut_style_diff(SOURCE, 20, 24, 23, "total += i", "total -= i")
        shows = {
            "app.x.x_plain__mutmut_1": on_line,
            "app.x.x_plain__mutmut_2": off_line,
            "app.x.xǁThingǁmethod__mutmut_1": method,
        }
        statuses = {
            "app.x.x_plain__mutmut_1": "no tests",
            "app.x.x_plain__mutmut_2": "survived",
            "app.x.xǁThingǁmethod__mutmut_1": "killed",
        }

        def fake(directory, *args, stream=False):
            if args[0] == "results":
                text = "\n".join(f"    {k}: {v}" for k, v in statuses.items())
                return subprocess.CompletedProcess(args, 0, text, "")
            return subprocess.CompletedProcess(args, 0, f"# {args[1]}\n{shows[args[1]]}", "")

        monkeypatch.setattr(mutmut_scope, "mutmut", fake)
        records = mutmut_scope.collect(
            "backend", {"backend/app/x.py": [[8, 8], [23, 23]]}, repo=suite_repo, workers=1
        )
        assert [(r["id"], r["line"], r["status"]) for r in records] == [
            ("app.x.x_plain__mutmut_1", 8, "survived"),
            ("app.x.xǁThingǁmethod__mutmut_1", 23, "killed"),
        ]
        assert records[1]["function"] == "Thing.method"
        assert "-    if a < b:" in records[0]["description"]

    def test_collect_without_a_change_returns_every_mutant(self, suite_repo, monkeypatch):
        text = "    app.x.x_plain__mutmut_1: killed\n    app.x.x_plain__mutmut_2: not checked\n"
        monkeypatch.setattr(
            mutmut_scope, "mutmut", lambda *a, **k: subprocess.CompletedProcess(a, 0, text, "")
        )
        records = mutmut_scope.collect("backend", None, repo=suite_repo)
        assert [r["status"] for r in records] == ["killed", "pending"]
        assert {r["file"] for r in records} == {"backend/app/x.py"}


# ── stryker_scope ────────────────────────────────────────────────────────────


def survivors_suite(tmp_path, verdicts, tests_by_function, tests, commit="abc123"):
    """A suite as a cached nightly leaves it: test modules, mutmut's stats and
    one file's verdicts."""
    suite = tmp_path / "suite"
    for rel, text in tests.items():
        (suite / rel).parent.mkdir(parents=True, exist_ok=True)
        (suite / rel).write_text(text)
    mutants = suite / "mutants"
    (mutants / "app").mkdir(parents=True)
    (mutants / "mutmut-stats.json").write_text(
        json.dumps({"tests_by_mangled_function_name": tests_by_function, "git_commit": commit})
    )
    (mutants / "app" / "x.py.meta").write_text(json.dumps({"exit_code_by_key": verdicts}))
    return suite


def verdicts_of(suite):
    return json.loads((suite / "mutants" / "app" / "x.py.meta").read_text())["exit_code_by_key"]


class TestReopenSurvivors:
    """mutmut keeps a survivor's verdict until its function's code changes, so
    the kills a tests-only PR adds never reached the nightly (found while
    hardening the auth modules, 2026-10-08)."""

    VERDICTS = {
        "app.x.x_plain__mutmut_1": 1,  # killed: never reopened
        "app.x.x_plain__mutmut_2": 0,  # survived, tested by test_a
        "app.x.x_other__mutmut_1": 0,  # survived, tested by test_b only
        "app.x.x_untested__mutmut_1": 33,  # no tests, now run by test_a
        "app.x.x_new__mutmut_1": None,  # already unchecked
    }
    TESTS_BY_FUNCTION = {
        "app.x.x_plain": ["tests/test_a.py::test_one", "tests/test_b.py::test_two"],
        "app.x.x_other": ["tests/test_b.py::test_three"],
        "app.x.x_untested": ["tests/test_a.py::test_new"],
    }
    TESTS = {"tests/test_a.py": "def test_one(): pass\n", "tests/test_b.py": "B = 1\n"}

    def suite(self, tmp_path, monkeypatch, changed_since=None):
        suite = survivors_suite(tmp_path, self.VERDICTS, self.TESTS_BY_FUNCTION, self.TESTS)
        monkeypatch.setattr(mutmut_scope, "tests_changed_since", lambda d, c: changed_since)
        return suite

    def test_a_changed_test_module_reopens_the_survivors_it_runs(self, tmp_path, monkeypatch):
        suite = self.suite(tmp_path, monkeypatch, changed_since=set())
        mutmut_scope.reopen_survivors(suite, ["app/x.py"])  # first run: the baseline
        (suite / "tests" / "test_a.py").write_text("def test_one(): assert 1\n")
        verdicts_before = verdicts_of(suite)
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 2
        after = verdicts_of(suite)
        assert {k for k in after if after[k] != verdicts_before[k]} == {
            "app.x.x_plain__mutmut_2",
            "app.x.x_untested__mutmut_1",
        }
        assert after["app.x.x_plain__mutmut_2"] is None
        assert after["app.x.x_untested__mutmut_1"] is None
        assert after["app.x.x_plain__mutmut_1"] == 1
        assert after["app.x.x_other__mutmut_1"] == 0  # test_b did not change

    def test_unchanged_tests_reopen_nothing_and_the_digest_records_them(
        self, tmp_path, monkeypatch
    ):
        suite = self.suite(tmp_path, monkeypatch, changed_since=set())
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 0
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 0
        assert verdicts_of(suite) == self.VERDICTS
        digest = json.loads((suite / "mutants" / mutmut_scope.TESTS_DIGEST).read_text())
        assert digest == mutmut_scope.tests_digest(suite)
        assert set(digest) == {"tests/test_a.py", "tests/test_b.py"}

    def test_a_new_test_module_counts_as_changed(self, tmp_path, monkeypatch):
        suite = self.suite(tmp_path, monkeypatch, changed_since=set())
        mutmut_scope.reopen_survivors(suite, ["app/x.py"])
        (suite / "tests" / "test_c.py").write_text("def test_four(): pass\n")
        stats = json.loads((suite / "mutants" / "mutmut-stats.json").read_text())
        # what mutmut's stats pass in generate_only records for the new module
        stats["tests_by_mangled_function_name"]["app.x.x_other"].append(
            "tests/test_c.py::test_four"
        )
        (suite / "mutants" / "mutmut-stats.json").write_text(json.dumps(stats))
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 1
        assert verdicts_of(suite)["app.x.x_other__mutmut_1"] is None

    def test_the_first_run_asks_git_what_changed_since_the_stats(self, tmp_path, monkeypatch):
        seen = []
        suite = survivors_suite(tmp_path, self.VERDICTS, self.TESTS_BY_FUNCTION, self.TESTS)
        monkeypatch.setattr(
            mutmut_scope,
            "tests_changed_since",
            lambda d, commit: seen.append((d, commit)) or {"tests/test_b.py"},
        )
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 2
        assert seen == [(suite, "abc123")]
        after = verdicts_of(suite)
        assert after["app.x.x_plain__mutmut_2"] is None
        assert after["app.x.x_other__mutmut_1"] is None
        assert after["app.x.x_untested__mutmut_1"] == 33  # run by test_a only

    def test_without_git_every_test_module_counts_as_changed(self, tmp_path, monkeypatch):
        suite = self.suite(tmp_path, monkeypatch, changed_since=None)
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 3
        assert [k for k, v in verdicts_of(suite).items() if v is not None] == [
            "app.x.x_plain__mutmut_1"
        ]

    def test_only_the_files_in_scope_are_touched(self, tmp_path, monkeypatch):
        suite = self.suite(tmp_path, monkeypatch, changed_since=None)
        assert mutmut_scope.reopen_survivors(suite, ["app/y.py"]) == 0
        assert verdicts_of(suite) == self.VERDICTS

    def test_no_stats_means_nothing_to_reopen(self, tmp_path):
        suite = tmp_path / "suite"
        (suite / "mutants").mkdir(parents=True)
        assert mutmut_scope.reopen_survivors(suite, ["app/x.py"]) == 0
        assert not (suite / "mutants" / mutmut_scope.TESTS_DIGEST).exists()

    def test_the_digest_hashes_every_test_module_by_content(self, tmp_path):
        suite = tmp_path / "suite"
        (suite / "tests" / "api").mkdir(parents=True)
        (suite / "tests" / "api" / "test_a.py").write_text("A")
        (suite / "tests" / "notes.txt").write_text("not a module")
        first = mutmut_scope.tests_digest(suite)
        assert list(first) == ["tests/api/test_a.py"]
        (suite / "tests" / "api" / "test_a.py").write_text("B")
        assert mutmut_scope.tests_digest(suite) != first


RELINK_SVC = textwrap.dedent(
    """\
    def route_like(x):
        return helper(x) + 1


    def helper(x):
        return inner(x)


    def inner(x):
        return x * 2


    def lonely(x):
        return x


    class Box:
        def open(self):
            return self.unpack()

        def unpack(self):
            return 1


    @decorator
    def handler():
        return lonely(1)
    """
)
RELINK_OTHER = textwrap.dedent(
    """\
    from app import svc


    def uses(x):
        return svc.helper(x)


    def alone():
        return 0
    """
)


class TestRelinkUnderlinked:
    """mutmut records a test's functions once, the first time it sees the
    test: a helper extracted from code the existing tests run scored "no
    tests" on every mutant, in the PR job and every night after (#1222's
    ``_require_cardinality_room``, 2026-10-09), and one that came with tests
    of its own was scored against those alone (#1538's ``_run_sections``,
    nightly of 2026-12-17)."""

    TESTS_BY_FUNCTION = {
        "app.svc.x_route_like": ["tests/test_svc.py::test_route"],
        "app.svc.xǁBoxǁopen": ["tests/test_box.py::test_open"],
        "app.other.x_uses": ["tests/test_misc.py::test_uses"],
    }
    DURATIONS = {
        "tests/test_svc.py::test_route": 0.1,
        "tests/test_box.py::test_open": 0.1,
        "tests/test_misc.py::test_uses": 0.1,
        "tests/test_unrelated.py::test_x": 0.1,
    }
    FILES = ["app/other.py", "app/svc.py"]

    @pytest.fixture
    def suite(self, tmp_path):
        suite = tmp_path / "suite"
        (suite / "app").mkdir(parents=True)
        (suite / "app" / "svc.py").write_text(RELINK_SVC)
        (suite / "app" / "other.py").write_text(RELINK_OTHER)
        (suite / "mutants").mkdir()
        self.write_stats(suite, dict(self.DURATIONS), {})
        return suite

    def write_stats(self, suite, durations, hashes, links=None):
        (suite / "mutants" / "mutmut-stats.json").write_text(
            json.dumps(
                {
                    "tests_by_mangled_function_name": {**self.TESTS_BY_FUNCTION, **(links or {})},
                    "duration_by_test": durations,
                    "function_hashes": hashes,
                }
            )
        )

    @staticmethod
    def durations(suite):
        stats = json.loads((suite / "mutants" / "mutmut-stats.json").read_text())
        return set(stats["duration_by_test"])

    def relink(self, suite, *functions):
        return mutmut_scope.relink_underlinked(suite, set(functions), self.FILES)

    def test_the_tests_of_its_callers_are_collected_again(self, suite):
        """Called by name in one module and as ``svc.helper`` in another."""
        assert self.relink(suite, "app.svc.x_helper") == {"app.svc.x_helper"}
        assert self.durations(suite) == {
            "tests/test_box.py::test_open",
            "tests/test_unrelated.py::test_x",
        }

    def test_callers_with_no_tests_of_their_own_are_gone_through(self, suite):
        assert self.relink(suite, "app.svc.x_inner") == {"app.svc.x_inner"}
        assert self.durations(suite) == {
            "tests/test_box.py::test_open",
            "tests/test_unrelated.py::test_x",
        }

    def test_the_depth_bounds_the_walk_up_the_callers(self, suite):
        stats = json.loads((suite / "mutants" / "mutmut-stats.json").read_text())
        index = mutmut_scope.call_index(suite, self.FILES)
        tests = stats["tests_by_mangled_function_name"]
        assert mutmut_scope.caller_tests("app.svc.x_inner", index, tests, depth=1) == set()
        assert mutmut_scope.caller_tests("app.svc.x_inner", index, tests, depth=2) == {
            "tests/test_svc.py::test_route",
            "tests/test_misc.py::test_uses",
        }

    def test_a_method_is_found_through_self(self, suite):
        assert self.relink(suite, "app.svc.xǁBoxǁunpack") == {"app.svc.xǁBoxǁunpack"}
        assert "tests/test_box.py::test_open" not in self.durations(suite)

    def test_its_module_s_tests_count_with_its_callers(self, suite):
        """``unpack`` is called by ``open`` and may be reached from a handler
        mutmut never links: the tests named after its module run too."""
        assert self.relink(suite, "app.svc.xǁBoxǁunpack") == {"app.svc.xǁBoxǁunpack"}
        assert self.durations(suite) == {
            "tests/test_misc.py::test_uses",
            "tests/test_unrelated.py::test_x",
        }

    def test_no_caller_still_finds_the_tests_named_after_its_module(self, suite):
        """``lonely``'s only caller is a decorated handler, which mutmut
        neither mutates nor links to a test."""
        assert self.relink(suite, "app.svc.x_lonely") == {"app.svc.x_lonely"}
        assert self.durations(suite) == set(self.DURATIONS) - {"tests/test_svc.py::test_route"}

    def test_without_tests_named_after_it_the_whole_module_s_tests(self, suite):
        assert self.relink(suite, "app.other.x_alone") == {"app.other.x_alone"}
        assert self.durations(suite) == set(self.DURATIONS) - {"tests/test_misc.py::test_uses"}

    def test_a_function_linked_to_every_such_test_is_left_alone(self, suite):
        before = (suite / "mutants" / "mutmut-stats.json").read_text()
        assert self.relink(suite, "app.svc.x_route_like") == set()
        assert (suite / "mutants" / "mutmut-stats.json").read_text() == before
        tried = json.loads((suite / "mutants" / mutmut_scope.RELINKED).read_text())
        assert tried == {"app.svc.x_route_like": None}

    def test_a_function_linked_only_to_its_own_new_test_gets_its_callers_tests(self, suite):
        """``helper`` came with a test of its own, so mutmut's map links it to
        that one; the older tests of its two callers run it as well."""
        links = {"app.svc.x_helper": ["tests/test_new.py::test_helper"]}
        durations = {**self.DURATIONS, "tests/test_new.py::test_helper": 0.1}
        self.write_stats(suite, durations, {}, links)
        assert self.relink(suite, "app.svc.x_helper") == {"app.svc.x_helper"}
        assert self.durations(suite) == {
            "tests/test_box.py::test_open",
            "tests/test_unrelated.py::test_x",
            # already linked to it: nothing to collect
            "tests/test_new.py::test_helper",
        }

    def test_only_the_tests_the_map_lacks_are_collected_again(self, suite, capsys):
        """One caller's test is linked to ``helper`` already; the other's is not."""
        links = {"app.svc.x_helper": ["tests/test_svc.py::test_route"]}
        self.write_stats(suite, dict(self.DURATIONS), {}, links)
        assert self.relink(suite, "app.svc.x_helper") == {"app.svc.x_helper"}
        assert self.durations(suite) == set(self.DURATIONS) - {"tests/test_misc.py::test_uses"}
        assert (
            "1 test(s) to collect again: they probably run 1 function(s) mutmut's cached map "
            "does not link them to." in capsys.readouterr().out
        )

    def test_a_linked_function_is_tried_once_per_version_of_its_code_too(self, suite):
        links = {"app.svc.x_helper": ["tests/test_new.py::test_helper"]}
        hashes = {"app.svc.x_helper": "h1"}
        self.write_stats(suite, dict(self.DURATIONS), hashes, links)
        assert self.relink(suite, "app.svc.x_helper") == {"app.svc.x_helper"}
        # collected again, and its callers' tests turned out not to reach it
        self.write_stats(suite, dict(self.DURATIONS), hashes, links)
        assert self.relink(suite, "app.svc.x_helper") == set()
        assert self.durations(suite) == set(self.DURATIONS)
        self.write_stats(suite, dict(self.DURATIONS), {"app.svc.x_helper": "h2"}, links)
        assert self.relink(suite, "app.svc.x_helper") == {"app.svc.x_helper"}

    def test_linked_tests_reads_the_map_and_tolerates_its_absence(self, suite):
        assert mutmut_scope.linked_tests(suite)["app.svc.x_route_like"] == {
            "tests/test_svc.py::test_route"
        }
        (suite / "mutants" / "mutmut-stats.json").unlink()
        assert mutmut_scope.linked_tests(suite) == {}

    def test_a_function_is_tried_once_per_version_of_its_code(self, suite):
        self.write_stats(suite, dict(self.DURATIONS), {"app.svc.x_lonely": "h1"})
        assert self.relink(suite, "app.svc.x_lonely") == {"app.svc.x_lonely"}
        tried = json.loads((suite / "mutants" / mutmut_scope.RELINKED).read_text())
        assert tried == {"app.svc.x_lonely": "h1"}
        # mutmut collected the tests again and still linked none to it
        self.write_stats(suite, dict(self.DURATIONS), {"app.svc.x_lonely": "h1"})
        assert self.relink(suite, "app.svc.x_lonely") == set()
        assert self.durations(suite) == set(self.DURATIONS)
        # its code changed: worth another try
        self.write_stats(suite, dict(self.DURATIONS), {"app.svc.x_lonely": "h2"})
        assert self.relink(suite, "app.svc.x_lonely") == {"app.svc.x_lonely"}

    def test_a_function_nothing_can_reach_is_remembered_too(self, suite):
        (suite / "app" / "solo.py").write_text("def solo():\n    return 1\n")
        assert mutmut_scope.relink_underlinked(suite, {"app.solo.x_solo"}, ["app/solo.py"]) == set()
        assert self.durations(suite) == set(self.DURATIONS)
        tried = json.loads((suite / "mutants" / mutmut_scope.RELINKED).read_text())
        assert tried == {"app.solo.x_solo": None}

    def test_no_stats_means_nothing_to_relink(self, tmp_path):
        suite = tmp_path / "suite"
        (suite / "mutants").mkdir(parents=True)
        assert mutmut_scope.relink_underlinked(suite, {"app.svc.x_helper"}, []) == set()

    def test_the_index_resolves_what_each_function_refers_to(self, suite):
        index = mutmut_scope.call_index(suite, [*self.FILES, "app/missing.py"])
        assert "app.svc.x_handler" not in index  # decorated: never mutated
        assert index["app.svc.x_route_like"] == {"app.svc.x_helper"}
        assert index["app.svc.xǁBoxǁopen"] == {"app.svc.xǁBoxǁunpack"}
        assert index["app.other.x_uses"] == {"app.svc.x_helper"}

    def test_an_attribute_of_any_other_object_is_no_call(self, suite):
        """``d.get`` is not a call of every new function named ``get``: that
        would collect half the suite again for one helper."""
        (suite / "app" / "other.py").write_text(
            RELINK_OTHER + "\n\ndef reads(d):\n    return d.get('k'), d.helper\n"
        )
        index = mutmut_scope.call_index(suite, self.FILES)
        assert index["app.other.x_reads"] == set()

    def test_imports_resolve_wherever_they_sit(self, tmp_path):
        suite = tmp_path / "suite"
        (suite / "pkg" / "sub").mkdir(parents=True)
        (suite / "pkg" / "sub" / "__init__.py").write_text(
            "from .leaf import fn as alias\n\n\ndef top():\n    return alias()\n"
        )
        (suite / "pkg" / "sub" / "mod.py").write_text(
            textwrap.dedent(
                """\
                import pkg.other
                import pkg.third as third
                from ..base import Base


                def local():
                    from . import leaf

                    return leaf.fn(), pkg.other.go(), third.run(), Base.make()
                """
            )
        )
        (suite / "pkg" / "sub" / "leaf.py").write_text("def fn():\n    return 1\n")
        (suite / "pkg" / "other.py").write_text("def go():\n    return 1\n")
        (suite / "pkg" / "third.py").write_text("def run():\n    return 1\n")
        (suite / "pkg" / "base.py").write_text(
            "class Base:\n    @classmethod\n    def make(cls):\n        return cls()\n"
        )
        files = [
            "pkg/base.py",
            "pkg/other.py",
            "pkg/sub/__init__.py",
            "pkg/sub/leaf.py",
            "pkg/sub/mod.py",
            "pkg/third.py",
        ]
        index = mutmut_scope.call_index(suite, files)
        assert index["pkg.sub.x_top"] == {"pkg.sub.leaf.x_fn"}
        assert index["pkg.sub.mod.x_local"] == {
            "pkg.sub.leaf.x_fn",
            "pkg.other.x_go",
            "pkg.third.x_run",
            "pkg.base.xǁBaseǁmake",
        }

    def test_untested_functions_and_resetting_their_no_tests_verdicts(self, tmp_path):
        verdicts = {
            "app.x.x_plain__mutmut_1": 33,
            "app.x.x_plain__mutmut_2": 1,
            "app.x.x_other__mutmut_1": None,
            "app.x.x_kept__mutmut_1": 33,
            "app.x.x_done__mutmut_1": 0,
        }
        suite = survivors_suite(tmp_path, verdicts, {}, {})
        assert mutmut_scope.untested_functions(suite, ["app/x.py", "app/y.py"]) == {
            "app.x.x_plain",
            "app.x.x_other",
            "app.x.x_kept",
        }
        reset = mutmut_scope.reset_verdicts(
            suite, ["app/x.py", "app/y.py"], {"app.x.x_plain", "app.x.x_other"}
        )
        assert reset == 1
        assert verdicts_of(suite) == {**verdicts, "app.x.x_plain__mutmut_1": None}

    def test_open_functions_and_reopening_their_survivors(self, tmp_path):
        verdicts = {
            "app.x.x_plain__mutmut_1": 33,
            "app.x.x_plain__mutmut_2": 1,
            "app.x.x_other__mutmut_1": None,
            "app.x.x_done__mutmut_1": 0,
            "app.x.x_done__mutmut_2": 1,
            "app.x.x_killed__mutmut_1": 1,
            "app.x.x_left__mutmut_1": 0,
        }
        suite = survivors_suite(tmp_path, verdicts, {}, {})
        assert mutmut_scope.untested_functions(suite, ["app/x.py"], mutmut_scope._OPEN) == {
            "app.x.x_plain",
            "app.x.x_other",
            "app.x.x_done",
            "app.x.x_left",
        }
        reset = mutmut_scope.reset_verdicts(
            suite, ["app/x.py"], {"app.x.x_plain", "app.x.x_done"}, mutmut_scope._REOPENABLE
        )
        assert reset == 2
        assert verdicts_of(suite) == {
            **verdicts,
            "app.x.x_plain__mutmut_1": None,
            "app.x.x_done__mutmut_1": None,
        }

    def test_linked_no_tests_finds_only_functions_the_map_links_a_test_to(self, tmp_path):
        verdicts = {
            "app.x.x_linked__mutmut_1": 33,
            "app.x.x_linked__mutmut_2": 1,
            "app.x.x_alone__mutmut_1": 33,
            "app.x.x_done__mutmut_1": 0,
        }
        tests_by_function = {
            "app.x.x_linked": ["tests/test_a.py::test_one"],
            "app.x.x_alone": [],
            "app.x.x_done": ["tests/test_a.py::test_two"],
        }
        suite = survivors_suite(tmp_path, verdicts, tests_by_function, {})
        functions = mutmut_scope.linked_no_tests(suite, ["app/x.py"])
        assert functions == {"app.x.x_linked"}
        assert mutmut_scope.reset_verdicts(suite, ["app/x.py"], functions) == 1
        assert verdicts_of(suite) == {**verdicts, "app.x.x_linked__mutmut_1": None}
        # out of scope, or with no stats: nothing
        assert mutmut_scope.linked_no_tests(suite, ["app/y.py"]) == set()
        (suite / "mutants" / "mutmut-stats.json").unlink()
        assert mutmut_scope.linked_no_tests(suite, ["app/x.py"]) == set()


class TestTestsChangedSince:
    @staticmethod
    def git(cwd, *args):
        subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)

    @pytest.fixture
    def repo(self, tmp_path):
        self.git(tmp_path, "init", "-q")
        self.git(tmp_path, "config", "user.email", "t@example.com")
        self.git(tmp_path, "config", "user.name", "t")
        suite = tmp_path / "backend"
        (suite / "tests").mkdir(parents=True)
        (suite / "app").mkdir()
        (suite / "tests" / "test_a.py").write_text("A")
        (suite / "tests" / "test_b.py").write_text("B")
        (suite / "app" / "x.py").write_text("X")
        self.git(tmp_path, "add", "-A")
        self.git(tmp_path, "commit", "-qm", "base")
        base = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=tmp_path, capture_output=True, text=True
        ).stdout.strip()
        (suite / "tests" / "test_a.py").write_text("A2")
        (suite / "tests" / "test_c.py").write_text("C")
        (suite / "app" / "x.py").write_text("X2")  # source: not a test
        self.git(tmp_path, "add", "-A")
        self.git(tmp_path, "commit", "-qm", "next")
        return suite, base

    def test_lists_the_test_modules_changed_since_the_commit(self, repo):
        suite, base = repo
        assert mutmut_scope.tests_changed_since(suite, base) == {
            "tests/test_a.py",
            "tests/test_c.py",
        }

    def test_no_commit_or_an_unknown_one_cannot_say(self, repo):
        suite, _ = repo
        assert mutmut_scope.tests_changed_since(suite, None) is None
        assert mutmut_scope.tests_changed_since(suite, "0" * 40) is None


class TestStrykerScope:
    @pytest.mark.parametrize(
        "path, selected",
        [
            ("src/lib/searchRank.ts", True),
            ("src/features/inventory/InventoryPage.tsx", True),
            ("src/lib/searchRank.test.ts", False),
            ("src/test/setup.ts", False),
            ("src/main.tsx", False),
            ("src/i18n/locales/en/common.json", False),
            ("src/features/diagrams/iconPaths.ts", False),
            ("e2e/login.spec.ts", False),
        ],
    )
    def test_the_real_config_decides_what_is_mutated(self, path, selected):
        assert stryker_scope.selector()(path) is selected

    def test_mutate_arg_is_one_range_per_changed_hunk(self):
        changed = {
            "frontend/src/lib/a.ts": [[10, 14], [20, 20]],
            "frontend/src/lib/a.test.ts": [[1, 3]],
            "backend/app/x.py": [[1, 1]],
        }
        assert stryker_scope.mutate_arg(changed) == "src/lib/a.ts:10-14,src/lib/a.ts:20-20"
        assert stryker_scope.mutate_arg({"backend/app/x.py": [[1, 1]]}) == ""

    @pytest.mark.parametrize("name", ["src/a,b.ts", "src/a\nb.ts", "src/a\x1b.ts"])
    def test_a_file_name_that_could_inject_is_refused(self, name):
        with pytest.raises(SystemExit):
            stryker_scope.mutate_arg({f"frontend/{name}": [[1, 1]]})

    def test_collect_filters_to_changed_lines_and_maps_statuses(self, tmp_path):
        def mutant(i, line, status):
            loc = {"start": {"line": line, "column": 1}, "end": {"line": line, "column": 5}}
            return {
                "id": str(i),
                "mutatorName": "EqualityOperator",
                "replacement": "a <= b",
                "location": loc,
                "status": status,
            }

        report = {
            "files": {
                "src/lib/a.ts": {
                    "source": "line1\nreturn a < b;\nline3\n",
                    "mutants": [
                        mutant(1, 2, "Survived"),
                        mutant(2, 3, "Killed"),
                        mutant(3, 2, "CompileError"),
                    ],
                },
                "src/lib/other.ts": {"source": "", "mutants": [mutant(4, 1, "Survived")]},
            }
        }
        records = stryker_scope.collect(report, {"frontend/src/lib/a.ts": [[2, 2]]})
        assert [(r["id"], r["status"]) for r in records] == [
            ("EqualityOperator#1", "survived"),
            ("EqualityOperator#3", "excluded"),
        ]
        assert records[0]["description"] == "- return a < b;\n+ a <= b"
        assert len(stryker_scope.collect(report, None)) == 4

    def test_shards_partition_every_mutable_file(self):
        every = stryker_scope.mutable_files()
        assert "src/lib/searchRank.ts" in every
        # The coverage tooling Frontend Tests gates on is in scope; the
        # generator scripts beside it are not.
        assert "scripts/merge-lcov.mjs" in every
        assert "scripts/e2e-coverage.mjs" in every
        assert "scripts/app-asset.mjs" in every
        assert "scripts/pr-test-scope.mjs" in every
        assert not any(f.startswith("scripts/gen-") for f in every)
        assert not any(f.endswith((".test.ts", ".test.tsx")) for f in every)
        shards = [stryker_scope.shard_files(f"{k}/4") for k in range(1, 5)]
        assert sorted(f for s in shards for f in s) == every
        with pytest.raises(ValueError):
            stryker_scope.shard_files("0/4")

    def test_report_path_matches_the_config(self):
        config = json.loads((REPO / "frontend" / "stryker.config.json").read_text())
        assert stryker_scope.REPORT.as_posix() == config["jsonReporter"]["fileName"]

    def test_chunks_are_stable_when_a_file_is_added(self):
        assert stryker_scope.chunk_of("src/lib/a.ts") == stryker_scope.chunk_of("src/lib/a.ts")
        assert 0 <= stryker_scope.chunk_of("src/lib/a.ts") < stryker_scope.CHUNKS

    def test_one_shard_chunks_by_the_plain_path_hash(self):
        # With one shard the chunk is crc32(path) % CHUNKS, so the single-shard
        # tests and any state built that way keep their meaning.
        for path in ("src/lib/a.ts", "src/features/x/Y.tsx", "scripts/merge-lcov.mjs"):
            crc = zlib.crc32(path.encode("utf-8"))
            assert stryker_scope.chunk_of(path, 16) == crc % 16
            assert stryker_scope.chunk_of(path, 16, shards=1) == crc % 16
            assert stryker_scope.shard_of(path, 1, 16) == 1

    def test_a_global_chunk_belongs_to_one_shard_and_one_chunk(self):
        # crc32("src/lib/a.ts") % (8 * 16) is the global chunk g; it is chunk
        # g // 8 of shard g % 8 + 1.
        path = "src/lib/a.ts"
        g = zlib.crc32(path.encode("utf-8")) % 128
        assert stryker_scope.shard_of(path, 8, 16) == g % 8 + 1
        assert stryker_scope.chunk_of(path, 16, shards=8) == g // 8
        assert 0 <= stryker_scope.chunk_of(path, 16, shards=8) < 16

    def test_shard_strings_are_validated(self):
        assert stryker_scope.parse_shard("3/8") == (3, 8)
        for bad in ("0/8", "9/8", "1/0"):
            with pytest.raises(ValueError, match="1 <= K <= N"):
                stryker_scope.parse_shard(bad)

    def test_globs(self):
        regex = stryker_scope.glob_to_regex("src/**/*.{ts,tsx}")
        assert regex.match("src/a.ts") and regex.match("src/x/y/b.tsx")
        assert not regex.match("src/a.js") and not regex.match("lib/a.ts")


# ── shadow_root ──────────────────────────────────────────────────────────────


class TestShadowRoot:
    def test_build_mirrors_the_repo_one_level_down(self, suite_repo):
        mutants = shadow_root.build("backend", suite_repo)
        shadow = suite_repo / ".mutation" / "backend"
        assert mutants == shadow / "backend" and mutants.is_dir() and not mutants.is_symlink()
        assert (shadow / "VERSION").read_text() == "1.0.0\n"
        assert (shadow / "frontend").is_symlink()
        assert not (shadow / ".git").exists()  # git inside the mirror must not see a work tree
        assert (mutants / "alembic").is_symlink()
        # what mutmut copies itself must never be a link into the real tree
        for owned in ("app", "tests", "pyproject.toml"):
            assert not (mutants / owned).exists()
        link = suite_repo / "backend" / "mutants"
        assert link.is_symlink() and link.resolve() == mutants.resolve()
        # the same relative climb reaches the same repository entry
        assert (mutants / "x" / "y").parents[2] == shadow

    def test_build_is_idempotent_and_clean_removes_it(self, suite_repo):
        shadow_root.build("backend", suite_repo)
        shadow_root.build("backend", suite_repo)
        shadow_root.clean("backend", suite_repo)
        assert not (suite_repo / ".mutation").exists()
        assert not (suite_repo / "backend" / "mutants").exists()

    def test_a_leftover_real_mutants_dir_is_refused(self, suite_repo):
        (suite_repo / "backend" / "mutants").mkdir()
        with pytest.raises(SystemExit):
            shadow_root.build("backend", suite_repo)

    @pytest.fixture
    def data_copy(self, suite_repo):
        """A data file in ``app/`` and the older copy a restored cache holds."""
        real = suite_repo / "backend" / "app" / "locales" / "en.json"
        real.parent.mkdir()
        real.write_text('{"title": "new", "paused_text": "added"}')
        os.utime(real, (2_000_000_000, 2_000_000_000))
        copy = shadow_root.build("backend", suite_repo) / "app" / "locales" / "en.json"
        copy.parent.mkdir(parents=True)
        copy.write_text('{"title": "old"}')
        return real, copy

    @staticmethod
    def _tree(root):
        """Every path under ``root`` with what a rewrite would change."""
        return {
            path: (path.lstat().st_ino, path.lstat().st_mtime_ns)
            for path in root.rglob("*")
            if not path.is_dir()
        }

    def test_a_stale_data_file_is_replaced_by_the_real_one(self, suite_repo, data_copy):
        real, copy = data_copy
        shadow_root.build("backend", suite_repo)
        assert copy.read_bytes() == real.read_bytes()
        assert "paused_text" in json.loads(copy.read_text())
        assert copy.stat().st_mtime_ns == real.stat().st_mtime_ns
        assert not copy.is_symlink()

    def test_every_source_path_of_the_other_suite_is_refreshed(self, tmp_path):
        suite = tmp_path / "mcp-server"
        for source in ("one", "src/two"):
            (suite / source).mkdir(parents=True)
            (suite / source / "en.json").write_text("new")
        (suite / "pyproject.toml").write_text('[tool.mutmut]\nsource_paths = ["one", "src/two"]\n')
        mutants = shadow_root.build("mcp-server", tmp_path)
        for source in ("one", "src/two"):
            (mutants / source).mkdir(parents=True)
            (mutants / source / "en.json").write_text("old")
        shadow_root.build("mcp-server", tmp_path)
        for source in ("one", "src/two"):
            assert (mutants / source / "en.json").read_text() == "new"

    def test_an_up_to_date_data_file_is_not_rewritten(self, suite_repo, data_copy):
        real, copy = data_copy
        copy.write_bytes(real.read_bytes())
        os.utime(copy, (1_000_000_000, 1_000_000_000))
        shadow_root.build("backend", suite_repo)
        assert copy.stat().st_mtime == 1_000_000_000

    def test_a_second_build_changes_nothing(self, suite_repo, data_copy):
        shadow_root.build("backend", suite_repo)
        before = self._tree(suite_repo)
        shadow_root.build("backend", suite_repo)
        assert self._tree(suite_repo) == before

    def test_a_mutated_module_is_left_alone(self, suite_repo, data_copy):
        module = data_copy[1].parents[1] / "x.py"
        module.write_text("# mutmut's output\n")
        shadow_root.build("backend", suite_repo)
        assert module.read_text() == "# mutmut's output\n"

    def test_files_only_mutmut_has_are_left_alone(self, suite_repo, data_copy):
        meta = data_copy[1].parents[1] / "x.py.meta"
        gone = data_copy[1].with_name("removed.json")
        meta.write_text("verdicts")
        gone.write_text("its source is gone")
        shadow_root.build("backend", suite_repo)
        assert meta.read_text() == "verdicts"
        assert gone.read_text() == "its source is gone"

    def test_bytecode_is_left_alone(self, suite_repo, data_copy):
        app, copied = suite_repo / "backend" / "app", data_copy[1].parents[1]
        names = ("__pycache__/x.cpython-312.pyc", "__pycache__/note.txt", "legacy.pyc")
        for root, text in ((app, "real"), (copied, "copy")):
            (root / "__pycache__").mkdir()
            for name in names:
                (root / name).write_text(text)
        shadow_root.build("backend", suite_repo)
        assert [(copied / name).read_text() for name in names] == ["copy"] * 3

    def test_a_data_file_mutmut_has_not_copied_yet_is_not_created(self, suite_repo, data_copy):
        real, copy = data_copy
        real.with_name("da.json").write_text("{}")
        shadow_root.build("backend", suite_repo)
        assert [path.name for path in copy.parent.iterdir()] == ["en.json"]

    def test_no_copy_is_made_before_mutmut_has_run(self, suite_repo):
        (suite_repo / "backend" / "app" / "en.json").write_text("{}")
        assert not (shadow_root.build("backend", suite_repo) / "app").exists()

    @pytest.mark.parametrize("linked", ["app", "app/locales", "app/locales/en.json"])
    def test_nothing_is_written_through_a_link(self, suite_repo, data_copy, linked):
        """Another tree's file stays as it is, whichever part of the path is a link."""
        real, copy = data_copy
        mutants = copy.parents[2]
        elsewhere = suite_repo / "frontend" / "elsewhere"
        (mutants / linked).rename(elsewhere)
        (mutants / linked).symlink_to(elsewhere)
        shadow_root.build("backend", suite_repo)
        assert (mutants / linked).is_symlink()
        assert copy.read_text() == '{"title": "old"}'

    def test_the_real_suites_declare_what_mutmut_owns(self):
        for suite, source in (("backend", "app"), ("mcp-server", "turbo_ea_mcp")):
            config = tomllib.loads((REPO / suite / "pyproject.toml").read_text())
            assert config["tool"]["mutmut"]["source_paths"] == [source]
            assert source in shadow_root.mutmut_owned(REPO / suite)


# ── harness: the tests that failed on unmutated code ────────────────────────

STRYKER_FAILED_BLOCK = (
    "\x1b[32m21:14:02 (1234) INFO DryRunExecutor\x1b[39m Starting initial test run "
    '(vitest test runner with "perTest" coverage analysis). This may take a while.\n'
    "\x1b[91m21:14:03 (1234) ERROR DryRunExecutor\x1b[39m One or more tests failed in the "
    "initial test run:\n"
    "\tPpmProjectDetail switching initiatives mounts a fresh cost tab\n"
    "\t\texpected 1 to be 2\n"
    "\tCardDetail shows a plain subtype label\n"
    "\t\tUnable to find an element with the text: Business Application.\n"
    "Ignored nodes: comments, script, style\n"
    "<body>\n"
    "\x1b[91m21:14:03 (1234) ERROR Stryker\x1b[39m There were failed tests in the initial "
    "test run.\n"
    "ConfigError: There were failed tests in the initial test run.\n"
)


class TestHarness:
    def test_a_stryker_block_yields_one_entry_per_test(self):
        found = harness.stryker_dry_run_failures(STRYKER_FAILED_BLOCK)
        assert found == [
            {
                "kind": "test",
                "test": "PpmProjectDetail switching initiatives mounts a fresh cost tab",
                "message": "expected 1 to be 2",
            },
            {
                "kind": "test",
                "test": "CardDetail shows a plain subtype label",
                # the message's own extra lines carry no tab and still belong to it
                "message": "Unable to find an element with the text: Business Application.\n"
                "Ignored nodes: comments, script, style\n<body>",
            },
        ]

    def test_the_other_initial_run_outcomes(self):
        errored = (
            "21:14:03 (1) ERROR DryRunExecutor One or more tests resulted in an error:\n"
            "\tTest runner crashed. Tried twice to restart it without any luck.\n"
            "21:14:03 (1) ERROR Stryker Unexpected error occurred while running Stryker\n"
        )
        assert harness.stryker_dry_run_failures(errored) == [
            {
                "kind": "error",
                "test": "",
                "message": "Test runner crashed. Tried twice to restart it without any luck.",
            }
        ]
        timed_out = "21:14:03 (1) ERROR DryRunExecutor Initial test run timed out!\n"
        assert harness.stryker_dry_run_failures(timed_out) == [
            {"kind": "timeout", "test": "", "message": harness.TIMED_OUT}
        ]
        assert harness.stryker_dry_run_failures("21:14:03 (1) INFO Stryker Done in 3 s\n") == []
        assert harness.stryker_dry_run_failures("") == []

    def test_pytest_summary_lines(self):
        output = (
            "tests/test_a.py::test_x FAILED\n"
            "PASSED tests/test_d.py::test_ok\n"
            "\x1b[31mFAILED\x1b[0m tests/test_a.py::test_x - AssertionError: 1 != 2\n"
            "ERROR tests/test_b.py - ImportError: no module\n"
            "FAILED tests/test_c.py::test_p[a b - c]\n"
            "FAILED tests/test_a.py::test_x - AssertionError: 1 != 2\n"
            "1 failed in 0.1s\n"
        )
        assert harness.pytest_failures(output) == [
            {
                "kind": "test",
                "test": "tests/test_a.py::test_x",
                "message": "AssertionError: 1 != 2",
            },
            {"kind": "error", "test": "tests/test_b.py", "message": "ImportError: no module"},
            {"kind": "test", "test": "tests/test_c.py::test_p[a b - c]", "message": ""},
        ]

    def test_an_annotation_is_one_escaped_line(self, capsys):
        e = harness.entry("frontend", "3/8", 7, "test", "Page renders", "line one\nline %two\r")
        harness.annotate(e, "Stryker's initial test run")
        lines = capsys.readouterr().out.splitlines()
        assert lines == [
            "::error::frontend shard 3/8 chunk 7: failed on unmutated code in Stryker's "
            "initial test run: Page renders — line one"
        ]
        e = harness.entry("backend", None, None, "error", "", "mutmut exited 1 %")
        harness.annotate(e, "mutmut's clean test")
        assert capsys.readouterr().out == (
            "::error::backend: failed on unmutated code in mutmut's clean test: "
            "(initial test run error) — mutmut exited 1 %25\n"
        )

    def test_entry_refuses_an_unknown_kind(self):
        with pytest.raises(ValueError):
            harness.entry("frontend", "1/1", 0, "flaky", "t", "m")

    def test_append_extends_the_file_both_halves_write(self, tmp_path):
        path = tmp_path / "h.json"
        harness.append(path, [])
        assert not path.exists()
        first = harness.entry("frontend", "1/8", 2, "test", "t", "m", ["src/a.ts"])
        harness.append(path, [first])
        harness.append(path, [harness.entry("frontend", "1/8", 2, "test", "t", "m again")])
        entries = json.loads(path.read_text())
        assert [e["message"] for e in entries] == ["m", "m again"]
        assert entries[0]["files"] == ["src/a.ts"]

    def test_render_counts_repeats_and_names_the_reproduction(self):
        assert harness.render([]) == []
        entries = [
            harness.entry(
                "frontend", "3/8", 7, "test", "Page | renders", "expected 1\nto be 2", ["src/p.ts"]
            ),
            harness.entry(
                "frontend", "3/8", 7, "test", "Page | renders", "expected 1 to be 2", ["src/p.ts"]
            ),
            harness.entry(
                "backend", "5/6", None, "test", "tests/test_a.py::test_x", "AssertionError"
            ),
            harness.entry("backend", "5/6", None, "error", "", "mutmut exited 1"),
        ]
        text = "\n".join(harness.render(entries))
        assert text.startswith("## Tests that failed on unmutated code under the harness")
        assert "3 test(s) failed" in text
        assert "| backend | 5/6 | – | `(initial test run error)` | mutmut exited 1 | 1× |" in text
        assert "| backend | 5/6 | – | `tests/test_a.py::test_x` | AssertionError | 1× |" in text
        assert (
            "| frontend | 3/8 | 7 | `Page \\| renders` | expected 1 "
            "(reproduce: `make mutation-frontend FILE=src/p.ts`) | 2× |"
        ) in text
        assert "Fix the race the same day" in text

    def test_render_says_a_rerun_retests_the_same_commit(self):
        """Nightly run 68 failed on a test fixed on main an hour later, and its
        re-run failed the same way: a re-run re-tests the run's own commit."""
        entries = [harness.entry("frontend", "3/8", 7, "test", "Page renders", "boom")]
        sha = "5ad9c27f00ba4e4c1d0b9d0e2f1a3b4c5d6e7f80"
        text = "\n".join(harness.render(entries, sha=sha, repo_url="https://github.com/o/r/"))
        note = (
            "This run tested commit `5ad9c27` ([what `main` has gained since]"
            "(https://github.com/o/r/compare/5ad9c27f00ba4e4c1d0b9d0e2f1a3b4c5d6e7f80...main))."
            " A re-run re-tests that same "
            "commit, so when the fix is already on `main`, start a new run of this workflow "
            "on `main` instead."
        )
        assert note in text
        # under the table, after its last row
        assert text.index("| frontend | 3/8 | 7 |") < text.index(note)
        # without the commit, or without the address, nothing is guessed
        for kwargs in ({}, {"sha": sha}, {"repo_url": "https://github.com/o/r"}):
            assert "re-run" not in "\n".join(harness.render(entries, **kwargs))
        # nothing failed: no section, so no note either
        assert harness.render([], sha=sha, repo_url="https://github.com/o/r") == []

    def test_report_passes_the_commit_to_the_section(self, tmp_path, capsys):
        d = tmp_path / "harness"
        d.mkdir()
        harness.append(
            d / "mutation-harness-frontend-1.json",
            [harness.entry("frontend", "1/8", 0, "test", "Page renders", "boom")],
        )
        out = tmp_path / "harness.md"
        args = ["report", "--dir", str(d), "--output", str(out), "--sha", "abcdef0123456789"]
        assert harness.main([*args, "--repo-url", "https://github.com/o/r"]) == 0
        assert "/compare/abcdef0123456789...main" in out.read_text()
        assert "/compare/abcdef0...main" not in out.read_text()
        assert "commit `abcdef0`" in capsys.readouterr().out

    def test_report_writes_the_output_only_when_something_failed(self, tmp_path, capsys):
        d = tmp_path / "harness"
        summary, out = tmp_path / "summary.md", tmp_path / "harness.md"
        assert (
            harness.main(
                ["report", "--dir", str(d), "--summary", str(summary), "--output", str(out)]
            )
            == 0
        )
        assert not out.exists() and not summary.exists()
        assert "No test failed on unmutated code" in capsys.readouterr().out
        d.mkdir()
        harness.append(
            d / "mutation-harness-frontend-3.json",
            [harness.entry("frontend", "3/8", 7, "test", "Page renders", "expected 1 to be 2")],
        )
        harness.append(
            d / "mutation-harness-backend-5.json",
            [harness.entry("backend", "5/6", None, "test", "tests/test_a.py::test_x", "boom")],
        )
        assert (
            harness.main(
                ["report", "--dir", str(d), "--summary", str(summary), "--output", str(out)]
            )
            == 0
        )
        printed = capsys.readouterr().out
        assert "::warning::2 test failure(s) on unmutated code under the harness" in printed
        assert out.read_text() == summary.read_text()
        assert (
            "`Page renders`" in out.read_text() and "`tests/test_a.py::test_x`" in out.read_text()
        )
        (d / "mutation-harness-mcp-1.json").write_text("not json")
        assert harness.main(["report", "--dir", str(d)]) == 2
        (d / "mutation-harness-mcp-1.json").write_text('[{"kind": "flaky", "test": "t"}]')
        assert harness.main(["report", "--dir", str(d)]) == 2


# ── stryker nightly: resumable chunks ───────────────────────────────────────

FAKE_STRYKER = """
import json, pathlib, sys, time
args = sys.argv[1:]
files = args[args.index("--mutate") + 1].split(",")
if any("partial" in f for f in files):
    # what Stryker does when stopped mid-run: save what it has tested so far
    # to the incremental file, which the next run of the chunk resumes from
    inc = pathlib.Path(args[args.index("--incrementalFile") + 1])
    saved = json.loads(inc.read_text()) if inc.exists() else {"files": {}}
    entry = saved["files"].setdefault(files[0], {"source": "x\\n", "mutants": []})
    entry["mutants"].append({"id": str(len(entry["mutants"])), "status": "Killed"})
    inc.write_text(json.dumps(saved))
    time.sleep(60)
if any("slow" in f for f in files):
    time.sleep(60)
if any("broken" in f for f in files):
    # Stryker 10's initial-run failure, coloured prefix and all
    print("\\x1b[91m21:14:03 (1234) ERROR DryRunExecutor\\x1b[39m One or more tests failed"
          " in the initial test run:")
    print("\\tPage renders the thing")
    print("\\t\\texpected 1 to be 2")
    print("\\x1b[91m21:14:03 (1234) ERROR Stryker\\x1b[39m There were failed tests in the"
          " initial test run.")
    sys.exit(1)
if any("crash" in f for f in files):
    print("Error: ENOENT")
    sys.exit(1)
# Stryker lists a file only when it holds a mutant, so an "empty" one (a
# type-only module, a re-export barrel) is left out of the report entirely
report = {"files": {f: {"source": "x\\n", "mutants": [
    {"id": "1", "mutatorName": "M", "replacement": "y", "status": "Killed",
     "location": {"start": {"line": 1, "column": 1}, "end": {"line": 1, "column": 2}}}
]} for f in files if "empty" not in f}}
out = pathlib.Path("reports/mutation/mutation.json")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(report))
pathlib.Path(args[args.index("--incrementalFile") + 1]).write_text("{}")
"""


@pytest.fixture
def frontend_repo(tmp_path, monkeypatch):
    fe = tmp_path / "frontend"
    (fe / "src").mkdir(parents=True)
    for name in ("a", "b", "c", "d"):
        (fe / "src" / f"{name}.ts").write_text("export const x = 1;\n")
    (fe / "src" / "a.test.ts").write_text("test\n")
    config = fe / "stryker.config.json"
    config.write_text(json.dumps({"mutate": ["src/**/*.ts", "!src/**/*.test.ts"]}))
    fake = tmp_path / "fake_stryker.py"
    fake.write_text(FAKE_STRYKER)
    monkeypatch.setattr(stryker_scope, "STRYKER", [sys.executable, str(fake)])
    monkeypatch.setattr(stryker_scope, "CHUNKS", 2)
    return fe, config


class TestStrykerStableDeal:
    """A file keeps its shard and chunk whatever happens to other files.

    The size-balanced deal this replaced moved most frontend files to another
    shard every night, where each was scored from whatever old report that
    shard's cache held (436 of 528 files moved between two nightly runs).
    """

    @staticmethod
    def _deal(fe, config, shards=4):
        return {
            rel: (k, stryker_scope.chunk_of(rel, shards=shards))
            for k in range(1, shards + 1)
            for rel in stryker_scope.shard_files(f"{k}/{shards}", fe, config)
        }

    def test_growing_one_file_and_adding_another_moves_no_file(self, frontend_repo):
        fe, config = frontend_repo
        for name in ("e", "f", "g", "h", "i", "j"):
            (fe / "src" / f"{name}.ts").write_text("export const x = 1;\n")
        before = self._deal(fe, config)
        (fe / "src" / "a.ts").write_text("export const x = 1;\n" * 500)
        (fe / "src" / "new.ts").write_text("export const y = 2;\n")
        after = self._deal(fe, config)
        assert {rel: after[rel] for rel in before} == before
        assert after["src/new.ts"] == (
            stryker_scope.shard_of("src/new.ts", 4),
            stryker_scope.chunk_of("src/new.ts", shards=4),
        )

    def test_shards_partition_the_files(self, frontend_repo):
        fe, config = frontend_repo
        for name in ("e", "f", "g", "h"):
            (fe / "src" / f"{name}.ts").write_text("export const x = 1;\n")
        dealt = [stryker_scope.shard_files(f"{k}/3", fe, config) for k in (1, 2, 3)]
        every = stryker_scope.mutable_files(fe, config)
        assert sorted(f for files in dealt for f in files) == every
        for k, files in enumerate(dealt, start=1):
            assert all(stryker_scope.shard_of(f, 3) == k for f in files)

    def test_shard_chunks_groups_a_shard_by_chunk(self, frontend_repo):
        fe, config = frontend_repo
        groups = stryker_scope.shard_chunks("1/1", fe, config)
        assert sorted(f for files in groups.values() for f in files) == [
            f"src/{n}.ts" for n in ("a", "b", "c", "d")
        ]
        for chunk, files in groups.items():
            assert all(stryker_scope.chunk_of(f) == chunk for f in files)


class TestStrykerNightly:
    def test_a_chunk_report_speaks_only_for_its_own_files(self, frontend_repo, tmp_path):
        # Stryker's incremental mode copies the old mutants of a file that left
        # the run into the new report. Such an entry must not score the file:
        # here src/a.ts is "carried" into the report of a chunk that does not
        # hold it, with a verdict its own chunk never produced.
        fe, config = frontend_repo
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        own = stryker_scope.chunk_of("src/a.ts")
        other = 1 - own
        report_path = state / f"chunk-1-{other}.mutation.json"
        report = json.loads(report_path.read_text())
        report["files"]["src/a.ts"] = {
            "source": "x\n",
            "mutants": [
                {
                    "id": "src/a.ts@1:1-1:2\nM: y",
                    "mutatorName": "M",
                    "replacement": "y",
                    "status": "NoCoverage",
                    "location": {
                        "start": {"line": 1, "column": 1},
                        "end": {"line": 1, "column": 2},
                    },
                }
            ],
        }
        report_path.write_text(json.dumps(report))
        # make the carrying report the newest, so only the filter can stop it
        os.utime(report_path, (time.time() + 60, time.time() + 60))
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        a = [r for r in records if r["file"] == "frontend/src/a.ts"]
        assert [(r["status"], r["raw_status"]) for r in a] == [("killed", "Killed")]

    def test_a_file_only_a_foreign_chunk_reports_is_pending(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        state = tmp_path / "state"
        own = stryker_scope.chunk_of("src/a.ts")
        other = 1 - own
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        (state / f"chunk-1-{own}.mutation.json").unlink()
        report_path = state / f"chunk-1-{other}.mutation.json"
        report = json.loads(report_path.read_text())
        report["files"]["src/a.ts"] = {"source": "x\n", "mutants": []}
        report_path.write_text(json.dumps(report))
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        a = [r for r in records if r["file"] == "frontend/src/a.ts"]
        assert [(r["status"], r["raw_status"]) for r in a] == [
            ("pending", "not measured yet (whole file)")
        ]

    def test_every_chunk_runs_and_collect_merges_them(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        assert len(list(state.glob("chunk-1-*.mutation.json"))) == 2
        assert len(list(state.glob("chunk-1-*.incremental.json"))) == 2
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        assert sorted(r["file"] for r in records) == [
            f"frontend/src/{n}.ts" for n in ("a", "b", "c", "d")
        ]
        assert {r["status"] for r in records} == {"killed"}

    def test_a_file_with_nothing_to_mutate_is_not_pending(self, frontend_repo, tmp_path):
        # Stryker never names such a file in a report, so once its chunk has run
        # over the current tree a placeholder would keep the baseline from ever
        # reading complete (six type-only modules and barrels did, in run 33).
        fe, config = frontend_repo
        (fe / "src" / "empty.ts").write_text("export type T = string;\n")
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        assert sorted(r["file"] for r in records) == [
            f"frontend/src/{n}.ts" for n in ("a", "b", "c", "d")
        ]
        assert {r["status"] for r in records} == {"killed"}

    def test_a_file_with_nothing_to_mutate_waits_for_its_chunk(self, frontend_repo, tmp_path):
        # no record of which tree the chunk ran over (a cache from before the
        # digest, or a report copied by hand): nothing vouches for the file
        fe, config = frontend_repo
        (fe / "src" / "empty.ts").write_text("export type T = string;\n")
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        (state / f"chunk-1-{stryker_scope.chunk_of('src/empty.ts')}.inputs").unlink()
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        empty = [r for r in records if r["file"] == "frontend/src/empty.ts"]
        assert [(r["status"], r["raw_status"]) for r in empty] == [
            ("pending", "not measured yet (whole file)")
        ]

    def test_a_new_file_in_a_chunk_measured_on_an_older_tree_is_pending(
        self, frontend_repo, tmp_path
    ):
        # the chunk's report predates the file, so its absence from that report
        # says nothing about it: it waits for the chunk's next run
        fe, config = frontend_repo
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        (fe / "src" / "empty.ts").write_text("export type T = string;\n")
        assert (state / f"chunk-1-{stryker_scope.chunk_of('src/empty.ts')}.mutation.json").exists()
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        empty = [r for r in records if r["file"] == "frontend/src/empty.ts"]
        assert [(r["status"], r["raw_status"]) for r in empty] == [
            ("pending", "not measured yet (whole file)")
        ]
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        assert "frontend/src/empty.ts" not in {r["file"] for r in records}

    def test_files_no_chunk_has_measured_are_pending(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config, max_chunks=1) == 0
        records = stryker_scope.collect_state(state, "1/1", fe, config)
        statuses = {r["status"] for r in records}
        assert statuses == {"killed", "pending"}
        assert len(records) == 4

    def test_the_oldest_chunk_runs_first(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        state = tmp_path / "state"
        stryker_scope.nightly("1/1", 30, state, fe, config, max_chunks=1)
        first = {p.name for p in state.glob("*.mutation.json")}
        stryker_scope.nightly("1/1", 30, state, fe, config, max_chunks=1)
        assert len({p.name for p in state.glob("*.mutation.json")} - first) == 1

    def test_a_failing_chunk_fails_the_run_and_keeps_going(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        (fe / "src" / "broken.ts").write_text("x\n")
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 1
        assert list(state.glob("*.mutation.json"))  # the other chunk still landed

    def test_a_failing_chunk_names_the_test_its_initial_run_failed_on(
        self, frontend_repo, tmp_path, capsys
    ):
        """The name used to sit thousands of lines deep in Stryker's output."""
        fe, config = frontend_repo
        (fe / "src" / "broken.ts").write_text("x\n")
        state = tmp_path / "state"
        out = tmp_path / "harness.json"
        assert stryker_scope.nightly("1/1", 30, state, fe, config, harness_path=out) == 1
        printed = capsys.readouterr().out
        chunk = stryker_scope.chunk_of("src/broken.ts", 2)
        size = len(
            [
                f
                for f in stryker_scope.shard_files("1/1", fe, config)
                if stryker_scope.chunk_of(f, 2) == chunk
            ]
        )
        assert (
            f"chunk {chunk} ({size} files): failed — initial test run: Page renders the thing"
            in (printed)
        )
        assert (
            "::error::frontend shard 1/1 chunk "
            f"{chunk}: failed on unmutated code in Stryker's initial test run: "
            "Page renders the thing — expected 1 to be 2"
        ) in printed
        [entry] = json.loads(out.read_text())
        assert entry["suite"] == "frontend" and entry["shard"] == "1/1"
        assert entry["chunk"] == chunk and entry["kind"] == "test"
        assert entry["test"] == "Page renders the thing"
        assert entry["message"] == "expected 1 to be 2"
        assert "src/broken.ts" in entry["files"] and len(entry["files"]) == size
        assert entry["at"].endswith("Z")

    def test_a_chunk_stryker_itself_failed_is_still_named(self, frontend_repo, tmp_path, capsys):
        fe, config = frontend_repo
        (fe / "src" / "crash.ts").write_text("x\n")
        state = tmp_path / "state"
        out = tmp_path / "harness.json"
        assert stryker_scope.nightly("1/1", 30, state, fe, config, harness_path=out) == 1
        chunk = stryker_scope.chunk_of("src/crash.ts", 2)
        size = len(
            [
                f
                for f in stryker_scope.shard_files("1/1", fe, config)
                if stryker_scope.chunk_of(f, 2) == chunk
            ]
        )
        assert f"chunk {chunk} ({size} files): failed\n" in capsys.readouterr().out
        [entry] = json.loads(out.read_text())
        assert entry["kind"] == "unknown" and entry["test"] == ""
        assert "see the step log" in entry["message"]

    def test_a_good_chunk_writes_no_harness_file(self, frontend_repo, tmp_path):
        fe, config = frontend_repo
        out = tmp_path / "harness.json"
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config, harness_path=out) == 0
        assert not out.exists()

    def test_the_budget_stops_a_chunk_and_keeps_its_previous_report(
        self, frontend_repo, tmp_path, monkeypatch, capsys
    ):
        fe, config = frontend_repo
        for name in ("a", "b", "c", "d"):
            (fe / "src" / f"{name}.ts").unlink()
        (fe / "src" / "slow.ts").write_text("x\n")
        monkeypatch.setattr(stryker_scope, "CHUNKS", 1)
        monkeypatch.setattr(stryker_scope, "MIN_CHUNK_SECONDS", 0)
        state = tmp_path / "state"
        state.mkdir()
        previous = state / "chunk-1-0.mutation.json"
        previous.write_text('{"files": {}}')
        started = time.monotonic()
        assert stryker_scope.nightly("1/1", 0.02, state, fe, config) == 0
        assert time.monotonic() - started < 30  # stopped, not waited out
        assert previous.read_text() == '{"files": {}}'
        # it had the whole budget and measured nothing it can keep: say so
        assert "cannot finish within one budget: it measured nothing new" in capsys.readouterr().out
        # and it is not marked as measured from today's inputs
        assert not (state / "chunk-1-0.inputs").exists()

    def test_a_chunk_cut_after_saving_progress_resumes_without_a_warning(
        self, frontend_repo, tmp_path, monkeypatch, capsys
    ):
        # Nightly run 31 warned "raise CHUNKS" for a chunk that had reached 90%:
        # Stryker saves a partial incremental report when stopped, and the next
        # half resumed it. Raising CHUNKS re-deals every file and throws that
        # progress away, so a chunk that grows is not one to warn about.
        fe, config = frontend_repo
        for name in ("a", "b", "c", "d"):
            (fe / "src" / f"{name}.ts").unlink()
        (fe / "src" / "partial.ts").write_text("x\n")
        monkeypatch.setattr(stryker_scope, "CHUNKS", 1)
        monkeypatch.setattr(stryker_scope, "MIN_CHUNK_SECONDS", 0)
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 0.02, state, fe, config) == 0
        out = capsys.readouterr().out
        assert "1 mutant(s) measured so far, 1 in this run; the next run resumes" in out
        assert "cannot finish" not in out
        assert stryker_scope.nightly("1/1", 0.02, state, fe, config) == 0
        out = capsys.readouterr().out
        assert "2 mutant(s) measured so far, 1 in this run" in out
        assert "cannot finish" not in out
        # still unfinished, so never marked as measured from these inputs
        assert not (state / "chunk-1-0.inputs").exists()
        assert not (state / "chunk-1-0.mutation.json").exists()

    def test_a_cut_chunk_that_saved_nothing_new_still_warns(
        self, frontend_repo, tmp_path, monkeypatch, capsys
    ):
        # A partial report that only repeats what the last run kept is not
        # progress: the chunk would be cut at the same point every night.
        fe, config = frontend_repo
        for name in ("a", "b", "c", "d"):
            (fe / "src" / f"{name}.ts").unlink()
        (fe / "src" / "slow.ts").write_text("x\n")
        monkeypatch.setattr(stryker_scope, "CHUNKS", 1)
        monkeypatch.setattr(stryker_scope, "MIN_CHUNK_SECONDS", 0)
        state = tmp_path / "state"
        state.mkdir()
        kept = {"files": {"src/slow.ts": {"mutants": [{"id": "1", "status": "Killed"}]}}}
        (state / "chunk-1-0.incremental.json").write_text(json.dumps(kept))
        assert stryker_scope.nightly("1/1", 0.02, state, fe, config) == 0
        out = capsys.readouterr().out
        assert "cannot finish within one budget: it measured nothing new" in out
        assert "measured so far" not in out

    def test_a_chunk_cut_late_in_the_budget_does_not_warn(
        self, frontend_repo, tmp_path, monkeypatch, capsys
    ):
        # It started with little of the budget left; that says nothing about
        # whether it fits in a whole one.
        fe, config = frontend_repo
        for name in ("a", "b", "c", "d"):
            (fe / "src" / f"{name}.ts").unlink()
        (fe / "src" / "slow.ts").write_text("x\n")
        monkeypatch.setattr(stryker_scope, "CHUNKS", 1)
        monkeypatch.setattr(stryker_scope, "MIN_CHUNK_SECONDS", 0)
        ticks = iter([0.0, 0.2 * 60])  # the deadline is set, then 20% of a minute passed

        def clock():
            return next(ticks, time.monotonic())

        assert stryker_scope.nightly("1/1", 0.2, tmp_path / "state", fe, config, clock=clock) == 0
        out = capsys.readouterr().out
        assert "Budget spent mid-chunk" in out
        assert "cannot finish" not in out


class TestStrykerResultsIn:
    def test_counts_the_mutants_with_a_verdict(self, tmp_path):
        path = tmp_path / "inc.json"
        path.write_text(
            json.dumps(
                {
                    "files": {
                        "a.ts": {
                            "mutants": [
                                {"status": "Killed"},
                                {"status": "Survived"},
                                {"status": "Pending"},
                                {"id": "no status"},
                            ]
                        },
                        "b.ts": {"mutants": [{"status": "NoCoverage"}]},
                        "c.ts": {},
                    },
                    "testFiles": {"a.test.ts": {"tests": [{"status": "Killed"}]}},
                }
            )
        )
        assert stryker_scope._results_in(path) == 3

    @pytest.mark.parametrize(
        "content",
        [None, "", "not json", "[]", '{"files": []}', '{"files": {"a.ts": []}}'],
        ids=["missing", "empty", "garbage", "list", "files-list", "entry-list"],
    )
    def test_anything_unreadable_holds_nothing(self, tmp_path, content):
        path = tmp_path / "inc.json"
        if content is not None:
            path.write_text(content)
        assert stryker_scope._results_in(path) == 0


class TestStrykerNightlySkipsUnchangedChunks:
    """Stryker pays a full dry run per chunk even when every result is reused,
    so a chunk whose last report was made from the same inputs is skipped."""

    @staticmethod
    def calls(monkeypatch):
        seen = []
        real = stryker_scope._run_chunk

        def counting(files, *args):
            seen.append(sorted(files))
            return real(files, *args)

        monkeypatch.setattr(stryker_scope, "_run_chunk", counting)
        return seen

    def test_a_second_pass_over_the_same_inputs_runs_nothing(
        self, frontend_repo, tmp_path, monkeypatch, capsys
    ):
        fe, config = frontend_repo
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        reports = {p: p.read_text() for p in state.glob("*.mutation.json")}
        seen = self.calls(monkeypatch)
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 0
        assert seen == []
        assert {p: p.read_text() for p in state.glob("*.mutation.json")} == reports
        assert capsys.readouterr().out.count(": unchanged") == 2

    def test_any_change_under_src_reruns_every_chunk(self, frontend_repo, tmp_path, monkeypatch):
        fe, config = frontend_repo
        state = tmp_path / "state"
        stryker_scope.nightly("1/1", 30, state, fe, config)
        # a test file belongs to no chunk, yet it can change every verdict
        (fe / "src" / "a.test.ts").write_text("test, edited\n")
        seen = self.calls(monkeypatch)
        stryker_scope.nightly("1/1", 30, state, fe, config)
        assert sorted(f for chunk in seen for f in chunk) == [
            f"src/{n}.ts" for n in ("a", "b", "c", "d")
        ]

    def test_a_config_change_reruns_too(self, frontend_repo, tmp_path, monkeypatch):
        fe, config = frontend_repo
        state = tmp_path / "state"
        (fe / "package-lock.json").write_text("{}")
        stryker_scope.nightly("1/1", 30, state, fe, config)
        (fe / "package-lock.json").write_text('{"lockfileVersion": 3}')
        seen = self.calls(monkeypatch)
        stryker_scope.nightly("1/1", 30, state, fe, config)
        assert len(seen) == 2

    def test_a_failed_chunk_is_retried(self, frontend_repo, tmp_path, monkeypatch):
        fe, config = frontend_repo
        (fe / "src" / "broken.ts").write_text("x\n")
        state = tmp_path / "state"
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 1
        seen = self.calls(monkeypatch)
        assert stryker_scope.nightly("1/1", 30, state, fe, config) == 1
        assert len(seen) == 1 and "src/broken.ts" in seen[0]

    def test_a_chunk_with_a_report_but_no_recorded_inputs_reruns(
        self, frontend_repo, tmp_path, monkeypatch
    ):
        """A cache saved before the digest existed carries reports only."""
        fe, config = frontend_repo
        state = tmp_path / "state"
        stryker_scope.nightly("1/1", 30, state, fe, config)
        for recorded in state.glob("*.inputs"):
            recorded.unlink()
        seen = self.calls(monkeypatch)
        stryker_scope.nightly("1/1", 30, state, fe, config)
        assert len(seen) == 2

    def test_the_digest_covers_content_and_names_not_listing_order(self, frontend_repo):
        fe, _ = frontend_repo
        before = stryker_scope.inputs_digest(fe)
        assert stryker_scope.inputs_digest(fe) == before
        (fe / "src" / "b.ts").write_text("export const x = 2;\n")
        changed = stryker_scope.inputs_digest(fe)
        assert changed != before
        (fe / "src" / "b.ts").rename(fe / "src" / "e.ts")
        renamed = stryker_scope.inputs_digest(fe)
        assert renamed != changed
        (fe / "tsconfig.app.json").write_text("{}")
        configured = stryker_scope.inputs_digest(fe)
        assert configured != renamed
        # a file outside src/ and the listed configs is not an input
        (fe / "README.md").write_text("notes\n")
        assert stryker_scope.inputs_digest(fe) == configured


# ── nightly_state ────────────────────────────────────────────────────────────


def _gh(runs: list[str], kept: dict[str, Path], calls: list[list[str]]):
    """A runner standing in for ``gh``: ``runs`` newest first, ``kept`` the runs
    that still hold the artifact. ``tar`` really runs."""

    def run(cmd):
        cmd = list(cmd)
        calls.append(cmd)
        if cmd[:3] == ["gh", "run", "list"]:
            listed = json.dumps([{"databaseId": int(r)} for r in runs])
            return subprocess.CompletedProcess(cmd, 0, listed, "")
        if cmd[:3] == ["gh", "run", "download"]:
            if cmd[3] not in kept:
                return subprocess.CompletedProcess(cmd, 1, "", "no artifact matches")
            dest = Path(cmd[cmd.index("--dir") + 1])
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copy(kept[cmd[3]], dest / nightly_state.ARCHIVE)
            return subprocess.CompletedProcess(cmd, 0, "", "")
        return nightly_state._run(cmd)

    return run


def _state_dir(root: Path) -> Path:
    """A shard's state as mutmut leaves it: real files beside links into the repo."""
    (root / "backend" / "alembic").mkdir(parents=True)
    state = root / ".mutation" / "backend" / "backend"
    (state / "mutants").mkdir(parents=True)
    (state / "mutants" / "x.py.meta").write_text('{"exit_code_by_key": {"k": 1}}')
    (state / "alembic").symlink_to("../../../backend/alembic")
    return state


class TestNightlyState:
    def test_a_packed_state_comes_back_with_its_links_still_links(self, tmp_path):
        state = _state_dir(tmp_path / "before")
        archive = tmp_path / "nightly-state.tgz"
        assert nightly_state.pack(state, archive) is True
        into = _state_dir(tmp_path / "after").parent / "restored"
        calls: list[list[str]] = []
        run = _gh(["9", "8"], {"8": archive}, calls)
        assert nightly_state.restore("nightly-state-backend-1", into, run=run) == "8"
        assert (into / "mutants" / "x.py.meta").read_text() == '{"exit_code_by_key": {"k": 1}}'
        # an artifact would have brought the directory back as a stale copy
        assert (into / "alembic").is_symlink()
        assert os.readlink(into / "alembic") == "../../../backend/alembic"
        downloads = [c[3] for c in calls if c[:3] == ["gh", "run", "download"]]
        assert downloads == ["9", "8"]  # the newest first, past the one that kept nothing

    def test_it_stops_at_the_newest_run_that_kept_the_state(self, tmp_path):
        old, new = tmp_path / "old.tgz", tmp_path / "new.tgz"
        for archive, text in ((old, "old"), (new, "new")):
            src = tmp_path / f"src-{text}"
            src.mkdir()
            (src / "which").write_text(text)
            nightly_state.pack(src, archive)
        calls: list[list[str]] = []
        into = tmp_path / "into"
        run = _gh(["7", "6"], {"7": new, "6": old}, calls)
        assert nightly_state.restore("nightly-state-frontend-2", into, run=run) == "7"
        assert (into / "which").read_text() == "new"
        assert [c[3] for c in calls if c[:3] == ["gh", "run", "download"]] == ["7"]

    def test_nothing_restored_when_no_recent_run_kept_it(self, tmp_path):
        into = tmp_path / "into"
        calls: list[list[str]] = []
        assert (
            nightly_state.restore("nightly-state-mcp-1", into, run=_gh(["3", "2"], {}, calls))
            is None
        )
        assert not into.exists()
        assert len([c for c in calls if c[:3] == ["gh", "run", "download"]]) == 2

    def test_a_download_without_the_archive_is_passed_over(self, tmp_path):
        calls: list[list[str]] = []
        base = _gh(["5"], {}, calls)

        def run(cmd):
            if list(cmd)[:3] == ["gh", "run", "download"]:  # succeeds, but holds nothing
                calls.append(list(cmd))
                return subprocess.CompletedProcess(cmd, 0, "", "")
            return base(cmd)

        assert nightly_state.restore("nightly-state-backend-2", tmp_path / "into", run=run) is None

    def test_an_archive_that_will_not_unpack_falls_through_to_the_next_run(self, tmp_path, capsys):
        broken = tmp_path / "broken.tgz"
        broken.write_bytes(b"not a tarball")
        good_src = tmp_path / "good"
        good_src.mkdir()
        (good_src / "ok").write_text("1")
        good = tmp_path / "good.tgz"
        nightly_state.pack(good_src, good)
        calls: list[list[str]] = []
        into = tmp_path / "into"
        run = _gh(["4", "3"], {"4": broken, "3": good}, calls)
        assert nightly_state.restore("nightly-state-backend-3", into, run=run) == "3"
        assert (into / "ok").read_text() == "1"
        assert (
            "::warning::run 4's nightly-state-backend-3 would not unpack" in capsys.readouterr().out
        )

    def test_it_asks_for_mains_completed_nightlies_only(self):
        calls: list[list[str]] = []
        assert nightly_state.recent_runs(5, _gh(["2", "1"], {}, calls)) == ["2", "1"]
        listed = calls[0]
        # a pull request's smoke run uploads too, and must never be read back
        assert listed[listed.index("--branch") + 1] == "main"
        assert listed[listed.index("--workflow") + 1] == "mutation-nightly.yml"
        assert listed[listed.index("--status") + 1] == "completed"
        assert listed[listed.index("--limit") + 1] == "5"

    def test_a_listing_that_fails_restores_nothing_and_says_why(self, capsys):
        def run(cmd):
            return subprocess.CompletedProcess(cmd, 1, "", "HTTP 403")

        assert nightly_state.recent_runs(10, run) == []
        assert "::warning::cannot list the nightly's runs: HTTP 403" in capsys.readouterr().out

    def test_no_state_yet_is_a_warning_not_an_archive(self, tmp_path, capsys):
        archive = tmp_path / "nightly-state.tgz"
        assert nightly_state.pack(tmp_path / "missing", archive) is False
        assert not archive.exists()
        assert "::warning::no state to keep" in capsys.readouterr().out

    def test_a_tar_failure_fails_the_pack(self, tmp_path):
        def run(cmd):
            return subprocess.CompletedProcess(cmd, 2, "", "disk full")

        with pytest.raises(SystemExit, match="tar failed: disk full"):
            nightly_state.pack(tmp_path, tmp_path / "out.tgz", run)

    @pytest.mark.parametrize("found, flag", [("8", "true"), (None, "false")])
    def test_the_workflow_learns_whether_to_fall_back_to_the_cache(
        self, monkeypatch, tmp_path, capsys, found, flag
    ):
        output = tmp_path / "github_output"
        monkeypatch.setenv("GITHUB_OUTPUT", str(output))
        seen = {}

        def fake_restore(name, into, lookback):
            seen.update(name=name, into=into, lookback=lookback)
            return found

        monkeypatch.setattr(nightly_state, "restore", fake_restore)
        argv = [
            "restore",
            "--name",
            "nightly-state-frontend-4",
            "--into",
            "frontend/reports/nightly",
        ]
        assert nightly_state.main(argv) == 0
        assert output.read_text() == f"restored={flag}\n"
        assert seen == {
            "name": "nightly-state-frontend-4",
            "into": Path("frontend/reports/nightly"),
            "lookback": nightly_state.LOOKBACK,
        }
        out = capsys.readouterr().out
        assert ("Restored nightly-state-frontend-4 from run 8." in out) == (found is not None)

    def test_pack_from_the_command_line_writes_the_archive_the_workflow_uploads(
        self, tmp_path, monkeypatch
    ):
        monkeypatch.chdir(tmp_path)
        (tmp_path / "state").mkdir()
        (tmp_path / "state" / "f").write_text("x")
        assert nightly_state.main(["pack", "--dir", "state"]) == 0
        assert (tmp_path / "nightly-state.tgz").is_file()
