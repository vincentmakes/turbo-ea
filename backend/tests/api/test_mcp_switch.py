"""The "Enable MCP" switch takes effect: off pauses every MCP connection and
ends none.

A paused request answers 503 with a reason, never a 4xx: the MCP server reads
401 / 404 / 405 on opening as "no session support" and 400 / 403 / 422 on
renewal as the end of the connection."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.models.audit_log import AuditLogEntry
from app.models.mcp_session import McpSession
from app.services import mcp_session_service as sessions
from tests.api.test_mcp_sessions import REFRESH, URL, service_headers
from tests.conftest import auth_headers
from tests.mcp_switch_helpers import switch_mcp

SWITCH = "/api/v1/settings/mcp"
ME = "/api/v1/auth/me"
PAUSED = {
    "code": "mcp_paused",
    "message": (
        "MCP is switched off by an administrator. The connection is paused, "
        "not ended: it works again once MCP is switched on."
    ),
}


def assert_paused(resp) -> None:
    assert resp.status_code == 503, resp.text
    assert resp.json() == {"detail": PAUSED}
    assert resp.headers["retry-after"] == "60"


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _open(client, user):
    return await client.post(
        URL, json={"client_name": "Claude"}, headers={**auth_headers(user), **service_headers()}
    )


async def _renew(client, refresh_token: str):
    return await client.post(
        REFRESH, json={"refresh_token": refresh_token}, headers=service_headers()
    )


async def _flip(client, admin, enabled: bool) -> None:
    resp = await client.patch(SWITCH, json={"enabled": enabled}, headers=auth_headers(admin))
    assert resp.status_code == 200, resp.text


async def _row(db) -> McpSession:
    result = await db.execute(select(McpSession).execution_options(populate_existing=True))
    return result.scalar_one()


def _state(row: McpSession) -> tuple:
    return (
        row.revoked_at,
        row.revoked_reason,
        row.generation,
        row.rotated_at,
        row.last_used_at,
        row.idle_expires_at,
        row.expires_at,
    )


@pytest.fixture
async def connection(client, db, admin_user, member_user):
    """A connection of the member's, renewed once, with MCP then switched off
    through the admin page's own route."""
    await switch_mcp(db, True)
    opened = await _open(client, member_user)
    assert opened.status_code == 201, opened.text
    renewed = await _renew(client, opened.json()["refresh_token"])
    assert renewed.status_code == 200, renewed.text
    await _flip(client, admin_user, False)
    return renewed.json()


# ── Off ─────────────────────────────────────────────────────────────────────


async def test_no_connection_is_opened_while_off(client, db, member_user):
    assert_paused(await _open(client, member_user))
    assert (await db.execute(select(McpSession))).scalars().all() == []
    assert (await db.execute(select(AuditLogEntry))).scalars().all() == []


async def test_opening_still_asks_for_the_mcp_servers_proof_first(client, member_user):
    resp = await client.post(URL, json={}, headers=auth_headers(member_user))
    assert resp.status_code == 401
    assert resp.json()["detail"] == "MCP service authentication required"


async def test_renewing_still_asks_for_the_mcp_servers_proof_first(client):
    resp = await client.post(REFRESH, json={"refresh_token": "x"})
    assert resp.status_code == 401
    assert resp.json()["detail"] == "MCP service authentication required"


async def test_a_renewal_is_put_off_and_changes_nothing(client, db, connection):
    before = _state(await _row(db))
    assert before[2] == 1

    assert_paused(await _renew(client, connection["refresh_token"]))

    assert _state(await _row(db)) == before


async def test_a_replaced_token_does_not_end_the_connection_while_off(client, db, connection):
    """Reading a replay would revoke the row, so the switch is asked first."""
    row = await _row(db)
    old = sessions.mint_refresh_token(row.id, 0)
    row.rotated_at = datetime.now(timezone.utc) - timedelta(hours=1)
    await db.flush()
    before = _state(await _row(db))

    assert_paused(await _renew(client, old))

    assert _state(await _row(db)) == before


async def test_a_disabled_account_does_not_lose_its_connection_while_off(
    client, db, member_user, connection
):
    member_user.is_active = False
    await db.flush()
    before = _state(await _row(db))

    assert_paused(await _renew(client, connection["refresh_token"]))

    assert _state(await _row(db)) == before


async def test_a_request_with_a_connections_token_is_paused_at_once(client, db, connection):
    before = _state(await _row(db))

    assert_paused(await client.get(ME, headers=_bearer(connection["access_token"])))
    assert_paused(await client.get("/api/v1/cards", headers=_bearer(connection["access_token"])))

    assert _state(await _row(db)) == before


