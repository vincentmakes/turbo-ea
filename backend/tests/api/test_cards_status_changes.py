"""A card's ``status`` moves through the archive and restore routes only.

``PATCH /cards/{id}`` and ``PATCH /cards/bulk`` ask for edit rights, archiving
for its own permission, so neither may move ``status``: a value other than the
stored one is a 422 naming the routes, for an admin too. The stored value sent
back is accepted, so a client that echoes a card keeps working.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.core.permissions import TECH_APP_OWNER_CARD_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.stakeholder import Stakeholder
from app.services import card_write_service
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

BULK = "/api/v1/cards/bulk"
STATUS_REFUSED = (
    "An edit cannot change a card's status. Archive a card with "
    "POST /cards/{id}/archive and bring it back with POST /cards/{id}/restore."
)


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(
        db,
        key="editor",
        label="Bulk editor",
        permissions={**VIEWER_PERMISSIONS, "inventory.edit": True, "inventory.bulk_edit": True},
    )
    await create_card_type(db, key="Application", label="Application", fields_schema=[])
    await create_stakeholder_role_def(
        db,
        card_type_key="Application",
        key="technical_application_owner",
        label="Technical Application Owner",
        permissions=TECH_APP_OWNER_CARD_PERMISSIONS,
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    owner = await create_user(db, email="owner@test.com", role="viewer")
    editor = await create_user(db, email="editor@test.com", role="editor")
    card = await create_card(db, card_type="Application", name="Owned", user_id=admin.id)
    other = await create_card(db, card_type="Application", name="Other", user_id=admin.id)
    db.add(Stakeholder(card_id=card.id, user_id=owner.id, role="technical_application_owner"))
    await db.flush()
    return {"admin": admin, "owner": owner, "editor": editor, "card": card, "other": other}


async def _stored(db, card):
    await db.refresh(card)
    return card.status, card.archived_at


def _names_the_routes(resp):
    assert resp.status_code == 422, resp.text
    assert resp.json()["detail"] == STATUS_REFUSED


class TestPatch:
    @pytest.mark.parametrize("who", ["owner", "admin"])
    @pytest.mark.parametrize("status", ["ARCHIVED", "X", None])
    async def test_a_new_status_is_refused(self, client, db, env, who, status):
        resp = await client.patch(
            f"/api/v1/cards/{env['card'].id}",
            json={"status": status, "description": "changed"},
            headers=auth_headers(env[who]),
        )
        _names_the_routes(resp)
        assert await _stored(db, env["card"]) == ("ACTIVE", None)
        assert env["card"].description != "changed"

    async def test_an_archived_card_is_not_restored(self, client, db, env):
        env["card"].status = "ARCHIVED"
        await db.flush()
        resp = await client.patch(
            f"/api/v1/cards/{env['card'].id}",
            json={"status": "ACTIVE"},
            headers=auth_headers(env["owner"]),
        )
        _names_the_routes(resp)
        assert (await _stored(db, env["card"]))[0] == "ARCHIVED"

    async def test_an_edit_that_echoes_the_status_is_saved(self, client, db, env):
        resp = await client.patch(
            f"/api/v1/cards/{env['card'].id}",
            json={"status": "ACTIVE", "description": "changed"},
            headers=auth_headers(env["owner"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["description"] == "changed"
        assert await _stored(db, env["card"]) == ("ACTIVE", None)

    async def test_a_plain_edit_still_works(self, client, db, env):
        resp = await client.patch(
            f"/api/v1/cards/{env['card'].id}",
            json={"name": "Renamed"},
            headers=auth_headers(env["owner"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["name"] == "Renamed"


class TestBulk:
    @pytest.mark.parametrize("who", ["editor", "admin"])
    @pytest.mark.parametrize("dry_run", [False, True])
    async def test_a_new_status_is_refused_for_the_whole_call(self, client, db, env, who, dry_run):
        resp = await client.patch(
            BULK,
            json={
                "ids": [str(env["card"].id), str(env["other"].id)],
                "updates": {"status": "ARCHIVED", "description": "changed"},
                "dry_run": dry_run,
            },
            headers=auth_headers(env[who]),
        )
        _names_the_routes(resp)
        for card in (env["card"], env["other"]):
            assert await _stored(db, card) == ("ACTIVE", None)
            assert card.description != "changed"

    async def test_one_card_that_would_move_refuses_the_call(self, client, db, env):
        env["other"].status = "ARCHIVED"
        await db.flush()
        resp = await client.patch(
            BULK,
            json={
                "ids": [str(env["card"].id), str(env["other"].id)],
                "updates": {"status": "ACTIVE"},
            },
            headers=auth_headers(env["editor"]),
        )
        _names_the_routes(resp)
        assert (await _stored(db, env["other"]))[0] == "ARCHIVED"

    async def test_an_echoed_status_is_accepted(self, client, db, env):
        resp = await client.patch(
            BULK,
            json={
                "ids": [str(env["card"].id)],
                "updates": {"status": "ACTIVE", "description": "changed"},
            },
            headers=auth_headers(env["editor"]),
        )
        assert resp.status_code == 200, resp.text
        assert await _stored(db, env["card"]) == ("ACTIVE", None)
        assert env["card"].description == "changed"


class TestCheckStatusUnchanged:
    @pytest.mark.parametrize("updates", [{}, {"name": "x"}, {"status": "ACTIVE"}])
    def test_accepted(self, updates):
        assert card_write_service.check_status_unchanged("ACTIVE", updates) is None

    @pytest.mark.parametrize("value", ["ARCHIVED", "active", "", None])
    def test_refused(self, value):
        with pytest.raises(HTTPException) as exc:
            card_write_service.check_status_unchanged("ACTIVE", {"status": value})
        assert exc.value.status_code == 422
        assert exc.value.detail == STATUS_REFUSED
