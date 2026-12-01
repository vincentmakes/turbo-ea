"""The nightly calculation run: a formula that reads the date goes stale by itself.

A calculated value is stored, and recomputed when someone writes — the card is
saved, one of its relations changes, an admin runs the calculation. A formula
whose result depends on the day (``DAYS_BETWEEN(TODAY(), data.endDate)``) is
written by nobody when midnight passes, so without this run it would show the
count of the day its card was last saved.

Opt-in, per calculation: ``calculations.recalculate_daily``. A run lists every
ACTIVE card whose type is the target of an active calculation with the switch
on and re-runs, on each, ONLY the calculations that have it — every other
calculation of the type keeps the value its last run stored, so switching one
calculation on changes nothing about the others. A calculation that reads a
nightly one's result therefore needs the switch too. Cards are taken deepest
first, children before their parent, so a nightly roll-up over ``children``
settles in one run (as a manual run of a type does).

It is the relation lifecycle sweep's shape (``relation_lifecycle_sweep.py``),
and reuses its per-card function: derived-value maintenance inside
``derived_maintenance`` (no ``updated_at`` move, no card event), through
``recalculate_and_rescore`` so a field PPM owns is never overwritten and the
data-quality score follows the new value. One short session lists the cards
and commits; then ONE SHORT TRANSACTION PER CARD loads the card ``FOR UPDATE``
(re-checking it is still ACTIVE), recalculates and commits; a last short
session records the day. A card that fails is logged and counted and never
stops the others.

The day of the last complete run is kept in ``app_settings.general_settings``
under ``MARKER_KEY``, read and written by key, so a restart does not repeat
today's run. It is recorded only when every card succeeded; otherwise the next
run (the next start, or the next night) does the whole list again —
recalculation is idempotent. Unlike the relation sweep there is nothing to
catch up after an outage: a run computes today's values whatever day the last
one was. The marker is instance-local state and is not carried by workspace
transfer (``workspace_io/secrets.py``, ``INSTANCE_LOCAL_GENERAL_KEYS``).

Switching a calculation on does not run it: the values appear with the next
nightly run, or at once with "Recalculate" in the admin list.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calculation import Calculation
from app.models.card import Card
from app.services.calculation_engine import deepest_first_key
from app.services.lifecycle import _utc_today
from app.services.relation_lifecycle_sweep import read_marker, recalculate_card, write_marker

#: ``general_settings`` key holding the day of the last complete run (``YYYY-MM-DD``).
MARKER_KEY = "calculationDailySweptThrough"

#: Minutes past midnight UTC of the nightly slot — after the relation
#: lifecycle sweep's (00:05), whose result a formula may read.
RUN_MINUTE_UTC = 15

logger = logging.getLogger(__name__)


def is_due(last_run: date | None, today: date) -> bool:
    """Whether today's run is still owed: never run, or last run on an earlier
    day. A marker on today — or ahead of it, after a clock went backwards —
    means there is nothing to do."""
    return last_run is None or last_run < today


async def daily_card_ids(db: AsyncSession) -> list[uuid.UUID]:
    """Every ACTIVE card whose type is the target of an active calculation
    switched to recalculate every night — deepest first, then by id."""
    nightly_types = select(Calculation.target_type_key).where(
        Calculation.is_active == True,  # noqa: E712
        Calculation.recalculate_daily == True,  # noqa: E712
    )
    rows = await db.execute(
        select(Card.id, Card.attributes["hierarchyLevel"])
        .where(Card.type.in_(nightly_types), Card.status == "ACTIVE")
        .order_by(Card.id)
    )
    # A stable sort keeps the id order within one depth.
    return [card_id for card_id, _ in sorted(rows.all(), key=lambda r: deepest_first_key(r[1]))]


async def _recalculate_one(session_factory: Callable[[], Any], card_id: uuid.UUID) -> bool:
    """One card in its own short transaction: lock, re-run its nightly
    calculations, commit — or roll back and re-raise."""
    async with session_factory() as db:
        try:
            done = await recalculate_card(db, card_id, daily_only=True)
            await db.commit()
        except Exception:
            await db.rollback()
            raise
    return done


async def run_calculation_daily_sweep(
    session_factory: Callable[[], Any] | None = None, *, today: date | None = None
) -> int:
    """One nightly run, unless today's already completed: re-run the nightly
    calculations on every card that has one, one short transaction per card,
    then record the day. Returns how many cards were recalculated.

    A card that fails is logged and counted, and the rest still run. The day
    is recorded only when none failed; otherwise the next run does the whole
    list again (recalculation is idempotent).

    ``today`` is the day recorded and compared; a formula's ``TODAY()`` reads
    the clock itself."""
    if session_factory is None:
        from app.database import async_session

        session_factory = async_session
    day = today or _utc_today()

    async with session_factory() as db:
        due = is_due(await read_marker(db, MARKER_KEY), day)
        ids = await daily_card_ids(db) if due else []
        await db.commit()
    if not due:
        return 0

    done = 0
    failed = 0
    for card_id in ids:
        try:
            done += await _recalculate_one(session_factory, card_id)
        except Exception:
            failed += 1
            logger.exception("Nightly calculation run could not recalculate card %s", card_id)

    if failed:
        logger.warning(
            "Nightly calculation run: %d of %d card(s) failed; the run for %s will be repeated",
            failed,
            len(ids),
            day.isoformat(),
        )
        return done

    async with session_factory() as db:
        await write_marker(db, day, MARKER_KEY)
        await db.commit()
    return done
