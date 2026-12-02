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

    async def test_create_strips_the_preset(self, client, env):
        anna = str(env["anna"].id)
        portal = await _create(
            client,
            env["publisher"],
            filters={
                "card_filters": {"subtypeFilters": ["x"], "stakeholderFilters": {"owner": [anna]}}
            },
        )
        cf = portal["filters"]["card_filters"]
        assert cf["stakeholderFilters"] == {}
        assert cf["subtypeFilters"] == ["x"]

    async def test_a_stakeholder_only_create_stores_nothing(self, client, env):
        portal = await _create(
            client, env["publisher"], filters=_preset(owner=[str(env["anna"].id)])
        )
        assert portal["filters"] in (None, {})
        assert await _public_names(client) == ["CRM", "ERP", "HR"]

    @pytest.mark.parametrize(
        "body",
        [
            # Other card filters changed, a different stakeholder pick sent.
            {
                "filters": {
                    "card_filters": {"subtypeFilters": ["__empty__"], "stakeholderFilters": {}}
                }
            },
            # A body whose filters hold no card filters at all.
            {"filters": {"approval_statuses": ["DRAFT"]}},
            # Cleared.
            {"filters": None},
            # Another pick, which would probe who holds the role.
            {"filters": _preset(owner=["__empty__"])},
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

    async def test_a_card_type_change_drops_it(self, client, db, env):
        portal = await _create(client, env["admin"], filters=_preset(owner=[str(env["anna"].id)]))
        resp = await client.patch(
            f"{PORTALS}/{portal['id']}",
            json={"card_type": "ITComponent"},
            headers=auth_headers(env["publisher"]),
        )
        assert resp.status_code == 200
        assert "card_filters" not in (await self._stored(db) or {})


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
