"""The stored ``data_quality`` score must follow the card-context mutations
that feed it — stakeholders, relations and tags.

All three shape a built-in scoring bucket, but none of them goes through
``PATCH /cards``. Before #944 only saving the card itself recalculated the
score, so assigning an owner or drawing a mandatory relation left the number
frozen at whatever it was on the card's last edit.
"""

from __future__ import annotations

import pytest

from app.core.permissions import MEMBER_PERMISSIONS
from app.models.card import Card
from app.services.data_quality import calc_data_quality
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)


async def _score(db, card_id) -> float:
    """Read the *stored* score straight from the row, bypassing the scorer.

    A column select on purpose: going through ``db.get`` would hand back the
    identity-mapped instance the fixture already holds, which may carry a
    stale in-memory value.
    """
    from sqlalchemy import select

    return (await db.execute(select(Card.data_quality).where(Card.id == card_id))).scalar_one()


async def _set_dq(db, type_key, **buckets):
    """Pin the card type's built-in bucket weights so a test can isolate one."""
    from sqlalchemy import select

    from app.models.card_type import CardType

    ct = (await db.execute(select(CardType).where(CardType.key == type_key))).scalar_one()
    cfg = dict(ct.section_config or {})
    cfg["__dataQuality"] = buckets
    ct.section_config = cfg
    await db.flush()


# ---------------------------------------------------------------------------
# Stakeholders
# ---------------------------------------------------------------------------


