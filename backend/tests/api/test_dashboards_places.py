"""Integration tests for ``GET /dashboards/places`` — the map chart's cards
placed by a text field: one row per place, the head count summed over the
cards with nothing placed beneath them, ``beneath`` by name or path through
the reader's scope (a hidden parent answers as a missing one), the gate
(``reports.ea_dashboard``, ``costs.view`` for a cost size), the read scope
and the 400 codes."""

from __future__ import annotations

import re

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.card_type import CardType
from app.models.stakeholder import Stakeholder
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

URL = "/api/v1/dashboards/places"
SCHEMA = [
    {
        "section": "Organization Information",
        "fields": [
            {"key": "headCount", "type": "number"},
            {"key": "location", "type": "text"},
            {"key": "budget", "type": "cost"},
            {"key": "notes", "type": "multiline_text"},
        ],
    }
]
MAP = {"card_type": "Organization", "group_by": "card", "location": "location"}
SIZED = {**MAP, "size": "headCount"}


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="nobody", label="Nobody", permissions={"inventory.view": True})
    await create_card_type(
        db, key="Organization", label="Organization", fields_schema=SCHEMA, has_hierarchy=True
    )
    cards: dict = {}

    async def org(name, location, head, parent=None, **attrs):
        attributes = {"headCount": head, **attrs}
        if location is not None:
            attributes["location"] = location
        cards[name] = await create_card(
            db,
            card_type="Organization",
            name=name,
            attributes=attributes,
            parent_id=cards[parent].id if parent else None,
        )

    await org("Group", "Munich, Germany", 1000, budget=50)
    await org("Eng", "Munich, Germany", 300, "Group")
    await org("Eng Berlin", "Berlin, Germany", 100, "Eng")
    await org("Eng Munich", "München", 200, "Eng")
    await org("Sales", "Chicago, USA", 150, "Group")
    await org("Sales US", "Chicago, USA", 100, "Sales")
    await org("Sales CN", "Shanghai, China", 50, "Sales")
    await org("Lab", "Zzyzx Qwerty", 10, "Group")
    await org("Blank", None, 5, "Group")
    users = {
        role: await create_user(db, email=f"{role}@places.test", role=role)
        for role in ("admin", "member", "viewer", "nobody")
    }
    return {"cards": cards, **users}


def _id(env, name: str) -> str:
    return str(env["cards"][name].id)


def _summary(body) -> list[tuple[str, float, int]]:
    return [(p["name"], p["value"], p["count"]) for p in body["places"]]


