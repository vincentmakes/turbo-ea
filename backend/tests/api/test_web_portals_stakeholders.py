"""The Stakeholders preset on card-list web portals (#1481): stored and
applied for an admin who may see stakeholders, offered by
``/filter-options`` only to them, kept as stored for anyone else.

Integration tests requiring a PostgreSQL test database.
"""

from __future__ import annotations

import json

import pytest
from sqlalchemy import select

from app.models.audit_log import AuditLogEntry
from app.models.stakeholder import Stakeholder
from app.models.web_portal import WebPortal
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

PORTALS = "/api/v1/web-portals"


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
async def env(db):
    await create_role(db, key="admin", permissions={"*": True})
    # A custom role that manages portals but may not see who is assigned.
    await create_role(
        db,
        key="publisher",
        label="Publisher",
        permissions={"inventory.view": True, "web_portals.manage": True},
        is_system=False,
    )
    admin = await create_user(db, email="admin@test.com", role="admin", display_name="Admin")
    publisher = await create_user(db, email="pub@test.com", role="publisher", display_name="Pub")
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_stakeholder_role_def(db, key="owner", label="Business Owner", sort_order=0)
    await create_stakeholder_role_def(db, key="observer", label="Observer", sort_order=1)
    anna = await create_user(db, email="anna@test.com", display_name="Anna")
    ben = await create_user(db, email="ben@test.com", display_name="Ben")
    crm = await create_card(db, name="CRM", user_id=admin.id)
    erp = await create_card(db, name="ERP", user_id=admin.id)
    await create_card(db, name="HR", user_id=admin.id)
    db.add(Stakeholder(card_id=crm.id, user_id=anna.id, role="owner"))
    db.add(Stakeholder(card_id=erp.id, user_id=ben.id, role="owner"))
    db.add(Stakeholder(card_id=erp.id, user_id=anna.id, role="observer"))
    await db.flush()
    return {"admin": admin, "publisher": publisher, "anna": anna, "ben": ben}


def _preset(**picks) -> dict:
    return {"card_filters": {"stakeholderFilters": picks}}


