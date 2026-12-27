"""The Cost report counts only the cards whose costs the reader may see.

``costs.view`` opens the report, but a View deny on a card type takes it away
for that type. A card of such a type can still be read through a stakeholder
role granting ``card.view``; its costs need ``card.view_costs`` as well.
"""

from __future__ import annotations

import pytest

from app.models.stakeholder import Stakeholder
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

COST = "/api/v1/reports/cost"
TREEMAP = "/api/v1/reports/cost-treemap"

FIELDS = [
    {"key": "costTotalAnnual", "type": "cost"},
    {"key": "costRun", "type": "cost"},
    {"key": "tier", "type": "single_select", "options": [{"key": "gold", "label": "Gold"}]},
    {"key": "tags", "type": "multiple_select", "options": [{"key": "x", "label": "X"}]},
    {"key": "critical", "type": "boolean"},
    {"key": "note", "type": "text"},
]


def _bag(cost: int) -> dict:
    return {
        "costTotalAnnual": cost,
        "costRun": 7,
        "tier": "gold",
        "tags": ["x"],
        "critical": True,
        "note": "confidential remark",
    }


@pytest.fixture
async def env(db):
    """``finance`` holds ``costs.view`` and is denied View on Application. It
    reads three of the applications through a stakeholder role: ``Watched``
    without its costs, ``Owned`` and ``Shared`` with them. ``Hidden`` it does
    not read at all. ``Acme`` supplies all four, ``Beta`` only ``Shared``."""
    PermissionService.invalidate_type_permission_cache()
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="finance", permissions={"costs.view": True, "inventory.view": True})
    await create_card_type(
        db,
        key="Application",
        fields_schema=[{"section": "g", "fields": FIELDS}, {"section": "empty"}],
        role_permissions={"finance": {"inventory.view": False}},
    )
    await create_card_type(db, key="Provider", label="Provider")
    await create_relation_type(
        db, key="relProviderToApp", source_type_key="Provider", target_type_key="Application"
    )
    await create_stakeholder_role_def(db, key="watcher", permissions={"card.view": True})
    await create_stakeholder_role_def(
        db, key="controller", permissions={"card.view": True, "card.view_costs": True}
    )
    PermissionService.invalidate_type_permission_cache()
    users = {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "finance": await create_user(db, email="finance@test.com", role="finance"),
    }
    apps = {
        name: await create_card(db, card_type="Application", name=name, attributes=_bag(cost))
        for name, cost in (("Watched", 1000), ("Owned", 200), ("Shared", 30), ("Hidden", 4))
    }
    for name, role in (("Watched", "watcher"), ("Owned", "controller"), ("Shared", "controller")):
        db.add(Stakeholder(card_id=apps[name].id, user_id=users["finance"].id, role=role))
    providers = {
        name: await create_card(db, card_type="Provider", name=name) for name in ("Acme", "Beta")
    }
    links = [("Acme", name) for name in apps] + [("Beta", "Shared")]
    for provider, app in links:
        await create_relation(
            db,
            type_key="relProviderToApp",
            source_id=providers[provider].id,
            target_id=apps[app].id,
        )
    await db.flush()
    yield {"users": users, "apps": apps, "providers": providers}
    PermissionService.invalidate_type_permission_cache()


async def _get(client, env, who, url, **params) -> dict:
    resp = await client.get(url, params=params, headers=auth_headers(env["users"][who]))
    assert resp.status_code == 200, resp.text
    return resp.json()


def _costs(body: dict) -> dict[str, float]:
    return {i["name"]: i["cost"] for i in body["items"]}


ALL = {"Watched": 1000, "Owned": 200, "Shared": 30, "Hidden": 4}
SHOWN = {"Owned": 200, "Shared": 30}


class TestCostReport:
    async def test_only_cards_whose_costs_are_shown(self, client, env):
        body = await _get(client, env, "finance", COST, type="Application")
        assert _costs(body) == {"Owned": 207, "Shared": 37}
        assert body["total"] == 244
        body = await _get(client, env, "admin", COST, type="Application")
        assert _costs(body) == {k: v + 7 for k, v in ALL.items()}
        assert body["total"] == 1262


