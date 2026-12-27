"""The workspace-transfer routes end to end, background jobs included.

``POST /admin/workspace/import`` schedules ``_preview_job`` and
``POST …/apply`` schedules ``_apply_job``; under httpx's ``ASGITransport``
a ``BackgroundTasks`` task runs before the response is returned, so the
transfer's state is final by the time the test reads it back. The jobs
open their own session, which ``patched_async_session`` points at the
test's. ``test_workspace_transfer_upload.py`` covers the upload spooling
itself; this file covers what happens after the bytes land.
"""

from __future__ import annotations

import io
import json
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select

import app.api.v1.workspace as workspace_api
from app.core.permissions import VIEWER_PERMISSIONS
from app.models.audit_log import AuditLogEntry
from app.models.card_logo import CardLogo
from app.models.card_type import CardType
from app.models.role import Role
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.user import User
from app.models.web_portal import WebPortal
from app.models.workspace_transfer import WorkspaceTransfer
from app.services.workspace_io import build_bundle, schema
from app.services.workspace_io import bundle as bundle_io
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)

IMPORT = "/api/v1/admin/workspace/import"


@pytest.fixture
async def env(db, tmp_path, monkeypatch, patched_async_session):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    await create_card_type(db, key="Application", label="Application", built_in=True)
    await create_card(db, card_type="Application", name="Salesforce", user_id=admin.id)
    monkeypatch.setattr(workspace_api, "_BUNDLE_DIR", tmp_path)
    # The jobs roll the session back on failure, which would discard
    # anything still only flushed — make the fixture rows durable first.
    await db.commit()
    bundle = await build_bundle(db)
    return {"admin": admin, "viewer": viewer, "bundle": bundle, "dir": tmp_path}


async def _upload(client, user, data: bytes, name="workspace.zip"):
    return await client.post(
        IMPORT, files={"file": (name, data, "application/zip")}, headers=auth_headers(user)
    )


