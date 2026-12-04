"""The extracted card write service (B0): REST-parity semantics callable
without a request, plus the actor model the extension bridge builds on.

The REST routes' own API tests remain the authoritative behaviour pin —
they now exercise these code paths through the routes. These tests cover
what the routes cannot: calling the service directly, and calling it as a
non-user actor (``user_id=None``, ``ext_key`` set) the way the extension
data bridge does.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.models.event import Event
from app.models.notification import Notification
from app.models.relation import Relation
from app.models.stakeholder import Stakeholder
from app.services import card_write_service as svc
from app.services.card_write_service import WriteActor
from tests.conftest import (
    create_card,
    create_card_type,
    create_relation_type,
    create_user,
)

USER_ACTOR_EMAIL = "writer@test.com"


@pytest.fixture
async def env(db):
    await create_card_type(
        db,
        key="Application",
        label="Application",
        fields_schema=[
            {
                "section": "Main",
                "fields": [
                    {"key": "website", "label": "Website", "type": "url"},
                    {
                        "key": "criticality",
                        "label": "Criticality",
                        "type": "single_select",
                        "options": [{"key": "high", "label": "High"}],
                    },
                ],
            }
        ],
    )
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(db, key="app_to_itc")
    user = await create_user(db, email=USER_ACTOR_EMAIL)
    return {"user": user}


def ext_actor() -> WriteActor:
    return WriteActor(user_id=None, display_name="Sample Connector", ext_key="sample-connector")


class TestCreateCard:
    async def test_create_as_user_actor(self, db, env):
        actor = WriteActor.from_user(env["user"])
        card = await svc.create_card(db, actor, type_key="Application", name="Billing")
        assert card.id is not None
        assert card.created_by == env["user"].id
        assert card.approval_status == "DRAFT"

    async def test_create_as_extension_actor_stamps_events(self, db, env):
        card = await svc.create_card(db, ext_actor(), type_key="Application", name="From Ext")
        assert card.created_by is None
        await db.flush()
        events = (await db.execute(select(Event).where(Event.card_id == card.id))).scalars().all()
        assert events, "card.created event must be persisted"
        assert all(e.data.get("ext") == "sample-connector" for e in events)

    async def test_user_actor_events_carry_no_ext_stamp(self, db, env):
        actor = WriteActor.from_user(env["user"])
        card = await svc.create_card(db, actor, type_key="Application", name="Human Made")
        await db.flush()
        events = (await db.execute(select(Event).where(Event.card_id == card.id))).scalars().all()
        assert events and all("ext" not in (e.data or {}) for e in events)

    async def test_validation_matches_rest(self, db, env):
        actor = ext_actor()
        with pytest.raises(HTTPException) as exc:
            await svc.create_card(
                db,
                actor,
                type_key="Application",
                name="Bad URL",
                attributes={"website": "javascript:alert(1)"},
            )
        assert exc.value.status_code == 422
        with pytest.raises(HTTPException) as exc:
            await svc.create_card(
                db,
                actor,
                type_key="Application",
                name="Bad Option",
                attributes={"criticality": "nope"},
            )
        assert exc.value.status_code == 422

    async def test_sibling_name_uniqueness(self, db, env):
        actor = ext_actor()
        await svc.create_card(db, actor, type_key="Application", name="Twin")
        with pytest.raises(HTTPException):
            await svc.create_card(db, actor, type_key="Application", name="Twin")

    async def test_dry_run_emits_no_events(self, db, env):
        card = await svc.create_card(
            db, ext_actor(), type_key="Application", name="Preview Only", dry_run=True
        )
        events = (await db.execute(select(Event).where(Event.card_id == card.id))).scalars().all()
        assert events == []


class TestUpdateCard:
    async def test_update_merges_and_reports_change(self, db, env):
        card = await create_card(db, card_type="Application", name="Before")
        changed = await svc.update_card(db, ext_actor(), card, {"name": "After"})
        assert changed is True
        assert card.name == "After"
        assert card.updated_by is None  # extension actor has no user id

    async def test_noop_update_reports_unchanged(self, db, env):
        card = await create_card(db, card_type="Application", name="Same")
        assert await svc.update_card(db, ext_actor(), card, {"name": "Same"}) is False

    async def test_approval_breaks_on_substantive_change(self, db, env):
        card = await create_card(
            db, card_type="Application", name="Approved", approval_status="APPROVED"
        )
        await svc.update_card(db, ext_actor(), card, {"description": "new"})
        assert card.approval_status == "BROKEN"

    async def test_select_validation_on_update(self, db, env):
        card = await create_card(db, card_type="Application", name="Sel")
        with pytest.raises(HTTPException):
            await svc.update_card(db, ext_actor(), card, {"attributes": {"criticality": "bad"}})


class TestArchive:
    async def test_archive_set_flips_and_stamps(self, db, env):
        card = await create_card(db, card_type="Application", name="Retiring")
        flipped, children, related = await svc.archive_card_set(
            db,
            ext_actor(),
            card,
            child_strategy=None,
            descendants=[],
            related_card_ids=[],
            full_affected=[],
            direct_children=[],
        )
        assert [c.id for c in flipped] == [card.id]
        assert card.status == "ARCHIVED"
        assert children == [] and related == []
        events = (
            (
                await db.execute(
                    select(Event).where(
                        Event.card_id == card.id, Event.event_type == "card.archived"
                    )
                )
            )
            .scalars()
            .all()
        )
        assert events and events[0].data.get("ext") == "sample-connector"


async def _restored_events(db) -> list[Event]:
    rows = await db.execute(select(Event).where(Event.event_type == "card.restored"))
    return list(rows.scalars().all())


class TestRestoreCardSet:
    """``restore_card_set`` — the restore route's logic, passengers included."""

    async def _archived(self, db, name: str):
        from datetime import datetime, timezone

        card = await create_card(db, card_type="Application", name=name, status="ARCHIVED")
        card.archived_at = datetime.now(timezone.utc)
        await db.flush()
        return card

    async def test_passengers_are_restored_with_an_event_each(self, db, env):
        user = env["user"]
        primary = await self._archived(db, "Primary")
        first = await self._archived(db, "First")
        second = await self._archived(db, "Second")
        restored = await svc.restore_card_set(
            db, WriteActor.from_user(user), primary, passenger_ids=[first.id, second.id]
        )
        assert sorted(restored) == sorted([first.id, second.id])
        assert len(restored) == 2
        for card in (primary, first, second):
            await db.refresh(card)
            assert (card.status, card.archived_at, card.updated_by) == ("ACTIVE", None, user.id)
        events = await _restored_events(db)
        assert sorted((e.card_id, e.user_id) for e in events) == sorted(
            (c.id, user.id) for c in (primary, first, second)
        )
        by_card = {e.card_id: e.data for e in events}
        assert by_card[first.id] == {"id": str(first.id), "type": "Application", "name": "First"}
        assert by_card[second.id]["name"] == "Second"

    async def test_an_extension_actor_stamps_every_event(self, db, env):
        primary = await self._archived(db, "Primary")
        passenger = await self._archived(db, "Passenger")
        restored = await svc.restore_card_set(
            db, ext_actor(), primary, passenger_ids=(passenger.id,)
        )
        assert restored == [passenger.id]
        await db.refresh(passenger)
        assert passenger.updated_by is None
        events = await _restored_events(db)
        assert sorted(e.card_id for e in events) == sorted([primary.id, passenger.id])
        assert all(e.data.get("ext") == "sample-connector" for e in events)
        assert all(e.user_id is None for e in events)

    async def test_a_passenger_that_is_not_archived_is_left_alone(self, db, env):
        primary = await self._archived(db, "Primary")
        live = await create_card(db, card_type="Application", name="Live")
        archived = await self._archived(db, "Archived")
        restored = await svc.restore_card_set(
            db, ext_actor(), primary, passenger_ids=[live.id, archived.id]
        )
        assert restored == [archived.id]
        assert live.id not in {e.card_id for e in await _restored_events(db)}
        await db.refresh(live)
        assert live.status == "ACTIVE"

    async def test_an_archived_card_outside_the_passengers_stays_archived(self, db, env):
        primary = await self._archived(db, "Primary")
        passenger = await self._archived(db, "Passenger")
        bystander = await self._archived(db, "Bystander")
        restored = await svc.restore_card_set(
            db, ext_actor(), primary, passenger_ids=[passenger.id]
        )
        assert restored == [passenger.id]
        await db.refresh(bystander)
        assert bystander.status == "ARCHIVED"
        assert bystander.archived_at is not None
        assert bystander.id not in {e.card_id for e in await _restored_events(db)}

    async def test_without_passengers_only_the_primary_comes_back(self, db, env):
        primary = await self._archived(db, "Primary")
        other = await self._archived(db, "Other")
        assert await svc.restore_card_set(db, ext_actor(), primary) == []
        await db.refresh(other)
        assert other.status == "ARCHIVED"
        assert [e.card_id for e in await _restored_events(db)] == [primary.id]


