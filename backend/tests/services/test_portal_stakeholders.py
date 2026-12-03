"""The Stakeholders filter on card-list web portals (#1481): who may change
the admin preset, what the dialog is offered, what an anonymous visitor is
published, and the audit labels."""

from __future__ import annotations

import copy
import uuid
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.models.stakeholder import Stakeholder
from app.services import portal_stakeholders as ps
from app.services.permission_service import PermissionService
from app.services.portal_visibility import PortalVisibility, VisitorFilterLists
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_tag,
    create_tag_group,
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


def _refused(call) -> str:
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 403
    return exc.value.detail


class TestGuardStakeholderPreset:
    def test_a_caller_who_may_set_writes_what_they_send(self):
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u9"]}}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=True, keep_stored=True)
        assert out is new

    def test_update_keeps_the_stored_preset_when_none_is_sent(self):
        new = {"card_filters": {"tagFilterIds": ["t"], "stakeholderFilters": {}}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=True)
        assert out == {
            "card_filters": {
                "tagFilterIds": ["t"],
                "stakeholderFilters": {"owner": ["u1", EMPTY]},
            }
        }
        # The body itself is left untouched.
        assert new["card_filters"]["stakeholderFilters"] == {}

    @pytest.mark.parametrize(
        "picks",
        [
            {"owner": ["u1", EMPTY]},
            # Another order, or a malformed extra: still the stored picks.
            {"owner": [EMPTY, "u1", 3], "x": []},
        ],
    )
    def test_the_stored_preset_sent_back_is_refused_too(self, picks):
        """No equality oracle: answering "same" differently from "different"
        would let the caller recover the withheld user ids pick by pick."""
        new = {"card_filters": {"stakeholderFilters": picks}}
        detail = _refused(
            lambda: ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=True)
        )
        assert detail == ps.PRESET_LOCKED_MESSAGE

    @pytest.mark.parametrize(
        "picks",
        [
            {"x": ["u9"]},
            {"owner": ["u1"]},
            {"owner": ["u1", EMPTY], "sponsor": ["u2"]},
            {"owner": ["u1", EMPTY, "u3"]},
        ],
    )
    def test_a_different_preset_is_refused(self, picks):
        new = {"card_filters": {"stakeholderFilters": picks}}
        detail = _refused(
            lambda: ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=True)
        )
        assert detail == ps.PRESET_LOCKED_MESSAGE
        assert "u1" not in detail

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

    def test_nothing_stored_refuses_a_pick(self):
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u9"]}, "tagFilterIds": ["t"]}}
        _refused(lambda: ps.guard_stakeholder_preset(new, {}, may_set=False, keep_stored=True))

    def test_create_refuses_a_pick(self):
        """Nothing is kept on a create (``keep_stored`` false): even the
        stored value sent back is a different preset."""
        new = {"card_filters": {"stakeholderFilters": {"owner": ["u1", EMPTY]}}}
        _refused(lambda: ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=False))

    def test_create_with_an_empty_preset_drops_the_key(self):
        new = {"card_filters": {"stakeholderFilters": {}, "tagFilterIds": ["t"]}}
        out = ps.guard_stakeholder_preset(new, STORED, may_set=False, keep_stored=False)
        assert out == {"card_filters": {"tagFilterIds": ["t"]}}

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


class TestGuardScopeChange:
    @pytest.mark.parametrize(("view", "type_"), [(True, False), (False, True), (True, True)])
    def test_refused_with_a_stored_preset(self, view, type_):
        detail = _refused(
            lambda: ps.guard_scope_change(
                STORED, may_set=False, changes_view=view, changes_type=type_
            )
        )
        assert detail == ps.PRESET_LOCKED_MESSAGE

    @pytest.mark.parametrize("stored", [None, {}, {"card_filters": {"subtypeFilters": ["a"]}}])
    def test_allowed_without_a_stored_preset(self, stored):
        ps.guard_scope_change(stored, may_set=False, changes_view=True, changes_type=True)

    def test_allowed_when_neither_changes(self):
        ps.guard_scope_change(STORED, may_set=False, changes_view=False, changes_type=False)

    def test_allowed_for_a_caller_who_may_set(self):
        ps.guard_scope_change(STORED, may_set=True, changes_view=True, changes_type=True)


