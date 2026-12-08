"""The bubble chart's pure rules: what ``/dashboards/points`` accepts, how two
measures join card by card, and which cards ``top`` keeps."""

from __future__ import annotations

import pytest

from app.services.dashboard_points import (
    DEFAULT_TOP,
    MAX_TOP,
    POINT_COLOR_DIMENSIONS,
    ResolvedPoints,
    is_color_dimension,
    join_points,
    keep_top,
    measure_query,
    points_problem,
    points_response,
)
from app.services.dashboard_query import DashboardQuery, ResolvedQuery

BUBBLE = {"card_type": "Application", "group_by": "card", "metric": "sum", "metric_field": "cost"}


def _q(**overrides) -> DashboardQuery:
    return DashboardQuery.model_validate({**BUBBLE, **overrides})


def test_the_bounds_and_colour_dimensions():
    assert DEFAULT_TOP == 100
    assert MAX_TOP == 500
    assert POINT_COLOR_DIMENSIONS == {
        "subtype",
        "approval_status",
        "lifecycle_phase",
        "data_quality_bucket",
        "eol_coverage",
        "stakeholders",
    }


@pytest.mark.parametrize(
    ("dimension", "ok"),
    [
        (None, True),
        ("subtype", True),
        ("approval_status", True),
        ("lifecycle_phase", True),
        ("data_quality_bucket", True),
        ("eol_coverage", True),
        ("stakeholders", True),
        ("field:timeModel", True),
        ("field:x", True),
        ("field:", False),
        ("type", False),
        ("card", False),
        ("created_month", False),
        ("phase_month:active", False),
        ("related:relAppToITC", False),
        ("timeModel", False),
    ],
)
def test_is_color_dimension(dimension, ok):
    assert is_color_dimension(dimension) is ok


def test_measure_query_reads_the_other_measure_without_the_colour():
    query = _q(group_by_2="subtype", approval_status="APPROVED", flags="stale")
    measure = measure_query(query, "users")
    assert measure.metric_field == "users"
    assert measure.group_by_2 is None
    assert measure.model_dump(exclude_none=True) == {
        "card_type": "Application",
        "group_by": "card",
        "metric": "sum",
        "metric_field": "users",
        "approval_status": "APPROVED",
        "flags": "stale",
    }
    # The query itself is left alone.
    assert query.metric_field == "cost"
    assert query.group_by_2 == "subtype"


@pytest.mark.parametrize(
    ("overrides", "y", "size", "problem"),
    [
        ({}, "users", None, None),
        ({}, "users", "cost", None),
        ({"group_by_2": "field:timeModel"}, "@data_quality", "@age_days", None),
        ({"group_by_2": "subtype"}, "@relations:relAppToITC", None, None),
        ({"relation_type": "r"}, "users", None, "points_relation_type"),
        ({"relation_type": "r", "card_type": None}, "users", None, "points_relation_type"),
        ({"card_type": None}, "users", None, "points_need_card_type"),
        ({"card_type": ""}, "users", None, "points_need_card_type"),
        ({"group_by": None}, "users", None, "points_need_card_dimension"),
        ({"group_by": "type"}, "users", None, "points_need_card_dimension"),
        ({"metric": "avg"}, "users", None, "points_need_sum"),
        ({"metric": "count", "metric_field": None}, "users", None, "points_need_sum"),
        ({"metric_field": None}, "users", None, "points_need_sum"),
        ({"metric_field": ""}, "users", None, "points_need_sum"),
        ({"group_by_2": "type"}, "users", None, "points_color_dimension"),
        ({"group_by_2": "created_month"}, "users", None, "points_color_dimension"),
        ({}, "", None, "bubble_needs_two_measures"),
        ({}, None, None, "bubble_needs_two_measures"),
        ({}, "users", "", "invalid_size_field"),
        ({}, "@bogus", None, "unknown_field"),
        ({}, "users", "@bogus", "unknown_field"),
        # A measure is checked as its own query, so it may not break one.
        ({}, "x" * 400, None, "query_too_long"),
        ({"group_by_2": "type"}, "", "", "points_color_dimension"),
    ],
)
def test_points_problem(overrides, y, size, problem):
    assert points_problem(_q(**overrides), y, size) == problem