class TestDeleteRelation:
    async def test_each_end_event_names_both_cards(self, db, env):
        app = await create_card(db, card_type="Application", name="Src App")
        itc = await create_card(db, card_type="ITComponent", name="Tgt ITC")
        rel, _, _ = await svc.upsert_relation(
            db, ext_actor(), type_key="app_to_itc", source_id=app.id, target_id=itc.id,
            dry_run=True,
        )  # fmt: skip
        await svc.delete_relation(db, ext_actor(), rel)
        rows = await db.execute(select(Event).where(Event.event_type == "relation.deleted"))
        by_card = {e.card_id: e.data for e in rows.scalars().all()}
        assert set(by_card) == {app.id, itc.id}
        for data in by_card.values():
            assert (data["source_name"], data["source_type"]) == ("Src App", "Application")
            assert (data["target_name"], data["target_type"]) == ("Tgt ITC", "ITComponent")
        assert by_card[app.id]["peer_name"] == "Tgt ITC"
        assert by_card[app.id]["summary"].endswith("→ Tgt ITC")
        assert by_card[itc.id]["peer_name"] == "Src App"
        assert by_card[itc.id]["summary"].endswith("← Src App")
        assert (await db.execute(select(Relation))).scalars().all() == []


class TestUpsertRelation:
    async def test_creates_then_merges_idempotently(self, db, env):
        app = await create_card(db, card_type="Application", name="Src")
        itc = await create_card(db, card_type="ITComponent", name="Tgt")
        rel, reused, changed = await svc.upsert_relation(
            db,
            ext_actor(),
            type_key="app_to_itc",
            source_id=app.id,
            target_id=itc.id,
        )
        assert reused is False and changed == []
        rel2, reused2, changed2 = await svc.upsert_relation(
            db,
            ext_actor(),
            type_key="app_to_itc",
            source_id=app.id,
            target_id=itc.id,
            description="now described",
        )
        assert rel2.id == rel.id
        assert reused2 is True and changed2 == ["description"]
        assert rel2.description == "now described"


