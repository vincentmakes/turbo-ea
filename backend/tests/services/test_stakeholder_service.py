"""``stakeholder_service``: the role-label lookup the History events share, and
the removal of a deleted user's assignments (#1527).

``test_stakeholder_service_roles_by_type.py`` covers the role readers.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models.event import Event
from app.models.stakeholder import Stakeholder
from app.services.stakeholder_service import remove_user_assignments, role_label_for
from tests.conftest import (
    create_card,
    create_card_type,
    create_stakeholder_role_def,
    create_user,
)

LABELS = {"Application": {"owner": "Business Owner"}, "Bare": {}}


# ── role_label_for ──────────────────────────────────────────────────────


def test_a_defined_role_is_named_by_its_label():
    assert role_label_for(LABELS, "Application", "owner") == "Business Owner"


def test_a_role_the_type_does_not_define_is_named_by_its_key():
    assert role_label_for(LABELS, "Application", "ghost") == "ghost"
    assert role_label_for(LABELS, "Bare", "owner") == "owner"


def test_a_type_the_map_does_not_hold_names_the_role_by_its_key():
    assert role_label_for(LABELS, "Retired", "owner") == "owner"


# ── remove_user_assignments ─────────────────────────────────────────────


@pytest.fixture
async def env(db):
    await create_card_type(db, key="Application", label="Application")
    await create_stakeholder_role_def(db, card_type_key="Application", key="owner", label="Owner")
    await create_stakeholder_role_def(
        db, card_type_key="Application", key="responsible", label="Accountable"
    )
    # No definition row: the two default roles stand in.
    await create_card_type(db, key="Bare", label="Bare")
    # Hidden: not among the types whose roles are read at all.
    await create_card_type(db, key="Retired", label="Retired", is_hidden=True)
    actor = await create_user(db, email="admin@test.com", role="admin")
    leaver = await create_user(db, email="leaver@test.com", display_name="Lee")
    return actor, leaver


async def _hold(db, user, card, *roles):
    for role in roles:
        db.add(Stakeholder(card_id=card.id, user_id=user.id, role=role))
    await db.flush()


async def _removed(db):
    rows = await db.execute(
        select(Event.card_id, Event.user_id, Event.data)
        .where(Event.event_type == "stakeholder.removed")
        .order_by(Event.created_at)
    )
    return rows.all()


async def test_each_removal_is_evented_by_the_acting_user_with_the_role_label(db, env):
    actor, leaver = env
    app = await create_card(db, card_type="Application", name="App")
    bare = await create_card(db, card_type="Bare", name="Bare card")
    retired = await create_card(db, card_type="Retired", name="Old card")
    await _hold(db, leaver, app, "owner", "ghost")
    await _hold(db, leaver, bare, "responsible", "ghost")
    await _hold(db, leaver, retired, "owner")

    touched = await remove_user_assignments(db, [leaver], actor_id=actor.id)

    assert touched == {app.id, bare.id, retired.id}
    events = await _removed(db)
    assert {(cid, data["role"]): data["role_label"] for cid, _, data in events} == {
        (app.id, "owner"): "Owner",
        # Not a role of the type: its key names it.
        (app.id, "ghost"): "ghost",
        # A type without definition rows is labelled from the defaults.
        (bare.id, "responsible"): "Responsible",
        (bare.id, "ghost"): "ghost",
        # A hidden type's roles are not read: the key names it.
        (retired.id, "owner"): "owner",
    }
    assert {uid for _, uid, _ in events} == {actor.id}
    assert {data["user_display_name"] for _, _, data in events} == {"Lee"}
    left = await db.execute(select(Stakeholder).where(Stakeholder.user_id == leaver.id))
    assert left.all() == []


async def test_removals_are_evented_card_by_card_then_role_by_role(db, env):
    actor, leaver = env
    first = await create_card(db, card_type="Application", name="First")
    second = await create_card(db, card_type="Application", name="Second")
    # Held in the reverse of the event order, on both cards.
    for card in (second, first):
        await _hold(db, leaver, card, "responsible", "owner")

    await remove_user_assignments(db, [leaver], actor_id=actor.id)

    by_id = sorted([first.id, second.id])
    assert [(cid, data["role"]) for cid, _, data in await _removed(db)] == [
        (by_id[0], "owner"),
        (by_id[0], "responsible"),
        (by_id[1], "owner"),
        (by_id[1], "responsible"),
    ]


async def test_no_users_and_no_assignments_touch_nothing(db, env):
    actor, leaver = env
    assert await remove_user_assignments(db, [], actor_id=actor.id) == set()
    assert await remove_user_assignments(db, [leaver], actor_id=actor.id) == set()
    assert await _removed(db) == []