class TestGuardVisitorStakeholderFilter:
    TICKED = {"visitor_filters": ["subtype", "subscribers"]}
    UNTICKED = {"visitor_filters": ["subtype"]}

    @pytest.mark.parametrize("stored", [None, {}, UNTICKED, {"visitor_filters": "junk"}])
    def test_introducing_it_is_refused(self, stored):
        detail = _refused(
            lambda: ps.guard_visitor_stakeholder_filter(self.TICKED, stored, may_set=False)
        )
        assert detail == ps.VISITOR_FILTER_LOCKED_MESSAGE

    def test_keeping_it_is_allowed(self):
        ps.guard_visitor_stakeholder_filter(self.TICKED, self.TICKED, may_set=False)

    @pytest.mark.parametrize("new", [UNTICKED, {}, None, {"visitor_filters": None}])
    def test_removing_it_or_leaving_it_off_is_allowed(self, new):
        ps.guard_visitor_stakeholder_filter(new, self.TICKED, may_set=False)
        ps.guard_visitor_stakeholder_filter(new, None, may_set=False)

    def test_a_caller_who_may_set_may_introduce_it(self):
        ps.guard_visitor_stakeholder_filter(self.TICKED, None, may_set=True)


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

    async def test_narrowed_by_a_tag_preset_of_a_group_kept_to_the_type(self, db, world):
        """The preset is resolved for the portal's own card type: a tag group
        restricted to that type applies, so only Billing's holders are offered."""
        group = await create_tag_group(db, name="Tier", restrict_to_types=["Application"])
        tag = await create_tag(db, group=group, name="Gold", cards=[world.billing])
        preset = {"card_filters": {"tagFilterIds": [str(tag.id)]}}
        out = await ps.public_stakeholder_options(db, "Application", preset, ["owner", "sponsor"])
        assert out == {"owner": ["Anna"], "sponsor": ["ben"]}

    async def test_no_roles_no_query(self, db, world):
        assert await ps.public_stakeholder_options(db, "Application", None, []) == {}

    async def test_sorted_ignoring_case_and_empty_names_left_out(self, db, world):
        """Sorted by the case-folded name, a tie by the name itself; a holder
        with no display name, or one that reads as the "(empty)" sentinel, is
        not offered."""
        for email, name in (
            ("lower@test.com", "anna"),
            ("upper@test.com", "ANNA"),
            ("zed@test.com", "Zed"),
            ("blank@test.com", ""),
            ("sentinel@test.com", EMPTY),
        ):
            user = await create_user(db, email=email, display_name=name)
            db.add(Stakeholder(card_id=world.billing.id, role="sponsor", user_id=user.id))
        await db.flush()
        out = await ps.public_stakeholder_options(db, "Application", None, ["sponsor"])
        assert out == {"sponsor": ["ANNA", "anna", "ben", "Zed"]}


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

    async def test_a_malformed_legacy_role_list(self, db, world):
        """A type with no definition rows reads its legacy JSONB list; an
        entry that is not an object is skipped, not a crash."""
        await create_card_type(
            db, key="Legacy", label="Legacy", stakeholder_roles=[{"key": "a"}, "responsible"]
        )
        out = await ps.public_stakeholder_payload(db, "Legacy", None, _visibility())
        assert out == {"stakeholder_roles": [{"key": "a", "label": "a", "translations": {}}]}

    async def test_an_unhashable_or_empty_role_key_is_skipped(self, db, world):
        await create_card_type(
            db,
            key="Legacy",
            label="Legacy",
            stakeholder_roles=[{"key": ["x"]}, {"key": ""}, {"key": "a"}],
        )
        out = await ps.public_stakeholder_payload(db, "Legacy", None, _visibility())
        assert out == {"stakeholder_roles": [{"key": "a", "label": "a", "translations": {}}]}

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
        roles, users = await ps.preset_audit_labels(
            db, [("Application", before), ("Application", after)]
        )
        # Every definition of the type, archived ones included.
        app_roles = {"owner": "Owner", "sponsor": "Sponsor", "retired": "Retired"}
        assert roles == [app_roles, app_roles]
        assert users == {str(world.anna.id): "Anna"}

    async def test_an_archived_role_reads_its_label(self, db, world):
        preset = {"card_filters": {"stakeholderFilters": {"retired": [EMPTY]}}}
        [roles], _ = await ps.preset_audit_labels(db, [("Application", preset)])
        assert roles["retired"] == "Retired"

    async def test_each_snapshot_from_its_own_type(self, db, world):
        """A card type change: the same key reads each type's own label; a
        type with no definition reads its fallback roles."""
        await create_stakeholder_role_def(
            db, card_type_key="ITComponent", key="owner", label="Server Owner"
        )
        await create_card_type(db, key="Legacy", label="Legacy")
        preset = {"card_filters": {"stakeholderFilters": {"owner": [EMPTY]}}}
        roles, _ = await ps.preset_audit_labels(
            db,
            [("Application", preset), ("ITComponent", preset), ("Legacy", preset), ("X", None)],
        )
        assert [r.get("owner") for r in roles] == ["Owner", "Server Owner", None, None]
        assert roles[2]["responsible"] == "Responsible"
        assert roles[3] == {}

    async def test_a_definition_without_a_label_reads_its_key(self, db, world):
        await create_card_type(
            db, key="Odd", label="Odd", stakeholder_roles=[{"key": "lead", "label": ""}, "junk"]
        )
        preset = {"card_filters": {"stakeholderFilters": {"lead": [EMPTY]}}}
        [roles], _ = await ps.preset_audit_labels(db, [("Odd", preset)])
        assert roles == {"lead": "lead"}

    async def test_an_unhashable_or_empty_role_key_is_skipped(self, db, world):
        await create_card_type(
            db,
            key="Odd",
            label="Odd",
            stakeholder_roles=[{"key": ["x"]}, {"key": ""}, {"key": "a"}],
        )
        preset = {"card_filters": {"stakeholderFilters": {"a": [EMPTY]}}}
        [roles], _ = await ps.preset_audit_labels(db, [("Odd", preset)])
        assert roles == {"a": "a"}

    async def test_an_id_in_another_spelling_is_labelled(self, db, world):
        """A stored id in upper case matched in SQL; the audit reads it too."""
        upper = str(world.anna.id).upper()
        preset = {"card_filters": {"stakeholderFilters": {"owner": [upper]}}}
        _, users = await ps.preset_audit_labels(db, [("Application", preset)])
        assert users == {upper: "Anna", str(world.anna.id): "Anna"}

    async def test_a_user_without_a_display_name_reads_their_id(self, db, world):
        nameless = await create_user(db, email="nameless@test.com", display_name="")
        preset = {"card_filters": {"stakeholderFilters": {"owner": [str(nameless.id)]}}}
        _, users = await ps.preset_audit_labels(db, [("Application", preset)])
        assert users == {str(nameless.id): str(nameless.id)}

    async def test_no_preset_no_query(self, db, world):
        assert await ps.preset_audit_labels(db, [("Application", None), ("Application", {})]) == (
            [{}, {}],
            {},
        )

    async def test_a_removed_user_is_left_out(self, db, world):
        ghost = str(uuid.uuid4())
        filters = {"card_filters": {"stakeholderFilters": {"owner": [ghost]}}}
        _, users = await ps.preset_audit_labels(db, [("Application", copy.deepcopy(filters))])
        assert users == {}


