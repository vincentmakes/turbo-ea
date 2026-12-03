"""Who holds which stakeholder role on the cards of a portfolio-style payload,
for the Stakeholders filter: what is attached, what is left out, and who gets
none of it."""

from __future__ import annotations

import pytest

from app.models.stakeholder import Stakeholder
from app.services import stakeholder_filter_data as sfd
from app.services.permission_service import PermissionService
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)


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
async def world(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="watcher",
        label="Watcher",
        permissions={"inventory.view": True, "stakeholders.view": True},
    )
    await create_role(db, key="reader", label="Reader", permissions={"inventory.view": True})
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_stakeholder_role_def(
        db,
        key="sponsor",
        label="Executive Sponsor",
        sort_order=0,
        translations={"label": {"de": "Sponsor"}},
    )
    await create_stakeholder_role_def(db, key="owner", label="Owner", sort_order=1)
    await create_stakeholder_role_def(
        db, key="retired", label="Retired", sort_order=2, is_archived=True
    )
    users = {
        "admin": await create_user(db, email="admin@test.com", role="admin", display_name="Admin"),
        "watcher": await create_user(
            db, email="watcher@test.com", role="watcher", display_name="Watcher"
        ),
        "reader": await create_user(
            db, email="reader@test.com", role="reader", display_name="Reader"
        ),
        # A lower-case name before an upper-case one: only a case-insensitive
        # sort puts "anna" first.
        "anna": await create_user(db, email="anna@test.com", role="reader", display_name="anna"),
        "ben": await create_user(db, email="ben@test.com", role="reader", display_name="Ben"),
        "carla": await create_user(db, email="carla@test.com", role="reader", display_name="Carla"),
        "dan": await create_user(db, email="dan@test.com", role="reader", display_name="Dan"),
    }
    billing = await create_card(db, card_type="Application", name="Billing")
    ledger = await create_card(db, card_type="Application", name="Ledger")
    hidden = await create_card(db, card_type="Application", name="Not in payload")
    archived = await create_card(db, card_type="Application", name="Gone", status="ARCHIVED")
    server = await create_card(db, card_type="ITComponent", name="Server")
    return {
        "users": users,
        "billing": billing,
        "ledger": ledger,
        "hidden": hidden,
        "archived": archived,
        "server": server,
    }


async def _assign(db, card, user, role):
    db.add(Stakeholder(card_id=card.id, user_id=user.id, role=role))
    await db.flush()


def _payload(*cards):
    return {"items": [{"id": str(c.id), "name": c.name} for c in cards], "tag_groups": []}


ROLES = [
    {"key": "sponsor", "label": "Executive Sponsor", "translations": {"label": {"de": "Sponsor"}}},
    {"key": "owner", "label": "Owner", "translations": {}},
]


async def _populate(db, world):
    u = world["users"]
    await _assign(db, world["billing"], u["anna"], "sponsor")
    await _assign(db, world["billing"], u["ben"], "sponsor")
    await _assign(db, world["billing"], u["anna"], "owner")
    await _assign(db, world["ledger"], u["anna"], "sponsor")
    # an archived role: left out of the items and of the people
    await _assign(db, world["ledger"], u["dan"], "retired")
    # an unknown role key
    await _assign(db, world["ledger"], u["dan"], "ghost")
    # a role on a card the payload does not carry
    await _assign(db, world["hidden"], u["carla"], "sponsor")
    await _assign(db, world["archived"], u["carla"], "owner")
    # another type's card
    await _assign(db, world["server"], u["carla"], "sponsor")


def _expected(world):
    u = world["users"]
    anna, ben = str(u["anna"].id), str(u["ben"].id)
    return {
        "items": [
            {
                "id": str(world["billing"].id),
                "name": "Billing",
                "stakeholders": {"sponsor": sorted([anna, ben]), "owner": [anna]},
            },
            {
                "id": str(world["ledger"].id),
                "name": "Ledger",
                "stakeholders": {"sponsor": [anna]},
            },
        ],
        "tag_groups": [],
        "stakeholder_roles": ROLES,
        # sorted by display name ignoring case, each person once
        "stakeholder_people": [
            {"id": anna, "display_name": "anna"},
            {"id": ben, "display_name": "Ben"},
        ],
    }


@pytest.mark.parametrize("who", ["admin", "watcher"])
async def test_a_reader_who_sees_stakeholders_gets_the_three_keys(db, world, who):
    await _populate(db, world)
    got = await sfd.with_stakeholder_filter_data(
        db, world["users"][who], _payload(world["billing"], world["ledger"]), "Application"
    )
    assert got == _expected(world)


async def test_without_the_permission_the_payload_is_returned_unchanged(db, world):
    await _populate(db, world)
    payload = _payload(world["billing"], world["ledger"])
    got = await sfd.with_stakeholder_filter_data(
        db, world["users"]["reader"], payload, "Application"
    )
    assert got is payload
    assert got == _payload(world["billing"], world["ledger"])


