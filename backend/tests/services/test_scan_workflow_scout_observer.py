"""Docker Scout observes the image scans; it can never fail one.

On 2026-12-18, the first run with Scout's Docker Hub credentials in place, the
Scout action answered HTTP 403 while downloading its own binary and failed the
``backend`` job of the daily scan. ``exit-code: false`` only stops *findings*
from failing the step; a Scout that cannot run at all still did. The step now
carries ``continue-on-error`` and a warning step reports the outage on the run.

That flag is the opposite of what the Trivy gate needs, and it sits a few lines
below it in both workflows. These tests keep it on the Scout step alone.

The workflows are scanned as text (the pattern of
``test_publish_workflow_signing``): PyYAML is not a backend dependency.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

_WORKFLOWS = Path(__file__).resolve().parents[3] / ".github" / "workflows"
_SCOUT_WORKFLOWS = ("docker-publish.yml", "security-scan-published.yml")
_SCOUT_STEP = "Docker Scout CVE scan"
_WARN_STEP = "Warn when Docker Scout did not complete"

_STEP_RE = re.compile(r"^      - name: (.+)$", re.MULTILINE)


def _steps(name: str) -> list[tuple[str, str]]:
    """Every step of the workflow as ``(name, body)``, in file order."""
    text = (_WORKFLOWS / name).read_text(encoding="utf-8")
    starts = list(_STEP_RE.finditer(text))
    ends = [m.start() for m in starts[1:]] + [len(text)]
    return [(m.group(1).strip(), text[m.start() : end]) for m, end in zip(starts, ends)]


def _code(body: str) -> str:
    """The step without its comment lines, so prose cannot satisfy a check."""
    return "\n".join(line for line in body.splitlines() if not line.lstrip().startswith("#"))


def _step(name: str, step_name: str) -> str:
    bodies = [body for found, body in _steps(name) if found == step_name]
    assert len(bodies) == 1, f"{name}: expected one step named {step_name!r}, found {len(bodies)}"
    return _code(bodies[0])


@pytest.mark.parametrize("name", _SCOUT_WORKFLOWS)
class TestScoutIsAnObserver:
    def test_a_scout_failure_does_not_fail_the_job(self, name: str):
        scout = _step(name, _SCOUT_STEP)
        assert "        continue-on-error: true\n" in scout
        assert "          exit-code: false\n" in scout, "findings must not fail the step either"

    def test_scout_is_the_only_step_that_may_fail_quietly(self, name: str):
        quiet = [found for found, body in _steps(name) if "continue-on-error" in _code(body)]
        assert quiet == [_SCOUT_STEP], (
            "continue-on-error belongs on the Scout observer alone; on a Trivy step it "
            "would let a CRITICAL through the gate"
        )

    def test_a_scout_failure_is_reported_on_the_run(self, name: str):
        assert "        id: scout\n" in _step(name, _SCOUT_STEP)
        warn = _step(name, _WARN_STEP)
        assert "        if: always() && steps.scout.outcome == 'failure'\n" in warn, (
            "`outcome` is the result before continue-on-error; `conclusion` is always success"
        )
        assert "::warning " in warn

    def test_the_warning_follows_the_scan(self, name: str):
        names = [found for found, _ in _steps(name)]
        assert names.index(_WARN_STEP) == names.index(_SCOUT_STEP) + 1

    def test_the_trivy_gate_still_fails_the_job(self, name: str):
        gates = [_code(body) for found, body in _steps(name) if "gate" in found.lower()]
        assert len(gates) == 1, f"{name}: expected exactly one Trivy gate step"
        assert '          exit-code: "1"\n' in gates[0]
        assert "continue-on-error" not in gates[0]
