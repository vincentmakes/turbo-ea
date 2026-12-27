"""The "Enable MCP" switch (Settings > AI): the one reading of it, and the one answer
a caller gets while it is off.

Off **pauses** every MCP connection and ends none. Nothing here, and nothing
that calls it, writes to ``mcp_sessions``: switched on again, the same access
and refresh tokens work, and nobody signs in again. The connections' own ends
(``idle_expires_at`` / ``expires_at``) keep running.

The answer is **503**, never a 4xx. The MCP server reads 401 / 404 / 405 on
opening a connection as a backend without connections, and then hands out a
token no switch can reach; it reads 400 / 403 / 422 on a renewal as the end of
the connection, and the AI tool drops its refresh token.

The switch is read from the database each time, not from a cache: it is one
primary-key read beside the connection's own, made only for a request of an MCP
connection, and it acts at once.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings

# Mirrored in ``mcp-server/turbo_ea_mcp/api_client.py``, which tells a pause
# from an outage by it.
PAUSED_CODE = "mcp_paused"
PAUSED_MESSAGE = (
    "MCP is switched off by an administrator. The connection is paused, "
    "not ended: it works again once MCP is switched on."
)
PAUSED_RETRY_AFTER_SECONDS = 60


class McpPausedError(HTTPException):
    """The answer to an MCP connection while the switch is off."""

    def __init__(self) -> None:
        super().__init__(
            status_code=503,
            detail={"code": PAUSED_CODE, "message": PAUSED_MESSAGE},
            headers={"Retry-After": str(PAUSED_RETRY_AFTER_SECONDS)},
        )


def enabled_in(general_settings: dict | None) -> bool:
    """Whether these general settings have MCP on. Off until an admin turns it on."""
    mcp = (general_settings or {}).get("mcp")
    return isinstance(mcp, dict) and mcp.get("enabled") is True


async def is_on(db: AsyncSession) -> bool:
    """Whether an administrator has MCP switched on."""
    mcp = (
        await db.execute(
            select(AppSettings.general_settings["mcp"]).where(AppSettings.id == "default")
        )
    ).scalar_one_or_none()
    return enabled_in({"mcp": mcp})


async def require_on(db: AsyncSession) -> None:
    """Refuse an MCP connection's request while the switch is off."""
    if not await is_on(db):
        raise McpPausedError
