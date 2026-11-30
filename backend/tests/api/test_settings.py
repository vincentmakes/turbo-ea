"""Integration tests for the /settings endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

from unittest.mock import AsyncMock

import httpx
import pytest

from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from tests.conftest import (
    auth_headers,
    create_role,
    create_user,
)


@pytest.fixture
async def settings_env(db):
    """Prerequisite data shared by all settings tests."""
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
# GET /settings/currency + PATCH /settings/currency
# -------------------------------------------------------------------


class TestCurrencySettings:
    async def test_get_default_currency(self, client, db, settings_env):
        """Currency endpoint is public (no auth required)."""
        resp = await client.get("/api/v1/settings/currency")
        assert resp.status_code == 200
        assert resp.json()["currency"] == "USD"

    async def test_admin_can_set_currency(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/currency",
            json={"currency": "EUR"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        # Verify the change persisted
        get_resp = await client.get("/api/v1/settings/currency")
        assert get_resp.json()["currency"] == "EUR"

    async def test_member_cannot_set_currency(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/currency",
            json={"currency": "GBP"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_set_currency(self, client, db, settings_env):
        viewer = settings_env["viewer"]
        resp = await client.patch(
            "/api/v1/settings/currency",
            json={"currency": "JPY"},
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/date-format + PATCH /settings/date-format
# -------------------------------------------------------------------


class TestDateFormatSettings:
    async def test_get_default_date_format(self, client, db, settings_env):
        """Date format endpoint is public (no auth required)."""
        resp = await client.get("/api/v1/settings/date-format")
        assert resp.status_code == 200
        assert resp.json()["date_format"] == "DD MMM YYYY"

    async def test_admin_can_set_date_format(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/date-format",
            json={"date_format": "DD/MM/YYYY"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/date-format")
        assert get_resp.json()["date_format"] == "DD/MM/YYYY"

    async def test_invalid_date_format_rejected(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/date-format",
            json={"date_format": "totally-bogus"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_member_cannot_set_date_format(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/date-format",
            json={"date_format": "YYYY-MM-DD"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_set_date_format(self, client, db, settings_env):
        viewer = settings_env["viewer"]
        resp = await client.patch(
            "/api/v1/settings/date-format",
            json={"date_format": "DD/MM/YYYY"},
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/bpm-enabled + PATCH /settings/bpm-enabled
# -------------------------------------------------------------------


class TestBpmEnabledSettings:
    async def test_get_default_bpm_enabled(self, client, db, settings_env):
        """BPM enabled endpoint is public."""
        resp = await client.get("/api/v1/settings/bpm-enabled")
        assert resp.status_code == 200
        # Default is True
        assert resp.json()["enabled"] is True

    async def test_admin_can_toggle_bpm(self, client, db, settings_env):
        admin = settings_env["admin"]

        # Disable BPM
        resp = await client.patch(
            "/api/v1/settings/bpm-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/bpm-enabled")
        assert get_resp.json()["enabled"] is False

        # Re-enable BPM
        resp2 = await client.patch(
            "/api/v1/settings/bpm-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/bpm-enabled")
        assert get_resp2.json()["enabled"] is True

    async def test_member_cannot_toggle_bpm(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/bpm-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/grc-enabled + PATCH /settings/grc-enabled
# -------------------------------------------------------------------


class TestGrcEnabledSettings:
    async def test_get_default_grc_enabled(self, client, db, settings_env):
        """GRC enabled endpoint is public and defaults to True."""
        resp = await client.get("/api/v1/settings/grc-enabled")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is True

    async def test_admin_can_toggle_grc(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/grc-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/grc-enabled")
        assert get_resp.json()["enabled"] is False

        resp2 = await client.patch(
            "/api/v1/settings/grc-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/grc-enabled")
        assert get_resp2.json()["enabled"] is True

    async def test_member_cannot_toggle_grc(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/grc-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/sponsor-button-enabled + PATCH /settings/sponsor-button-enabled
# -------------------------------------------------------------------


class TestSponsorButtonEnabledSettings:
    async def test_get_default_sponsor_button_enabled(self, client, db, settings_env):
        """Sponsor button endpoint is public and defaults to True."""
        resp = await client.get("/api/v1/settings/sponsor-button-enabled")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is True

    async def test_admin_can_toggle_sponsor_button(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/sponsor-button-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/sponsor-button-enabled")
        assert get_resp.json()["enabled"] is False

        # bootstrap reflects the admin edit
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["sponsor_button_enabled"] is False

        resp2 = await client.patch(
            "/api/v1/settings/sponsor-button-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/sponsor-button-enabled")
        assert get_resp2.json()["enabled"] is True

    async def test_member_cannot_toggle_sponsor_button(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/sponsor-button-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/gamification-enabled + PATCH /settings/gamification-enabled
# -------------------------------------------------------------------


class TestGamificationEnabledSettings:
    async def test_gamification_defaults_to_disabled_in_bootstrap(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200
        assert resp.json()["gamification_enabled"] is False

    async def test_get_gamification_enabled_defaults_to_false(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.get(
            "/api/v1/settings/gamification-enabled", headers=auth_headers(member)
        )
        assert resp.status_code == 200
        assert resp.json() == {"enabled": False}

    async def test_get_gamification_enabled_requires_auth(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/gamification-enabled")
        assert resp.status_code == 401

    async def test_admin_can_toggle_gamification(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/gamification-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get(
            "/api/v1/settings/gamification-enabled", headers=auth_headers(admin)
        )
        assert get_resp.json()["enabled"] is True
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["gamification_enabled"] is True

        resp2 = await client.patch(
            "/api/v1/settings/gamification-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get(
            "/api/v1/settings/gamification-enabled", headers=auth_headers(admin)
        )
        assert get_resp2.json()["enabled"] is False
        boot2 = await client.get("/api/v1/settings/bootstrap")
        assert boot2.json()["gamification_enabled"] is False

    async def test_member_cannot_toggle_gamification(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/gamification-enabled",
            json={"enabled": True},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

        admin = settings_env["admin"]
        get_resp = await client.get(
            "/api/v1/settings/gamification-enabled", headers=auth_headers(admin)
        )
        assert get_resp.json()["enabled"] is False

    async def test_gamification_payload_must_be_a_boolean(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/gamification-enabled",
            json={"enabled": "sometimes"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422


# -------------------------------------------------------------------
# GET /settings/diagram-notation + PATCH /settings/diagram-notation
# -------------------------------------------------------------------


class TestDiagramNotationSettings:
    async def test_defaults_to_standard_in_bootstrap_and_get(self, client, db, settings_env):
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.status_code == 200
        assert boot.json()["diagram_notation"] == "standard"
        resp = await client.get(
            "/api/v1/settings/diagram-notation", headers=auth_headers(settings_env["member"])
        )
        assert resp.status_code == 200
        assert resp.json() == {"notation": "standard"}

    async def test_get_requires_auth(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/diagram-notation")
        assert resp.status_code == 401

    async def test_admin_sets_it_and_other_settings_survive(self, client, db, settings_env):
        admin = settings_env["admin"]
        await client.patch(
            "/api/v1/settings/gamification-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        resp = await client.patch(
            "/api/v1/settings/diagram-notation",
            json={"notation": "archimate"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}
        got = await client.get("/api/v1/settings/diagram-notation", headers=auth_headers(admin))
        assert got.json() == {"notation": "archimate"}
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["diagram_notation"] == "archimate"
        # The key-scoped write left the neighbouring key alone.
        assert boot.json()["gamification_enabled"] is True

        back = await client.patch(
            "/api/v1/settings/diagram-notation",
            json={"notation": "standard"},
            headers=auth_headers(admin),
        )
        assert back.status_code == 200
        got = await client.get("/api/v1/settings/diagram-notation", headers=auth_headers(admin))
        assert got.json() == {"notation": "standard"}

    async def test_change_is_audited(self, client, db, settings_env):
        from sqlalchemy import select

        from app.models.audit_log import AuditLogEntry

        admin = settings_env["admin"]
        await client.patch(
            "/api/v1/settings/diagram-notation",
            json={"notation": "archimate"},
            headers=auth_headers(admin),
        )
        rows = (
            (
                await db.execute(
                    select(AuditLogEntry).where(AuditLogEntry.action == "admin.settings.updated")
                )
            )
            .scalars()
            .all()
        )
        [row] = [r for r in rows if r.target_id == "diagram-notation"]
        assert row.details == {
            "changes": {"diagram_notation": {"old": "standard", "new": "archimate"}}
        }

    async def test_member_cannot_set_it(self, client, db, settings_env):
        resp = await client.patch(
            "/api/v1/settings/diagram-notation",
            json={"notation": "archimate"},
            headers=auth_headers(settings_env["member"]),
        )
        assert resp.status_code == 403
        got = await client.get(
            "/api/v1/settings/diagram-notation", headers=auth_headers(settings_env["admin"])
        )
        assert got.json() == {"notation": "standard"}

    async def test_an_unknown_notation_is_422(self, client, db, settings_env):
        admin = settings_env["admin"]
        for value in ("archimate4", "", None, 1):
            resp = await client.patch(
                "/api/v1/settings/diagram-notation",
                json={"notation": value},
                headers=auth_headers(admin),
            )
            assert resp.status_code == 422, value
        got = await client.get("/api/v1/settings/diagram-notation", headers=auth_headers(admin))
        assert got.json() == {"notation": "standard"}


# -------------------------------------------------------------------
# PATCH /settings/update-check-enabled
# -------------------------------------------------------------------


class TestUpdateCheckEnabledSettings:
    async def test_update_check_defaults_to_enabled(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert resp.json()["update_check_enabled"] is True

    async def test_admin_can_toggle_update_check(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/update-check-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert get_resp.json()["update_check_enabled"] is False

        resp2 = await client.patch(
            "/api/v1/settings/update-check-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert get_resp2.json()["update_check_enabled"] is True

    async def test_member_cannot_toggle_update_check(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/update-check-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_extension_notices_default_to_enabled(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert resp.json()["extension_notices_enabled"] is True

    async def test_admin_can_toggle_extension_notices(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/extension-notices-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert get_resp.json()["extension_notices_enabled"] is False

        resp2 = await client.patch(
            "/api/v1/settings/extension-notices-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert get_resp2.json()["extension_notices_enabled"] is True

    async def test_member_cannot_toggle_extension_notices(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/extension-notices-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_update_status_serves_the_cached_release_notes(self, client, db, settings_env):
        from app.services.update_check import ReleaseInfo, record_result

        await record_result(
            db,
            release=ReleaseInfo(
                version="99.0.0",
                url="https://github.com/vincentmakes/turbo-ea/releases/tag/v99.0.0",
                notes="### Added\n- Something new",
            ),
            error=None,
        )
        await db.commit()

        resp = await client.get(
            "/api/v1/settings/update-status", headers=auth_headers(settings_env["admin"])
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["latest_version"] == "99.0.0"
        assert body["release_notes"] == "### Added\n- Something new"
        assert body["update_available"] is True
        assert body["checked_at"]

    async def test_update_status_is_empty_before_the_first_check(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/update-status", headers=auth_headers(settings_env["admin"])
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["latest_version"] is None
        assert body["release_notes"] == ""
        assert body["update_available"] is False

    async def test_member_cannot_read_update_status(self, client, db, settings_env):
        """Same gate as the notification: a non-admin learns nothing here."""
        resp = await client.get(
            "/api/v1/settings/update-status", headers=auth_headers(settings_env["member"])
        )
        assert resp.status_code == 403

    async def test_store_status_serves_the_cached_probe_result(self, client, db, settings_env):
        """The Store tab's window onto an otherwise entirely silent daily job."""
        from app.services.extension_store_check import record_result

        await record_result(
            db,
            items=[{"key": "a", "name": "Acme", "version": "1.0.0"}],
            error=None,
        )
        await db.commit()

        resp = await client.get(
            "/api/v1/settings/extension-store-status", headers=auth_headers(settings_env["admin"])
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["seeded"] is True
        assert body["known_count"] == 1
        assert body["error"] is None
        assert body["checked_at"]
        assert body["enabled"] is True

    async def test_store_status_is_empty_before_the_first_check(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/extension-store-status", headers=auth_headers(settings_env["admin"])
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["checked_at"] is None
        assert body["seeded"] is False
        assert body["known_count"] == 0

    async def test_store_status_surfaces_a_failing_fetch(self, client, db, settings_env):
        """Without this, "no notification arrived" and "the fetch has been
        refused for a fortnight" look identical from the admin UI."""
        from app.services.extension_store_check import record_result

        await record_result(db, items=None, error="Store refused the request (HTTP 403)")
        await db.commit()

        resp = await client.get(
            "/api/v1/settings/extension-store-status", headers=auth_headers(settings_env["admin"])
        )
        assert resp.json()["error"] == "Store refused the request (HTTP 403)"

    async def test_member_cannot_read_store_status(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/extension-store-status", headers=auth_headers(settings_env["member"])
        )
        assert resp.status_code == 403

    async def test_manual_store_check_makes_no_request_when_notices_are_off(
        self, client, db, settings_env
    ):
        """Off means off — the toggle governs the outbound traffic, not just
        the bell, so the on-demand path must honour it too."""
        from app.services.extensions import store_catalog

        admin = settings_env["admin"]
        await client.patch(
            "/api/v1/settings/extension-notices-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )

        called = False

        async def _never(_base_url):
            nonlocal called
            called = True
            return [], None

        original = store_catalog.fetch_store_catalog_safe
        store_catalog.fetch_store_catalog_safe = _never
        try:
            resp = await client.post(
                "/api/v1/settings/extension-store-check", headers=auth_headers(admin)
            )
        finally:
            store_catalog.fetch_store_catalog_safe = original

        assert resp.status_code == 200
        assert resp.json()["disabled"] is True
        assert called is False

    async def test_manual_store_check_reports_what_it_found(self, client, db, settings_env):
        from app.services.extensions import store_catalog

        async def _catalogue(_base_url):
            return [{"key": "a", "name": "Acme", "version": "1.0.0"}], None

        original = store_catalog.fetch_store_catalog_safe
        store_catalog.fetch_store_catalog_safe = _catalogue
        try:
            resp = await client.post(
                "/api/v1/settings/extension-store-check",
                headers=auth_headers(settings_env["admin"]),
            )
        finally:
            store_catalog.fetch_store_catalog_safe = original

        assert resp.status_code == 200
        body = resp.json()
        # The very first successful fetch seeds silently, by design.
        assert body["new"] == 0
        assert body["updates"] == 0
        assert body["error"] is None
        assert body["checked_at"]

    async def test_member_cannot_trigger_a_store_check(self, client, db, settings_env):
        resp = await client.post(
            "/api/v1/settings/extension-store-check", headers=auth_headers(settings_env["member"])
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/whats-new + PATCH /settings/announce-upgrades-enabled
# -------------------------------------------------------------------


class TestWhatsNewSettings:
    async def test_any_authenticated_user_can_read_whats_new(self, client, db, settings_env):
        """Deliberately *not* admin-gated, unlike /update-status: every user is
        notified when the app is updated, so every user must be able to read
        what changed."""
        for who in ("admin", "member", "viewer"):
            resp = await client.get(
                "/api/v1/settings/whats-new", headers=auth_headers(settings_env[who])
            )
            assert resp.status_code == 200, who
            body = resp.json()
            assert body["version"]
            assert "notes" in body

    async def test_whats_new_requires_authentication(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/whats-new")
        assert resp.status_code == 401

    async def test_announcements_default_to_enabled(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/bootstrap", headers=auth_headers(settings_env["admin"])
        )
        assert resp.json()["announce_upgrades_enabled"] is True

    async def test_admin_can_toggle_announcements(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/announce-upgrades-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200

        boot = await client.get("/api/v1/settings/bootstrap", headers=auth_headers(admin))
        assert boot.json()["announce_upgrades_enabled"] is False

    async def test_member_cannot_toggle_announcements(self, client, db, settings_env):
        resp = await client.patch(
            "/api/v1/settings/announce-upgrades-enabled",
            json={"enabled": False},
            headers=auth_headers(settings_env["member"]),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/release-notes
# -------------------------------------------------------------------


class TestReleaseNotesSettings:
    """Notes for one *named* version, which is what a notification announced.

    /whats-new answers "the most recent upgrade" — correct for the newest
    notification and wrong for every older one still in the bell.
    """

    async def test_any_authenticated_user_can_read_changelog_notes(self, client, db, settings_env):
        """Same posture as /whats-new — everyone is told about an upgrade."""
        for who in ("admin", "member", "viewer"):
            resp = await client.get(
                "/api/v1/settings/release-notes?version=2.60.0",
                headers=auth_headers(settings_env[who]),
            )
            assert resp.status_code == 200, who
            body = resp.json()
            assert body["version"] == "2.60.0"
            assert body["source"] == "changelog"
            # The bundled changelog really does describe 2.60.0.
            assert "2.60.0" in body["notes"]

    async def test_an_old_version_does_not_return_the_newest_notes(self, client, db, settings_env):
        """The regression: clicking a stale notice showed the latest release."""
        resp = await client.get(
            "/api/v1/settings/release-notes?version=2.60.0&from_version=2.59.0",
            headers=auth_headers(settings_env["member"]),
        )
        assert resp.status_code == 200
        notes = resp.json()["notes"]
        assert "## 2.60.0" in notes
        assert "## 2.61.1" not in notes

    async def test_without_a_version_it_falls_back_to_the_latest_span(
        self, client, db, settings_env
    ):
        resp = await client.get(
            "/api/v1/settings/release-notes", headers=auth_headers(settings_env["member"])
        )
        assert resp.status_code == 200
        assert resp.json()["version"]

    async def test_a_member_is_not_served_the_cached_github_body(self, client, db, settings_env):
        """The cache is admin-only on /update-status; it stays so here."""
        from app.services.update_check import ReleaseInfo, record_result

        await record_result(
            db,
            release=ReleaseInfo(
                version="99.0.0",
                url="https://github.com/vincentmakes/turbo-ea/releases/tag/v99.0.0",
                notes="### Added\n- Something unreleased",
            ),
            error=None,
        )
        await db.commit()

        member = await client.get(
            "/api/v1/settings/release-notes?version=99.0.0",
            headers=auth_headers(settings_env["member"]),
        )
        assert member.status_code == 200
        assert member.json()["notes"] == ""
        assert member.json()["source"] == "none"

        admin = await client.get(
            "/api/v1/settings/release-notes?version=99.0.0",
            headers=auth_headers(settings_env["admin"]),
        )
        assert admin.status_code == 200
        assert "Something unreleased" in admin.json()["notes"]
        assert admin.json()["source"] == "github"
        assert admin.json()["is_installed"] is False

    async def test_an_unknown_version_yields_an_empty_state(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/release-notes?version=0.0.1",
            headers=auth_headers(settings_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["notes"] == ""
        assert resp.json()["source"] == "none"

    @pytest.mark.parametrize("bad", ["banana", "2.61.0;DROP", "../../etc/passwd", ""])
    async def test_a_malformed_version_is_rejected(self, client, db, settings_env, bad):
        resp = await client.get(
            f"/api/v1/settings/release-notes?version={bad}",
            headers=auth_headers(settings_env["admin"]),
        )
        assert resp.status_code == 422

    async def test_release_notes_require_authentication(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/release-notes?version=2.60.0")
        assert resp.status_code == 401


# -------------------------------------------------------------------
# GET /settings/file-uploads-enabled + PATCH /settings/file-uploads-enabled
# -------------------------------------------------------------------


class TestFileUploadsEnabledSettings:
    async def test_get_default_file_uploads_enabled(self, client, db, settings_env):
        """File uploads endpoint is public and defaults to True."""
        resp = await client.get("/api/v1/settings/file-uploads-enabled")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is True

    async def test_admin_can_toggle_file_uploads(self, client, db, settings_env):
        admin = settings_env["admin"]

        resp = await client.patch(
            "/api/v1/settings/file-uploads-enabled",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/file-uploads-enabled")
        assert get_resp.json()["enabled"] is False

        # Bootstrap mirrors the change.
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.json()["file_uploads_enabled"] is False

        resp2 = await client.patch(
            "/api/v1/settings/file-uploads-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200

        get_resp2 = await client.get("/api/v1/settings/file-uploads-enabled")
        assert get_resp2.json()["enabled"] is True

    async def test_member_cannot_toggle_file_uploads(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/file-uploads-enabled",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/registration + PATCH /settings/registration
# -------------------------------------------------------------------


class TestRegistrationSettings:
    async def test_get_default_registration(self, client, db, settings_env):
        """Registration endpoint is public."""
        resp = await client.get("/api/v1/settings/registration")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is True

    async def test_admin_can_disable_registration(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/registration",
            json={"enabled": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        get_resp = await client.get("/api/v1/settings/registration")
        assert get_resp.json()["enabled"] is False

    async def test_member_cannot_change_registration(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/registration",
            json={"enabled": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/email (admin-only)
# -------------------------------------------------------------------


class TestEmailSettings:
    async def test_admin_can_get_email_settings(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.get(
            "/api/v1/settings/email",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert "smtp_host" in data
        assert "smtp_port" in data

    async def test_member_cannot_get_email_settings(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.get(
            "/api/v1/settings/email",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_admin_can_update_email_settings(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/email",
            json={
                "smtp_host": "smtp.example.com",
                "smtp_port": 465,
                "smtp_user": "user@example.com",
                "smtp_password": "",
                "smtp_from": "noreply@example.com",
                "smtp_tls": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

        # Verify stored
        get_resp = await client.get(
            "/api/v1/settings/email",
            headers=auth_headers(admin),
        )
        data = get_resp.json()
        assert data["smtp_host"] == "smtp.example.com"
        assert data["smtp_port"] == 465


# -------------------------------------------------------------------
# GET /settings/bootstrap
# -------------------------------------------------------------------


class TestBootstrapSettings:
    """One round-trip equivalent of the small per-setting GETs."""

    async def test_bootstrap_returns_defaults_on_fresh_db(self, client, db, settings_env):
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200
        data = resp.json()
        assert data["currency"] == "USD"
        assert data["date_format"] == "DD MMM YYYY"
        assert data["app_title"] == "Turbo EA"
        assert data["navbar_bg"] == "#1a1a2e"
        assert data["navbar_fg"] == "#ffffff"
        assert data["bpm_enabled"] is True
        assert data["ppm_enabled"] is False
        assert data["turbolens_enabled"] is True
        assert data["grc_enabled"] is True
        assert data["sponsor_button_enabled"] is True
        assert data["gamification_enabled"] is False
        assert data["file_uploads_enabled"] is True
        assert "en" in data["enabled_locales"]
        assert data["fiscal_year_start"] == 1
        assert data["bpm_row_order"] == ["management", "core", "support"]
        assert data["show_principles_tab"] is True
        # Login-branding fields default to blank / hidden=false.
        assert data["login_tagline"] == ""
        assert data["login_tagline_hidden"] is False
        assert data["login_help_text"] == ""
        assert data["login_help_link"] == ""
        # smtp_configured reflects whatever the test env has set.
        assert isinstance(data["smtp_configured"], bool)

    async def test_bootstrap_reflects_admin_edits(self, client, db, settings_env):
        admin = settings_env["admin"]
        # Tweak two unrelated settings via their per-endpoint PATCH paths
        await client.patch(
            "/api/v1/settings/currency",
            json={"currency": "EUR"},
            headers=auth_headers(admin),
        )
        await client.patch(
            "/api/v1/settings/ppm-enabled",
            json={"enabled": True},
            headers=auth_headers(admin),
        )

        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200
        data = resp.json()
        assert data["currency"] == "EUR"
        assert data["ppm_enabled"] is True
        # Untouched fields keep their defaults
        assert data["bpm_enabled"] is True

    async def test_bootstrap_is_public(self, client, db, settings_env):
        """Used during boot, before the user has a token — must not require auth."""
        resp = await client.get("/api/v1/settings/bootstrap")
        assert resp.status_code == 200


# -------------------------------------------------------------------
# GET /settings/navbar-style + PATCH /settings/navbar-style
# -------------------------------------------------------------------


class TestNavbarStyleSettings:
    async def test_get_default_navbar_style(self, client, db, settings_env):
        """Navbar style endpoint is public (no auth required)."""
        resp = await client.get("/api/v1/settings/navbar-style")
        assert resp.status_code == 200
        data = resp.json()
        assert data["navbar_bg"] == "#1a1a2e"
        assert data["navbar_fg"] == "#ffffff"

    async def test_admin_can_set_navbar_style(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/navbar-style",
            json={"navbar_bg": "#1B5E20", "navbar_fg": "#FFFFFF"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        # Response echoes the saved (lowercased) values
        data = resp.json()
        assert data["navbar_bg"] == "#1b5e20"
        assert data["navbar_fg"] == "#ffffff"

        # Persisted and visible via GET + bootstrap
        get_resp = await client.get("/api/v1/settings/navbar-style")
        assert get_resp.json()["navbar_bg"] == "#1b5e20"
        boot_resp = await client.get("/api/v1/settings/bootstrap")
        assert boot_resp.json()["navbar_bg"] == "#1b5e20"
        assert boot_resp.json()["navbar_fg"] == "#ffffff"

    @pytest.mark.parametrize(
        "bad_value",
        ["red", "#12345", "#1234567", "#12345g", "", "1a1a2e"],
    )
    async def test_invalid_hex_rejected(self, client, db, settings_env, bad_value):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/navbar-style",
            json={"navbar_bg": bad_value, "navbar_fg": "#ffffff"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422

    async def test_member_cannot_set_navbar_style(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/navbar-style",
            json={"navbar_bg": "#212121", "navbar_fg": "#ffffff"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_set_navbar_style(self, client, db, settings_env):
        viewer = settings_env["viewer"]
        resp = await client.patch(
            "/api/v1/settings/navbar-style",
            json={"navbar_bg": "#212121", "navbar_fg": "#ffffff"},
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET/PATCH /settings/login-branding
# -------------------------------------------------------------------


class TestLoginBrandingSettings:
    async def test_get_requires_admin(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/login-branding",
            headers=auth_headers(settings_env["member"]),
        )
        assert resp.status_code == 403

    async def test_get_defaults(self, client, db, settings_env):
        resp = await client.get(
            "/api/v1/settings/login-branding",
            headers=auth_headers(settings_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {
            "login_tagline": "",
            "login_tagline_hidden": False,
            "login_help_text": "",
            "login_help_link": "",
        }

    async def test_patch_updates_and_bootstrap_reflects(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/login-branding",
            json={
                "login_tagline": "  Our EA Platform  ",
                "login_tagline_hidden": False,
                "login_help_text": "Need help? Contact IT.",
                "login_help_link": "support@example.com",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        # Whitespace trimmed.
        assert data["login_tagline"] == "Our EA Platform"
        assert data["login_help_text"] == "Need help? Contact IT."
        assert data["login_help_link"] == "support@example.com"
        assert data["login_tagline_hidden"] is False

        # Bootstrap echoes the values.
        boot = await client.get("/api/v1/settings/bootstrap")
        assert boot.status_code == 200
        b = boot.json()
        assert b["login_tagline"] == "Our EA Platform"
        assert b["login_help_text"] == "Need help? Contact IT."
        assert b["login_help_link"] == "support@example.com"
        assert b["login_tagline_hidden"] is False

    async def test_patch_hide_tagline(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/login-branding",
            json={
                "login_tagline": "",
                "login_tagline_hidden": True,
                "login_help_text": "",
                "login_help_link": "",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["login_tagline_hidden"] is True

    async def test_patch_requires_admin(self, client, db, settings_env):
        resp = await client.patch(
            "/api/v1/settings/login-branding",
            json={
                "login_tagline": "Nope",
                "login_tagline_hidden": False,
                "login_help_text": "",
                "login_help_link": "",
            },
            headers=auth_headers(settings_env["viewer"]),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# GET /settings/ai + PATCH /settings/ai — Azure Hosted OpenAI
# -------------------------------------------------------------------


class TestAISettingsAzure:
    async def test_admin_can_save_azure_openai_settings(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": True,
                "provider_type": "azure_openai",
                "provider_url": "https://my-resource.openai.azure.com",
                "api_key": "azure-test-key",
                "model": "my-gpt4o-deployment",
                "api_version": "2025-01-01",
                "enabled_types": ["Application"],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    async def test_azure_settings_persisted_and_returned(self, client, db, settings_env):
        admin = settings_env["admin"]
        await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": True,
                "provider_type": "azure_openai",
                "provider_url": "https://my-resource.openai.azure.com",
                "api_key": "azure-test-key",
                "model": "my-gpt4o-deployment",
                "api_version": "2024-05-01-preview",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )

        get_resp = await client.get("/api/v1/settings/ai", headers=auth_headers(admin))
        assert get_resp.status_code == 200
        data = get_resp.json()
        assert data["provider_type"] == "azure_openai"
        assert data["provider_url"] == "https://my-resource.openai.azure.com"
        assert data["model"] == "my-gpt4o-deployment"
        assert data["api_version"] == "2024-05-01-preview"
        # API key is masked after saving
        assert data["api_key"] == "••••••••"

    async def test_azure_requires_provider_url(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": True,
                "provider_type": "azure_openai",
                "provider_url": "",
                "api_key": "azure-test-key",
                "model": "my-gpt4o-deployment",
                "api_version": "2025-01-01",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_azure_openai_is_valid_provider_type(self, client, db, settings_env):
        """azure_openai must be accepted; other unknown types must be rejected."""
        admin = settings_env["admin"]

        # Valid
        resp = await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": False,
                "provider_type": "azure_openai",
                "provider_url": "https://my-resource.openai.azure.com",
                "api_key": "",
                "model": "",
                "api_version": "2025-01-01",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200

        # Invalid
        resp2 = await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": False,
                "provider_type": "unknown_provider",
                "provider_url": "https://example.com",
                "api_key": "",
                "model": "",
                "api_version": "",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 400

    async def test_api_version_not_stored_for_non_azure(self, client, db, settings_env):
        """api_version should be empty string when provider is not azure_openai."""
        admin = settings_env["admin"]
        await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": False,
                "provider_type": "openai",
                "provider_url": "https://api.openai.com",
                "api_key": "sk-test",
                "model": "gpt-4o-mini",
                "api_version": "2025-01-01",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(admin),
        )

        get_resp = await client.get("/api/v1/settings/ai", headers=auth_headers(admin))
        data = get_resp.json()
        assert data["provider_type"] == "openai"
        # api_version is cleared for non-Azure providers
        assert data["api_version"] == ""

    async def test_member_cannot_save_azure_settings(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json={
                "enabled": True,
                "provider_type": "azure_openai",
                "provider_url": "https://my-resource.openai.azure.com",
                "api_key": "azure-test-key",
                "model": "my-gpt4o-deployment",
                "api_version": "2025-01-01",
                "enabled_types": [],
                "portfolio_insights_enabled": False,
            },
            headers=auth_headers(member),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# POST /settings/ai/test — an OpenAI-compatible provider (#1372)
# -------------------------------------------------------------------


class TestAIConnectionTestOpenAICompatible:
    """The connection test calls the model the way a suggestion does."""

    PAYLOAD = {
        "enabled": True,
        "provider_type": "openai",
        "provider_url": "https://bionic.test",
        "api_key": "key",
        "model": "google/gemma-4-e4b",
        "enabled_types": [],
        "portfolio_insights_enabled": False,
    }

    @staticmethod
    def _provider(monkeypatch, chat_responses):
        """A provider that lists the configured model and answers the chat
        requests with ``chat_responses``, in order."""
        from app.services import ai_service

        request = httpx.Request("POST", "https://bionic.test/v1/chat/completions")
        llm = AsyncMock()
        llm.get = AsyncMock(
            return_value=httpx.Response(
                200, json={"data": [{"id": "google/gemma-4-e4b"}]}, request=request
            )
        )
        llm.post = AsyncMock(
            side_effect=[
                httpx.Response(code, json=body, request=request) for code, body in chat_responses
            ]
        )
        monkeypatch.setattr(ai_service, "_get_llm_client", AsyncMock(return_value=llm))
        return llm

    async def test_a_refused_json_mode_passes_and_is_reported(
        self, client, db, settings_env, monkeypatch
    ):
        admin = settings_env["admin"]
        await client.patch("/api/v1/settings/ai", json=self.PAYLOAD, headers=auth_headers(admin))
        llm = self._provider(
            monkeypatch,
            [
                (400, {"error": "'response_format.type' must be 'json_schema' or 'text'"}),
                (200, {"choices": [{"message": {"content": '{"ok": true}'}}]}),
            ],
        )

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))

        assert resp.status_code == 200
        assert resp.json() == {
            "ok": True,
            "available_models": ["google/gemma-4-e4b"],
            "model_found": True,
            "adjusted": ["response_format"],
        }
        assert llm.post.await_count == 2
        assert llm.post.call_args.kwargs["headers"]["Authorization"] == "Bearer key"

    async def test_a_refusal_a_retry_cannot_fix_is_a_502_with_the_reason(
        self, client, db, settings_env, monkeypatch
    ):
        admin = settings_env["admin"]
        await client.patch("/api/v1/settings/ai", json=self.PAYLOAD, headers=auth_headers(admin))
        llm = self._provider(monkeypatch, [(400, {"error": "The model has crashed"})])

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))

        assert resp.status_code == 502
        assert resp.json()["detail"] == (
            "Model 'google/gemma-4-e4b' refused the test request (400): The model has crashed"
        )
        assert llm.post.await_count == 1

    async def test_a_member_may_not_run_it(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(member))
        assert resp.status_code == 403


# -------------------------------------------------------------------
# POST /settings/ai/test — Azure Hosted OpenAI (#1386)
# -------------------------------------------------------------------


class TestAIConnectionTestAzure:
    """The connection test accepts the endpoint the Azure portal shows."""

    # The reporter's settings: the v1 endpoint, and the model's version
    # entered as the API version.
    PAYLOAD = {
        "enabled": True,
        "provider_type": "azure_openai",
        "provider_url": "https://my-resource.openai.azure.com/openai/v1/",
        "api_key": "azure-key",
        "model": "gpt-5",
        "api_version": "2025-08-07",
        "enabled_types": [],
        "portfolio_insights_enabled": False,
    }

    @staticmethod
    def _azure(monkeypatch, status, body):
        from app.services import ai_service

        llm = AsyncMock()
        llm.post = AsyncMock(
            return_value=httpx.Response(
                status, json=body, request=httpx.Request("POST", "https://azure.test")
            )
        )
        monkeypatch.setattr(ai_service, "_get_llm_client", AsyncMock(return_value=llm))
        return llm

    async def test_the_v1_endpoint_passes(self, client, db, settings_env, monkeypatch):
        admin = settings_env["admin"]
        await client.patch("/api/v1/settings/ai", json=self.PAYLOAD, headers=auth_headers(admin))
        llm = self._azure(monkeypatch, 200, {"choices": [{"message": {"content": "{}"}}]})

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))

        assert resp.status_code == 200
        assert resp.json() == {
            "ok": True,
            "available_models": [],
            "model_found": True,
            "adjusted": [],
        }
        args, kwargs = llm.post.call_args
        assert args == ("https://my-resource.openai.azure.com/openai/v1/chat/completions",)
        assert "params" not in kwargs
        assert kwargs["json"]["model"] == "gpt-5"
        assert kwargs["headers"]["api-key"] == "azure-key"

    async def test_a_404_on_the_resource_endpoint_says_what_to_check(
        self, client, db, settings_env, monkeypatch
    ):
        admin = settings_env["admin"]
        payload = {**self.PAYLOAD, "provider_url": "https://my-resource.openai.azure.com"}
        await client.patch("/api/v1/settings/ai", json=payload, headers=auth_headers(admin))
        llm = self._azure(
            monkeypatch, 404, {"error": {"code": "404", "message": "Resource not found"}}
        )

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))

        assert resp.status_code == 502
        assert resp.json()["detail"] == (
            "Azure OpenAI answered 404 for /openai/deployments/gpt-5/chat/completions: "
            "check the Provider URL (the resource endpoint, such as "
            "https://your-resource.openai.azure.com) and the API version '2025-08-07', "
            "which must be an Azure OpenAI API version, not the version of the model. "
            "An endpoint ending in /openai/v1/ needs no API version"
        )
        assert llm.post.call_args.kwargs["params"] == {"api-version": "2025-08-07"}

    async def test_an_unknown_deployment_is_still_named(
        self, client, db, settings_env, monkeypatch
    ):
        admin = settings_env["admin"]
        await client.patch("/api/v1/settings/ai", json=self.PAYLOAD, headers=auth_headers(admin))
        self._azure(monkeypatch, 404, {"error": {"code": "DeploymentNotFound", "message": "x"}})

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))

        assert resp.status_code == 502
        assert resp.json()["detail"] == "Azure OpenAI deployment 'gpt-5' not found"


# -------------------------------------------------------------------
# PATCH /settings/ai + POST /settings/ai/test — Amazon Bedrock (#1120)
# -------------------------------------------------------------------


class TestAISettingsBedrock:
    """Bedrock keeps the AWS region in providerUrl and needs no API key."""

    @staticmethod
    def _payload(**overrides):
        body = {
            "enabled": True,
            "provider_type": "bedrock",
            "provider_url": "eu-central-1",
            "api_key": "",
            "model": "eu.anthropic.claude-sonnet-4-20250514-v1:0",
            "enabled_types": ["Application"],
            "portfolio_insights_enabled": False,
        }
        body.update(overrides)
        return body

    async def test_saves_without_an_api_key(self, client, db, settings_env):
        """The IAM role of the container is the default credential source."""
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai", json=self._payload(), headers=auth_headers(admin)
        )
        assert resp.status_code == 200

        got = await client.get("/api/v1/settings/ai", headers=auth_headers(admin))
        data = got.json()
        assert data["provider_type"] == "bedrock"
        assert data["provider_url"] == "eu-central-1"
        assert data["api_key"] == ""
        assert data["model"] == "eu.anthropic.claude-sonnet-4-20250514-v1:0"
        # api_version belongs to Azure only
        assert data["api_version"] == ""

    async def test_region_is_required(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json=self._payload(provider_url=""),
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "region" in resp.json()["detail"].lower()

    async def test_a_url_is_not_a_region(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json=self._payload(provider_url="https://bedrock.eu-central-1.amazonaws.com"),
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_malformed_credentials_are_refused(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json=self._payload(api_key="sk-not-an-aws-key-pair"),
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "ACCESS_KEY_ID" in resp.json()["detail"]

    async def test_explicit_credentials_are_stored_encrypted(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai",
            json=self._payload(api_key="AKIAEXAMPLE:secret"),
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200

        got = await client.get("/api/v1/settings/ai", headers=auth_headers(admin))
        assert got.json()["api_key"] == "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"

    async def test_bedrock_is_a_valid_provider_type(self, client, db, settings_env):
        admin = settings_env["admin"]
        resp = await client.patch(
            "/api/v1/settings/ai", json=self._payload(), headers=auth_headers(admin)
        )
        assert resp.status_code == 200

    async def test_member_cannot_save_bedrock_settings(self, client, db, settings_env):
        member = settings_env["member"]
        resp = await client.patch(
            "/api/v1/settings/ai", json=self._payload(), headers=auth_headers(member)
        )
        assert resp.status_code == 403

    async def test_connection_test_does_not_demand_an_api_key(
        self, client, db, settings_env, monkeypatch
    ):
        """Unlike the other commercial providers, Bedrock may have no key at all."""
        from app.services import ai_service

        admin = settings_env["admin"]
        await client.patch("/api/v1/settings/ai", json=self._payload(), headers=auth_headers(admin))

        seen = {}

        async def fake_check(**kwargs):
            seen.update(kwargs)
            return {
                "ok": True,
                "available_models": ["eu.anthropic.claude-sonnet-4"],
                "model_found": True,
            }

        monkeypatch.setattr(ai_service, "check_provider_connection", fake_check)

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert resp.json()["model_found"] is True
        assert seen["provider_type"] == "bedrock"
        assert seen["api_key"] == ""
        assert seen["provider_url"] == "eu-central-1"

    async def test_connection_test_without_a_region_is_rejected(
        self, client, db, settings_env, monkeypatch
    ):
        from app.services import ai_service

        admin = settings_env["admin"]
        # Save a valid config first, then blank the region directly — the PATCH
        # guard would refuse it, so this covers a row written before the guard.
        await client.patch("/api/v1/settings/ai", json=self._payload(), headers=auth_headers(admin))
        from sqlalchemy import select

        from app.models.app_settings import AppSettings

        row = (await db.execute(select(AppSettings))).scalar_one()
        general = dict(row.general_settings or {})
        general["ai"] = {**general["ai"], "providerUrl": ""}
        row.general_settings = general
        await db.commit()

        async def fail(**kwargs):
            raise AssertionError("must not reach the provider without a region")

        monkeypatch.setattr(ai_service, "check_provider_connection", fail)

        resp = await client.post("/api/v1/settings/ai/test", headers=auth_headers(admin))
        assert resp.status_code == 400
        assert "region" in resp.json()["detail"].lower()


# ---------------------------------------------------------------
# Branding blobs must not ride along on every settings read
# ---------------------------------------------------------------


class TestBrandingBlobsAreDeferred:
    """`custom_logo` / `custom_favicon` are up to 5 MB each and sit on the same
    singleton row as every scalar setting.

    With ~40 `select(AppSettings)` call sites — one per settings endpoint —
    loading them eagerly meant reading a currency code pulled both binaries out
    of Postgres, and the Admin → Settings General tab did that 15 times over.
    They are deferred; only the serving endpoints and the workspace exporter
    ask for the bytes.
    """

    def test_columns_are_deferred_on_the_mapper(self):
        from sqlalchemy import inspect as sa_inspect

        from app.models.app_settings import AppSettings

        mapper = sa_inspect(AppSettings)
        assert mapper.attrs["custom_logo"].deferred is True
        assert mapper.attrs["custom_favicon"].deferred is True
        # The mime columns stay eager — they are tiny and read on every boot.
        assert mapper.attrs["custom_logo_mime"].deferred is False
        assert mapper.attrs["custom_favicon_mime"].deferred is False

    def test_info_endpoints_do_not_materialise_the_blob(self):
        """They need a yes/no, so the presence check belongs in SQL."""
        import inspect as py_inspect

        from app.api.v1 import settings as settings_module

        for func in (settings_module.get_logo_info, settings_module.get_favicon_info):
            src = py_inspect.getsource(func)
            assert "is_not(None)" in src, f"{func.__name__} should test presence in SQL"
            assert "select(AppSettings)" not in src, (
                f"{func.__name__} must not load the ORM row — that fetches the blob "
                "only to call bool() on it."
            )

    def test_serving_endpoints_select_columns_directly(self):
        import inspect as py_inspect

        from app.api.v1 import settings as settings_module

        logo_src = py_inspect.getsource(settings_module.get_logo)
        favicon_src = py_inspect.getsource(settings_module.get_favicon)
        assert "select(AppSettings.custom_logo" in logo_src
        assert "select(AppSettings.custom_favicon" in favicon_src

    def test_workspace_exporter_undefers_them(self):
        """The bundle ships the branding as assets, so it does want the bytes."""
        import inspect as py_inspect

        from app.services.workspace_io import exporter

        src = py_inspect.getsource(exporter.build_bundle)
        assert "undefer(AppSettings.custom_logo)" in src
        assert "undefer(AppSettings.custom_favicon)" in src
