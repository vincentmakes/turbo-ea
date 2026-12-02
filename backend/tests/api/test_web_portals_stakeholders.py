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
        assert portal["filters"]["card_filters"]["stakeholderFilters"] == {}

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

    async def test_the_stored_preset_sent_back_is_kept(self, client, db, env):
        """The dialog round-trips the stored preset: a normal re-save."""
        anna = str(env["anna"].id)
        portal = await _create(client, env["admin"], filters=_preset(owner=[anna]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"name": "Renamed", "filters": portal["filters"]},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200, resp.text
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
