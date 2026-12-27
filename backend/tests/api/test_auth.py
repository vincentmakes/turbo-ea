"""Integration tests for the /auth endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.security import create_access_token
from app.models.user import User
from tests.conftest import LONG_ROLE_KEY, auth_headers, create_role, create_user, stored_role
from tests.mcp_switch_helpers import switch_mcp

# ---------------------------------------------------------------------------
# POST /auth/register
# ---------------------------------------------------------------------------


class TestRegister:
    async def test_first_user_gets_admin_role(self, client, db):
        """The very first user to register gets the admin role."""
        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "first@test.com",
                "display_name": "First User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert data["token_type"] == "bearer"

    async def test_second_user_gets_member_role(self, client, db):
        """Subsequent users get the default member role."""
        # First user already exists
        await create_user(db, email="admin@test.com", role="admin")

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "second@test.com",
                "display_name": "Second User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200

    async def test_second_user_respects_configured_default_role(self, client, db):
        """A non-first registration gets the admin-configured default role (#798)."""
        from sqlalchemy import select

        from app.models.role import Role
        from app.models.user import User

        await create_user(db, email="admin@test.com", role="admin")
        # Admin marks "viewer" (not member) as the workspace default.
        db.add(
            Role(
                key="viewer",
                label="Viewer",
                permissions={},
                is_system=False,
                is_default=True,
                color="#757575",
            )
        )
        await db.flush()

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "second@test.com",
                "display_name": "Second User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200

        created = (
            await db.execute(select(User).where(User.email == "second@test.com"))
        ).scalar_one()
        assert created.role == "viewer"

    async def test_second_user_gets_a_50_character_default_role(self, client, db):
        """A default role whose key is the full 50 characters is assignable (#1330)."""
        from app.models.user import User

        await create_user(db, email="admin@test.com", role="admin")
        await create_role(
            db,
            key=LONG_ROLE_KEY,
            label="Regional Application Owner",
            permissions={},
            is_system=False,
            is_default=True,
        )

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "regional@test.com",
                "display_name": "Regional User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200, response.text
        assert await stored_role(db, User, "regional@test.com") == LONG_ROLE_KEY

    async def test_second_user_falls_back_to_member_without_default(self, client, db):
        """With no role flagged default, a non-first registration falls back to member."""
        from sqlalchemy import select

        from app.models.user import User

        await create_user(db, email="admin@test.com", role="admin")

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "second@test.com",
                "display_name": "Second User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200

        created = (
            await db.execute(select(User).where(User.email == "second@test.com"))
        ).scalar_one()
        assert created.role == "member"

    async def test_first_user_ignores_default_role(self, client, db):
        """The very first user is always admin, regardless of the default flag."""
        from sqlalchemy import select

        from app.models.role import Role
        from app.models.user import User

        db.add(
            Role(
                key="viewer",
                label="Viewer",
                permissions={},
                is_system=False,
                is_default=True,
                color="#757575",
            )
        )
        await db.flush()

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "first@test.com",
                "display_name": "First User",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 200

        created = (
            await db.execute(select(User).where(User.email == "first@test.com"))
        ).scalar_one()
        assert created.role == "admin"

    async def test_duplicate_email_rejected(self, client, db):
        await create_user(db, email="existing@test.com")

        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "existing@test.com",
                "display_name": "Duplicate",
                "password": "ValidPassword1",
            },
        )
        assert response.status_code == 400
        assert "already registered" in response.json()["detail"].lower()

    async def test_weak_password_rejected(self, client, db):
        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "weak@test.com",
                "display_name": "Weak Password",
                "password": "short",
            },
        )
        assert response.status_code == 422  # Pydantic validation error


# ---------------------------------------------------------------------------
# _default_role_key helper (shared by /register and the SSO callback)
# ---------------------------------------------------------------------------


class TestDefaultRoleKey:
    async def test_returns_flagged_default_role(self, db):
        from app.api.v1.auth import _default_role_key
        from app.models.role import Role

        db.add(
            Role(
                key="viewer",
                label="Viewer",
                permissions={},
                is_system=False,
                is_default=True,
                color="#757575",
            )
        )
        await db.flush()

        assert await _default_role_key(db) == "viewer"

    async def test_falls_back_to_member(self, db):
        from app.api.v1.auth import _default_role_key

        assert await _default_role_key(db) == "member"

    async def test_ignores_archived_default_role(self, db):
        from app.api.v1.auth import _default_role_key
        from app.models.role import Role

        db.add(
            Role(
                key="viewer",
                label="Viewer",
                permissions={},
                is_system=False,
                is_default=True,
                is_archived=True,
                color="#757575",
            )
        )
        await db.flush()

        assert await _default_role_key(db) == "member"


# ---------------------------------------------------------------------------
# POST /auth/login
# ---------------------------------------------------------------------------


