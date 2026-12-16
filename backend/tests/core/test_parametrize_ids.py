"""Every parametrized test id in the extension test files is short, plain ASCII.

mutmut collects the suite once, then reruns each new test by its node id in
the same process. A test id built from a value's ``repr`` can carry an escaped
character (``'1.\\xb2'``) that a second collection in that process spells
differently (``'1.\\\\xb2'``): the node id no longer resolves, pytest exits 4
("not found") and mutmut aborts the whole Backend Mutation Tests job with
BadTestExecutionCommandsException. Long free-form ids (a 5000-digit number, a
JSON document) are the same risk and unreadable besides.

So each case in these files is named with ``ids=[...]`` or
``pytest.param(..., id=...)``. This collects the files in a subprocess and
checks every bracketed id against a safe pattern and a length bound. It is
scoped to the extension test files that came with the community extension
work, so it judges no other suite's ids. No database.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

import pytest

# A test that only reads the suite's shape cannot kill a runtime mutant.
pytestmark = pytest.mark.source_scan

BACKEND = Path(__file__).resolve().parents[2]

FILES = [
    "tests/api/test_extensions_community_api.py",
    "tests/core/test_extension_signing_exact.py",
    "tests/core/test_extension_signing_tiers.py",
    "tests/services/test_append_only_columns.py",
    "tests/services/test_community_catalog.py",
    "tests/services/test_extension_bundle_tiers.py",
    "tests/services/test_extension_bundle_wrong_types.py",
    "tests/services/test_extension_community_append_only_resolved.py",
    "tests/services/test_extension_community_content.py",
    "tests/services/test_extension_community_limits.py",
    "tests/services/test_extension_store_check_community.py",
    "tests/services/test_extension_store_install_refusal.py",
    "tests/services/test_extension_validator_anchors.py",
    "tests/services/test_sample_local_extension.py",
    "tests/services/test_teax_wrong_types.py",
]

# The text between the brackets: no "::", brackets, whitespace, quotes,
# backslashes or non-ASCII, and short enough to read in a log line.
SAFE_ID = re.compile(r"[A-Za-z0-9_.-]{1,60}")


def _collected_node_ids() -> list[str]:
    # addopts already holds one -q, so a bare --collect-only lists node ids.
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-p", "no:cacheprovider", *FILES],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=600,
    )
    assert result.returncode == 0, result.stdout[-2000:] + result.stderr[-2000:]
    return [line for line in result.stdout.splitlines() if "::" in line]


def unsafe_ids(node_ids: list[str]) -> list[str]:
    """The node ids whose parametrized part is not a short, plain ASCII name."""
    bad = []
    for node_id in node_ids:
        if "[" not in node_id:
            continue
        param = node_id[node_id.index("[") + 1 : -1]
        if not node_id.endswith("]") or not SAFE_ID.fullmatch(param):
            bad.append(node_id)
    return bad


def test_every_listed_file_exists():
    assert [f for f in FILES if not (BACKEND / f).is_file()] == []


def test_every_parametrized_id_is_short_plain_ascii():
    node_ids = _collected_node_ids()
    collected = {node_id.split("::")[0] for node_id in node_ids}
    assert collected == set(FILES)
    assert any("[" in node_id for node_id in node_ids)
    assert unsafe_ids(node_ids) == []


@pytest.mark.parametrize(
    "node_id",
    [
        "t.py::test_x['core'-{'min': '1.\\xb2'}-vendor]",
        "t.py::test_x[" + "9" * 61 + "]",
        "t.py::test_x[a b]",
        "t.py::test_x[a::b]",
        "t.py::test_x[]",
        "t.py::test_x[é]",
    ],
    ids=["escaped-repr", "too-long", "space", "double-colon", "empty", "non-ascii"],
)
def test_an_unsafe_id_is_reported(node_id):
    assert unsafe_ids([node_id]) == [node_id]


def test_a_safe_id_and_an_unparametrized_test_pass():
    ids = ["t.py::test_x[core.min-list-of-list-vendor]", "t.py::test_y", "t.py::C::test_z[a_1]"]
    assert unsafe_ids(ids) == []