async def _row(db, transfer_id) -> WorkspaceTransfer:
    """Re-read the transfer, overwriting whatever the identity map holds —
    the job updated the row through the same session object."""
    return (
        await db.execute(
            select(WorkspaceTransfer)
            .where(WorkspaceTransfer.id == uuid.UUID(transfer_id))
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


class TestPreviewJob:
    async def test_upload_runs_the_preview_and_stores_the_diff(self, client, db, env):
        resp = await _upload(client, env["admin"], env["bundle"])
        assert resp.status_code == 202
        body = resp.json()
        assert body["status"] == "parsing"  # what the request itself returned

        shown = await client.get(f"{IMPORT}/{body['id']}", headers=auth_headers(env["admin"]))
        assert shown.status_code == 200
        out = shown.json()
        assert out["status"] == "previewed"
        assert out["format_version"] == workspace_api.FORMAT_VERSION
        assert out["source_app_version"]
        assert out["diff"]["sections"]
        assert out["previewed_at"] and out["error_message"] is None

    async def test_unsupported_format_version_fails_the_transfer(
        self, client, db, env, monkeypatch
    ):
        monkeypatch.setattr(workspace_api, "FORMAT_VERSION", "999")
        resp = await _upload(client, env["admin"], env["bundle"])
        row = await _row(db, resp.json()["id"])
        assert row.status == "failed"
        assert "Unsupported bundle format" in row.error_message
        assert "'999'" in row.error_message

    async def test_a_file_that_is_not_a_bundle_fails_with_the_format_error(self, client, db, env):
        resp = await _upload(client, env["admin"], b"definitely not a zip archive")
        row = await _row(db, resp.json()["id"])
        assert row.status == "failed"
        assert "not a valid .zip" in row.error_message

    async def test_a_crash_while_diffing_rolls_back_and_fails(self, client, db, env, monkeypatch):
        async def boom(db_, bundle, user):
            raise RuntimeError("diff exploded")

        monkeypatch.setattr(workspace_api, "diff_bundle", boom)
        resp = await _upload(client, env["admin"], env["bundle"])
        row = await _row(db, resp.json()["id"])
        assert row.status == "failed"
        assert row.error_message == "diff exploded"
        assert not row.diff

    async def test_an_unknown_transfer_is_ignored(self, env):
        await workspace_api._preview_job(str(uuid.uuid4()), str(env["admin"].id))

    async def test_a_vanished_user_fails_the_transfer(self, client, db, env, monkeypatch):
        preview_job = workspace_api._preview_job
        monkeypatch.setattr(workspace_api, "_preview_job", _noop)
        resp = await _upload(client, env["admin"], env["bundle"])
        transfer_id = resp.json()["id"]

        await preview_job(transfer_id, str(uuid.uuid4()))

        row = await _row(db, transfer_id)
        assert row.status == "failed"
        assert row.error_message == "Preview user or uploaded bundle no longer exists"


class TestApplyJob:
    async def _previewed(self, client, env) -> str:
        resp = await _upload(client, env["admin"], env["bundle"])
        return resp.json()["id"]

    async def test_apply_runs_the_import_and_records_the_result(self, client, db, env):
        transfer_id = await self._previewed(client, env)

        resp = await client.post(
            f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 202
        assert resp.json()["status"] == "applying"

        row = await _row(db, transfer_id)
        assert row.status == "applied"
        assert row.applied_at is not None and row.error_message is None
        assert row.result["sections"] and row.result["dry_run"] is False
        # Re-importing the instance's own export is a no-op: nothing failed.
        assert row.result["totals"]["failed"] == 0

    async def test_apply_is_refused_while_the_preview_is_running(
        self, client, db, env, monkeypatch
    ):
        monkeypatch.setattr(workspace_api, "_preview_job", _noop)
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]

        resp = await client.post(
            f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 400
        assert "'parsing'" in resp.json()["detail"]

    async def test_a_section_failure_marks_the_transfer_failed(self, client, db, env, monkeypatch):
        transfer_id = await self._previewed(client, env)

        async def boom(db_, bundle, user):
            raise RuntimeError("apply exploded")

        monkeypatch.setattr(workspace_api, "apply_bundle", boom)
        await client.post(f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"]))

        row = await _row(db, transfer_id)
        assert row.status == "failed" and row.error_message == "apply exploded"

    async def test_a_missing_bundle_file_fails_the_apply(self, client, db, env):
        transfer_id = await self._previewed(client, env)
        row = await _row(db, transfer_id)
        Path(row.storage_path).unlink()

        await client.post(f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"]))

        row = await _row(db, transfer_id)
        assert row.status == "failed" and row.error_message

    async def test_a_vanished_user_fails_the_apply(self, client, db, env):
        transfer_id = await self._previewed(client, env)

        await workspace_api._apply_job(transfer_id, str(uuid.uuid4()))

        row = await _row(db, transfer_id)
        assert row.status == "failed"
        assert row.error_message == "Apply user or uploaded bundle no longer exists"

    async def test_fail_on_an_unknown_transfer_is_a_no_op(self, env):
        await workspace_api._fail(str(uuid.uuid4()), "nothing to mark")


class TestRoutes:
    async def test_export_streams_a_zip_attachment(self, client, db, env):
        resp = await client.get(
            "/api/v1/admin/workspace/export?include_archived=true",
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.headers["content-type"] == "application/zip"
        assert resp.headers["content-disposition"].startswith(
            'attachment; filename="workspace_export_'
        )
        assert resp.content[:2] == b"PK"

    async def test_export_records_an_access_row(self, client, db, env):
        admin_id = env["admin"].id
        resp = await client.get(
            "/api/v1/admin/workspace/export?include_archived=true",
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.content[:2] == b"PK"

        # Committed by the route: still there once the session rolls back.
        await db.rollback()
        [row] = (
            (
                await db.execute(
                    select(AuditLogEntry).where(AuditLogEntry.action == "access.export.workspace")
                )
            )
            .scalars()
            .all()
        )
        assert (row.category, row.outcome) == ("access", "success")
        assert row.actor_user_id == admin_id and row.actor_email == "admin@test.com"
        assert row.details == {
            "context": {"include_archived": True, "size_bytes": len(resp.content)}
        }

    async def test_refused_export_records_nothing(self, client, db, env):
        resp = await client.get(
            "/api/v1/admin/workspace/export", headers=auth_headers(env["viewer"])
        )
        assert resp.status_code == 403
        await db.rollback()
        rows = await db.execute(
            select(AuditLogEntry.id).where(AuditLogEntry.action == "access.export.workspace")
        )
        assert rows.all() == []

    async def test_get_unknown_transfer_is_404(self, client, db, env):
        resp = await client.get(f"{IMPORT}/{uuid.uuid4()}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 404

    async def test_delete_removes_the_row_and_the_file(self, client, db, env):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        path = Path((await _row(db, transfer_id)).storage_path)
        assert path.exists()

        resp = await client.delete(f"{IMPORT}/{transfer_id}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 204
        assert not path.exists()
        assert (
            await db.execute(
                select(WorkspaceTransfer.id).where(WorkspaceTransfer.id == uuid.UUID(transfer_id))
            )
        ).scalar_one_or_none() is None

    async def test_delete_tolerates_a_file_already_gone(self, client, db, env):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        Path((await _row(db, transfer_id)).storage_path).unlink()
        resp = await client.delete(f"{IMPORT}/{transfer_id}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 204

    async def test_viewer_is_refused_everywhere(self, client, db, env):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        h = auth_headers(env["viewer"])
        assert (await client.get("/api/v1/admin/workspace/export", headers=h)).status_code == 403
        assert (await _upload(client, env["viewer"], env["bundle"])).status_code == 403
        assert (await client.get(f"{IMPORT}/{transfer_id}", headers=h)).status_code == 403
        assert (await client.post(f"{IMPORT}/{transfer_id}/apply", headers=h)).status_code == 403
        assert (await client.delete(f"{IMPORT}/{transfer_id}", headers=h)).status_code == 403


async def _noop(*args, **kwargs):
    return None


# ---------------------------------------------------------------------------
# Security & admin audit log
# ---------------------------------------------------------------------------


async def _audit_rows(db, prefix: str = "admin.workspace."):
    """Discard what a request flushed but never committed, then read the log."""
    from app.models.audit_log import AuditLogEntry

    await db.rollback()
    result = await db.execute(
        select(AuditLogEntry)
        .where(AuditLogEntry.action.like(f"{prefix}%"))
        .order_by(AuditLogEntry.created_at)
    )
    return list(result.scalars().all())


class TestAudit:
    async def test_upload_apply_and_completion_are_recorded(self, client, db, env):
        admin_id = env["admin"].id
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        resp = await client.post(
            f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"])
        )
        assert resp.status_code == 202

        uploaded, applied, completed = await _audit_rows(db)
        assert uploaded.action == "admin.workspace.import.uploaded"
        assert uploaded.target_id == transfer_id and uploaded.target_label == "workspace.zip"
        assert uploaded.details == {
            "context": {"file_name": "workspace.zip", "file_size": len(env["bundle"])}
        }
        assert applied.action == "admin.workspace.import.applied"
        # The target is the transfer: there is nothing else to say.
        assert applied.details is None
        assert applied.actor_user_id == admin_id
        # The job has no request: the actor is the user who asked for the apply.
        assert completed.action == "admin.workspace.import.completed"
        assert completed.outcome == "success"
        assert completed.actor_user_id == admin_id
        # The run's totals, flattened — and never the transfer's own id.
        totals = (await _row(db, transfer_id)).result["totals"]
        assert set(totals) == {"created", "updated", "skipped", "conflict", "failed"}
        assert totals["failed"] == 0
        assert completed.details == {"context": totals}

    async def test_a_failed_apply_records_a_failure(self, client, db, env, monkeypatch):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]

        async def boom(db_, bundle, user):
            raise RuntimeError("apply exploded")

        monkeypatch.setattr(workspace_api, "apply_bundle", boom)
        await client.post(f"{IMPORT}/{transfer_id}/apply", headers=auth_headers(env["admin"]))

        [completed] = await _audit_rows(db, "admin.workspace.import.completed")
        assert completed.outcome == "failure"
        assert completed.details == {"context": {"error": "apply exploded"}}

    async def test_a_vanished_user_records_a_failure_with_no_actor(self, client, db, env):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]

        await workspace_api._apply_job(transfer_id, str(uuid.uuid4()))

        [completed] = await _audit_rows(db, "admin.workspace.import.completed")
        assert completed.outcome == "failure"
        assert completed.actor_user_id is None
        # Called outside any request, as the background runner does.
        assert completed.origin == "system"
        assert completed.details == {
            "context": {"error": "The bundle file or the requesting user no longer exists"}
        }

    async def test_a_transfer_without_its_bundle_records_a_failure(self, client, db, env):
        admin_id = str(env["admin"].id)
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        row = await _row(db, transfer_id)
        row.storage_path = None
        await db.commit()

        await workspace_api._apply_job(transfer_id, admin_id)

        [completed] = await _audit_rows(db, "admin.workspace.import.completed")
        assert completed.outcome == "failure"
        assert completed.details == {
            "context": {"error": "The bundle file or the requesting user no longer exists"}
        }

    async def test_an_apply_of_a_discarded_transfer_leaves_no_row(self, client, db, env):
        """Discarded while its apply was queued: the discard is the record."""
        admin_id = str(env["admin"].id)
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        resp = await client.delete(f"{IMPORT}/{transfer_id}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 204

        await workspace_api._apply_job(transfer_id, admin_id)

        assert await _audit_rows(db, "admin.workspace.import.completed") == []
        [discarded] = await _audit_rows(db, "admin.workspace.import.discarded")
        assert discarded.target_id == transfer_id

    async def test_discard_is_recorded(self, client, db, env):
        transfer_id = (await _upload(client, env["admin"], env["bundle"])).json()["id"]
        resp = await client.delete(f"{IMPORT}/{transfer_id}", headers=auth_headers(env["admin"]))
        assert resp.status_code == 204

        [row] = await _audit_rows(db, "admin.workspace.import.discarded")
        assert row.target_id == transfer_id
        assert row.details == {"context": {"status": "previewed"}}


def _hand_made_bundle(sheets: dict[str, list[dict]], assets: dict[str, bytes]) -> bytes:
    """A bundle nobody exported: the given rows and files, as they stand."""
    import openpyxl

    wb = openpyxl.Workbook(write_only=True)
    for sheet, rows in sheets.items():
        bundle_io.write_sheet(wb, sheet, list(rows[0]), rows)
    buf = io.BytesIO()
    wb.save(buf)
    manifest = {"format_version": schema.FORMAT_VERSION, "app_version": "test", "sections": {}}
    return bundle_io.pack(manifest, buf.getvalue(), assets)


class TestWhatABundleMayNotDecide:
    """``admin.import_workspace`` alone gives neither a role's rights nor a file
    the app serves as a page, and the preview says so before the apply."""

    HTML = b"<html><script>1</script></html>"

    async def _import(self, client, user, raw):
        """Upload and apply; returns the preview's and the result's sections."""
        transfer_id = (await _upload(client, user, raw)).json()["id"]
        headers = auth_headers(user)
        previewed = (await client.get(f"{IMPORT}/{transfer_id}", headers=headers)).json()
        assert previewed["status"] == "previewed", previewed
        applied = await client.post(f"{IMPORT}/{transfer_id}/apply", headers=headers)
        assert applied.status_code == 202
        done = (await client.get(f"{IMPORT}/{transfer_id}", headers=headers)).json()
        assert done["status"] == "applied", done
        return previewed["diff"]["sections"], done["result"]["sections"]

    def _raw(self, env) -> bytes:
        return _hand_made_bundle(
            {
                schema.SHEET_ROLES: [
                    {"key": "importer", "label": "Importer", "permissions": json.dumps({"*": True})}
                ],
                schema.SHEET_SETTINGS: [
                    {"key": "general_settings", "value": json.dumps({"currency": "CHF"})},
                    {"key": "custom_logo_mime", "value": json.dumps("text/html")},
                ],
                "CardLogos": [
                    {
                        "id": str(uuid.uuid4()),
                        "card_id__ref": "Salesforce",
                        "card_id__type": "Application",
                        "mime_type": "text/html",
                        "size": len(self.HTML),
                        "data__asset": "CardLogos/x.bin",
                    }
                ],
            },
            {"branding/logo.html": self.HTML, "CardLogos/x.bin": self.HTML},
        )

    async def test_an_import_only_role_gains_nothing(self, client, db, env):
        held = {"admin.import_workspace": True}
        await create_role(db, key="importer", label="Importer", permissions=held)
        importer = await create_user(db, email="importer@test.com", role="importer")
        await db.commit()

        preview, result = await self._import(client, importer, self._raw(env))
        assert preview == result
        report = {s["sheet"]: (s["conflict"], s["errors"]) for s in result}
        assert report[schema.SHEET_ROLES] == (
            1,
            [
                "Roles: importing roles needs the permission to manage roles (admin.roles) "
                "— 1 row(s) skipped"
            ],
        )
        assert report[schema.SHEET_SETTINGS] == (
            1,
            ["Settings: logo is not a PNG, JPEG, GIF or WebP image — skipped"],
        )
        assert report["CardLogos"] == (
            1,
            ["CardLogos: the file is not a PNG, JPEG, GIF or WebP image — row skipped"],
        )

        role = await db.scalar(select(Role.permissions).where(Role.key == "importer"))
        assert role == held
        assert (await db.execute(select(CardLogo.id))).all() == []
        assert (await client.get("/api/v1/settings/logo")).status_code == 302
        # The rest of the bundle was applied.
        assert (await client.get("/api/v1/settings/currency")).json() == {"currency": "CHF"}

    async def test_an_admin_imports_roles_but_not_full_access(self, client, db, env):
        preview, result = await self._import(client, env["admin"], self._raw(env))
        assert preview == result
        [roles] = [s for s in result if s["sheet"] == schema.SHEET_ROLES]
        assert (roles["created"], roles["conflict"]) == (1, 0)
        assert roles["errors"] == [
            "Roles: role 'importer': an import never grants full access (*), it was left out"
        ]
        assert await db.scalar(select(Role.permissions).where(Role.key == "importer")) == {}

    def _authority_bundle(self) -> bytes:
        cells = json.dumps({"viewer": {"inventory.edit": True}})
        return _hand_made_bundle(
            {
                schema.SHEET_CARD_TYPES: [
                    {"key": "Application", "label": "App", "role_permissions": cells}
                ],
                schema.SHEET_STAKEHOLDER_ROLES: [
                    {
                        "card_type_key": "Application",
                        "key": "observer",
                        "label": "Observer",
                        "permissions": json.dumps({"card.edit": True}),
                    }
                ],
                schema.SHEET_USERS: [
                    {"email": "planted@test.com", "display_name": "Planted", "role": "admin"}
                ],
            },
            {},
        )

    async def _authority(self, db):
        """``(type cells, observer permissions, the planted user)`` as stored."""
        cells = await db.scalar(
            select(CardType.role_permissions).where(CardType.key == "Application")
        )
        observer = await db.scalar(
            select(StakeholderRoleDefinition.permissions).where(
                StakeholderRoleDefinition.key == "observer"
            )
        )
        planted = await db.execute(
            select(User.role, User.is_active).where(User.email == "planted@test.com")
        )
        return cells, observer, [tuple(row) for row in planted.all()]

    # ``admin.roles`` is the Roles page's right; these maps are set on the metamodel's.
    @pytest.mark.parametrize("also", [{}, {"admin.roles": True}])
    async def test_without_the_metamodel_right_no_permission_is_set_and_no_user_created(
        self, client, db, env, also
    ):
        await create_role(
            db,
            key="importer",
            label="Importer",
            permissions={"admin.import_workspace": True, **also},
        )
        importer = await create_user(db, email="importer@test.com", role="importer")
        await db.commit()
        preview, result = await self._import(client, importer, self._authority_bundle())
        assert preview == result
        assert {s["sheet"]: (s["conflict"], s["errors"]) for s in result if s["errors"]} == {
            sheet: (
                1,
                [
                    f"{sheet}: importing permissions needs the permission to manage the metamodel "
                    "(admin.metamodel) — the permissions of 1 row(s) skipped"
                ],
            )
            for sheet in (schema.SHEET_CARD_TYPES, schema.SHEET_STAKEHOLDER_ROLES)
        } | {
            schema.SHEET_USERS: (
                1,
                [
                    "Users: creating users needs the permission to manage users (admin.users) "
                    "— 1 row(s) skipped"
                ],
            )
        }
        assert await self._authority(db) == ({}, {}, [])
        # The card type itself was imported.
        assert await db.scalar(select(CardType.label).where(CardType.key == "Application")) == "App"

    async def test_the_metamodel_right_is_enough_for_the_permission_maps(self, client, db, env):
        await create_role(
            db,
            key="importer",
            label="Importer",
            permissions={"admin.import_workspace": True, "admin.metamodel": True},
        )
        importer = await create_user(db, email="importer@test.com", role="importer")
        await db.commit()
        preview, result = await self._import(client, importer, self._authority_bundle())
        assert preview == result
        assert [s["sheet"] for s in result if s["errors"]] == [schema.SHEET_USERS]
        cells, observer, planted = await self._authority(db)
        assert cells == {"viewer": {"inventory.edit": True}}
        assert observer["card.edit"] is True
        assert planted == []

    async def test_an_admin_imports_permissions_and_users(self, client, db, env):
        preview, result = await self._import(client, env["admin"], self._authority_bundle())
        assert preview == result
        assert [s["errors"] for s in result if s["errors"]] == []
        cells, observer, planted = await self._authority(db)
        assert cells == {"viewer": {"inventory.edit": True}}
        assert observer["card.edit"] is True
        assert planted == [("admin", False)]

    # ── who holds which role on a card, and what a portal opens ────────────

    PORTAL_ID = uuid.uuid4()

    def _access_bundle(self, filters=None, config=None) -> bytes:
        return _hand_made_bundle(
            {
                "Stakeholders": [
                    {
                        "id": str(uuid.uuid4()),
                        "role": "responsible",
                        "card_id__ref": "Salesforce",
                        "card_id__type": "Application",
                        "user_id__email": "importer@test.com",
                    }
                ],
                "WebPortals": [
                    {
                        "id": str(self.PORTAL_ID),
                        "name": "Costs",
                        "slug": "costs",
                        "card_type": "Application",
                        "filters": json.dumps(filters or {"search": "Sales"}),
                        "display_fields": json.dumps(["name"]),
                        "card_config": json.dumps(config or {"ppm": {"show_costs": True}}),
                        "is_published": True,
                        "view": "cards",
                        "access_mode": "public",
                        "allowed_email_domains": "",
                    }
                ],
            },
            {},
        )

    async def _importer(self, db, **also):
        await create_role(
            db,
            key="importer",
            label="Importer",
            permissions={"admin.import_workspace": True, **also},
        )
        importer = await create_user(db, email="importer@test.com", role="importer")
        await db.commit()
        return importer

    async def _access(self, db):
        """``(roles held on cards, the portal's open settings)`` as stored."""
        roles = (await db.execute(select(Stakeholder.role))).scalars().all()
        portal = (
            await db.execute(
                select(
                    WebPortal.name,
                    WebPortal.filters,
                    WebPortal.is_published,
                    WebPortal.access_mode,
                    WebPortal.card_config,
                )
            )
        ).one()
        return list(roles), tuple(portal)

    OPEN = ("Costs", {"search": "Sales"}, True, "public", {"ppm": {"show_costs": True}})
    CLOSED = ("Costs", {"search": "Sales"}, False, "sso", {"ppm": {"show_costs": False}})
    STAKEHOLDERS_HELD_BACK = (
        "Stakeholders: assigning stakeholders needs the permission to manage stakeholders "
        "(stakeholders.manage) — 1 row(s) skipped"
    )
    PORTAL_HELD_BACK = (
        "WebPortals: publishing a portal and choosing who may open it needs the permission to "
        "manage web portals (web_portals.manage) — 1 portal(s) imported as closed drafts"
    )

    @pytest.mark.parametrize(
        ("also", "roles", "portal", "errors"),
        [
            ({}, [], CLOSED, [STAKEHOLDERS_HELD_BACK, PORTAL_HELD_BACK]),
            (
                {"admin.roles": True, "admin.metamodel": True, "admin.users": True},
                [],
                CLOSED,
                [STAKEHOLDERS_HELD_BACK, PORTAL_HELD_BACK],
            ),
            ({"stakeholders.manage": True}, ["responsible"], CLOSED, [PORTAL_HELD_BACK]),
            ({"web_portals.manage": True}, [], OPEN, [STAKEHOLDERS_HELD_BACK]),
        ],
    )
    async def test_each_access_needs_its_own_right(
        self, client, db, env, also, roles, portal, errors
    ):
        importer = await self._importer(db, **also)
        preview, result = await self._import(client, importer, self._access_bundle())
        assert preview == result
        assert [e for s in result for e in s["errors"]] == errors
        assert sum(s["conflict"] for s in result) == len(errors)
        assert await self._access(db) == (roles, portal)
        public = await client.get("/api/v1/web-portals/public/costs")
        assert public.status_code == (200 if portal[2] else 404)

    async def test_the_report_counts_every_assignment_held_back(self, client, db, env):
        """One the importer may not make stops none of those after it."""
        app_type = await db.scalar(select(CardType).where(CardType.key == "Application"))
        app_type.role_permissions = {"importer": {"inventory.view": False}}
        await create_card_type(db, key="Provider", label="Provider")
        await create_card(db, card_type="Provider", name="Acme")
        importer = await self._importer(db, **{"stakeholders.manage": True})
        rows = [
            {
                "id": str(uuid.uuid4()),
                "role": role,
                "card_id__ref": name,
                "card_id__type": type_key,
                "user_id__email": "importer@test.com",
            }
            for type_key, name, role in (
                ("Application", "Salesforce", "responsible"),
                ("Provider", "Acme", "made-up"),
                ("Provider", "Acme", "responsible"),
            )
        ]
        preview, result = await self._import(
            client, importer, _hand_made_bundle({"Stakeholders": rows}, {})
        )
        assert preview == result
        [report] = [s for s in result if s["sheet"] == "Stakeholders"]
        assert (report["created"], report["conflict"]) == (1, 2)
        assert report["errors"] == [
            "Stakeholders: 'made-up' is not an active stakeholder role of 'Provider' — row skipped",
            self.STAKEHOLDERS_HELD_BACK,
        ]
        assert (await db.execute(select(Stakeholder.role))).scalars().all() == ["responsible"]

    async def test_an_admin_imports_both_as_they_are(self, client, db, env):
        await self._importer(db)
        preview, result = await self._import(client, env["admin"], self._access_bundle())
        assert preview == result
        assert [e for s in result for e in s["errors"]] == []
        assert await self._access(db) == (["responsible"], self.OPEN)

    @pytest.mark.parametrize("right", [{}, {"web_portals.manage": True}])
    async def test_a_stored_portal_is_never_opened(self, client, db, env, right):
        importer = await self._importer(db, **right)
        db.add(
            WebPortal(
                id=self.PORTAL_ID,
                name="Mine",
                slug="mine",
                card_type="Application",
                filters={},
                card_config={},
                access_mode="sso",
            )
        )
        await db.commit()
        preview, result = await self._import(client, importer, self._access_bundle())
        assert preview == result
        [portals] = [s for s in result if s["sheet"] == "WebPortals"]
        assert portals["skip_reasons"] == {"already_present": 1}
        assert (portals["conflict"], portals["errors"]) == (0, [])
        assert (await self._access(db))[1] == ("Mine", {}, False, "sso", {})

    FILTERS_HELD_BACK = (
        "WebPortals: a portal's stakeholder filters need the permission to view stakeholders of "
        "its card type (stakeholders.view) — 1 portal(s) imported without them, unpublished "
        "where the filter limited the cards shown"
    )

    @pytest.mark.parametrize("preset", [True, False])
    @pytest.mark.parametrize("sees", ["everywhere", "not on this type", "nowhere"])
    async def test_a_portals_stakeholder_filters_need_the_right_to_see_them(
        self, client, db, env, sees, preset
    ):
        """As ``POST /web-portals`` refuses them (403)."""
        rights = {"web_portals.manage": True, "stakeholders.manage": True}
        if sees != "nowhere":
            rights["stakeholders.view"] = True
        if sees == "not on this type":
            app_type = await db.scalar(select(CardType).where(CardType.key == "Application"))
            app_type.role_permissions = {"importer": {"inventory.view": False}}
        importer = await self._importer(db, **rights)
        kept = {"search": "Sales"}
        picked = {**kept, "stakeholderFilters": {"responsible": ["__empty__"]}}
        filters = {"card_filters": picked if preset else kept}
        config = {"visitor_filters": ["subscribers", "tags"]}

        body = {"name": "A", "slug": "a", "card_type": "Application"}
        for part in ({"filters": filters} if preset else {}, {"card_config": config}):
            if part:
                sent = await client.post(
                    "/api/v1/web-portals", json={**body, **part}, headers=auth_headers(importer)
                )
                assert sent.status_code == (201 if sees == "everywhere" else 403)
                if sees == "everywhere":
                    await client.delete(
                        f"/api/v1/web-portals/{sent.json()['id']}", headers=auth_headers(importer)
                    )

        preview, result = await self._import(client, importer, self._access_bundle(filters, config))
        assert preview == result
        [portals] = [s for s in result if s["sheet"] == "WebPortals"]
        assert portals["created"] == 1
        stored = (await self._access(db))[1]
        if sees == "everywhere":
            assert (portals["conflict"], portals["errors"]) == (0, [])
            assert stored == ("Costs", filters, True, "public", config)
        else:
            assert (portals["conflict"], portals["errors"]) == (1, [self.FILTERS_HELD_BACK])
            left = {"visitor_filters": ["tags"]}
            assert stored == ("Costs", {"card_filters": kept}, not preset, "public", left)
        public = await client.get("/api/v1/web-portals/public/costs")
        assert public.status_code == (200 if stored[2] else 404)