class TestLogin:
    async def test_successful_login(self, client, db):
        await create_user(db, email="user@test.com", password="ValidPassword1")

        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "user@test.com", "password": "ValidPassword1"},
        )
        assert response.status_code == 200
        assert "access_token" in response.json()

    async def test_wrong_password(self, client, db):
        await create_user(db, email="user@test.com", password="ValidPassword1")

        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "user@test.com", "password": "WrongPassword1"},
        )
        assert response.status_code == 401

    async def test_nonexistent_user(self, client, db):
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@test.com", "password": "AnyPassword1"},
        )
        assert response.status_code == 401

    async def test_inactive_user_rejected(self, client, db):
        user = await create_user(db, email="inactive@test.com", password="ValidPassword1")
        user.is_active = False
        await db.flush()

        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "inactive@test.com", "password": "ValidPassword1"},
        )
        assert response.status_code == 403

    async def test_account_lockout_after_failed_attempts(self, client, db):
        await create_user(db, email="lockme@test.com", password="ValidPassword1")

        # Fail 5 times to trigger lockout
        for _ in range(5):
            await client.post(
                "/api/v1/auth/login",
                json={"email": "lockme@test.com", "password": "WrongPassword!"},
            )

        # 6th attempt — even with correct password — should be locked
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "lockme@test.com", "password": "ValidPassword1"},
        )
        assert response.status_code == 423

    async def test_sso_user_cannot_password_login(self, client, db):
        from app.models.user import User

        user = User(
            email="sso@test.com",
            display_name="SSO User",
            password_hash=None,
            role="member",
            is_active=True,
            auth_provider="sso",
            sso_subject_id="sso-123",
        )
        db.add(user)
        await db.flush()

        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "sso@test.com", "password": "AnyPassword1"},
        )
        assert response.status_code == 403
        assert "sso" in response.json()["detail"].lower()


# ---------------------------------------------------------------------------
# GET /auth/me
# ---------------------------------------------------------------------------


class TestMe:
    async def test_returns_current_user(self, client, db):
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="admin@test.com", role="admin")

        response = await client.get(
            "/api/v1/auth/me",
            headers=auth_headers(user),
        )
        assert response.status_code == 200
        data = response.json()
        assert data["email"] == "admin@test.com"
        assert data["role"] == "admin"

    async def test_unauthenticated_returns_401(self, client, db):
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 401

    async def test_invalid_token_returns_401(self, client, db):
        response = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer invalid-token"},
        )
        assert response.status_code == 401


async def _stored_last_login(db, user) -> datetime | None:
    """``users.last_login`` as the database holds it, not the in-memory object."""
    return await db.scalar(select(User.last_login).where(User.id == user.id))


class TestMeMovesLastLogin:
    """``GET /auth/me`` counts as using the session (#1537)."""

    async def test_never_set_is_set(self, client, db):
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="new@test.com", role="admin")
        assert await _stored_last_login(db, user) is None
        before = datetime.now(timezone.utc)

        response = await client.get("/api/v1/auth/me", headers=auth_headers(user))

        assert response.status_code == 200
        assert response.json()["email"] == "new@test.com"
        stored = await _stored_last_login(db, user)
        assert stored is not None
        assert stored >= before

    async def test_an_mcp_connection_token_leaves_it_alone(self, client, db):
        from app.services import mcp_session_service

        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="mcp@test.com", role="admin")
        stale = datetime.now(timezone.utc) - timedelta(days=3)
        user.last_login = stale
        await switch_mcp(db, True)
        connection, _ = await mcp_session_service.create(
            db, user.id, client_name="Claude", scope="mcp:read"
        )
        token = create_access_token(user.id, user.role, mcp_session_id=connection.id)

        response = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})

        assert response.status_code == 200
        assert response.json()["email"] == "mcp@test.com"
        assert await _stored_last_login(db, user) == stale
        # The same person's own session does move it.
        assert (await client.get("/api/v1/auth/me", headers=auth_headers(user))).status_code == 200
        assert await _stored_last_login(db, user) > stale


# ---------------------------------------------------------------------------
# POST /auth/refresh
# ---------------------------------------------------------------------------


class TestRefreshToken:
    async def test_refresh_returns_new_token(self, client, db):
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="admin@test.com", role="admin")

        response = await client.post(
            "/api/v1/auth/refresh",
            headers=auth_headers(user),
        )
        assert response.status_code == 200
        assert "access_token" in response.json()

    async def test_refresh_moves_a_stale_last_login_forward(self, client, db):
        """Regression for #1537: a session kept alive by refresh is in use."""
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="stays@test.com", role="admin")
        stale = datetime.now(timezone.utc) - timedelta(days=3)
        user.last_login = stale
        await db.flush()
        before = datetime.now(timezone.utc)

        response = await client.post("/api/v1/auth/refresh", headers=auth_headers(user))

        assert response.status_code == 200
        stored = await _stored_last_login(db, user)
        assert stored is not None
        assert stored >= before

    async def test_refresh_leaves_a_recent_last_login_alone(self, client, db):
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="recent@test.com", role="admin")
        recent = datetime.now(timezone.utc) - timedelta(minutes=1)
        user.last_login = recent
        await db.flush()

        response = await client.post("/api/v1/auth/refresh", headers=auth_headers(user))

        assert response.status_code == 200
        assert await _stored_last_login(db, user) == recent

    async def test_an_inactive_user_is_refused_and_last_login_stays(self, client, db):
        await create_role(db, key="admin", permissions={"*": True})
        user = await create_user(db, email="gone@test.com", role="admin")
        stale = datetime.now(timezone.utc) - timedelta(days=3)
        user.last_login = stale
        user.is_active = False
        await db.flush()

        response = await client.post("/api/v1/auth/refresh", headers=auth_headers(user))

        assert response.status_code == 401
        assert await _stored_last_login(db, user) == stale
