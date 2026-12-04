"""Rollback of governance writes — risks, stakeholder roles, tags, draft
decisions — on top of the card / relation coverage that already existed.

Each test writes through the same services the routes and the extension
bridges use (so the events carry exactly what production rows carry),
under a ``request_batch_id`` so they land in one batch, then plans and
executes the rollback of that batch.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.models.architecture_decision import ArchitectureDecision
from app.models.diagram import Diagram
from app.models.event import Event
from app.models.mutation_batch import MutationBatch
from app.models.risk import Risk, RiskCard
from app.models.stakeholder import Stakeholder
from app.models.survey import Survey, SurveyResponse
from app.models.tag import CardTag, Tag, TagGroup
from app.models.todo import Todo
from app.services import adr_service, risk_service, stakeholder_service, tag_service
from app.services.event_bus import event_bus, request_batch_id
from app.services.rollback_service import execute_rollback, plan_rollback
from tests.conftest import create_budget_line, create_card, create_card_type, create_user


async def _open_batch(db, actor) -> MutationBatch:
    batch = MutationBatch(tool_name="ext:test", actor_user_id=actor.id, dry_run=False)
    db.add(batch)
    await db.flush()
    return batch


class _InBatch:
    """Stamp every event published inside the block with ``batch.id``."""

    def __init__(self, batch: MutationBatch) -> None:
        self.batch = batch

    def __enter__(self):
        self._token = request_batch_id.set(self.batch.id)
        return self

    def __exit__(self, *exc):
        request_batch_id.reset(self._token)


async def _events(db, batch, event_type: str) -> list[Event]:
    rows = await db.execute(
        select(Event).where(Event.batch_id == batch.id, Event.event_type == event_type)
    )
    return list(rows.scalars().all())


def _ops(result: dict, op: str) -> list[dict]:
    return [r for r in result["results"] if r["op"] == op]


@pytest.fixture
async def actor(db):
    return await create_user(db, role="admin", display_name="Batch Actor")


class TestRiskRollback:
    async def test_created_risk_is_deleted_with_its_links_and_owner_todo(self, db, actor):
        owner = await create_user(db, role="member", display_name="Risk Owner")
        card_a = await create_card(db, name="App A")
        card_b = await create_card(db, name="App B")
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            risk = await risk_service.create_risk(
                db,
                title="Unowned cost centre",
                card_ids=[card_a.id, card_b.id],
                owner_id=owner.id,
                actor_id=None,
                event_extra={"ext": "test"},
            )
        risk_id = risk.id
        link = risk_service.risk_link(risk)
        assert len(await _events(db, batch, "risk.added")) == 2  # fan-out per card
        assert (await _events(db, batch, "risk.added"))[0].data["created"] is True
        todos = (await db.execute(select(Todo).where(Todo.link == link))).scalars().all()
        assert len(todos) == 1

        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == []
        deletes = [o for o in plan["operations"] if o["op"] == "delete_risk"]
        assert len(deletes) == 1, "the per-card fan-out collapses to one reversal"
        assert deletes[0]["detail"] == risk.reference

        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "delete_risk")[0]["status"] == "ok"
        assert (
            await db.execute(select(Risk).where(Risk.id == risk_id))
        ).scalar_one_or_none() is None
        assert (
            await db.execute(select(RiskCard).where(RiskCard.risk_id == risk_id))
        ).scalars().all() == []
        assert (await db.execute(select(Todo).where(Todo.link == link))).scalars().all() == []
        # The reversal is itself a batch that references the original.
        rb = await db.get(MutationBatch, uuid.UUID(result["rollback_batch_id"]))
        assert rb.summary["reverses_batch_id"] == str(batch.id)

    async def test_linking_an_existing_risk_rolls_back_to_an_unlink(self, db, actor):
        card_a = await create_card(db, name="App A")
        card_b = await create_card(db, name="App B")
        earlier = await _open_batch(db, actor)
        with _InBatch(earlier):
            risk = await risk_service.create_risk(
                db, title="Existing", card_ids=[card_a.id], actor_id=None
            )
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await risk_service.link_cards(db, risk.id, [card_b.id])
            await risk_service.publish_risk_event(
                db, risk, "risk.added", [card_b.id], actor_id=None
            )

        plan = await plan_rollback(db, batch)
        assert [o["op"] for o in plan["operations"]] == ["unlink_risk_card"]
        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "unlink_risk_card")[0]["status"] == "ok"
        still = (await db.execute(select(Risk).where(Risk.id == risk.id))).scalar_one_or_none()
        assert still is not None, "the risk itself was not created by this batch"
        linked = await risk_service.linked_card_ids(db, risk.id)
        assert linked == [card_a.id]

    async def test_update_with_changes_restores_the_old_values(self, db, actor):
        card = await create_card(db, name="App")
        owner = await create_user(db, role="member")
        risk = await risk_service.create_risk(db, title="Before", card_ids=[card.id], actor_id=None)
        before = risk_service.risk_snapshot(risk)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            risk.title = "After"
            risk.owner_id = owner.id
            risk.initial_probability = "high"
            risk.initial_level = risk_service.derive_level("high", risk.initial_impact) or "medium"
            await db.flush()
            await risk_service.sync_owner_todo(db, risk, actor_id=None, previous_owner=None)
            changes = risk_service.risk_changes(before, risk)
            assert set(changes) == {"title", "owner_id", "initial_probability"}
            await risk_service.publish_risk_event(
                db,
                risk,
                "risk.updated",
                [card.id],
                actor_id=None,
                extra={"fields": sorted(changes), "changes": changes},
            )
        link = risk_service.risk_link(risk)
        assert len((await db.execute(select(Todo).where(Todo.link == link))).scalars().all()) == 1

        plan = await plan_rollback(db, batch)
        assert [o["op"] for o in plan["operations"]] == ["restore_risk_fields"]
        assert plan["operations"][0]["fields"]["title"] == "Before"
        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "restore_risk_fields")[0]["status"] == "ok"
        await db.refresh(risk)
        assert risk.title == "Before"
        assert risk.owner_id is None
        assert risk.initial_probability == "medium"
        assert risk.initial_level == risk_service.derive_level("medium", risk.initial_impact)
        # Clearing the owner again removes the Todo the update had created.
        assert (await db.execute(select(Todo).where(Todo.link == link))).scalars().all() == []

    async def test_update_without_changes_and_removal_stay_unsupported(self, db, actor):
        card = await create_card(db, name="App")
        risk = await risk_service.create_risk(db, title="R", card_ids=[card.id], actor_id=None)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await risk_service.publish_risk_event(
                db, risk, "risk.updated", [card.id], actor_id=None, extra={"fields": ["title"]}
            )
            await risk_service.publish_risk_event(
                db, risk, "risk.removed", [card.id], actor_id=None
            )
        plan = await plan_rollback(db, batch)
        assert plan["operations"] == []
        assert sorted(e["event_type"] for e in plan["unsupported_events"]) == [
            "risk.removed",
            "risk.updated",
        ]


class TestStakeholderRollback:
    async def _assign(self, db, card, user, role="responsible"):
        row = Stakeholder(card_id=card.id, user_id=user.id, role=role)
        db.add(row)
        await db.flush()
        await stakeholder_service.publish_stakeholder_event(
            db,
            "stakeholder.added",
            row,
            role_label="Responsible",
            user_display_name=user.display_name,
            actor_id=None,
        )
        return row

    async def test_assignment_is_removed_and_payload_names_no_user_id(self, db, actor):
        card = await create_card(db, name="App")
        person = await create_user(db, role="member", display_name="Owner")
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await self._assign(db, card, person)

        plan = await plan_rollback(db, batch)
        (op,) = plan["operations"]
        assert op["op"] == "remove_stakeholder"
        assert op["stakeholder_user_id"] == str(person.id)
        assert "user_id" not in op, "a user_id key would push the rollback event over SSE"
        assert op["detail"] == "Owner · Responsible"

        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "remove_stakeholder")[0]["status"] == "ok"
        assert (
            await stakeholder_service.find_assignment(db, card.id, person.id, "responsible")
        ) is None
        published = (
            (
                await db.execute(
                    select(Event).where(Event.event_type == "rollback.remove_stakeholder")
                )
            )
            .scalars()
            .all()
        )
        assert len(published) == 1
        assert "user_id" not in published[0].data

    async def test_removal_is_reassigned_and_role_change_restored(self, db, actor):
        card = await create_card(db, name="App")
        person = await create_user(db, role="member", display_name="Owner")
        row = await self._assign(db, card, person)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            # Role change, then removal — the reverse order restores both.
            row.role = "observer"
            await db.flush()
            await stakeholder_service.publish_stakeholder_event(
                db,
                "stakeholder.role_changed",
                row,
                role_label="Observer",
                user_display_name=person.display_name,
                actor_id=None,
                extra={"old_role": "responsible", "old_role_label": "Responsible"},
            )
            await stakeholder_service.publish_stakeholder_event(
                db,
                "stakeholder.removed",
                row,
                role_label="Observer",
                user_display_name=person.display_name,
                actor_id=None,
            )
            await db.delete(row)
            await db.flush()

        result = await execute_rollback(db, batch, actor.id)
        statuses = {r["op"]: r["status"] for r in result["results"]}
        assert statuses == {"assign_stakeholder": "ok", "restore_stakeholder_role": "ok"}
        assert await stakeholder_service.find_assignment(db, card.id, person.id, "responsible")
        assert (
            await stakeholder_service.find_assignment(db, card.id, person.id, "observer")
        ) is None


class TestTagRollback:
    async def _tag(self, db, name="Strategic"):
        group = TagGroup(name=f"Group {uuid.uuid4().hex[:6]}", mode="multi")
        db.add(group)
        await db.flush()
        tag = Tag(name=name, tag_group_id=group.id)
        db.add(tag)
        await db.flush()
        return tag

    async def test_added_tag_is_removed_and_removed_tag_is_re_added(self, db, actor):
        card = await create_card(db, name="App")
        kept = await self._tag(db, "Kept")
        added = await self._tag(db, "Added")
        await tag_service.set_card_tags(db, card, [kept.id], mode="replace", actor_id=None)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await tag_service.set_card_tags(db, card, [added.id], mode="replace", actor_id=None)
        assert await tag_service.card_tag_ids(db, card.id) == [added.id]

        plan = await plan_rollback(db, batch)
        assert sorted(o["op"] for o in plan["operations"]) == ["add_card_tag", "remove_card_tag"]
        assert {o["detail"] for o in plan["operations"]} == {"Kept", "Added"}
        result = await execute_rollback(db, batch, actor.id)
        assert {r["op"]: r["status"] for r in result["results"]} == {
            "add_card_tag": "ok",
            "remove_card_tag": "ok",
        }
        assert await tag_service.card_tag_ids(db, card.id) == [kept.id]

    async def test_rollback_is_idempotent_on_a_tag_already_gone(self, db, actor):
        card = await create_card(db, name="App")
        tag = await self._tag(db)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await tag_service.set_card_tags(db, card, [tag.id], mode="add", actor_id=None)
        await db.execute(CardTag.__table__.delete().where(CardTag.card_id == card.id))
        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "remove_card_tag")[0]["reason"] == "already_removed"


class TestDecisionRollback:
    async def test_draft_is_deleted_and_a_signed_one_is_left(self, db, actor):
        card = await create_card(db, name="App")
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            draft = await adr_service.create_decision(
                db, title="Draft", linked_card_ids=[card.id], created_by=actor.id
            )
            signed = await adr_service.create_decision(db, title="Signed", created_by=actor.id)
        signed.status = "signed"
        await db.flush()
        events = await _events(db, batch, "adr.created")
        assert len(events) == 2
        assert all(e.card_id is None for e in events)
        assert {e.data["adr_id"] for e in events} == {str(draft.id), str(signed.id)}

        plan = await plan_rollback(db, batch)
        assert sorted(o["detail"] for o in plan["operations"]) == sorted(
            [draft.reference_number, signed.reference_number]
        )
        result = await execute_rollback(db, batch, actor.id)
        by_id = {r["adr_id"]: r for r in _ops(result, "delete_adr")}
        assert by_id[str(draft.id)]["status"] == "ok"
        assert by_id[str(signed.id)] == {
            **by_id[str(signed.id)],
            "status": "skipped",
            "reason": "adr_not_draft",
        }
        remaining = (await db.execute(select(ArchitectureDecision.id))).scalars().all()
        assert remaining == [signed.id]

    async def test_a_created_revision_is_deleted_like_a_draft(self, db, actor):
        from app.services import decision_standing as ds

        source = await adr_service.create_decision(db, title="Signed", publish=False)
        source.status = "signed"
        await db.flush()
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            revision = await adr_service.create_revision(
                db, source, created_by=actor.id, register=await ds.load_register(db)
            )
        revision_id = revision.id
        [event] = await _events(db, batch, "adr.created")
        assert event.data["revision_of"] == str(source.id)

        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == []
        assert [(o["op"], o["adr_id"], o["detail"]) for o in plan["operations"]] == [
            ("delete_adr", str(revision_id), f"{source.reference_number} · Rev 2")
        ]
        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "delete_adr")[0]["status"] == "ok"
        remaining = (await db.execute(select(ArchitectureDecision.id))).scalars().all()
        assert remaining == [source.id]


class TestDiagramRollback:
    async def test_created_diagram_is_deleted_and_a_published_one_is_left(self, db, actor):
        draft = Diagram(name="Draft canvas", data={"xml": "<x/>"}, created_by=actor.id)
        shared = Diagram(name="Shared canvas", data={}, created_by=actor.id)
        db.add_all([draft, shared])
        await db.flush()
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            for d in (draft, shared):
                await event_bus.publish(
                    "diagram.created",
                    {"id": str(d.id), "name": d.name, "card_ids": []},
                    db=db,
                    user_id=actor.id,
                )
            await event_bus.publish(
                "diagram.updated",
                {"id": str(draft.id), "name": draft.name, "changes": {}},
                db=db,
                user_id=actor.id,
            )
        shared.is_published = True
        await db.flush()

        plan = await plan_rollback(db, batch)
        assert sorted(o["diagram_id"] for o in plan["operations"]) == sorted(
            [str(draft.id), str(shared.id)]
        )
        assert [u["event_type"] for u in plan["unsupported_events"]] == ["diagram.updated"]
        assert plan["unsupported_events"][0]["reason"] == (
            "diagram.updated is not reversed: The previous canvas is not snapshotted."
        )

        result = await execute_rollback(db, batch, actor.id)
        by_id = {r["diagram_id"]: r for r in _ops(result, "delete_diagram")}
        assert by_id[str(draft.id)]["status"] == "ok"
        assert by_id[str(shared.id)]["status"] == "skipped"
        assert by_id[str(shared.id)]["reason"] == "diagram_published"
        remaining = (await db.execute(select(Diagram.id))).scalars().all()
        assert remaining == [shared.id]


class TestMixedBatch:
    async def test_card_with_tag_and_risk_rolls_back_clean_and_todos_stay(self, db, actor):
        """A created card, a tag on it and a risk against it in one batch —
        the order the ops run in must not matter, and the todo the batch
        also wrote is reported, never touched."""
        person = await create_user(db, role="member")
        group = TagGroup(name="G", mode="multi")
        db.add(group)
        await db.flush()
        tag = Tag(name="T", tag_group_id=group.id)
        db.add(tag)
        await db.flush()
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            card = await create_card(db, name="New App")
            from app.services.event_bus import event_bus

            await event_bus.publish("card.created", {"id": str(card.id)}, db=db, card_id=card.id)
            await tag_service.set_card_tags(db, card, [tag.id], mode="add", actor_id=None)
            await risk_service.create_risk(
                db, title="R", card_ids=[card.id], owner_id=person.id, actor_id=None
            )
            todo = Todo(card_id=card.id, description="Please review", assigned_to=person.id)
            db.add(todo)
            await db.flush()
            await event_bus.publish("todo.created", {"id": str(todo.id)}, db=db, card_id=card.id)
        card_id = card.id

        plan = await plan_rollback(db, batch)
        # A todo a PERSON created stays: the event carries no ``ext``.
        assert [e["event_type"] for e in plan["unsupported_events"]] == ["todo.created"]
        assert "not reversed" in plan["unsupported_events"][0]["reason"]
        result = await execute_rollback(db, batch, actor.id)
        assert all(r["status"] in ("ok", "skipped") for r in result["results"] if "status" in r)
        from app.models.card import Card

        assert (
            await db.execute(select(Card).where(Card.id == card_id))
        ).scalar_one_or_none() is None
        assert (await db.execute(select(Risk))).scalars().all() == []


class TestPpmRollupRollback:
    async def test_ppm_rollup_is_declined_and_the_edit_beside_it_reversed(self, db, actor):
        """An Initiative's costBudget is calculated from its PPM budget lines;
        rolling back the batch that moved it must leave it following those
        lines (which a rollback does not touch), while a plain edit of the
        same card in the same batch is still reversed."""
        from app.api.v1 import ppm

        await create_card_type(db, key="Initiative", label="Initiative")
        card = await create_card(
            db, card_type="Initiative", name="Before", attributes={"costBudget": 100.0}
        )
        await create_budget_line(db, initiative_id=card.id, amount=250.0)
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            card.name = "After"
            await event_bus.publish(
                "card.updated",
                {"id": str(card.id), "changes": {"name": {"old": "Before", "new": "After"}}},
                db=db,
                card_id=card.id,
            )
            await ppm._sync_initiative_costs(db, str(card.id), actor.id)
        card_id = card.id
        [edit, rollup] = sorted(
            await _events(db, batch, "card.updated"), key=lambda e: e.data.get("source") or ""
        )
        assert rollup.data["source"] == "ppm_cost_rollup"
        assert rollup.data["changes"]["attributes"]["new"]["costBudget"] == 250.0

        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == [
            {
                "event_id": str(rollup.id),
                "op": "unsupported",
                "event_type": "card.updated",
                "reason": (
                    "card.updated is not reversed: the change was calculated from the "
                    "project's PPM work packages, tasks, budgets and costs, which a "
                    "rollback leaves in place; the card keeps following them."
                ),
            }
        ]
        assert [(o["op"], o["event_id"]) for o in plan["operations"]] == [
            ("restore_card_fields", str(edit.id))
        ]

        result = await execute_rollback(db, batch, actor.id)
        assert [r["status"] for r in _ops(result, "restore_card_fields")] == ["ok"]
        from app.models.card import Card

        restored = (await db.execute(select(Card).where(Card.id == card_id))).scalar_one()
        await db.refresh(restored)
        assert restored.name == "Before"
        assert restored.attributes["costBudget"] == 250.0


class TestExtensionTodoRollback:
    """A todo an extension created (``data["ext"]`` on the event) is the
    batch's to take back — a rule that misfired on fifty cards left fifty
    requests nobody asked for. Everything a person did on top stays."""

    async def _ext_todo(self, db, actor, batch, *, description="Review", status="open"):
        from app.services.event_bus import event_bus

        person = await create_user(db, role="member")
        todo = Todo(
            description=description,
            assigned_to=person.id,
            status=status,
            external_source="rules",
        )
        db.add(todo)
        await db.flush()
        with _InBatch(batch):
            await event_bus.publish(
                "todo.created",
                {"todo_id": str(todo.id), "description": description, "ext": "rules"},
                db=db,
            )
        return todo

    async def test_open_extension_todo_is_deleted(self, db, actor):
        batch = await _open_batch(db, actor)
        todo = await self._ext_todo(db, actor, batch, description="Fill in the owner")
        todo_id = todo.id

        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == []
        (op,) = plan["operations"]
        assert op["op"] == "delete_todo" and op["todo_id"] == str(todo_id)
        assert op["detail"] == "Fill in the owner"
        result = await execute_rollback(db, batch, actor.id)
        assert _ops(result, "delete_todo")[0]["status"] == "ok"
        assert (
            await db.execute(select(Todo).where(Todo.id == todo_id))
        ).scalar_one_or_none() is None

    async def test_completed_extension_todo_stays(self, db, actor):
        batch = await _open_batch(db, actor)
        todo = await self._ext_todo(db, actor, batch, status="done")
        todo_id = todo.id

        result = await execute_rollback(db, batch, actor.id)
        (op,) = _ops(result, "delete_todo")
        assert op["status"] == "skipped" and op["reason"] == "already_completed"
        assert (await db.execute(select(Todo).where(Todo.id == todo_id))).scalar_one()

    async def test_rolled_forward_occurrence_is_declined(self, db, actor):
        from app.services.event_bus import event_bus

        batch = await _open_batch(db, actor)
        todo = Todo(description="Quarterly check", external_source="rules")
        db.add(todo)
        await db.flush()
        with _InBatch(batch):
            await event_bus.publish(
                "todo.created",
                {"todo_id": str(todo.id), "ext": "rules", "rolled_forward": True},
                db=db,
            )
        plan = await plan_rollback(db, batch)
        assert plan["operations"] == []
        assert "recurring" in plan["unsupported_events"][0]["reason"]

    async def test_system_todo_is_never_deleted(self, db, actor):
        from app.services.event_bus import event_bus

        batch = await _open_batch(db, actor)
        todo = Todo(description="Sign off", is_system=True)
        db.add(todo)
        await db.flush()
        with _InBatch(batch):
            await event_bus.publish(
                "todo.created", {"todo_id": str(todo.id), "ext": "rules"}, db=db
            )
        result = await execute_rollback(db, batch, actor.id)
        (op,) = _ops(result, "delete_todo")
        assert op["status"] == "skipped" and op["reason"] == "todo_is_system"


class TestConflicts:
    async def test_a_later_batch_touching_the_same_risk_conflicts(self, db, actor):
        card = await create_card(db, name="App")
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            risk = await risk_service.create_risk(db, title="R", card_ids=[card.id], actor_id=None)
        later = MutationBatch(tool_name="update_risks", actor_user_id=actor.id, dry_run=False)
        db.add(later)
        await db.flush()
        # ``created_at`` is transaction-constant in a test, so push the later
        # batch explicitly past the first one.
        from datetime import timedelta

        later.created_at = batch.created_at + timedelta(seconds=1)
        await db.flush()
        with _InBatch(later):
            await risk_service.publish_risk_event(
                db, risk, "risk.updated", [card.id], actor_id=None, extra={"fields": ["title"]}
            )
        from fastapi import HTTPException

        with pytest.raises(HTTPException) as exc:
            await execute_rollback(db, batch, actor.id)
        assert exc.value.status_code == 409
        touched = exc.value.detail["conflicting_batches"][0]["touched_entities"]
        assert touched == [str(risk.id)]
        forced = await execute_rollback(db, batch, actor.id, force=True)
        assert forced["forced"] is True

    async def test_a_later_review_of_a_batch_created_decision_conflicts(self, client, db, actor):
        """The review events are stored (2.200.0), each in its request's
        auto-batch: asking for and giving a signature on a decision an MCP
        batch created is later work on that decision, so rolling the batch
        back reports both requests as conflicts instead of silently deleting
        a decision people have started to sign."""
        from datetime import timedelta

        from fastapi import HTTPException

        from tests.conftest import auth_headers, create_role

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            adr = await adr_service.create_decision(db, title="Batch ADR", created_by=actor.id)
        adr_id = str(adr.id)

        asked = await client.post(
            f"/api/v1/adr/{adr_id}/request-signatures",
            json={"user_ids": [str(actor.id)]},
            headers=auth_headers(actor),
        )
        assert asked.status_code == 200, asked.text
        signed = await client.post(f"/api/v1/adr/{adr_id}/sign", headers=auth_headers(actor))
        assert signed.status_code == 200, signed.text

        later = {}
        for event_type in ("adr.signatures_requested", "adr.signed"):
            (event,) = (
                (await db.execute(select(Event).where(Event.event_type == event_type)))
                .scalars()
                .all()
            )
            assert event.data["id"] == adr_id
            later[event_type] = await db.get(MutationBatch, event.batch_id)
        # ``created_at`` is transaction-constant in a test: order them by hand.
        for offset, other in enumerate(later.values(), start=1):
            other.created_at = batch.created_at + timedelta(seconds=offset)
        await db.flush()

        with pytest.raises(HTTPException) as exc:
            await execute_rollback(db, batch, actor.id)
        assert exc.value.status_code == 409
        conflicts = sorted(exc.value.detail["conflicting_batches"], key=lambda c: c["created_at"])
        assert [(c["batch_id"], c["touched_entities"]) for c in conflicts] == [
            (str(later["adr.signatures_requested"].id), [adr_id]),
            (str(later["adr.signed"].id), [adr_id]),
        ]


class TestSurveyRollback:
    """``survey.sent`` (one event per surveyed card) reverses as ONE close:
    the survey is closed and the requests nobody has answered yet are
    dropped; an answer already given is a person's work and stays."""

    async def _sent_survey(self, db, actor, batch, *, answered: bool = False):
        from app.services.event_bus import event_bus

        a = await create_card(db, name="A")
        b = await create_card(db, name="B")
        person = await create_user(db, role="member")
        survey = Survey(
            name="Refresh",
            status="active",
            target_type_key="Application",
            target_filters={"card_ids": [str(a.id), str(b.id)]},
            target_roles=["responsible"],
            fields=[{"key": "x", "action": "maintain"}],
        )
        db.add(survey)
        await db.flush()
        db.add(SurveyResponse(survey_id=survey.id, card_id=a.id, user_id=person.id))
        db.add(
            SurveyResponse(
                survey_id=survey.id,
                card_id=b.id,
                user_id=person.id,
                status="completed" if answered else "pending",
            )
        )
        await db.flush()
        with _InBatch(batch):
            for card in (a, b):
                await event_bus.publish(
                    "survey.sent",
                    {"survey_id": str(survey.id), "name": "Refresh", "ext": "rules"},
                    db=db,
                    card_id=card.id,
                )
        return survey

    async def _responses(self, db, survey_id):
        return (
            (await db.execute(select(SurveyResponse).where(SurveyResponse.survey_id == survey_id)))
            .scalars()
            .all()
        )

    async def test_two_card_events_plan_one_close(self, db, actor):
        batch = await _open_batch(db, actor)
        survey = await self._sent_survey(db, actor, batch)
        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == []
        (op,) = plan["operations"]
        assert op["op"] == "close_survey" and op["survey_id"] == str(survey.id)
        assert op["detail"] == "Refresh"

    async def test_apply_closes_and_drops_pending_keeps_answered(self, db, actor):
        batch = await _open_batch(db, actor)
        survey = await self._sent_survey(db, actor, batch, answered=True)
        result = await execute_rollback(db, batch, actor.id)
        (op,) = _ops(result, "close_survey")
        assert op["status"] == "ok"
        assert survey.status == "closed" and survey.closed_at is not None
        rows = await self._responses(db, survey.id)
        assert [r.status for r in rows] == ["completed"]

    async def test_second_apply_skips_an_already_closed_survey(self, db, actor):
        batch = await _open_batch(db, actor)
        survey = await self._sent_survey(db, actor, batch)
        survey.status = "closed"
        await db.flush()
        result = await execute_rollback(db, batch, actor.id)
        (op,) = _ops(result, "close_survey")
        assert op["status"] == "skipped" and op["reason"] == "already_closed"
        assert len(await self._responses(db, survey.id)) == 2