async def _create(client, user, **body) -> dict:
    resp = await client.post(
        PORTALS,
        json={
            "name": "Apps",
            "slug": "apps",
            "card_type": "Application",
            "is_published": True,
            **body,
        },
        headers=auth_headers(user),
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _public_names(client) -> list[str]:
    resp = await client.get(f"{PORTALS}/public/apps/cards")
    assert resp.status_code == 200
    return sorted(i["name"] for i in resp.json()["items"])


class TestPresetRoundTrip:
    async def test_a_stakeholder_only_preset_is_stored_and_narrows(self, client, env):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        cf = portal["filters"]["card_filters"]
        assert cf["stakeholderFilters"] == {"owner": [anna]}
        assert await _public_names(client) == ["CRM"]
        resp = await client.get(f"{PORTALS}/{portal['id']}", headers=auth_headers(env["admin"]))
        assert resp.json()["filters"]["card_filters"]["stakeholderFilters"] == {"owner": [anna]}

    async def test_empty_and_holders(self, client, env):
        ben = str(env["ben"].id)
        await _create(client, env["admin"], filters=_preset(owner=["__empty__", ben]))
        assert await _public_names(client) == ["ERP", "HR"]

    async def test_the_preset_never_reaches_a_visitor(self, client, env):
        anna = str(env["anna"].id)
        await _create(client, env["admin"], filters=_preset(owner=[anna]))
        meta = await client.get(f"{PORTALS}/public/apps")
        assert anna not in meta.text
        assert "anna@test.com" not in meta.text
        assert "card_filters" not in meta.json()["filters"]


class TestFilterOptions:
    async def test_with_stakeholders_view(self, client, env):
        resp = await client.get(
            f"{PORTALS}/filter-options?type=Application", headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["stakeholder_roles"] == [
            {"key": "owner", "label": "Business Owner", "translations": {}},
            {"key": "observer", "label": "Observer", "translations": {}},
        ]
        anna, ben = str(env["anna"].id), str(env["ben"].id)
        assert data["stakeholder_holders"] == {
            "observer": [anna],
            "owner": sorted([anna, ben]),
        }
        assert data["stakeholder_people"] == [
            {"id": anna, "display_name": "Anna"},
            {"id": ben, "display_name": "Ben"},
        ]

    async def test_without_stakeholders_view_no_stakeholder_keys(self, client, env):
        resp = await client.get(
            f"{PORTALS}/filter-options?type=Application", headers=auth_headers(env["publisher"])
        )
        assert resp.status_code == 200
        data = resp.json()
        assert set(data) == {"fields_schema", "relation_types", "groupable_types", "tag_groups"}
        assert str(env["anna"].id) not in resp.text


class TestKeepStoredRule:
    async def _stored(self, db, slug="apps"):
        await db.flush()
        row = (
            await db.execute(
                select(WebPortal)
                .where(WebPortal.slug == slug)
                .execution_options(populate_existing=True)
            )
        ).scalar_one()
        return row.filters

    async def _create_refused(self, client, user, **body):
        resp = await client.post(
            PORTALS,
            json={"name": "Apps", "slug": "apps", "card_type": "Application", **body},
            headers=auth_headers(user),
        )
        assert resp.status_code == 403, resp.text
        assert "stakeholder" in resp.json()["detail"]
        return resp

    async def test_create_with_a_preset_is_refused(self, client, db, env):
        anna = str(env["anna"].id)
        resp = await self._create_refused(
            client,
            env["publisher"],
            filters={
                "card_filters": {"subtypeFilters": ["x"], "stakeholderFilters": {"owner": [anna]}}
            },
        )
        assert anna not in resp.text
        await db.flush()
        assert (
            await db.execute(select(WebPortal).where(WebPortal.slug == "apps"))
        ).scalar_one_or_none() is None

    async def test_a_stakeholder_only_create_is_refused(self, client, env):
        await self._create_refused(
            client, env["publisher"], filters=_preset(owner=[str(env["anna"].id)])
        )

    async def test_create_with_an_empty_preset_is_allowed(self, client, env):
        portal = await _create(
            client,
            env["publisher"],
            filters={"card_filters": {"subtypeFilters": ["x"], "stakeholderFilters": {}}},
        )
        assert portal["filters"]["card_filters"]["subtypeFilters"] == ["x"]
        # The response never carries the preset to this caller; none is stored.
        assert "stakeholderFilters" not in portal["filters"]["card_filters"]
        assert portal["stakeholder_preset_roles"] == 0

    @pytest.mark.parametrize(
        "body",
        [
            # Other card filters changed, no stakeholder pick sent.
            {
                "filters": {
                    "card_filters": {"subtypeFilters": ["__empty__"], "stakeholderFilters": {}}
                }
            },
            # A body whose filters hold no card filters at all.
            {"filters": {"approval_statuses": ["DRAFT"]}},
            # Cleared.
            {"filters": None},
        ],
    )
    async def test_update_keeps_the_stored_preset(self, client, db, env, body):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}", json=body, headers=auth_headers(env["publisher"])
        )
        assert resp.status_code == 200, resp.text
        stored = await self._stored(db)
        assert stored["card_filters"]["stakeholderFilters"] == {"owner": [anna]}
        assert "CRM" in await _public_names(client)
        assert "HR" not in await _public_names(client)

    async def test_the_stored_preset_sent_back_is_refused(self, client, db, env):
        """No equality oracle: the stored preset sent back is refused like any
        other, so a caller cannot probe which ids it holds. (The dialog sends
        no preset for such a caller.)"""
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"name": "Renamed", "filters": portal["filters"]},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403, resp.text
        assert anna not in resp.text
        assert (await self._stored(db))["card_filters"]["stakeholderFilters"] == {"owner": [anna]}

    async def test_a_different_preset_is_refused(self, client, db, env):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"filters": _preset(owner=["__empty__"])},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403
        assert (await self._stored(db))["card_filters"]["stakeholderFilters"] == {"owner": [anna]}

    async def test_a_preset_on_a_portal_with_none_is_refused(self, client, db, env):
        portal = await _create(client, env["admin"])
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"filters": _preset(owner=[str(env["ben"].id)])},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403
        assert await _public_names(client) == ["CRM", "ERP", "HR"]

    async def test_update_without_filters_leaves_them(self, client, db, env):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"name": "Renamed"},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200
        assert (await self._stored(db))["card_filters"]["stakeholderFilters"] == {"owner": [anna]}

    async def test_an_admin_with_stakeholders_view_may_change_it(self, client, db, env):
        anna, ben = str(env["anna"].id), str(env["ben"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"filters": _preset(owner=[ben])},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert (await self._stored(db))["card_filters"]["stakeholderFilters"] == {"owner": [ben]}
        assert await _public_names(client) == ["ERP"]

    async def test_an_id_is_stored_canonical(self, client, db, env):
        anna = str(env["anna"].id)
        await _create(client, env["admin"], filters=_preset(owner=[anna.upper(), anna]))
        assert (await self._stored(db))["card_filters"]["stakeholderFilters"] == {"owner": [anna]}


class TestScopeChangeKeepsThePreset:
    """An under-privileged caller cannot drop the preset by changing the view
    (a board drops every card filter) or the card type."""

    async def _stored(self, db):
        return await TestKeepStoredRule._stored(None, db)

    @pytest.mark.parametrize(
        "body",
        [
            {"view": "ppm_portfolio"},
            {"card_type": "ITComponent"},
            {"card_type": "ITComponent", "filters": {"card_filters": {"subtypeFilters": []}}},
            {"card_type": "ITComponent", "filters": None},
        ],
    )
    async def test_refused(self, client, db, env, body):
        from app.models.app_settings import AppSettings

        db.add(AppSettings(id="default", general_settings={"ppmEnabled": True}))
        await db.flush()
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}", json=body, headers=auth_headers(env["publisher"])
        )
        assert resp.status_code == 403, resp.text
        assert "stakeholder filter" in resp.json()["detail"]
        assert anna not in resp.text
        await db.flush()
        row = (
            await db.execute(
                select(WebPortal)
                .where(WebPortal.slug == "apps")
                .execution_options(populate_existing=True)
            )
        ).scalar_one()
        assert (row.view, row.card_type) == ("cards", "Application")
        assert row.filters["card_filters"]["stakeholderFilters"] == {"owner": [anna]}
        assert await _public_names(client) == ["CRM"]

    async def test_the_same_view_and_type_sent_back_is_allowed(self, client, env):
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"view": "cards", "card_type": "Application", "name": "Renamed"},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200, resp.text
        # The stored preset is kept, not read as one the caller sent.
        assert await _public_names(client) == ["CRM"]

    async def test_without_a_preset_the_type_may_change(self, client, db, env):
        portal = await _create(
            client, env["admin"], filters={"card_filters": {"subtypeFilters": ["x"]}}
        )
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200
        assert resp.json()["card_type"] == "ITComponent"

    async def test_a_privileged_caller_may_change_the_type(self, client, db, env):
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert "card_filters" not in (resp.json()["filters"] or {})

    async def test_unpublishing_and_deleting_stay_allowed(self, client, env):
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"is_published": False},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200
        resp = await client.delete(
            f"{PORTALS}/{portal['id']}", headers=auth_headers(env["publisher"])
        )
        assert resp.status_code == 204


