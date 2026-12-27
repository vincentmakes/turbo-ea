"""The BPM reports that hand out card and relation attributes: a reader who may
not see a card's costs gets the attributes without them, and everything else."""

from __future__ import annotations

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from app.models.stakeholder import Stakeholder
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

BPM = "/api/v1/reports/bpm"
REL_FULL, REL_BARE = {"relCost": 11, "note": "n"}, {"note": "n"}


@pytest.fixture
async def env(db):
    """Two processes and one card of every type they link to, each with a cost
    and a plain attribute. ``owner`` is a viewer holding a role that shows
    costs on the Order process, on its capability and on its value stream."""
    assert VIEWER_PERMISSIONS["reports.bpm_dashboard"] is True
    assert VIEWER_PERMISSIONS["costs.view"] is False
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    for key in ("BusinessProcess", "BusinessCapability", "BusinessContext", "Application"):
        await create_card_type(
            db,
            key=key,
            has_hierarchy=True,
            fields_schema=[
                {
                    "section": "g",
                    "fields": [
                        {"key": "costRun", "type": "cost"},
                        {"key": "maturity", "type": "text"},
                    ],
                }
            ],
        )
    await create_card_type(db, key="Organization")
    for key, target in (
        ("relProcessToBC", "BusinessCapability"),
        ("relProcessToApp", "Application"),
        ("relProcessDependency", "BusinessProcess"),
        ("relProcessToBizCtx", "BusinessContext"),
        ("relProcessToOrg", "Organization"),
    ):
        await create_relation_type(
            db,
            key=key,
            source_type_key="BusinessProcess",
            target_type_key=target,
            attributes_schema=[{"key": "relCost", "type": "cost"}, {"key": "note", "type": "text"}],
        )
    for key in ("BusinessProcess", "BusinessCapability", "BusinessContext"):
        await create_stakeholder_role_def(
            db,
            card_type_key=key,
            key="responsible",
            permissions={"card.view": True, "card.view_costs": True},
        )
    users = {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "viewer": await create_user(db, email="viewer@test.com", role="viewer"),
        "owner": await create_user(db, email="owner@test.com", role="viewer"),
    }

    async def card(card_type, name, **kw):
        attributes = {"costRun": 7, "maturity": "managed"}
        return await create_card(db, card_type=card_type, name=name, attributes=attributes, **kw)

    order = await card("BusinessProcess", "Order")
    ship = await card("BusinessProcess", "Ship")
    sales = await card("BusinessCapability", "Sales")
    logistics = await card("BusinessCapability", "Logistics")
    crm = await card("Application", "CRM")
    stream = await card("BusinessContext", "Stream", subtype="valueStream")
    other_stream = await card("BusinessContext", "Other", subtype="valueStream")
    org = await create_card(db, card_type="Organization", name="Org")
    for key, source, target in (
        ("relProcessToBC", order, sales),
        ("relProcessToBC", ship, logistics),
        ("relProcessToApp", order, crm),
        ("relProcessToApp", ship, crm),
        ("relProcessDependency", order, ship),
        ("relProcessToBizCtx", order, stream),
        ("relProcessToOrg", order, org),
    ):
        await create_relation(
            db, type_key=key, source_id=source.id, target_id=target.id, attributes=REL_FULL
        )
    for held in (order, sales, stream):
        db.add(Stakeholder(card_id=held.id, user_id=users["owner"].id, role="responsible"))
    await db.flush()
    names = {str(c.id): c.name for c in (order, ship, sales, logistics, crm, stream, other_stream)}
    return {**users, "names": names, "org": str(org.id), "stream": str(stream.id)}


async def _get(client, env, who, path):
    resp = await client.get(f"{BPM}/{path}", headers=auth_headers(env[who]))
    assert resp.status_code == 200, resp.text
    return resp.json()


FULL, BARE = {"costRun": 7, "maturity": "managed"}, {"maturity": "managed"}
# who -> what they get of the card they hold a role on, and of the other
READERS = [("viewer", False, False), ("owner", True, False), ("admin", True, True)]


@pytest.mark.parametrize(("who", "held", "other"), READERS)
@pytest.mark.parametrize("matrix", ["capability-process-matrix", "process-application-matrix"])
async def test_a_matrix_cell_follows_the_process_it_starts_from(
    client, env, matrix, who, held, other
):
    body = await _get(client, env, who, matrix)
    cells = {env["names"][c["process_id"]]: c["attributes"] for c in body["cells"]}
    assert cells == {
        "Order": REL_FULL if held else REL_BARE,
        "Ship": REL_FULL if other else REL_BARE,
    }


@pytest.mark.parametrize(("who", "held", "other"), READERS)
async def test_the_dependency_nodes(client, env, who, held, other):
    body = await _get(client, env, who, "process-dependencies")
    assert {n["name"]: n["attributes"] for n in body["nodes"]} == {
        "Order": FULL if held else BARE,
        "Ship": FULL if other else BARE,
    }
    assert len(body["edges"]) == 1


@pytest.mark.parametrize(("who", "held", "other"), READERS)
async def test_the_capability_heatmap(client, env, who, held, other):
    body = await _get(client, env, who, "capability-heatmap?metric=maturity")
    assert {i["name"]: (i["metric_value"], i["attributes"]) for i in body["items"]} == {
        "Sales": (2, FULL if held else BARE),
        "Logistics": (2, FULL if other else BARE),
    }


@pytest.mark.parametrize(("who", "held", "other"), READERS)
async def test_the_value_stream_matrix(client, env, who, held, other):
    body = await _get(client, env, who, "value-stream-matrix")
    [placed] = body["cells"][env["org"]][env["stream"]]
    [unassigned] = body["unassigned"]
    assert (placed["name"], placed["attributes"]) == ("Order", FULL if held else BARE)
    assert (unassigned["name"], unassigned["attributes"]) == ("Ship", FULL if other else BARE)
    assert {c["name"]: c["attributes"] for c in body["contexts"]} == {
        "Stream": FULL if held else BARE,
        "Other": FULL if other else BARE,
    }