class TestMaintainedLifecycleRollback:
    """A phase an installed, licensed extension maintains keeps its current
    date when someone else's change is rolled back; the rest is restored."""

    @pytest.fixture(autouse=True)
    def _maintainer(self):
        from app.services.extensions.registry import extension_registry
        from tests.lifecycle_lock_helpers import load_maintainer

        load_maintainer()
        yield
        extension_registry.clear()

    async def _edited(self, db, actor):
        from app.services.card_write_service import WriteActor, update_card

        card = await create_card(
            db, name="Dated", lifecycle={"plan": "2019-01-01", "active": "2020-01-01"}
        )
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await update_card(
                db,
                WriteActor.from_user(actor),
                card,
                {"lifecycle": {"plan": "2018-01-01", "active": "2021-01-01"}},
            )
        return card, batch

    async def test_a_maintained_phase_is_kept_and_reported(self, db, actor):
        card, batch = await self._edited(db, actor)
        # The extension claimed Active after the edit.
        card.lifecycle_maintained = {"ext": "acme-sync", "phases": ["active"]}
        await db.flush()
        result = await execute_rollback(db, batch, actor.id)
        (restore,) = _ops(result, "restore_card_fields")
        assert restore["status"] == "ok"
        assert restore["locked_phases"] == ["active"]
        await db.refresh(card)
        assert card.lifecycle == {"plan": "2019-01-01", "active": "2021-01-01"}
        assert card.lifecycle_maintained == {"ext": "acme-sync", "phases": ["active"]}

    async def test_an_ineffective_claim_restores_everything(self, db, actor):
        from app.services.extensions.registry import extension_registry

        card, batch = await self._edited(db, actor)
        card.lifecycle_maintained = {"ext": "acme-sync", "phases": ["active"]}
        await db.flush()
        extension_registry.clear()
        result = await execute_rollback(db, batch, actor.id)
        (restore,) = _ops(result, "restore_card_fields")
        assert "locked_phases" not in restore
        await db.refresh(card)
        assert card.lifecycle == {"plan": "2019-01-01", "active": "2020-01-01"}