class TestRelationHelpers:
    """The row lookup, insert and merge shared by ``upsert_relation`` and the
    bulk relation route."""

    async def test_find_relation_keys_on_type_source_and_target(self, db, env):
        await create_relation_type(db, key="app_hosts_itc")
        app = await create_card(db, card_type="Application", name="Src")
        other_app = await create_card(db, card_type="Application", name="Other")
        itc = await create_card(db, card_type="ITComponent", name="Tgt")
        other_itc = await create_card(db, card_type="ITComponent", name="Other Tgt")
        rel = svc.add_relation(
            db,
            type_key="app_to_itc",
            source_id=app.id,
            target_id=itc.id,
            attributes=None,
            description=None,
        )
        await db.flush()
        assert await svc.find_relation(db, "app_to_itc", app.id, itc.id) is rel
        assert await svc.find_relation(db, "app_hosts_itc", app.id, itc.id) is None
        assert await svc.find_relation(db, "app_to_itc", other_app.id, itc.id) is None
        assert await svc.find_relation(db, "app_to_itc", app.id, other_itc.id) is None
        # Never oriented here: the caller turns the pair first.
        assert await svc.find_relation(db, "app_to_itc", itc.id, app.id) is None

    async def test_add_relation_stages_the_row_with_empty_attributes(self, db, env):
        app = await create_card(db, card_type="Application", name="Src")
        itc = await create_card(db, card_type="ITComponent", name="Tgt")
        rel = svc.add_relation(
            db,
            type_key="app_to_itc",
            source_id=app.id,
            target_id=itc.id,
            attributes=None,
            description="Runs on",
        )
        assert rel in db.new
        assert (rel.type, rel.source_id, rel.target_id) == ("app_to_itc", app.id, itc.id)
        assert rel.attributes == {}
        assert rel.description == "Runs on"

    def test_merge_overwrites_what_was_supplied(self):
        rel = Relation(attributes={"a": 1, "b": 2}, description="old")
        changed = svc.merge_relation_fields(rel, attributes={"a": 3}, description="new")
        assert changed == ["attributes", "description"]
        assert rel.attributes == {"a": 3}  # replaced whole, not merged key by key
        assert rel.description == "new"

    def test_merge_leaves_none_alone(self):
        rel = Relation(attributes={"a": 1}, description="kept")
        assert svc.merge_relation_fields(rel, attributes=None, description=None) == []
        assert (rel.attributes, rel.description) == ({"a": 1}, "kept")

    def test_merge_reports_no_change_for_equal_values(self):
        rel = Relation(attributes={"a": 1}, description="same")
        assert svc.merge_relation_fields(rel, attributes={"a": 1}, description="same") == []

    def test_merge_treats_missing_attributes_as_empty(self):
        rel = Relation(attributes=None, description=None)
        assert svc.merge_relation_fields(rel, attributes={}, description=None) == []
        assert svc.merge_relation_fields(rel, attributes={"a": 1}, description="") == [
            "attributes",
            "description",
        ]