async def test_a_per_type_view_deny_takes_the_keys_away(db, world):
    from sqlalchemy import select

    from app.models.card_type import CardType

    await _populate(db, world)
    ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
    ct.role_permissions = {"watcher": {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()
    payload = _payload(world["billing"])
    got = await sfd.with_stakeholder_filter_data(
        db, world["users"]["watcher"], payload, "Application"
    )
    assert got == _payload(world["billing"])
    assert "stakeholder_roles" not in got


async def test_nobody_assigned_still_lists_the_roles(db, world):
    got = await sfd.with_stakeholder_filter_data(
        db, world["users"]["admin"], _payload(world["billing"]), "Application"
    )
    assert got == {
        "items": [{"id": str(world["billing"].id), "name": "Billing", "stakeholders": {}}],
        "tag_groups": [],
        "stakeholder_roles": ROLES,
        "stakeholder_people": [],
    }


async def test_load_reads_active_cards_of_the_type_only(db, world):
    await _populate(db, world)
    got = await sfd.load_stakeholder_assignments(db, "Application")
    u = world["users"]
    names = {str(v.id): v.display_name for v in u.values()}
    assert sorted((card, role, names[user], name) for card, role, user, name in got) == sorted(
        [
            (str(world["billing"].id), "sponsor", "anna", "anna"),
            (str(world["billing"].id), "sponsor", "Ben", "Ben"),
            (str(world["billing"].id), "owner", "anna", "anna"),
            (str(world["ledger"].id), "sponsor", "anna", "anna"),
            (str(world["ledger"].id), "retired", "Dan", "Dan"),
            (str(world["ledger"].id), "ghost", "Dan", "Dan"),
            (str(world["hidden"].id), "sponsor", "Carla", "Carla"),
        ]
    )


def test_attach_is_pure_and_dedups():
    payload = {"items": [{"id": "c1"}, {"id": "c2"}]}
    roles = [
        {"key": "sponsor", "label": "Sponsor", "translations": None, "color": "#000"},
        {"key": "owner", "label": "", "description": "x"},
    ]
    assignments = [
        # Left out, and the read goes on past them.
        ("c3", "owner", "u4", "Out of payload"),
        ("c2", "nope", "u5", "Unknown role"),
        ("c1", "sponsor", "u2", "Zed"),
        ("c1", "sponsor", "u2", "Zed"),
        # Two people of one name, the larger id first.
        ("c2", "owner", "u3", "Amy"),
        ("c2", "owner", "u1", "Amy"),
    ]
    got = sfd.attach_stakeholder_filter_data(payload, roles, assignments)
    assert got == {
        "items": [
            {"id": "c1", "stakeholders": {"sponsor": ["u2"]}},
            {"id": "c2", "stakeholders": {"owner": ["u1", "u3"]}},
        ],
        "stakeholder_roles": [
            {"key": "sponsor", "label": "Sponsor", "translations": {}},
            {"key": "owner", "label": "owner", "translations": {}},
        ],
        # same display name: ordered by id
        "stakeholder_people": [
            {"id": "u1", "display_name": "Amy"},
            {"id": "u3", "display_name": "Amy"},
            {"id": "u2", "display_name": "Zed"},
        ],
    }
    # the input is not changed
    assert payload == {"items": [{"id": "c1"}, {"id": "c2"}]}


def test_a_malformed_legacy_role_list_is_skipped_not_a_crash():
    """``roles_for_type`` hands a type's legacy JSONB list through as stored;
    an entry that is not an object, or has no key, is left out."""
    payload = {"items": [{"id": "c1"}]}
    roles = [{"key": "a"}, "responsible", {"label": "No key"}]
    got = sfd.attach_stakeholder_filter_data(
        payload, roles, [("c1", "a", "u1", "Amy"), ("c1", "responsible", "u2", "Bo")]
    )
    assert got["stakeholder_roles"] == [{"key": "a", "label": "a", "translations": {}}]
    assert got["items"] == [{"id": "c1", "stakeholders": {"a": ["u1"]}}]
    assert got["stakeholder_people"] == [{"id": "u1", "display_name": "Amy"}]


def test_an_unhashable_or_empty_role_key_is_skipped_not_a_crash():
    """A legacy entry whose key is a list (unhashable) or an empty string is
    no role: it is left out, never a ``TypeError``."""
    payload = {"items": [{"id": "c1"}]}
    roles = [{"key": ["x"]}, {"key": ""}, {"key": "a"}]
    got = sfd.attach_stakeholder_filter_data(payload, roles, [("c1", "a", "u1", "Amy")])
    assert got["stakeholder_roles"] == [{"key": "a", "label": "a", "translations": {}}]
    assert got["items"] == [{"id": "c1", "stakeholders": {"a": ["u1"]}}]


@pytest.mark.parametrize(
    "assignment",
    [
        # A known role on a card the payload does not carry.
        ("c9", "owner", "u9", "Outsider"),
        # An item of the payload, a role the type does not have.
        ("c1", "ghost", "u9", "Outsider"),
    ],
)
def test_either_mismatch_alone_leaves_an_assignment_out(assignment):
    """Card AND role must both be known: one of the two is not enough."""
    got = sfd.attach_stakeholder_filter_data(
        {"items": [{"id": "c1"}]}, [{"key": "owner"}], [assignment]
    )
    assert got["items"] == [{"id": "c1", "stakeholders": {}}]
    assert got["stakeholder_people"] == []