class TestPlaces:
    async def test_one_dot_per_place_sized_by_the_leaves(self, client, env):
        r = await client.get(URL, params=SIZED, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        body = r.json()
        # Munich holds Group, Eng and Eng Munich: only Eng Munich has nothing
        # placed beneath it, so the dot is 200, not 1 500.
        assert _summary(body) == [
            ("Munich", 200, 3),
            ("Chicago", 100, 2),
            ("Berlin", 100, 1),
            ("Shanghai", 50, 1),
        ]
        munich = body["places"][0]
        assert munich["precision"] == "city"
        assert munich["country"] == "DE"
        assert munich["key"].startswith("city:")
        assert round(munich["lat"]) == 48 and round(munich["lng"]) == 12
        assert munich["cards"] == [
            {"id": _id(env, "Eng"), "name": "Eng"},
            {"id": _id(env, "Eng Munich"), "name": "Eng Munich"},
            {"id": _id(env, "Group"), "name": "Group"},
        ]
        assert body["unplaced"] == {"count": 1, "samples": ["Zzyzx Qwerty"]}
        assert body["no_location"] == 1
        assert body["total"] == 9
        assert "fiscal_year" not in body

    async def test_without_a_size_a_dot_counts_its_cards(self, client, env):
        r = await client.get(URL, params=MAP, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [
            ("Munich", 3, 3),
            ("Chicago", 2, 2),
            ("Berlin", 1, 1),
            ("Shanghai", 1, 1),
        ]

    async def test_beneath_keeps_one_parent_and_its_descendants(self, client, env):
        headers = auth_headers(env["viewer"])
        r = await client.get(URL, params={**SIZED, "beneath": "Eng"}, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        assert _summary(body) == [("Munich", 200, 2), ("Berlin", 100, 1)]
        assert body["total"] == 3
        assert body["unplaced"] == {"count": 0, "samples": []}
        assert body["no_location"] == 0

        r = await client.get(URL, params={**SIZED, "beneath": "Group / Sales"}, headers=headers)
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Chicago", 100, 2), ("Shanghai", 50, 1)]

    async def test_a_parent_alone_on_the_map_counts_its_own_size(self, client, env):
        """Beneath Sales US, the card is a leaf of itself."""
        r = await client.get(
            URL, params={**SIZED, "beneath": "Sales US"}, headers=auth_headers(env["viewer"])
        )
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Chicago", 100, 1)]

    async def test_an_ambiguous_parent_asks_for_the_path(self, client, db, env):
        await create_card(
            db,
            card_type="Organization",
            name="Eng",
            attributes={"location": "Paris, France"},
            parent_id=env["cards"]["Sales"].id,
        )
        headers = auth_headers(env["viewer"])
        r = await client.get(URL, params={**MAP, "beneath": "Eng"}, headers=headers)
        assert r.status_code == 400
        assert r.json()["detail"] == "places_parent_ambiguous"
        r = await client.get(URL, params={**MAP, "beneath": "Group / Sales / Eng"}, headers=headers)
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Paris", 1, 1)]

    async def test_a_missing_parent_is_400(self, client, env):
        r = await client.get(
            URL, params={**MAP, "beneath": "Nope"}, headers=auth_headers(env["viewer"])
        )
        assert r.status_code == 400
        assert r.json()["detail"] == "places_parent_not_found"

    async def test_a_hidden_parent_answers_as_a_missing_one(self, client, db, env):
        """Organization is denied to the viewer, who keeps Eng Berlin alone
        through a stakeholder role: Eng is hidden, so naming it answers
        exactly as a name that matches nothing, and the hidden cards are
        neither a dot, a name nor an id."""
        await create_stakeholder_role_def(
            db, card_type_key="Organization", key="responsible", permissions={"card.view": True}
        )
        db.add(
            Stakeholder(
                card_id=env["cards"]["Eng Berlin"].id, user_id=env["viewer"].id, role="responsible"
            )
        )
        ct = (await db.execute(select(CardType).where(CardType.key == "Organization"))).scalar_one()
        ct.role_permissions = {"viewer": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        headers = auth_headers(env["viewer"])

        hidden = await client.get(URL, params={**MAP, "beneath": "Eng"}, headers=headers)
        missing = await client.get(URL, params={**MAP, "beneath": "Nope"}, headers=headers)
        assert (hidden.status_code, hidden.json()) == (missing.status_code, missing.json())

        r = await client.get(URL, params=SIZED, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        assert _summary(body) == [("Berlin", 100, 1)]
        assert body["total"] == 1
        for name in ("Group", "Eng Munich", "Sales", "Lab", "Blank"):
            assert _id(env, name) not in r.text
            assert f'"{name}"' not in r.text
        # The control: an unrestricted reader resolves the parent and gets them.
        r = await client.get(
            URL, params={**MAP, "beneath": "Eng"}, headers=auth_headers(env["admin"])
        )
        assert r.status_code == 200
        assert r.json()["total"] == 3

    async def test_a_cost_size_needs_costs_view(self, client, env):
        params = {**MAP, "size": "budget"}
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 403
        r = await client.get(URL, params=params, headers=auth_headers(env["member"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert "fiscal_year" in body
        assert body["places"][0]["name"] == "Munich"

    async def test_a_cost_size_sums_only_what_is_live_this_fiscal_year(self, client, db, env):
        """Group's budget is the one cost at Munich (its children carry none,
        so they do not cancel it), and a Berlin unit retired in 2000 counts
        nothing: the dot is placed, with no value."""
        await create_card(
            db,
            card_type="Organization",
            name="Retired",
            attributes={"location": "Berlin, Germany", "budget": 999},
            lifecycle={"endOfLife": "2000-01-01"},
            parent_id=env["cards"]["Eng"].id,
        )
        r = await client.get(
            URL, params={**MAP, "size": "budget"}, headers=auth_headers(env["member"])
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert ("Munich", 50, 3) in _summary(body)
        assert ("Berlin", 0, 2) in _summary(body)
        # A card id is random hex and now and then spells "999" itself, so the
        # amount is looked for in the payload with the ids taken out.
        ids = [card["id"] for place in body["places"] for card in place["cards"]]
        assert "999" not in re.sub("|".join(ids), "", r.text)

    async def test_a_child_without_a_size_does_not_cancel_its_parent(self, client, db, env):
        await create_card(
            db,
            card_type="Organization",
            name="Sales CN Ops",
            attributes={"location": "Shanghai, China"},
            parent_id=env["cards"]["Sales CN"].id,
        )
        r = await client.get(URL, params=SIZED, headers=auth_headers(env["viewer"]))
        assert r.status_code == 200, r.text
        assert ("Shanghai", 50, 2) in _summary(r.json())

    async def test_a_root_is_its_bare_name_beside_a_nested_namesake(self, client, db, env):
        await create_card(
            db,
            card_type="Organization",
            name="Group",
            attributes={"location": "Paris, France"},
            parent_id=env["cards"]["Sales"].id,
        )
        headers = auth_headers(env["viewer"])
        r = await client.get(URL, params={**MAP, "beneath": "Group"}, headers=headers)
        assert r.status_code == 200, r.text
        assert r.json()["total"] == 10
        r = await client.get(
            URL, params={**MAP, "beneath": "Group / Sales / Group"}, headers=headers
        )
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Paris", 1, 1)]

    async def test_a_path_skips_an_ancestor_the_reader_cannot_see(self, client, db, env):
        """The viewer reads Group and Eng Berlin through stakeholder roles,
        not Eng between them: Eng Berlin's path is "Group / Eng Berlin", as
        its Hierarchy section shows it, and a path through the hidden Eng
        matches nothing — so its name cannot be probed for."""
        await create_stakeholder_role_def(
            db, card_type_key="Organization", key="responsible", permissions={"card.view": True}
        )
        for name in ("Group", "Eng Berlin"):
            db.add(
                Stakeholder(
                    card_id=env["cards"][name].id, user_id=env["viewer"].id, role="responsible"
                )
            )
        ct = (await db.execute(select(CardType).where(CardType.key == "Organization"))).scalar_one()
        ct.role_permissions = {"viewer": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        headers = auth_headers(env["viewer"])

        r = await client.get(URL, params={**MAP, "beneath": "Group / Eng Berlin"}, headers=headers)
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Berlin", 1, 1)]
        r = await client.get(
            URL, params={**MAP, "beneath": "Group / Eng / Eng Berlin"}, headers=headers
        )
        assert (r.status_code, r.json()["detail"]) == (400, "places_parent_not_found")
        r = await client.get(URL, params={**MAP, "beneath": "Group"}, headers=headers)
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Berlin", 1, 1), ("Munich", 1, 1)]
        assert _id(env, "Eng") not in r.text

    async def test_a_reader_without_the_inventory_resolves_the_parent(self, client, db, env):
        """The map is a report: a role holding the dashboard but not the
        inventory still reads the cards, and names a parent, in module mode."""
        await create_role(
            db, key="reporter", label="Reporter", permissions={"reports.ea_dashboard": True}
        )
        reporter = await create_user(db, email="reporter@places.test", role="reporter")
        r = await client.get(
            URL, params={**SIZED, "beneath": "Group / Sales"}, headers=auth_headers(reporter)
        )
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Chicago", 100, 2), ("Shanghai", 50, 1)]

    async def test_an_archived_parent_is_not_found(self, client, db, env):
        await create_card(
            db,
            card_type="Organization",
            name="Old Division",
            attributes={"location": "Berlin, Germany"},
            status="ARCHIVED",
        )
        r = await client.get(
            URL, params={**MAP, "beneath": "Old Division"}, headers=auth_headers(env["viewer"])
        )
        assert (r.status_code, r.json()["detail"]) == (400, "places_parent_not_found")

    async def test_an_ancestor_of_another_type_is_part_of_the_path(self, client, db, env):
        """A card's path reads past its own type, as its Hierarchy section
        does; the other type's card is in the path but is no parent to pick."""
        await create_card_type(db, key="Region", label="Region", has_hierarchy=True)
        region = await create_card(db, card_type="Region", name="EMEA")
        await create_card(
            db,
            card_type="Organization",
            name="Field Office",
            attributes={"location": "Paris, France", "headCount": 7},
            parent_id=region.id,
        )
        headers = auth_headers(env["viewer"])
        r = await client.get(
            URL, params={**SIZED, "beneath": "EMEA / Field Office"}, headers=headers
        )
        assert r.status_code == 200, r.text
        assert _summary(r.json()) == [("Paris", 7, 1)]
        r = await client.get(URL, params={**SIZED, "beneath": "EMEA"}, headers=headers)
        assert (r.status_code, r.json()["detail"]) == (400, "places_parent_not_found")

    async def test_needs_the_dashboard_permission(self, client, env):
        r = await client.get(URL, params=MAP, headers=auth_headers(env["nobody"]))
        assert r.status_code == 403

    async def test_requires_authentication(self, client, env):
        r = await client.get(URL, params=MAP)
        assert r.status_code == 401

    @pytest.mark.parametrize(
        "params",
        [
            {k: v for k, v in MAP.items() if k != "location"},
            {**MAP, "location": ""},
            {**MAP, "location": "l" * 101},
            {**MAP, "size": "s" * 101},
            {**MAP, "beneath": "b" * 301},
        ],
    )
    async def test_parameters_are_bounded(self, client, env, params):
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 422

    @pytest.mark.parametrize(
        ("params", "detail"),
        [
            ({**MAP, "location": "nope"}, "unknown_location_field"),
            ({**MAP, "location": "headCount"}, "unknown_location_field"),
            ({**MAP, "location": "notes"}, "unknown_location_field"),
            ({**MAP, "size": "location"}, "unknown_field"),
            ({**MAP, "size": "nope"}, "unknown_field"),
            ({**MAP, "size": ""}, "invalid_size_field"),
            ({**MAP, "beneath": "   "}, "places_invalid_beneath"),
            ({**MAP, "card_type": None}, "places_need_card_type"),
            ({**MAP, "card_type": "Nope"}, "unknown_card_type"),
            ({**MAP, "group_by": "type"}, "places_need_card_dimension"),
            ({**MAP, "group_by_2": "subtype"}, "places_second_dimension"),
            ({**MAP, "metric": "sum", "metric_field": "headCount"}, "places_need_count"),
            ({**MAP, "relation_type": "r"}, "places_relation_type"),
        ],
    )
    async def test_rejected_queries_are_400(self, client, env, params, detail):
        params = {k: v for k, v in params.items() if v is not None}
        r = await client.get(URL, params=params, headers=auth_headers(env["viewer"]))
        assert r.status_code == 400, r.text
        assert r.json()["detail"] == detail
