"""Approval gate: mandatory relations + mandatory tag groups must be
satisfied before a card can be approved.

Each test operates in its own transaction (savepoint rollback pattern
established in conftest). Admin users have
`inventory.approval_status: True` which maps to `card.approval_status`.
"""

from __future__ import annotations

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


@pytest.fixture
async def approval_env(db):
    """Admin user + Application/Organization card types + one draft card."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="Organization", label="Organization")

    admin = await create_user(db, email="admin@test.com", role="admin")
    card = await create_card(db, card_type="Application", name="My App", user_id=admin.id)
    return {"admin": admin, "card": card}


class TestApprovalMandatoryRelation:
    async def test_blocked_when_source_mandatory_relation_missing(self, client, db, approval_env):
        admin = approval_env["admin"]
        card = approval_env["card"]

        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.source_mandatory = True
        await db.flush()

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400, resp.text
        detail = resp.json()["detail"]
        assert detail["code"] == "approval_blocked_mandatory_missing"
        assert len(detail["missing_relations"]) == 1
        missing = detail["missing_relations"][0]
        assert missing["key"] == "app_operated_by_org"
        assert missing["side"] == "source"
        assert missing["other_type_key"] == "Organization"

    async def test_approve_succeeds_once_relation_present(self, client, db, approval_env):
        admin = approval_env["admin"]
        card = approval_env["card"]

        org = await create_card(db, card_type="Organization", name="Acme", user_id=admin.id)
        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.source_mandatory = True
        await db.flush()
        await create_relation(
            db, type_key="app_operated_by_org", source_id=card.id, target_id=org.id
        )

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["approval_status"] == "APPROVED"

    async def test_target_mandatory_enforced_on_incoming_side(self, client, db, approval_env):
        admin = approval_env["admin"]
        app_card = approval_env["card"]
        org = await create_card(db, card_type="Organization", name="Acme", user_id=admin.id)

        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.target_mandatory = True
        await db.flush()

        # Org has no incoming relation yet — approving it should 400.
        resp = await client.post(
            f"/api/v1/cards/{org.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400, resp.text
        missing = resp.json()["detail"]["missing_relations"][0]
        assert missing["side"] == "target"

        # Link any Application to the Org → approve succeeds.
        await create_relation(
            db, type_key="app_operated_by_org", source_id=app_card.id, target_id=org.id
        )
        resp2 = await client.post(
            f"/api/v1/cards/{org.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200, resp2.text


class TestApprovalMandatoryRelationLifecycle:
    """A planned relation satisfies a mandatory relation side — for the
    approval gate, its readiness read and the data-quality score — and an
    ended one does not (discussion #1429)."""

    async def _card_with_only(self, db, approval_env, window: str):
        from tests.relation_windows import WINDOWS

        admin = approval_env["admin"]
        card = approval_env["card"]
        org = await create_card(db, card_type="Organization", name="Acme", user_id=admin.id)
        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.source_mandatory = True
        await db.flush()
        await create_relation(
            db,
            type_key="app_operated_by_org",
            source_id=card.id,
            target_id=org.id,
            lifecycle=WINDOWS[window],
        )
        return admin, card

    @staticmethod
    def _relation_slot(breakdown: dict) -> dict:
        (slot,) = [
            f
            for f in breakdown["factors"]
            if f["kind"] == "relation" and f["key"] == "app_operated_by_org"
        ]
        return slot

    async def test_a_planned_relation_meets_the_mandatory_side(self, client, db, approval_env):
        admin, card = await self._card_with_only(db, approval_env, "planned")

        ready = await client.get(
            f"/api/v1/cards/{card.id}/approval-readiness", headers=auth_headers(admin)
        )
        assert ready.status_code == 200, ready.text
        assert ready.json()["blockers"]["missing_relations"] == []

        dq = await client.get(f"/api/v1/cards/{card.id}/data-quality", headers=auth_headers(admin))
        assert dq.status_code == 200, dq.text
        assert self._relation_slot(dq.json())["filled"] is True

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["approval_status"] == "APPROVED"

    async def test_an_ended_relation_leaves_the_mandatory_side_missing(
        self, client, db, approval_env
    ):
        admin, card = await self._card_with_only(db, approval_env, "ended")

        ready = await client.get(
            f"/api/v1/cards/{card.id}/approval-readiness", headers=auth_headers(admin)
        )
        assert ready.status_code == 200, ready.text
        body = ready.json()
        assert body["can_approve"] is False
        assert [m["key"] for m in body["blockers"]["missing_relations"]] == ["app_operated_by_org"]

        dq = await client.get(f"/api/v1/cards/{card.id}/data-quality", headers=auth_headers(admin))
        assert dq.status_code == 200, dq.text
        assert self._relation_slot(dq.json())["filled"] is False

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400, resp.text
        detail = resp.json()["detail"]
        assert detail["code"] == "approval_blocked_mandatory_missing"
        assert [m["key"] for m in detail["missing_relations"]] == ["app_operated_by_org"]

    async def test_an_ended_relation_meets_the_side_on_a_card_past_its_end_of_life(
        self, client, db, approval_env
    ):
        """A retired card's relation history is the complete record (#1429,
        15 Dec 2026): its ended relations hold the mandatory side."""
        admin, card = await self._card_with_only(db, approval_env, "ended")
        card.lifecycle = {"active": "2000-01-01", "endOfLife": "2001-01-01"}
        await db.flush()

        ready = await client.get(
            f"/api/v1/cards/{card.id}/approval-readiness", headers=auth_headers(admin)
        )
        assert ready.status_code == 200, ready.text
        assert ready.json()["blockers"]["missing_relations"] == []

        dq = await client.get(f"/api/v1/cards/{card.id}/data-quality", headers=auth_headers(admin))
        assert dq.status_code == 200, dq.text
        assert self._relation_slot(dq.json())["filled"] is True

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["approval_status"] == "APPROVED"


class TestApprovalMandatoryRelationPerSubtype:
    """A subtype's ``optional_relations`` lifts the gate for that subtype only (#1296)."""

    async def _setup(self, db):
        from sqlalchemy import select

        from app.models.card_type import CardType

        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        ct.subtypes = [
            {"key": "saas", "label": "SaaS", "optional_relations": ["app_operated_by_org"]},
            {"key": "inhouse", "label": "In-house", "optional_relations": []},
        ]
        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.source_mandatory = True
        await db.flush()

    async def test_exempted_subtype_can_be_approved(self, client, db, approval_env):
        admin = approval_env["admin"]
        await self._setup(db)
        card = await create_card(
            db, card_type="Application", name="CRM", subtype="saas", user_id=admin.id
        )
        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["approval_status"] == "APPROVED"

    async def test_other_subtype_and_no_subtype_stay_blocked(self, client, db, approval_env):
        admin = approval_env["admin"]
        await self._setup(db)
        inhouse = await create_card(
            db, card_type="Application", name="ERP", subtype="inhouse", user_id=admin.id
        )
        for card in (inhouse, approval_env["card"]):
            resp = await client.post(
                f"/api/v1/cards/{card.id}/approval-status?action=approve",
                headers=auth_headers(admin),
            )
            assert resp.status_code == 400, resp.text
            detail = resp.json()["detail"]
            assert detail["code"] == "approval_blocked_mandatory_missing"
            assert [m["key"] for m in detail["missing_relations"]] == ["app_operated_by_org"]


class TestApprovalMandatoryTagGroup:
    async def _make_group_and_tag(self, client, admin, *, name="Env", restrict=None):
        group_resp = await client.post(
            "/api/v1/tag-groups",
            json={"name": name, "mandatory": True},
            headers=auth_headers(admin),
        )
        assert group_resp.status_code == 201, group_resp.text
        group_id = group_resp.json()["id"]
        if restrict is not None:
            await client.patch(
                f"/api/v1/tag-groups/{group_id}",
                json={"restrict_to_types": restrict},
                headers=auth_headers(admin),
            )
        tag_resp = await client.post(
            f"/api/v1/tag-groups/{group_id}/tags",
            json={"name": "Prod"},
            headers=auth_headers(admin),
        )
        assert tag_resp.status_code == 201, tag_resp.text
        return group_id, tag_resp.json()["id"]

    async def test_blocked_when_mandatory_tag_group_unsatisfied(self, client, db, approval_env):
        admin = approval_env["admin"]
        card = approval_env["card"]

        # Mandatory group scoped to Application
        _, _tag_id = await self._make_group_and_tag(
            client, admin, name="Env", restrict=["Application"]
        )

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400, resp.text
        assert len(resp.json()["detail"]["missing_tag_groups"]) == 1
        assert resp.json()["detail"]["missing_tag_groups"][0]["name"] == "Env"

    async def test_approve_succeeds_when_tag_assigned(self, client, db, approval_env):
        admin = approval_env["admin"]
        card = approval_env["card"]
        _, tag_id = await self._make_group_and_tag(
            client, admin, name="Env", restrict=["Application"]
        )

        await client.post(
            f"/api/v1/cards/{card.id}/tags",
            json=[tag_id],
            headers=auth_headers(admin),
        )
        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text

    async def test_mandatory_group_restricted_to_other_type_is_ignored(
        self, client, db, approval_env
    ):
        """A card of type X doesn't need tags from a mandatory group that
        restricts to Y only."""
        admin = approval_env["admin"]
        card = approval_env["card"]
        await self._make_group_and_tag(client, admin, name="OrgTheme", restrict=["Organization"])

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text

    async def test_empty_mandatory_group_is_vacuous(self, client, db, approval_env):
        """A mandatory group with zero tags shouldn't hard-block approval."""
        admin = approval_env["admin"]
        card = approval_env["card"]

        group_resp = await client.post(
            "/api/v1/tag-groups",
            json={"name": "Empty", "mandatory": True},
            headers=auth_headers(admin),
        )
        assert group_resp.status_code == 201
        # No tags added — should be skipped by the gate.

        resp = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=approve",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200, resp.text

    async def test_reject_and_reset_are_not_gated(self, client, db, approval_env):
        admin = approval_env["admin"]
        card = approval_env["card"]
        await self._make_group_and_tag(client, admin, name="Env", restrict=["Application"])

        # Reject should still work even with unsatisfied mandatory groups.
        reject = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=reject",
            headers=auth_headers(admin),
        )
        assert reject.status_code == 200
        assert reject.json()["approval_status"] == "REJECTED"

        reset = await client.post(
            f"/api/v1/cards/{card.id}/approval-status?action=reset",
            headers=auth_headers(admin),
        )
        assert reset.status_code == 200
        assert reset.json()["approval_status"] == "DRAFT"


class TestDataQualityWithMandatory:
    async def test_data_quality_drops_when_mandatory_missing(self, client, db, approval_env):
        """Introducing a new mandatory requirement the card doesn't satisfy
        should lower its data_quality score on the next PATCH."""
        admin = approval_env["admin"]
        card = approval_env["card"]

        # Baseline PATCH so data_quality is computed with no mandatory items.
        baseline = await client.patch(
            f"/api/v1/cards/{card.id}",
            json={"description": "seed"},
            headers=auth_headers(admin),
        )
        assert baseline.status_code == 200, baseline.text
        baseline_dq = baseline.json()["data_quality"]

        # Introduce a mandatory relation that this card can't satisfy yet.
        rt = await create_relation_type(
            db,
            key="app_operated_by_org",
            label="operated by",
            source_type_key="Application",
            target_type_key="Organization",
        )
        rt.source_mandatory = True
        await db.flush()

        # Any PATCH recomputes data_quality.
        after = await client.patch(
            f"/api/v1/cards/{card.id}",
            json={"description": "seed 2"},
            headers=auth_headers(admin),
        )
        assert after.status_code == 200
        assert after.json()["data_quality"] < baseline_dq
