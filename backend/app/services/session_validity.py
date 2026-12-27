"""When a signed-in session stops counting.

Three questions about a token whose signature and expiry are already checked,
asked by ``get_current_user``, the event stream and the routes that renew a
session:

- Was it issued before the account's cut-off (``users.sessions_valid_after``)?
  ``end_sessions`` moves the cut-off when the password or the sign-in method
  changes and when the account is deactivated.
- Did the person sign in too long ago to renew it (``SESSION_MAX_AGE_DAYS``)?
- If it views the app as another role, may its holder still do that?

Nothing here commits: the route that calls it owns the transaction.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.mcp_session import McpSession
from app.models.user import User
from app.services import mcp_session_service

#: ``mcp_sessions.revoked_reason`` of a connection ended with the sessions.
REASON_SESSIONS_ENDED = "sessions_ended"


def issued_before(claims: Mapping[str, Any], cutoff: datetime | None) -> bool:
    """Whether the token was issued before ``cutoff``; one that does not say when
    it was issued was."""
    if cutoff is None:
        return False
    issued_at = claims.get("iat")
    return issued_at is None or issued_at < cutoff.timestamp()


def signed_in_at(claims: Mapping[str, Any]) -> float:
    """When the person behind the token signed in, as a Unix time. A token from
    before the claim existed counts as signed in when it was issued."""
    return float(claims.get("auth_time", claims.get("iat", 0)))


def too_old_to_renew(claims: Mapping[str, Any], now: datetime) -> bool:
    """Whether the sign-in is more than ``SESSION_MAX_AGE_DAYS`` old."""
    oldest = now - timedelta(days=settings.SESSION_MAX_AGE_DAYS)
    return signed_in_at(claims) < oldest.timestamp()


def granted(permissions: Mapping[str, Any]) -> set[str]:
    """The keys a role's permission map switches on."""
    return {key for key, value in permissions.items() if value}


def may_view_as(own: Mapping[str, Any], target: Mapping[str, Any]) -> bool:
    """Whether a role may view the app as another one: with the wildcard any
    role, otherwise only one that grants nothing it lacks itself."""
    held = granted(own)
    return "*" in held or granted(target) <= held


def impersonation_holds(
    claims: Mapping[str, Any], stored_role: str, permissions: Mapping[str, Any]
) -> bool:
    """Whether the token's impersonated role may still be honoured: the holder's
    role is the one the token was issued for, and still grants the right.
    ``permissions`` are the stored role's. True for a token without the claim."""
    if not claims.get("impersonated_role"):
        return True
    if claims.get("role") != stored_role:
        return False
    return not granted(permissions).isdisjoint({"*", "admin.impersonate"})


async def end_sessions(db: AsyncSession, user: User) -> None:
    """Refuse every token issued to ``user`` until now, and end their AI tools'
    connections, which could otherwise renew themselves past the cut-off. One
    that had already ended keeps its time and reason (``revoke``)."""
    now = datetime.now(timezone.utc)
    user.sessions_valid_after = now
    connections = await db.scalars(select(McpSession).where(McpSession.user_id == user.id))
    for connection in connections:
        mcp_session_service.revoke(connection, REASON_SESSIONS_ENDED, now)
