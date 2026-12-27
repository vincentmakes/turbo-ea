"""A card query never answers a question about a cost its caller may not see.

A condition on a cost field used to pick the rows and the total before the
response stripped the value, so guessing amounts confirmed them. Without cost
access on the card type the condition narrows nothing, at the first card and
at every hop, on every surface that evaluates a query.
"""

from __future__ import annotations

import json

import pytest
from sqlalchemy import select

from app.core.permissions import VIEWER_PERMISSIONS
from app.models.bookmark import Bookmark
from app.models.stakeholder import Stakeholder
from app.services.card_query import (
    CardWhere,
    ResolvedNode,
    _without_cost_conditions,
    drop_hidden_cost_conditions,
    parse_card_query,
    prepare_card_query,
)
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

COST = "costTotalAnnual"


@pytest.fixture(autouse=True)
def _fresh_caches():
    def clear():
        PermissionService.invalidate_role_cache()
        PermissionService.invalidate_srd_cache()
        PermissionService.invalidate_type_permission_cache()

    clear()
    yield
    clear()


@pytest.fixture
async def env(db):
    """Applications A (50000), B (70000) and C (no cost); an Organization
    using each of A and C."""
    assert VIEWER_PERMISSIONS["costs.view"] is False
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(
        db,
        key="Application",
        fields_schema=[
            {
                "section": "g",
                "fields": [{"key": COST, "type": "cost"}, {"key": "tier", "type": "text"}],
            }
        ],
    )
    await create_card_type(db, key="Organization", fields_schema=[])
    await create_relation_type(
        db, key="relOrgToApp", source_type_key="Organization", target_type_key="Application"
    )
    await create_stakeholder_role_def(
        db, key="responsible", permissions={"card.view": True, "card.view_costs": True}
    )
    users = {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "viewer": await create_user(db, email="viewer@test.com", role="viewer"),
        "owner": await create_user(db, email="owner@test.com", role="viewer"),
    }
    cards = {
        "A": await create_card(db, name="A", attributes={COST: 50000, "tier": "gold"}),
        "B": await create_card(db, name="B", attributes={COST: 70000, "tier": "gold"}),
        "C": await create_card(db, name="C", attributes={"tier": "silver"}),
    }
    for org, app in (("Org A", "A"), ("Org C", "C")):
        cards[org] = await create_card(db, card_type="Organization", name=org)
        await create_relation(
            db, type_key="relOrgToApp", source_id=cards[org].id, target_id=cards[app].id
        )
    db.add(Stakeholder(card_id=cards["A"].id, user_id=users["owner"].id, role="responsible"))
    await db.flush()
    return {**users, "cards": cards}


def apps(**attributes) -> dict:
    return {"type": "Application", "where": {"attributes": attributes}}


def orgs(negate=False, **attributes) -> dict:
    hop = {
        "relation": "relOrgToApp",
        "type": "Application",
        "where": {"attributes": attributes},
        "negate": negate,
    }
    return {"type": "Organization", "related": [hop]}