class TestVisitorStakeholderFilter:
    TICKED = {"visitor_filters": ["subscribers"]}

    async def test_create_with_it_is_refused(self, client, env):
        resp = await client.post(
            PORTALS,
            json={
                "name": "Apps",
                "slug": "apps",
                "card_type": "Application",
                "card_config": self.TICKED,
            },
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403
        assert "stakeholder filter" in resp.json()["detail"]

    async def test_adding_it_is_refused(self, client, env):
        portal = await _create(client, env["admin"])
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_config": self.TICKED},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403

    async def test_keeping_and_removing_it_are_allowed(self, client, env):
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        url = f"{PORTALS}/{portal['id']}"
        resp = await client.patch(
            url,
            json={"card_config": {**self.TICKED, "visitor_can_add_filters": False}},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["card_config"]["visitor_filters"] == ["subscribers"]
        resp = await client.patch(
            url,
            json={"card_config": {"visitor_filters": []}},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200
        assert resp.json()["card_config"]["visitor_filters"] == []

    async def test_a_privileged_caller_may_add_it(self, client, env):
        portal = await _create(client, env["admin"])
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_config": self.TICKED},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200


class TestAudit:
    async def test_the_preset_is_logged_by_label(self, client, db, env):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"])
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"filters": _preset(owner=[anna, "__empty__"])},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        await db.rollback()
        rows = (
            (
                await db.execute(
                    select(AuditLogEntry).where(AuditLogEntry.action == "admin.web_portal.updated")
                )
            )
            .scalars()
            .all()
        )
        [entry] = rows
        items = [i for i in entry.details["items"] if i.get("filter") == "stakeholders"]
        [item] = items
        assert item["old"] == []
        # Ordered by the stored value; compared as a set, the id is random.
        assert sorted(item["new"]) == ["Business Owner: Anna", "Business Owner: —"]
        assert anna not in json.dumps(entry.details)

    async def test_a_type_change_labels_each_side_from_its_own_type(self, client, db, env):
        """Role keys belong to a card type: on a type change the old preset is
        labelled from the old type's roles, the new one from the new type's."""
        await create_stakeholder_role_def(
            db, card_type_key="ITComponent", key="owner", label="Technical Owner"
        )
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent", "filters": _preset(owner=[str(env["ben"].id)])},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200, resp.text
        await db.rollback()
        [entry] = (
            (
                await db.execute(
                    select(AuditLogEntry).where(AuditLogEntry.action == "admin.web_portal.updated")
                )
            )
            .scalars()
            .all()
        )
        [item] = [i for i in entry.details["items"] if i.get("filter") == "stakeholders"]
        assert item["old"] == ["Business Owner: Anna"]
        assert item["new"] == ["Technical Owner: Ben"]

    @pytest.mark.parametrize("stored", [{"owner": "x"}, None])
    async def test_a_re_save_normalising_a_malformed_preset_is_no_change(
        self, client, db, env, stored
    ):
        """A re-save writes a malformed stored preset back in its canonical
        (fail-closed) shape; the page applies the same thing, so the log
        records no stakeholders change."""
        portal = await _create(client, env["admin"])
        row = await _row(db)
        row.filters = {"card_filters": {"subtypeFilters": ["x"], "stakeholderFilters": stored}}
        await db.flush()
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"name": "Renamed", "filters": {"card_filters": {"subtypeFilters": ["x"]}}},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200, resp.text
        assert (await _row(db)).filters["card_filters"]["stakeholderFilters"]
        entries = (
            (
                await db.execute(
                    select(AuditLogEntry).where(AuditLogEntry.action == "admin.web_portal.updated")
                )
            )
            .scalars()
            .all()
        )
        [entry] = entries
        assert entry.details["changes"]["name"]["new"] == "Renamed"
        assert [
            i for i in entry.details.get("items") or [] if i.get("filter") == "stakeholders"
        ] == []


# ---------------------------------------------------------------------------
# Final-round fixes: type changes and the visitor filter, per-type permission,
# malformed presets, and what the admin API returns to whom
# ---------------------------------------------------------------------------


async def _row(db, slug: str = "apps") -> WebPortal:
    await db.flush()
    return (
        await db.execute(
            select(WebPortal)
            .where(WebPortal.slug == slug)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


async def _typed_user(db, *, denied_type: str):
    """A portal manager who may see stakeholders on every type but
    ``denied_type`` (a View deny there takes the permission away)."""
    from app.models.card_type import CardType

    await create_role(
        db,
        key="typed",
        label="Typed",
        permissions={
            "inventory.view": True,
            "web_portals.manage": True,
            "stakeholders.view": True,
        },
        is_system=False,
    )
    user = await create_user(db, email="typed@test.com", role="typed", display_name="Typed")
    ct = (await db.execute(select(CardType).where(CardType.key == denied_type))).scalar_one()
    ct.role_permissions = {"typed": {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()
    return user


class TestVisitorFilterOnATypeChange:
    TICKED = {"visitor_filters": ["subscribers"]}

    @pytest.mark.parametrize(
        "body",
        [
            {"card_type": "ITComponent"},
            {"card_type": "ITComponent", "card_config": {"visitor_filters": ["subscribers"]}},
        ],
    )
    async def test_an_under_privileged_type_change_is_refused(self, client, db, env, body):
        """The tick was stored for Application; on IT Component it would
        publish that type's people, so it counts as introduced there."""
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}", json=body, headers=auth_headers(env["publisher"])
        )
        assert resp.status_code == 403, resp.text
        assert "stakeholder filter" in resp.json()["detail"]
        row = await _row(db)
        assert row.card_type == "Application"
        meta = (await client.get(f"{PORTALS}/public/apps")).json()
        assert meta["card_type"] == "Application"

    async def test_unticking_it_with_the_type_change_is_allowed(self, client, env):
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent", "card_config": {"visitor_filters": []}},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["card_type"] == "ITComponent"

    async def test_a_privileged_type_change_keeps_it(self, client, env):
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["card_config"]["visitor_filters"] == ["subscribers"]

    async def test_judged_on_the_new_type_not_the_stored_one(self, client, db, env):
        """May see stakeholders on Application only: moving a ticked portal
        to IT Component is refused."""
        typed = await _typed_user(db, denied_type="ITComponent")
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(typed),
        )
        assert resp.status_code == 403, resp.text

    async def test_allowed_when_the_new_type_permits_it(self, client, db, env):
        """May see stakeholders on IT Component only: moving a ticked
        Application portal there is allowed."""
        typed = await _typed_user(db, denied_type="Application")
        portal = await _create(client, env["admin"], card_config=self.TICKED)
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(typed),
        )
        assert resp.status_code == 200, resp.text


class TestScopeChangeJudgement:
    async def test_a_view_only_change_is_refused(self, client, db, env):
        """An Initiative card list switched to the PPM board keeps its card
        type, so only the view changes: still refused."""
        from app.models.app_settings import AppSettings

        db.add(AppSettings(id="default", general_settings={"ppmEnabled": True}))
        await create_card_type(db, key="Initiative", label="Initiative")
        await db.flush()
        portal = await _create(
            client,
            env["admin"],
            card_type="Initiative",
            filters=_preset(owner=[str(env["anna"].id)]),
        )
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"view": "ppm_portfolio"},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 403, resp.text
        row = await _row(db)
        assert (row.view, row.card_type) == ("cards", "Initiative")

    async def test_judged_on_the_stored_type(self, client, db, env):
        """May see stakeholders on IT Component only: moving an Application
        portal holding a preset there is refused — the preset is judged on
        the type it was set for."""
        typed = await _typed_user(db, denied_type="Application")
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(typed),
        )
        assert resp.status_code == 403, resp.text
        assert (await _row(db)).card_type == "Application"


