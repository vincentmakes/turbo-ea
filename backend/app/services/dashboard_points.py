"""The bubble chart's data: cards placed on two measures (``GET /dashboards/points``).

A bubble chart is not an aggregate. Each mark is one card of ``card_type``:
its ``x`` is the query's own measure (``metric="sum"`` of ``metric_field``
over ``group_by="card"``, i.e. the card's value), its ``y`` a second measure
``y``, its area an optional third ``size``, and its colour the card's key on
the query's second dimension (``group_by_2``). Stored config, keys only:
``{chart: "bubble", query: {…}, y_field, size_field?}``.

Rules every result obeys:

- Each measure is resolved by ``resolve_query`` (so an unknown field answers
  400 and any cost measure needs ``costs.view``) and read card by card by
  ``dashboard_query.card_values`` — the reader the charts use, so the
  fiscal-year rule, PPM fiscal costs, ``@relations`` lifecycle, read scope,
  filters and flags are exactly what ``/dashboards/query`` applies. The
  fiscal-year narrowing is per measure: only a cost measure keeps to the
  cards live in the fiscal year.
- A card is plotted only with a number for both ``x`` and ``y``; ``size`` is
  ``None`` for a card without one (and for every card without a size measure).
- ``total`` counts the plotted cards before ``top`` keeps the largest
  (``keep_top``); ``folded`` says how many it cut, and only when it cut any.
- Card ids appear in the response only, every one through the caller's
  ``CardReadScope``; ``labels`` names only the plotted cards.

Everything that decides a figure is a plain function (``points_problem``,
``join_points``, ``keep_top``…) so it carries a mutation score; ``resolve_points``
and ``run_points`` only read the database and hand values to them.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.card_read_scope import CardReadScope
from app.services.dashboard_query import (
    CARD_DIMENSION,
    FIELD_PREFIX,
    DashboardQuery,
    DashboardQueryError,
    ResolvedQuery,
    card_values,
    numeric_value,
    query_problem,
    resolve_query,
    tidy_number,
)

# The dimensions a bubble may be coloured by: one value per card, never a
# card, a related card or a month (``field:<key>`` too).
POINT_COLOR_DIMENSIONS: frozenset[str] = frozenset(
    {
        "subtype",
        "approval_status",
        "lifecycle_phase",
        "data_quality_bucket",
        "eol_coverage",
        "stakeholders",
    }
)
DEFAULT_TOP = 100
MAX_TOP = 500


def is_color_dimension(dimension: str | None) -> bool:
    """Whether ``dimension`` may colour the bubbles (``None``: one colour)."""
    if dimension is None or dimension in POINT_COLOR_DIMENSIONS:
        return True
    return dimension.startswith(FIELD_PREFIX) and len(dimension) > len(FIELD_PREFIX)


def measure_query(query: DashboardQuery, field_key: str) -> DashboardQuery:
    """The bubble query reading ``field_key`` instead of its own measure. The
    colour stays with the ``x`` pass, so a measure pass groups by card alone
    (a colour key that drops a card must not take its ``y`` with it)."""
    return query.model_copy(update={"metric_field": field_key, "group_by_2": None})


def points_problem(query: DashboardQuery, y: str | None, size: str | None) -> str | None:
    """The first rule a bubble query breaks, as a 400 code, or ``None``:
    cards of one ``card_type`` (``group_by="card"``) summed on a
    ``metric_field`` (``x``), no ``relation_type``, a colour dimension from
    ``is_color_dimension``, a non-empty ``y`` and — when given — a non-empty
    ``size``, each a measure the query can read (``query_problem``'s codes)."""
    if query.relation_type is not None:
        return "points_relation_type"
    if not query.card_type:
        return "points_need_card_type"
    if query.group_by != CARD_DIMENSION:
        return "points_need_card_dimension"
    if query.metric != "sum" or not query.metric_field:
        return "points_need_sum"
    if not is_color_dimension(query.group_by_2):
        return "points_color_dimension"
    if not y:
        return "bubble_needs_two_measures"
    if size is not None and not size:
        return "invalid_size_field"
    for field_key in (y, size):
        if field_key is None:
            continue
        problem = query_problem(measure_query(query, field_key))
        if problem:
            return problem
    return None


def _number(raw: Any) -> float | int | None:
    value = numeric_value(raw)
    return None if value is None else tidy_number(value)


def join_points(
    x: Mapping[str, Any],
    y: Mapping[str, Any],
    size: Mapping[str, Any] | None,
    colors: Mapping[str, str | None],
) -> list[dict[str, Any]]:
    """One point per card holding a number for both ``x`` and ``y`` (a card
    missing either is left out), its ``size`` (``None`` without one, or with
    no size measure at all) and its ``color`` key, in ``x``'s card order."""
    points: list[dict[str, Any]] = []
    for card, raw_x in x.items():
        x_value, y_value = _number(raw_x), _number(y.get(card))
        if x_value is None or y_value is None:
            continue
        points.append(
            {
                "card": card,
                "x": x_value,
                "y": y_value,
                "size": _number(size.get(card)) if size is not None else None,
                "color": colors.get(card),
            }
        )
    return points


def _rank(point: Mapping[str, Any]) -> tuple[bool, float, float, str]:
    size = point["size"]
    return (size is None, -(size or 0), -point["x"], point["card"])


def keep_top(points: Sequence[Mapping[str, Any]], top: int) -> tuple[list[dict[str, Any]], int]:
    """The ``top`` largest points — by ``size``, a card without one after
    every card with one, then by ``x``, ties by card id — and how many were
    cut."""
    ranked = sorted(points, key=_rank)
    return [dict(p) for p in ranked[:top]], max(len(ranked) - top, 0)


def points_response(
    *,
    dimension_2: str | None,
    points: Sequence[Mapping[str, Any]],
    labels: Mapping[str, str],
    top: int,
    fiscal: Mapping[str, int],
) -> dict[str, Any]:
    """``{dimension_2, points, labels, total}`` (plus ``folded`` when ``top``
    cut any card, and the fiscal year when a measure is a cost): ``labels``
    names only the cards kept."""
    kept, folded = keep_top(points, top)
    out: dict[str, Any] = {
        "dimension_2": dimension_2,
        "points": kept,
        "labels": {p["card"]: labels[p["card"]] for p in kept if p["card"] in labels},
        "total": len(points),
    }
    if folded > 0:
        out["folded"] = {"top": top, "cards": folded}
    out.update(fiscal)
    return out


@dataclass
class ResolvedPoints:
    """A bubble query checked against the metamodel: one resolved query per
    measure (``size`` ``None`` without a size measure)."""

    x: ResolvedQuery
    y: ResolvedQuery
    size: ResolvedQuery | None = None

    @property
    def measures(self) -> list[ResolvedQuery]:
        return [r for r in (self.x, self.y, self.size) if r is not None]

    @property
    def metric_is_cost(self) -> bool:
        """Whether any measure is a cost field — the ``costs.view`` gate."""
        return any(r.metric_is_cost for r in self.measures)


async def resolve_points(
    db: AsyncSession, query: DashboardQuery, y: str, size: str | None
) -> ResolvedPoints:
    """Check a bubble query and resolve each of its measures. Raises
    ``DashboardQueryError`` with ``points_problem``'s or ``resolve_query``'s
    code."""
    problem = points_problem(query, y, size)
    if problem:
        raise DashboardQueryError(problem)
    return ResolvedPoints(
        x=await resolve_query(db, query),
        y=await resolve_query(db, measure_query(query, y)),
        size=await resolve_query(db, measure_query(query, size)) if size else None,
    )


async def run_points(
    db: AsyncSession,
    resolved: ResolvedPoints,
    read_scope: CardReadScope,
    *,
    top: int = DEFAULT_TOP,
    today: date | None = None,
) -> dict[str, Any]:
    """Read each measure card by card on one day and join them (``points_response``)."""
    day = today or datetime.now(timezone.utc).date()
    x = await card_values(db, resolved.x, read_scope, today=day)
    y = await card_values(db, resolved.y, read_scope, today=day)
    size = (
        await card_values(db, resolved.size, read_scope, today=day)
        if resolved.size is not None
        else None
    )
    fiscal = {**x.fiscal, **y.fiscal, **(size.fiscal if size else {})}
    return points_response(
        dimension_2=resolved.x.query.group_by_2,
        points=join_points(x.values, y.values, size.values if size else None, x.colors),
        labels=x.labels,
        top=top,
        fiscal=fiscal,
    )
