"""The Stakeholders filter on card-list web portals (#1481): who may change
the admin preset, what the dialog is offered, what an anonymous visitor is
published, and the audit labels."""

from __future__ import annotations

import copy
import uuid
from types import SimpleNamespace

import pytest

from app.models.stakeholder import Stakeholder
from app.services import portal_stakeholders as ps
from app.services.permission_service import PermissionService
from app.services.portal_visibility import PortalVisibility, VisitorFilterLists
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

EMPTY = "__empty__"


@pytest.fixture(autouse=True)
def _fresh_caches():
    def clear():
        PermissionService.invalidate_role_cache()
        PermissionService.invalidate_srd_cache()
        PermissionService.invalidate_type_permission_cache()

    clear()
    yield
    clear()


# ---------------------------------------------------------------------------
# guard_stakeholder_preset (pure)
# ---------------------------------------------------------------------------

STORED = {
    "approval_statuses": ["APPROVED"],
    "card_filters": {
        "subtypeFilters": ["micro"],
        "stakeholderFilters": {"owner": ["u1", EMPTY]},
    },
}


class TestGuardStakeholderPreset:
    def test_a_caller_who_may_set_writes_what_they_send(self):
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u9"]}}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=True, keep_stored=True)
        assert out is new

    def test_update_keeps_the_stored_preset_whatever_the_body_says(self):
        new = {"card_filters": {"tagFilterIds": ["t"], "stakeholderFilters": {"x": ["u9"]}}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=True)
        assert out == {
            "card_filters": {
                "tagFilterIds": ["t"],
                "stakeholderFilters": {"owner": ["u1", EMPTY]},
            }
        }
        # The body itself is left untouched.
        assert new["card_filters"]["stakeholderFilters"] == {"x": ["u9"]}

    def test_update_restores_a_preset_the_body_dropped(self):
        out = ps.guard_stakeholder_preset(
            {"card_filters": {"subtypeFilters": []}}, STORED, may_set=False, keep_stored=True
        )
        assert out == {
            "card_filters": {
                "subtypeFilters": [],
                "stakeholderFilters": {"owner": ["u1", EMPTY]},
            }
        }

    def test_update_with_a_body_without_card_filters(self):
        out = ps.guard_stakeholder_preset(
            {"approval_statuses": ["DRAFT"]}, STORED, may_set=False, keep_stored=True
        )
        assert out == {
            "approval_statuses": ["DRAFT"],
            "card_filters": {"stakeholderFilters": {"owner": ["u1", EMPTY]}},
        }

    def test_update_with_null_filters(self):
        out = ps.guard_stakeholder_preset(None, STORED, may_set=False, keep_stored=True)
        assert out == {"card_filters": {"stakeholderFilters": {"owner": ["u1", EMPTY]}}}

    def test_nothing_stored_strips_the_body_pick(self):
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u9"]}, "tagFilterIds": ["t"]}}
        out = ps.guard_stakeholder_preset(new, {}, may_set=False, keep_stored=True)
        assert out == {"card_filters": {"tagFilterIds": ["t"]}}

    def test_create_strips(self):
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u9"]}}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=False)
        assert out == {"card_filters": {}}

    @pytest.mark.parametrize("new", [None, {}, {"subtypes": ["a"]}])
    def test_nothing_to_strip_nothing_to_keep(self, new):
        out = ps.guard_stakeholder_preset(new, None, may_set=False, keep_stored=False)
        assert out == new

    def test_stored_preset_reads_the_canonical_shape(self):
        assert ps.stored_stakeholder_preset(STORED) == {"owner": ["u1", EMPTY]}
        assert ps.stored_stakeholder_preset(None) == {}
        assert ps.stored_stakeholder_preset({"card_filters": "x"}) == {}
        raw = {"card_filters": {"stakeholderFilters": {"a": [], "b": ["u", 1]}}}
        assert ps.stored_stakeholder_preset(raw) == {"b": ["u"]}


class TestHoldersByRole:
    def test_union_sorted_and_deduplicated(self):
        items = [
            {"stakeholders": {"owner": ["b", "a"], "sponsor": []}},
            {"stakeholders": {"owner": ["a", "c"], "lead": ["z"]}},
            {"stakeholders": {}},
            {},
        ]
        assert ps.holders_by_role(items) == {"lead": ["z"], "owner": ["a", "b", "c"]}

    def test_nothing(self):
        assert ps.holders_by_role([]) == {}


# ---------------------------------------------------------------------------
# Database-backed
# ---------------------------------------------------------------------------


@pytest.fixture
async def world(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="portaler",
        label="Portaler",
        permissions={"inventory.view": True, "web_portals.manage": True},
    )
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_stakeholder_role_def(
        db, key="owner", label="Owner", sort_order=0, translations={"label": {"de": "Besitzer"}}
    )
    await create_stakeholder_role_def(db, key="sponsor", label="Sponsor", sort_order=1)
    await create_stakeholder_role_def(
        db, key="retired", label="Retired", sort_order=2, is_archived=True
    )
    admin = await create_user(db, email="admin@test.com", role="admin", display_name="Admin")
    portaler = await create_user(db, email="p@test.com", role="portaler", display_name="P")
    anna = await create_user(db, email="anna@test.com", display_name="Anna")
    anna2 = await create_user(db, email="anna2@test.com", display_name="Anna")
    ben = await create_user(db, email="ben@test.com", display_name="ben")
    cleo = await create_user(db, email="cleo@test.com", display_name="Cleo")
    billing = await create_card(db, name="Billing", subtype="micro")
    ledger = await create_card(db, name="Ledger")
    gone = await create_card(db, name="Gone", status="ARCHIVED")
    server = await create_card(db, card_type="ITComponent", name="Server")
    for card, role, user in (
        (billing, "owner", anna),
        (billing, "sponsor", ben),
        (ledger, "owner", anna2),
        (ledger, "owner", ben),
        (ledger, "retired", cleo),
        (gone, "owner", cleo),
        (server, "owner", cleo),
    ):
        db.add(Stakeholder(card_id=card.id, role=role, user_id=user.id))
    await db.flush()
    return SimpleNamespace(
        admin=admin,
        portaler=portaler,
        anna=anna,
        anna2=anna2,
        ben=ben,
        cleo=cleo,
        billing=billing,
        ledger=ledger,
        gone=gone,
    )