class TestTreemap:
    async def test_only_cards_whose_costs_are_shown(self, client, env):
        body = await _get(client, env, "finance", TREEMAP, type="Application")
        assert _costs(body) == SHOWN
        assert body["total"] == 230
        body = await _get(client, env, "admin", TREEMAP, type="Application")
        assert _costs(body) == ALL
        assert body["total"] == 1234

    async def test_a_group_counts_only_those_cards(self, client, env):
        params = {"type": "Application", "group_by": "Provider"}
        body = await _get(client, env, "finance", TREEMAP, **params)
        assert body["groups"] == [{"name": "Acme", "cost": 230}, {"name": "Beta", "cost": 30}]
        body = await _get(client, env, "admin", TREEMAP, **params)
        assert body["groups"] == [{"name": "Acme", "cost": 1234}, {"name": "Beta", "cost": 30}]

    async def test_a_drill_lists_only_those_cards(self, client, env):
        params = {"type": "Application", "parent_card_id": str(env["providers"]["Acme"].id)}
        body = await _get(client, env, "finance", TREEMAP, **params)
        assert _costs(body) == SHOWN
        assert body["total"] == 230

    @pytest.mark.parametrize(
        ("attribution", "acme", "beta"), [("full", 230, 30), ("split", 215, 15)]
    )
    async def test_a_rollup_sums_only_those_cards(self, client, env, attribution, acme, beta):
        body = await _get(
            client,
            env,
            "finance",
            TREEMAP,
            type="Provider",
            aggregate="Application:costTotalAnnual",
            attribution=attribution,
        )
        apps = env["apps"]
        assert _costs(body) == {"Acme": acme, "Beta": beta}
        assert body["total"] == 230
        assert body["source_costs"] == {str(apps[n].id): cost for n, cost in SHOWN.items()}
        sources = {i["name"]: i["source_ids"] for i in body["items"]}
        assert sources == {
            "Acme": sorted(str(apps[n].id) for n in SHOWN),
            "Beta": [str(apps["Shared"].id)],
        }

    async def test_a_rollup_onto_a_card_whose_own_costs_are_withheld(self, client, db, env):
        """The figure is the sum of the related cards' costs: the card it sits
        on need not show its own, which the row does not carry."""
        await create_card_type(
            db,
            key="ITComponent",
            fields_schema=[{"section": "g", "fields": [{"key": "costItc", "type": "cost"}]}],
        )
        await create_relation_type(
            db, key="relAppToITC", source_type_key="Application", target_type_key="ITComponent"
        )
        server = await create_card(
            db, card_type="ITComponent", name="Server", attributes={"costItc": 55}
        )
        await create_relation(
            db,
            type_key="relAppToITC",
            source_id=env["apps"]["Watched"].id,
            target_id=server.id,
        )
        body = await _get(
            client, env, "finance", TREEMAP, type="Application", aggregate="ITComponent:costItc"
        )
        [item] = body["items"]
        assert (item["name"], item["cost"]) == ("Watched", 55)
        assert item["attributes"] == {"tier": "gold", "critical": True}

    @pytest.mark.parametrize("who", ["finance", "admin"])
    async def test_an_item_carries_only_what_the_table_groups_by(self, client, env, who):
        """Not the whole attribute bag: the other cost fields, free text and
        multi-selects stay behind, for every reader."""
        body = await _get(client, env, who, TREEMAP, type="Application")
        assert len(body["items"]) == len(SHOWN if who == "finance" else ALL)
        for item in body["items"]:
            assert item["attributes"] == {"tier": "gold", "critical": True}
        assert "confidential remark" not in str(body)

    async def test_a_card_without_a_group_value_carries_no_key(self, client, db, env):
        await create_card(
            db, card_type="Application", name="Plain", attributes={"costTotalAnnual": 1}
        )
        body = await _get(client, env, "admin", TREEMAP, type="Application")
        [plain] = [i for i in body["items"] if i["name"] == "Plain"]
        assert plain["attributes"] == {}
