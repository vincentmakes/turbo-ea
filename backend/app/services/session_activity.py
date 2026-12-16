"""Keep ``users.last_login`` moving while a signed-in session is in use.

``last_login`` used to be written only on a real sign-in (password, SSO, the
trusted-proxy sign-in, setting a password). The browser then keeps its session
alive on its own by posting ``/auth/refresh`` every few minutes, so a person
who never signed out kept the date of their last real sign-in for good: a stale
**Last Login** in Users & Roles, and wrong **Active users** / **Idle users**
figures on the admin dashboard (issue #1537).

``/auth/refresh`` and ``/auth/me`` therefore call ``touch_last_login``, which
moves the time forward at most once per ``TOUCH_INTERVAL``, so several open tabs
cost one ``UPDATE`` per user per interval rather than one per request.

The limit, stated in the user manual: a tab left open keeps renewing its session
while the machine is awake, so the time reflects an open signed-in session, not
the person's last keystroke. A token minted for an MCP connection (``msid``) is
an AI tool acting for the person, not the person using the app, and never moves
the time.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

TOUCH_INTERVAL = timedelta(minutes=5)


def is_due(last_login: datetime | None, now: datetime) -> bool:
    """Whether a stored ``last_login`` is old enough to be rewritten at ``now``."""
    return last_login is None or now - last_login >= TOUCH_INTERVAL


async def touch_last_login(db: AsyncSession, user: User, claims: Mapping[str, Any]) -> bool:
    """Set ``user.last_login`` to now when it is due; return whether it was set.

    ``claims`` are the decoded claims of the token the request came with (what
    ``get_current_user`` keeps on ``request.state.token_claims``). Nothing is
    written for an MCP connection's token. ``db`` is the session ``user`` was
    loaded through; this helper never commits or rolls it back, the caller
    commits when it returns True.
    """
    if "msid" in claims:
        return False
    now = datetime.now(timezone.utc)
    if not is_due(user.last_login, now):
        return False
    user.last_login = now
    return True