class TestNoCommit:
    def test_service_never_commits_or_rolls_back(self):
        """Source guard for the CLAUDE.md session rule: a helper must never
        commit or roll back a session it was handed."""
        import pathlib

        src = pathlib.Path(svc.__file__).read_text(encoding="utf-8")
        assert "db.commit()" not in src
        assert "db.rollback()" not in src


class TestSelfNotificationOnUpdate:
    """You should not be told about your own edit.

    ``create_notification`` has always dropped a notification whose actor is
    its recipient, but this path never passed ``actor_id``, so the check could
    not fire and every stakeholder — the editor included — got told about their
    own change. The bell, email and any extension channel all inherit the fix,
    because the suppression lives in the service, not per channel.
    """

    async def _watched_card(self, db, env):
        editor = env["user"]
        other = await create_user(db, email="watcher@test.com")
        card = await create_card(db, name="Watched App")
        db.add(Stakeholder(card_id=card.id, user_id=editor.id, role="owner"))
        db.add(Stakeholder(card_id=card.id, user_id=other.id, role="owner"))
        await db.flush()
        return editor, other, card

    async def _recipients(self, db):
        rows = (
            (await db.execute(select(Notification).where(Notification.type == "card_updated")))
            .scalars()
            .all()
        )
        return {r.user_id for r in rows}

    async def test_the_editor_is_not_notified_about_their_own_edit(self, db, env):
        editor, other, card = await self._watched_card(db, env)

        await svc.update_card(db, WriteActor.from_user(editor), card, {"description": "changed"})

        recipients = await self._recipients(db)
        assert other.id in recipients, "the other stakeholder should still be told"
        assert editor.id not in recipients, "the editor was told about their own edit"

    async def test_an_extension_edit_still_notifies_every_stakeholder(self, db, env):
        """An extension has no user id, so nobody is the actor and nobody is
        suppressed — the whole point of keeping the check keyed on the actor."""
        editor, other, card = await self._watched_card(db, env)

        await svc.update_card(db, ext_actor(), card, {"description": "changed by a connector"})

        assert await self._recipients(db) == {editor.id, other.id}


class TestLifecycleClaimIsTheBridgesAlone:
    """Only the data bridge's maintain / release calls write
    ``lifecycle_maintained``; any other ``update_card`` caller has it dropped."""

    async def test_a_plain_update_cannot_plant_a_claim(self, db, env):
        card = await create_card(db, card_type="Application", name="Unclaimed")
        changed = await svc.update_card(
            db,
            WriteActor.from_user(env["user"]),
            card,
            {"lifecycle_maintained": {"ext": "sample-connector", "phases": ["active"]}},
        )
        assert changed is False
        assert card.lifecycle_maintained is None

    async def test_a_plain_update_cannot_lift_a_claim(self, db, env):
        claim = {"ext": "sample-connector", "phases": ["active"]}
        card = await create_card(
            db, card_type="Application", name="Claimed", lifecycle_maintained=claim
        )
        await svc.update_card(
            db, ext_actor(), card, {"name": "Renamed", "lifecycle_maintained": None}
        )
        assert card.name == "Renamed"
        assert card.lifecycle_maintained == claim
