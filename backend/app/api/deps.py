from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.database import get_db
from app.models.user import User


async def user_for_claims(db: AsyncSession, claims: dict[str, Any]) -> User:
    """The user behind a decoded session token, or 401 when it no longer counts
    (503 for an MCP connection's token while MCP is switched off).

    Everything about the account that can end a session before its token expires,
    asked on every request and, for a stream that stays open, every few minutes
    (``api/v1/events``)."""
    from app.services import mcp_session_service, mcp_switch, session_validity
    from app.services.permission_service import PermissionService

    result = await db.execute(select(User).where(User.id == uuid.UUID(claims.get("sub"))))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    if user.access_expires_at is not None and user.access_expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Account access has expired")
    if session_validity.issued_before(claims, user.sessions_valid_after):
        raise HTTPException(status_code=401, detail="Session ended. Sign in again.")
    # A token minted for an MCP connection (``msid``) is good only while that
    # connection is: revoking it, or a replayed refresh token, ends the token
    # at once rather than at its expiry. Any other token skips the lookup.
    if "msid" in claims:
        if not await mcp_session_service.token_session_is_live(db, claims):
            raise HTTPException(status_code=401, detail="MCP connection ended")
        # After the check above: a connection that really ended says so, also
        # while MCP is switched off. One that is only paused gets 503.
        await mcp_switch.require_on(db)
    # "View as role" lasts only while its holder may still do it: a demotion
    # ends it at once, not when the token expires.
    if claims.get("impersonated_role"):
        role = await PermissionService.load_role(db, user.role)
        permissions = role["permissions"] if role else {}
        if not session_validity.impersonation_holds(claims, user.role, permissions):
            raise HTTPException(status_code=401, detail="View as role has ended. Sign in again.")
    return user


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        token = auth[7:]
    else:
        # Fall back to httpOnly cookie set by /auth/login
        token = request.cookies.get("access_token", "")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    # Kept for a route that has to read its own token's claims (``/auth/refresh``,
    # the impersonation routes), so none of them decodes the token a second time.
    request.state.token_claims = payload
    return await user_for_claims(db, payload)


async def get_optional_user(request: Request, db: AsyncSession = Depends(get_db)) -> User | None:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer ") and not request.cookies.get("access_token"):
        return None
    try:
        return await get_current_user(request, db)
    except HTTPException:
        return None


def require_admin(user: User) -> None:
    """Raise 403 unless user is a site admin. (Deprecated — use PermissionService.)"""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin only")


def require_bpm_admin(user: User) -> None:
    """Raise 403 unless user is admin or bpm_admin. (Deprecated — use PermissionService.)"""
    if user.role not in ("admin", "bpm_admin"):
        raise HTTPException(status_code=403, detail="Admin or BPM Admin required")


def require_permission(app_perm: str, *, card_type_key: str | None = None):
    """Dependency factory that checks a single app-level permission via PermissionService.

    ``card_type_key`` narrows the check to one card type, so a route that only
    ever creates cards of a fixed type (the reference-catalogue importers) is
    subject to that type's per-role overrides — same rule as ``POST /cards``.
    """

    async def _check(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        from app.services.permission_service import PermissionService

        await PermissionService.require_permission(db, user, app_perm, card_type_key=card_type_key)
        return user

    return _check


async def get_card_read_scope(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The caller's card read scope (``app.services.card_read_scope``).

    Resolved once per request; FastAPI caches dependencies, so a route that
    also takes ``get_current_user`` / ``get_db`` shares the same session.
    """
    from app.services.card_read_scope import CardReadScope

    return await CardReadScope.load(db, user)
