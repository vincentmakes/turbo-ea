"""Integration tests for the /soaw endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

import uuid

import pytest

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.soaw import SoAW
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def soaw_env(db):
    """Prerequisite data shared by all SoAW tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="member",
        label="Member",
        permissions=MEMBER_PERMISSIONS,
    )
    await create_role(
        db,
        key="viewer",
        label="Viewer",
        permissions=VIEWER_PERMISSIONS,
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    return {"admin": admin, "member": member, "viewer": viewer}


# -------------------------------------------------------------------
# POST /soaw  (create)
# -------------------------------------------------------------------


class TestCreateSoAW:
    async def test_admin_can_create(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        resp = await client.post(
            "/api/v1/soaw",
            json={
                "name": "Cloud Migration SoAW",
                "status": "draft",
                "document_info": {"version": "1.0"},
                "sections": {"scope": "Migrate to AWS"},
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "Cloud Migration SoAW"
        assert data["status"] == "draft"
        assert data["revision_number"] == 1
        assert data["sections"]["scope"] == "Migrate to AWS"

    async def test_member_can_create(self, client, db, soaw_env):
        member = soaw_env["member"]
        resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Member SoAW"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 201

    async def test_viewer_cannot_create(self, client, db, soaw_env):
        viewer = soaw_env["viewer"]
        resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Blocked"},
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403

    async def test_unknown_field_rejected(self, client, db, soaw_env):
        # extra="forbid": silently-ignored extras masked the field
        # mismatch that made every MCP create_soaw call 422 (#802).
        admin = soaw_env["admin"]
        resp = await client.post(
            "/api/v1/soaw",
            json={"name": "X", "bogus_field": "y"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422
        assert "bogus_field" in str(resp.json()["detail"])

    async def test_old_mcp_shape_rejected_naming_fields(self, client, db, soaw_env):
        # The pre-fix MCP payload: `title` instead of `name`, list sections.
        admin = soaw_env["admin"]
        resp = await client.post(
            "/api/v1/soaw",
            json={
                "initiative_id": str(uuid.uuid4()),
                "title": "SoAW",
                "sections": [{"heading": "Scope", "body": "b"}],
                "status": "draft",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422
        detail = str(resp.json()["detail"])
        assert "title" in detail  # extra field named
        assert "name" in detail  # missing required field named
        assert "sections" in detail  # list-vs-dict type error named


# -------------------------------------------------------------------
# GET /soaw  (list)
# -------------------------------------------------------------------


class TestListSoAW:
    async def test_list_returns_soaws(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        await client.post(
            "/api/v1/soaw",
            json={"name": "SoAW A"},
            headers=auth_headers(admin),
        )
        await client.post(
            "/api/v1/soaw",
            json={"name": "SoAW B"},
            headers=auth_headers(admin),
        )

        resp = await client.get(
            "/api/v1/soaw",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        names = [s["name"] for s in resp.json()]
        assert "SoAW A" in names
        assert "SoAW B" in names

    async def test_viewer_can_list(self, client, db, soaw_env):
        viewer = soaw_env["viewer"]
        resp = await client.get(
            "/api/v1/soaw",
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 200


# -------------------------------------------------------------------
# GET /soaw/{id}
# -------------------------------------------------------------------


class TestGetSoAW:
    async def test_get_existing(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Lookup SoAW"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.get(
            f"/api/v1/soaw/{soaw_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "Lookup SoAW"

    async def test_get_nonexistent_returns_404(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        fake_id = str(uuid.uuid4())
        resp = await client.get(
            f"/api/v1/soaw/{fake_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404


# -------------------------------------------------------------------
# PATCH /soaw/{id}  (update)
# -------------------------------------------------------------------


class TestUpdateSoAW:
    async def test_update_name(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Old Name"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.patch(
            f"/api/v1/soaw/{soaw_id}",
            json={"name": "New Name"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["name"] == "New Name"

    async def test_update_unknown_field_rejected(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Strict"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.patch(
            f"/api/v1/soaw/{soaw_id}",
            json={"title": "renamed via wrong field"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422
        assert "title" in str(resp.json()["detail"])

    async def test_cannot_set_status_to_signed_via_update(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "No Direct Sign"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.patch(
            f"/api/v1/soaw/{soaw_id}",
            json={"status": "signed"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_viewer_cannot_update(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        viewer = soaw_env["viewer"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Protected"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.patch(
            f"/api/v1/soaw/{soaw_id}",
            json={"name": "Hacked"},
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403

    async def test_update_nonexistent_returns_404(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        fake_id = str(uuid.uuid4())
        resp = await client.patch(
            f"/api/v1/soaw/{fake_id}",
            json={"name": "Ghost"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404


# -------------------------------------------------------------------
# DELETE /soaw/{id}
# -------------------------------------------------------------------


class TestDeleteSoAW:
    async def test_admin_can_delete(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Delete Me"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.delete(
            f"/api/v1/soaw/{soaw_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 204

        # Verify it's gone
        get_resp = await client.get(
            f"/api/v1/soaw/{soaw_id}",
            headers=auth_headers(admin),
        )
        assert get_resp.status_code == 404

    async def test_viewer_cannot_delete(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        viewer = soaw_env["viewer"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Protected"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.delete(
            f"/api/v1/soaw/{soaw_id}",
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# POST /soaw/{id}/request-signatures + POST /soaw/{id}/sign
# -------------------------------------------------------------------


class TestSignWorkflow:
    async def test_request_signatures(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        member = soaw_env["member"]

        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Sign Me"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={
                "user_ids": [str(member.id)],
                "message": "Please sign",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "in_review"
        assert len(data["signatories"]) == 1
        assert data["signatories"][0]["status"] == "pending"

    async def test_sign_soaw(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        member = soaw_env["member"]

        # Create + request signature from member
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Full Sign Flow"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )

        # Member signs
        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/sign",
            headers=auth_headers(member),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "signed"
        assert data["signed_at"] is not None

    async def test_non_signatory_cannot_sign(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        member = soaw_env["member"]

        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Restricted Sign"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        # Request signature only from member
        await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )

        # Admin (not a signatory) tries to sign
        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/sign",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 403

    async def test_sign_only_permission_can_sign(self, client, db, soaw_env):
        """A signatory whose role grants only `soaw.sign` (not `soaw.manage`)
        can sign — the dedicated signing permission now gates this endpoint."""
        admin = soaw_env["admin"]
        await create_role(db, key="signer", label="Signer", permissions={"soaw.sign": True})
        signer = await create_user(db, email="signer@test.com", role="signer")

        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Sign-only Flow"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={"user_ids": [str(signer.id)]},
            headers=auth_headers(admin),
        )

        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/sign",
            headers=auth_headers(signer),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "signed"

    async def test_cannot_edit_signed_soaw(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        member = soaw_env["member"]

        # Create, request signature, sign
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Locked After Sign"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )

        await client.post(
            f"/api/v1/soaw/{soaw_id}/sign",
            headers=auth_headers(member),
        )

        # Try to edit the signed document
        resp = await client.patch(
            f"/api/v1/soaw/{soaw_id}",
            json={"name": "Should Fail"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# POST /soaw/{id}/revise
# -------------------------------------------------------------------


class TestReviseSoAW:
    async def test_revise_signed_creates_new_draft(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        member = soaw_env["member"]

        # Create, request signature, sign
        create_resp = await client.post(
            "/api/v1/soaw",
            json={
                "name": "Revision Test",
                "sections": {"scope": "v1 scope"},
            },
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        await client.post(
            f"/api/v1/soaw/{soaw_id}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )
        await client.post(
            f"/api/v1/soaw/{soaw_id}/sign",
            headers=auth_headers(member),
        )

        # Revise
        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/revise",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "draft"
        assert data["revision_number"] == 2
        assert data["parent_id"] == soaw_id
        assert data["sections"]["scope"] == "v1 scope"

    async def test_cannot_revise_non_signed(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        create_resp = await client.post(
            "/api/v1/soaw",
            json={"name": "Not Signed Yet"},
            headers=auth_headers(admin),
        )
        soaw_id = create_resp.json()["id"]

        resp = await client.post(
            f"/api/v1/soaw/{soaw_id}/revise",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400


# -------------------------------------------------------------------
# POST /soaw/{id}/duplicate
# -------------------------------------------------------------------

SECTIONS = {
    "1.1": {"content": "<p>Common objectives</p>", "hidden": False},
    "2.1": {
        "content": "",
        "hidden": True,
        "table_data": {"columns": ["A", "B"], "rows": [["x", "y"]]},
    },
}
DOCUMENT_INFO = {"prepared_by": "Ada", "reviewed_by": "Bob", "review_date": "2026-12-01"}
VERSION_HISTORY = [{"version": "1.0", "date": "", "revised_by": "Ada", "description": "First"}]


async def _create_full(client, db, admin, name="Domain SoAW") -> dict:
    await create_card_type(db, key="Initiative", label="Initiative")
    initiative = await create_card(db, card_type="Initiative", name="Programme")
    resp = await client.post(
        "/api/v1/soaw",
        json={
            "name": name,
            "initiative_id": str(initiative.id),
            "document_info": DOCUMENT_INFO,
            "version_history": VERSION_HISTORY,
            "sections": SECTIONS,
        },
        headers=auth_headers(admin),
    )
    assert resp.status_code == 201
    return resp.json()


async def _duplicate(client, user, soaw_id) -> object:
    return await client.post(f"/api/v1/soaw/{soaw_id}/duplicate", headers=auth_headers(user))


class TestDuplicateSoAW:
    async def test_copy_is_a_new_draft_with_the_content(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        source = await _create_full(client, db, admin)

        resp = await _duplicate(client, soaw_env["member"], source["id"])

        assert resp.status_code == 201
        dup = resp.json()
        assert dup["id"] != source["id"]
        assert dup["name"] == "Domain SoAW (copy)"
        assert (dup["status"], dup["revision_number"], dup["parent_id"]) == ("draft", 1, None)
        assert dup["initiative_id"] == source["initiative_id"]
        assert dup["sections"] == SECTIONS
        assert dup["document_info"] == DOCUMENT_INFO
        assert (dup["version_history"], dup["signatories"], dup["signed_at"]) == ([], [], None)
        assert dup["outcome"] is None
        assert dup["created_by"] == str(soaw_env["member"].id)
        assert dup["is_current"] is True

    async def test_a_signed_soaw_gives_a_draft_and_stays_signed(self, client, db, soaw_env):
        admin, member = soaw_env["admin"], soaw_env["member"]
        source = await _create_full(client, db, admin)
        await client.post(
            f"/api/v1/soaw/{source['id']}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )
        signed = await client.post(
            f"/api/v1/soaw/{source['id']}/sign", headers=auth_headers(member)
        )
        assert signed.json()["status"] == "signed"

        dup = (await _duplicate(client, admin, source["id"])).json()

        assert (dup["status"], dup["signatories"], dup["signed_at"]) == ("draft", [], None)
        assert (dup["revision_number"], dup["parent_id"]) == (1, None)
        after = (
            await client.get(f"/api/v1/soaw/{source['id']}", headers=auth_headers(admin))
        ).json()
        assert after["status"] == "signed"
        assert after["signed_at"] == signed.json()["signed_at"]
        assert [s["status"] for s in after["signatories"]] == ["signed"]
        # The copy starts its own chain: the signed source is still its chain's tip.
        assert after["open_revision"] is None

    async def test_a_rejected_soaw_gives_a_draft_without_the_outcome(self, client, db, soaw_env):
        admin, member = soaw_env["admin"], soaw_env["member"]
        source = await _create_full(client, db, admin)
        await client.post(
            f"/api/v1/soaw/{source['id']}/request-signatures",
            json={"user_ids": [str(member.id)]},
            headers=auth_headers(admin),
        )
        rejected = await client.post(
            f"/api/v1/soaw/{source['id']}/reject",
            json={"comment": "Out of scope"},
            headers=auth_headers(member),
        )
        assert rejected.json()["outcome"]["kind"] == "rejected"

        resp = await _duplicate(client, admin, source["id"])

        assert resp.status_code == 201
        assert (resp.json()["status"], resp.json()["outcome"]) == ("draft", None)
        after = (
            await client.get(f"/api/v1/soaw/{source['id']}", headers=auth_headers(admin))
        ).json()
        assert after["outcome"]["kind"] == "rejected"

    async def test_the_copy_is_independent(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        source = await _create_full(client, db, admin)
        dup = (await _duplicate(client, admin, source["id"])).json()

        patched = await client.patch(
            f"/api/v1/soaw/{dup['id']}",
            json={
                "name": "Finance SoAW",
                "sections": {"1.1": {"content": "<p>Finance</p>", "hidden": False}},
            },
            headers=auth_headers(admin),
        )
        assert patched.status_code == 200

        after = (
            await client.get(f"/api/v1/soaw/{source['id']}", headers=auth_headers(admin))
        ).json()
        assert (after["name"], after["sections"]) == ("Domain SoAW", SECTIONS)

        listed = (
            await client.get("/api/v1/soaw?include_earlier=false", headers=auth_headers(admin))
        ).json()
        by_id = {s["id"]: s for s in listed}
        assert set(by_id) == {source["id"], dup["id"]}
        assert by_id[dup["id"]]["name"] == "Finance SoAW"
        assert by_id[dup["id"]]["is_current"] is True
        assert by_id[source["id"]]["is_current"] is True

    async def test_the_copy_has_its_own_timeline_and_no_discussion(self, client, db, soaw_env):
        admin, member = soaw_env["admin"], soaw_env["member"]
        source = await _create_full(client, db, admin)
        posted = await client.post(
            f"/api/v1/soaw/{source['id']}/comments",
            json={"body": "<p>A question on the source</p>"},
            headers=auth_headers(admin),
        )
        assert posted.status_code == 201

        dup = (await _duplicate(client, member, source["id"])).json()

        history = (
            await client.get(f"/api/v1/soaw/{dup['id']}/history", headers=auth_headers(admin))
        ).json()
        assert [e["kind"] for e in history["entries"]] == ["created"]
        assert history["entries"][0]["has_content"] is True
        # The timeline names who made the copy, not the source's author.
        assert history["entries"][0]["actor"]["id"] == str(member.id)
        comments = await client.get(
            f"/api/v1/soaw/{dup['id']}/comments", headers=auth_headers(admin)
        )
        assert comments.status_code == 200
        assert comments.json()["threads"] == []
        assert dup["open_thread_count"] == 0

    async def test_the_copy_keeps_a_picture_a_fresh_save_would_drop(self, client, db, soaw_env):
        # A copy's text is canonicalised, never re-checked: a picture whose stored
        # row is gone stays in the copy as it stays in the source, where a fresh
        # save of the same text would remove the tag.
        admin = soaw_env["admin"]
        picture = f'<img src="/api/v1/document-images/soaw/{uuid.uuid4()}">'
        content = f"<p>Target state</p>{picture}"
        source = SoAW(name="Pictured", sections={"1.1": {"content": content, "hidden": False}})
        db.add(source)
        await db.flush()

        resp = await _duplicate(client, admin, source.id)

        assert resp.status_code == 201
        assert resp.json()["sections"]["1.1"]["content"] == content
        fresh = await client.post(
            "/api/v1/soaw",
            json={"name": "Fresh", "sections": {"1.1": {"content": content, "hidden": False}}},
            headers=auth_headers(admin),
        )
        assert fresh.json()["sections"]["1.1"]["content"] == "<p>Target state</p>"

    async def test_a_long_name_is_shortened_to_fit(self, client, db, soaw_env):
        admin = soaw_env["admin"]
        source = await _create_full(client, db, admin, name="n" * 500)
        dup = (await _duplicate(client, admin, source["id"])).json()
        assert dup["name"] == "n" * 493 + " (copy)"

    async def test_viewer_cannot_duplicate(self, client, db, soaw_env):
        source = await _create_full(client, db, soaw_env["admin"])
        resp = await _duplicate(client, soaw_env["viewer"], source["id"])
        assert resp.status_code == 403

    async def test_unknown_soaw_is_404(self, client, db, soaw_env):
        resp = await _duplicate(client, soaw_env["admin"], str(uuid.uuid4()))
        assert resp.status_code == 404