class TestMaintainedLifecycleRollbackOwnership:
    """Which rollbacks may touch a maintained lifecycle and its claim.

    Only a maintain / release write of the data bridge bypasses the claim, and
    only while no OTHER extension's claim is in force; every other write —
    the owner's own plain ``update_card`` included — is restored like a
    foreign one, and a live claim of another extension is never replaced.
    """

    A = "acme-sync"
    B = "beta-sync"

    @pytest.fixture(autouse=True)
    def _registry(self):
        from app.services.extensions.registry import extension_registry

        yield
        extension_registry.clear()

    def _load(self, *, a_enabled: bool = True) -> None:
        from datetime import datetime, timedelta, timezone

        from app.services.extensions.license import Entitlement, LicenseDocument
        from app.services.extensions.registry import ExtensionInfo, extension_registry
        from tests.lifecycle_lock_helpers import MAINTAIN_GRANTS

        def info(key: str, name: str, enabled: bool) -> ExtensionInfo:
            return ExtensionInfo(
                key=key,
                name=name,
                version="1.0.0",
                status="installed",
                enabled=enabled,
                manifest={"grants": MAINTAIN_GRANTS},
            )

        extension_registry.clear()
        extension_registry.load_installed(
            [info(self.A, "Acme Sync", a_enabled), info(self.B, "Beta Sync", True)]
        )
        extension_registry.set_license(
            LicenseDocument(
                licensee="ACME",
                customer_id="cus_1",
                issued_at=datetime.now(timezone.utc) - timedelta(days=1),
                grace_days=30,
                entitlements=[
                    Entitlement(extension_key=self.A, expires_at=None),
                    Entitlement(extension_key=self.B, expires_at=None),
                ],
            )
        )

    @staticmethod
    def _ext(key: str):
        from app.services.card_write_service import WriteActor

        return WriteActor(user_id=None, display_name=key, ext_key=key)

    async def _maintain(self, db, actor, card, key: str, lifecycle: dict, phases: list[str]):
        """A maintain write as the bridge makes it, in a batch of its own."""
        from app.services.card_write_service import update_card

        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await update_card(
                db,
                self._ext(key),
                card,
                {"lifecycle": lifecycle, "lifecycle_maintained": {"ext": key, "phases": phases}},
                lifecycle_maintainer=key,
            )
        await db.flush()
        return batch

    async def test_rolling_back_a_maintain_write_restores_dates_and_claim(self, db, actor):
        self._load()
        card = await create_card(db, name="Owned", lifecycle={"plan": "2019-01-01"})
        batch = await self._maintain(
            db, actor, card, self.A, {"plan": "2019-01-01", "active": "2020-01-01"}, ["active"]
        )
        result = await execute_rollback(db, batch, actor.id)
        (restore,) = _ops(result, "restore_card_fields")
        assert restore["status"] == "ok"
        assert restore["maintainer"] == self.A
        assert "locked_phases" not in restore and "lifecycle_claim_kept" not in restore
        await db.refresh(card)
        assert card.lifecycle == {"plan": "2019-01-01"}
        assert card.lifecycle_maintained is None

    async def test_rolling_back_a_date_move_of_an_existing_claim_restores_the_date(self, db, actor):
        # The claim was already in place: the event carries only `lifecycle`,
        # and the stamped maintainer is what lets the rollback through.
        self._load()
        card = await create_card(
            db,
            name="Moved",
            lifecycle={"active": "2020-01-01"},
            lifecycle_maintained={"ext": self.A, "phases": ["active"]},
        )
        batch = await self._maintain(db, actor, card, self.A, {"active": "2021-01-01"}, ["active"])
        (event,) = await _events(db, batch, "card.updated")
        assert "lifecycle_maintained" not in event.data["changes"]
        assert event.data["lifecycle_maintainer"] == self.A
        result = await execute_rollback(db, batch, actor.id)
        (restore,) = _ops(result, "restore_card_fields")
        assert "locked_phases" not in restore
        await db.refresh(card)
        assert card.lifecycle == {"active": "2020-01-01"}
        assert card.lifecycle_maintained == {"ext": self.A, "phases": ["active"]}

    async def test_rolling_back_the_owners_plain_update_keeps_the_maintained_phases(
        self, db, actor
    ):
        from app.services.card_write_service import update_card

        self._load()
        card = await create_card(
            db,
            name="Plain",
            lifecycle={"plan": "2019-01-01", "active": "2020-01-01"},
            lifecycle_maintained={"ext": self.A, "phases": ["active"]},
        )
        # The owner's plain update_card (an on_behalf_of edit, say): it may
        # move a manual phase; its event snapshots the whole lifecycle dict.
        plain = await _open_batch(db, actor)
        with _InBatch(plain):
            await update_card(
                db,
                self._ext(self.A),
                card,
                {"lifecycle": {"plan": "2018-01-01", "active": "2020-01-01"}},
            )
        await db.flush()
        # Later the extension re-derives Active.
        await self._maintain(
            db, actor, card, self.A, {"plan": "2018-01-01", "active": "2021-01-01"}, ["active"]
        )
        result = await execute_rollback(db, plain, actor.id)
        (restore,) = _ops(result, "restore_card_fields")
        assert "maintainer" not in restore
        assert restore["locked_phases"] == ["active"]
        await db.refresh(card)
        assert card.lifecycle == {"plan": "2019-01-01", "active": "2021-01-01"}
        assert card.lifecycle_maintained == {"ext": self.A, "phases": ["active"]}

    async def test_rolling_back_an_old_claim_never_touches_another_extensions_live_claim(
        self, db, actor
    ):
        self._load()
        card = await create_card(db, name="Taken over", lifecycle={"plan": "2019-01-01"})
        # A claims Active (marker None -> A).
        a_batch = await self._maintain(
            db, actor, card, self.A, {"plan": "2019-01-01", "active": "2020-01-01"}, ["active"]
        )
        # A is disabled; B takes the claim over and moves the date.
        self._load(a_enabled=False)
        await self._maintain(
            db, actor, card, self.B, {"plan": "2019-01-01", "active": "2022-01-01"}, ["active"]
        )
        result = await execute_rollback(db, a_batch, actor.id, force=True)
        (restore,) = _ops(result, "restore_card_fields")
        assert restore["status"] == "ok"
        assert restore["lifecycle_claim_kept"] == "Beta Sync"
        assert restore["locked_phases"] == ["active"]
        await db.refresh(card)
        assert card.lifecycle_maintained == {"ext": self.B, "phases": ["active"]}
        assert card.lifecycle == {"plan": "2019-01-01", "active": "2022-01-01"}

    async def test_a_kept_foreign_claim_still_restores_the_fields_after_it(self, db, actor):
        from app.services.rollback_service import _apply_restore_card_fields

        self._load()
        card = await create_card(
            db,
            name="Renamed",
            lifecycle={"active": "2022-01-01"},
            lifecycle_maintained={"ext": self.B, "phases": ["active"]},
        )
        # The claim comes first in the snapshot; the name after it still goes back.
        op = {
            "op": "restore_card_fields",
            "card_id": str(card.id),
            "maintainer": self.A,
            "fields": {"lifecycle_maintained": None, "name": "Original"},
        }
        result = await _apply_restore_card_fields(db, op)
        assert result["status"] == "ok"
        assert result["lifecycle_claim_kept"] == "Beta Sync"
        assert "locked_phases" not in result
        assert card.name == "Original"
        assert card.lifecycle_maintained == {"ext": self.B, "phases": ["active"]}

    async def test_an_own_claim_is_restored_to_its_earlier_value_before_the_dates(self, db, actor):
        from app.services.rollback_service import _apply_restore_card_fields

        self._load()
        card = await create_card(
            db,
            name="Widened",
            lifecycle={"active": "2021-01-01", "endOfLife": "2030-01-01"},
            lifecycle_maintained={"ext": self.A, "phases": ["active", "endOfLife"]},
        )
        # The owner's maintain write widened the claim and moved the dates;
        # undoing it puts back the narrower claim (not None) and then the dates.
        op = {
            "op": "restore_card_fields",
            "card_id": str(card.id),
            "maintainer": self.A,
            "fields": {
                "lifecycle_maintained": {"ext": self.A, "phases": ["active"]},
                "lifecycle": {"active": "2020-01-01"},
            },
        }
        result = await _apply_restore_card_fields(db, op)
        assert result == {**op, "status": "ok"}
        assert card.lifecycle_maintained == {"ext": self.A, "phases": ["active"]}
        assert card.lifecycle == {"active": "2020-01-01"}

    def test_the_plan_names_the_maintainer_of_a_maintain_write_only(self):
        from app.services.rollback_service import _plan_card_updated

        event = Event(event_type="card.updated", card_id=uuid.uuid4(), data={})
        lc = {"lifecycle": {"old": {}, "new": {}}}
        stamped = {"id": "c", "ext": self.A, "lifecycle_maintainer": self.A, "changes": lc}
        assert _plan_card_updated(event, stamped)["maintainer"] == self.A
        # A plain bridge write carries `ext` but is no maintain write.
        assert "maintainer" not in _plan_card_updated(
            event, {"id": "c", "ext": self.A, "changes": lc}
        )
        # The claim column in the changes means a maintain / release write.
        claim = {**lc, "lifecycle_maintained": {"old": None, "new": {"ext": self.A}}}
        planned = _plan_card_updated(event, {"id": "c", "ext": self.A, "changes": claim})
        assert planned["maintainer"] == self.A
        assert "maintainer" not in _plan_card_updated(event, {"id": "c", "changes": claim})


