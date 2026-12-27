"""Integration tests for the /todos and /cards/{id}/todos endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

import uuid

import pytest
from fastapi import HTTPException

from app.api.v1.todos import _create_todo, _list_scope, _require_others_todos
from app.core.permissions import VIEWER_PERMISSIONS
from app.models.todo import Todo
from app.schemas.common import TodoCreate
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def todos_env(db):
    """Prerequisite data for todo tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="viewer",
        label="Viewer",
        permissions=VIEWER_PERMISSIONS,
    )
    await create_card_type(db, key="Application", label="Application")
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    card = await create_card(
        db,
        card_type="Application",
        name="Todo App",
        user_id=admin.id,
    )
    return {
        "admin": admin,
        "viewer": viewer,
        "card": card,
    }


# ---------------------------------------------------------------
# POST /cards/{id}/todos  (create)
# ---------------------------------------------------------------


class TestCreateTodo:
    async def test_create_todo(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Fix the bug"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["description"] == "Fix the bug"
        assert data["status"] == "open"
        assert data["card_id"] == str(card.id)

    async def test_create_todo_with_assignee(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={
                "description": "Assigned task",
                "assigned_to": str(admin.id),
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert resp.json()["assigned_to"] == str(admin.id)

    async def test_create_todo_with_due_date(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={
                "description": "Due task",
                "due_date": "2026-06-01",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert resp.json()["due_date"] == "2026-06-01"


class TestCreateStandaloneTodo:
    async def test_create_standalone_todo_with_link_and_assignee(self, client, db, todos_env):
        admin = todos_env["admin"]
        viewer = todos_env["viewer"]
        resp = await client.post(
            "/api/v1/todos",
            json={
                "description": "Approve realized value",
                "assigned_to": str(viewer.id),
                "link": "/ea-delivery/adr/123/preview",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["card_id"] is None
        assert data["link"] == "/ea-delivery/adr/123/preview"
        assert data["assigned_to"] == str(viewer.id)
        assert data["status"] == "open"
        # The assignee sees it in their list and can complete it.
        listing = await client.get("/api/v1/todos?assigned_only=true", headers=auth_headers(viewer))
        assert data["id"] in [t["id"] for t in listing.json()]
        done = await client.patch(
            f"/api/v1/todos/{data['id']}",
            json={"status": "done"},
            headers=auth_headers(viewer),
        )
        assert done.status_code == 200
        assert done.json()["status"] == "done"

    async def test_link_must_be_relative_in_app_path(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        for bad in ("https://evil.example/x", "//evil.example/x", "javascript:alert(1)"):
            resp = await client.post(
                "/api/v1/todos",
                json={"description": "x", "link": bad},
                headers=auth_headers(admin),
            )
            assert resp.status_code == 400, bad
        # Card todos accept the (validated) link too.
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "with link", "link": "/inventory"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert resp.json()["link"] == "/inventory"


# ---------------------------------------------------------------
# GET /cards/{id}/todos  (list per card)
# ---------------------------------------------------------------


class TestListCardTodos:
    async def test_list_card_todos(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Task A"},
            headers=auth_headers(admin),
        )
        resp = await client.get(
            f"/api/v1/cards/{card.id}/todos",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) >= 1


# ---------------------------------------------------------------
# GET /todos  (list all, mine by default)
# ---------------------------------------------------------------


class TestListAllTodos:
    async def test_list_my_todos(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={
                "description": "My task",
                "assigned_to": str(admin.id),
            },
            headers=auth_headers(admin),
        )
        resp = await client.get(
            "/api/v1/todos",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) >= 1


# ---------------------------------------------------------------
# origin + creator_name (computed fields on every todo payload)
# ---------------------------------------------------------------


class TestTodoOriginAndCreator:
    async def test_manual_todo_carries_origin_and_creator_name(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Manual task", "assigned_to": str(admin.id)},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["origin"] == "manual"
        assert data["creator_name"] == admin.display_name

        # Present on the list endpoints and preserved through PATCH.
        listing = await client.get("/api/v1/todos", headers=auth_headers(admin))
        row = next(t for t in listing.json() if t["id"] == data["id"])
        assert row["origin"] == "manual"
        assert row["creator_name"] == admin.display_name

        card_listing = await client.get(
            f"/api/v1/cards/{card.id}/todos", headers=auth_headers(admin)
        )
        row = next(t for t in card_listing.json() if t["id"] == data["id"])
        assert row["origin"] == "manual"
        assert row["creator_name"] == admin.display_name

        patched = await client.patch(
            f"/api/v1/todos/{data['id']}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert patched.status_code == 200
        assert patched.json()["origin"] == "manual"
        assert patched.json()["creator_name"] == admin.display_name

    async def test_system_todo_origins_derived_from_link(self, client, db, todos_env):
        admin = todos_env["admin"]
        # One row per producer link shape (see derive_origin in todo_service).
        shapes = {
            "ppm": f"/ppm/{uuid.uuid4()}?tab=tasks#task-{uuid.uuid4()}",
            "risk-owner": f"/ea-delivery/risks/{uuid.uuid4()}",
            "risk-occurrence": f"/ea-delivery/risks/{uuid.uuid4()}?task=x#occurrence-y",
            "adr": f"/ea-delivery/adr/{uuid.uuid4()}",
            "soaw": f"/ea-delivery/soaw/{uuid.uuid4()}",
            "bpm": f"/cards/{uuid.uuid4()}?tab=process-flow&subtab=drafts",
        }
        expected = {
            "ppm": "ppm",
            "risk-owner": "risk",
            "risk-occurrence": "risk",
            "adr": "adr",
            "soaw": "soaw",
            "bpm": "bpm",
        }
        ids: dict[str, uuid.UUID] = {}
        for key, link in shapes.items():
            todo = Todo(
                description=f"System todo {key}",
                link=link,
                is_system=True,
                assigned_to=admin.id,
                created_by=admin.id,
            )
            db.add(todo)
            await db.flush()
            ids[key] = todo.id
        await db.commit()

        listing = await client.get("/api/v1/todos", headers=auth_headers(admin))
        by_id = {t["id"]: t for t in listing.json()}
        for key, todo_id in ids.items():
            assert by_id[str(todo_id)]["origin"] == expected[key], key
            assert by_id[str(todo_id)]["creator_name"] == admin.display_name

    async def test_mirrored_todos_keep_their_origin(self, client, db, todos_env):
        """A connector extension stamping external_source onto a todo it
        mirrors to Jira/GitLab must NOT change the todo's origin — the task
        is still Turbo EA work (the is_system mirror carve-out). Only rows
        the bridge *created* (no human creator) are origin "extension"."""
        admin = todos_env["admin"]
        # A risk todo mirrored to Jira: system link + external stamp + human
        # creator. Origin must stay "risk".
        mirrored_risk = Todo(
            description="[Risk R-000006] Article 10",
            link=f"/ea-delivery/risks/{uuid.uuid4()}",
            is_system=True,
            assigned_to=admin.id,
            created_by=admin.id,
            external_source="jira",
            external_ref="KAN-6",
        )
        # A manual card todo mirrored to Jira keeps origin "manual".
        mirrored_manual = Todo(
            description="Test repeat",
            is_system=False,
            assigned_to=admin.id,
            created_by=admin.id,
            external_source="jira",
            external_ref="KAN-9",
        )
        # A row the bridge itself created has no human creator — that one is
        # genuinely origin "extension".
        bridge_created = Todo(
            description="Imported from tracker",
            is_system=False,
            assigned_to=admin.id,
            created_by=None,
            external_source="jira",
            external_ref="PROJ-1",
        )
        # A non-system todo whose user-set link points at an ADR is still manual.
        manual = Todo(
            description="Look at that ADR",
            link=f"/ea-delivery/adr/{uuid.uuid4()}",
            is_system=False,
            assigned_to=admin.id,
            created_by=admin.id,
        )
        rows = [mirrored_risk, mirrored_manual, bridge_created, manual]
        for row in rows:
            db.add(row)
        await db.flush()
        ids = [row.id for row in rows]
        await db.commit()

        listing = await client.get("/api/v1/todos", headers=auth_headers(admin))
        by_id = {t["id"]: t for t in listing.json()}
        assert by_id[str(ids[0])]["origin"] == "risk"
        assert by_id[str(ids[1])]["origin"] == "manual"
        assert by_id[str(ids[2])]["origin"] == "extension"
        assert by_id[str(ids[3])]["origin"] == "manual"


# ---------------------------------------------------------------
# PATCH /todos/{id}  (update)
# ---------------------------------------------------------------


class TestUpdateTodo:
    async def test_mark_done(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        create_resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Complete me"},
            headers=auth_headers(admin),
        )
        todo_id = create_resp.json()["id"]

        resp = await client.patch(
            f"/api/v1/todos/{todo_id}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "done"

    async def test_update_nonexistent_returns_404(self, client, db, todos_env):
        admin = todos_env["admin"]
        fake_id = uuid.uuid4()
        resp = await client.patch(
            f"/api/v1/todos/{fake_id}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404

    async def test_system_todo_status_cannot_be_toggled(self, client, db, todos_env):
        """System-generated todos cannot have status manually changed."""
        admin = todos_env["admin"]
        card = todos_env["card"]

        todo = Todo(
            card_id=card.id,
            description="System task",
            is_system=True,
            created_by=admin.id,
            assigned_to=admin.id,
        )
        db.add(todo)
        await db.flush()

        resp = await client.patch(
            f"/api/v1/todos/{todo.id}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------
# Recurrence
# ---------------------------------------------------------------


class TestRecurringTodo:
    async def test_create_recurring_first_occurrence_is_open(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={
                "description": "Review access rights",
                "assigned_to": str(admin.id),
                "due_date": "2026-06-01",
                "recurrence_unit": "months",
                "recurrence_interval": 6,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        # First occurrence always opens immediately regardless of lead window.
        assert data["status"] == "open"
        assert data["recurrence_unit"] == "months"
        assert data["recurrence_interval"] == 6
        assert data["series_id"] is not None
        # Smart default lead time for monthly cadence is 7.
        assert data["lead_time_days"] == 7

    async def test_complete_recurring_spawns_next(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        create = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={
                "description": "Monthly review",
                "assigned_to": str(admin.id),
                "due_date": "2026-06-01",
                "recurrence_unit": "months",
                "recurrence_interval": 1,
            },
            headers=auth_headers(admin),
        )
        first = create.json()
        series_id = first["series_id"]

        patch = await client.patch(
            f"/api/v1/todos/{first['id']}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert patch.status_code == 200
        assert patch.json()["status"] == "done"

        # A new occurrence in the same series should now exist on the card.
        listing = await client.get(
            f"/api/v1/cards/{card.id}/todos",
            headers=auth_headers(admin),
        )
        rows = listing.json()
        same_series = [r for r in rows if r["series_id"] == series_id]
        assert len(same_series) == 2
        new_rows = [r for r in same_series if r["status"] in ("open", "scheduled")]
        assert len(new_rows) == 1
        assert new_rows[0]["due_date"] == "2026-07-01"

    async def test_one_shot_complete_does_not_spawn(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        create = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Just once"},
            headers=auth_headers(admin),
        )
        first = create.json()
        await client.patch(
            f"/api/v1/todos/{first['id']}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        listing = await client.get(
            f"/api/v1/cards/{card.id}/todos",
            headers=auth_headers(admin),
        )
        assert len(listing.json()) == 1

    async def test_scheduled_todo_cannot_be_completed(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        todo = Todo(
            card_id=card.id,
            description="Future review",
            status="scheduled",
            created_by=admin.id,
            assigned_to=admin.id,
            recurrence_unit="months",
            recurrence_interval=6,
            lead_time_days=7,
        )
        db.add(todo)
        await db.flush()

        resp = await client.patch(
            f"/api/v1/todos/{todo.id}",
            json={"status": "done"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 409

    async def test_promote_scheduled_todo(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        todo = Todo(
            card_id=card.id,
            description="Promote me",
            status="scheduled",
            created_by=admin.id,
            assigned_to=admin.id,
            recurrence_unit="months",
            recurrence_interval=6,
            lead_time_days=7,
        )
        db.add(todo)
        await db.flush()

        resp = await client.post(
            f"/api/v1/todos/{todo.id}/promote",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "open"


# ---------------------------------------------------------------
# DELETE /todos/{id}
# ---------------------------------------------------------------


class TestDeleteTodo:
    async def test_creator_can_delete(self, client, db, todos_env):
        admin = todos_env["admin"]
        card = todos_env["card"]
        create_resp = await client.post(
            f"/api/v1/cards/{card.id}/todos",
            json={"description": "Delete me"},
            headers=auth_headers(admin),
        )
        todo_id = create_resp.json()["id"]

        resp = await client.delete(
            f"/api/v1/todos/{todo_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 204

    async def test_delete_nonexistent_returns_404(self, client, db, todos_env):
        admin = todos_env["admin"]
        fake_id = uuid.uuid4()
        resp = await client.delete(
            f"/api/v1/todos/{fake_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404


# ---------------------------------------------------------------
# External-tracker mirror fields (extension todos bridge)
# ---------------------------------------------------------------


class TestExternalFieldsReadOnly:
    async def test_external_fields_returned_null_by_default(self, client, db, todos_env):
        admin = todos_env["admin"]
        resp = await client.post(
            "/api/v1/todos",
            json={"description": "Plain todo"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["external_ref"] is None
        assert data["external_url"] is None
        assert data["external_source"] is None

    async def test_external_fields_ignored_on_create_and_update(self, client, db, todos_env):
        # The REST API must never accept external fields — they are written
        # only by the SDK todos bridge (vendor-signed extensions with the
        # core.todos.write grant). Pydantic drops the unknown keys.
        admin = todos_env["admin"]
        resp = await client.post(
            "/api/v1/todos",
            json={
                "description": "Sneaky",
                "external_ref": "PROJ-1",
                "external_url": "https://evil.example/PROJ-1",
                "external_source": "fake-ext",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["external_ref"] is None
        assert data["external_url"] is None
        assert data["external_source"] is None

        resp = await client.patch(
            f"/api/v1/todos/{data['id']}",
            json={"external_url": "https://evil.example"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["external_url"] is None


# ---------------------------------------------------------------
# GET /todos?mine=false  (no scope at all)
# ---------------------------------------------------------------


class TestListWithoutAScope:
    @pytest.fixture
    async def rows(self, client, todos_env):
        """One card-less todo each: the admin's own and the viewer's own."""
        for who in ("admin", "viewer"):
            resp = await client.post(
                "/api/v1/todos",
                json={
                    "description": f"{who} only",
                    "assigned_to": str(todos_env[who].id),
                },
                headers=auth_headers(todos_env[who]),
            )
            assert resp.status_code == 201
        return todos_env

    async def test_viewer_is_refused(self, client, rows):
        resp = await client.get("/api/v1/todos?mine=false", headers=auth_headers(rows["viewer"]))
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Cannot view other users' todos"

    async def test_viewer_is_refused_with_a_status_filter(self, client, rows):
        resp = await client.get(
            "/api/v1/todos?mine=false&status=open", headers=auth_headers(rows["viewer"])
        )
        assert resp.status_code == 403

    async def test_admin_sees_every_row(self, client, rows):
        resp = await client.get("/api/v1/todos?mine=false", headers=auth_headers(rows["admin"]))
        assert resp.status_code == 200
        assert {t["description"] for t in resp.json()} == {"admin only", "viewer only"}

    async def test_default_call_returns_only_the_callers_own(self, client, rows):
        for who in ("admin", "viewer"):
            resp = await client.get("/api/v1/todos", headers=auth_headers(rows[who]))
            assert resp.status_code == 200
            assert [t["description"] for t in resp.json()] == [f"{who} only"]

    async def test_a_strict_scope_beside_mine_false_needs_no_permission(self, client, rows):
        for scope in ("assigned_only", "created_only"):
            resp = await client.get(
                f"/api/v1/todos?mine=false&{scope}=true", headers=auth_headers(rows["viewer"])
            )
            assert resp.status_code == 200
            assert [t["description"] for t in resp.json()] == ["viewer only"]


# ---------------------------------------------------------------
# Whose todos a list may show  (admin.todos)
# ---------------------------------------------------------------

NOT_YOURS = "Cannot view other users' todos"


async def _role_user(db, key, permissions):
    await create_role(db, key=key, label=key, permissions=permissions)
    return await create_user(db, email=f"{key}@test.com", role=key)


class TestRequireOthersTodos:
    """Called directly, so the role is read from the database and not from the
    permission cache an earlier check of the same request filled."""

    @pytest.mark.parametrize("permissions", [{"admin.todos": True}, {"*": True}])
    async def test_the_right_or_the_wildcard_is_enough(self, db, permissions):
        user = await _role_user(db, "lead", permissions)
        assert await _require_others_todos(db, user) is None

    @pytest.mark.parametrize(
        "permissions",
        [
            {},
            {"admin.todos": False},
            # Every other right together does not stand in for it.
            {**dict.fromkeys(VIEWER_PERMISSIONS, True), "admin.users": True, "admin.todos": False},
        ],
    )
    async def test_anyone_else_is_refused(self, db, permissions):
        user = await _role_user(db, "lead", permissions)
        with pytest.raises(HTTPException) as exc:
            await _require_others_todos(db, user)
        assert exc.value.status_code == 403
        assert exc.value.detail == NOT_YOURS


class TestListScope:
    @pytest.fixture
    async def people(self, db, todos_env):
        """Todos named after ``<creator>-<assignee>``."""
        lead = await _role_user(db, "lead", {"admin.todos": True})
        people = {"admin": todos_env["admin"], "viewer": todos_env["viewer"], "lead": lead}
        for creator, assignee in (
            ("admin", "admin"),
            ("admin", "viewer"),
            ("viewer", "admin"),
            ("viewer", "viewer"),
            ("lead", None),
        ):
            db.add(
                Todo(
                    description=f"{creator}-{assignee}",
                    created_by=people[creator].id,
                    assigned_to=people[assignee].id if assignee else None,
                )
            )
        await db.flush()
        return people

    async def _listed(self, client, user, **params):
        resp = await client.get("/api/v1/todos", params=params, headers=auth_headers(user))
        assert resp.status_code == 200, resp.text
        return sorted(t["description"] for t in resp.json())

    async def _scope(self, db, user, **given):
        args = {"assigned_to": None, "assigned_only": False, "created_only": False, "mine": True}
        return await _list_scope(db, user, **{**args, **given})

    async def test_each_scope_lists_exactly_its_rows(self, client, people):
        viewer = people["viewer"]
        assert await self._listed(client, viewer) == [
            "admin-viewer",
            "viewer-admin",
            "viewer-viewer",
        ]
        assert await self._listed(client, viewer, assigned_only=True) == [
            "admin-viewer",
            "viewer-viewer",
        ]
        assert await self._listed(client, viewer, created_only=True) == [
            "viewer-admin",
            "viewer-viewer",
        ]

    async def test_the_caller_may_name_themself(self, client, people):
        viewer = people["viewer"]
        listed = await self._listed(client, viewer, assigned_to=str(viewer.id))
        assert listed == ["admin-viewer", "viewer-viewer"]

    async def test_another_user_needs_the_right(self, client, people):
        url = f"/api/v1/todos?assigned_to={people['admin'].id}"
        # No other scope beside it opens the list either.
        for query in ("", "&mine=true", "&assigned_only=true", "&created_only=true"):
            resp = await client.get(url + query, headers=auth_headers(people["viewer"]))
            assert resp.status_code == 403
            assert resp.json() == {"detail": NOT_YOURS}

    async def test_the_right_alone_opens_both_lists(self, client, people):
        lead = people["lead"]
        for who, rows in (
            ("viewer", ["admin-viewer", "viewer-viewer"]),
            ("admin", ["admin-admin", "viewer-admin"]),
        ):
            assert await self._listed(client, lead, assigned_to=str(people[who].id)) == rows
        assert await self._listed(client, lead, mine=False) == [
            "admin-admin",
            "admin-viewer",
            "lead-None",
            "viewer-admin",
            "viewer-viewer",
        ]
        assert await self._listed(client, lead) == ["lead-None"]

    async def test_the_rule_asks_the_database_for_the_callers_role(self, db, people):
        """Directly, with nothing cached: both ways to other people's todos."""
        for given in ({"assigned_to": str(people["admin"].id)}, {"mine": False}):
            PermissionService._role_cache.clear()
            with pytest.raises(HTTPException) as exc:
                await self._scope(db, people["viewer"], **given)
            assert (exc.value.status_code, exc.value.detail) == (403, NOT_YOURS)
        PermissionService._role_cache.clear()
        assert await self._scope(db, people["lead"], mine=False) is None


class TestCreatedTodoHidesTheCard:
    async def test_the_answer_names_no_card_hidden_from_the_caller(self, db, todos_env):
        """The routes refuse a hidden card first; the shared helper blanks it by
        itself too, so a caller that forgets the gate still names nothing."""
        app_type = await create_card_type(
            db,
            key="Initiative",
            label="Initiative",
            role_permissions={"viewer": {"inventory.view": False}},
        )
        card = await create_card(db, card_type=app_type.key, name="Secret Program")
        for who, expected in (
            ("viewer", (None, None, None)),
            ("admin", (str(card.id), "Secret Program", "Initiative")),
        ):
            body = TodoCreate(description=who)
            made = await _create_todo(db, todos_env[who], body, card.id)
            assert made["description"] == who
            assert (made["card_id"], made["card_name"], made["card_type"]) == expected
