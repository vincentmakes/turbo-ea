"""Per-card-type approval requirements (discussion #1494).

Two rules per card type, both off by default: every visible required field
filled (``approval_requires_fields``), and a minimum data-quality score as
displayed (``approval_min_data_quality``). They gate the approve action and
the readiness read, alongside the mandatory relations / tag groups that have
always gated it.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.card import Card
from app.models.card_type import CardType
from app.models.stakeholder import Stakeholder
from app.models.tag import Tag, TagGroup
from app.services import approval_gate
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

# Four slots of weight 1: owner (required), cost, description, lifecycle.
SCHEMA = [
    {
        "section": "Ownership",
        "fields": [
            {"key": "owner", "label": "Owner", "type": "text", "required": True},
            {"key": "cost", "label": "Cost", "type": "number"},
        ],
    }
]
DQ = {
    "__dataQuality": {
        "description": 1,
        "lifecycle": 1,
        "relations": 0,
        "tags": 0,
        "stakeholders": 0,
    }
}
EMPTY_BLOCKERS = {
    "missing_relations": [],
    "missing_tag_groups": [],
    "missing_required_fields": [],
    "data_quality": None,
}
OWNER_MISSING = [
    {
        "key": "owner",
        "label": "Owner",
        "section": "Ownership",
        "kind": "field",
        "translations": None,
    }
]
# The readiness read is serialised through its response model and the approve
# 400 passes the gate's dict as it is: every entry carries all five keys, so
# the two read the same (#1527).
OWNER_MISSING_READ = OWNER_MISSING


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="nobody", label="Nobody", permissions={})
    ct = await create_card_type(
        db, key="Application", label="Application", fields_schema=SCHEMA, section_config=DQ
    )
    await create_card_type(db, key="Organization", label="Organization")
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    nobody = await create_user(db, email="nobody@test.com", role="nobody")
    return {
        "type": ct,
        "admin": admin,
        "member": member,
        "viewer": viewer,
        "nobody": nobody,
    }


async def _card(db, env, *, attributes=None, description=None, lifecycle=None, **kw):
    return await create_card(
        db,
        card_type="Application",
        name=kw.pop("name", "Billing"),
        user_id=env["admin"].id,
        attributes=attributes or {},
        description=description,
        lifecycle=lifecycle or {},
        **kw,
    )


async def _policy(db, env, *, requires_fields=False, minimum=None):
    env["type"].approval_requires_fields = requires_fields
    env["type"].approval_min_data_quality = minimum
    await db.flush()


async def _approve(client, card_id, user, action="approve"):
    return await client.post(
        f"/api/v1/cards/{card_id}/approval-status?action={action}",
        headers=auth_headers(user),
    )


async def _readiness(client, card_id, user):
    return await client.get(
        f"/api/v1/cards/{card_id}/approval-readiness", headers=auth_headers(user)
    )


async def _mandatory_relation(db):
    rt = await create_relation_type(
        db,
        key="app_owned_by_org",
        label="owned by",
        source_type_key="Application",
        target_type_key="Organization",
    )
    rt.source_mandatory = True
    await db.flush()


REL_MISSING = {
    "key": "app_owned_by_org",
    "label": "owned by",
    "side": "source",
    "other_type_key": "Organization",
}


# ── Default off: today's behaviour ─────────────────────────────────────


class TestDefaultOff:
    async def test_an_empty_required_field_does_not_block_without_a_policy(self, client, db, env):
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"approval_status": "APPROVED"}

    async def test_the_mandatory_400_is_todays_payload_plus_two_empty_keys(self, client, db, env):
        await _mandatory_relation(db)
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_mandatory_missing",
            "missing_relations": [REL_MISSING],
            "missing_tag_groups": [],
            "missing_required_fields": [],
            "data_quality": None,
        }
        await db.refresh(card)
        assert card.approval_status == "DRAFT"

    async def test_without_a_policy_nothing_is_scored(self, client, db, env, monkeypatch):
        async def boom(*_a, **_k):
            raise AssertionError("scored with both rules off")

        monkeypatch.setattr(approval_gate, "load_scoring_context", boom)
        card = await _card(db, env)
        resp = await _readiness(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"can_approve": True, "code": None, "blockers": EMPTY_BLOCKERS}
        assert (await _approve(client, card.id, env["admin"])).status_code == 200


# ── Required fields ────────────────────────────────────────────────────


class TestRequiresFields:
    async def test_blocks_then_passes(self, client, db, env):
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"cost": 5}, description="d")

        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "missing_required_fields": OWNER_MISSING,
        }
        await db.refresh(card)
        assert card.approval_status == "DRAFT"

        card.attributes = {"cost": 5, "owner": "Ops"}
        await db.flush()
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"approval_status": "APPROVED"}

    async def test_a_field_hidden_by_the_subtype_does_not_count(self, client, db, env):
        env["type"].subtypes = [{"key": "saas", "label": "SaaS", "hidden_fields": ["owner"]}]
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, subtype="saas")
        assert (await _approve(client, card.id, env["admin"])).status_code == 200


# ── Minimum score ──────────────────────────────────────────────────────


class TestMinimumScore:
    async def test_below_the_minimum_blocks_with_score_and_minimum(self, client, db, env):
        await _policy(db, env, minimum=70)
        # owner + cost = 2 of 4 slots = 50%.
        card = await _card(db, env, attributes={"owner": "Ops", "cost": 5})
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "data_quality": {"score": 50, "minimum": 70},
        }

    async def test_reaching_the_minimum_passes(self, client, db, env):
        await _policy(db, env, minimum=75)
        # 3 of 4 = 75%: exactly the minimum.
        card = await _card(db, env, attributes={"owner": "Ops", "cost": 5}, description="d")
        assert (await _approve(client, card.id, env["admin"])).status_code == 200

    async def test_one_point_short_blocks(self, client, db, env):
        await _policy(db, env, minimum=76)
        card = await _card(db, env, attributes={"owner": "Ops", "cost": 5}, description="d")
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400
        assert resp.json()["detail"]["data_quality"] == {"score": 75, "minimum": 76}

    async def test_the_score_is_computed_live_not_read_from_the_stored_column(
        self, client, db, env
    ):
        await _policy(db, env, minimum=75)
        card = await _card(
            db,
            env,
            attributes={"owner": "Ops", "cost": 5},
            description="d",
            data_quality=0.0,
        )
        assert (await _approve(client, card.id, env["admin"])).status_code == 200

    async def test_an_empty_required_field_is_listed_and_pins_the_score(self, client, db, env):
        await _policy(db, env, minimum=10)
        card = await _card(db, env, attributes={"cost": 5}, description="d")
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "missing_required_fields": OWNER_MISSING,
            "data_quality": {"score": 0, "minimum": 10},
        }

    async def test_a_minimum_on_a_type_that_scores_nothing_is_vacuous(self, client, db, env):
        org = (
            await db.execute(select(CardType).where(CardType.key == "Organization"))
        ).scalar_one()
        org.section_config = {
            "__dataQuality": {k: 0 for k in DQ["__dataQuality"]},
        }
        org.approval_min_data_quality = 100
        await db.flush()
        card = await create_card(db, card_type="Organization", name="Acme")
        resp = await _readiness(client, card.id, env["admin"])
        assert resp.json() == {"can_approve": True, "code": None, "blockers": EMPTY_BLOCKERS}
        assert (await _approve(client, card.id, env["admin"])).status_code == 200


# ── Combined, mixed, ungated actions ───────────────────────────────────


class TestScoreFromLoadedFacts:
    """The live score reads what the card holds beyond its own row: here a
    stakeholder in a counting role, the fifth slot. The card reaches the
    minimum only through that slot, so the gate must load the card's facts
    and score with them."""

    @pytest.fixture
    async def scored_with_stakeholders(self, db, env):
        env["type"].section_config = {"__dataQuality": {**DQ["__dataQuality"], "stakeholders": 1}}
        await create_stakeholder_role_def(db, card_type_key="Application", key="responsible")
        await _policy(db, env, minimum=80)
        # owner + cost + description = 3 of 5 slots = 60%; a stakeholder makes 80%.
        return await _card(db, env, attributes={"owner": "Ops", "cost": 5}, description="d")

    async def test_a_counting_stakeholder_lifts_the_card_over_the_minimum(
        self, db, env, scored_with_stakeholders
    ):
        card = scored_with_stakeholders
        db.add(Stakeholder(card_id=card.id, user_id=env["member"].id, role="responsible"))
        await db.flush()
        blockers = await approval_gate.approval_blockers(db, card)
        assert blockers.blocked is False
        assert blockers.as_dict() == EMPTY_BLOCKERS

    async def test_without_the_stakeholder_the_same_card_falls_short(
        self, db, env, scored_with_stakeholders
    ):
        blockers = await approval_gate.approval_blockers(db, scored_with_stakeholders)
        assert blockers.code == "approval_blocked_policy"
        assert blockers.as_dict() == {
            **EMPTY_BLOCKERS,
            "data_quality": {"score": 60, "minimum": 80},
        }

    async def test_the_approve_action_counts_the_stakeholder(
        self, client, db, env, scored_with_stakeholders
    ):
        card = scored_with_stakeholders
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"]["data_quality"] == {"score": 60, "minimum": 80}
        db.add(Stakeholder(card_id=card.id, user_id=env["member"].id, role="responsible"))
        await db.flush()
        assert (await _approve(client, card.id, env["admin"])).status_code == 200


class TestCombined:
    async def test_mixed_keeps_the_old_code_and_reports_everything(self, client, db, env):
        await _mandatory_relation(db)
        await _policy(db, env, requires_fields=True, minimum=70)
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400
        assert resp.json()["detail"] == {
            "code": "approval_blocked_mandatory_missing",
            "missing_relations": [REL_MISSING],
            "missing_tag_groups": [],
            "missing_required_fields": OWNER_MISSING,
            "data_quality": {"score": 0, "minimum": 70},
        }

    async def test_a_missing_tag_group_is_reported_with_the_policy(self, client, db, env):
        group = TagGroup(name="Criticality", mandatory=True, restrict_to_types=["Application"])
        db.add(group)
        await db.flush()
        db.add(Tag(tag_group_id=group.id, name="High"))
        await db.flush()
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"owner": "Ops"})
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400
        detail = resp.json()["detail"]
        assert detail["code"] == "approval_blocked_mandatory_missing"
        assert detail["missing_tag_groups"] == [{"id": str(group.id), "name": "Criticality"}]
        assert detail["missing_required_fields"] == []

    async def test_both_rules_pass_together(self, client, db, env):
        await _policy(db, env, requires_fields=True, minimum=100)
        card = await _card(
            db,
            env,
            attributes={"owner": "Ops", "cost": 5},
            description="d",
            lifecycle={"active": "2024-01-01"},
        )
        assert (await _approve(client, card.id, env["admin"])).status_code == 200

    @pytest.mark.parametrize(("action", "status"), [("reject", "REJECTED"), ("reset", "DRAFT")])
    async def test_reject_and_reset_are_never_gated(self, client, db, env, action, status):
        await _mandatory_relation(db)
        await _policy(db, env, requires_fields=True, minimum=100)
        card = await _card(db, env, approval_status="APPROVED")
        resp = await _approve(client, card.id, env["admin"], action)
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"approval_status": status}

    async def test_an_approved_card_stays_approved_after_the_policy_is_tightened(
        self, client, db, env
    ):
        card = await _card(db, env)
        assert (await _approve(client, card.id, env["admin"])).status_code == 200
        resp = await client.patch(
            "/api/v1/metamodel/types/Application",
            json={"approval_requires_fields": True, "approval_min_data_quality": 100},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200, resp.text
        await db.refresh(card)
        assert card.approval_status == "APPROVED"
        # ...but approving it again is now refused.
        resp = await _readiness(client, card.id, env["admin"])
        assert resp.json()["can_approve"] is False


# ── Permission ─────────────────────────────────────────────────────────


class TestApprovePermission:
    async def test_without_the_approval_permission_it_is_403(self, client, db, env):
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"owner": "Ops"})
        resp = await _approve(client, card.id, env["viewer"])
        assert resp.status_code == 403
        await db.refresh(card)
        assert card.approval_status == "DRAFT"

    async def test_a_member_with_the_permission_is_gated_the_same(self, client, db, env):
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["member"])
        assert resp.status_code == 400
        assert resp.json()["detail"]["code"] == "approval_blocked_policy"


# ── Mandatory built-in attributes (#1527) ──────────────────────────────


def _builtin(key: str, label: str) -> dict:
    return {"key": key, "label": label, "section": None, "kind": "builtin", "translations": None}


async def _require(db, env, *keys, **sections):
    env["type"].section_config = {**DQ, "__required": list(keys), **sections}
    await db.flush()


class TestRequiredBuiltins:
    async def test_an_empty_description_blocks_then_passes(self, client, db, env):
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "description")
        card = await _card(db, env, attributes={"owner": "Ops"})

        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "missing_required_fields": [_builtin("description", "Description")],
        }
        await db.refresh(card)
        assert card.approval_status == "DRAFT"

        card.description = "Runs billing"
        await db.flush()
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"approval_status": "APPROVED"}

    async def test_fields_come_first_then_the_builtins(self, client, db, env):
        env["type"].subtypes = [{"key": "saas", "label": "SaaS"}]
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "subtype", "lifecycle", "description")
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"]["missing_required_fields"] == [
            *OWNER_MISSING,
            _builtin("description", "Description"),
            _builtin("lifecycle", "Lifecycle"),
            _builtin("subtype", "Subtype"),
        ]

    async def test_a_stored_stakeholders_requirement_gates_nothing(self, client, db, env):
        # Stakeholders are required per role now; a stray built-in is ignored.
        await create_stakeholder_role_def(db, card_type_key="Application", key="responsible")
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "stakeholders")
        card = await _card(db, env, attributes={"owner": "Ops"})
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text

    async def test_subtype_passes_once_set(self, client, db, env):
        env["type"].subtypes = [{"key": "saas", "label": "SaaS"}]
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "subtype")
        card = await _card(db, env, attributes={"owner": "Ops"})
        assert (await _approve(client, card.id, env["admin"])).status_code == 400
        card.subtype = "saas"
        await db.flush()
        assert (await _approve(client, card.id, env["admin"])).status_code == 200

    async def test_requirements_nobody_could_meet_do_not_apply(self, client, db, env):
        # Lifecycle section hidden, no subtypes.
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "lifecycle", "subtype", lifecycle={"hidden": True})
        card = await _card(db, env, attributes={"owner": "Ops"})
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text

    async def test_nothing_is_listed_with_the_policy_off(self, client, db, env):
        await _require(db, env, "description")
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text

    async def test_the_minimum_rule_alone_lists_them_too(self, client, db, env):
        await _policy(db, env, minimum=10)
        await _require(db, env, "lifecycle")
        card = await _card(db, env, attributes={"owner": "Ops"}, description="d")
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "missing_required_fields": [_builtin("lifecycle", "Lifecycle")],
            # Held at 0 by the empty lifecycle (owner + description = 50 ungated).
            "data_quality": {"score": 0, "minimum": 10},
        }

    async def test_readiness_names_the_builtin(self, client, db, env):
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "description")
        card = await _card(db, env)
        resp = await _readiness(client, card.id, env["viewer"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {
            "can_approve": False,
            "code": "approval_blocked_policy",
            "blockers": {
                **EMPTY_BLOCKERS,
                "missing_required_fields": [
                    *OWNER_MISSING_READ,
                    _builtin("description", "Description"),
                ],
            },
        }


# ── Required stakeholder roles (#1527) ─────────────────────────────────


def _role(key: str, label: str, translations: dict | None = None) -> dict:
    return {
        "key": key,
        "label": label,
        "section": None,
        "kind": "stakeholder_role",
        "translations": translations or {},
    }


class TestRequiredRoles:
    async def _roles(self, db):
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="sponsor",
            label="Sponsor",
            sort_order=2,
            required=True,
            translations={"label": {"de": "Auftraggeber"}},
        )
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="observer",
            label="Observer",
            sort_order=1,
            required=True,
            counts_for_quality=False,
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

    async def test_the_400_names_each_unheld_role_and_passes_once_assigned(self, client, db, env):
        await self._roles(db)
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"owner": "Ops"})

        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"] == {
            "code": "approval_blocked_policy",
            **EMPTY_BLOCKERS,
            "missing_required_fields": [
                _role("observer", "Observer"),
                _role("sponsor", "Sponsor", {"label": {"de": "Auftraggeber"}}),
            ],
        }
        # An unrequired role does not satisfy a required one.
        db.add(Stakeholder(card_id=card.id, user_id=env["member"].id, role="responsible"))
        db.add(Stakeholder(card_id=card.id, user_id=env["member"].id, role="observer"))
        await db.flush()
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"]["missing_required_fields"] == [
            _role("sponsor", "Sponsor", {"label": {"de": "Auftraggeber"}})
        ]

        db.add(Stakeholder(card_id=card.id, user_id=env["viewer"].id, role="sponsor"))
        await db.flush()
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {"approval_status": "APPROVED"}

    async def test_fields_then_builtins_then_roles(self, client, db, env):
        await self._roles(db)
        await _policy(db, env, requires_fields=True)
        await _require(db, env, "description")
        card = await _card(db, env)
        resp = await _approve(client, card.id, env["admin"])
        assert resp.status_code == 400, resp.text
        assert resp.json()["detail"]["missing_required_fields"] == [
            *OWNER_MISSING,
            _builtin("description", "Description"),
            _role("observer", "Observer"),
            _role("sponsor", "Sponsor", {"label": {"de": "Auftraggeber"}}),
        ]

    async def test_an_archived_required_role_does_not_apply(self, client, db, env):
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="sponsor", required=True, is_archived=True
        )
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"owner": "Ops"})
        assert (await _approve(client, card.id, env["admin"])).status_code == 200

    async def test_nothing_is_listed_with_the_policy_off(self, client, db, env):
        await self._roles(db)
        card = await _card(db, env)
        assert (await _approve(client, card.id, env["admin"])).status_code == 200
        resp = await _readiness(client, card.id, env["viewer"])
        assert resp.json()["blockers"]["missing_required_fields"] == []

    async def test_readiness_names_the_role(self, client, db, env):
        await self._roles(db)
        await _policy(db, env, requires_fields=True)
        card = await _card(db, env, attributes={"owner": "Ops"})
        db.add(Stakeholder(card_id=card.id, user_id=env["member"].id, role="observer"))
        await db.flush()
        resp = await _readiness(client, card.id, env["viewer"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {
            "can_approve": False,
            "code": "approval_blocked_policy",
            "blockers": {
                **EMPTY_BLOCKERS,
                "missing_required_fields": [
                    _role("sponsor", "Sponsor", {"label": {"de": "Auftraggeber"}})
                ],
            },
        }


# ── Readiness ──────────────────────────────────────────────────────────


class TestReadiness:
    async def test_blocked_card(self, client, db, env):
        await _mandatory_relation(db)
        await _policy(db, env, requires_fields=True, minimum=70)
        card = await _card(db, env)
        resp = await _readiness(client, card.id, env["member"])
        assert resp.status_code == 200, resp.text
        assert resp.json() == {
            "can_approve": False,
            "code": "approval_blocked_mandatory_missing",
            "blockers": {
                "missing_relations": [REL_MISSING],
                "missing_tag_groups": [],
                "missing_required_fields": OWNER_MISSING_READ,
                "data_quality": {"score": 0, "minimum": 70},
            },
        }

    async def test_policy_only_code(self, client, db, env):
        await _policy(db, env, minimum=70)
        card = await _card(db, env, attributes={"owner": "Ops"})
        body = (await _readiness(client, card.id, env["admin"])).json()
        assert body["can_approve"] is False
        assert body["code"] == "approval_blocked_policy"
        assert body["blockers"]["data_quality"] == {"score": 25, "minimum": 70}

    async def test_ready_card(self, client, db, env):
        await _policy(db, env, requires_fields=True, minimum=25)
        card = await _card(db, env, attributes={"owner": "Ops"})
        resp = await _readiness(client, card.id, env["admin"])
        assert resp.json() == {"can_approve": True, "code": None, "blockers": EMPTY_BLOCKERS}

    async def test_it_agrees_with_the_approve_action(self, client, db, env):
        await _policy(db, env, minimum=50)
        card = await _card(db, env, attributes={"owner": "Ops"})
        ready = (await _readiness(client, card.id, env["admin"])).json()
        refused = await _approve(client, card.id, env["admin"])
        assert refused.status_code == 400
        assert refused.json()["detail"] == {"code": ready["code"], **ready["blockers"]}

    async def test_a_viewer_reads_it_without_any_approval_permission(self, client, db, env):
        card = await _card(db, env)
        resp = await _readiness(client, card.id, env["viewer"])
        assert resp.status_code == 200
        assert resp.json()["can_approve"] is True

    async def test_it_writes_nothing(self, client, db, env):
        await _policy(db, env, minimum=50)
        card = await _card(db, env, attributes={"owner": "Ops"}, data_quality=3.0)
        await _readiness(client, card.id, env["admin"])
        await db.refresh(card)
        assert card.approval_status == "DRAFT"
        assert card.data_quality == 3.0

    async def test_unknown_card_is_404(self, client, env):
        resp = await _readiness(client, uuid.uuid4(), env["admin"])
        assert resp.status_code == 404

    async def test_malformed_id_is_422(self, client, env):
        resp = await _readiness(client, "not-a-uuid", env["admin"])
        assert resp.status_code == 422

    async def test_a_card_of_a_hidden_type_does_not_exist(self, client, db, env):
        card = await _card(db, env)
        env["type"].role_permissions = {"member": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        try:
            resp = await _readiness(client, card.id, env["member"])
        finally:
            PermissionService.invalidate_type_permission_cache()
        assert resp.status_code == 404
        assert "Billing" not in resp.text

    async def test_a_role_without_inventory_view_is_403(self, client, db, env):
        card = await _card(db, env)
        resp = await _readiness(client, card.id, env["nobody"])
        assert resp.status_code == 403

    async def test_unauthenticated_is_refused(self, client, db, env):
        card = await _card(db, env)
        resp = await client.get(f"/api/v1/cards/{card.id}/approval-readiness")
        assert resp.status_code in (401, 403)


async def test_the_approve_path_writes_the_status_only_when_the_gate_passes(client, db, env):
    await _policy(db, env, requires_fields=True)
    card = await _card(db, env)
    await _approve(client, card.id, env["admin"])
    stored = (await db.execute(select(Card.approval_status).where(Card.id == card.id))).scalar()
    assert stored == "DRAFT"
