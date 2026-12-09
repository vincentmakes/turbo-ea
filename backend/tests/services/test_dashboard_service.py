"""The dashboard rules: visibility, widget validation, keys, copies, audit."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.schemas.dashboard import DashboardCreate, DashboardUpdate, DashboardWidgetIn
from app.services.dashboard_service import (
    DashboardError,
    allowed_roles_problem,
    audit_changes_for,
    audit_snapshot,
    can_see,
    check_allowed_roles,
    contains_uuid,
    copied_widget_id,
    copy_name,
    copy_widgets,
    dashboard_payload,
    dedupe,
    duplicate_widget_id,
    layout_problem,
    new_key,
    next_sort_order,
    normalize_widget,
    query_resolves,
    resolvable_widgets,
    role_labels,
    roles_holding,
    slugify,
    sort_dashboards,
    widget_config_problem,
    widget_items,
)
from tests.conftest import create_card_type, create_role


def _dash(**kw):
    base = {
        "id": "00000000-0000-0000-0000-000000000001",
        "key": "k",
        "name": "N",
        "translations": {"de": "D"},
        "description": None,
        "icon": "dashboard",
        "built_in": False,
        "is_hidden": False,
        "sort_order": 0,
        "allowed_roles": [],
        "widgets": [],
    }
    return SimpleNamespace(**{**base, **kw})


class TestVisibility:
    @pytest.mark.parametrize(
        ("dash", "role", "wildcard", "manager", "seen"),
        [
            (_dash(), "viewer", False, False, True),
            (_dash(allowed_roles=["viewer"]), "viewer", False, False, True),
            (_dash(allowed_roles=["member"]), "viewer", False, False, False),
            (_dash(allowed_roles=["member"]), "admin", True, False, True),
            (_dash(is_hidden=True), "admin", True, False, False),
            (_dash(is_hidden=True), "viewer", False, True, True),
            (_dash(allowed_roles=["member"]), "viewer", False, True, True),
        ],
    )
    def test_can_see(self, dash, role, wildcard, manager, seen):
        assert can_see(dash, role_key=role, wildcard=wildcard, can_manage=manager) is seen

    def test_payload_trims_access_control_for_non_managers(self):
        dash = _dash(allowed_roles=["viewer"], widgets=[{"id": "a"}])
        lite = dashboard_payload(dash, can_manage=False)
        assert "allowed_roles" not in lite
        assert lite == {
            "id": "00000000-0000-0000-0000-000000000001",
            "key": "k",
            "name": "N",
            "translations": {"de": "D"},
            "description": None,
            "icon": "dashboard",
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "widgets": [{"id": "a"}],
            "can_manage": False,
        }
        full = dashboard_payload(dash, can_manage=True)
        assert full["allowed_roles"] == ["viewer"]
        assert full["can_manage"] is True

    def test_sort_dashboards(self):
        rows = [
            _dash(key="c", name="beta", sort_order=1),
            _dash(key="b", name="Alpha", sort_order=1),
            _dash(key="a", name="zed", sort_order=0),
        ]
        assert [d.key for d in sort_dashboards(rows)] == ["a", "b", "c"]


QUERY = {"card_type": "Application", "group_by": "approval_status"}
BUBBLE = {"card_type": "Application", "group_by": "card", "metric": "sum", "metric_field": "cost"}
MAP = {"card_type": "Organization", "group_by": "card"}


class TestWidgetConfig:
    @pytest.mark.parametrize(
        ("wtype", "config", "problem"),
        [
            ("kpi", {"metric": "total_cards"}, None),
            ("kpi", {"query": {}, "good_direction": "down", "format": "percent"}, None),
            ("kpi", {}, "kpi_needs_metric_query_or_source"),
            ("kpi", {"metric": "total_cards", "query": {}}, "kpi_needs_metric_query_or_source"),
            (
                "kpi",
                {"query": {}, "source": "risks_metrics", "series": "open"},
                "kpi_needs_metric_query_or_source",
            ),
            (
                "kpi",
                {"metric": "total_cards", "source": "risks_metrics", "series": "open"},
                "kpi_needs_metric_query_or_source",
            ),
            ("kpi", {"source": "risks_metrics", "series": "open"}, None),
            ("kpi", {"source": "bpm_dashboard", "series": "without_diagram"}, None),
            (
                "kpi",
                {"source": "compliance_overview", "series": "score_avg", "format": "percent"},
                None,
            ),
            ("kpi", {"source": "nope", "series": "open"}, "unknown_source"),
            ("kpi", {"source": ["risks_metrics"], "series": "open"}, "unknown_source"),
            ("kpi", {"source": "risks_metrics"}, "unknown_series"),
            ("kpi", {"source": "risks_metrics", "series": "at_risk"}, "unknown_series"),
            ("kpi", {"source": "risks_metrics", "series": "by_level"}, "series_shape_mismatch"),
            (
                "kpi",
                {"source": "risks_metrics", "series": "open", "format": "money"},
                "invalid_format",
            ),
            ("kpi", {"query": {}, "sparkline": True, "secondary": "share_of_total"}, None),
            ("kpi", {"query": {}, "sparkline": False, "secondary": "base_count"}, None),
            ("kpi", {"query": {}, "sparkline": "yes"}, "invalid_sparkline"),
            ("kpi", {"query": {}, "sparkline": 1}, "invalid_sparkline"),
            ("kpi", {"query": {}, "secondary": "ratio"}, "invalid_secondary"),
            ("kpi", {"query": {}, "secondary": None}, "invalid_secondary"),
            ("kpi", {"query": {"flags": "bogus"}}, "unknown_flag"),
            ("kpi", {"query": {"metric": "share"}}, "share_needs_filter"),
            ("kpi", {"query": {"metric": "share", "flags": "stale"}}, None),
            ("kpi", {"metric": "nope"}, "unknown_kpi_metric"),
            ("kpi", {"query": "x"}, "query_required"),
            ("kpi", {"query": {"bogus": 1}}, "invalid_query"),
            ("kpi", {"query": {"group_by": "name"}}, "unknown_dimension"),
            ("kpi", {"query": {}, "good_direction": "left"}, "invalid_good_direction"),
            ("kpi", {"query": {}, "format": "money"}, "invalid_format"),
            ("chart", {"query": QUERY, "chart": "bar", "drill": True, "max": 10}, None),
            ("chart", {"query": QUERY, "chart": "pyramid"}, "unknown_chart"),
            # A radar takes one dimension or two, an area is drawn like a line.
            ("chart", {"query": QUERY, "chart": "radar"}, None),
            ("chart", {"query": {**QUERY, "group_by_2": "type"}, "chart": "radar"}, None),
            ("chart", {"query": QUERY, "chart": "area"}, None),
            # A calendar counts cards updated per day, of one type at most.
            ("chart", {"query": {}, "chart": "calendar"}, None),
            ("chart", {"query": {"card_type": "Application"}, "chart": "calendar"}, None),
            (
                "chart",
                {
                    "query": {"card_type": "Application", "metric": "count"},
                    "chart": "calendar",
                    "drill": False,
                    "max": 10,
                    "show_values": True,
                },
                None,
            ),
            *[
                ("chart", {"query": q, "chart": "calendar"}, "calendar_takes_card_type_only")
                for q in (
                    QUERY,
                    {"card_type": "Application", "group_by": "type", "group_by_2": "subtype"},
                    {"metric": "sum", "metric_field": "@data_quality"},
                    {"metric": "share", "flags": "stale"},
                    {"approval_status": "APPROVED"},
                    {"lifecycle_phase": "active"},
                    {"card_type": "Application", "subtype": "x"},
                    {"relation_type": "r"},
                    {"flags": "stale"},
                )
            ],
            ("chart", {"query": {}, "chart": "calendar", "drill": "yes"}, "invalid_drill"),
            ("chart", {"query": {}, "chart": "calendar", "max": "5"}, "invalid_max"),
            (
                "chart",
                {"query": {}, "chart": "calendar", "show_values": 1},
                "invalid_show_values",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "calendar"},
                "source_chart_kind",
            ),
            ("chart", {"query": QUERY, "chart": "area", "y_field": 3}, None),
            # A stacked bar needs two dimensions, like a stacked column.
            ("chart", {"query": QUERY, "chart": "stacked_bar"}, "stacked_bar_needs_two_dimensions"),
            (
                "chart",
                {"query": {**QUERY, "group_by_2": "lifecycle_phase"}, "chart": "stacked_bar"},
                None,
            ),
            (
                "chart",
                {"query": {"relation_type": "r"}, "chart": "stacked_bar"},
                "sankey_needs_relation_type",
            ),
            # A bubble: cards of one type on the query's measure and ``y_field``.
            ("chart", {"query": BUBBLE, "chart": "bubble", "y_field": "users"}, None),
            (
                "chart",
                {
                    "query": {**BUBBLE, "group_by_2": "field:timeModel"},
                    "chart": "bubble",
                    "y_field": "@data_quality",
                    "size_field": "cost",
                    "drill": True,
                    "max": 50,
                },
                None,
            ),
            ("chart", {"query": BUBBLE, "chart": "bubble", "y_field": "u" * 100}, None),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "size_field": None},
                None,
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "size_field": "s" * 100},
                None,
            ),
            ("chart", {"query": BUBBLE, "chart": "bubble"}, "bubble_needs_two_measures"),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": ""},
                "bubble_needs_two_measures",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "u" * 101},
                "bubble_needs_two_measures",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": ["users"]},
                "bubble_needs_two_measures",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "size_field": ""},
                "invalid_size_field",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "size_field": 5},
                "invalid_size_field",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "size_field": "s" * 101},
                "invalid_size_field",
            ),
            # ...whose query ``/dashboards/points`` must answer.
            (
                "chart",
                {"query": QUERY, "chart": "bubble", "y_field": "users"},
                "points_need_card_dimension",
            ),
            (
                "chart",
                {
                    "query": {**BUBBLE, "group_by_2": "created_month"},
                    "chart": "bubble",
                    "y_field": "u",
                },
                "points_color_dimension",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "@bogus"},
                "unknown_field",
            ),
            (
                "chart",
                {"query": {"relation_type": "r"}, "chart": "bubble", "y_field": "users"},
                "points_relation_type",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "drill": 1},
                "invalid_drill",
            ),
            (
                "chart",
                {"query": BUBBLE, "chart": "bubble", "y_field": "users", "max": "5"},
                "invalid_max",
            ),
            # A map: cards of one type placed by a text field, optionally
            # sized and kept beneath one parent named by name or path.
            ("chart", {"query": MAP, "chart": "map", "location_field": "location"}, None),
            (
                "chart",
                {
                    "query": MAP,
                    "chart": "map",
                    "location_field": "location",
                    "size_field": "headCount",
                    "beneath": "Group / Sales",
                    "drill": True,
                },
                None,
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "l" * 100, "size_field": None},
                None,
            ),
            ("chart", {"query": MAP, "chart": "map"}, "map_needs_location_field"),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": ""},
                "map_needs_location_field",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "l" * 101},
                "map_needs_location_field",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": ["location"]},
                "map_needs_location_field",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "size_field": 3},
                "invalid_size_field",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "size_field": ""},
                "invalid_size_field",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "beneath": 7},
                "places_invalid_beneath",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "beneath": " "},
                "places_invalid_beneath",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "beneath": "z" * 301},
                "places_invalid_beneath",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "size_field": "@x"},
                "unknown_field",
            ),
            # A parent is named, never identified: an id is refused like anywhere.
            (
                "chart",
                {
                    "query": MAP,
                    "chart": "map",
                    "location_field": "location",
                    "beneath": "6f1c1a52-8c33-4d55-9a3e-0b1f1f5e2c11",
                },
                "config_holds_an_id",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "map", "location_field": "location"},
                "places_need_card_dimension",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "map"},
                "source_chart_kind",
            ),
            (
                "chart",
                {"query": MAP, "chart": "map", "location_field": "location", "drill": "yes"},
                "invalid_drill",
            ),
            ("chart", {"chart": "bar"}, "chart_needs_query_or_source"),
            ("chart", {"query": None, "chart": "bar"}, "query_required"),
            (
                "chart",
                {"query": QUERY, "source": "risks_metrics", "series": "by_level", "chart": "bar"},
                "chart_needs_query_or_source",
            ),
            ("chart", {"source": "risks_metrics", "series": "by_level", "chart": "donut"}, None),
            (
                "chart",
                {"source": "ppm_dashboard", "series": "health_schedule", "chart": "pie", "max": 5},
                None,
            ),
            # Series the dialog no longer offers are refused, not silently kept.
            (
                "chart",
                {"source": "risks_metrics", "series": "by_category", "chart": "bar"},
                "unknown_series",
            ),
            (
                "chart",
                {"source": "ppm_dashboard", "series": "health_cost", "chart": "pie"},
                "unknown_series",
            ),
            (
                "chart",
                {"source": "bpm_dashboard", "series": "by_process_type", "chart": "bar"},
                "unknown_series",
            ),
            (
                "chart",
                {"source": "compliance_overview", "series": "score_avg", "chart": "gauge"},
                None,
            ),
            (
                "chart",
                {"source": "compliance_overview", "series": "scores", "chart": "gauge"},
                "series_shape_mismatch",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "open", "chart": "bar"},
                "series_shape_mismatch",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "pyramid"},
                "unknown_chart",
            ),
            ("chart", {"source": "risks_metrics", "series": "by_level", "chart": "radar"}, None),
            ("chart", {"source": "risks_metrics", "series": "by_level", "chart": "area"}, None),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "stacked_bar"},
                "source_chart_kind",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "bubble"},
                "source_chart_kind",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "heatmap"},
                "source_chart_kind",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "sankey"},
                "source_chart_kind",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "stacked_column"},
                "source_chart_kind",
            ),
            ("chart", {"source": "nope", "series": "by_level", "chart": "bar"}, "unknown_source"),
            (
                "chart",
                {"source": "bpm_dashboard", "series": "by_level", "chart": "bar"},
                "unknown_series",
            ),
            (
                "chart",
                {"source": "risks_metrics", "series": "by_level", "chart": "bar", "max": "5"},
                "invalid_max",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "stacked_column"},
                "stacked_column_needs_two_dimensions",
            ),
            (
                "chart",
                {
                    "query": {"card_type": "Application", "group_by_2": "type"},
                    "chart": "stacked_column",
                },
                "group_by_2_requires_group_by",
            ),
            (
                "chart",
                {"query": {**QUERY, "group_by_2": "lifecycle_phase"}, "chart": "stacked_column"},
                None,
            ),
            (
                "chart",
                {"query": {"relation_type": "r"}, "chart": "stacked_column"},
                "sankey_needs_relation_type",
            ),
            (
                "chart",
                {"query": {"relation_type": "r", "group_by": "card"}, "chart": "sankey"},
                None,
            ),
            ("chart", {"query": QUERY, "chart": "sankey"}, "sankey_needs_relation_type"),
            (
                "chart",
                {"query": {"relation_type": "r"}, "chart": "bar"},
                "sankey_needs_relation_type",
            ),
            ("chart", {"query": {"relation_type": "r"}, "chart": "sankey"}, None),
            ("chart", {"query": QUERY, "chart": "heatmap"}, "heatmap_needs_two_dimensions"),
            (
                "chart",
                {"query": {**QUERY, "group_by_2": "type"}, "chart": "heatmap"},
                None,
            ),
            ("chart", {"query": QUERY, "chart": "bar", "drill": "yes"}, "invalid_drill"),
            # show_values prints the figures on the marks: a bool, on both branches.
            ("chart", {"query": QUERY, "chart": "bar", "show_values": True}, None),
            ("chart", {"query": QUERY, "chart": "treemap", "show_values": False}, None),
            (
                "chart",
                {"query": QUERY, "chart": "bar", "show_values": "yes"},
                "invalid_show_values",
            ),
            ("chart", {"query": QUERY, "chart": "bar", "show_values": 1}, "invalid_show_values"),
            (
                "chart",
                {"query": QUERY, "chart": "bar", "show_values": None},
                "invalid_show_values",
            ),
            (
                "chart",
                {
                    "source": "risks_metrics",
                    "series": "by_level",
                    "chart": "column",
                    "show_values": True,
                },
                None,
            ),
            (
                "chart",
                {
                    "source": "risks_metrics",
                    "series": "by_level",
                    "chart": "column",
                    "show_values": "yes",
                },
                "invalid_show_values",
            ),
            (
                "chart",
                {
                    "source": "risks_metrics",
                    "series": "by_level",
                    "chart": "bar",
                    "show_values": 1,
                },
                "invalid_show_values",
            ),
            ("chart", {"query": QUERY, "chart": "bar", "max": "10"}, "invalid_max"),
            ("chart", {"query": QUERY, "chart": "bar", "max": True}, "invalid_max"),
            # Gauge bands: [warn, good], ascending, within the scale (max, else 100).
            ("chart", {"query": QUERY, "chart": "gauge", "thresholds": [50, 80]}, None),
            ("chart", {"query": QUERY, "chart": "gauge", "thresholds": [0, 100]}, None),
            ("chart", {"query": QUERY, "chart": "gauge", "max": 40, "thresholds": [10, 30]}, None),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": [80, 50]},
                "invalid_thresholds",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": [50, 50]},
                "invalid_thresholds",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": [50, 101]},
                "invalid_thresholds",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "max": 40, "thresholds": [10, 41]},
                "invalid_thresholds",
            ),
            ("chart", {"query": QUERY, "chart": "gauge", "thresholds": [50]}, "invalid_thresholds"),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": ["50", 80]},
                "invalid_thresholds",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": [True, 80]},
                "invalid_thresholds",
            ),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "thresholds": [-1, 80]},
                "invalid_thresholds",
            ),
            ("chart", {"query": QUERY, "chart": "gauge", "good_direction": "down"}, None),
            (
                "chart",
                {"query": QUERY, "chart": "gauge", "good_direction": "sideways"},
                "invalid_good_direction",
            ),
            ("chart", {"query": QUERY, "chart": "bar", "max": float("inf")}, "invalid_max"),
            (
                "chart",
                {
                    "source": "compliance_overview",
                    "series": "score_avg",
                    "chart": "gauge",
                    "thresholds": [60, 90],
                },
                None,
            ),
            (
                "chart",
                {
                    "source": "compliance_overview",
                    "series": "score_avg",
                    "chart": "gauge",
                    "thresholds": [90, 60],
                },
                "invalid_thresholds",
            ),
            ("recent_activity", {}, None),
            ("recent_activity", {"max_rows": 50}, None),
            ("recent_activity", {"max_rows": 0}, "invalid_max_rows"),
            ("recent_activity", {"max_rows": 51}, "invalid_max_rows"),
            ("recent_activity", {"max_rows": True}, "invalid_max_rows"),
            ("quality_leaderboard", {}, None),
            (
                "quality_leaderboard",
                {
                    "rank_by": "card_count",
                    "min_cards": 1,
                    "max_rows": 3,
                    "card_types": ["Application"],
                    "roles": ["responsible", "observer"],
                    "counting_roles_only": False,
                },
                None,
            ),
            ("quality_leaderboard", {"min_cards": 100, "max_rows": 50}, None),
            ("quality_leaderboard", {"rank_by": "average_quality"}, None),
            ("quality_leaderboard", {"rank_by": "cards"}, "leaderboard_rank_by"),
            ("quality_leaderboard", {"rank_by": None}, "leaderboard_rank_by"),
            ("quality_leaderboard", {"min_cards": 0}, "leaderboard_min_cards"),
            ("quality_leaderboard", {"min_cards": 101}, "leaderboard_min_cards"),
            ("quality_leaderboard", {"min_cards": True}, "leaderboard_min_cards"),
            ("quality_leaderboard", {"min_cards": 3.0}, "leaderboard_min_cards"),
            ("quality_leaderboard", {"max_rows": 2}, "leaderboard_max_rows"),
            ("quality_leaderboard", {"max_rows": 51}, "leaderboard_max_rows"),
            ("quality_leaderboard", {"max_rows": "10"}, "leaderboard_max_rows"),
            ("quality_leaderboard", {"card_types": "Application"}, "leaderboard_filter_type"),
            ("quality_leaderboard", {"card_types": [1]}, "leaderboard_filter_type"),
            ("quality_leaderboard", {"card_types": [""]}, "leaderboard_filter_type"),
            ("quality_leaderboard", {"roles": {"responsible": 1}}, "leaderboard_filter_type"),
            ("quality_leaderboard", {"roles": ["ok", None]}, "leaderboard_filter_type"),
            ("quality_leaderboard", {"counting_roles_only": 1}, "leaderboard_filter_type"),
            (
                "quality_leaderboard",
                {"card_types": ["0b8e1c5e-8f7a-4c1b-9d3e-2f6a7b8c9d0e"]},
                "config_holds_an_id",
            ),
            ("inventory_views", {}, None),
            ("inventory_views", {"filter": "all", "query_only": False}, None),
            ("inventory_views", {"filter": "my"}, None),
            ("inventory_views", {"filter": "shared", "query_only": True}, None),
            ("inventory_views", {"query_only": True}, None),
            ("inventory_views", {"filter": "public"}, "inventory_views_filter"),
            ("inventory_views", {"filter": None}, "inventory_views_filter"),
            ("inventory_views", {"filter": ["my"]}, "inventory_views_filter"),
            ("inventory_views", {"query_only": 1}, "inventory_views_query_only"),
            ("inventory_views", {"query_only": "true"}, "inventory_views_query_only"),
            ("inventory_views", {"query_only": None}, "inventory_views_query_only"),
            ("inventory_views", {"max_rows": 6}, "inventory_views_unknown_key"),
            (
                "inventory_views",
                {"filter": "bogus", "views": ["Mine"]},
                "inventory_views_unknown_key",
            ),
            (
                "inventory_views",
                {"filter": "my", "view": "0b8e1c5e-8f7a-4c1b-9d3e-2f6a7b8c9d0e"},
                "config_holds_an_id",
            ),
            ("my_todos", {}, None),
            ("bogus", {}, "unknown_widget_type"),
            ("my_todos", ["x"], "invalid_config"),
            ("my_todos", {"x": "y" * 4000}, "config_too_large"),
            ("my_todos", {"card": "0b8e1c5e-8f7a-4c1b-9d3e-2f6a7b8c9d0e"}, "config_holds_an_id"),
        ],
    )
    def test_rules(self, wtype, config, problem):
        assert widget_config_problem(wtype, config) == problem

    def test_contains_uuid_looks_everywhere(self):
        uid = "0b8e1c5e8f7a4c1b9d3e2f6a7b8c9d0e"
        assert contains_uuid({"a": [{"b": f"x {uid}"}]})
        assert contains_uuid({uid: 1})
        assert contains_uuid((uid,))
        assert not contains_uuid({"a": [1, "Application", None]})

    def test_layout_problem(self):
        assert layout_problem(0, 12) is None
        assert layout_problem(9, 3) is None
        assert layout_problem(10, 3) == "layout_overflows_grid"

    def test_duplicate_widget_id(self):
        assert duplicate_widget_id(["a", "b", "a", "b"]) == "a"
        assert duplicate_widget_id(["a", "b"]) is None

    def test_normalize_widget_canonicalises_flags(self):
        raw = {
            "id": "w",
            "type": "kpi",
            "config": {
                "query": {"card_type": "A", "flags": " stale, orphaned,stale,", "metric": "count"},
                "sparkline": True,
            },
            "layout": {"x": 0, "y": 0, "w": 3, "h": 2},
        }
        assert normalize_widget(raw)["config"] == {
            "query": {"card_type": "A", "flags": "orphaned,stale", "metric": "count"},
            "sparkline": True,
        }
        raw["config"]["query"]["flags"] = " , "
        assert normalize_widget(raw)["config"]["query"] == {"card_type": "A", "metric": "count"}

    def test_normalize_widget(self):
        raw = {
            "id": "w",
            "type": "chart",
            "title": None,
            "config": {"query": {"card_type": "A", "group_by": None, "metric": "count"}},
            "layout": {"x": 1, "y": 2, "w": 3, "h": 4, "minW": None, "minH": 2},
        }
        assert normalize_widget(raw) == {
            "id": "w",
            "type": "chart",
            "title": None,
            "config": {"query": {"card_type": "A", "metric": "count"}},
            "layout": {"x": 1, "y": 2, "w": 3, "h": 4, "minH": 2},
        }


class TestSchemas:
    WIDGET = {"id": "w", "type": "my_todos", "layout": {"x": 0, "y": 0, "w": 6, "h": 6}}

    def test_a_widget_is_validated_through_the_rules(self):
        assert DashboardWidgetIn.model_validate(self.WIDGET).title is None
        with pytest.raises(ValidationError, match="unknown_widget_type"):
            DashboardWidgetIn.model_validate({**self.WIDGET, "type": "bogus"})
        with pytest.raises(ValidationError, match="layout_overflows_grid"):
            DashboardWidgetIn.model_validate(
                {**self.WIDGET, "layout": {"x": 8, "y": 0, "w": 6, "h": 1}}
            )
        with pytest.raises(ValidationError):
            DashboardWidgetIn.model_validate({**self.WIDGET, "id": "has space"})
        with pytest.raises(ValidationError):
            DashboardWidgetIn.model_validate({**self.WIDGET, "extra": 1})

    def test_create_and_update_bodies(self):
        assert DashboardCreate(name="  Sales  ").name == "Sales"
        with pytest.raises(ValidationError, match="blank"):
            DashboardCreate(name="   ")
        with pytest.raises(ValidationError, match="duplicate widget id"):
            DashboardCreate(name="x", widgets=[self.WIDGET, self.WIDGET])
        with pytest.raises(ValidationError, match="invalid role key"):
            DashboardCreate(name="x", allowed_roles=[""])
        with pytest.raises(ValidationError):
            DashboardCreate(name="x", icon="Bad Icon")
        assert DashboardUpdate(name=" N ").name == "N"
        assert DashboardUpdate().name is None
        with pytest.raises(ValidationError, match="blank"):
            DashboardUpdate(name=" ")
        with pytest.raises(ValidationError, match="duplicate widget id"):
            DashboardUpdate(widgets=[self.WIDGET, self.WIDGET])
        with pytest.raises(ValidationError, match="invalid role key"):
            DashboardUpdate(allowed_roles=["x" * 51])


class TestKeysAndCopies:
    @pytest.mark.parametrize(
        ("name", "slug"),
        [
            ("Sales & Ops 2026", "sales-ops-2026"),
            ("  --Hi--  ", "hi"),
            ("仪表板", "dashboard"),
            ("x" * 80, "x" * 53),
            ("a" * 52 + " b", "a" * 52),
        ],
    )
    def test_slugify(self, name, slug):
        assert slugify(name) == slug

    def test_new_key_avoids_existing_keys(self):
        tokens = iter(["aaaaaa", "bbbbbb"])
        assert new_key("Sales", {"sales-aaaaaa"}, lambda: next(tokens)) == "sales-bbbbbb"
        key = new_key("Sales", set())
        assert key.startswith("sales-") and len(key) == len("sales-") + 6

    def test_copied_widget_ids(self):
        assert copied_widget_id("kpi-total", "abc123") == "kpi-total-abc123"
        assert copied_widget_id("kpi-total-abc123", "def456") == "kpi-total-def456"
        assert copied_widget_id("x" * 40, "abc123") == "x" * 33 + "-abc123"
        tokens = iter(["111111", "222222"])
        copied = copy_widgets([{"id": "a", "type": "kpi"}, {"id": "b"}], lambda: next(tokens))
        assert copied == [{"id": "a-111111", "type": "kpi"}, {"id": "b-222222"}]

    def test_copy_name(self):
        assert copy_name("Overview", None) == "Copy of Overview"
        assert copy_name("Overview", "  ") == "Copy of Overview"
        assert copy_name("Overview", "Kopie von Übersicht") == "Kopie von Übersicht"
        assert len(copy_name("x" * 200, None)) == 200


class TestRoles:
    def test_allowed_roles_problem(self):
        roles = {"viewer": {"inventory.view": True}, "admin": {"*": True}, "old": None}
        assert allowed_roles_problem(["viewer", "old"], roles) is None
        assert allowed_roles_problem(["viewer", "ghost"], roles) == "unknown_role"
        # A wildcard role is accepted: it sees everything anyway, and listing
        # it is how the Admin dashboard's Access names the admin role.
        assert allowed_roles_problem(["admin"], roles) is None
        assert allowed_roles_problem(["admin", "viewer"], roles) is None
        assert dedupe(["b", "a", "b"]) == ["b", "a"]

    def test_roles_holding(self):
        rows = [
            ("viewer", {"inventory.view": True}, False, 3),
            ("admin", {"*": True}, False, 0),
            ("ops", {"admin.users": True}, False, 2),
            ("retired", {"admin.users": True}, True, 1),
            ("legacy", None, False, 4),
        ]
        assert roles_holding("admin.users", rows) == ["admin", "ops"]
        assert roles_holding("inventory.view", rows) == ["admin", "ops", "viewer"] or roles_holding(
            "inventory.view", rows
        ) == ["admin", "viewer"]
        assert roles_holding("nothing", []) == []

    async def test_check_and_label(self, db):
        await create_role(db, key="viewer", label="Viewer", permissions={"x": True})
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        assert await check_allowed_roles(db, ["viewer", "viewer"]) == ["viewer"]
        assert await check_allowed_roles(db, []) == []
        assert await check_allowed_roles(db, ["admin", "viewer"]) == ["admin", "viewer"]
        with pytest.raises(DashboardError) as exc:
            await check_allowed_roles(db, ["ghost"])
        assert exc.value.code == "unknown_role"
        assert await role_labels(db, ["viewer"], ["ghost"]) == {"viewer": "Viewer"}
        assert await role_labels(db) == {}

    async def test_next_sort_order(self, db):
        from app.models.dashboard import Dashboard

        assert await next_sort_order(db) == 0
        db.add(Dashboard(key="a", name="A", sort_order=4))
        await db.flush()
        assert await next_sort_order(db) == 5


class TestAudit:
    def test_widget_items(self):
        old = [{"id": "a", "type": "kpi", "title": "Total"}, {"id": "b", "type": "my_todos"}]
        new = [{"id": "a", "type": "kpi", "layout": {"x": 3}}, {"id": "c", "type": "chart"}]
        assert widget_items(old, new) == [
            {"kind": "dashboard_widget.added", "widget": "chart", "type": "chart"},
            {"kind": "dashboard_widget.removed", "widget": "my_todos", "type": "my_todos"},
        ]
        assert widget_items(None, [{"id": "x", "type": "kpi", "title": "T"}]) == [
            {"kind": "dashboard_widget.added", "widget": "T", "type": "kpi"}
        ]

    def test_changes_name_roles_by_label_and_count_widgets(self):
        before = audit_snapshot(_dash(allowed_roles=["viewer"], widgets=[{"id": "a"}]))
        after = audit_snapshot(
            _dash(
                name="New",
                description="d" * 300,
                is_hidden=True,
                allowed_roles=["viewer", "member"],
                widgets=[{"id": "a"}, {"id": "b", "type": "kpi"}],
            )
        )
        changes, items = audit_changes_for(before, after, {"viewer": "Viewer"})
        assert changes == {
            "name": {"old": "N", "new": "New"},
            "description": {"old": None, "new": "d" * 199 + "…"},
            "is_hidden": {"old": False, "new": True},
            "allowed_roles": {"old": ["Viewer"], "new": ["Viewer", "member"]},
            "widget_count": {"old": 1, "new": 2},
        }
        assert items == [{"kind": "dashboard_widget.added", "widget": "kpi", "type": "kpi"}]

    def test_nothing_changed(self):
        snap = audit_snapshot(_dash(widgets=[{"id": "a", "layout": {"x": 0}}]))
        moved = audit_snapshot(_dash(widgets=[{"id": "a", "layout": {"x": 6}}]))
        assert audit_changes_for(snap, moved, {}) == ({}, [])


class TestResolvableWidgets:
    TIME = {
        "id": "time",
        "type": "chart",
        "config": {
            "query": {"card_type": "Application", "group_by": "field:timeModel"},
            "chart": "donut",
        },
    }
    RADAR = {
        "id": "radar",
        "type": "chart",
        "config": {
            "query": {"group_by": "type", "metric": "avg", "metric_field": "@data_quality"},
            "chart": "radar",
        },
    }
    TODOS = {"id": "todos", "type": "my_todos", "config": {}}
    NO_CONFIG = {"id": "bare", "type": "my_todos"}
    SOURCE = {
        "id": "risks",
        "type": "chart",
        "config": {"source": "risks_metrics", "series": "by_level", "chart": "bar"},
    }
    SCHEMA = [
        {
            "section": "Assessment",
            "fields": [{"key": "timeModel", "type": "single_select", "options": []}],
        }
    ]

    @property
    def widgets(self):
        return [self.TODOS, self.TIME, self.RADAR, self.NO_CONFIG, self.SOURCE]

    async def test_keeps_every_widget_that_resolves_in_order(self, db):
        await create_card_type(db, key="Application", fields_schema=self.SCHEMA)
        assert await resolvable_widgets(db, self.widgets) == self.widgets

    async def test_drops_a_query_naming_a_missing_type(self, db):
        kept = await resolvable_widgets(db, self.widgets)
        assert [w["id"] for w in kept] == ["todos", "radar", "bare", "risks"]

    async def test_drops_a_query_naming_a_hidden_type(self, db):
        await create_card_type(db, key="Application", fields_schema=self.SCHEMA, is_hidden=True)
        kept = await resolvable_widgets(db, self.widgets)
        assert [w["id"] for w in kept] == ["todos", "radar", "bare", "risks"]

    async def test_drops_a_query_naming_a_missing_field(self, db):
        await create_card_type(db, key="Application")
        kept = await resolvable_widgets(db, self.widgets)
        assert [w["id"] for w in kept] == ["todos", "radar", "bare", "risks"]

    async def test_drops_a_query_that_is_no_query(self, db):
        bad = {"id": "bad", "type": "kpi", "config": {"query": {"bogus": 1}}}
        broken = {"id": "broken", "type": "kpi", "config": {"query": {"group_by": "name"}}}
        assert await resolvable_widgets(db, [bad, broken, self.TODOS]) == [self.TODOS]

    async def test_returns_copies(self, db):
        kept = await resolvable_widgets(db, [self.TODOS])
        kept[0]["id"] = "changed"
        assert self.TODOS["id"] == "todos"

    async def test_query_resolves(self, db):
        assert await query_resolves(db, self.RADAR["config"]["query"]) is True
        assert await query_resolves(db, self.TIME["config"]["query"]) is False
        assert await query_resolves(db, {"bogus": 1}) is False