class TestRelationDeleteRollback:
    """``relation.deleted`` with a snapshot (2.231.0) is reversed by
    recreating the row; one without a snapshot stays unsupported."""

    @pytest.fixture
    async def ends(self, db):
        from tests.conftest import create_relation_type

        await create_card_type(db, key="Application", label="Application")
        await create_card_type(db, key="ITComponent", label="IT Component")
        await create_relation_type(db, key="app_to_itc")
        app = await create_card(db, card_type="Application", name="App")
        itc = await create_card(db, card_type="ITComponent", name="ITC")
        return app, itc

    def _op(self, app, itc, **over) -> dict:
        return {
            "op": "recreate_relation",
            "relation_id": str(uuid.uuid4()),
            "type": "app_to_itc",
            "source_id": str(app.id),
            "target_id": str(itc.id),
            "relation_snapshot": {
                "attributes": {"a": 1},
                "description": "d",
                "lifecycle": {"active": "2024-01-01"},
            },
            **over,
        }

    async def _rows(self, db):
        from app.models.relation import Relation

        return list((await db.execute(select(Relation))).scalars().all())

    async def test_the_route_delete_is_reversed(self, db, actor, ends):
        from app.services import card_write_service
        from tests.conftest import create_relation

        app, itc = ends
        rel = await create_relation(
            db, source_id=app.id, target_id=itc.id, attributes={"note": "x"}
        )
        rel.description = "kept"
        rel_id = rel.id
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await card_write_service.delete_relation(
                db, card_write_service.WriteActor.from_user(actor), rel
            )
        assert await self._rows(db) == []
        plan = await plan_rollback(db, batch)
        assert plan["unsupported_events"] == []
        (op,) = plan["operations"]
        assert {k: op[k] for k in ("op", "relation_id", "type", "source_id", "target_id")} == {
            "op": "recreate_relation",
            "relation_id": str(rel_id),
            "type": "app_to_itc",
            "source_id": str(app.id),
            "target_id": str(itc.id),
        }
        assert op["detail"] == "Application to IT Component"
        result = await execute_rollback(db, batch, actor.id)
        assert [r["status"] for r in _ops(result, "recreate_relation")] == ["ok"]
        (back,) = await self._rows(db)
        assert (back.id, back.attributes, back.description, back.lifecycle) == (
            rel_id,
            {"note": "x"},
            "kept",
            {},
        )
        (published,) = [
            e
            for e in await _events(
                db, await _rollback_batch(db, batch), "rollback.recreate_relation"
            )
        ]
        assert published.data["outcome"] == "ok"

    async def test_a_scrubbed_read_does_not_change_what_rollback_recreates(self, db, actor, ends):
        """History hides a relation's cost values from a reader without cost
        access — all of them once its relation type is gone — but the stored
        event keeps them, so the rollback puts them back."""
        from app.models.relation_type import RelationType
        from app.services import card_write_service
        from app.services.event_cost_scrub import scrub_event_costs
        from app.services.permission_service import PermissionService
        from tests.conftest import create_relation, create_relation_type, create_role

        app, itc = ends
        await create_relation_type(
            db,
            key="costed",
            attributes_schema=[{"key": "costShare", "type": "cost"}],
        )
        await create_role(db, key="reader", label="Reader", permissions={"inventory.view": True})
        reader = await create_user(db, email="reader@test.com", role="reader")
        PermissionService.invalidate_role_cache()
        rel = await create_relation(
            db,
            type_key="costed",
            source_id=app.id,
            target_id=itc.id,
            attributes={"costShare": 9, "note": "n"},
        )
        rel_id = rel.id
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await card_write_service.delete_relation(
                db, card_write_service.WriteActor.from_user(actor), rel
            )
        events = await _events(db, batch, "relation.deleted")
        read = await scrub_event_costs(db, reader, [(e.card_id, e.data) for e in events])
        assert [r["relation_snapshot"]["attributes"] for r in read] == [{"note": "n"}] * 2

        rt = (
            await db.execute(select(RelationType).where(RelationType.key == "costed"))
        ).scalar_one()
        await db.delete(rt)
        await db.flush()
        read = await scrub_event_costs(db, reader, [(e.card_id, e.data) for e in events])
        assert [r["relation_snapshot"]["attributes"] for r in read] == [{}, {}]

        await create_relation_type(
            db, key="costed", attributes_schema=[{"key": "costShare", "type": "cost"}]
        )
        result = await execute_rollback(db, batch, actor.id)
        assert [r["status"] for r in _ops(result, "recreate_relation")] == ["ok"]
        (back,) = await self._rows(db)
        assert (back.id, back.attributes) == (rel_id, {"costShare": 9, "note": "n"})

    async def test_a_delete_without_snapshot_is_not_reversed(self, db, actor, ends):
        app, itc = ends
        batch = await _open_batch(db, actor)
        with _InBatch(batch):
            await event_bus.publish(
                "relation.deleted",
                {"id": str(uuid.uuid4()), "type": "app_to_itc"},
                db=db,
                card_id=app.id,
            )
        plan = await plan_rollback(db, batch)
        assert plan["operations"] == []
        (unsupported,) = plan["unsupported_events"]
        assert unsupported["event_type"] == "relation.deleted"
        assert unsupported["reason"] == (
            "relation.deleted carries no snapshot of the relation (a delete recorded "
            "before 2.231.0, in bulk or by a survey apply)."
        )

    async def test_recreates_in_the_relation_types_direction(self, db, ends):
        from app.services.rollback_service import _apply_recreate_relation

        app, itc = ends
        op = self._op(app, itc, source_id=str(itc.id), target_id=str(app.id))
        out = await _apply_recreate_relation(db, op)
        assert out["status"] == "ok"
        (row,) = await self._rows(db)
        assert (row.source_id, row.target_id) == (app.id, itc.id)
        assert (row.attributes, row.description, row.lifecycle) == (
            {"a": 1},
            "d",
            {"active": "2024-01-01"},
        )

    async def test_an_existing_row_on_the_same_triple_is_left(self, db, ends):
        from app.services.rollback_service import _apply_recreate_relation
        from tests.conftest import create_relation

        app, itc = ends
        await create_relation(db, source_id=app.id, target_id=itc.id)
        out = await _apply_recreate_relation(db, self._op(app, itc))
        assert (out["status"], out["reason"]) == ("skipped", "already_exists")
        assert len(await self._rows(db)) == 1

    async def test_the_same_id_already_back_is_left(self, db, ends):
        from app.services.rollback_service import _apply_recreate_relation
        from tests.conftest import create_relation

        app, itc = ends
        rel = await create_relation(db, source_id=app.id, target_id=itc.id)
        other = await create_card(db, card_type="ITComponent", name="Other")
        op = self._op(app, other, relation_id=str(rel.id))
        out = await _apply_recreate_relation(db, op)
        assert (out["status"], out["reason"]) == ("skipped", "already_exists")
        assert len(await self._rows(db)) == 1

    @pytest.mark.parametrize(
        "over",
        [
            {"relation_id": None},
            {"source_id": "nope"},
            {"target_id": None},
            {"type": ""},
            {"relation_snapshot": None},
        ],
    )
    async def test_an_incomplete_op_is_skipped(self, db, ends, over):
        from app.services.rollback_service import _apply_recreate_relation

        app, itc = ends
        out = await _apply_recreate_relation(db, self._op(app, itc, **over))
        assert (out["status"], out["reason"]) == ("skipped", "missing_target")
        assert await self._rows(db) == []

    async def test_a_gone_relation_type_is_skipped(self, db, ends):
        from app.services.rollback_service import _apply_recreate_relation

        app, itc = ends
        out = await _apply_recreate_relation(db, self._op(app, itc, type="gone"))
        assert (out["status"], out["reason"]) == ("skipped", "relation_type_not_found")
        assert await self._rows(db) == []

    @pytest.mark.parametrize("gone", ["source_id", "target_id"])
    async def test_a_gone_card_is_skipped(self, db, ends, gone):
        from app.services.rollback_service import _apply_recreate_relation

        app, itc = ends
        out = await _apply_recreate_relation(db, self._op(app, itc, **{gone: str(uuid.uuid4())}))
        assert (out["status"], out["reason"]) == ("skipped", "card_not_found")
        assert await self._rows(db) == []

    async def test_both_end_events_plan_one_recreate(self, db, ends):
        from app.services.rollback_service import plan_ops

        app, itc = ends
        snapshot = {"attributes": {}, "description": None, "lifecycle": {}}
        data = {"id": "r-1", "type": "app_to_itc", "relation_snapshot": snapshot}
        events = [
            Event(id=uuid.uuid4(), event_type="relation.deleted", card_id=c.id, data=data)
            for c in (app, itc)
        ]
        ops = plan_ops(events)
        assert [o["op"] for o in ops] == ["recreate_relation"]
        assert ops[0]["relation_snapshot"] == snapshot
        assert ops[0]["detail"] == "app_to_itc"

    async def test_a_plan_without_label_or_type_has_an_empty_detail(self, db, ends):
        from app.services.rollback_service import plan_ops

        app, _ = ends
        data = {"id": "r-2", "relation_snapshot": {}}
        (op,) = plan_ops(
            [Event(id=uuid.uuid4(), event_type="relation.deleted", card_id=app.id, data=data)]
        )
        assert op["op"] == "recreate_relation"
        assert op["detail"] == ""
        assert op["type"] is None


async def _rollback_batch(db, reversed_batch: MutationBatch) -> MutationBatch:
    rows = await db.execute(
        select(MutationBatch).where(MutationBatch.tool_name == "rollback_batch")
    )
    (row,) = [
        b
        for b in rows.scalars().all()
        if b.summary.get("reverses_batch_id") == str(reversed_batch.id)
    ]
    return row