async def rows(client, user, query, **params):
    """The names listed, in order; the total must agree with them."""
    resp = await client.get(
        "/api/v1/cards", params={"query": json.dumps(query), **params}, headers=auth_headers(user)
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == len(body["items"])
    return [item["name"] for item in body["items"]]


class TestTheCardList:
    @pytest.mark.parametrize(
        ("query", "admin_rows", "blind_rows"),
        [
            (apps(**{COST: ["50000"]}), ["A"], ["A", "B", "C"]),
            (apps(**{COST: ["1"]}), [], ["A", "B", "C"]),
            (apps(**{COST: ["__empty__"]}), ["C"], ["A", "B", "C"]),
            # the other condition of the same card still counts
            (apps(**{COST: ["50000"], "tier": ["gold"]}), ["A"], ["A", "B"]),
            (orgs(**{COST: ["50000"]}), ["Org A"], ["Org A", "Org C"]),
            (orgs(**{COST: ["__empty__"], "tier": ["silver"]}), ["Org C"], ["Org C"]),
            (orgs(**{COST: ["50000"], "tier": ["silver"]}), [], ["Org C"]),
            # "uses no application costing 50000" becomes "uses no application"
            (orgs(negate=True, **{COST: ["50000"]}), ["Org C"], []),
            # every line of a stack
            ({"all_of": [apps(tier=["gold"]), apps(**{COST: ["70000"]})]}, ["B"], ["A", "B"]),
            (
                {"any_of": [apps(**{COST: ["70000"]}), orgs(**{COST: ["50000"]})]},
                ["B", "Org A"],
                ["A", "B", "C", "Org A", "Org C"],
            ),
        ],
    )
    async def test_a_cost_condition_narrows_nothing_without_costs_view(
        self, client, env, query, admin_rows, blind_rows
    ):
        assert await rows(client, env["admin"], query) == admin_rows
        # Holding costs on one card is no licence to probe the whole type.
        for who in ("viewer", "owner"):
            assert await rows(client, env[who], query) == blind_rows, who

    async def test_the_list_strips_and_keeps_what_it_did(self, client, env):
        for who, expected in (
            ("viewer", {"tier": "gold"}),
            ("owner", {COST: 50000, "tier": "gold"}),
            ("admin", {COST: 50000, "tier": "gold"}),
        ):
            resp = await client.get(
                "/api/v1/cards",
                params={"query": json.dumps(apps(**{COST: ["50000"]}))},
                headers=auth_headers(env[who]),
            )
            assert resp.json()["items"][0]["name"] == "A"
            assert resp.json()["items"][0]["attributes"] == expected, who

    @pytest.mark.parametrize("sort_by", [COST, f"attributes.{COST}", "attributes"])
    @pytest.mark.parametrize("who", ["viewer", "admin"])
    async def test_a_cost_never_decides_the_order(self, client, env, db, who, sort_by):
        env["cards"]["A"].attributes = {COST: 90000}
        await db.flush()
        got = await rows(client, env[who], {"type": "Application"}, sort_by=sort_by)
        assert got == ["A", "B", "C"]

    async def test_a_role_denied_the_type_does_not_probe_it(self, client, db, env):
        """`costs.view` stops at a card type the role may not view; the cards a
        stakeholder role still lets it open are not probed by cost."""
        from app.models.card_type import CardType
        from app.services.cost_redaction import types_showing_costs

        await create_role(db, key="finance", permissions={**VIEWER_PERMISSIONS, "costs.view": True})
        finance = await create_user(db, email="finance@test.com", role="finance")
        query = apps(**{COST: ["50000"]})
        assert await rows(client, finance, query) == ["A"]
        app_type = (
            await db.execute(select(CardType).where(CardType.key == "Application"))
        ).scalar_one()
        app_type.role_permissions = {"finance": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        shown = await types_showing_costs(db, finance, {"Application", "Organization"})
        assert shown == {"Organization"}


class TestTheHelpers:
    TYPES = {COST: "cost", "tier": "text"}

    def _node(self, where: CardWhere | None) -> ResolvedNode:
        return ResolvedNode("Application", where, self.TYPES)

    def test_a_condition_without_its_cost_part(self):
        node = self._node(CardWhere(subtype=["saas"], attributes={COST: ["1"], "tier": ["gold"]}))
        assert _without_cost_conditions(node) == CardWhere(
            subtype=["saas"], attributes={"tier": ["gold"]}
        )

    @pytest.mark.parametrize(
        "where",
        [None, CardWhere(subtype=["saas"]), CardWhere(attributes={"tier": ["gold"]})],
        ids=["no condition", "no field", "another field"],
    )
    def test_nothing_to_take_out(self, where):
        assert _without_cost_conditions(self._node(where)) is None

    async def test_the_role_is_read_when_it_is_not_cached(self, db, env):
        """Straight into the helpers: on a route the permission check has
        already cached the reader's role."""
        asked = CardWhere(attributes={COST: ["50000"], "tier": ["gold"]})
        kept = CardWhere(attributes={"tier": ["gold"]})
        for who, expected in (("admin", asked), ("viewer", kept)):
            node = self._node(asked)
            PermissionService.invalidate_role_cache()
            await drop_hidden_cost_conditions(db, env[who], [[node]])
            assert node.where == expected, who

            query = parse_card_query(json.dumps(apps(**{COST: ["50000"], "tier": ["gold"]})))
            PermissionService.invalidate_role_cache()
            prepared = await prepare_card_query(db, env[who], query)
            assert [[n.where for n in group] for group in prepared.groups] == [[expected]], who


class TestTheOtherSurfaces:
    async def test_the_cards_behind_a_match(self, client, env):
        cards = env["cards"]
        body = {
            "query": orgs(**{COST: ["50000"]}),
            "ids": [str(cards["Org A"].id), str(cards["Org C"].id)],
            "nodes": ["0:0"],
        }
        listed = {}
        for who in ("viewer", "admin"):
            resp = await client.post(
                "/api/v1/cards/query/matches", json=body, headers=auth_headers(env[who])
            )
            assert resp.status_code == 200, resp.text
            listed[who] = {name for name in ("A", "B", "C") if str(cards[name].id) in resp.text}
        assert listed == {"viewer": {"A", "C"}, "admin": {"A"}}

    async def test_the_feed_of_a_saved_view(self, client, db, env):
        view = Bookmark(
            name="Probe",
            user_id=env["admin"].id,
            visibility="public",
            odata_enabled=True,
            card_type="Application",
            filters={"types": ["Application"]},
            query=apps(**{COST: ["50000"]}),
        )
        db.add(view)
        await db.flush()
        listed = {}
        for who in ("viewer", "admin"):
            resp = await client.get(
                f"/api/v1/bookmarks/{view.id}/odata", headers=auth_headers(env[who])
            )
            assert resp.status_code == 200, resp.text
            listed[who] = [v["name"] for v in resp.json()["value"]]
        assert listed == {"viewer": ["A", "B", "C"], "admin": ["A"]}