@pytest.fixture
async def stake_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_card_type(db, key="Application", label="Application", fields_schema=[])
    await create_stakeholder_role_def(
        db, card_type_key="Application", key="responsible", label="Responsible"
    )
    await create_stakeholder_role_def(
        db,
        card_type_key="Application",
        key="observer",
        label="Observer",
        counts_for_quality=False,
    )
    await _set_dq(
        db, "Application", description=0, lifecycle=0, relations=0, tags=0, stakeholders=1
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    card = await create_card(db, card_type="Application", name="Scored App", user_id=admin.id)
    return {"admin": admin, "member": member, "card": card}


class TestStakeholderRescore:
    async def test_assigning_a_stakeholder_raises_the_score(self, client, db, stake_env):
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        assert await _score(db, card.id) == 0.0

        resp = await client.post(
            f"/api/v1/cards/{card.id}/stakeholders",
            json={"user_id": str(member.id), "role": "responsible"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert await _score(db, card.id) == 100.0

    async def test_deleting_a_stakeholder_lowers_the_score(self, client, db, stake_env):
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        created = await client.post(
            f"/api/v1/cards/{card.id}/stakeholders",
            json={"user_id": str(member.id), "role": "responsible"},
            headers=auth_headers(admin),
        )
        assert await _score(db, card.id) == 100.0

        resp = await client.delete(
            f"/api/v1/stakeholders/{created.json()['id']}", headers=auth_headers(admin)
        )
        assert resp.status_code == 204
        assert await _score(db, card.id) == 0.0

    async def test_observing_a_card_does_not_raise_the_score(self, client, db, stake_env):
        """`observer` ships with counts_for_quality off — watching a card must
        never stand in for owning it."""
        admin, card = stake_env["admin"], stake_env["card"]
        resp = await client.post(f"/api/v1/cards/{card.id}/me/observe", headers=auth_headers(admin))
        assert resp.status_code == 201
        assert await _score(db, card.id) == 0.0

    async def test_bulk_rescores_every_touched_card(self, client, db, stake_env):
        admin, member = stake_env["admin"], stake_env["member"]
        card_a = stake_env["card"]
        card_b = await create_card(db, card_type="Application", name="Second App", user_id=admin.id)

        resp = await client.post(
            "/api/v1/stakeholders/bulk",
            json={
                "operations": [
                    {"card_id": str(card_a.id), "user_id": str(member.id), "role": "responsible"},
                    {"card_id": str(card_b.id), "user_id": str(member.id), "role": "responsible"},
                ]
            },
            headers=auth_headers(admin),
        )
        assert resp.json()["added"] == 2
        assert await _score(db, card_a.id) == 100.0
        assert await _score(db, card_b.id) == 100.0

    async def test_bulk_dry_run_leaves_the_score_untouched(self, client, db, stake_env):
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        resp = await client.post(
            "/api/v1/stakeholders/bulk",
            json={
                "operations": [
                    {"card_id": str(card.id), "user_id": str(member.id), "role": "responsible"}
                ],
                "dry_run": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.json()["added"] == 1
        assert await _score(db, card.id) == 0.0


# ---------------------------------------------------------------------------
# Relations
# ---------------------------------------------------------------------------


@pytest.fixture
async def rel_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_card_type(db, key="Application", label="Application", fields_schema=[])
    await create_card_type(db, key="ITComponent", label="IT Component", fields_schema=[])
    rt = await create_relation_type(
        db,
        key="app_to_itc",
        source_type_key="Application",
        target_type_key="ITComponent",
    )
    # Both sides mandatory, so the relations bucket is non-empty for either card.
    rt.source_mandatory = True
    rt.target_mandatory = True
    await db.flush()
    for type_key in ("Application", "ITComponent"):
        await _set_dq(db, type_key, description=0, lifecycle=0, relations=1, tags=0, stakeholders=0)
    admin = await create_user(db, email="admin@test.com", role="admin")
    app = await create_card(db, card_type="Application", name="App", user_id=admin.id)
    itc = await create_card(db, card_type="ITComponent", name="ITC", user_id=admin.id)
    return {"admin": admin, "app": app, "itc": itc}


class TestRelationRescore:
    async def test_create_and_delete_rescore_both_endpoints(self, client, db, rel_env):
        admin, app, itc = rel_env["admin"], rel_env["app"], rel_env["itc"]
        assert await _score(db, app.id) == 0.0
        assert await _score(db, itc.id) == 0.0

        resp = await client.post(
            "/api/v1/relations",
            json={"type": "app_to_itc", "source_id": str(app.id), "target_id": str(itc.id)},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert await _score(db, app.id) == 100.0
        assert await _score(db, itc.id) == 100.0

        deleted = await client.delete(
            f"/api/v1/relations/{resp.json()['id']}", headers=auth_headers(admin)
        )
        assert deleted.status_code == 204
        assert await _score(db, app.id) == 0.0
        assert await _score(db, itc.id) == 0.0

    async def test_bulk_rescores_impacted_cards(self, client, db, rel_env):
        admin, app, itc = rel_env["admin"], rel_env["app"], rel_env["itc"]
        resp = await client.post(
            "/api/v1/relations/bulk",
            json={
                "operations": [
                    {
                        "row_index": 0,
                        "type": "app_to_itc",
                        "source": {"id": str(app.id)},
                        "target": {"id": str(itc.id)},
                    }
                ]
            },
            headers=auth_headers(admin),
        )
        assert resp.json()["upserted"] == 1
        assert await _score(db, app.id) == 100.0
        assert await _score(db, itc.id) == 100.0

    async def test_bulk_dry_run_leaves_scores_untouched(self, client, db, rel_env):
        admin, app, itc = rel_env["admin"], rel_env["app"], rel_env["itc"]
        resp = await client.post(
            "/api/v1/relations/bulk",
            json={
                "operations": [
                    {
                        "row_index": 0,
                        "type": "app_to_itc",
                        "source": {"id": str(app.id)},
                        "target": {"id": str(itc.id)},
                    }
                ],
                "dry_run": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.json()["upserted"] == 1
        assert await _score(db, app.id) == 0.0
        assert await _score(db, itc.id) == 0.0


# ---------------------------------------------------------------------------
# Tags
# ---------------------------------------------------------------------------


@pytest.fixture
async def tag_env(db):
    from app.models.tag import Tag, TagGroup

    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_card_type(db, key="Application", label="Application", fields_schema=[])
    await _set_dq(
        db, "Application", description=0, lifecycle=0, relations=0, tags=1, stakeholders=0
    )
    group = TagGroup(name="Criticality", mode="single", mandatory=True)
    db.add(group)
    await db.flush()
    tag = Tag(tag_group_id=group.id, name="High")
    db.add(tag)
    await db.flush()
    admin = await create_user(db, email="admin@test.com", role="admin")
    card = await create_card(db, card_type="Application", name="Tagged App", user_id=admin.id)
    return {"admin": admin, "card": card, "tag": tag}


class TestTagRescore:
    async def test_assigning_a_mandatory_tag_raises_the_score(self, client, db, tag_env):
        admin, card, tag = tag_env["admin"], tag_env["card"], tag_env["tag"]
        assert await _score(db, card.id) == 0.0

        resp = await client.post(
            f"/api/v1/cards/{card.id}/tags",
            json=[str(tag.id)],
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert await _score(db, card.id) == 100.0

    async def test_removing_the_tag_lowers_the_score(self, client, db, tag_env):
        admin, card, tag = tag_env["admin"], tag_env["card"], tag_env["tag"]
        await client.post(
            f"/api/v1/cards/{card.id}/tags", json=[str(tag.id)], headers=auth_headers(admin)
        )
        assert await _score(db, card.id) == 100.0

        resp = await client.delete(
            f"/api/v1/cards/{card.id}/tags/{tag.id}", headers=auth_headers(admin)
        )
        assert resp.status_code == 204
        assert await _score(db, card.id) == 0.0


# ---------------------------------------------------------------------------
# Metamodel: toggling which roles count
# ---------------------------------------------------------------------------


class TestCountsForQualityToggle:
    async def test_turning_a_role_on_rescores_the_type(self, client, db, stake_env):
        """An admin who decides observers *do* count should see every card of
        the type re-score immediately, not on each card's next edit."""
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        await client.post(
            f"/api/v1/cards/{card.id}/stakeholders",
            json={"user_id": str(member.id), "role": "observer"},
            headers=auth_headers(admin),
        )
        assert await _score(db, card.id) == 0.0

        resp = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/observer",
            json={"counts_for_quality": True},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["counts_for_quality"] is True
        assert await _score(db, card.id) == 100.0

    async def test_calculated_field_is_scored_on_the_first_save(self, client, db):
        """The score must be computed *after* the calculated fields run, or a
        weighted calculated field is scored on its previous (empty) value and
        the card reads low until the next, unrelated save."""
        from app.models.calculation import Calculation

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        await create_card_type(
            db,
            key="Application",
            label="Application",
            fields_schema=[
                {
                    "section": "Details",
                    "fields": [
                        {"key": "seats", "label": "Seats", "type": "number", "weight": 1},
                        {
                            "key": "derived",
                            "label": "Derived",
                            "type": "number",
                            "weight": 1,
                            "readonly": True,
                        },
                    ],
                }
            ],
        )
        await _set_dq(
            db, "Application", description=0, lifecycle=0, relations=0, tags=0, stakeholders=0
        )
        db.add(
            Calculation(
                name="Double seats",
                target_type_key="Application",
                target_field_key="derived",
                formula="data.seats * 2",
                is_active=True,
            )
        )
        admin = await create_user(db, email="calc@test.com", role="admin")
        await db.flush()

        resp = await client.post(
            "/api/v1/cards",
            json={"type": "Application", "name": "Calc App", "attributes": {"seats": 10}},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        card_id = resp.json()["id"]
        # `derived` is filled by the calculation, so both weighted fields count.
        assert await _score(db, card_id) == 100.0

    async def test_scorer_and_stored_score_agree(self, client, db, stake_env):
        """Whatever the endpoints wrote must equal what the canonical scorer
        would compute — no drift between the two paths."""
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        await client.post(
            f"/api/v1/cards/{card.id}/stakeholders",
            json={"user_id": str(member.id), "role": "responsible"},
            headers=auth_headers(admin),
        )
        fresh = await db.get(Card, card.id)
        assert await _score(db, card.id) == await calc_data_quality(db, fresh)


# ---------------------------------------------------------------------------
# Required stakeholder roles (#1527): the set of required, non-archived roles
# of a type changes → every card of the type is re-scored; an assignment of a
# required role re-scores the card whether or not the role counts.
# ---------------------------------------------------------------------------

_ROLES_URL = "/api/v1/metamodel/types/Application/stakeholder-roles"


async def _assign(client, admin, card, user, role):
    resp = await client.post(
        f"/api/v1/cards/{card.id}/stakeholders",
        json={"user_id": str(user.id), "role": role},
        headers=auth_headers(admin),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


class TestRequiredRoleRescore:
    @pytest.fixture
    async def owned(self, client, db, stake_env):
        """The card holds `responsible` (counting): scored 100 until a role it
        lacks is required."""
        await _assign(
            client, stake_env["admin"], stake_env["card"], stake_env["member"], "responsible"
        )
        assert await _score(db, stake_env["card"].id) == 100.0
        return stake_env

    async def test_toggling_required_rescores_the_type(self, client, db, owned):
        admin, card = owned["admin"], owned["card"]
        other = await create_card(db, card_type="Application", name="Unowned", user_id=admin.id)
        other.data_quality = 55.0
        await db.flush()

        resp = await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["required"] is True
        assert await _score(db, card.id) == 0.0
        assert await _score(db, other.id) == 0.0

        resp = await client.patch(
            f"{_ROLES_URL}/observer", json={"required": False}, headers=auth_headers(admin)
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["required"] is False
        assert await _score(db, card.id) == 100.0
        assert await _score(db, other.id) == 0.0

    async def test_a_non_counting_required_role_is_met_by_its_assignment(self, client, db, owned):
        admin, member, card = owned["admin"], owned["member"], owned["card"]
        await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        assert await _score(db, card.id) == 0.0
        sid = await _assign(client, admin, card, member, "observer")
        assert await _score(db, card.id) == 100.0
        # Emptying the role is allowed (no guard) and gates the card again.
        resp = await client.delete(f"/api/v1/stakeholders/{sid}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _score(db, card.id) == 0.0

    async def test_observe_and_unobserve_rescore_a_required_observer(self, client, db, owned):
        admin, card = owned["admin"], owned["card"]
        await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        url = f"/api/v1/cards/{card.id}/me/observe"
        assert (await client.post(url, headers=auth_headers(admin))).status_code == 201
        assert await _score(db, card.id) == 100.0
        assert (await client.delete(url, headers=auth_headers(admin))).status_code == 204
        assert await _score(db, card.id) == 0.0

    async def test_bulk_assignment_of_a_required_role_rescores(self, client, db, owned):
        admin, member, card = owned["admin"], owned["member"], owned["card"]
        await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        resp = await client.post(
            "/api/v1/stakeholders/bulk",
            json={
                "operations": [
                    {"card_id": str(card.id), "user_id": str(member.id), "role": "observer"}
                ]
            },
            headers=auth_headers(admin),
        )
        assert resp.json()["added"] == 1
        assert await _score(db, card.id) == 100.0

    async def test_creating_a_required_role_rescores_and_an_unrequired_one_does_not(
        self, client, db, owned
    ):
        admin, card = owned["admin"], owned["card"]
        # A stale stored value shows whether the type was re-scored.
        card.data_quality = 42.0
        await db.flush()
        resp = await client.post(
            _ROLES_URL,
            json={"key": "watcher", "label": "Watcher", "counts_for_quality": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["required"] is False
        assert await _score(db, card.id) == 42.0

        resp = await client.post(
            _ROLES_URL,
            json={
                "key": "sponsor",
                "label": "Sponsor",
                "counts_for_quality": False,
                "required": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["required"] is True
        assert await _score(db, card.id) == 0.0

        # Deleting the unused required role lifts the gate again.
        resp = await client.delete(f"{_ROLES_URL}/sponsor", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _score(db, card.id) == 100.0

    async def test_archive_and_restore_of_a_required_role_rescore(self, client, db, owned):
        admin, card = owned["admin"], owned["card"]
        await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        assert await _score(db, card.id) == 0.0
        resp = await client.post(f"{_ROLES_URL}/observer/archive", headers=auth_headers(admin))
        assert resp.status_code == 200, resp.text
        assert resp.json()["required"] is True
        assert await _score(db, card.id) == 100.0
        resp = await client.post(f"{_ROLES_URL}/observer/restore", headers=auth_headers(admin))
        assert resp.status_code == 200, resp.text
        assert await _score(db, card.id) == 0.0

    async def test_deleting_an_archived_required_role_needs_no_rescore(self, client, db, owned):
        admin, card = owned["admin"], owned["card"]
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="sponsor",
            counts_for_quality=False,
            required=True,
            is_archived=True,
        )
        card.data_quality = 42.0
        await db.flush()
        resp = await client.delete(f"{_ROLES_URL}/sponsor", headers=auth_headers(admin))
        assert resp.status_code == 204
        # Nothing about the scoring changed, so the stored value was left alone.
        assert await _score(db, card.id) == 42.0

    async def test_a_member_cannot_mark_a_role_required(self, client, db, owned):
        member, card = owned["member"], owned["card"]
        resp = await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(member)
        )
        assert resp.status_code == 403
        resp = await client.post(
            _ROLES_URL,
            json={"key": "sponsor", "label": "Sponsor", "required": True},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403
        assert await _score(db, card.id) == 100.0

    @pytest.mark.parametrize("value", ["maybe", [True], {"x": 1}])
    async def test_a_non_boolean_is_rejected(self, client, db, owned, value):
        admin, card = owned["admin"], owned["card"]
        resp = await client.patch(
            f"{_ROLES_URL}/observer", json={"required": value}, headers=auth_headers(admin)
        )
        assert resp.status_code == 422
        resp = await client.post(
            _ROLES_URL,
            json={"key": "sponsor", "label": "Sponsor", "required": value},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422
        assert await _score(db, card.id) == 100.0


# ---------------------------------------------------------------------------
# Deleting a user — the FK cascade used to drop their rows without a re-score
# ---------------------------------------------------------------------------


async def _removed_events(db, card_id) -> list[dict]:
    from sqlalchemy import select

    from app.models.event import Event

    rows = await db.execute(
        select(Event.data).where(
            Event.card_id == card_id, Event.event_type == "stakeholder.removed"
        )
    )
    return list(rows.scalars().all())


class TestUserDeletionRescore:
    @pytest.fixture
    async def leaver(self, db, stake_env):
        user = await create_user(db, email="leaver@test.com", role="member", display_name="Lee")
        user.is_active = False
        await db.flush()
        return user

    async def test_deleting_the_only_holder_of_a_required_role_gates_the_card(
        self, client, db, stake_env, leaver
    ):
        admin, member, card = stake_env["admin"], stake_env["member"], stake_env["card"]
        await _assign(client, admin, card, member, "responsible")
        await client.patch(
            f"{_ROLES_URL}/observer", json={"required": True}, headers=auth_headers(admin)
        )
        await _assign(client, admin, card, leaver, "observer")
        assert await _score(db, card.id) == 100.0

        resp = await client.delete(f"/api/v1/users/{leaver.id}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _score(db, card.id) == 0.0
        events = await _removed_events(db, card.id)
        assert [(e["user_id"], e["role"], e["role_label"]) for e in events] == [
            (str(leaver.id), "observer", "Observer")
        ]
        assert events[0]["user_display_name"] == "Lee"

    async def test_deleting_the_only_counting_stakeholder_empties_the_slot(
        self, client, db, stake_env, leaver
    ):
        admin, card = stake_env["admin"], stake_env["card"]
        await _assign(client, admin, card, leaver, "responsible")
        assert await _score(db, card.id) == 100.0

        resp = await client.delete(f"/api/v1/users/{leaver.id}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _score(db, card.id) == 0.0
        assert len(await _removed_events(db, card.id)) == 1

    async def test_bulk_delete_rescores_every_card_the_users_held(
        self, client, db, stake_env, leaver
    ):
        admin, member = stake_env["admin"], stake_env["member"]
        card_a = stake_env["card"]
        card_b = await create_card(db, card_type="Application", name="Second App", user_id=admin.id)
        kept = await create_card(db, card_type="Application", name="Kept App", user_id=admin.id)
        second = await create_user(db, email="second@test.com", role="member")
        second.is_active = False
        await db.flush()
        await _assign(client, admin, card_a, leaver, "responsible")
        await _assign(client, admin, card_b, second, "responsible")
        await _assign(client, admin, kept, leaver, "responsible")
        await _assign(client, admin, kept, member, "responsible")
        for c in (card_a, card_b, kept):
            assert await _score(db, c.id) == 100.0

        resp = await client.post(
            "/api/v1/users/bulk-delete",
            json={"ids": [str(leaver.id), str(second.id)]},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["deleted"] == 2
        assert await _score(db, card_a.id) == 0.0
        assert await _score(db, card_b.id) == 0.0
        # Another holder still fills the slot: the card keeps its score.
        assert await _score(db, kept.id) == 100.0
        assert len(await _removed_events(db, kept.id)) == 1

    async def test_deleting_a_user_with_no_assignments_touches_no_card(
        self, client, db, stake_env, leaver
    ):
        admin, card = stake_env["admin"], stake_env["card"]
        card.data_quality = 42.0
        await db.flush()
        resp = await client.delete(f"/api/v1/users/{leaver.id}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _score(db, card.id) == 42.0
        assert await _removed_events(db, card.id) == []
