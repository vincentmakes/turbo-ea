"""The calendar chart's pure rules: the stored query, the window's days, the
zero-fill."""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from app.services.dashboard_calendar import (
    CALENDAR_DAYS,
    CALENDAR_DIMENSION,
    CALENDAR_QUERY_FIELDS,
    CARD_CHANGE_EVENT_PREFIXES,
    DEFAULT_CALENDAR_DAYS,
    calendar_days,
    calendar_query_problem,
    calendar_rows,
    card_change_condition,
    is_card_change,
    window_bounds,
)
from app.services.dashboard_query import DashboardQuery


def test_the_bounds():
    assert DEFAULT_CALENDAR_DAYS == 92
    assert CALENDAR_DAYS == (7, 366)
    assert CALENDAR_DIMENSION == "date"
    assert CALENDAR_QUERY_FIELDS == {"card_type"}


@pytest.mark.parametrize(
    ("query", "problem"),
    [
        ({}, None),
        ({"card_type": "Application"}, None),
        ({"metric": "count"}, None),
        ({"card_type": "Application", "metric": "count"}, None),
        ({"group_by": "type"}, "calendar_takes_card_type_only"),
        ({"group_by": "type", "group_by_2": "subtype"}, "calendar_takes_card_type_only"),
        ({"metric": "sum", "metric_field": "cost"}, "calendar_takes_card_type_only"),
        ({"metric": "share"}, "calendar_takes_card_type_only"),
        ({"metric_field": "cost"}, "calendar_takes_card_type_only"),
        ({"approval_status": "APPROVED"}, "calendar_takes_card_type_only"),
        ({"lifecycle_phase": "active"}, "calendar_takes_card_type_only"),
        ({"subtype": "x"}, "calendar_takes_card_type_only"),
        ({"relation_type": "r"}, "calendar_takes_card_type_only"),
        ({"flags": "stale"}, "calendar_takes_card_type_only"),
        ({"card_type": "Application", "flags": "stale"}, "calendar_takes_card_type_only"),
    ],
)
def test_calendar_query_problem(query, problem):
    assert calendar_query_problem(DashboardQuery.model_validate(query)) == problem


def test_calendar_days_end_today_oldest_first():
    assert calendar_days(date(2026, 3, 2), 3) == ["2026-02-28", "2026-03-01", "2026-03-02"]
    assert calendar_days(date(2024, 3, 1), 2) == ["2024-02-29", "2024-03-01"]
    assert calendar_days(date(2026, 1, 1), 1) == ["2026-01-01"]
    days = calendar_days(date(2026, 12, 8), 92)
    assert len(days) == 92
    assert days[0] == "2026-09-08"
    assert days[-1] == "2026-12-08"


def test_window_bounds_cover_whole_utc_days():
    start, end = window_bounds(date(2026, 3, 2), 3)
    assert start == datetime(2026, 2, 28, tzinfo=timezone.utc)
    assert end == datetime(2026, 3, 3, tzinfo=timezone.utc)
    start, end = window_bounds(date(2026, 12, 31), 1)
    assert start == datetime(2026, 12, 31, tzinfo=timezone.utc)
    assert end == datetime(2027, 1, 1, tzinfo=timezone.utc)


def test_calendar_rows_zero_fill_in_order():
    days = ["2026-03-01", "2026-03-02", "2026-03-03"]
    counts = {"2026-03-03": 4, "2026-03-01": 1, "2026-02-01": 9}
    assert calendar_rows(counts, days) == [
        {"key": "2026-03-01", "value": 1},
        {"key": "2026-03-02", "value": 0},
        {"key": "2026-03-03", "value": 4},
    ]
    assert calendar_rows({}, []) == []


def test_card_change_prefixes():
    assert CARD_CHANGE_EVENT_PREFIXES == (
        "card.",
        "card_logo.",
        "relation.",
        "tag.",
        "stakeholder.",
        "document.",
        "file.",
    )


@pytest.mark.parametrize(
    "event_type",
    [
        "card.created",
        "card.updated",
        "card.archived",
        "card.restored",
        "card.approval_status.approve",
        "card_logo.updated",
        "relation.created",
        "relation.deleted",
        "tag.added",
        "tag.removed",
        "stakeholder.added",
        "stakeholder.role_changed",
        "document.added",
        "file.uploaded",
    ],
)
def test_a_change_to_the_card_counts(event_type):
    assert is_card_change(event_type) is True


@pytest.mark.parametrize(
    "event_type",
    [
        # An event filed on a card that does not change it.
        "comment.created",
        "survey.sent",
        "todo.created",
        "risk.added",
        "risk_mitigation_task.created",
        "adr.linked",
        "diagram.updated",
        "process_flow.approved",
        "notification.created",
        # A prefix only counts with its dot.
        "stakeholder_role.renamed",
        "card_watch.pending",
        "card",
        "card_logo",
        "relation",
        "tag",
        "stakeholder",
        "document",
        "file",
        "",
        # A prefix must start the type.
        "x.card.updated",
    ],
)
def test_anything_else_does_not(event_type):
    assert is_card_change(event_type) is False


def test_the_sql_condition_reads_the_same_prefixes():
    sql = str(card_change_condition().compile(compile_kwargs={"literal_binds": True}))
    # ``_`` is a LIKE wildcard: escaped, so ``card_logo.`` cannot match ``cardXlogo.``.
    assert sql.count(" LIKE ") == len(CARD_CHANGE_EVENT_PREFIXES)
    assert "card/_logo." in sql
    for prefix in CARD_CHANGE_EVENT_PREFIXES:
        assert prefix.replace("_", "/_") in sql
