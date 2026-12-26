"""PPM — Portfolio-level dashboard KPIs, Gantt chart data, grouping options and
the data the board's Filters section matches on.

These handlers are thin: the board's rows, KPIs and groups are built by
``app.services.ppm_portfolio_service``, which the account-less portfolio portal
(``/web-portals/public/{slug}/ppm/portfolio``) shares. Keeping one builder is
what stops the authenticated and public boards drifting apart. The filter data
(``/filter-data``, authenticated only) is the reports' portfolio payload
(``app.services.portfolio_payload``) for the Initiative type, cost-redacted and
projected by ``ppm_portfolio_service.card_filter_payload``.

Authorization stays here, in the route layer — the service knows nothing about
users or permissions.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.models.card_type import CardType
from app.models.user import User
from app.schemas.ppm import PpmGanttItem, PpmGroupOption
from app.services import ppm_portfolio_service as portfolio
from app.services.card_read_scope import CardReadScope
from app.services.cost_redaction import redact_portfolio_costs
from app.services.permission_service import PermissionService
from app.services.portfolio_payload import build_portfolio_payload
from app.services.stakeholder_filter_data import with_stakeholder_filter_data

router = APIRouter(prefix="/reports/ppm", tags=["ppm-reports"])

#: The money a board row and its ``rollup`` carry under the same names.
_LINE_COSTS = ("capex_planned", "capex_actual", "opex_planned", "opex_actual")


def _withhold_board_costs(items: Sequence[PpmGanttItem], shown: set[str]) -> None:
    """Blank, in place, the costs of every row whose id is not in ``shown``,
    and the rolled-up costs of every row with such a row at or beneath it: a
    roll-up is one sum over everything beneath."""
    parents = {item.id: item.parent_id for item in items}
    closed: set[str] = set()
    for item in items:
        current = None if item.id in shown else item.id
        while current is not None and current not in closed:
            closed.add(current)
            current = parents[current]
    for item in items:
        if item.id not in shown:
            for name in ("cost_budget", "cost_actual", *_LINE_COSTS):
                setattr(item, name, None)
        if item.id in closed and item.rollup is not None:
            for name in _LINE_COSTS:
                setattr(item.rollup, name, None)


async def _shown_totals(
    db: AsyncSession, user: User, initiative_ids: Sequence[uuid.UUID]
) -> tuple[float | None, float | None]:
    """The portfolio's planned and actual totals over the initiatives whose
    costs ``user`` may see; ``None`` for both when that is none of them, which
    the board shows as no figure at all."""
    if await PermissionService.sees_all_costs(db, user):
        return await portfolio.sum_budget_actual(db, initiative_ids)
    shown = await PermissionService.card_ids_with_cost_access(db, user, initiative_ids)
    if not shown:
        return None, None
    return await portfolio.sum_budget_actual(db, list(shown))


@router.get("/group-options", response_model=list[PpmGroupOption])
async def ppm_group_options(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return card types that Initiative has relation types to (for grouping dropdown)."""
    await PermissionService.require_permission(db, user, "ppm.view")
    return await portfolio.build_group_options(db, read_scope=await CardReadScope.load(db, user))


@router.get("/dashboard")
async def ppm_dashboard(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "ppm.view")

    initiatives = await portfolio.load_initiatives(
        db, portfolio.PortfolioScope(), read_scope=await CardReadScope.load(db, user)
    )
    init_ids = [c.id for c in initiatives]
    latest = await portfolio.latest_reports(db, init_ids)
    dashboard = portfolio.build_dashboard(initiatives, latest, (0, 0))
    dashboard["total_budget"], dashboard["total_actual"] = await _shown_totals(db, user, init_ids)
    return dashboard


@router.get("/gantt", response_model=list[PpmGanttItem])
async def ppm_gantt(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    group_by: str | None = Query(
        None,
        description=(
            "Card type key to group by, or subtype:<key> to group every initiative "
            "under the top-most initiative of that Initiative subtype above it"
        ),
    ),
):
    await PermissionService.require_permission(db, user, "ppm.view")

    read_scope = await CardReadScope.load(db, user)
    initiatives = await portfolio.load_initiatives(
        db, portfolio.PortfolioScope(), read_scope=read_scope
    )
    init_ids = [c.id for c in initiatives]
    latest = await portfolio.latest_reports(db, init_ids)
    items = await portfolio.build_gantt_items(
        db, initiatives, latest, group_by=group_by, read_scope=read_scope
    )
    shown = await PermissionService.card_ids_with_cost_access(db, user, init_ids)
    _withhold_board_costs(items, {str(card_id) for card_id in shown})
    return items


@router.get("/filter-data")
async def ppm_filter_data(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """What the board's Filters section matches initiatives on: every initiative
    ``/gantt`` returns, with its relations, tags, subtype and attributes, plus the
    relation types, related cards and tag groups the filter options list.

    The same initiatives as ``/gantt``: ``build_portfolio_payload`` selects the
    ACTIVE cards of the type inside the reader's module read scope, as
    ``load_initiatives`` does, and neither consults the type's ``is_hidden``.
    Cost attributes go only to a reader who may see them. An install without an
    Initiative type gets the empty payload, never a 404. A reader who may see
    who is assigned to initiatives also gets each one's ``stakeholders`` and the
    ``stakeholder_roles`` / ``stakeholder_people`` the Stakeholders filter lists.
    """
    await PermissionService.require_permission(db, user, "ppm.view")
    read_scope = await CardReadScope.load(db, user)

    all_types = (await db.execute(select(CardType))).scalars().all()
    initiative_type = next((t for t in all_types if t.key == portfolio.INITIATIVE_TYPE), None)
    if initiative_type is None:
        return portfolio.empty_filter_payload()

    payload = await build_portfolio_payload(db, read_scope, initiative_type, all_types)
    payload = await redact_portfolio_costs(db, user, payload, initiative_type)
    return await with_stakeholder_filter_data(
        db, user, portfolio.card_filter_payload(payload), initiative_type.key
    )
