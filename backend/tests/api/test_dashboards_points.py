"""Integration tests for ``GET /dashboards/points`` — the bubble chart's cards
on two measures: the gate (``reports.ea_dashboard``, ``costs.view`` for any
cost measure), the read scope (a hidden card is absent from ``points`` and
``labels``), the per-measure fiscal year, the 400 codes and ``top``."""

from __future__ import annotations

from datetime import datetime, time, timezone

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.card_type import CardType
from app.models.stakeholder import Stakeholder
from app.services import dashboard_points
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

URL = "/api/v1/dashboards/points"
# The day the fiscal-year expectations are built on. The endpoint's clock is
# pinned to it (``_pin_the_clock``), so a run crossing midnight UTC on a year
# boundary reads the same fiscal year.
TODAY = datetime.now(timezone.utc).date()


class _Frozen(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime.combine(TODAY, time(12), tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def _pin_the_clock(monkeypatch):
    monkeypatch.setattr(dashboard_points, "datetime", _Frozen)


SCHEMA = [
    {
        "section": "Facts",
        "fields": [
            {"key": "cost", "type": "cost"},
            {"key": "users", "type": "number"},
            {"key": "score", "type": "number"},
            {
                "key": "timeModel",
                "type": "single_select",
                "options": [{"key": "invest"}, {"key": "tolerate"}],
            },
            {"key": "notes", "type": "text"},
        ],
    }
]
BUBBLE = {
    "card_type": "Application",
    "group_by": "card",
    "metric": "sum",
    "metric_field": "users",
    "y": "score",
}


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="nobody", label="Nobody", permissions={"inventory.view": True})
    await create_card_type(db, key="Application", label="Application", fields_schema=SCHEMA)
    retired = {"active": "2000-01-01", "endOfLife": f"{TODAY.year - 3}-01-01"}
    cards = {
        "A1": await create_card(
            db,
            name="A1",
            attributes={"cost": 10, "users": 3, "score": 7, "timeModel": "invest"},
        ),
        "A2": await create_card(
            db, name="A2", attributes={"cost": 5, "users": 1, "score": 2, "timeModel": "tolerate"}
        ),
        # No score: never plotted against it.
        "A3": await create_card(db, name="A3", attributes={"cost": 8, "users": 6}),
        # Retired years ago: a cost of it counts in no fiscal year now.
        "A4": await create_card(
            db, name="A4", attributes={"cost": 20, "users": 2, "score": 1}, lifecycle=retired
        ),
    }
    users = {
        role: await create_user(db, email=f"{role}@points.test", role=role)
        for role in ("admin", "member", "viewer", "nobody")
    }
    return {"cards": cards, **users}


def _id(env, name: str) -> str:
    return str(env["cards"][name].id)


class TestPoints:
    async def test_two_measures_a_size_and_a_colour(self, client, env):
        params = {**BUBBLE, "size": "users", "group_by_2": "field:timeModel"}
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        assert r.json() == {
            "dimension_2": "field:timeModel",
            "points": [
                {"card": _id(env, "A1"), "x": 3, "y": 7, "size": 3, "color": "invest"},
                {"card": _id(env, "A4"), "x": 2, "y": 1, "size": 2, "color": "none"},
                {"card": _id(env, "A2"), "x": 1, "y": 2, "size": 1, "color": "tolerate"},
            ],
            "labels": {_id(env, "A1"): "A1", _id(env, "A4"): "A4", _id(env, "A2"): "A2"},
            "total": 3,
        }

    async def test_without_size_or_colour(self, client, env):
        r = await client.get(URL, params=BUBBLE, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["dimension_2"] is None
        assert [(p["x"], p["y"], p["size"], p["color"]) for p in body["points"]] == [
            (3, 7, None, None),
            (2, 1, None, None),
            (1, 2, None, None),
        ]
        assert "fiscal_year" not in body
        assert "folded" not in body

    async def test_a_size_a_card_lacks_is_null(self, client, env):
        params = {**BUBBLE, "metric_field": "cost", "y": "users", "size": "score"}
        r = await client.get(URL, params=params, headers=auth_headers(env["member"]))
        assert r.status_code == 200, r.text
        sizes = {p["card"]: p["size"] for p in r.json()["points"]}
        # A4 is retired: its cost counts in no fiscal year, so it has no x.
        assert sizes == {_id(env, "A1"): 7, _id(env, "A2"): 2, _id(env, "A3"): None}

    async def test_only_a_cost_measure_keeps_to_the_fiscal_year(self, client, env):
        """The retired A4 has a score and users, so it is plotted on those;
        with cost on y it has no y this year and drops out."""
        headers = auth_headers(env["member"])
        r = await client.get(URL, params=BUBBLE, headers=headers)
        assert _id(env, "A4") in {p["card"] for p in r.json()["points"]}
        r = await client.get(URL, params={**BUBBLE, "y": "cost"}, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        assert {p["card"]: (p["x"], p["y"]) for p in body["points"]} == {
            _id(env, "A1"): (3, 10),
            _id(env, "A2"): (1, 5),
            _id(env, "A3"): (6, 8),
        }
        assert body["total"] == 3
        assert body["fiscal_year"] == TODAY.year
        assert body["fiscal_year_start"] == 1

    @pytest.mark.parametrize(
        "params",
        [
            {**BUBBLE, "metric_field": "cost"},
            {**BUBBLE, "y": "cost"},
            {**BUBBLE, "size": "cost"},
        ],
    )
    async def test_any_cost_measure_needs_costs_view(self, client, env, params):
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 403
        r = await client.get(URL, params=params, headers=auth_headers(env["member"]))
        assert r.status_code == 200, r.text
        assert r.json()["fiscal_year"] == TODAY.year

    async def test_needs_the_dashboard_permission(self, client, env):
        r = await client.get(URL, params=BUBBLE, headers=auth_headers(env["nobody"]))
        assert r.status_code == 403

    async def test_requires_authentication(self, client, env):
        r = await client.get(URL, params=BUBBLE)
        assert r.status_code == 401

    async def test_a_card_the_reader_may_not_read_is_absent(self, client, db, env):
        """Application is denied to the viewer, who keeps A1 alone through a
        stakeholder role: A2–A4 are neither a point nor a label."""
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", permissions={"card.view": True}
        )
        db.add(
            Stakeholder(card_id=env["cards"]["A1"].id, user_id=env["viewer"].id, role="responsible")
        )
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        ct.role_permissions = {"viewer": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()

        r = await client.get(URL, params=BUBBLE, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert [p["card"] for p in body["points"]] == [_id(env, "A1")]
        assert body["labels"] == {_id(env, "A1"): "A1"}
        assert body["total"] == 1
        for hidden in ("A2", "A3", "A4"):
            assert _id(env, hidden) not in r.text
            assert f'"{hidden}"' not in r.text
        # The control: an unrestricted reader gets them.
        r = await client.get(URL, params=BUBBLE, headers=auth_headers(env["admin"]))
        assert r.json()["total"] == 3

    async def test_top_keeps_the_largest_and_says_how_many_it_cut(self, client, env):
        headers = auth_headers(env["viewer"])
        r = await client.get(URL, params={**BUBBLE, "top": 2}, headers=headers)
        assert r.status_code == 200
        body = r.json()
        assert [p["card"] for p in body["points"]] == [_id(env, "A1"), _id(env, "A4")]
        assert body["labels"] == {_id(env, "A1"): "A1", _id(env, "A4"): "A4"}
        assert body["total"] == 3
        assert body["folded"] == {"top": 2, "cards": 1}
        r = await client.get(URL, params={**BUBBLE, "top": 3}, headers=headers)
        assert "folded" not in r.json()

    @pytest.mark.parametrize(("top", "status"), [(0, 422), (501, 422), (1, 200), (500, 200)])
    async def test_top_bounds(self, client, env, top, status):
        r = await client.get(
            URL, params={**BUBBLE, "top": top}, headers=auth_headers(env["viewer"])
        )
        assert r.status_code == status

    @pytest.mark.parametrize(
        ("params", "status"),
        [
            ({k: v for k, v in BUBBLE.items() if k != "y"}, 422),
            ({**BUBBLE, "y": ""}, 422),
            ({**BUBBLE, "y": "y" * 101}, 422),
            ({**BUBBLE, "size": "s" * 101}, 422),
        ],
    )
    async def test_measure_parameters_are_bounded(self, client, env, params, status):
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == status

    @pytest.mark.parametrize(
        ("params", "detail"),
        [
            ({**BUBBLE, "y": "nope"}, "unknown_field"),
            ({**BUBBLE, "y": "notes"}, "unknown_field"),
            ({**BUBBLE, "size": "nope"}, "unknown_field"),
            ({**BUBBLE, "metric_field": "nope"}, "unknown_field"),
            ({**BUBBLE, "y": "@bogus"}, "unknown_field"),
            ({**BUBBLE, "size": ""}, "invalid_size_field"),
            ({**BUBBLE, "group_by_2": "type"}, "points_color_dimension"),
            ({**BUBBLE, "group_by_2": "created_month"}, "points_color_dimension"),
            ({**BUBBLE, "group_by_2": "field:nope"}, "unknown_field"),
            ({**BUBBLE, "card_type": None}, "points_need_card_type"),
            ({**BUBBLE, "card_type": "Nope"}, "unknown_card_type"),
            ({**BUBBLE, "group_by": "type"}, "points_need_card_dimension"),
            ({**BUBBLE, "metric": "avg"}, "points_need_sum"),
            ({**BUBBLE, "relation_type": "r"}, "points_relation_type"),
        ],
    )
    async def test_rejected_queries_are_400(self, client, env, params, detail):
        params = {k: v for k, v in params.items() if v is not None}
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 400, r.text
        assert r.json()["detail"] == detail