def _visibility(*, built_ins=("stakeholders",), shown=()) -> PortalVisibility:
    return PortalVisibility(
        exposed_fields=frozenset(),
        built_ins=frozenset(built_ins),
        relation_types=frozenset(),
        relation_other_types={},
        visitor_filters=VisitorFilterLists(shown=tuple(shown), allowed=tuple(shown)),
    )


class TestPublicStakeholderOptions:
    async def test_names_per_role_on_active_cards_of_the_type(self, db, world):
        out = await ps.public_stakeholder_options(db, "Application", None, ["owner", "sponsor"])
        # Two Annas are one name; Cleo holds owner only on an archived card and
        # on another type; the archived role is not asked for.
        assert out == {"owner": ["Anna", "ben"], "sponsor": ["ben"]}

    async def test_narrowed_to_the_preset(self, db, world):
        preset = {"card_filters": {"subtypeFilters": ["micro"]}}
        out = await ps.public_stakeholder_options(db, "Application", preset, ["owner", "sponsor"])
        assert out == {"owner": ["Anna"], "sponsor": ["ben"]}

    async def test_narrowed_by_a_stakeholder_preset(self, db, world):
        preset = {"card_filters": {"stakeholderFilters": {"sponsor": [EMPTY]}}}
        out = await ps.public_stakeholder_options(db, "Application", preset, ["owner", "sponsor"])
        assert out == {"owner": ["Anna", "ben"]}

    async def test_no_roles_no_query(self, db, world):
        assert await ps.public_stakeholder_options(db, "Application", None, []) == {}


class TestPublicStakeholderPayload:
    async def test_hidden_stakeholders_publish_nothing(self, db, world):
        vis = _visibility(built_ins=(), shown=("subscribers",))
        assert await ps.public_stakeholder_payload(db, "Application", None, vis) == {}

    async def test_shown_publishes_the_roles_only(self, db, world):
        out = await ps.public_stakeholder_payload(db, "Application", None, _visibility())
        assert out == {
            "stakeholder_roles": [
                {"key": "owner", "label": "Owner", "translations": {"label": {"de": "Besitzer"}}},
                {"key": "sponsor", "label": "Sponsor", "translations": {}},
            ]
        }

    async def test_ticked_publishes_the_options_too(self, db, world):
        out = await ps.public_stakeholder_payload(
            db, "Application", None, _visibility(shown=("subscribers",))
        )
        assert out["stakeholder_options"] == {"owner": ["Anna", "ben"], "sponsor": ["ben"]}
        assert [r["key"] for r in out["stakeholder_roles"]] == ["owner", "sponsor"]

    def test_public_role(self):
        assert ps.public_role({"key": "k", "label": "", "color": "#fff", "permissions": {}}) == {
            "key": "k",
            "label": "k",
            "translations": {},
        }


class TestFilterOptionStakeholders:
    async def test_with_stakeholders_view(self, db, world):
        items = [{"id": str(world.billing.id)}, {"id": str(world.ledger.id)}]
        out = await ps.filter_option_stakeholders(db, world.admin, "Application", items)
        assert out["stakeholder_holders"] == {
            "owner": sorted([str(world.anna.id), str(world.anna2.id), str(world.ben.id)]),
            "sponsor": [str(world.ben.id)],
        }
        assert [r["key"] for r in out["stakeholder_roles"]] == ["owner", "sponsor"]
        assert {p["id"] for p in out["stakeholder_people"]} == {
            str(world.anna.id),
            str(world.anna2.id),
            str(world.ben.id),
        }
        assert set(out) == {"stakeholder_roles", "stakeholder_people", "stakeholder_holders"}

    async def test_only_the_given_items(self, db, world):
        items = [{"id": str(world.billing.id)}]
        out = await ps.filter_option_stakeholders(db, world.admin, "Application", items)
        assert out["stakeholder_holders"] == {
            "owner": [str(world.anna.id)],
            "sponsor": [str(world.ben.id)],
        }

    async def test_without_stakeholders_view_nothing(self, db, world):
        items = [{"id": str(world.billing.id)}]
        assert await ps.filter_option_stakeholders(db, world.portaler, "Application", items) == {}


class TestPresetAuditLabels:
    async def test_roles_and_people(self, db, world):
        before = {"card_filters": {"stakeholderFilters": {"owner": [str(world.anna.id)]}}}
        after = {"card_filters": {"stakeholderFilters": {"sponsor": [EMPTY, "nope"]}}}
        roles, users = await ps.preset_audit_labels(db, ["Application"], [before, after])
        # Active roles only: an archived one is not looked up.
        assert roles == {"owner": "Owner", "sponsor": "Sponsor"}
        assert users == {str(world.anna.id): "Anna"}

    async def test_no_preset_no_query(self, db, world):
        assert await ps.preset_audit_labels(db, ["Application"], [None, {}]) == ({}, {})

    async def test_a_removed_user_is_left_out(self, db, world):
        ghost = str(uuid.uuid4())
        filters = {"card_filters": {"stakeholderFilters": {"owner": [ghost]}}}
        _, users = await ps.preset_audit_labels(db, ["Application"], [copy.deepcopy(filters)])
        assert users == {}
