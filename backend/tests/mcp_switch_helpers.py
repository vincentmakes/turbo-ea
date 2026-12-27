"""The "Enable MCP" switch, set for a test without going through the route.

Off is the default of a fresh instance, and every MCP connection is paused while
it is off (``app/services/mcp_switch.py``): a test that opens, renews or uses a
connection turns it on first."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings


async def switch_mcp(db: AsyncSession, enabled: object) -> None:
    """Store ``enabled`` as the switch, keeping every other setting."""
    row = await db.get(AppSettings, "default")
    if row is None:
        row = AppSettings(id="default", general_settings={})
        db.add(row)
    row.general_settings = {**(row.general_settings or {}), "mcp": {"enabled": enabled}}
    await db.flush()