async def test_the_token_is_paused_as_a_cookie_too(client, connection):
    client.cookies.set("access_token", connection["access_token"])
    try:
        assert_paused(await client.get(ME))
    finally:
        client.cookies.clear()


async def test_a_connection_that_was_ended_still_says_so(client, db, connection):
    sessions.revoke(await _row(db), sessions.REASON_BY_ADMIN)
    await db.flush()

    resp = await client.get(ME, headers=_bearer(connection["access_token"]))

    assert resp.status_code == 401
    assert resp.json()["detail"] == "MCP connection ended"


async def test_a_pause_does_not_stop_the_clock(client, db, admin_user, connection):
    row = await _row(db)
    row.idle_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    await db.flush()

    resp = await client.get(ME, headers=_bearer(connection["access_token"]))
    assert resp.status_code == 401
    await _flip(client, admin_user, True)
    resp = await _renew(client, connection["refresh_token"])
    assert (resp.status_code, resp.json()["detail"]) == (400, "invalid_grant")


async def test_an_ordinary_session_never_notices(client, connection, member_user):
    resp = await client.get(ME, headers=auth_headers(member_user))
    assert resp.status_code == 200
    assert resp.json()["email"] == member_user.email


async def test_the_event_stream_refuses_a_paused_token(client, db, connection, monkeypatch):
    from tests.seams import session_factory_for

    monkeypatch.setattr("app.api.v1.events.async_session", session_factory_for(db))
    # Accepted, the stream would never end: the bound turns that into a failure.
    async with asyncio.timeout(10):
        resp = await client.get(f"/api/v1/events/stream?token={connection['access_token']}")
    assert_paused(resp)


async def test_an_open_stream_does_not_outlast_the_switch(
    db, admin_user, member_user, client, monkeypatch
):
    from app.api.v1 import events
    from tests.seams import session_factory_for

    monkeypatch.setattr(events, "async_session", session_factory_for(db))
    await switch_mcp(db, True)
    token = (await _open(client, member_user)).json()["access_token"]
    assert await events._stream_may_continue(token, False) is True
    await _flip(client, admin_user, False)
    assert await events._stream_may_continue(token, False) is False


async def test_a_route_that_takes_an_optional_person_sees_nobody(
    client, db, admin_user, connection
):
    """A disabled language exists for a settings admin only."""
    from app.models.custom_locale import CustomLocale

    db.add(CustomLocale(code="nl", name="Nederlands", english_name="Dutch", enabled=False))
    await db.flush()
    bundle = "/api/v1/custom-locales/nl/bundle"
    session, _ = await sessions.create(db, admin_user.id, client_name="Claude", scope="mcp:read")
    token = create_access_token(admin_user.id, admin_user.role, mcp_session_id=session.id)

    paused = await client.get(bundle, headers=_bearer(token))
    assert (paused.status_code, paused.json()["detail"]) == (404, "locale_not_found")

    await _flip(client, admin_user, True)
    assert (await client.get(bundle, headers=_bearer(token))).status_code == 200


# ── On again ────────────────────────────────────────────────────────────────


async def test_the_same_tokens_work_once_it_is_on_again(client, db, admin_user, connection):
    assert_paused(await client.get(ME, headers=_bearer(connection["access_token"])))
    assert_paused(await _renew(client, connection["refresh_token"]))

    await _flip(client, admin_user, True)

    assert (await client.get(ME, headers=_bearer(connection["access_token"]))).status_code == 200
    renewed = await _renew(client, connection["refresh_token"])
    assert renewed.status_code == 200
    row = await _row(db)
    assert sessions.parse_refresh_token(renewed.json()["refresh_token"]) == (row.id, 2)
    assert row.revoked_at is None


# ── The switch itself ───────────────────────────────────────────────────────


async def test_it_can_be_switched_off_without_single_sign_on(client, db, admin_user):
    await switch_mcp(db, True)
    headers = auth_headers(admin_user)
    assert (await client.get(SWITCH, headers=headers)).json() == {
        "enabled": True,
        "sso_configured": False,
    }

    resp = await client.patch(SWITCH, json={"enabled": False}, headers=headers)

    assert (resp.status_code, resp.json()) == (200, {"ok": True})
    off = {"enabled": False, "sso_configured": False}
    assert (await client.get(SWITCH, headers=headers)).json() == off
    assert (await client.get(f"{SWITCH}/status")).json() == off


async def test_only_an_admin_switches_it(client, db, member_user):
    await switch_mcp(db, True)
    resp = await client.patch(SWITCH, json={"enabled": False}, headers=auth_headers(member_user))
    assert resp.status_code == 403
    assert (await client.get(f"{SWITCH}/status")).json()["enabled"] is True
