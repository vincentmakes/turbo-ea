"""Switch MCP on where it is in use and the switch was never set.

Until this release the "Enable MCP" switch was stored and shown but nothing
asked it, so AI tools worked with it off. It now takes effect, and its default is
off: an instance whose administrator never touched it would pause every AI tool
at the upgrade. Such an instance gets the switch turned on, when at least one
connection is live at that moment.

A value an administrator stored, on or off, is left alone: off now means off.
Nothing is done without a live connection, nor where there is no settings row.
A connection made without a session behind it (an MCP server with no SECRET_KEY)
leaves no trace in the database and does not count.

The row is read and written back in Python, as in 099, whose note says why the
JSONB ``?`` operator is avoided.

Revision ID: 192
Revises: 191
"""

from datetime import datetime, timezone
from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision: str = "192"
down_revision: Union[str, None] = "191"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

APP_SETTINGS = sa.table(
    "app_settings", sa.column("id", sa.String), sa.column("general_settings", JSONB)
)
MCP_SESSIONS = sa.table(
    "mcp_sessions",
    sa.column("revoked_at", sa.DateTime(timezone=True)),
    sa.column("idle_expires_at", sa.DateTime(timezone=True)),
    sa.column("expires_at", sa.DateTime(timezone=True)),
)


def _switched_on(general: object) -> dict | None:
    """``general`` with MCP on, or ``None`` when an administrator has set the
    switch already."""
    settings = {} if general is None else general
    if not isinstance(settings, dict):
        return None
    mcp = settings.get("mcp")
    if mcp is None:
        mcp = {}
    if not isinstance(mcp, dict) or "enabled" in mcp:
        return None
    return {**settings, "mcp": {**mcp, "enabled": True}}


def _live_connection(now: datetime) -> sa.Select:
    """The same rule as ``mcp_session_service.is_live``, repeated: what a
    migration does must not change with the code."""
    sessions = MCP_SESSIONS.c
    return (
        sa.select(sa.literal(1))
        .select_from(MCP_SESSIONS)
        .where(
            sessions.revoked_at.is_(None),
            sessions.idle_expires_at > now,
            sa.or_(sessions.expires_at.is_(None), sessions.expires_at > now),
        )
        .limit(1)
    )


def upgrade() -> None:
    conn = op.get_bind()
    if conn.execute(_live_connection(datetime.now(timezone.utc))).first() is None:
        return
    for row in conn.execute(sa.select(APP_SETTINGS)).fetchall():
        settings = _switched_on(row.general_settings)
        if settings is not None:
            conn.execute(
                APP_SETTINGS.update()
                .where(APP_SETTINGS.c.id == row.id)
                .values(general_settings=settings)
            )


def downgrade() -> None:
    """Nothing: the value written here cannot be told from one an administrator
    has stored since, and the release before ignores the switch either way."""
