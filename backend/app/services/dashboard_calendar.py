"""The calendar chart's data: how many cards were updated on each day
(``GET /dashboards/calendar``).

A calendar chart draws one cell per UTC day of the last ``days`` days (92 by
default, about three months). A day's value is the number of **distinct
cards** with at least one persisted event (``events``) that day — read from
the event log, not ``cards.updated_at``, which keeps only a card's latest
update and would empty earlier days out as cards are edited again.

Rules every result obeys:

- An event counts only when it **changes the card** (``is_card_change``:
  ``CARD_CHANGE_EVENT_PREFIXES``) — an event filed on a card is not always a
  change to it: ``survey.sent``, ``comment.created``, a to-do, a risk or a
  decision link name the card without editing it.
- An event counts only when it names a card (``card_id``) that passes the
  caller's ``CardReadScope`` in **module** mode, is of a card type that is not
  hidden and, when given, of ``card_type``. A card of any status counts —
  archiving a card is an update.
- ``rows`` are ``{key: "YYYY-MM-DD", value}``, zero-filled for every day of
  the window, oldest first; ``total`` is the number of distinct cards with a
  counted event anywhere in the window — not the sum of the rows.
- The stored widget query may hold ``card_type`` alone
  (``calendar_query_problem``).

The day list, the zero-fill and the query rule are plain functions so they
carry a mutation score; ``run_calendar`` only reads the database.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import ColumnElement, distinct, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.event import Event
from app.services.card_read_scope import CardReadScope
from app.services.dashboard_query import DashboardQuery, DashboardQueryError

DEFAULT_CALENDAR_DAYS = 92
CALENDAR_DAYS = (7, 366)
CALENDAR_DIMENSION = "date"
# The one query field a calendar widget may hold.
CALENDAR_QUERY_FIELDS: frozenset[str] = frozenset({"card_type"})
# The event types that change the card they are filed on: the card itself
# (created, updated, archived, restored, its approval status), its logo, its
# relations, tags, stakeholders, documents and files. Each prefix ends with its
# dot, so ``stakeholder.`` never matches ``stakeholder_role.*``. Not here:
# comments, to-dos, surveys, risks and their mitigation tasks, ADR / SoAW /
# diagram / process-flow events, notifications, ops.
CARD_CHANGE_EVENT_PREFIXES: tuple[str, ...] = (
    "card.",
    "card_logo.",
    "relation.",
    "tag.",
    "stakeholder.",
    "document.",
    "file.",
)


def is_card_change(event_type: str) -> bool:
    """Whether an event of ``event_type`` changes the card it is filed on."""
    return event_type.startswith(CARD_CHANGE_EVENT_PREFIXES)


def card_change_condition() -> ColumnElement[bool]:
    """``is_card_change`` as SQL, from the same prefixes (``_`` escaped)."""
    return or_(
        *(
            Event.event_type.startswith(prefix, autoescape=True)
            for prefix in CARD_CHANGE_EVENT_PREFIXES
        )
    )


def calendar_query_problem(query: DashboardQuery) -> str | None:
    """``calendar_takes_card_type_only`` when the query sets anything but
    ``card_type`` (the default ``metric=count`` is not a setting)."""
    named = {
        name
        for name, value in query.model_dump(exclude_none=True).items()
        if not (name == "metric" and value == "count")
    }
    if named - CALENDAR_QUERY_FIELDS:
        return "calendar_takes_card_type_only"
    return None


def calendar_days(today: date, days: int) -> list[str]:
    """The ``days`` UTC days ending with ``today``, as ``YYYY-MM-DD``, oldest
    first."""
    first = today - timedelta(days=days - 1)
    return [(first + timedelta(days=i)).isoformat() for i in range(days)]


def window_bounds(today: date, days: int) -> tuple[datetime, datetime]:
    """``[start, end)`` of the window in UTC: midnight of its first day to
    midnight after ``today``."""
    start = datetime.combine(today - timedelta(days=days - 1), time.min, tzinfo=timezone.utc)
    end = datetime.combine(today + timedelta(days=1), time.min, tzinfo=timezone.utc)
    return start, end


def calendar_rows(counts: Mapping[str, int], days: Sequence[str]) -> list[dict[str, Any]]:
    """One ``{key, value}`` row per day of ``days``, in its order — ``0`` for a
    day without a count. A count for a day outside ``days`` is ignored."""
    return [{"key": day, "value": counts.get(day, 0)} for day in days]


async def calendar_hidden_types(db: AsyncSession, card_type: str | None) -> frozenset[str]:
    """The hidden card types, which never count. Raises
    ``DashboardQueryError("unknown_card_type")`` for a ``card_type`` that does
    not exist or is hidden — as ``resolve_query`` does."""
    types = dict((await db.execute(select(CardType.key, CardType.is_hidden))).tuples().all())
    if card_type and (card_type not in types or types[card_type]):
        raise DashboardQueryError("unknown_card_type")
    return frozenset(key for key, hidden in types.items() if hidden)


async def run_calendar(
    db: AsyncSession,
    read_scope: CardReadScope,
    *,
    hidden_types: frozenset[str],
    card_type: str | None = None,
    days: int = DEFAULT_CALENDAR_DAYS,
    today: date | None = None,
) -> dict[str, Any]:
    """``{dimension: "date", dimension_2: None, rows, total, days}`` for the
    ``days`` UTC days ending ``today`` (UTC today by default): one ``GROUP BY``
    on the event's UTC day counting distinct cards, and one distinct count over
    the whole window."""
    day = today or datetime.now(timezone.utc).date()
    start, end = window_bounds(day, days)
    filters = [
        Event.created_at >= start,
        Event.created_at < end,
        card_change_condition(),
        *read_scope.where(Card, mode="module"),
    ]
    if hidden_types:
        filters.append(Card.type.not_in(sorted(hidden_types)))
    if card_type:
        filters.append(Card.type == card_type)
    day_key = func.to_char(func.timezone("UTC", Event.created_at), "YYYY-MM-DD")
    cards = func.count(distinct(Event.card_id))
    per_day = (
        select(day_key, cards)
        .select_from(Event)
        .join(Card, Card.id == Event.card_id)
        .where(*filters)
        .group_by(day_key)
    )
    counts = {key: count for key, count in (await db.execute(per_day)).tuples().all()}
    total_stmt = select(cards).select_from(Event).join(Card, Card.id == Event.card_id)
    total = (await db.execute(total_stmt.where(*filters))).scalar_one()
    return {
        "dimension": CALENDAR_DIMENSION,
        "dimension_2": None,
        "rows": calendar_rows(counts, calendar_days(day, days)),
        "total": total,
        "days": days,
    }
