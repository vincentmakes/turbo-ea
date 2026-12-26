"""What ends a signed-in session before its token expires.

A password or sign-in method change and a deactivation refuse every token
issued before them, the AI tools' connections included, and a session cannot be
renewed past ``SESSION_MAX_AGE_DAYS``. The request that makes the change leaves
the person who made it signed in.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException, Response
from sqlalchemy import select
from starlette.requests import Request

from app.api.deps import user_for_claims
from app.api.v1 import auth
from app.config import settings
from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.core.security import create_access_token, decode_access_token
from app.models.mcp_session import McpSession
from app.services import mcp_session_service
from tests.conftest import auth_headers, create_role, create_user
from tests.mcp_switch_helpers import switch_mcp

ME = "/api/v1/auth/me"
REFRESH = "/api/v1/auth/refresh"
NEW_PASSWORD = "Another1Pass"


@pytest.fixture
async def people(db):
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    await db.commit()
    return admin, member


async def _status(client, headers) -> int:
    """What the token answers, with no cookie of an earlier request in the way."""
    client.cookies.clear()
    return (await client.get(ME, headers=headers)).status_code


class TestWhatEndsASession:
    async def test_an_administrator_sets_the_password(self, client, db, people):
        admin, member = people
        old, mine = auth_headers(member), auth_headers(admin)
        resp = await client.patch(
            f"/api/v1/users/{member.id}", json={"password": NEW_PASSWORD}, headers=mine
        )
        assert resp.status_code == 200
        # The administrator's own session is not the one that ended.
        assert "set-cookie" not in resp.headers
        assert await _status(client, mine) == 200
        client.cookies.clear()
        refused = await client.get(ME, headers=old)
        assert refused.status_code == 401
        assert refused.json()["detail"] == "Session ended. Sign in again."
        assert (await client.post(REFRESH, headers=old)).status_code == 401
        assert await _status(client, auth_headers(member)) == 200

    async def test_changing_the_own_password_keeps_this_browser_signed_in(self, client, people):
        _admin, member = people
        old = auth_headers(member)
        resp = await client.patch(
            f"/api/v1/users/{member.id}", json={"password": NEW_PASSWORD}, headers=old
        )
        assert resp.status_code == 200
        # The fresh cookie works although it was issued within the same second.
        assert (await client.get(ME)).status_code == 200
        assert await _status(client, old) == 401

    @pytest.mark.parametrize("provider", ["sso", "local"])
    async def test_the_sign_in_method_changes(self, client, db, people, provider):
        admin, member = people
        member.auth_provider = "local" if provider == "sso" else "sso"
        await db.commit()
        old = auth_headers(member)
        body = {"auth_provider": provider}
        url = f"/api/v1/users/{member.id}"
        assert (await client.patch(url, json=body, headers=auth_headers(admin))).status_code == 200
        assert await _status(client, old) == 401
        # Sending the method the account already has ends nothing.
        fresh = auth_headers(member)
        assert (await client.patch(url, json=body, headers=auth_headers(admin))).status_code == 200
        assert await _status(client, fresh) == 200

    async def test_another_change_ends_nothing(self, client, db, people):
        admin, member = people
        old = auth_headers(member)
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"display_name": "New Name", "is_active": True, "role": "viewer"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert await _status(client, old) == 200
        await db.refresh(member)
        assert member.sessions_valid_after is None

    @pytest.mark.parametrize("bulk", [False, True])
    async def test_a_deactivated_account_enabled_again(self, client, db, people, bulk):
        admin, member = people
        old, mine = auth_headers(member), auth_headers(admin)
        for active in (False, True):
            if bulk:
                resp = await client.patch(
                    "/api/v1/users/bulk",
                    json={"ids": [str(member.id)], "updates": {"is_active": active}},
                    headers=mine,
                )
            else:
                resp = await client.patch(
                    f"/api/v1/users/{member.id}", json={"is_active": active}, headers=mine
                )
            assert resp.status_code == 200
            assert await _status(client, old) == 401
        assert await _status(client, auth_headers(member)) == 200

    async def test_a_password_reset(self, client, db, people):
        _admin, member = people
        old = auth_headers(member)
        member.password_reset_token = "reset-1"
        member.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        await db.commit()
        resp = await client.post(
            "/api/v1/auth/reset-password", json={"token": "reset-1", "password": NEW_PASSWORD}
        )
        assert resp.status_code == 200
        assert await _status(client, old) == 401

    async def test_an_ai_tools_connection_ends_too(self, client, db, people):
        _admin, member = people
        ended, refresh_token = await mcp_session_service.create(
            db, member.id, client_name="Tool", scope="mcp:read"
        )
        other, _token = await mcp_session_service.create(
            db, people[0].id, client_name="Tool", scope="mcp:read"
        )
        gone, _token = await mcp_session_service.create(
            db, member.id, client_name="Tool", scope="mcp:read"
        )
        mcp_session_service.revoke(gone, mcp_session_service.REASON_BY_USER)
        await db.commit()
        resp = await client.patch(
            f"/api/v1/users/{member.id}",
            json={"password": NEW_PASSWORD},
            headers=auth_headers(member),
        )
        assert resp.status_code == 200
        db.expire_all()
        rows = {row.id: row for row in (await db.execute(select(McpSession))).scalars()}
        await db.refresh(member)
        assert rows[ended.id].revoked_reason == "sessions_ended"
        assert rows[ended.id].revoked_at == member.sessions_valid_after
        assert rows[gone.id].revoked_reason == "revoked_by_user"
        assert rows[other.id].revoked_at is None
        result = await mcp_session_service.rotate(db, refresh_token)
        assert result.status == mcp_session_service.INVALID

    async def test_an_ai_tools_token_from_before_is_refused(self, db, people):
        _admin, member = people
        await switch_mcp(db, True)
        connection, _token = await mcp_session_service.create(
            db, member.id, client_name="Tool", scope="mcp:read"
        )
        claims = decode_access_token(
            create_access_token(member.id, member.role, mcp_session_id=connection.id)
        )
        assert (await user_for_claims(db, claims)).id == member.id
        member.sessions_valid_after = datetime.now(timezone.utc)
        await db.flush()
        with pytest.raises(HTTPException) as exc:
            await user_for_claims(db, claims)
        assert (exc.value.status_code, exc.value.detail) == (401, "Session ended. Sign in again.")


def _headers(user, *, days_ago: float, **kwargs) -> dict[str, str]:
    signed_in = (datetime.now(timezone.utc) - timedelta(days=days_ago)).timestamp()
    token = create_access_token(user.id, user.role, signed_in_at=signed_in, **kwargs)
    return {"Authorization": f"Bearer {token}"}


class TestTheLongestSession:
    @pytest.fixture(autouse=True)
    def _thirty_days(self, monkeypatch):
        monkeypatch.setattr(settings, "SESSION_MAX_AGE_DAYS", 30)

    async def test_a_renewed_token_keeps_the_time_of_the_sign_in(self, client, people):
        headers = _headers(people[1], days_ago=29)
        before = decode_access_token(headers["Authorization"][7:])
        resp = await client.post(REFRESH, headers=headers)
        assert resp.status_code == 200
        after = decode_access_token(resp.json()["access_token"])
        assert after["auth_time"] == before["auth_time"]
        assert after["iat"] >= before["iat"]

    async def test_every_route_that_swaps_a_token_refuses_an_old_sign_in(self, client, people):
        admin, _member = people
        old = _headers(admin, days_ago=30.01)
        acting = _headers(admin, days_ago=30.01, impersonated_role="member")
        answers = [
            await client.post(REFRESH, headers=old),
            await client.post("/api/v1/auth/impersonate", json={"role": "member"}, headers=old),
            await client.post("/api/v1/auth/stop-impersonating", headers=acting),
        ]
        for resp in answers:
            assert resp.status_code == 401
            assert resp.json()["detail"] == auth.SESSION_TOO_OLD
        # The token itself is good until it expires.
        assert await _status(client, old) == 200

    async def test_viewing_as_a_role_and_back_keeps_the_time(self, client, people):
        headers = _headers(people[0], days_ago=10)
        signed_in = decode_access_token(headers["Authorization"][7:])["auth_time"]
        resp = await client.post(
            "/api/v1/auth/impersonate", json={"role": "member"}, headers=headers
        )
        token = resp.json()["access_token"]
        assert decode_access_token(token)["auth_time"] == signed_in
        client.cookies.clear()
        resp = await client.post(
            "/api/v1/auth/stop-impersonating", headers={"Authorization": f"Bearer {token}"}
        )
        assert decode_access_token(resp.json()["access_token"])["auth_time"] == signed_in


class TestRenewOwnSession:
    def _renew(self, user, claims, proto="https") -> str | None:
        request = Request(
            {
                "type": "http",
                "scheme": proto,
                "server": ("ea.example", 443),
                "path": "/",
                "query_string": b"",
                "headers": [],
                "state": {"token_claims": claims},
            }
        )
        response = Response()
        auth.renew_own_session(request, response, user)
        return response.headers.get("set-cookie")

    async def test_the_new_token_keeps_the_sign_in_and_the_viewed_role(self, people):
        admin, _member = people
        cookie = self._renew(admin, {"iat": 5, "auth_time": 3, "impersonated_role": "member"})
        assert "HttpOnly" in cookie and "Secure" in cookie
        claims = decode_access_token(cookie.split("access_token=", 1)[1].split(";", 1)[0])
        assert (claims["sub"], claims["role"]) == (str(admin.id), "admin")
        assert (claims["auth_time"], claims["impersonated_role"]) == (3, "member")

    async def test_an_ai_tool_gets_no_browser_session(self, people):
        assert self._renew(people[0], {"iat": 5, "msid": "x"}) is None
