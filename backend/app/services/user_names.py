"""Display names for user ids: the least a payload needs to say who did something."""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


async def display_names_by_id(
    db: AsyncSession, user_ids: Iterable[uuid.UUID | None]
) -> dict[uuid.UUID, str]:
    """``{user_id: display_name}`` for the given ids, in one query.

    ``None`` is skipped, and an id with no user row is left out. Only the name
    is read, so no other user data can reach a response built from this.
    """
    ids = {uid for uid in user_ids if uid is not None}
    if not ids:
        return {}
    rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
    return {uid: name for uid, name in rows.all()}