# ---------------------------------------------------------------------------
# The admin API payload (shape_admin_portals) and the write-side shape check
# ---------------------------------------------------------------------------


def _portal(card_type: str, filters: object) -> dict:
    return {"id": f"p-{card_type}", "card_type": card_type, "filters": filters, "name": "P"}


class TestShapeAdminPortals:
    PRESET = {
        "approval_statuses": ["APPROVED"],
        "card_filters": {
            "subtypeFilters": ["micro"],
            "stakeholderFilters": {"owner": ["u1"], "sponsor": [EMPTY]},
        },
    }

    async def test_a_privileged_caller_gets_the_preset_and_the_count(self, db, world):
        portals = [_portal("Application", copy.deepcopy(self.PRESET))]
        out = await ps.shape_admin_portals(db, world.admin, portals)
        assert out == [{**portals[0], "stakeholder_preset_roles": 2}]

    async def test_anyone_else_gets_the_count_without_the_preset(self, db, world):
        portals = [_portal("Application", copy.deepcopy(self.PRESET))]
        out = await ps.shape_admin_portals(db, world.portaler, portals)
        assert out == [
            {
                "id": "p-Application",
                "card_type": "Application",
                "name": "P",
                "filters": {
                    "approval_statuses": ["APPROVED"],
                    "card_filters": {"subtypeFilters": ["micro"]},
                },
                "stakeholder_preset_roles": 2,
            }
        ]
        # The input is not modified.
        assert portals[0]["filters"] == self.PRESET

    @pytest.mark.parametrize(
        "filters", [None, {}, {"subtypes": ["a"]}, {"card_filters": {"subtypeFilters": ["a"]}}]
    )
    async def test_without_a_preset_the_portal_is_unchanged_and_counts_zero(
        self, db, world, filters
    ):
        portals = [_portal("Application", copy.deepcopy(filters))]
        for user in (world.admin, world.portaler):
            out = await ps.shape_admin_portals(db, user, portals)
            assert out == [{**portals[0], "stakeholder_preset_roles": 0}]

    async def test_a_malformed_stored_preset_counts_and_is_hidden(self, db, world):
        filters = {"card_filters": {"stakeholderFilters": {"owner": "u1"}}}
        out = await ps.shape_admin_portals(db, world.portaler, [_portal("Application", filters)])
        assert out[0]["filters"] == {"card_filters": {}}
        assert out[0]["stakeholder_preset_roles"] == 1

    async def test_judged_per_card_type_once_per_type(self, db, world, monkeypatch):
        """A role that may see stakeholders on Application only (a View deny
        on IT Component): the preset is kept on one type, hidden on the
        other, and the permission is read once per type, not per portal."""
        from sqlalchemy import select

        from app.models.card_type import CardType

        await create_role(
            db,
            key="typed",
            label="Typed",
            permissions={"web_portals.manage": True, "stakeholders.view": True},
        )
        user = await create_user(db, email="typed@test.com", role="typed")
        it = (await db.execute(select(CardType).where(CardType.key == "ITComponent"))).scalar_one()
        it.role_permissions = {"typed": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        calls: list[str] = []
        real = PermissionService.has_app_permission

        async def counting(db_, user_, permission, *, card_type_key=None):
            calls.append(card_type_key)
            return await real(db_, user_, permission, card_type_key=card_type_key)

        monkeypatch.setattr(PermissionService, "has_app_permission", counting)
        portals = [
            _portal("Application", copy.deepcopy(self.PRESET)),
            _portal("ITComponent", copy.deepcopy(self.PRESET)),
            _portal("Application", copy.deepcopy(self.PRESET)),
            _portal("ITComponent", copy.deepcopy(self.PRESET)),
        ]
        out = await ps.shape_admin_portals(db, user, portals)
        assert sorted(calls) == ["Application", "ITComponent"]
        kept = ["stakeholderFilters" in o["filters"]["card_filters"] for o in out]
        assert kept == [True, False, True, False]
        assert [o["stakeholder_preset_roles"] for o in out] == [2, 2, 2, 2]


class TestCheckPresetShape:
    @pytest.mark.parametrize(
        "preset",
        [
            {"owner": [123]},
            {"owner": "5f0c6f8e-6a43-4c4f-9e7a-0b6c2a1d9e11"},
            {"owner": [None]},
            {"owner": None},
            {"owner": ["u1", 5]},
            {"": ["u1"]},
            ["owner"],
            "owner",
            None,
        ],
    )
    def test_refused(self, preset):
        with pytest.raises(HTTPException) as exc:
            ps.check_preset_shape({"card_filters": {"stakeholderFilters": preset}})
        assert exc.value.status_code == 422
        assert "stakeholderFilters" in exc.value.detail

    @pytest.mark.parametrize(
        "filters",
        [
            None,
            {},
            {"card_filters": None},
            {"card_filters": {"subtypeFilters": ["a"]}},
            {"card_filters": {"stakeholderFilters": {}}},
            {"card_filters": {"stakeholderFilters": {"owner": []}}},
            {"card_filters": {"stakeholderFilters": {"owner": ["u1", EMPTY]}}},
        ],
    )
    def test_allowed(self, filters):
        ps.check_preset_shape(filters)


class TestMalformedStoredPreset:
    """A preset stored in a shape the dialog never writes fails closed for an
    under-privileged caller too: it counts as a preset, so it is kept and
    still locks the view and the card type."""

    STORED = {"card_filters": {"stakeholderFilters": {"owner": "u1"}}}

    def test_kept_on_a_re_save(self):
        out = ps.guard_stakeholder_preset(
            {"card_filters": {"subtypeFilters": ["a"]}},
            self.STORED,
            may_set=False,
            keep_stored=True,
        )
        assert out == {
            "card_filters": {
                "subtypeFilters": ["a"],
                "stakeholderFilters": {"owner": ["__unusable__"]},
            }
        }

    def test_locks_the_scope(self):
        _refused(
            lambda: ps.guard_scope_change(
                self.STORED, may_set=False, changes_view=False, changes_type=True
            )
        )
