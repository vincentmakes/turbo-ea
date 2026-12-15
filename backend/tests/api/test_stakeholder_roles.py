"""Integration tests for the stakeholder role definition endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)


async def _assign(db, *, card, user, role):
    """Give ``user`` the stakeholder ``role`` on ``card``."""
    from app.models.stakeholder import Stakeholder

    stakeholder = Stakeholder(card_id=card.id, user_id=user.id, role=role)
    db.add(stakeholder)
    await db.flush()
    return stakeholder


# ---------------------------------------------------------------------------
# GET /metamodel/types/{type_key}/stakeholder-roles
# ---------------------------------------------------------------------------


class TestListStakeholderRoles:
    async def test_list_roles_for_type(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="observer", label="Observer"
        )

        response = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        keys = [r["key"] for r in response.json()]
        assert "responsible" in keys
        assert "observer" in keys

    async def test_each_role_carries_its_required_flag(self, client, db):
        """``required`` (#1527) on the admin list, the single read and the
        card page's picker list (``GET /stakeholder-roles?type_key=``)."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible", required=True
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="observer", label="Observer", sort_order=1
        )
        h = auth_headers(admin)
        base = "/api/v1/metamodel/types/Application/stakeholder-roles"
        listed = (await client.get(base, headers=h)).json()
        assert {r["key"]: r["required"] for r in listed} == {
            "responsible": True,
            "observer": False,
        }
        assert (await client.get(f"{base}/responsible", headers=h)).json()["required"] is True
        assert (await client.get(f"{base}/observer", headers=h)).json()["required"] is False
        picker = await client.get("/api/v1/stakeholder-roles?type_key=Application", headers=h)
        assert {r["key"]: r["required"] for r in picker.json()} == {
            "responsible": True,
            "observer": False,
        }

    async def test_excludes_archived_by_default(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="archivedRole",
            label="Archived",
            is_archived=True,
        )

        response = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            headers=auth_headers(admin),
        )
        keys = [r["key"] for r in response.json()]
        assert "archivedRole" not in keys

    async def test_nonexistent_type_returns_404(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")

        response = await client.get(
            "/api/v1/metamodel/types/Nonexistent/stakeholder-roles",
            headers=auth_headers(admin),
        )
        assert response.status_code == 404


# ---------------------------------------------------------------------------
# POST /metamodel/types/{type_key}/stakeholder-roles
# ---------------------------------------------------------------------------


class TestCreateStakeholderRole:
    async def test_create_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={
                "key": "technicalOwner",
                "label": "Technical Owner",
                "permissions": {"card.view": True, "card.edit": True},
            },
            headers=auth_headers(admin),
        )
        assert response.status_code == 201
        data = response.json()
        assert data["key"] == "technicalOwner"
        assert data["card_type_key"] == "Application"
        assert data["stakeholder_count"] == 0

    async def test_duplicate_key_returns_409(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={"key": "responsible", "label": "Duplicate"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 409

    async def test_invalid_key_pattern_rejected(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={"key": "BAD-KEY!", "label": "Bad"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 422

    async def test_unknown_permission_key_rejected(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={
                "key": "badPerms",
                "label": "Bad",
                "permissions": {"fake.permission": True},
            },
            headers=auth_headers(admin),
        )
        assert response.status_code == 422

    async def test_wildcard_not_allowed(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={
                "key": "wildcardRole",
                "label": "Wildcard",
                "permissions": {"*": True},
            },
            headers=auth_headers(admin),
        )
        assert response.status_code == 422

    async def test_nonexistent_type_returns_404(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")

        response = await client.post(
            "/api/v1/metamodel/types/Nonexistent/stakeholder-roles",
            json={"key": "testRole", "label": "Test"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 404


# ---------------------------------------------------------------------------
# PATCH /metamodel/types/{type_key}/stakeholder-roles/{role_key}
# ---------------------------------------------------------------------------


class TestUpdateStakeholderRole:
    async def test_update_label(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"label": "Primary Owner"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["label"] == "Primary Owner"

    async def test_null_translations_normalised(self, client, db):
        """`translations` is NOT NULL — clearing every translation must not 500.

        Asserted on the stored column: the response serializer masks a NULL with
        ``or {}``, so asserting on the response would be vacuous.
        """
        from sqlalchemy import select

        from app.models.stakeholder_role_definition import StakeholderRoleDefinition

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"translations": None},
            headers=auth_headers(admin),
        )

        assert response.status_code == 200
        stored = await db.execute(
            select(StakeholderRoleDefinition.translations).where(
                StakeholderRoleDefinition.card_type_key == "Application",
                StakeholderRoleDefinition.key == "responsible",
            )
        )
        assert stored.scalar_one() == {}

    async def test_description_translations_round_trip(self, client, db):
        """A role's description is translated under ``translations.description``
        beside ``translations.label``, and every end-user read carries both."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        translations = {
            "label": {"de": "Verantwortlich"},
            "description": {"de": "Pflegt die Karte.", "fr": "Tient la fiche à jour."},
        }

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"description": "Keeps the card current.", "translations": translations},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["translations"] == translations

        for params in ({"type_key": "Application"}, {}):
            listed = await client.get(
                "/api/v1/stakeholder-roles", params=params, headers=auth_headers(admin)
            )
            assert listed.status_code == 200
            [role] = [r for r in listed.json() if r["key"] == "responsible"]
            assert role["description"] == "Keeps the card current.", params
            assert role["translations"] == translations, params

    async def test_null_description_clears_it_and_omitting_it_keeps_it(self, client, db):
        """The role form sends an emptied description as ``null``; that must clear
        the stored text, while a PATCH that leaves the field out keeps it."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="responsible",
            label="Responsible",
            description="Keeps the card current.",
        )
        path = "/api/v1/metamodel/types/Application/stakeholder-roles/responsible"

        kept = await client.patch(path, json={"label": "Owner"}, headers=auth_headers(admin))
        assert kept.status_code == 200
        assert kept.json()["description"] == "Keeps the card current."

        cleared = await client.patch(path, json={"description": None}, headers=auth_headers(admin))
        assert cleared.status_code == 200
        assert cleared.json()["description"] is None
        assert cleared.json()["label"] == "Owner"

        listed = await client.get(
            "/api/v1/stakeholder-roles",
            params={"type_key": "Application"},
            headers=auth_headers(admin),
        )
        [role] = [r for r in listed.json() if r["key"] == "responsible"]
        assert role["description"] is None

    async def test_explicit_null_on_a_not_null_field_is_422_and_changes_nothing(self, client, db):
        """``required: null`` (and the same on every other NOT NULL column) used
        to reach ``setattr`` and 500 on the flush; the schema refuses it."""
        from app.models.stakeholder_role_definition import StakeholderRoleDefinition

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        srd = await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="responsible",
            label="Responsible",
            permissions={"card.view": True},
            required=True,
            counts_for_quality=True,
            color="#123456",
            sort_order=3,
            description="Keeps the card current.",
        )
        path = "/api/v1/metamodel/types/Application/stakeholder-roles/responsible"

        for field in (
            "required",
            "counts_for_quality",
            "label",
            "color",
            "permissions",
            "sort_order",
        ):
            response = await client.patch(
                path,
                # Paired with a valid edit, so a 422 proves the whole body was refused.
                json={field: None, "description": "Should not land."},
                headers=auth_headers(admin),
            )
            assert response.status_code == 422, (field, response.text)
            [error] = response.json()["detail"]
            assert error["loc"][-1] == field

        stored = await db.get(StakeholderRoleDefinition, srd.id)
        await db.refresh(stored)
        assert stored.required is True
        assert stored.counts_for_quality is True
        assert stored.label == "Responsible"
        assert stored.color == "#123456"
        assert stored.sort_order == 3
        assert stored.permissions == {"card.view": True}
        assert stored.description == "Keeps the card current."

    async def test_a_normal_patch_of_the_same_fields_still_works(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"required": True, "counts_for_quality": False, "color": "#abcdef"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        body = response.json()
        assert body["required"] is True
        assert body["counts_for_quality"] is False
        assert body["color"] == "#abcdef"

    async def test_viewer_cannot_update_description(self, client, db):
        from app.core.permissions import VIEWER_PERMISSIONS

        await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
        viewer = await create_user(db, email="viewer@test.com", role="viewer")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"description": "Nope", "translations": {"description": {"de": "Nein"}}},
            headers=auth_headers(viewer),
        )
        assert response.status_code == 403

    async def test_cannot_update_archived(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="oldRole",
            label="Old",
            is_archived=True,
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/oldRole",
            json={"label": "Updated"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 400

    async def test_nonexistent_returns_404(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/nonexistent",
            json={"label": "Nope"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 404


# ---------------------------------------------------------------------------
# POST .../archive + .../restore
# ---------------------------------------------------------------------------


class TestArchiveRestoreStakeholderRole:
    async def test_archive_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="observer", label="Observer"
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/observer/archive",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["is_archived"] is True

    async def test_cannot_archive_last_active_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="onlyRole", label="Only Role"
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/onlyRole/archive",
            headers=auth_headers(admin),
        )
        assert response.status_code == 409

    async def test_cannot_archive_already_archived(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="already",
            label="Already",
            is_archived=True,
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/already/archive",
            headers=auth_headers(admin),
        )
        assert response.status_code == 400

    async def test_restore_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="archivedRole",
            label="Archived",
            is_archived=True,
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/archivedRole/restore",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["is_archived"] is False

    async def test_archive_affected_count_is_scoped_to_the_card_type(self, client, db):
        """Regression: the reported impact used to include every card type."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        member = await create_user(db, email="member@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_card_type(db, key="ITComponent", label="IT Component")
        for type_key in ("Application", "ITComponent"):
            await create_stakeholder_role_def(
                db, card_type_key=type_key, key="responsible", label="Responsible"
            )
            await create_stakeholder_role_def(
                db, card_type_key=type_key, key="observer", label="Observer"
            )

        app_card = await create_card(db, card_type="Application", name="App")
        itc_card = await create_card(db, card_type="ITComponent", name="ITC")
        await _assign(db, card=app_card, user=member, role="responsible")
        await _assign(db, card=itc_card, user=member, role="responsible")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible/archive",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["affected_stakeholders_count"] == 1

    async def test_restore_non_archived_returns_400(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="activeRole", label="Active"
        )

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles/activeRole/restore",
            headers=auth_headers(admin),
        )
        assert response.status_code == 400


# ---------------------------------------------------------------------------
# Key grammar — camelCase, matching every other metamodel key (#907)
# ---------------------------------------------------------------------------


class TestRoleKeyGrammar:
    async def test_camel_case_key_accepted(self, client, db):
        """The shared KeyInput component produces camelCase; the API must take it.

        This is the exact key shape the reporter in #907 typed and had rejected.
        """
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={"key": "businessArchitect", "label": "Business Architect"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 201
        assert response.json()["key"] == "businessArchitect"

    async def test_underscore_key_rejected(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={"key": "business_architect", "label": "Business Architect"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 422

    async def test_too_short_key_rejected(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={"key": "ab", "label": "Too short"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 422


# ---------------------------------------------------------------------------
# GET .../stakeholder-roles/{role_key}/usage
# ---------------------------------------------------------------------------


class TestStakeholderRoleUsage:
    async def test_unused_role_can_be_deleted(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )

        response = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward/usage",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        data = response.json()
        assert data["stakeholder_count"] == 0
        assert data["card_count"] == 0
        assert data["survey_count"] == 0
        assert data["is_last_active"] is False
        assert data["can_delete"] is True

    async def test_usage_counts_are_scoped_to_the_card_type(self, client, db):
        """A role key shared by two card types must not pool their counts.

        ``stakeholders.role`` is a bare string with no foreign key, and
        ``responsible`` is defined on every card type — counting by role key
        alone reported every assignment in the instance.
        """
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        member = await create_user(db, email="member@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_card_type(db, key="ITComponent", label="IT Component")
        for type_key in ("Application", "ITComponent"):
            await create_stakeholder_role_def(
                db, card_type_key=type_key, key="responsible", label="Responsible"
            )
            await create_stakeholder_role_def(
                db, card_type_key=type_key, key="observer", label="Observer"
            )

        app_card = await create_card(db, card_type="Application", name="App")
        itc_card = await create_card(db, card_type="ITComponent", name="ITC")
        await _assign(db, card=app_card, user=member, role="responsible")
        await _assign(db, card=itc_card, user=member, role="responsible")

        response = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible/usage",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        data = response.json()
        # Only the Application assignment counts, not the ITComponent one.
        assert data["stakeholder_count"] == 1
        assert data["card_count"] == 1
        assert data["can_delete"] is False


# ---------------------------------------------------------------------------
# DELETE /metamodel/types/{type_key}/stakeholder-roles/{role_key}
# ---------------------------------------------------------------------------


class TestDeleteStakeholderRole:
    async def test_delete_unused_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="typoRole", label="Typo"
        )

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/typoRole",
            headers=auth_headers(admin),
        )
        assert response.status_code == 204

        listing = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles?include_archived=true",
            headers=auth_headers(admin),
        )
        assert "typoRole" not in [r["key"] for r in listing.json()]

    async def test_delete_prunes_legacy_jsonb_mirror(self, client, db):
        """The JSONB mirror must lose the entry too, or the role can reappear.

        ``_roles_for_type`` falls back to ``card_types.stakeholder_roles``
        whenever the definition table has no rows for a type.
        """
        from sqlalchemy import select

        from app.models.card_type import CardType

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(
            db,
            key="Application",
            label="Application",
            stakeholder_roles=[
                {"key": "responsible", "label": "Responsible"},
                {"key": "typoRole", "label": "Typo"},
            ],
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="typoRole", label="Typo"
        )

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/typoRole",
            headers=auth_headers(admin),
        )
        assert response.status_code == 204

        card_type = (
            await db.execute(select(CardType).where(CardType.key == "Application"))
        ).scalar_one()
        await db.refresh(card_type)
        assert [r["key"] for r in card_type.stakeholder_roles] == ["responsible"]

    async def test_cannot_delete_role_in_use(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        member = await create_user(db, email="member@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )
        card = await create_card(db, card_type="Application", name="App")
        await _assign(db, card=card, user=member, role="dataSteward")

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            headers=auth_headers(admin),
        )
        assert response.status_code == 409
        assert "archive" in response.json()["detail"].lower()

    async def test_cannot_delete_role_targeted_by_survey(self, client, db):
        from app.models.survey import Survey

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )
        db.add(
            Survey(
                name="Annual review",
                message="",
                target_type_key="Application",
                target_roles=["dataSteward"],
            )
        )
        await db.flush()

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            headers=auth_headers(admin),
        )
        assert response.status_code == 409
        assert "survey" in response.json()["detail"].lower()

    async def test_cannot_delete_last_active_role(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="onlyRole", label="Only Role"
        )

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/onlyRole",
            headers=auth_headers(admin),
        )
        assert response.status_code == 409

    async def test_nonexistent_returns_404(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.delete(
            "/api/v1/metamodel/types/Application/stakeholder-roles/ghostRole",
            headers=auth_headers(admin),
        )
        assert response.status_code == 404


# ---------------------------------------------------------------------------
# PATCH — re-keying an unused role
# ---------------------------------------------------------------------------


class TestReKeyStakeholderRole:
    async def test_rekey_unused_role(self, client, db):
        """The reporter's case in #907: a just-created role with a typo'd key."""
        from sqlalchemy import select

        from app.models.card_type import CardType

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(
            db,
            key="Application",
            label="Application",
            stakeholder_roles=[
                {"key": "responsible", "label": "Responsible"},
                {"key": "bsnessArchitect", "label": "Business Architect"},
            ],
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="bsnessArchitect", label="Business Architect"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/bsnessArchitect",
            json={"key": "businessArchitect"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["key"] == "businessArchitect"

        # The legacy JSONB mirror follows the rename.
        card_type = (
            await db.execute(select(CardType).where(CardType.key == "Application"))
        ).scalar_one()
        await db.refresh(card_type)
        assert "businessArchitect" in [r["key"] for r in card_type.stakeholder_roles]
        assert "bsnessArchitect" not in [r["key"] for r in card_type.stakeholder_roles]

    async def test_cannot_rekey_role_in_use(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        member = await create_user(db, email="member@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )
        card = await create_card(db, card_type="Application", name="App")
        await _assign(db, card=card, user=member, role="dataSteward")

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            json={"key": "dataOwner"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 409

    async def test_cannot_rekey_onto_existing_key(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            json={"key": "responsible"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 409

    async def test_can_rekey_the_last_active_role(self, client, db):
        """Renaming keeps the role, so the active-role count is unchanged.

        Being the type's only role blocks a *delete*, never a rename — gating
        both on the same flag made single-role types permanently un-renamable.
        """
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="onlyRole", label="Only Role"
        )

        usage = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles/onlyRole/usage",
            headers=auth_headers(admin),
        )
        assert usage.json()["is_last_active"] is True
        assert usage.json()["can_delete"] is False
        assert usage.json()["can_rekey"] is True

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/onlyRole",
            json={"key": "theOnlyRole"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["key"] == "theOnlyRole"

    async def test_rekey_carries_survey_targets_with_it(self, client, db):
        """A survey targeting the role must not block the rename — it follows.

        `surveys.target_roles` is a bare JSONB array of key strings, so without
        this the survey would silently target a key that no longer exists.
        """
        from sqlalchemy import select

        from app.models.survey import Survey

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )
        survey = Survey(
            name="Annual review",
            message="",
            target_type_key="Application",
            target_roles=["responsible", "dataSteward"],
        )
        db.add(survey)
        await db.flush()

        usage = await client.get(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward/usage",
            headers=auth_headers(admin),
        )
        assert usage.json()["survey_count"] == 1
        # Blocks a delete, but not a rename.
        assert usage.json()["can_delete"] is False
        assert usage.json()["can_rekey"] is True

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            json={"key": "dataOwner"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200

        refreshed = (await db.execute(select(Survey).where(Survey.id == survey.id))).scalar_one()
        await db.refresh(refreshed)
        assert refreshed.target_roles == ["responsible", "dataOwner"]

    async def test_legacy_snake_case_key_is_grandfathered(self, client, db):
        """A pre-camelCase key keeps working; only *new* keys are validated.

        Snake_case roles can exist from an older release, a direct API call, or
        a workspace-transfer import. Editing such a role's label must not force
        the admin to re-key it.
        """
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="data_steward", label="Data Steward"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/data_steward",
            json={"label": "Data Custodian"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["label"] == "Data Custodian"
        assert response.json()["key"] == "data_steward"

    async def test_legacy_key_can_be_corrected_to_camel_case(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="data_steward", label="Data Steward"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/data_steward",
            json={"key": "dataSteward"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        assert response.json()["key"] == "dataSteward"

    async def test_rekey_to_invalid_key_rejected(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="dataSteward", label="Data Steward"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/dataSteward",
            json={"key": "data_steward"},
            headers=auth_headers(admin),
        )
        assert response.status_code == 422


# ---------------------------------------------------------------------------
# GET /stakeholder-roles/permissions-schema
# ---------------------------------------------------------------------------


class TestCardPermissionsSchema:
    async def test_returns_schema(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")

        response = await client.get(
            "/api/v1/stakeholder-roles/permissions-schema",
            headers=auth_headers(admin),
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, dict)
        assert len(data) > 0


# ---------------------------------------------------------------------------
# Legacy permission keys (migration 024 leftovers)
# ---------------------------------------------------------------------------


class TestLegacyPermissionKeys:
    """A pre-024 install carries ``card.quality_seal`` /
    ``card.manage_subscriptions`` in ``permissions``.

    Migration 024 rewrote the ``fs.`` prefix to ``card.`` without applying the
    semantic rename it was named after, and 033 repaired only the app-level
    twins. The admin panel renders solely the keys in the permissions schema, so
    these were invisible and un-removable, yet it resent the stored map verbatim
    on every save — and the validator rejected the whole request, discarding the
    colour, label and translation edits riding along with it.
    """

    async def test_patch_with_legacy_keys_saves_and_strips_them(self, client, db):
        """The reported bug: changing a colour on a legacy role did nothing."""
        from sqlalchemy import select

        from app.models.stakeholder_role_definition import StakeholderRoleDefinition

        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="responsible",
            label="Responsible",
            color="#757575",
            permissions={
                "card.view": True,
                "card.quality_seal": True,
                "card.manage_subscriptions": True,
            },
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            # Exactly what the admin panel sends: the stored map echoed back.
            json={
                "color": "#ff0000",
                "permissions": {
                    "card.view": True,
                    "card.quality_seal": True,
                    "card.manage_subscriptions": True,
                },
            },
            headers=auth_headers(admin),
        )

        assert response.status_code == 200
        assert response.json()["color"] == "#ff0000"
        # The save also cleans the row, so the role repairs itself as it is edited.
        stored = await db.execute(
            select(StakeholderRoleDefinition.permissions).where(
                StakeholderRoleDefinition.card_type_key == "Application",
                StakeholderRoleDefinition.key == "responsible",
            )
        )
        assert stored.scalar_one() == {"card.view": True}

    async def test_legacy_keys_are_not_remapped_to_modern_equivalents(self, client, db):
        """Dropping must not become a silent privilege escalation."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"permissions": {"card.quality_seal": True, "card.manage_subscriptions": True}},
            headers=auth_headers(admin),
        )

        assert response.status_code == 200
        perms = response.json()["permissions"]
        assert perms == {}
        assert "card.approval_status" not in perms
        assert "card.manage_stakeholders" not in perms

    async def test_create_strips_legacy_keys(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.post(
            "/api/v1/metamodel/types/Application/stakeholder-roles",
            json={
                "key": "dataSteward",
                "label": "Data Steward",
                "permissions": {"card.view": True, "card.quality_seal": True},
            },
            headers=auth_headers(admin),
        )

        assert response.status_code == 201
        assert response.json()["permissions"] == {"card.view": True}

    async def test_unknown_key_still_rejected_alongside_a_legacy_one(self, client, db):
        """Forgiving the two known leftovers must not open the guard generally."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db, card_type_key="Application", key="responsible", label="Responsible"
        )

        response = await client.patch(
            "/api/v1/metamodel/types/Application/stakeholder-roles/responsible",
            json={"permissions": {"card.quality_seal": True, "fake.permission": True}},
            headers=auth_headers(admin),
        )

        assert response.status_code == 422
        # Assert on the validator's message, not the whole body: Pydantic echoes
        # the submitted input back under "input", so the forgiven key appears
        # there regardless of whether it was a reason for the rejection.
        messages = " ".join(d.get("msg", "") for d in response.json()["detail"])
        assert "fake.permission" in messages
        assert "card.quality_seal" not in messages


# ---------------------------------------------------------------------------
# PUT /metamodel/types/{type_key}/stakeholder-roles/order (#1439)
# ---------------------------------------------------------------------------


class TestReorderStakeholderRoles:
    URL = "/api/v1/metamodel/types/Application/stakeholder-roles/order"

    async def _env(self, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")
        for i, (key, label) in enumerate(
            [("responsible", "Responsible"), ("observer", "Observer"), ("dataSteward", "Steward")]
        ):
            await create_stakeholder_role_def(
                db, card_type_key="Application", key=key, label=label, sort_order=i
            )
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="formerOwner",
            label="Former",
            sort_order=3,
            is_archived=True,
        )
        return admin

    async def _audit(self, db):
        from sqlalchemy import select

        from app.models.audit_log import AuditLogEntry

        await db.rollback()
        rows = await db.execute(
            select(AuditLogEntry).where(AuditLogEntry.action == "admin.stakeholder_role.reordered")
        )
        return list(rows.scalars().all())

    async def test_reorder_persists_and_is_audited(self, client, db):
        admin = await self._env(db)
        order = ["dataSteward", "responsible", "formerOwner", "observer"]
        r = await client.put(self.URL, json={"keys": order}, headers=auth_headers(admin))
        assert r.status_code == 200, r.text
        assert [x["key"] for x in r.json()] == order
        assert [x["sort_order"] for x in r.json()] == [0, 1, 2, 3]
        # The archived role comes back too: the panel lists it under its toggle.
        assert r.json()[2]["is_archived"] is True

        picker = await client.get(
            "/api/v1/stakeholder-roles?type_key=Application", headers=auth_headers(admin)
        )
        assert [x["key"] for x in picker.json()] == ["dataSteward", "responsible", "observer"]

        (row,) = await self._audit(db)
        assert (row.target_type, row.target_id, row.target_label) == (
            "card_type",
            "Application",
            "Application",
        )
        assert row.details == {
            "context": {
                "card_type": "Application",
                "order": ["Steward", "Responsible", "Former", "Observer"],
            }
        }

    async def test_an_unchanged_order_writes_no_audit_row(self, client, db):
        admin = await self._env(db)
        order = ["responsible", "observer", "dataSteward", "formerOwner"]
        r = await client.put(self.URL, json={"keys": order}, headers=auth_headers(admin))
        assert r.status_code == 200, r.text
        assert await self._audit(db) == []

    async def test_every_role_must_be_listed_once(self, client, db):
        admin = await self._env(db)
        for keys in (
            ["responsible", "observer", "dataSteward"],  # archived role left out
            ["responsible", "observer", "dataSteward", "formerOwner", "ghost"],
            ["responsible", "observer", "dataSteward", "formerOwner", "observer"],
        ):
            r = await client.put(self.URL, json={"keys": keys}, headers=auth_headers(admin))
            assert r.status_code == 400, keys

    async def test_unknown_type_is_404(self, client, db):
        admin = await self._env(db)
        r = await client.put(
            "/api/v1/metamodel/types/Nope/stakeholder-roles/order",
            json={"keys": []},
            headers=auth_headers(admin),
        )
        assert r.status_code == 404

    async def test_requires_admin_metamodel(self, client, db):
        await self._env(db)
        await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
        viewer = await create_user(db, email="viewer@test.com", role="viewer")
        r = await client.put(
            self.URL,
            json={"keys": ["observer", "responsible", "dataSteward", "formerOwner"]},
            headers=auth_headers(viewer),
        )
        assert r.status_code == 403


# ---------------------------------------------------------------------------
# GET /metamodel/stakeholder-roles — every visible type's roles in one call
# ---------------------------------------------------------------------------


class TestStakeholderRolesByType:
    async def test_shape_for_a_plain_member(self, client, db):
        await create_role(db, key="member", label="Member", permissions={"inventory.view": True})
        member = await create_user(db, email="member@test.com", role="member")
        await create_card_type(db, key="Application", label="Application")
        await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key="responsible",
            label="Responsible",
            description="Owns it",
            translations={"de": {"label": "Verantwortlich"}},
            required=True,
        )
        await create_card_type(
            db, key="Legacy", label="Legacy", stakeholder_roles=[{"key": "owner", "label": "Own"}]
        )

        response = await client.get(
            "/api/v1/metamodel/stakeholder-roles", headers=auth_headers(member)
        )
        assert response.status_code == 200
        body = response.json()
        assert body["Application"] == [
            {
                "key": "responsible",
                "label": "Responsible",
                "color": "#757575",
                "description": "Owns it",
                "translations": {"de": {"label": "Verantwortlich"}},
                "counts_for_quality": True,
                "required": True,
            }
        ]
        # A legacy entry is completed to the same shape (never required).
        assert body["Legacy"] == [
            {
                "key": "owner",
                "label": "Own",
                "color": None,
                "description": None,
                "translations": {},
                "counts_for_quality": True,
                "required": False,
            }
        ]

    async def test_hidden_type_is_absent(self, client, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Shown", label="Shown")
        await create_card_type(db, key="Gone", label="Gone", is_hidden=True)

        response = await client.get(
            "/api/v1/metamodel/stakeholder-roles", headers=auth_headers(admin)
        )
        assert response.status_code == 200
        assert "Shown" in response.json()
        assert "Gone" not in response.json()

    async def test_requires_authentication(self, client, db):
        response = await client.get("/api/v1/metamodel/stakeholder-roles")
        assert response.status_code == 401

    async def test_not_captured_by_the_per_type_route(self, client, db):
        """A card type keyed ``stakeholder-roles`` cannot exist, but the
        per-type list route must not swallow the path either: the answer is the
        by-type mapping, not a 404 for a type named ``stakeholder-roles``."""
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        admin = await create_user(db, email="admin@test.com", role="admin")
        await create_card_type(db, key="Application", label="Application")

        response = await client.get(
            "/api/v1/metamodel/stakeholder-roles", headers=auth_headers(admin)
        )
        assert response.status_code == 200
        assert isinstance(response.json(), dict)
        assert [r["key"] for r in response.json()["Application"]] == ["responsible", "observer"]
