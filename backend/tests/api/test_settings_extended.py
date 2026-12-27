"""Extended integration tests for settings endpoints.

Covers: logo upload/delete, favicon upload/delete, SSO config, email test,
bpm-row-order — the endpoints NOT covered by test_settings.py.
"""

from __future__ import annotations

import io

import pytest

from app.config import settings as app_config
from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.app_settings import AppSettings
from tests.conftest import (
    auth_headers,
    create_role,
    create_user,
)
from tests.seams import isolate_mail_runtime

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


@pytest.fixture(autouse=True)
def _mail_runtime(monkeypatch):
    isolate_mail_runtime(monkeypatch)


@pytest.fixture
async def ext_settings_env(db):
    """Prerequisite data shared by all extended settings tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="member", label="Member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", label="Viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    return {"admin": admin, "member": member, "viewer": viewer}


# -------------------------------------------------------------------
# Logo endpoints
# -------------------------------------------------------------------


class TestLogoEndpoints:
    async def test_get_logo_default_redirects(self, client, db, ext_settings_env):
        """Without custom logo, GET /logo redirects to default."""
        resp = await client.get("/api/v1/settings/logo", follow_redirects=False)
        assert resp.status_code == 302
        assert "/logo.png" in resp.headers.get("location", "")

    async def test_upload_logo_success(self, client, db, ext_settings_env):
        """Admin can upload a PNG logo."""
        admin = ext_settings_env["admin"]
        # 1x1 transparent PNG
        png_bytes = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01"
            b"\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
            b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
            b"\r\n\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        resp = await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.png", io.BytesIO(png_bytes), "image/png")},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    async def test_upload_logo_returns_custom(self, client, db, ext_settings_env):
        """After uploading, GET /logo returns the custom image (no redirect)."""
        admin = ext_settings_env["admin"]
        png_bytes = b"\x89PNG\r\n\x1a\nSOMEBYTES"
        await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.png", io.BytesIO(png_bytes), "image/png")},
            headers=auth_headers(admin),
        )
        resp = await client.get("/api/v1/settings/logo")
        assert resp.status_code == 200

    async def test_upload_logo_bad_mime_rejected(self, client, db, ext_settings_env):
        """Uploading a non-image file is rejected."""
        admin = ext_settings_env["admin"]
        resp = await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.txt", io.BytesIO(b"not an image"), "text/plain")},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "Unsupported" in resp.json()["detail"]

    async def test_upload_logo_too_large_rejected(self, client, db, ext_settings_env):
        """Logo over 2MB is rejected."""
        admin = ext_settings_env["admin"]
        big_data = b"\x00" * (2 * 1024 * 1024 + 1)
        resp = await client.post(
            "/api/v1/settings/logo",
            files={"file": ("huge.png", io.BytesIO(big_data), "image/png")},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "MB" in resp.json()["detail"]

    async def test_member_cannot_upload_logo(self, client, db, ext_settings_env):
        """Member role lacks admin.settings permission."""
        member = ext_settings_env["member"]
        resp = await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.png", io.BytesIO(b"fake"), "image/png")},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_delete_logo(self, client, db, ext_settings_env):
        """Admin can reset logo to default."""
        admin = ext_settings_env["admin"]
        # Upload first
        await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.png", io.BytesIO(PNG_BYTES), "image/png")},
            headers=auth_headers(admin),
        )
        # Delete
        resp = await client.delete(
            "/api/v1/settings/logo",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        # Should redirect again
        get_resp = await client.get("/api/v1/settings/logo", follow_redirects=False)
        assert get_resp.status_code == 302

    async def test_logo_info_no_custom(self, client, db, ext_settings_env):
        """Logo info returns has_custom_logo=False when no custom logo."""
        admin = ext_settings_env["admin"]
        resp = await client.get(
            "/api/v1/settings/logo/info",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["has_custom_logo"] is False

    async def test_logo_info_with_custom(self, client, db, ext_settings_env):
        """Logo info returns has_custom_logo=True after upload."""
        admin = ext_settings_env["admin"]
        await client.post(
            "/api/v1/settings/logo",
            files={"file": ("logo.png", io.BytesIO(PNG_BYTES), "image/png")},
            headers=auth_headers(admin),
        )
        resp = await client.get(
            "/api/v1/settings/logo/info",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["has_custom_logo"] is True

    async def test_member_cannot_get_logo_info(self, client, db, ext_settings_env):
        """Logo info is admin-only."""
        member = ext_settings_env["member"]
        resp = await client.get(
            "/api/v1/settings/logo/info",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# Favicon endpoints
# -------------------------------------------------------------------


class TestFaviconEndpoints:
    async def test_get_favicon_default_redirects(self, client, db, ext_settings_env):
        """Without custom favicon, GET /favicon redirects to default."""
        resp = await client.get("/api/v1/settings/favicon", follow_redirects=False)
        assert resp.status_code == 302
        assert "/favicon.png" in resp.headers.get("location", "")

    async def test_upload_favicon_success(self, client, db, ext_settings_env):
        """Admin can upload a favicon."""
        admin = ext_settings_env["admin"]
        resp = await client.post(
            "/api/v1/settings/favicon",
            files={"file": ("icon.png", io.BytesIO(PNG_BYTES), "image/png")},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    async def test_upload_favicon_bad_mime_rejected(self, client, db, ext_settings_env):
        """Uploading a non-image favicon is rejected."""
        admin = ext_settings_env["admin"]
        resp = await client.post(
            "/api/v1/settings/favicon",
            files={"file": ("icon.svg", io.BytesIO(b"<svg>"), "image/svg+xml")},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_delete_favicon(self, client, db, ext_settings_env):
        """Admin can reset favicon to default."""
        admin = ext_settings_env["admin"]
        await client.post(
            "/api/v1/settings/favicon",
            files={"file": ("icon.png", io.BytesIO(PNG_BYTES), "image/png")},
            headers=auth_headers(admin),
        )
        resp = await client.delete(
            "/api/v1/settings/favicon",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    async def test_favicon_info(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.get(
            "/api/v1/settings/favicon/info",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert "has_custom_favicon" in resp.json()

    async def test_member_cannot_delete_favicon(self, client, db, ext_settings_env):
        member = ext_settings_env["member"]
        resp = await client.delete(
            "/api/v1/settings/favicon",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


class TestUploadedBrandingType:
    """An upload is what its bytes say, not what the client calls it."""

    async def _upload(self, client, env, name, data, declared):
        return await client.post(
            f"/api/v1/settings/{name}",
            files={"file": ("image.png", io.BytesIO(data), declared)},
            headers=auth_headers(env["admin"]),
        )

    @pytest.mark.parametrize("name", ["logo", "favicon"])
    @pytest.mark.parametrize(
        "data", [b"<script>1</script>", b"<svg xmlns='x'></svg>", b"\x00\x00\x01\x00ico", b""]
    )
    async def test_anything_but_an_image_is_refused(self, client, db, ext_settings_env, name, data):
        resp = await self._upload(client, ext_settings_env, name, data, "image/png")
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Unsupported file type. Allowed: PNG, JPEG, WebP, GIF."
        served = await client.get(f"/api/v1/settings/{name}", follow_redirects=False)
        assert served.status_code == 302

    @pytest.mark.parametrize("name", ["logo", "favicon"])
    @pytest.mark.parametrize("declared", ["image/gif", "image/svg+xml", "text/html"])
    async def test_the_type_is_read_from_the_bytes(
        self, client, db, ext_settings_env, name, declared
    ):
        resp = await self._upload(client, ext_settings_env, name, PNG_BYTES, declared)
        assert resp.status_code == 200, resp.text
        served = await client.get(f"/api/v1/settings/{name}")
        assert served.content == PNG_BYTES
        assert served.headers["content-type"] == "image/png"

    @pytest.mark.parametrize(("name", "label"), [("logo", "Logo"), ("favicon", "Favicon")])
    async def test_the_size_cap(self, client, db, ext_settings_env, name, label):
        full = PNG_BYTES.ljust(2 * 1024 * 1024, b"\x00")
        resp = await self._upload(client, ext_settings_env, name, full + b"\x00", "image/png")
        assert resp.status_code == 400
        assert resp.json()["detail"] == f"{label} must be under 2 MB."
        resp = await self._upload(client, ext_settings_env, name, full, "image/png")
        assert resp.status_code == 200


class TestServedBrandingType:
    """The two public image routes serve only a type an upload accepts."""

    async def _get(self, client, db, name, mime):
        db.add(
            AppSettings(id="default", **{f"custom_{name}": b"DATA", f"custom_{name}_mime": mime})
        )
        await db.flush()
        return await client.get(f"/api/v1/settings/{name}", follow_redirects=False)

    @pytest.mark.parametrize("name", ["logo", "favicon"])
    @pytest.mark.parametrize("mime", ["text/html", "image/svg+xml"])
    async def test_any_other_stored_type_falls_back_to_the_default(self, client, db, name, mime):
        resp = await self._get(client, db, name, mime)
        assert resp.status_code == 302
        assert resp.headers["location"] == f"/{name}.png"

    @pytest.mark.parametrize("name", ["logo", "favicon"])
    @pytest.mark.parametrize(
        ("mime", "served"), [("image/webp", "image/webp"), (None, "image/png")]
    )
    async def test_an_allowed_type_is_served(self, client, db, name, mime, served):
        resp = await self._get(client, db, name, mime)
        assert resp.status_code == 200
        assert resp.content == b"DATA"
        assert resp.headers["content-type"] == served


# -------------------------------------------------------------------
# SSO endpoints
# -------------------------------------------------------------------


class TestSsoEndpoints:
    async def test_get_sso_default(self, client, db, ext_settings_env):
        """Admin can get SSO settings, default is disabled."""
        admin = ext_settings_env["admin"]
        resp = await client.get(
            "/api/v1/settings/sso",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["enabled"] is False
        assert data["client_id"] == ""
        assert data["tenant_id"] == "organizations"

    async def test_update_sso(self, client, db, ext_settings_env):
        """Admin can enable SSO with client credentials."""
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/sso",
            json={
                "enabled": True,
                "client_id": "my-client-id",
                "client_secret": "my-secret",
                "tenant_id": "my-tenant-id",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        # Verify stored (secret should be masked)
        get_resp = await client.get(
            "/api/v1/settings/sso",
            headers=auth_headers(admin),
        )
        data = get_resp.json()
        assert data["enabled"] is True
        assert data["client_id"] == "my-client-id"
        assert data["client_secret"] == "••••••••"
        assert data["tenant_id"] == "my-tenant-id"

    async def test_update_sso_masked_secret_preserves_existing(self, client, db, ext_settings_env):
        """Sending masked placeholder does not overwrite the stored secret."""
        admin = ext_settings_env["admin"]
        # Set initial secret
        await client.patch(
            "/api/v1/settings/sso",
            json={"enabled": True, "client_id": "cid", "client_secret": "real-secret"},
            headers=auth_headers(admin),
        )
        # Update with masked placeholder — secret should not change
        resp = await client.patch(
            "/api/v1/settings/sso",
            json={"enabled": True, "client_id": "cid", "client_secret": "••••••••"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200

        # Secret still masked (meaning it's still stored)
        get_resp = await client.get(
            "/api/v1/settings/sso",
            headers=auth_headers(admin),
        )
        assert get_resp.json()["client_secret"] == "••••••••"

    async def test_sso_status_public(self, client, db, ext_settings_env):
        """SSO status is a public endpoint (no auth required)."""
        resp = await client.get("/api/v1/settings/sso/status")
        assert resp.status_code == 200
        assert "enabled" in resp.json()

    async def test_member_cannot_update_sso(self, client, db, ext_settings_env):
        member = ext_settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/sso",
            json={"enabled": True, "client_id": "x", "client_secret": "y"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_member_cannot_get_sso(self, client, db, ext_settings_env):
        member = ext_settings_env["member"]
        resp = await client.get(
            "/api/v1/settings/sso",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


SSO_URL = "/api/v1/settings/sso"
OKTA = {"enabled": True, "provider": "okta", "domain": "dev-1.okta.com", "client_id": "cid"}
MAP = [{"value": "EA-Admins", "role": "admin"}, {"value": "Readers", "role": "viewer"}]


class TestSsoRoleMapping:
    """The directory role map, claim name and extra scopes (discussion 1446)."""

    async def _patch(self, client, env, **fields):
        return await client.patch(
            SSO_URL, json={**OKTA, **fields}, headers=auth_headers(env["admin"])
        )

    async def _get(self, client, env):
        resp = await client.get(SSO_URL, headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        return resp.json()

    async def _refused(self, client, env, detail, **fields):
        resp = await self._patch(client, env, **fields)
        assert resp.status_code == 400, resp.text
        assert resp.json() == {"detail": detail}

    async def test_defaults(self, client, db, ext_settings_env):
        data = await self._get(client, ext_settings_env)
        assert (data["role_claim"], data["role_map"], data["extra_scopes"]) == ("", [], "")

    async def test_save_and_read_back(self, client, db, ext_settings_env):
        resp = await self._patch(
            client,
            ext_settings_env,
            role_claim="  groups ",
            role_map=[{"value": " EA-Admins ", "role": " admin "}, MAP[1]],
            extra_scopes=" groups\toffline_access groups ",
        )
        assert resp.status_code == 200, resp.text

        data = await self._get(client, ext_settings_env)
        assert data["role_claim"] == "groups"
        assert data["role_map"] == MAP
        assert data["extra_scopes"] == "groups offline_access"

    async def test_omitted_fields_keep_what_is_stored(self, client, db, ext_settings_env):
        await self._patch(
            client, ext_settings_env, role_claim="groups", role_map=MAP, extra_scopes="groups"
        )
        resp = await self._patch(client, ext_settings_env, client_id="cid-2")
        assert resp.status_code == 200, resp.text

        data = await self._get(client, ext_settings_env)
        assert data["client_id"] == "cid-2"
        assert data["role_claim"] == "groups"
        assert data["role_map"] == MAP
        assert data["extra_scopes"] == "groups"

    async def test_an_empty_map_and_claim_clear_the_feature(self, client, db, ext_settings_env):
        await self._patch(
            client, ext_settings_env, role_claim="groups", role_map=MAP, extra_scopes="groups"
        )
        resp = await self._patch(
            client, ext_settings_env, role_claim="", role_map=[], extra_scopes=""
        )
        assert resp.status_code == 200, resp.text

        data = await self._get(client, ext_settings_env)
        assert (data["role_claim"], data["role_map"], data["extra_scopes"]) == ("", [], "")

    async def test_the_map_order_is_kept(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP[::-1])
        assert (await self._get(client, ext_settings_env))["role_map"] == MAP[::-1]

    async def test_a_map_without_a_claim_name_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "A role map needs a claim name: set the ID token claim that carries "
            "the user's groups or roles.",
            role_map=MAP,
        )
        assert (await self._get(client, ext_settings_env))["role_map"] == []

    async def test_clearing_the_claim_of_a_stored_map_is_refused(
        self, client, db, ext_settings_env
    ):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP)
        await self._refused(
            client,
            ext_settings_env,
            "A role map needs a claim name: set the ID token claim that carries "
            "the user's groups or roles.",
            role_claim="  ",
        )
        assert (await self._get(client, ext_settings_env))["role_claim"] == "groups"

    @pytest.mark.parametrize("tenant", ["organizations", "common", "consumers"])
    async def test_microsoft_multi_tenant_refuses_a_map(self, client, db, ext_settings_env, tenant):
        await self._refused(
            client,
            ext_settings_env,
            "Role mapping with Microsoft needs a specific tenant ID. With a "
            "multi-tenant setting (organizations, common or consumers) another "
            "tenant could assign itself this app's roles.",
            provider="microsoft",
            tenant_id=tenant,
            role_claim="roles",
            role_map=MAP,
        )

    async def test_switching_a_stored_map_to_a_multi_tenant_tenant_is_refused(
        self, client, db, ext_settings_env
    ):
        resp = await self._patch(
            client,
            ext_settings_env,
            provider="microsoft",
            tenant_id="contoso.onmicrosoft.com",
            role_claim="roles",
            role_map=MAP,
        )
        assert resp.status_code == 200, resp.text
        resp = await self._patch(client, ext_settings_env, provider="microsoft", tenant_id="common")
        assert resp.status_code == 400
        assert (await self._get(client, ext_settings_env))["tenant_id"] == (
            "contoso.onmicrosoft.com"
        )

    async def test_an_unknown_role_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "The role map names the role 'ghost', which does not exist or is archived.",
            role_claim="groups",
            role_map=[MAP[0], {"value": "Ghosts", "role": "ghost"}],
        )
        assert (await self._get(client, ext_settings_env))["role_map"] == []

    async def test_an_archived_role_is_refused_for_a_new_row_but_kept_unchanged(
        self, client, db, ext_settings_env
    ):
        from sqlalchemy import select

        from app.models.role import Role

        await create_role(db, key="retired", label="Retired", permissions={})
        stored = [MAP[0], {"value": "Alumni", "role": "retired"}]
        resp = await self._patch(client, ext_settings_env, role_claim="groups", role_map=stored)
        assert resp.status_code == 200, resp.text

        retired = (await db.execute(select(Role).where(Role.key == "retired"))).scalar_one()
        retired.is_archived = True
        await db.flush()

        # The stored row re-sent unchanged (even in another case) does not block an
        # unrelated SSO edit.
        resend = [MAP[0], {"value": "ALUMNI", "role": "retired"}]
        resp = await self._patch(
            client, ext_settings_env, client_id="cid-2", role_claim="groups", role_map=resend
        )
        assert resp.status_code == 200, resp.text
        assert (await self._get(client, ext_settings_env))["role_map"] == resend

        await self._refused(
            client,
            ext_settings_env,
            "The role map names the role 'retired', which does not exist or is archived.",
            role_claim="groups",
            role_map=[*resend, {"value": "Former", "role": "retired"}],
        )

    async def test_a_duplicate_value_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "The directory value 'ea-admins' appears more than once in the role map "
            "(values are compared without regard to case).",
            role_claim="groups",
            role_map=[MAP[0], {"value": "ea-admins", "role": "viewer"}],
        )

    async def test_an_empty_value_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "A role mapping row has an empty directory value.",
            role_claim="groups",
            role_map=[{"value": " ", "role": "admin"}],
        )

    async def test_an_empty_role_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "The role mapping row for 'EA-Admins' has no role.",
            role_claim="groups",
            role_map=[{"value": "EA-Admins", "role": ""}],
        )

    async def test_more_than_100_rows_are_refused(self, client, db, ext_settings_env):
        rows = [{"value": f"group-{i}", "role": "viewer"} for i in range(101)]
        await self._refused(
            client,
            ext_settings_env,
            "A role map holds at most 100 rows.",
            role_claim="groups",
            role_map=rows,
        )

    async def test_a_value_over_256_characters_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            f"The directory value '{'g' * 40}…' is longer than 256 characters.",
            role_claim="groups",
            role_map=[{"value": "g" * 257, "role": "admin"}],
        )

    async def test_an_invalid_scope_is_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "'bad\\scope' is not a valid OAuth scope.",
            extra_scopes="groups bad\\scope",
        )
        assert (await self._get(client, ext_settings_env))["extra_scopes"] == ""

    async def test_scopes_over_200_characters_are_refused(self, client, db, ext_settings_env):
        await self._refused(
            client,
            ext_settings_env,
            "Extra scopes may be at most 200 characters.",
            extra_scopes="s" * 201,
        )

    async def test_a_malformed_row_is_a_validation_error(self, client, db, ext_settings_env):
        resp = await self._patch(
            client, ext_settings_env, role_claim="groups", role_map=[{"value": "x"}]
        )
        assert resp.status_code == 422

    async def test_a_member_cannot_save_a_map(self, client, db, ext_settings_env):
        resp = await client.patch(
            SSO_URL,
            json={**OKTA, "role_claim": "groups", "role_map": MAP},
            headers=auth_headers(ext_settings_env["member"]),
        )
        assert resp.status_code == 403
        assert (await self._get(client, ext_settings_env))["role_map"] == []

    async def _settings_only(self, db, *, with_users=False):
        """A custom role holding ``admin.settings`` (and ``admin.users`` when asked)."""
        permissions = {"admin.settings": True}
        if with_users:
            permissions["admin.users"] = True
        key = "sso_users_admin" if with_users else "sso_settings_admin"
        await create_role(db, key=key, label=key, permissions=permissions)
        return await create_user(db, email=f"{key}@test.com", role=key)

    async def _patch_as(self, client, caller, **fields):
        return await client.patch(SSO_URL, json={**OKTA, **fields}, headers=auth_headers(caller))

    async def test_settings_only_may_resend_the_stored_map_unchanged(
        self, client, db, ext_settings_env
    ):
        await self._patch(
            client, ext_settings_env, role_claim="groups", role_map=MAP, extra_scopes="groups"
        )
        caller = await self._settings_only(db)
        # the admin form always re-sends the stored claim and map
        resp = await self._patch_as(client, caller, role_claim="groups", role_map=MAP)
        assert resp.status_code == 200, resp.text
        assert (await self._get(client, ext_settings_env))["role_map"] == MAP

    async def test_settings_only_may_edit_the_scopes(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP)
        caller = await self._settings_only(db)
        resp = await self._patch_as(
            client,
            caller,
            extra_scopes="groups offline_access",
            role_claim="groups",
            role_map=MAP,
        )
        assert resp.status_code == 200, resp.text
        data = await self._get(client, ext_settings_env)
        assert data["extra_scopes"] == "groups offline_access"
        assert (data["role_claim"], data["role_map"]) == ("groups", MAP)

    async def test_settings_only_cannot_change_the_map(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP)
        caller = await self._settings_only(db)
        promoted = [{"value": "Readers", "role": "admin"}]
        resp = await self._patch_as(
            client, caller, client_id="cid-2", role_claim="groups", role_map=promoted
        )
        assert resp.status_code == 403, resp.text
        data = await self._get(client, ext_settings_env)
        # nothing of the refused save was written
        assert (data["role_map"], data["client_id"]) == (MAP, "cid")

    async def test_settings_only_cannot_set_a_first_map(self, client, db, ext_settings_env):
        caller = await self._settings_only(db)
        resp = await self._patch_as(client, caller, role_claim="groups", role_map=MAP)
        assert resp.status_code == 403, resp.text
        assert (await self._get(client, ext_settings_env))["role_map"] == []

    async def test_settings_only_cannot_change_the_claim(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP)
        caller = await self._settings_only(db)
        resp = await self._patch_as(client, caller, role_claim="roles", role_map=MAP)
        assert resp.status_code == 403, resp.text
        assert (await self._get(client, ext_settings_env))["role_claim"] == "groups"

    async def test_settings_and_users_may_change_the_map(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, role_claim="groups", role_map=MAP)
        caller = await self._settings_only(db, with_users=True)
        resp = await self._patch_as(client, caller, role_claim="roles", role_map=MAP[::-1])
        assert resp.status_code == 200, resp.text
        data = await self._get(client, ext_settings_env)
        assert (data["role_claim"], data["role_map"]) == ("roles", MAP[::-1])

    async def test_the_public_status_carries_nothing_of_the_map(self, client, db, ext_settings_env):
        await self._patch(
            client, ext_settings_env, role_claim="groups", role_map=MAP, extra_scopes="groups"
        )
        resp = await client.get("/api/v1/settings/sso/status")
        assert resp.json() == {"enabled": True}


class TestVerifiedEmailSwitch:
    """``require_verified_email`` of the SSO settings, and the environment variable
    that forces it on."""

    async def _patch(self, client, env, **fields):
        return await client.patch(
            SSO_URL, json={**OKTA, **fields}, headers=auth_headers(env["admin"])
        )

    async def _get(self, client, env) -> tuple[object, object]:
        resp = await client.get(SSO_URL, headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        data = resp.json()
        return data["require_verified_email"], data["require_verified_email_forced"]

    async def test_off_by_default(self, client, db, ext_settings_env):
        assert await self._get(client, ext_settings_env) == (False, False)

    async def test_saved_kept_when_omitted_and_switched_off(self, client, db, ext_settings_env):
        for sent, stored in (
            ({"require_verified_email": True}, True),
            ({"client_id": "cid-2"}, True),
            ({"require_verified_email": False}, False),
            ({}, False),
        ):
            resp = await self._patch(client, ext_settings_env, **sent)
            assert resp.status_code == 200, resp.text
            assert await self._get(client, ext_settings_env) == (stored, False)

    async def test_an_explicit_null_is_off(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, require_verified_email=True)
        resp = await self._patch(client, ext_settings_env, require_verified_email=None)
        assert resp.status_code == 200, resp.text
        assert await self._get(client, ext_settings_env) == (False, False)

    async def test_a_value_that_is_no_boolean_is_422(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, require_verified_email=True)
        resp = await self._patch(client, ext_settings_env, require_verified_email="sometimes")
        assert resp.status_code == 422
        assert await self._get(client, ext_settings_env) == (True, False)

    async def test_forced_by_the_environment_the_stored_value_is_still_kept(
        self, client, db, ext_settings_env, monkeypatch
    ):
        monkeypatch.setattr(app_config, "SSO_REQUIRE_VERIFIED_EMAIL", True)
        assert await self._get(client, ext_settings_env) == (False, True)
        for value in (True, False):
            resp = await self._patch(client, ext_settings_env, require_verified_email=value)
            assert resp.status_code == 200, resp.text
            assert await self._get(client, ext_settings_env) == (value, True)

    async def test_no_public_or_boot_payload_carries_it(self, client, db, ext_settings_env):
        await self._patch(client, ext_settings_env, require_verified_email=True)
        member = auth_headers(ext_settings_env["member"])
        for path, headers in (
            ("/api/v1/settings/sso/status", {}),
            ("/api/v1/auth/sso/config", {}),
            ("/api/v1/settings/bootstrap", member),
        ):
            resp = await client.get(path, headers=headers)
            assert resp.status_code == 200, resp.text
            assert "verified_email" not in resp.text, path


# -------------------------------------------------------------------
# BPM row-order endpoints
# -------------------------------------------------------------------


class TestBpmRowOrder:
    async def test_get_default_row_order(self, client, db, ext_settings_env):
        """Public endpoint returns default row order."""
        resp = await client.get("/api/v1/settings/bpm-row-order")
        assert resp.status_code == 200
        data = resp.json()
        assert data["row_order"] == ["management", "core", "support"]

    async def test_admin_can_set_row_order(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        new_order = ["core", "support", "management"]
        resp = await client.patch(
            "/api/v1/settings/bpm-row-order",
            json={"row_order": new_order},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/bpm-row-order")
        assert get_resp.json()["row_order"] == new_order

    async def test_member_cannot_set_row_order(self, client, db, ext_settings_env):
        member = ext_settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/bpm-row-order",
            json={"row_order": ["core"]},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# Email test endpoint
# -------------------------------------------------------------------


class TestEmailTestEndpoint:
    async def test_member_cannot_send_test_email(self, client, db, ext_settings_env):
        """Member role cannot trigger test email."""
        member = ext_settings_env["member"]
        resp = await client.post(
            "/api/v1/settings/email/test",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_email_password_masked_in_response(self, client, db, ext_settings_env):
        """Email settings should mask the password in GET response."""
        admin = ext_settings_env["admin"]
        # Set a password
        await client.patch(
            "/api/v1/settings/email",
            json={
                "smtp_host": "smtp.example.com",
                "smtp_port": 587,
                "smtp_user": "user",
                "smtp_password": "realpassword",
                "smtp_from": "noreply@example.com",
                "smtp_tls": True,
            },
            headers=auth_headers(admin),
        )
        # Get should mask the password
        resp = await client.get(
            "/api/v1/settings/email",
            headers=auth_headers(admin),
        )
        assert resp.json()["smtp_password"] == "••••••••"

    async def test_email_masked_placeholder_preserves_password(self, client, db, ext_settings_env):
        """Sending the masked placeholder should not overwrite the real password."""
        admin = ext_settings_env["admin"]
        # Set initial password
        await client.patch(
            "/api/v1/settings/email",
            json={
                "smtp_host": "smtp.example.com",
                "smtp_port": 587,
                "smtp_user": "user",
                "smtp_password": "realpassword",
                "smtp_from": "noreply@example.com",
                "smtp_tls": True,
            },
            headers=auth_headers(admin),
        )
        # Update the port only, send the masked password (another host asks for it)
        await client.patch(
            "/api/v1/settings/email",
            json={
                "smtp_host": "smtp.example.com",
                "smtp_port": 465,
                "smtp_user": "user",
                "smtp_password": "••••••••",
                "smtp_from": "noreply@example.com",
                "smtp_tls": True,
            },
            headers=auth_headers(admin),
        )
        resp = await client.get(
            "/api/v1/settings/email",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["smtp_port"] == 465
        # Password still masked = still stored
        assert data["smtp_password"] == "••••••••"

    async def test_rejects_unknown_method(self, client, db, ext_settings_env):
        """PATCH with an unsupported email method is rejected."""
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/email",
            json={"method": "carrier_pigeon"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_graph_method_round_trips(self, client, db, ext_settings_env):
        """graph_api method + oauth fields persist and report configured."""
        admin = ext_settings_env["admin"]
        await client.patch(
            "/api/v1/settings/email",
            json={
                "method": "graph_api",
                "oauth_provider": "microsoft",
                "oauth_tenant_id": "tenant-1",
                "oauth_client_id": "client-1",
                "oauth_client_secret": "shh-secret",
                "graph_sender": "mailbox@company.com",
                "smtp_from": "brand@company.com",
            },
            headers=auth_headers(admin),
        )
        resp = await client.get("/api/v1/settings/email", headers=auth_headers(admin))
        data = resp.json()
        assert data["method"] == "graph_api"
        assert data["oauth_tenant_id"] == "tenant-1"
        assert data["graph_sender"] == "mailbox@company.com"
        # Secret masked, never returned in plaintext
        assert data["oauth_client_secret"] == "••••••••"
        assert data["configured"] is True

    async def test_partial_patch_preserves_method_and_oauth(self, client, db, ext_settings_env):
        """A PATCH built against the old payload shape (no method/oauth fields)
        must not reset the stored method or blank the OAuth config."""
        admin = ext_settings_env["admin"]
        await client.patch(
            "/api/v1/settings/email",
            json={
                "method": "graph_api",
                "oauth_tenant_id": "t",
                "oauth_client_id": "c",
                "oauth_client_secret": "sec",
                "graph_sender": "m@company.com",
            },
            headers=auth_headers(admin),
        )
        # Old-shape client tweaks only the From address.
        await client.patch(
            "/api/v1/settings/email",
            json={"smtp_from": "brand@company.com"},
            headers=auth_headers(admin),
        )
        resp = await client.get("/api/v1/settings/email", headers=auth_headers(admin))
        data = resp.json()
        assert data["method"] == "graph_api"
        assert data["oauth_tenant_id"] == "t"
        assert data["graph_sender"] == "m@company.com"
        assert data["smtp_from"] == "brand@company.com"
        assert data["configured"] is True

    async def test_patch_returns_masked_settings(self, client, db, ext_settings_env):
        """PATCH echoes the same masked body as GET so the UI needs no refetch."""
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/email",
            json={
                "method": "graph_api",
                "oauth_tenant_id": "t",
                "oauth_client_id": "c",
                "oauth_client_secret": "sec",
                "graph_sender": "m@company.com",
            },
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["ok"] is True
        assert data["configured"] is True
        assert data["oauth_client_secret"] == "••••••••"

    async def test_oauth_secret_masked_placeholder_preserved(self, client, db, ext_settings_env):
        """Sending the masked placeholder must not overwrite the stored oauth secret."""
        admin = ext_settings_env["admin"]
        await client.patch(
            "/api/v1/settings/email",
            json={
                "method": "graph_api",
                "oauth_tenant_id": "t",
                "oauth_client_id": "c",
                "oauth_client_secret": "real-secret",
                "graph_sender": "m@company.com",
            },
            headers=auth_headers(admin),
        )
        # Change the sender, re-send the masked secret
        await client.patch(
            "/api/v1/settings/email",
            json={
                "method": "graph_api",
                "oauth_tenant_id": "t",
                "oauth_client_id": "c",
                "oauth_client_secret": "••••••••",
                "graph_sender": "m2@company.com",
            },
            headers=auth_headers(admin),
        )
        resp = await client.get("/api/v1/settings/email", headers=auth_headers(admin))
        data = resp.json()
        assert data["graph_sender"] == "m2@company.com"
        assert data["oauth_client_secret"] == "••••••••"
        assert data["configured"] is True


# -------------------------------------------------------------------
# Archived-card retention endpoint
# -------------------------------------------------------------------


class TestArchiveRetentionDays:
    async def test_get_default_is_30(self, client, db, ext_settings_env):
        """Public endpoint defaults to 30 days when unset."""
        resp = await client.get("/api/v1/settings/archive-retention-days")
        assert resp.status_code == 200
        assert resp.json()["days"] == 30

    async def test_bootstrap_includes_retention(self, client, db, ext_settings_env):
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200
        assert resp.json()["archive_retention_days"] == 30

    async def test_admin_can_set_retention(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/archive-retention-days",
            json={"days": 90},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["days"] == 90

        get_resp = await client.get("/api/v1/settings/archive-retention-days")
        assert get_resp.json()["days"] == 90
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["archive_retention_days"] == 90

    async def test_zero_means_indefinite(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/archive-retention-days",
            json={"days": 0},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["days"] == 0

    async def test_negative_rejected(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/archive-retention-days",
            json={"days": -1},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422

    async def test_over_max_rejected(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/archive-retention-days",
            json={"days": 4000},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422

    async def test_member_cannot_set_retention(self, client, db, ext_settings_env):
        member = ext_settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/archive-retention-days",
            json={"days": 90},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


class TestAuditLogRetentionDays:
    async def test_get_default_is_365(self, client, db, ext_settings_env):
        resp = await client.get(
            "/api/v1/settings/audit-log-retention-days",
            headers=auth_headers(ext_settings_env["viewer"]),
        )
        assert resp.status_code == 200
        assert resp.json() == {"days": 365}

    async def test_get_requires_a_session(self, client, db, ext_settings_env):
        resp = await client.get("/api/v1/settings/audit-log-retention-days")
        assert resp.status_code == 401

    async def test_bootstrap_includes_both_retentions(
        self, client, db, ext_settings_env, monkeypatch
    ):
        from app.config import settings as app_config

        monkeypatch.setattr(app_config, "MUTATION_BATCH_RETENTION_DAYS", 7)
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200
        body = resp.json()
        assert body["audit_log_retention_days"] == 365
        assert body["mutation_batch_retention_days"] == 7

    async def test_bootstrap_mutation_batch_retention_is_at_least_a_day(
        self, client, db, ext_settings_env, monkeypatch
    ):
        from app.config import settings as app_config

        monkeypatch.setattr(app_config, "MUTATION_BATCH_RETENTION_DAYS", 0)
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.json()["mutation_batch_retention_days"] == 1

    async def test_admin_can_set_retention(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/audit-log-retention-days",
            json={"days": 90},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json() == {"days": 90}

        get_resp = await client.get(
            "/api/v1/settings/audit-log-retention-days", headers=auth_headers(admin)
        )
        assert get_resp.json()["days"] == 90
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["audit_log_retention_days"] == 90

    async def test_zero_means_forever(self, client, db, ext_settings_env):
        admin = ext_settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/audit-log-retention-days",
            json={"days": 0},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["days"] == 0
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["audit_log_retention_days"] == 0

    async def test_the_maximum_is_accepted(self, client, db, ext_settings_env):
        resp = await client.patch(
            "/api/v1/settings/audit-log-retention-days",
            json={"days": 3650},
            headers=auth_headers(ext_settings_env["admin"]),
        )
        assert resp.status_code == 200

    @pytest.mark.parametrize("days", [-1, 3651])
    async def test_out_of_range_rejected(self, client, db, ext_settings_env, days):
        resp = await client.patch(
            "/api/v1/settings/audit-log-retention-days",
            json={"days": days},
            headers=auth_headers(ext_settings_env["admin"]),
        )
        assert resp.status_code == 422
        assert "between 0 and 3650" in resp.json()["detail"]

    async def test_member_cannot_set_retention(self, client, db, ext_settings_env):
        resp = await client.patch(
            "/api/v1/settings/audit-log-retention-days",
            json={"days": 90},
            headers=auth_headers(ext_settings_env["member"]),
        )
        assert resp.status_code == 403