MALFORMED = [
    {"owner": [123]},
    {"owner": "5f0c6f8e-6a43-4c4f-9e7a-0b6c2a1d9e11"},
    {"owner": [None]},
    ["owner"],
]


class TestMalformedPreset:
    @pytest.mark.parametrize("picks", MALFORMED)
    async def test_create_is_refused(self, client, db, env, picks):
        resp = await client.post(
            PORTALS,
            json={
                "name": "Apps",
                "slug": "apps",
                "card_type": "Application",
                "filters": {"card_filters": {"stakeholderFilters": picks}},
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 422, resp.text
        assert "stakeholderFilters" in resp.json()["detail"]
        await db.flush()
        assert (
            await db.execute(select(WebPortal).where(WebPortal.slug == "apps"))
        ).scalar_one_or_none() is None

    @pytest.mark.parametrize("picks", MALFORMED)
    async def test_update_is_refused(self, client, db, env, picks):
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"filters": {"card_filters": {"stakeholderFilters": picks}}},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 422, resp.text
        assert (await _row(db)).filters["card_filters"]["stakeholderFilters"] == {"owner": [anna]}

    @pytest.mark.parametrize("picks", [{}, {"owner": []}])
    async def test_an_empty_preset_is_no_pick(self, client, env, picks):
        await _create(
            client,
            env["admin"],
            filters={"card_filters": {"subtypeFilters": [], "stakeholderFilters": picks}},
        )
        assert await _public_names(client) == ["CRM", "ERP", "HR"]

    @pytest.mark.parametrize("picks", MALFORMED)
    async def test_a_stored_one_publishes_nothing(self, client, db, env, picks):
        """Stored by an older build or by hand: the page fails closed, also
        when legacy keys sit beside it, and the visitor options with it."""
        await _create(client, env["admin"], card_config={"visitor_filters": ["subscribers"]})
        row = await _row(db)
        row.filters = {"subtypes": ["x"], "card_filters": {"stakeholderFilters": picks}}
        await db.flush()
        assert await _public_names(client) == []
        meta = (await client.get(f"{PORTALS}/public/apps")).json()
        assert meta["stakeholder_options"] == {}


class TestAdminPayload:
    async def _portal(self, client, env):
        anna = str(env["anna"].id)
        return anna, await _create(
            client,
            env["admin"],
            filters={
                "card_filters": {"subtypeFilters": ["x"], **_preset(owner=[anna])["card_filters"]}
            },
        )

    async def test_a_privileged_caller_gets_the_preset(self, client, env):
        anna, created = await self._portal(client, env)
        assert created["filters"]["card_filters"]["stakeholderFilters"] == {"owner": [anna]}
        assert created["stakeholder_preset_roles"] == 1
        headers = auth_headers(env["admin"])
        listed = (await client.get(PORTALS, headers=headers)).json()
        detail = (await client.get(f"{PORTALS}/{created['id']}", headers=headers)).json()
        patched = (
            await client.patch(
                f"{PORTALS}/{created['id']}", json={"name": "Renamed"}, headers=headers
            )
        ).json()
        for got in (listed[0], detail, patched):
            assert got["filters"]["card_filters"]["stakeholderFilters"] == {"owner": [anna]}
            assert got["stakeholder_preset_roles"] == 1

    async def test_anyone_else_gets_the_count_only(self, client, env):
        anna, created = await self._portal(client, env)
        headers = auth_headers(env["publisher"])
        listed = await client.get(PORTALS, headers=headers)
        detail = await client.get(f"{PORTALS}/{created['id']}", headers=headers)
        patched = await client.patch(
            f"{PORTALS}/{created['id']}", json={"name": "Renamed"}, headers=headers
        )
        for resp in (listed, detail, patched):
            assert resp.status_code == 200, resp.text
            assert anna not in resp.text
            assert "stakeholderFilters" not in resp.text
        for got in (listed.json()[0], detail.json(), patched.json()):
            cf = got["filters"]["card_filters"]
            assert "stakeholderFilters" not in cf
            assert cf["subtypeFilters"] == ["x"]
            assert got["stakeholder_preset_roles"] == 1

    async def test_the_dialogs_re_save_without_the_preset_keeps_it(self, client, db, env):
        """What the dialog sends for a caller who may not see the preset: the
        filters it was given, the preset absent. The stored preset and the
        public page stay as they were."""
        anna, created = await self._portal(client, env)
        headers = auth_headers(env["publisher"])
        shown = (await client.get(f"{PORTALS}/{created['id']}", headers=headers)).json()
        resp = await client.patch(
            f"{PORTALS}/{created['id']}",
            json={"name": "Renamed", "filters": shown["filters"]},
            headers=headers,
        )
        assert resp.status_code == 200, resp.text
        stored = (await _row(db)).filters["card_filters"]
        assert stored["stakeholderFilters"] == {"owner": [anna]}
        assert stored["subtypeFilters"] == ["x"]
        assert await _public_names(client) == []
        # Without the subtype pick, the preset alone narrows to CRM.
        resp = await client.patch(
            f"{PORTALS}/{created['id']}",
            json={"filters": {"card_filters": {"subtypeFilters": []}}},
            headers=headers,
        )
        assert resp.status_code == 200, resp.text
        assert await _public_names(client) == ["CRM"]
