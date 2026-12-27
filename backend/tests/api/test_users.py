"""Integration tests for the /users endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

import uuid

import pytest

from app.api.v1.users import _build_invite_email
from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from tests.conftest import (
    LONG_ROLE_KEY,
    auth_headers,
    create_role,
    create_user,
    stored_role,
)


@pytest.mark.parametrize(
    "setup_token, sso_enabled, body, link",
    [
        (
            "t",
            False,
            "Click the button below to set your password and get started. "
            "The link is valid for 7 days.",
            "/auth/set-password?token=t",
        ),
        ("t", True, "Click the button below to sign in.", "/"),
        (
            None,
            False,
            "A password has been set for your account. Click the button below to sign in.",
            "/",
        ),
    ],
    ids=["set-a-password", "single-sign-on", "password-already-set"],
)
def test_what_an_invitation_email_says(setup_token, sso_enabled, body, link):
    assert _build_invite_email(
        app_title="Acme EA", setup_token=setup_token, sso_enabled=sso_enabled
    ) == (
        "You've been invited to Acme EA",
        f"You have been invited to join Acme EA. {body}",
        link,
    )


@pytest.fixture
async def users_env(db):
    """Prerequisite data shared by all user tests."""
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


async def _ops_caller(db):
    """A non-admin caller holding ``admin.users`` through a custom role.

    Needed wherever the target must be the only admin (or the only active
    admin): the ``admin`` caller would itself count as a remaining admin.
    """
    await create_role(
        db,
        key="ops",
        label="Ops",
        permissions={"admin.users": True},
        is_system=False,
    )
    return await create_user(db, email="ops@test.com", role="ops")


async def _deactivate(db, user):
    user.is_active = False
    await db.flush()


async def _stored_user(db, user_id):
    from sqlalchemy import select

    from app.models.user import User

    return (
        await db.execute(
            select(User).where(User.id == user_id).execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()


# -------------------------------------------------------------------
# GET /users  (list)
# -------------------------------------------------------------------


class TestListUsers:
    async def test_list_returns_users(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.get(
            "/api/v1/users",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        emails = [u["email"] for u in resp.json()]
        assert "admin@test.com" in emails
        assert "member@test.com" in emails

    async def test_unauthenticated_returns_401(self, client, db, users_env):
        resp = await client.get("/api/v1/users")
        assert resp.status_code == 401

    async def test_disabled_users_excluded_by_default(self, client, db, users_env):
        """A disabled (is_active=False) user must not appear in the picker
        list — that's what owner / assignee / stakeholder dropdowns hit."""
        admin = users_env["admin"]
        disabled = await create_user(db, email="disabled@test.com", role="member")
        disabled.is_active = False
        await db.flush()

        resp = await client.get("/api/v1/users", headers=auth_headers(admin))
        assert resp.status_code == 200
        emails = [u["email"] for u in resp.json()]
        assert "disabled@test.com" not in emails
        assert "admin@test.com" in emails

    async def test_include_inactive_returns_disabled_users(self, client, db, users_env):
        """The Users admin page passes include_inactive=true so admins can
        still see and re-enable disabled users."""
        admin = users_env["admin"]
        disabled = await create_user(db, email="disabled@test.com", role="member")
        disabled.is_active = False
        await db.flush()

        resp = await client.get(
            "/api/v1/users?include_inactive=true",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        emails = [u["email"] for u in resp.json()]
        assert "disabled@test.com" in emails
        assert "admin@test.com" in emails

    # Fields the lite (non-admin) payload must never expose.
    SENSITIVE_FIELDS = {
        "role",
        "auth_provider",
        "has_password",
        "pending_setup",
        "last_login",
        "created_at",
        "locale",
        "ui_preferences",
        "locked_until",
        "failed_login_attempts",
    }

    async def test_admin_gets_full_payload(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.get("/api/v1/users", headers=auth_headers(admin))
        assert resp.status_code == 200
        row = resp.json()[0]
        # Admin retains the full record (used by the Users admin screen).
        assert self.SENSITIVE_FIELDS.issubset(row.keys())

    @pytest.mark.parametrize("role_key", ["member", "viewer"])
    async def test_non_admin_gets_lite_payload(self, client, db, users_env, role_key):
        """A non-admin picker consumer sees only id/display_name/email/is_active
        — never the PII / attacker-surface metadata."""
        caller = users_env[role_key]
        resp = await client.get("/api/v1/users", headers=auth_headers(caller))
        assert resp.status_code == 200
        rows = resp.json()
        assert rows, "expected at least one user in the list"
        for row in rows:
            assert set(row.keys()) == {"id", "display_name", "email", "is_active"}
            assert not self.SENSITIVE_FIELDS.intersection(row.keys())
        # email stays — pickers display/search by it.
        assert any(r["email"] == "admin@test.com" for r in rows)


# -------------------------------------------------------------------
# GET /users/{id}  (single)
# -------------------------------------------------------------------


class TestGetUser:
    async def test_admin_gets_full_payload(self, client, db, users_env):
        admin, member = users_env["admin"], users_env["member"]
        resp = await client.get(f"/api/v1/users/{member.id}", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert TestListUsers.SENSITIVE_FIELDS.issubset(resp.json().keys())

    async def test_non_admin_reading_other_user_gets_lite_payload(self, client, db, users_env):
        member, admin = users_env["member"], users_env["admin"]
        resp = await client.get(f"/api/v1/users/{admin.id}", headers=auth_headers(member))
        assert resp.status_code == 200
        assert set(resp.json().keys()) == {"id", "display_name", "email", "is_active"}

    async def test_non_admin_reading_self_gets_full_payload(self, client, db, users_env):
        """A user reading their own profile gets the full record (defensive —
        no frontend caller hits this today)."""
        member = users_env["member"]
        resp = await client.get(f"/api/v1/users/{member.id}", headers=auth_headers(member))
        assert resp.status_code == 200
        assert TestListUsers.SENSITIVE_FIELDS.issubset(resp.json().keys())


# -------------------------------------------------------------------
# POST /users  (create)
# -------------------------------------------------------------------


class TestCreateUser:
    async def test_admin_can_create_user(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "newuser@test.com",
                "display_name": "New User",
                "password": "StrongPass1",
                "role": "member",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["email"] == "newuser@test.com"
        assert data["role"] == "member"

    async def test_member_cannot_create_user(self, client, db, users_env):
        member = users_env["member"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "blocked@test.com",
                "display_name": "Blocked",
                "password": "Pass123",
                "role": "viewer",
            },
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_duplicate_email_rejected(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "admin@test.com",
                "display_name": "Dup",
                "password": "Pass123",
                "role": "member",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 409

    async def test_invalid_role_rejected(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "badrole@test.com",
                "display_name": "Bad Role",
                "password": "Pass123",
                "role": "nonexistent_role",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400


# -------------------------------------------------------------------
# POST /users  (delegated invitation via users.invite)
# -------------------------------------------------------------------


class TestInviteUser:
    """The ``users.invite`` permission is the delegated form of ``admin.users``.

    It lets non-admin holders create new users from the stakeholder/owner
    picker, but the backend still gates the role they can assign — only
    ``member`` and ``viewer``. Elevated roles (admin, bpm_admin, custom
    elevated roles) still require ``admin.users``.
    """

    async def test_users_invite_can_create_member(self, client, db, users_env):
        # Build a non-admin role that holds users.invite but not admin.users.
        await create_role(
            db,
            key="inviter",
            label="Inviter",
            permissions={**MEMBER_PERMISSIONS, "users.invite": True},
        )
        inviter = await create_user(db, email="inviter@test.com", role="inviter")
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "invitee@test.com",
                "display_name": "Invitee",
                "password": "Pass1234",
                "role": "member",
            },
            headers=auth_headers(inviter),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["email"] == "invitee@test.com"
        assert resp.json()["role"] == "member"

    async def test_users_invite_blocked_from_elevated_role(self, client, db, users_env):
        await create_role(
            db,
            key="inviter2",
            label="Inviter2",
            permissions={**MEMBER_PERMISSIONS, "users.invite": True},
        )
        inviter = await create_user(db, email="inviter2@test.com", role="inviter2")
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "escalation@test.com",
                "display_name": "Escalation",
                "password": "Pass1234",
                "role": "admin",
            },
            headers=auth_headers(inviter),
        )
        assert resp.status_code == 403
        assert "admin.users" in resp.json()["detail"]

    async def test_admin_can_still_invite_any_role(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "new-admin@test.com",
                "display_name": "New Admin",
                "password": "Pass1234",
                "role": "admin",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert resp.json()["role"] == "admin"

    async def test_viewer_without_invite_permission_still_403(self, client, db, users_env):
        viewer = users_env["viewer"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "blocked2@test.com",
                "display_name": "Blocked2",
                "password": "Pass1234",
                "role": "viewer",
            },
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403


# -------------------------------------------------------------------
# POST /users  (default role when none is given, #1388)
# -------------------------------------------------------------------


class TestCreateUserDefaultRole:
    """A user created without a role lands on the admin-configured default
    role, the one self-registration and SSO provisioning already use."""

    @staticmethod
    def _payload(email, **extra):
        return {"email": email, "display_name": "New", "password": "Pass1234", **extra}

    async def test_omitted_role_gets_the_default_role(self, client, db, users_env):
        await create_role(
            db,
            key="architect",
            label="Architect",
            permissions=MEMBER_PERMISSIONS,
            is_default=True,
        )
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default1@test.com"),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == "architect"

    async def test_null_role_gets_the_default_role(self, client, db, users_env):
        await create_role(db, key="architect", label="Architect", permissions={}, is_default=True)
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default2@test.com", role=None),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == "architect"

    async def test_omitted_role_is_member_when_no_default_is_flagged(self, client, db, users_env):
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default3@test.com"),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == "member"

    async def test_explicit_role_wins_over_the_default(self, client, db, users_env):
        await create_role(db, key="architect", label="Architect", permissions={}, is_default=True)
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default4@test.com", role="viewer"),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == "viewer"

    async def test_invited_user_carries_the_default_role_on_the_invitation(
        self, client, db, users_env
    ):
        from sqlalchemy import select

        from app.models.sso_invitation import SsoInvitation

        await create_role(db, key="architect", label="Architect", permissions={}, is_default=True)
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default5@test.com", send_email=True),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        inv = (
            await db.execute(
                select(SsoInvitation).where(SsoInvitation.email == "default5@test.com")
            )
        ).scalar_one()
        assert inv.role == "architect"

    async def test_unknown_role_is_still_rejected(self, client, db, users_env):
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default6@test.com", role="nope"),
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 400
        assert "nope" in resp.json()["detail"]

    async def _inviter(self, db, email):
        await create_role(
            db,
            key="inviter",
            label="Inviter",
            permissions={**MEMBER_PERMISSIONS, "users.invite": True},
        )
        return await create_user(db, email=email, role="inviter")

    async def test_delegated_inviter_gets_a_custom_default_role(self, client, db, users_env):
        """The stakeholder invite sends no role; a custom default must not 403."""
        await create_role(db, key="architect", label="Architect", permissions={}, is_default=True)
        inviter = await self._inviter(db, "inviter-d1@test.com")
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default7@test.com"),
            headers=auth_headers(inviter),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == "architect"

    async def test_delegated_inviter_still_blocked_from_other_custom_roles(
        self, client, db, users_env
    ):
        await create_role(db, key="architect", label="Architect", permissions={}, is_default=True)
        await create_role(db, key="lead", label="Lead", permissions={})
        inviter = await self._inviter(db, "inviter-d2@test.com")
        resp = await client.post(
            "/api/v1/users",
            json=self._payload("default8@test.com", role="lead"),
            headers=auth_headers(inviter),
        )
        assert resp.status_code == 403
        detail = resp.json()["detail"]
        assert "'lead'" in detail
        assert "['architect', 'member', 'viewer']" in detail


# -------------------------------------------------------------------
# PATCH /users/{id}  (update)
# -------------------------------------------------------------------


class TestUpdateUser:
    async def test_admin_can_update_user(self, client, db, users_env):
        admin = users_env["admin"]
        member = users_env["member"]
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"display_name": "Updated Member"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["display_name"] == "Updated Member"

    async def test_self_update_display_name(self, client, db, users_env):
        member = users_env["member"]
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"display_name": "My New Name"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 200
        assert resp.json()["display_name"] == "My New Name"

    async def test_non_admin_cannot_change_role(self, client, db, users_env):
        member = users_env["member"]
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"role": "admin"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_admin_cannot_demote_self(self, client, db, users_env):
        """Self-demotion is refused even when other admins remain.

        A second admin is essential here: with only one, the pre-existing
        last-admin guard fires first and the test would pass without the
        self-guard existing at all.
        """
        admin = users_env["admin"]
        await create_user(db, email="admin2@test.com", role="admin")
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"role": "viewer"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "your own role" in resp.json()["detail"].lower()

    async def test_admin_cannot_deactivate_self(self, client, db, users_env):
        admin = users_env["admin"]
        await create_user(db, email="admin2@test.com", role="admin")
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"is_active": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "your own account" in resp.json()["detail"].lower()

    async def test_another_admin_can_demote_an_admin(self, client, db, users_env):
        """The guard is self-scoped, not a blanket lock on the admin role."""
        admin = users_env["admin"]
        other_admin = await create_user(db, email="admin2@test.com", role="admin")
        resp = await client.patch(
            f"/api/v1/users/{other_admin.id}",
            json={"role": "viewer"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["role"] == "viewer"

    async def test_self_role_noop_allowed(self, client, db, users_env):
        """Re-sending your own current role changes nothing and is not refused."""
        admin = users_env["admin"]
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"role": "admin"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["role"] == "admin"

    async def test_admin_can_still_update_own_profile(self, client, db, users_env):
        """Regression: the guards must not fire on self-updates that carry
        neither `role` nor `is_active`."""
        admin = users_env["admin"]
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"display_name": "Still Me", "is_active": True},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["display_name"] == "Still Me"

    async def test_non_admin_cannot_deactivate_self(self, client, db, users_env):
        """A member has no business setting `is_active` at all — the existing
        field allow-list refuses it before the self-guard is reached."""
        member = users_env["member"]
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"is_active": False},
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_update_nonexistent_returns_404(self, client, db, users_env):
        admin = users_env["admin"]
        fake_id = str(uuid.uuid4())
        resp = await client.patch(
            f"/api/v1/users/{fake_id}",
            json={"display_name": "Ghost"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404

    async def test_create_user_without_password_allowed_when_sso_disabled(
        self, client, db, users_env
    ):
        """A local account may be created with no password and no invite email.
        It lands as a «Pending Setup» account (password-less) — the user sets
        their password on first login via «Forgot password» on the login page.
        The one-time setup token is stored on the row but never returned by the
        API.
        """
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "no-pass@test.com",
                "display_name": "No Pass",
                "role": "member",
                "send_email": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["has_password"] is False
        assert data["pending_setup"] is True
        # The one-time setup token is never surfaced through the API.
        assert "setup_token" not in data

    async def test_setup_token_never_returned_by_api(self, client, db, users_env):
        """Neither the create response nor the list endpoint exposes the setup
        token, whether or not a password was supplied at creation."""
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "with-pass@test.com",
                "display_name": "With Pass",
                "password": "StrongPass1",
                "role": "member",
                "send_email": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        assert "setup_token" not in resp.json()

        # The list endpoint never exposes the setup token either.
        listing = await client.get("/api/v1/users", headers=auth_headers(admin))
        assert all("setup_token" not in u for u in listing.json())

    async def test_admin_setting_password_keeps_invitation_visible_until_login(
        self, client, db, users_env
    ):
        """Setting a password admin-side is NOT acceptance. The user hasn't
        logged in yet, so the invitation stays on the Pending list (so the
        admin can resend it) — but the legacy email setup link is
        invalidated so it can't overwrite the admin-chosen password (#539).
        """
        from sqlalchemy import select

        from app.models.sso_invitation import SsoInvitation
        from app.models.user import User

        admin = users_env["admin"]

        # Inject the "invited but not yet accepted" state directly so this test
        # focuses purely on the admin-set-password path (independent of how the
        # account was first created).
        invited = User(
            email="admin-set@test.com",
            display_name="Admin-Set",
            password_hash=None,
            role="member",
            password_setup_token="legacy-setup-token-XYZ",
        )
        db.add(invited)
        db.add(SsoInvitation(email="admin-set@test.com", role="member"))
        await db.commit()
        await db.refresh(invited)
        user_id = str(invited.id)

        # Admin sets a password via PATCH /users/{id}.
        resp = await client.patch(
            f"/api/v1/users/{user_id}",
            json={"password": "AdminSetsPass1"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200

        # Setup token cleared (the legacy email link can no longer overwrite
        # the admin-chosen password).
        await db.refresh(invited)
        assert invited.password_setup_token is None
        assert invited.password_hash is not None
        # Admin-side password set does NOT log the user in.
        assert invited.last_login is None

        # The SsoInvitation row IS NOT deleted — admin can still resend.
        result = await db.execute(
            select(SsoInvitation).where(SsoInvitation.email == "admin-set@test.com")
        )
        assert result.scalar_one_or_none() is not None

        # And the list endpoint keeps showing it as pending.
        resp = await client.get("/api/v1/users/invitations", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert any(inv["email"] == "admin-set@test.com" for inv in resp.json())

    async def test_invitation_hidden_once_user_has_logged_in(self, client, db, users_env):
        """An invitation is hidden from the Pending list once the matching
        user has signed in at least once (last_login is set). The User row
        existing alone (admin set up the account but user never logged in)
        is NOT enough to be considered «accepted» (#539).
        """
        from datetime import datetime, timezone

        from app.core.security import hash_password as _hash
        from app.models.sso_invitation import SsoInvitation
        from app.models.user import User

        admin = users_env["admin"]

        # User who has logged in at least once: invitation should be hidden.
        logged_in = User(
            email="logged-in@test.com",
            display_name="Logged In",
            password_hash=_hash("SomePass1234"),
            role="member",
            last_login=datetime.now(timezone.utc),
        )
        db.add(logged_in)
        db.add(SsoInvitation(email="logged-in@test.com", role="member"))

        # User whose password was set by admin but who has never logged in:
        # invitation should be VISIBLE so admin can resend.
        never_logged_in = User(
            email="never-logged-in@test.com",
            display_name="Never Logged In",
            password_hash=_hash("AnotherPass1"),
            role="member",
        )
        db.add(never_logged_in)
        db.add(SsoInvitation(email="never-logged-in@test.com", role="member"))
        await db.commit()

        resp = await client.get("/api/v1/users/invitations", headers=auth_headers(admin))
        assert resp.status_code == 200
        emails = [inv["email"] for inv in resp.json()]
        assert "logged-in@test.com" not in emails
        assert "never-logged-in@test.com" in emails

    async def test_create_user_no_invite_local_mode_skips_invitation(self, client, db, users_env):
        """Bulk-importing a user with «send invites» unchecked must NOT flag
        the account as Invited. In local-mode (SSO disabled) the SsoInvitation
        row serves no purpose other than the «pending invitations» list — and
        the admin explicitly opted out (#584).
        """
        from sqlalchemy import select

        from app.models.sso_invitation import SsoInvitation

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "import-no-invite@test.com",
                "display_name": "Import No Invite",
                "password": "StrongPass1",
                "role": "member",
                "send_email": False,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201

        # No SsoInvitation row.
        inv_q = await db.execute(
            select(SsoInvitation).where(SsoInvitation.email == "import-no-invite@test.com")
        )
        assert inv_q.scalar_one_or_none() is None

        # And the user is not surfaced on the pending list.
        resp = await client.get("/api/v1/users/invitations", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert all(inv["email"] != "import-no-invite@test.com" for inv in resp.json())

    async def test_create_user_with_invite_local_mode_creates_invitation(
        self, client, db, users_env
    ):
        """When the admin explicitly asks to invite (send_email=True), the
        SsoInvitation row IS created so the user stays on the pending list
        until first login — that's what powers «resend invite» (#539)."""
        from sqlalchemy import select

        from app.models.sso_invitation import SsoInvitation

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "import-with-invite@test.com",
                "display_name": "Import With Invite",
                "password": "StrongPass1",
                "role": "member",
                "send_email": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201

        inv_q = await db.execute(
            select(SsoInvitation).where(SsoInvitation.email == "import-with-invite@test.com")
        )
        assert inv_q.scalar_one_or_none() is not None

        resp = await client.get("/api/v1/users/invitations", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert any(inv["email"] == "import-with-invite@test.com" for inv in resp.json())

    async def test_invite_email_failure_does_not_leak_exception_details(
        self, client, db, users_env, monkeypatch
    ):
        """When sending the invitation email raises, the response reports the
        failure generically — exception text (which can carry SMTP hostnames
        or connection details) must only reach the server logs, never the
        API response (CodeQL py/stack-trace-exposure)."""
        import app.services.email_service as email_service

        async def _boom(**kwargs):
            raise RuntimeError("smtp-secret-host boom")

        monkeypatch.setattr(email_service, "send_notification_email", _boom)

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "invite-fail@test.com",
                "display_name": "Invite Fail",
                "password": "StrongPass1",
                "role": "member",
                "send_email": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["email_sent"] is False
        assert body["email_error"]
        assert "boom" not in body["email_error"]
        assert "smtp-secret-host" not in body["email_error"]

    async def test_create_user_sso_enabled_without_invite_skips_invitation(
        self, client, db, users_env
    ):
        """In SSO mode with send_email=False the SsoInvitation row must NOT
        be created either — the admin explicitly opted out of notifying the
        user, so the «Invited» chip must stay off (#584 round 2). The User
        row still carries `auth_provider="sso"` and the chosen role, so the
        SSO callback's «link existing user» branch picks up the right role
        on first sign-in without needing a binding row.
        """
        from sqlalchemy import select

        from app.models.app_settings import AppSettings
        from app.models.sso_invitation import SsoInvitation
        from app.models.user import User

        db.add(
            AppSettings(
                id="default",
                general_settings={"sso": {"enabled": True, "provider": "generic_oidc"}},
            )
        )
        await db.commit()

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "sso-no-invite@test.com",
                "display_name": "SSO No Invite",
                "role": "member",
                "send_email": False,
                # No password — allowed in SSO mode.
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text

        # No SsoInvitation row → no «Invited» chip.
        inv_q = await db.execute(
            select(SsoInvitation).where(SsoInvitation.email == "sso-no-invite@test.com")
        )
        assert inv_q.scalar_one_or_none() is None

        # User row IS there with the chosen role + SSO auth provider, so SSO
        # sign-in will resolve the role from `user.role` directly.
        user_q = await db.execute(select(User).where(User.email == "sso-no-invite@test.com"))
        u = user_q.scalar_one()
        assert u.auth_provider == "sso"
        assert u.role == "member"

        # Not on the pending invitations list.
        resp = await client.get("/api/v1/users/invitations", headers=auth_headers(admin))
        assert resp.status_code == 200
        assert all(inv["email"] != "sso-no-invite@test.com" for inv in resp.json())

    async def test_create_user_sso_enabled_with_invite_creates_invitation(
        self, client, db, users_env
    ):
        """SSO mode + send_email=True still creates the SsoInvitation so the
        resend-invite UX continues to work for genuine SSO invitations."""
        from sqlalchemy import select

        from app.models.app_settings import AppSettings
        from app.models.sso_invitation import SsoInvitation

        db.add(
            AppSettings(
                id="default",
                general_settings={"sso": {"enabled": True, "provider": "generic_oidc"}},
            )
        )
        await db.commit()

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "sso-with-invite@test.com",
                "display_name": "SSO With Invite",
                "role": "member",
                "send_email": True,
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text

        inv_q = await db.execute(
            select(SsoInvitation).where(SsoInvitation.email == "sso-with-invite@test.com")
        )
        assert inv_q.scalar_one_or_none() is not None

    async def test_create_user_explicit_auth_provider_local(self, client, db, users_env):
        """The import flow forwards `auth_provider="local"` for sheet rows
        explicitly tagged as local. The new user lands as a local account even
        in SSO-enabled tenants (#584 follow-up)."""
        from sqlalchemy import select

        from app.models.app_settings import AppSettings
        from app.models.user import User

        # SSO enabled, so the legacy heuristic would have stamped this user
        # as sso (no password) — the explicit field must override it.
        db.add(
            AppSettings(
                id="default",
                general_settings={"sso": {"enabled": True, "provider": "generic_oidc"}},
            )
        )
        await db.commit()

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "local-in-sso-tenant@test.com",
                "display_name": "Local In SSO Tenant",
                "password": "StrongPass1",
                "role": "member",
                "send_email": False,
                "auth_provider": "local",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text

        user_q = await db.execute(select(User).where(User.email == "local-in-sso-tenant@test.com"))
        u = user_q.scalar_one()
        assert u.auth_provider == "local"
        assert u.password_hash is not None

    async def test_create_user_local_no_password_with_invite_issues_setup_token(
        self, client, db, users_env
    ):
        """Local account, no password, send_email=True → the user is created
        with a single-use password_setup_token; the invite email carries the
        /auth/set-password?token=… link so the user picks their own password.
        Passwords are never transported through the import sheet (#584)."""
        from sqlalchemy import select

        from app.models.user import User

        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "local-pending@test.com",
                "display_name": "Local Pending",
                "role": "member",
                "send_email": True,
                "auth_provider": "local",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201, resp.text

        user_q = await db.execute(select(User).where(User.email == "local-pending@test.com"))
        u = user_q.scalar_one()
        assert u.auth_provider == "local"
        assert u.password_hash is None
        assert u.password_setup_token is not None
        assert len(u.password_setup_token) >= 32  # urlsafe(48) → 64 chars

    async def test_create_user_local_no_password_without_invite_allowed(
        self, client, db, users_env
    ):
        """Explicit local account, no password, no invite → allowed. It lands
        as a «Pending Setup» account; the user sets their password on first
        login via «Forgot password» on the login page."""
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "local-orphan@test.com",
                "display_name": "Local Orphan",
                "role": "member",
                "send_email": False,
                "auth_provider": "local",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["has_password"] is False
        assert data["pending_setup"] is True
        assert "setup_token" not in data

    async def test_create_user_explicit_auth_provider_sso_requires_sso_enabled(
        self, client, db, users_env
    ):
        """`auth_provider="sso"` is rejected when SSO is disabled — the user
        would have no way to sign in."""
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "sso-without-sso@test.com",
                "display_name": "SSO Without SSO",
                "role": "member",
                "send_email": False,
                "auth_provider": "sso",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400
        assert "sso" in resp.json()["detail"].lower()

    async def test_create_user_unknown_auth_provider_rejected_by_schema(
        self, client, db, users_env
    ):
        """Pydantic should reject auth_provider values outside the literal set."""
        admin = users_env["admin"]
        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "bad-provider@test.com",
                "display_name": "Bad Provider",
                "password": "Pass1234",
                "role": "member",
                "auth_provider": "ldap",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422

    async def test_demote_deactivated_admin_while_another_admin_is_active(
        self, client, db, users_env
    ):
        """Regression for #1543: a deactivated admin can be demoted while one admin is active."""
        admin = users_env["admin"]
        old = await create_user(db, email="old-admin@test.com", role="admin")
        await _deactivate(db, old)
        resp = await client.patch(
            f"/api/v1/users/{old.id}",
            json={"role": "member"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert (await _stored_user(db, old.id)).role == "member"

    async def test_demote_sole_active_admin_refused(self, client, db, users_env):
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"role": "member"},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot remove the last admin role"
        assert (await _stored_user(db, admin.id)).role == "admin"

    async def test_demote_active_admin_whose_only_fellow_admin_is_deactivated_refused(
        self, client, db, users_env
    ):
        """A deactivated fellow admin does not count as an admin left for an active one."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        other = await create_user(db, email="old-admin@test.com", role="admin")
        await _deactivate(db, other)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"role": "member"},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot remove the last admin role"
        assert (await _stored_user(db, admin.id)).role == "admin"

    async def test_demote_sole_deactivated_admin_row_refused(self, client, db, users_env):
        """The last admin row is kept even when it is deactivated (#1543)."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        await _deactivate(db, admin)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"role": "member"},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot remove the last admin role"
        assert (await _stored_user(db, admin.id)).role == "admin"

    async def test_deactivate_sole_active_admin_refused(self, client, db, users_env):
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"is_active": False},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot deactivate the last active admin"
        assert (await _stored_user(db, admin.id)).is_active is True

    async def test_deactivate_active_admin_whose_only_fellow_admin_is_deactivated_refused(
        self, client, db, users_env
    ):
        """A deactivated fellow admin does not count as an active admin left."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        other = await create_user(db, email="old-admin@test.com", role="admin")
        await _deactivate(db, other)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"is_active": False},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot deactivate the last active admin"
        assert (await _stored_user(db, admin.id)).is_active is True

    async def test_admin_deactivates_another_active_admin(self, client, db, users_env):
        admin = users_env["admin"]
        other = await create_user(db, email="admin2@test.com", role="admin")
        resp = await client.patch(
            f"/api/v1/users/{other.id}",
            json={"is_active": False},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert (await _stored_user(db, other.id)).is_active is False

    async def test_edit_of_sole_deactivated_admin_row_with_is_active_false_allowed(
        self, client, db, users_env
    ):
        """The last-active-admin floor concerns an active account only."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        await _deactivate(db, admin)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"display_name": "Renamed", "is_active": False},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 200
        stored = await _stored_user(db, admin.id)
        assert stored.display_name == "Renamed"
        assert stored.is_active is False

    async def test_rename_sole_active_admin_allowed(self, client, db, users_env):
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"display_name": "Renamed"},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 200
        stored = await _stored_user(db, admin.id)
        assert stored.display_name == "Renamed"
        assert stored.is_active is True

    async def test_keep_sole_active_admin_active_allowed(self, client, db, users_env):
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        resp = await client.patch(
            f"/api/v1/users/{admin.id}",
            json={"is_active": True},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 200
        assert (await _stored_user(db, admin.id)).is_active is True

    async def test_deactivate_non_admin_beside_sole_active_admin(self, client, db, users_env):
        member = users_env["member"]
        ops = await _ops_caller(db)
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"is_active": False},
            headers=auth_headers(ops),
        )
        assert resp.status_code == 200
        assert (await _stored_user(db, member.id)).is_active is False


# -------------------------------------------------------------------
# DELETE /users/{id}  (hard delete — row is removed)
# -------------------------------------------------------------------


class TestDeleteUser:
    async def test_admin_can_delete_user(self, client, db, users_env):
        from sqlalchemy import select

        from app.models.user import User

        admin = users_env["admin"]
        viewer = users_env["viewer"]
        viewer_id = viewer.id
        resp = await client.delete(
            f"/api/v1/users/{viewer_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 204

        # Row must actually be gone — soft-delete used to leave it behind
        # which surfaced as the user reappearing on refresh.
        row = (await db.execute(select(User).where(User.id == viewer_id))).scalar_one_or_none()
        assert row is None

    async def test_cannot_delete_self(self, client, db, users_env):
        admin = users_env["admin"]
        resp = await client.delete(
            f"/api/v1/users/{admin.id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_member_cannot_delete_user(self, client, db, users_env):
        member = users_env["member"]
        viewer = users_env["viewer"]
        resp = await client.delete(
            f"/api/v1/users/{viewer.id}",
            headers=auth_headers(member),
        )
        assert resp.status_code == 403

    async def test_delete_nonexistent_returns_404(self, client, db, users_env):
        admin = users_env["admin"]
        fake_id = str(uuid.uuid4())
        resp = await client.delete(
            f"/api/v1/users/{fake_id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 404

    async def test_delete_deactivated_admin_while_another_admin_is_active(
        self, client, db, users_env
    ):
        """Regression for #1543: a deactivated admin can be deleted while one admin is active."""
        admin = users_env["admin"]
        old = await create_user(db, email="old-admin@test.com", role="admin")
        old_id = old.id
        await _deactivate(db, old)
        resp = await client.delete(f"/api/v1/users/{old_id}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _stored_user(db, old_id) is None

    async def test_delete_sole_active_admin_refused(self, client, db, users_env):
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        resp = await client.delete(f"/api/v1/users/{admin.id}", headers=auth_headers(ops))
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot delete the last active admin"
        assert await _stored_user(db, admin.id) is not None

    async def test_delete_active_admin_whose_only_fellow_admin_is_deactivated_refused(
        self, client, db, users_env
    ):
        """A deactivated fellow admin does not count as an admin left for an active one."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        other = await create_user(db, email="old-admin@test.com", role="admin")
        await _deactivate(db, other)
        resp = await client.delete(f"/api/v1/users/{admin.id}", headers=auth_headers(ops))
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot delete the last active admin"
        assert await _stored_user(db, admin.id) is not None

    async def test_delete_active_admin_beside_another_active_admin(self, client, db, users_env):
        admin = users_env["admin"]
        other = await create_user(db, email="admin2@test.com", role="admin")
        other_id = other.id
        resp = await client.delete(f"/api/v1/users/{other_id}", headers=auth_headers(admin))
        assert resp.status_code == 204
        assert await _stored_user(db, other_id) is None

    async def test_delete_sole_deactivated_admin_row_refused(self, client, db, users_env):
        """The last admin row is kept even when it is deactivated (#1543)."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        await _deactivate(db, admin)
        resp = await client.delete(f"/api/v1/users/{admin.id}", headers=auth_headers(ops))
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Cannot delete the last admin user"
        assert await _stored_user(db, admin.id) is not None

    async def test_delete_deactivated_admin_beside_another_deactivated_admin(
        self, client, db, users_env
    ):
        """With no active admin at all, a deactivated admin row still leaves another row (#1543)."""
        admin = users_env["admin"]
        ops = await _ops_caller(db)
        other = await create_user(db, email="old-admin@test.com", role="admin")
        other_id = other.id
        await _deactivate(db, admin)
        await _deactivate(db, other)
        resp = await client.delete(f"/api/v1/users/{other_id}", headers=auth_headers(ops))
        assert resp.status_code == 204
        assert await _stored_user(db, other_id) is None
        assert await _stored_user(db, admin.id) is not None


# -------------------------------------------------------------------
# PATCH /users/me/ui-preferences
# -------------------------------------------------------------------


class TestUiPreferences:
    @pytest.mark.parametrize("tab", ["overview", "workspace", "admin"])
    async def test_accepts_each_valid_dashboard_tab(self, client, db, users_env, tab):
        admin = users_env["admin"]
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": tab},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["dashboard_default_tab"] == tab

    async def test_null_clears_pinned_tab(self, client, db, users_env):
        admin = users_env["admin"]
        await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": "admin"},
            headers=auth_headers(admin),
        )
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": None},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert "dashboard_default_tab" not in resp.json()

    async def test_accepts_a_custom_dashboard_key(self, client, db, users_env):
        # Since dashboards became editable the pin holds any dashboard key.
        admin = users_env["admin"]
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": "sales-board-a1b2c3"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["dashboard_default_tab"] == "sales-board-a1b2c3"

    @pytest.mark.parametrize("tab", ["Not a key!", "x" * 61, ""])
    async def test_rejects_a_value_that_is_not_a_dashboard_key(self, client, db, users_env, tab):
        admin = users_env["admin"]
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": tab},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 422

    async def test_persists_diagram_libraries(self, client, db, users_env):
        admin = users_env["admin"]
        libs = ["general", "uml", "archimate3"]
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"diagram_libraries": libs},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json()["diagram_libraries"] == libs
        # Survives a fresh read
        resp = await client.get(
            "/api/v1/users/me/ui-preferences",
            headers=auth_headers(admin),
        )
        assert resp.json()["diagram_libraries"] == libs

    async def test_diagram_libraries_merge_preserves_tab(self, client, db, users_env):
        admin = users_env["admin"]
        await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"dashboard_default_tab": "workspace"},
            headers=auth_headers(admin),
        )
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"diagram_libraries": ["general", "azure"]},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["diagram_libraries"] == ["general", "azure"]
        assert body["dashboard_default_tab"] == "workspace"

    async def test_null_clears_diagram_libraries(self, client, db, users_env):
        admin = users_env["admin"]
        await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"diagram_libraries": ["general", "uml"]},
            headers=auth_headers(admin),
        )
        resp = await client.patch(
            "/api/v1/users/me/ui-preferences",
            json={"diagram_libraries": None},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert "diagram_libraries" not in resp.json()


# -------------------------------------------------------------------
# Sign-in lockout: visible to admins, and liftable
# -------------------------------------------------------------------


async def _lock(db, user, *, attempts=5, minutes=15):
    from datetime import datetime, timedelta, timezone

    user.failed_login_attempts = attempts
    user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    await db.flush()
    return user.locked_until


async def test_admin_payload_exposes_lockout_state(client, db, users_env):
    locked_until = await _lock(db, users_env["member"])
    resp = await client.get(
        f"/api/v1/users/{users_env['member'].id}", headers=auth_headers(users_env["admin"])
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["failed_login_attempts"] == 5
    assert body["locked_until"] == locked_until.isoformat()

    # The lite payload other users see carries neither.
    resp = await client.get(
        f"/api/v1/users/{users_env['admin'].id}", headers=auth_headers(users_env["member"])
    )
    assert "locked_until" not in resp.json()
    assert "failed_login_attempts" not in resp.json()


async def test_unlock_clears_lockout_and_records(client, db, users_env):
    from sqlalchemy import select

    from app.models.audit_log import AuditLogEntry
    from app.models.user import User

    member = users_env["member"]
    member_id, admin_id = member.id, users_env["admin"].id
    locked_until = await _lock(db, member, attempts=7)
    headers = auth_headers(users_env["admin"])

    resp = await client.post(f"/api/v1/users/{member_id}/unlock", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["locked_until"] is None
    assert body["failed_login_attempts"] == 0

    # Read back what the route committed, not what it merely flushed.
    await db.rollback()
    stored = (await db.execute(select(User).where(User.id == member_id))).scalar_one()
    assert stored.failed_login_attempts == 0
    assert stored.locked_until is None
    [row] = (
        (
            await db.execute(
                select(AuditLogEntry).where(AuditLogEntry.action == "admin.user.unlocked")
            )
        )
        .scalars()
        .all()
    )
    assert (row.category, row.outcome) == ("admin", "success")
    assert row.actor_user_id == admin_id
    assert row.subject_email == "member@test.com"
    assert (row.target_type, row.target_id, row.target_label) == (
        "user",
        str(member_id),
        "member@test.com",
    )
    assert row.details == {
        "changes": {
            "failed_login_attempts": {"old": 7, "new": 0},
            "locked_until": {"old": locked_until.isoformat(), "new": None},
        }
    }


async def test_unlock_requires_admin_users(client, db, users_env):
    await _lock(db, users_env["viewer"])
    resp = await client.post(
        f"/api/v1/users/{users_env['viewer'].id}/unlock",
        headers=auth_headers(users_env["member"]),
    )
    assert resp.status_code == 403
    assert users_env["viewer"].failed_login_attempts == 5


@pytest.mark.parametrize("user_id", ["00000000-0000-4000-8000-000000000000", "not-a-uuid"])
async def test_unlock_unknown_user_is_404(client, db, users_env, user_id):
    resp = await client.post(
        f"/api/v1/users/{user_id}/unlock", headers=auth_headers(users_env["admin"])
    )
    assert resp.status_code == 404


# -------------------------------------------------------------------
# A role key of the full 50 characters ``POST /roles`` accepts (#1330)
# -------------------------------------------------------------------


class TestLongRoleKey:
    """``users.role`` and ``sso_invitations.role`` were ``VARCHAR(20)`` while a
    role key may be 50 characters, so a longer role could be created and then
    never assigned: every write 500'd with "value too long"."""

    @pytest.fixture
    async def long_role(self, db, users_env):
        return await create_role(
            db,
            key=LONG_ROLE_KEY,
            label="Regional Application Owner",
            permissions=MEMBER_PERMISSIONS,
            is_system=False,
        )

    async def test_create_user_with_a_50_character_role(self, client, db, users_env, long_role):
        from app.models.user import User

        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "regional@test.com",
                "display_name": "Regional Owner",
                "password": "StrongPass1",
                "role": LONG_ROLE_KEY,
            },
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["role"] == LONG_ROLE_KEY
        assert await stored_role(db, User, "regional@test.com") == LONG_ROLE_KEY

    async def test_change_a_user_to_a_50_character_role(self, client, db, users_env, long_role):
        from app.models.user import User

        member = users_env["member"]
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"role": LONG_ROLE_KEY},
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["role"] == LONG_ROLE_KEY
        assert await stored_role(db, User, "member@test.com") == LONG_ROLE_KEY

    async def test_sso_invitation_carries_a_50_character_role(
        self, client, db, users_env, long_role
    ):
        from app.models.app_settings import AppSettings
        from app.models.sso_invitation import SsoInvitation
        from app.models.user import User

        db.add(
            AppSettings(
                id="default",
                general_settings={"sso": {"enabled": True, "provider": "generic_oidc"}},
            )
        )
        await db.commit()

        resp = await client.post(
            "/api/v1/users",
            json={
                "email": "sso-regional@test.com",
                "display_name": "SSO Regional",
                "role": LONG_ROLE_KEY,
                "send_email": True,
            },
            headers=auth_headers(users_env["admin"]),
        )
        assert resp.status_code == 201, resp.text
        assert await stored_role(db, SsoInvitation, "sso-regional@test.com") == LONG_ROLE_KEY
        assert await stored_role(db, User, "sso-regional@test.com") == LONG_ROLE_KEY
