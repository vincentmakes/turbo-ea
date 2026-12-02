"""Organisations a step inherits from its pool or lane — the pure helper.

No database: rows are ``(bpmn_element_id, element_type, lane_element_id)``
tuples and the stored links a ``bpmn_element_id`` → organisations map.
"""

from __future__ import annotations

from app.services.process_lane_orgs import (
    Inherited,
    inherited_organizations,
    nearest_linked_container,
)

ROWS = [
    ("Pool", "participant", None),
    ("Lane_A", "lane", "Pool"),
    ("Lane_A1", "lane", "Lane_A"),
    ("Lane_B", "lane", "Pool"),
    ("t_a1", "task", "Lane_A1"),
    ("t_a", "userTask", "Lane_A"),
    ("t_b", "task", "Lane_B"),
    ("t_pool", "task", "Pool"),
    ("t_none", "task", None),
    ("data", "dataObjectReference", None),
    ("data_in_lane", "dataStoreReference", "Lane_A"),
]


def test_the_nearest_linked_container_wins():
    out = inherited_organizations(ROWS, {"Lane_A1": ["x"], "Lane_A": ["a"], "Pool": ["p"]})
    assert out["t_a1"] == Inherited("Lane_A1", ["x"])
    assert out["t_a"] == Inherited("Lane_A", ["a"])
    assert out["t_b"] == Inherited("Pool", ["p"])
    assert out["t_pool"] == Inherited("Pool", ["p"])


def test_a_nested_lane_falls_back_to_its_parent_lane():
    out = inherited_organizations(ROWS, {"Lane_A": ["a", "a2"], "Pool": ["p"]})
    assert out["t_a1"] == Inherited("Lane_A", ["a", "a2"])


def test_an_explicit_empty_list_keeps_walking_up():
    out = inherited_organizations(ROWS, {"Lane_A1": [], "Lane_A": [], "Pool": ["p"]})
    assert out["t_a1"] == Inherited("Pool", ["p"])


def test_no_linked_container_inherits_nothing():
    out = inherited_organizations(ROWS, {"t_a": ["own"]})
    assert out == {}


def test_a_step_without_a_container_inherits_nothing():
    out = inherited_organizations(ROWS, {"Pool": ["p"]})
    assert "t_none" not in out


def test_pools_lanes_and_artefacts_inherit_nothing():
    out = inherited_organizations(ROWS, {"Pool": ["p"], "Lane_A": ["a"]})
    for bid in ("Pool", "Lane_A", "Lane_A1", "Lane_B", "data", "data_in_lane"):
        assert bid not in out, bid
    assert set(out) == {"t_a1", "t_a", "t_b", "t_pool"}


def test_the_result_is_a_copy():
    stored = {"Pool": ["p"]}
    out = inherited_organizations(ROWS, stored)
    out["t_pool"].organizations.append("mutated")
    assert stored["Pool"] == ["p"]


def test_a_cycle_stops():
    rows = [("L1", "lane", "L2"), ("L2", "lane", "L1"), ("t", "task", "L1")]
    assert inherited_organizations(rows, {}) == {}
    assert nearest_linked_container("L1", {"L1": "L2", "L2": "L1"}, {}) is None


def test_a_self_cycle_stops():
    assert nearest_linked_container("L", {"L": "L"}, {}) is None
    assert nearest_linked_container("L", {"L": "L"}, {"L": ["o"]}) == "L"


def test_only_a_pool_or_lane_is_a_container():
    # A step named as a container (invalid data) ends the walk.
    rows = [("t1", "task", None), ("t2", "task", "t1")]
    assert inherited_organizations(rows, {"t1": ["own"]}) == {}


def test_nearest_linked_container_from_nothing():
    assert nearest_linked_container(None, {"L": None}, {"L": ["o"]}) is None
