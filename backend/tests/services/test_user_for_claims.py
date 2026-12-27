"""``user_for_claims``: whether a decoded session token still counts.

Every request and every open event stream passes through it, so its answers are
pinned here one by one, without a database: the exact status and text of each
refusal, and the instant at which each limit falls. ``tests/api/test_deps.py``,
``test_session_end.py``, ``test_mcp_sessions.py`` and ``test_mcp_switch.py`` cover
it through the routes.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.api import deps
from app.models.mcp_session import McpSession
from app.models.role import Role
from app.models.user import User
from app.services import mcp_switch

NOW = datetime(2026, 1, 31, 12, 0, 0, 500_000, tzinfo=timezone.utc)
STAMP = NOW.timestamp()
TICK = timedelta(microseconds=1)

GONE = (401, "User not found or inactive")
EXPIRED = (401, "Account access has expired")
ENDED = (401, "Session ended. Sign in again.")
CONNECTION_ENDED = (401, "MCP connection ended")
PAUSED = (503, {"code": "mcp_paused", "message": mcp_switch.PAUSED_MESSAGE})
VIEW_ENDED = (401, "View as role has ended. Sign in again.")


class Records:
    """A session that holds these rows and answers exactly the lookups by key
    that ``user_for_claims`` makes."""

    def __init__(self, *rows):
        self.rows = rows

    def _wanted(self, row, query) -> bool:
        if query.column_descriptions[0]["entity"] is not type(row):
            return False
        named = Role.key == row.key if isinstance(row, Role) else User.id == row.id
        return query.whereclause.compare(named)

    async def execute(self, query):
        found = next((row for row in self.rows if self._wanted(row, query)), None)
        return SimpleNamespace(scalar_one_or_none=lambda: found)

    async def get(self, model, key):
        return next((r for r in self.rows if isinstance(r, model) and r.id == key), None)


@pytest.fixture(autouse=True)
def _frozen_clock(monkeypatch):
    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.fromtimestamp(STAMP, tz)

    monkeypatch.setattr(deps, "datetime", Frozen)


def person(**overrides) -> User:
    return User(**{"id": uuid.uuid4(), "role": "support", "is_active": True, **overrides})


def claims_of(user: User, **more) -> dict:
    return {"sub": str(user.id), "role": user.role, "iat": STAMP, **more}


async def refusal(claims: dict, *rows) -> tuple[int, str]:
    with pytest.raises(HTTPException) as exc:
        await deps.user_for_claims(Records(*rows), claims)
    return exc.value.status_code, exc.value.detail


async def test_the_user_the_token_names():
    user, other = person(), person()
    assert await deps.user_for_claims(Records(other, user), claims_of(user)) is user


async def test_an_unknown_user():
    assert await refusal(claims_of(person()), person()) == GONE


async def test_an_inactive_user():
    user = person(is_active=False)
    assert await refusal(claims_of(user), user) == GONE


async def test_access_ends_after_the_stated_instant_not_at_it():
    user = person(access_expires_at=NOW)
    assert await deps.user_for_claims(Records(user), claims_of(user)) is user
    user.access_expires_at = NOW - TICK
    assert await refusal(claims_of(user), user) == EXPIRED


async def test_a_token_issued_before_the_cut_off_not_at_it():
    user = person(sessions_valid_after=NOW)
    assert await deps.user_for_claims(Records(user), claims_of(user)) is user
    user.sessions_valid_after = NOW + TICK
    assert await refusal(claims_of(user), user) == ENDED


def connection(**overrides) -> McpSession:
    """Live on the real clock, which ``mcp_session_service`` keeps."""
    idle_end = datetime.now(timezone.utc) + timedelta(days=1)
    return McpSession(**{"id": uuid.uuid4(), "idle_expires_at": idle_end, **overrides})


@pytest.fixture
def switch(monkeypatch):
    """The MCP switch, on; ``asked`` lists the sessions it was read with.
    ``tests/services/test_mcp_switch.py`` covers how it is read."""
    state = SimpleNamespace(on=True, asked=[])

    async def is_on(db):
        state.asked.append(db)
        return state.on

    monkeypatch.setattr(mcp_switch, "is_on", is_on)
    return state


async def test_a_connections_token_counts_while_the_connection_lives(switch):
    user, live = person(), connection()
    claims = claims_of(user, msid=str(live.id))
    rows = Records(user, live)
    assert await deps.user_for_claims(rows, claims) is user
    assert switch.asked == [rows]
    live.revoked_at = NOW
    assert await refusal(claims, user, live) == CONNECTION_ENDED
    assert await refusal(claims, user) == CONNECTION_ENDED


async def test_a_connections_token_is_put_off_while_mcp_is_switched_off(switch):
    user, live = person(), connection()
    claims = claims_of(user, msid=str(live.id))
    switch.on = False
    with pytest.raises(mcp_switch.McpPausedError) as paused:
        await deps.user_for_claims(Records(user, live), claims)
    assert (paused.value.status_code, paused.value.detail) == PAUSED
    assert paused.value.headers == {"Retry-After": "60"}
    # Paused, not ended: the same token counts again once MCP is on.
    switch.on = True
    assert await deps.user_for_claims(Records(user, live), claims) is user


async def test_an_ended_connection_says_so_also_while_mcp_is_switched_off(switch):
    user, ended = person(), connection(revoked_at=NOW)
    claims = claims_of(user, msid=str(ended.id))
    switch.on = False
    assert await refusal(claims, user, ended) == CONNECTION_ENDED
    assert await refusal(claims, user) == CONNECTION_ENDED
    assert switch.asked == []


async def test_the_switch_is_not_read_for_any_other_token(switch):
    user = person()
    switch.on = False
    assert await deps.user_for_claims(Records(user), claims_of(user)) is user
    assert switch.asked == []


def role(**permissions) -> Role:
    granted = {name.replace("_", "."): value for name, value in permissions.items()}
    return Role(key="support", label="Support", color="#000000", permissions=granted)


async def test_a_viewed_role_counts_while_the_holder_may_view_it():
    user = person()
    claims = claims_of(user, impersonated_role="viewer")
    rows = Records(user, role(admin_impersonate=True))
    assert await deps.user_for_claims(rows, claims) is user


async def test_a_viewed_role_ends_with_the_right_to_view_it():
    user = person()
    claims = claims_of(user, impersonated_role="viewer")
    assert await refusal(claims, user, role(inventory_view=True)) == VIEW_ENDED


async def test_a_viewed_role_ends_when_the_holders_role_changes():
    user = person()
    claims = claims_of(user, impersonated_role="viewer", role="admin")
    assert await refusal(claims, user, role(admin_impersonate=True)) == VIEW_ENDED


async def test_a_viewed_role_ends_when_the_holders_role_is_gone():
    user = person()
    claims = claims_of(user, impersonated_role="viewer")
    assert await refusal(claims, user) == VIEW_ENDED