def test_join_needs_both_measures_and_keeps_x_order():
    x = {"a": 10, "b": "2500", "c": None, "d": 4, "e": 7.5, "f": True}
    y = {"a": 1, "b": 2.0, "c": 3, "e": "n/a", "f": 9}
    colors = {"a": "invest", "b": None, "d": "tolerate"}
    assert join_points(x, y, None, colors) == [
        {"card": "a", "x": 10, "y": 1, "size": None, "color": "invest"},
        {"card": "b", "x": 2500, "y": 2, "size": None, "color": None},
    ]


def test_join_reads_size_per_card_and_tidies_numbers():
    x = {"a": 1.234, "b": 2, "c": 3}
    y = {"a": 5, "b": 6, "c": 0}
    size = {"a": 12.0, "c": "abc"}
    points = join_points(x, y, size, {})
    assert points == [
        {"card": "a", "x": 1.23, "y": 5, "size": 12, "color": None},
        {"card": "b", "x": 2, "y": 6, "size": None, "color": None},
        {"card": "c", "x": 3, "y": 0, "size": None, "color": None},
    ]
    assert isinstance(points[0]["size"], int)
    assert isinstance(points[1]["x"], int)


def _p(card, x, size=None, y=0, color=None):
    return {"card": card, "x": x, "y": y, "size": size, "color": color}


def test_keep_top_ranks_by_size_then_x_then_id():
    points = [
        _p("a", 1, size=5),
        _p("b", 9, size=None),
        _p("c", 2, size=5),
        _p("d", 0, size=7),
        _p("e", 9, size=None),
        _p("f", 3, size=0),
        _p("g", 8, size=-1),
    ]
    kept, folded = keep_top(points, 10)
    assert [p["card"] for p in kept] == ["d", "c", "a", "f", "g", "b", "e"]
    assert folded == 0
    kept, folded = keep_top(points, 3)
    assert [p["card"] for p in kept] == ["d", "c", "a"]
    assert folded == 4


def test_keep_top_without_size_ranks_by_x():
    points = [_p("b", 1), _p("a", 1), _p("c", -2), _p("d", 4)]
    kept, folded = keep_top(points, 2)
    assert [p["card"] for p in kept] == ["d", "a"]
    assert folded == 2
    kept, folded = keep_top(points, 4)
    assert [p["card"] for p in kept] == ["d", "a", "b", "c"]
    assert folded == 0
    assert keep_top([], 1) == ([], 0)


def test_keep_top_returns_copies():
    points = [_p("a", 1)]
    kept, _ = keep_top(points, 1)
    kept[0]["x"] = 99
    assert points[0]["x"] == 1


def test_points_response_names_only_the_kept_cards():
    points = [_p("a", 1, color="k"), _p("b", 5), _p("c", 3)]
    labels = {"a": "Alpha", "b": "Beta", "c": "Gamma", "z": "Elsewhere"}
    out = points_response(
        dimension_2="subtype",
        points=points,
        labels=labels,
        top=2,
        fiscal={"fiscal_year": 2026, "fiscal_year_start": 4},
    )
    assert out == {
        "dimension_2": "subtype",
        "points": [_p("b", 5), _p("c", 3)],
        "labels": {"b": "Beta", "c": "Gamma"},
        "total": 3,
        "folded": {"top": 2, "cards": 1},
        "fiscal_year": 2026,
        "fiscal_year_start": 4,
    }


def test_points_response_says_nothing_folded_when_nothing_was_cut():
    points = [_p("a", 1), _p("b", 2)]
    out = points_response(dimension_2=None, points=points, labels={"a": "A"}, top=2, fiscal={})
    assert out == {
        "dimension_2": None,
        "points": [_p("b", 2), _p("a", 1)],
        "labels": {"a": "A"},
        "total": 2,
    }


def test_resolved_points_is_cost_when_any_measure_is():
    plain = ResolvedQuery(query=_q())
    cost = ResolvedQuery(query=_q(), metric_is_cost=True)
    assert ResolvedPoints(x=plain, y=plain).metric_is_cost is False
    assert ResolvedPoints(x=plain, y=plain, size=plain).metric_is_cost is False
    assert ResolvedPoints(x=cost, y=plain).metric_is_cost is True
    assert ResolvedPoints(x=plain, y=cost).metric_is_cost is True
    assert ResolvedPoints(x=plain, y=plain, size=cost).metric_is_cost is True
    assert ResolvedPoints(x=plain, y=cost).measures == [plain, cost]
    assert ResolvedPoints(x=plain, y=plain, size=cost).measures == [plain, plain, cost]
