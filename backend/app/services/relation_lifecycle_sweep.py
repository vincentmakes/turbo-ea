"""The daily sweep: time passing is not a write, so recompute what it changed.

A relation's lifecycle decides whether it is in effect today
(``lifecycle_in_effect`` in ``services/lifecycle.py``), and two stored values
read it: calculated fields (``relations[...]`` and ``relation_count`` in a
formula, relations in effect only) and the data-quality score (a mandatory
relation side, held by a relation that has not ended — in effect or planned,
``or_planned=True`` — or, on a card that has itself reached its End of Life,
by an ended one too). Both are recomputed when someone writes — but a relation
whose ``active`` or ``endOfLife`` date arrives at midnight is not written by
anyone, and nor is a card whose own ``endOfLife`` arrives, so without this
sweep the stored values would describe yesterday's landscape until the next
unrelated edit of the card.

Only those two dates flip "in effect": ``active`` arriving starts a relation,
``endOfLife`` arriving ends it (``plan`` / ``phaseIn`` / ``phaseOut`` change
nothing once they are in the past). ``active`` arriving moves calculated fields
only; ``endOfLife`` arriving moves both them and the score. A card's own
``endOfLife`` arriving moves its score (its ended relations start to hold a
mandatory side); its own ``active`` date moves nothing here. So a run finds
every relation with one of the two dates in the window
``(last swept day, today]`` and recalculates both end cards, plus every card
whose own ``endOfLife`` falls in the window — ACTIVE cards only, each once —
inside ``derived_maintenance``: this is derived-value
maintenance, so it moves no card's ``updated_at`` and writes no card event
(``.claude/rules/db-sessions-events-audit.md``).

The last swept day is remembered in ``app_settings.general_settings`` under
``MARKER_KEY`` — a small value, read and written by key in SQL, never by
rewriting the whole blob. The first run on an install sweeps today only; a run
after a long outage catches up at most ``MAX_CATCH_UP_DAYS``.

Each card is recalculated through ``card_write_service.recalculate_and_rescore``,
the function every card write path uses, so a calculation never overwrites a
field PPM owns (an Initiative's ``costBudget`` / ``costActual`` synced from its
budget and cost lines).

Session discipline: one short session reads the marker and the affected ids
and commits; then ONE SHORT TRANSACTION PER CARD loads the card ``FOR UPDATE``
(re-checking it is still ACTIVE), recalculates and commits — so a person's edit
committed meanwhile is read, not overwritten, and no lock on a card or a shared
``Calculation`` row is held longer than one card's work. A card that fails is
logged and counted and never stops the others; the marker advances only when
every card succeeded, otherwise the next run repeats the same window
(recalculation is idempotent). A last short session advances the marker —
never one session across the whole run.

The marker is instance-local state: workspace transfer neither exports nor
applies it (``workspace_io/secrets.py``, ``INSTANCE_LOCAL_GENERAL_KEYS``), since
a bundle exported after the source swept would make the target skip its own
pending days.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, cast, func, literal, or_, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.relation import Relation
from app.services.lifecycle import _SQL_DATE_PATTERN, parse_lifecycle_date

#: ``general_settings`` key holding the last day swept (``YYYY-MM-DD``).
MARKER_KEY = "relationLifecycleSweptThrough"

#: A run never looks further back than this, however long the instance was down.
MAX_CATCH_UP_DAYS = 366

logger = logging.getLogger(__name__)

#: The phase dates whose arrival flips whether a relation is in effect.
FLIP_PHASES = ("active", "endOfLife")


def _utc_today() -> date:
    return datetime.now(timezone.utc).date()


def sweep_window(last_swept: date | None, today: date) -> tuple[date, date] | None:
    """``(after, through)``: the days ``after < day <= through`` to sweep, or
    ``None`` when there is nothing to do.

    No marker yet sweeps ``today`` alone. A marker older than
    ``MAX_CATCH_UP_DAYS`` is clamped to that many days back. A marker on or
    after ``today`` (already swept, or a clock that went backwards) is nothing.
    """
    earliest = today - timedelta(days=MAX_CATCH_UP_DAYS)
    after = today - timedelta(days=1) if last_swept is None else max(last_swept, earliest)
    if after >= today:
        return None
    return after, today


def flip_condition(
    entity: Any, after: date, through: date, *, phases: tuple[str, ...] = FLIP_PHASES
) -> Any:
    """SQL: ``entity`` has a date of one of ``phases`` (default ``active`` or
    ``endOfLife``) in ``(after, through]``.

    Compared exactly as ``lifecycle_in_effect_sql`` compares — the first ten
    characters as text, behind the same date pattern — never cast to ``date``,
    so one malformed value cannot fail the run.
    """
    after_text, through_text = after.isoformat(), through.isoformat()
    clauses = []
    for phase in phases:
        text = entity.lifecycle[phase].astext
        day = func.left(text, 10)
        clauses.append(
            and_(text.regexp_match(_SQL_DATE_PATTERN), day > after_text, day <= through_text)
        )
    return or_(*clauses)


async def read_marker(db: AsyncSession, key: str = MARKER_KEY) -> date | None:
    """The last day swept, or ``None`` when no run has recorded one. ``key``
    is the ``general_settings`` key of the job asking (this sweep's own by
    default; the nightly calculation run keeps its day under another)."""
    raw = (
        await db.execute(
            select(AppSettings.general_settings[key].astext).where(AppSettings.id == "default")
        )
    ).scalar_one_or_none()
    return parse_lifecycle_date(raw)


async def write_marker(db: AsyncSession, day: date, key: str = MARKER_KEY) -> None:
    """Record ``day`` as swept under ``key`` — one key, merged server-side
    (``||``), so no other setting is read or rewritten. Does not commit."""
    await db.execute(
        pg_insert(AppSettings)
        .values(id="default", general_settings={}, email_settings={})
        .on_conflict_do_nothing(index_elements=["id"])
    )
    await db.execute(
        update(AppSettings)
        .where(AppSettings.id == "default")
        .values(
            general_settings=func.coalesce(
                AppSettings.general_settings, cast(literal({}, JSONB), JSONB)
            ).op("||")(literal({key: day.isoformat()}))  # typed JSONB by the left operand
        )
    )


async def affected_card_ids(db: AsyncSession, after: date, through: date) -> list[uuid.UUID]:
    """Every ACTIVE card at either end of a relation whose ``active`` or
    ``endOfLife`` date falls in ``(after, through]``, and every ACTIVE card
    whose own ``endOfLife`` date falls there (its ended relations now hold a
    mandatory side) — each once, by id."""
    flipped = flip_condition(Relation, after, through)
    ends = (
        select(Relation.source_id).where(flipped).union(select(Relation.target_id).where(flipped))
    )
    retired = flip_condition(Card, after, through, phases=("endOfLife",))
    rows = await db.execute(
        select(Card.id)
        .where(or_(Card.id.in_(ends), retired), Card.status == "ACTIVE")
        .order_by(Card.id)
    )
    return list(rows.scalars().all())


async def recalculate_card(
    db: AsyncSession, card_id: uuid.UUID, *, daily_only: bool = False
) -> bool:
    """Re-run the calculations, then the data-quality score, of one card as
    derived maintenance — through ``recalculate_and_rescore``, the function
    every card write path uses, so the PPM-owned fields stay PPM's.

    Loads the card ``FOR UPDATE`` with its current values (an edit committed
    after the run listed the card is read, then held off until this commits)
    and re-checks it is still ACTIVE: a card archived since is skipped.
    ``daily_only`` limits the run to the calculations switched to recalculate
    every night. Returns whether it was recalculated. Does not commit."""
    # Local imports: the write service imports half the service layer.
    from app.services.card_write_service import recalculate_and_rescore
    from app.services.derived_writes import derived_maintenance

    card = (
        await db.execute(
            select(Card)
            .where(Card.id == card_id, Card.status == "ACTIVE")
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if card is None:
        return False
    with derived_maintenance(db):
        await recalculate_and_rescore(db, card, daily_only=daily_only)
        await db.flush()
    return True


async def _sweep_one(session_factory: Callable[[], Any], card_id: uuid.UUID) -> bool:
    """One card in its own short transaction: lock, recalculate, commit — or
    roll back and re-raise."""
    async with session_factory() as db:
        try:
            done = await recalculate_card(db, card_id)
            await db.commit()
        except Exception:
            await db.rollback()
            raise
    return done


async def run_relation_lifecycle_sweep(
    session_factory: Callable[[], Any] | None = None, *, today: date | None = None
) -> int:
    """One sweep: recalculate every card whose relations started or ended
    since the last run, or whose own End of Life arrived, one short
    transaction per card, then advance the
    marker. Returns how many cards were recalculated.

    A card that fails is logged and counted, and the rest still run. The
    marker advances only when none failed; otherwise it stays, so the next run
    sweeps the same window again (recalculation is idempotent)."""
    if session_factory is None:
        from app.database import async_session

        session_factory = async_session
    day = today or _utc_today()

    async with session_factory() as db:
        window = sweep_window(await read_marker(db), day)
        ids = await affected_card_ids(db, *window) if window else []
        await db.commit()
    if window is None:
        return 0

    done = 0
    failed = 0
    for card_id in ids:
        try:
            done += await _sweep_one(session_factory, card_id)
        except Exception:
            failed += 1
            logger.exception("Relation lifecycle sweep could not recalculate card %s", card_id)

    if failed:
        logger.warning(
            "Relation lifecycle sweep: %d of %d card(s) failed; the window after %s "
            "will be swept again on the next run",
            failed,
            len(ids),
            window[0].isoformat(),
        )
        return done

    async with session_factory() as db:
        await write_marker(db, day)
        await db.commit()
    return done


def seconds_until_next_run(now: datetime, *, minute: int = 5) -> float:
    """Seconds from ``now`` (aware, UTC) to the next run: five minutes past
    the next midnight UTC, so the day has turned for every clock involved.
    ``minute`` moves the slot within that first hour, for a job that runs
    after this one."""
    next_run = now.replace(hour=0, minute=minute, second=0, microsecond=0)
    if next_run <= now:
        next_run += timedelta(days=1)
    return (next_run - now).total_seconds()
