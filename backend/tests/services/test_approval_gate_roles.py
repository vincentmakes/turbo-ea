"""The approval gate's database reads for required stakeholder roles (#1527).

``test_approval_gate.py`` pins the pure verdict; these pin what
``role_labels`` reads and when ``approval_blockers`` reads it.
"""

from __future__ import annotations

import pytest

from app.services import approval_gate
from app.services.approval_gate import NO_POLICY, ApprovalPolicy
from app.services.data_quality import ScoreBreakdown
from tests.conftest import create_card, create_card_type, create_stakeholder_role_def

OWNER_TRANSLATIONS = {"label": {"de": "Geschäftsverantwortlicher"}}


@pytest.fixture
async def roles(db):
    await create_card_type(
        db,
        key="Application",
        section_config={
            "__dataQuality": {
                "description": 0,
                "lifecycle": 0,
                "relations": 0,
                "tags": 0,
                "stakeholders": 0,
            }
        },
    )
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_stakeholder_role_def(
        db,
        card_type_key="Application",
        key="owner",
        label="Business Owner",
        required=True,
        translations=OWNER_TRANSLATIONS,
    )
    await create_stakeholder_role_def(
        db, card_type_key="Application", key="sponsor", label="Sponsor"
    )
    # The same key on another type, labelled differently, and a key only
    # that other type defines.
    await create_stakeholder_role_def(
        db,
        card_type_key="ITComponent",
        key="owner",
        label="Technical Owner",
        translations={"label": {"de": "Technischer Verantwortlicher"}},
    )
    await create_stakeholder_role_def(
        db, card_type_key="ITComponent", key="techLead", label="Tech Lead"
    )


async def test_role_labels_reads_only_the_asked_roles_of_the_type(db, roles):
    labels = await approval_gate.role_labels(db, "Application", ["owner", "techLead"])
    # Not Application's other role, not ITComponent's owner, not a key only
    # ITComponent defines.
    assert labels == {"owner": {"label": "Business Owner", "translations": OWNER_TRANSLATIONS}}


async def test_role_labels_of_the_other_type_are_its_own(db, roles):
    labels = await approval_gate.role_labels(db, "ITComponent", ["owner"])
    assert labels == {
        "owner": {
            "label": "Technical Owner",
            "translations": {"label": {"de": "Technischer Verantwortlicher"}},
        }
    }


async def test_a_required_role_nobody_holds_is_listed_with_its_label(db, roles):
    card = await create_card(db, card_type="Application", name="Unowned")
    blockers = await approval_gate.approval_blockers(
        db, card, policy=ApprovalPolicy(requires_fields=True)
    )
    assert blockers.blocked is True
    assert blockers.missing_required_fields == [
        {
            "key": "owner",
            "label": "Business Owner",
            "section": None,
            "kind": "stakeholder_role",
            "translations": OWNER_TRANSLATIONS,
        }
    ]


async def test_an_active_policy_on_a_card_whose_type_is_gone_reads_no_role(db, roles):
    """No type row, so no score: nothing to label, and nothing blocks but the
    mandatory items (none here)."""
    card = await create_card(db, card_type="Retired", name="Orphan")
    blockers = await approval_gate.approval_blockers(
        db, card, policy=ApprovalPolicy(requires_fields=True)
    )
    assert blockers.blocked is False
    assert blockers.missing_required_fields == []


async def test_an_inactive_policy_reads_no_role_definition_even_with_a_breakdown(
    db, roles, monkeypatch
):
    """Bulk create hands its breakdown in whatever the policy: with the policy
    off nothing is listed, so no role label is read for the row."""
    card = await create_card(db, card_type="Application", name="Unowned")
    asked: list[tuple] = []
    real = approval_gate.role_labels

    async def spy(db_, type_key, keys):
        asked.append((type_key, list(keys)))
        return await real(db_, type_key, keys)

    monkeypatch.setattr(approval_gate, "role_labels", spy)
    breakdown = ScoreBreakdown(
        score=0.0,
        ungated_score=100.0,
        total_weight=1.0,
        filled_weight=1.0,
        blocked_by_required=[],
        factors=[],
        blocked_by_required_roles=["owner"],
    )
    blockers = await approval_gate.approval_blockers(
        db, card, policy=NO_POLICY, breakdown=breakdown, fields_schema=[]
    )
    assert blockers.blocked is False
    assert blockers.missing_required_fields == []
    assert asked == []
