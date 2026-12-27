"""Shared builder for the PPM portfolio board.

Both the authenticated ``/reports/ppm/*`` routes and the account-less
``/web-portals/public/{slug}/ppm/portfolio`` endpoint are rendered from the very
same board component, so they are built here rather than in either route module.
Keeping one builder is what stops the two paths drifting — a field added for the
authenticated page can never quietly appear on the public one, because the public
shape is produced by an explicit, opt-in projection (``to_public_portfolio``)
rather than by subtracting fields from the internal one.

Nothing in this module knows about authentication. Permission checks stay in the
route layer; the public endpoint's redaction is expressed as data (``PpmPortalConfig``).
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from typing import TYPE_CHECKING, Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.ppm_cost_line import PpmBudgetLine, PpmCostLine
from app.models.ppm_status_report import PpmStatusReport
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder import Stakeholder
from app.models.tag import CardTag
from app.models.user import User
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.portfolio_payload import relations_in_effect_now

if TYPE_CHECKING:
    from app.services.card_read_scope import CardReadScope
from app.schemas.ppm import (
    PpmGanttItem,
    PpmGanttStakeholder,
    PpmGroupOption,
    PpmGroupRef,
    PpmRollup,
    PpmRollupOut,
    PpmRollupYear,
    PpmStatusReportOut,
    ReporterOut,
)
from app.schemas.ppm_public import (
    PpmPublicDashboard,
    PpmPublicGroup,
    PpmPublicGroupOption,
    PpmPublicItem,
    PpmPublicPerson,
    PpmPublicPortfolio,
    PpmPublicReport,
    PpmPublicRollup,
)
from app.services.card_lifecycle import collect_descendants
from app.services.ppm_rollup import (
    LinePresence,
    Rollup,
    anchor_groups,
    date_span,
    descendants_within,
    rollup_for_board,
    sum_by_year,
    sum_figures,
)

INITIATIVE_TYPE = "Initiative"

#: The only two stakeholder roles the portfolio board renders (the "PM" column
#: falls back from the first to the second). The public projection is narrowed to
#: these so publishing a portal never exposes an initiative's full roster.
BOARD_ROLE_KEYS = ("itProjectManager", "responsible")


# ── Scope ───────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class PortfolioScope:
    """Which initiatives are in scope.

    The default (all fields ``None``) is every ACTIVE Initiative — what the
    authenticated portfolio page has always shown. A web portal narrows it with
    the same preset filters every other portal uses.
    """

    subtypes: tuple[str, ...] | None = None
    tag_ids: tuple[uuid.UUID, ...] | None = None
    approval_statuses: tuple[str, ...] | None = None

    @classmethod
    def from_portal_filters(cls, filters: dict | None) -> "PortfolioScope":
        """Build a scope from a ``WebPortal.filters`` blob.

        Malformed values are ignored rather than raised — this feeds a public
        endpoint, and a bad preset must never surface as a 500.
        """
        f = filters or {}
        if not isinstance(f, dict):
            return cls()

        def _strs(key: str) -> tuple[str, ...] | None:
            raw = f.get(key)
            if not isinstance(raw, list) or not raw:
                return None
            vals = tuple(str(v) for v in raw if isinstance(v, (str, int)))
            return vals or None

        tag_ids: tuple[uuid.UUID, ...] | None = None
        raw_tags = f.get("tag_ids")
        if isinstance(raw_tags, list) and raw_tags:
            parsed: list[uuid.UUID] = []
            for tid in raw_tags:
                try:
                    parsed.append(uuid.UUID(str(tid)))
                except (ValueError, AttributeError, TypeError):
                    continue
            tag_ids = tuple(parsed) or None

        return cls(
            subtypes=_strs("subtypes"),
            tag_ids=tag_ids,
            approval_statuses=_strs("approval_statuses"),
        )


async def load_initiatives(
    db: AsyncSession, scope: PortfolioScope, *, read_scope: CardReadScope | None = None
) -> list[Card]:
    """Every ACTIVE Initiative card matching ``scope``.

    ``read_scope`` (authenticated callers) leaves out Initiatives hidden from
    the reader; the public portfolio portal passes none.
    """
    q = select(Card).where(Card.type == INITIATIVE_TYPE, Card.status == "ACTIVE")
    if read_scope is not None:
        q = q.where(*read_scope.where(Card, mode="module"))
    if scope.subtypes:
        q = q.where(Card.subtype.in_(scope.subtypes))
    if scope.approval_statuses:
        q = q.where(Card.approval_status.in_(scope.approval_statuses))
    if scope.tag_ids:
        tagged = select(CardTag.card_id).where(CardTag.tag_id.in_(scope.tag_ids))
        q = q.where(Card.id.in_(tagged))
    result = await db.execute(q)
    return list(result.scalars().all())


# ── Batch loaders ───────────────────────────────────────────────────────


async def latest_reports(
    db: AsyncSession, initiative_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, PpmStatusReport]:
    """The most recent status report per initiative.

    Note: ties on ``report_date`` within one initiative are resolved arbitrarily
    (the last row wins) — pre-existing behaviour, preserved deliberately.
    """
    if not initiative_ids:
        return {}
    sub = (
        select(
            PpmStatusReport.initiative_id,
            func.max(PpmStatusReport.report_date).label("max_date"),
        )
        .where(PpmStatusReport.initiative_id.in_(initiative_ids))
        .group_by(PpmStatusReport.initiative_id)
        .subquery()
    )
    result = await db.execute(
        select(PpmStatusReport).join(
            sub,
            (PpmStatusReport.initiative_id == sub.c.initiative_id)
            & (PpmStatusReport.report_date == sub.c.max_date),
        )
    )
    return {r.initiative_id: r for r in result.scalars().all()}


async def load_reporters(
    db: AsyncSession, reporter_ids: Sequence[uuid.UUID | None]
) -> dict[uuid.UUID, User]:
    """Batch-load report authors.

    Replaces a per-report ``SELECT User`` that ran inside the item loop.

    ``reporter_id`` is a nullable column — a status report can outlive the user
    who wrote it — so the parameter admits ``None`` and the ids are filtered
    here rather than at each call site.
    """
    ids = {rid for rid in reporter_ids if rid}
    if not ids:
        return {}
    result = await db.execute(select(User).where(User.id.in_(ids)))
    return {u.id: u for u in result.scalars().all()}


async def load_stakeholders(
    db: AsyncSession,
    initiative_ids: Sequence[uuid.UUID],
    *,
    role_keys: Sequence[str] | None = None,
) -> dict[uuid.UUID, list[tuple[Stakeholder, User]]]:
    """Batch-load stakeholders (with their user) per initiative.

    Replaces a per-card ``Stakeholder ⋈ User`` join that ran inside the item loop.
    The inner join is deliberate: a stakeholder row whose user has been deleted
    was already dropped before this extraction, and an outer join here would
    change the authenticated payload.
    """
    if not initiative_ids:
        return {}
    q = (
        select(Stakeholder, User)
        .join(User, Stakeholder.user_id == User.id)
        .where(Stakeholder.card_id.in_(initiative_ids))
    )
    if role_keys:
        q = q.where(Stakeholder.role.in_(role_keys))
    result = await db.execute(q)
    out: dict[uuid.UUID, list[tuple[Stakeholder, User]]] = defaultdict(list)
    for sh, u in result.all():
        out[sh.card_id].append((sh, u))
    return out


@dataclass(frozen=True)
class CostRows:
    """The two grouped PPM line queries, as ``(initiative_id, category, amount)`` rows.

    ``actual`` sums cost lines' actuals, ``budget`` budget lines' amounts. Loaded
    once by ``load_cost_rows`` and read by both ``cost_aggregates_from`` and
    ``cost_presence_from``, so a caller that needs the figures and which kind of
    line exists pays for the two queries once.
    """

    actual: list[tuple[uuid.UUID, str, float]]
    budget: list[tuple[uuid.UUID, str, float]]


async def load_cost_rows(db: AsyncSession, initiative_ids: Sequence[uuid.UUID]) -> CostRows:
    """Per initiative and category: the summed cost-line actuals and budget amounts."""
    if not initiative_ids:
        return CostRows(actual=[], budget=[])
    cost_result = await db.execute(
        select(
            PpmCostLine.initiative_id,
            PpmCostLine.category,
            func.coalesce(func.sum(PpmCostLine.actual), 0).label("actual"),
        )
        .where(PpmCostLine.initiative_id.in_(initiative_ids))
        .group_by(PpmCostLine.initiative_id, PpmCostLine.category)
    )
    budget_result = await db.execute(
        select(
            PpmBudgetLine.initiative_id,
            PpmBudgetLine.category,
            func.coalesce(func.sum(PpmBudgetLine.amount), 0).label("amount"),
        )
        .where(PpmBudgetLine.initiative_id.in_(initiative_ids))
        .group_by(PpmBudgetLine.initiative_id, PpmBudgetLine.category)
    )
    return CostRows(
        actual=[(r[0], r[1], float(r[2])) for r in cost_result.all()],
        budget=[(r[0], r[1], float(r[2])) for r in budget_result.all()],
    )


def cost_aggregates_from(rows: CostRows) -> dict[uuid.UUID, dict[str, float]]:
    """Per-initiative capex/opex planned + actual; keyed when either kind of line exists."""

    def _blank() -> dict[str, float]:
        return {"capex_planned": 0, "capex_actual": 0, "opex_planned": 0, "opex_actual": 0}

    agg: dict[uuid.UUID, dict[str, float]] = {}
    for initiative_id, category, amount in rows.actual:
        agg.setdefault(initiative_id, _blank())[f"{category}_actual"] = amount
    for initiative_id, category, amount in rows.budget:
        agg.setdefault(initiative_id, _blank())[f"{category}_planned"] = amount
    return agg


def cost_presence_from(rows: CostRows) -> dict[uuid.UUID, LinePresence]:
    """Which kinds of line each initiative has; keyed like ``cost_aggregates_from``."""
    with_cost = {r[0] for r in rows.actual}
    with_budget = {r[0] for r in rows.budget}
    return {i: LinePresence(i in with_budget, i in with_cost) for i in with_cost | with_budget}


async def sum_budget_actual(
    db: AsyncSession, initiative_ids: Sequence[uuid.UUID]
) -> tuple[float, float]:
    """Portfolio-wide (planned, actual) totals across the PPM cost tables."""
    if not initiative_ids:
        return 0.0, 0.0
    budget_sum = await db.execute(
        select(func.coalesce(func.sum(PpmBudgetLine.amount), 0)).where(
            PpmBudgetLine.initiative_id.in_(initiative_ids)
        )
    )
    actual_sum = await db.execute(
        select(func.coalesce(func.sum(PpmCostLine.actual), 0)).where(
            PpmCostLine.initiative_id.in_(initiative_ids)
        )
    )
    return float(budget_sum.scalar() or 0), float(actual_sum.scalar() or 0)


async def build_initiative_rollup(
    db: AsyncSession, root: Card, read_scope: CardReadScope
) -> PpmRollupOut:
    """What the initiatives beneath ``root`` add up to, for its Overview and cost tabs.

    Always over the descendants alone — the totals, the count, the date span and
    the per-fiscal-year split. Beside them, ``has_budget_lines`` /
    ``has_cost_lines`` say whether ``root`` itself has lines of each kind, which
    is what the tabs read to decide which side they show derived. Only ACTIVE
    Initiative cards the reader may see count, and a hidden or archived
    initiative breaks the chain beneath it: its children are not reached
    through it, the same rule the board follows.
    """
    # calculation_ppm imports this module (``latest_reports``), so it is
    # imported here rather than at the top.
    from app.services.calculation_ppm import build_ppm_map, get_fiscal_year_start

    candidate_ids = await collect_descendants(db, root.id)
    parents: dict[uuid.UUID, uuid.UUID | None] = {root.id: None}
    dates: dict[uuid.UUID, tuple[str | None, str | None]] = {}
    if candidate_ids:
        rows = await db.execute(
            select(Card.id, Card.parent_id, Card.attributes).where(
                Card.id.in_(candidate_ids),
                Card.type == INITIATIVE_TYPE,
                Card.status == "ACTIVE",
                *read_scope.where(Card, mode="module"),
            )
        )
        for card_id, parent_id, attrs in rows.all():
            parents[card_id] = parent_id
            dates[card_id] = ((attrs or {}).get("startDate"), (attrs or {}).get("endDate"))
    ids = descendants_within(parents, root.id)
    cost_rows = await load_cost_rows(db, [root.id, *ids])
    own = cost_presence_from(cost_rows).get(root.id, LinePresence(False, False))
    aggregates = cost_aggregates_from(cost_rows)
    figures = sum_figures(ids, aggregates)
    start, end = date_span(ids, dates)
    ppm_map = await build_ppm_map(db, ids, start_month=await get_fiscal_year_start(db))
    return PpmRollupOut(
        descendant_count=len(ids),
        **figures,
        total_planned=figures["capex_planned"] + figures["opex_planned"],
        total_actual=figures["capex_actual"] + figures["opex_actual"],
        start_date=start,
        end_date=end,
        has_budget_lines=own.has_budget,
        has_cost_lines=own.has_cost,
        by_year=[PpmRollupYear(**entry) for entry in sum_by_year(ppm_map.values())],
    )


# ── Grouping ────────────────────────────────────────────────────────────

#: A ``group_by`` value that groups the board by an Initiative subtype rather than
#: by a related card type: ``subtype:program`` puts every initiative under the
#: top-most Program above it (see ``ppm_rollup.anchor_groups``).
SUBTYPE_GROUP_PREFIX = "subtype:"


def subtype_group_key(group_by: str | None) -> str | None:
    """The subtype key a ``subtype:<key>`` value names, else ``None``."""
    if group_by and group_by.startswith(SUBTYPE_GROUP_PREFIX):
        return group_by[len(SUBTYPE_GROUP_PREFIX) :]
    return None


async def build_group_map(
    db: AsyncSession,
    initiative_ids: Sequence[uuid.UUID],
    group_by: str,
    *,
    read_scope: CardReadScope | None = None,
) -> dict[uuid.UUID, list[tuple[uuid.UUID, str]]]:
    """Map initiative id → every (group card id, group card name) it belongs to.

    An initiative belongs to the group of **every** card of type ``group_by`` it is
    related to now — an initiative related to two Applications is listed under both
    (#1452). A card reached through several relation types is one group. A group
    card hidden from the reader (``read_scope``), archived, or of a hidden card
    type is not a group, because a heading publishes its name: an initiative with
    no other group falls to the ungrouped bucket.

    The groups are ordered by relation type (``sort_order`` then key, so the order
    never falls out of row order, which is not stable), then by name and id; the
    first is what a client reading a single ``group_id`` gets.
    """
    if not initiative_ids:
        return {}
    rt_result = await db.execute(
        select(RelationType).where(
            RelationType.is_hidden.is_(False),
            or_(
                (RelationType.source_type_key == INITIATIVE_TYPE)
                & (RelationType.target_type_key == group_by),
                (RelationType.source_type_key == group_by)
                & (RelationType.target_type_key == INITIATIVE_TYPE),
            ),
        )
    )
    rel_types = rt_result.scalars().all()
    if not rel_types:
        return {}

    # Several relation types may connect Initiative to the grouping type (the
    # metamodel allows any number per ordered pair); they decide the groups' order.
    rel_types = sorted(rel_types, key=lambda rt: (rt.sort_order or 0, rt.key))
    rt_priority = {rt.key: i for i, rt in enumerate(rel_types)}
    rt_keys = [rt.key for rt in rel_types]
    rel_result = await db.execute(
        select(Relation).where(
            Relation.type.in_(rt_keys),
            or_(
                Relation.source_id.in_(initiative_ids),
                Relation.target_id.in_(initiative_ids),
            ),
            # An initiative is grouped by what it is related to now.
            lifecycle_in_effect_sql(Relation),
        )
    )
    relations = rel_result.scalars().all()

    source_is_initiative = {rt.key: rt.source_type_key == INITIATIVE_TYPE for rt in rel_types}

    def _ends(rel: Relation) -> tuple[uuid.UUID, uuid.UUID]:
        """(initiative id, group card id) of a relation."""
        if source_is_initiative[rel.type]:
            return rel.source_id, rel.target_id
        return rel.target_id, rel.source_id

    hidden_groups: set[uuid.UUID] = set()
    if read_scope is not None:
        hidden_groups = await read_scope.hidden_card_ids(
            db, {_ends(rel)[1] for rel in relations}, mode="module"
        )
    # initiative → group card → the best (lowest) relation-type rank reaching it.
    ranks: dict[uuid.UUID, dict[uuid.UUID, int]] = defaultdict(dict)
    for rel in relations:
        init_id, group_id = _ends(rel)
        if group_id in hidden_groups:
            continue
        rank = rt_priority[rel.type]
        per_init = ranks[init_id]
        per_init[group_id] = min(rank, per_init.get(group_id, rank))

    group_card_ids = {gid for per_init in ranks.values() for gid in per_init}
    if not group_card_ids:
        return {}
    gc_result = await db.execute(
        select(Card.id, Card.name)
        .join(CardType, CardType.key == Card.type)
        .where(
            Card.id.in_(group_card_ids),
            Card.status == "ACTIVE",
            CardType.is_hidden.is_(False),
        )
    )
    group_names = {row[0]: row[1] for row in gc_result.all()}

    # A group card the query above left out (archived, of a hidden type, deleted
    # between the two reads) is dropped, not invented.
    return {
        init_id: [
            (gid, group_names[gid])
            for gid in sorted(
                (gid for gid in per_init if gid in group_names),
                key=lambda gid: (per_init[gid], group_names[gid].casefold(), str(gid)),
            )
        ]
        for init_id, per_init in ranks.items()
    }


async def build_group_options(
    db: AsyncSession, *, read_scope: CardReadScope | None = None
) -> list[PpmGroupOption]:
    """Card types Initiative can be grouped by, carrying their metamodel entity.

    ``label`` and ``translations`` come from the ``CardType`` row so the client
    can resolve the display name with the shared label resolvers. Emitting the
    raw key as the label (the previous behaviour) leaked internal slugs into the
    grouping dropdown whenever the caller had no metamodel to look them up in.
    A hidden card type, or a key no card type has, is not offered.
    """
    result = await db.execute(
        select(RelationType).where(
            RelationType.is_hidden.is_(False),
            or_(
                RelationType.source_type_key == INITIATIVE_TYPE,
                RelationType.target_type_key == INITIATIVE_TYPE,
            ),
        )
    )
    rel_types = result.scalars().all()

    seen: set[str] = set()
    for rt in rel_types:
        other = rt.target_type_key if rt.source_type_key == INITIATIVE_TYPE else rt.source_type_key
        if other and other != INITIATIVE_TYPE:
            if read_scope is not None and not read_scope.type_readable(other, mode="module"):
                continue
            seen.add(other)
    if not seen:
        return []

    ct_result = await db.execute(
        select(CardType).where(CardType.key.in_(seen), CardType.is_hidden.is_(False))
    )
    options = [
        PpmGroupOption(
            type_key=ct.key,
            type_label=ct.label or ct.key,
            translations=ct.translations or {},
            icon=ct.icon,
            color=ct.color,
        )
        for ct in ct_result.scalars().all()
    ]
    return sorted(options, key=lambda o: o.type_label)


def offered_group_by(group_by: str | None, options: Sequence[PpmGroupOption]) -> str | None:
    """The grouping a public board applies: ``group_by`` when it is offered, else ``None``.

    On the account-less board the visitor picks the value, and a group heading
    publishes a card's name. So only a card type among ``options`` groups it; a
    hidden or unknown type, or Initiative itself (whose groups would name
    initiatives the portal filters out), is no grouping. A ``subtype:<key>`` value
    passes: it is decided over the board's own rows and can name nothing else.
    """
    if subtype_group_key(group_by) is not None:
        return group_by
    return group_by if group_by in {o.type_key for o in options} else None


# ── Internal (authenticated) shapes ─────────────────────────────────────


def rollup_out(rollup: Rollup | None) -> PpmRollup | None:
    """The board's ``rollup`` field for one row, or ``None`` for a leaf."""
    if rollup is None:
        return None
    planned = rollup.planned or {}
    actual = rollup.actual or {}
    return PpmRollup(
        descendant_count=rollup.descendant_count,
        capex_planned=planned.get("capex_planned"),
        capex_actual=actual.get("capex_actual"),
        opex_planned=planned.get("opex_planned"),
        opex_actual=actual.get("opex_actual"),
        start_date=rollup.start_date,
        end_date=rollup.end_date,
    )


async def build_gantt_items(
    db: AsyncSession,
    initiatives: Sequence[Card],
    latest: dict[uuid.UUID, PpmStatusReport],
    *,
    group_by: str | None = None,
    role_keys: Sequence[str] | None = None,
    allow_email_fallback: bool = True,
    read_scope: CardReadScope | None = None,
) -> list[PpmGanttItem]:
    """Build the full (unredacted) board rows. Used directly by the authed route.

    ``allow_email_fallback`` exists because a user with a blank display name is
    identified by their **email** on the authenticated board, and that collapse
    happens here — before any redaction downstream could tell a real name from an
    address. The public caller passes ``False``, so an unnamed user yields an
    empty name and is dropped by the projection rather than published by address.
    """
    init_ids = [c.id for c in initiatives]

    def _name(u: User) -> str:
        return (u.display_name or u.email) if allow_email_fallback else (u.display_name or "")

    # A parent is named only when it is itself a row on this board. The rows
    # already carry the caller's scope (the read scope here, a portal's
    # PortfolioScope on the public board), so this one rule keeps a hidden or
    # archived parent's id out of the payload and lets a portal publish a
    # parent only when that parent is published too.
    on_board = {c.id for c in initiatives}
    parents = {c.id: (c.parent_id if c.parent_id in on_board else None) for c in initiatives}

    # Grouping by an Initiative subtype is decided over these same rows — the
    # top-most initiative of that subtype on each row's on-board chain names its
    # group — so it costs no query and a hidden or archived intermediate breaks
    # the chain exactly as it breaks ``parent_id``. It runs before the
    # relation-based branch, which would take ``subtype:…`` for a type key.
    subtype_key = subtype_group_key(group_by)
    anchors: dict[uuid.UUID, uuid.UUID] = {}
    if subtype_key is not None:
        anchors = anchor_groups(parents, {c.id: c.subtype for c in initiatives}, subtype_key)
        names = {c.id: c.name for c in initiatives}
        group_map = {i: [(a, names[a])] for i, a in anchors.items()}
    elif group_by:
        group_map = await build_group_map(db, init_ids, group_by, read_scope=read_scope)
    else:
        group_map = {}
    cost_rows = await load_cost_rows(db, init_ids)
    cost_agg = cost_aggregates_from(cost_rows)
    reporters = await load_reporters(db, [r.reporter_id for r in latest.values()])
    stakeholder_map = await load_stakeholders(db, init_ids, role_keys=role_keys)

    # A parent without budget lines, cost lines or dates of its own shows what
    # the rows beneath it add up to, each of the three decided on its own.
    # Computed over these same rows, so a hidden or archived child adds nothing,
    # and in memory, so the portal's query budget is untouched.
    # The row's own capex/opex/dates stay as recorded: group totals and the KPI
    # bar sum those, so every figure is counted once.
    rollups = rollup_for_board(
        parents,
        cost_agg,
        cost_presence_from(cost_rows),
        {
            c.id: ((c.attributes or {}).get("startDate"), (c.attributes or {}).get("endDate"))
            for c in initiatives
        },
    )

    items: list[PpmGanttItem] = []
    for card in initiatives:
        attrs = card.attributes or {}
        report = latest.get(card.id)
        report_out = None
        if report:
            u = reporters.get(report.reporter_id) if report.reporter_id else None
            report_out = PpmStatusReportOut(
                id=str(report.id),
                initiative_id=str(report.initiative_id),
                reporter_id=str(report.reporter_id) if report.reporter_id else None,
                reporter=(ReporterOut(id=str(u.id), display_name=_name(u)) if u else None),
                report_date=report.report_date,
                schedule_health=report.schedule_health,
                cost_health=report.cost_health,
                scope_health=report.scope_health,
                summary=report.summary,
                accomplishments=report.accomplishments,
                next_steps=report.next_steps,
                created_at=report.created_at,
                updated_at=report.updated_at,
            )

        groups = [PpmGroupRef(id=str(gid), name=gname) for gid, gname in group_map.get(card.id, [])]
        costs = cost_agg.get(card.id, {})

        items.append(
            PpmGanttItem(
                id=str(card.id),
                name=card.name,
                subtype=card.subtype,
                status=attrs.get("initiativeStatus"),
                parent_id=str(card.parent_id) if card.parent_id in on_board else None,
                start_date=attrs.get("startDate"),
                end_date=attrs.get("endDate"),
                cost_budget=float(attrs.get("costBudget") or 0) or None,
                cost_actual=float(attrs.get("costActual") or 0) or None,
                capex_planned=costs.get("capex_planned", 0),
                capex_actual=costs.get("capex_actual", 0),
                opex_planned=costs.get("opex_planned", 0),
                opex_actual=costs.get("opex_actual", 0),
                groups=groups,
                group_id=groups[0].id if groups else None,
                group_name=groups[0].name if groups else None,
                group_anchor=anchors.get(card.id) == card.id,
                latest_report=report_out,
                latest_report_id=str(report.id) if report else None,
                stakeholders=[
                    PpmGanttStakeholder(
                        user_id=str(sh.user_id),
                        display_name=_name(u),
                        role_key=sh.role,
                    )
                    for sh, u in stakeholder_map.get(card.id, [])
                ],
                rollup=rollup_out(rollups.get(card.id)),
            )
        )
    return items


def build_dashboard(
    initiatives: Sequence[Card],
    latest: dict[uuid.UUID, PpmStatusReport],
    totals: tuple[float, float],
) -> dict:
    """Portfolio KPI rollup."""
    by_subtype: dict[str, int] = {}
    by_status: dict[str, int] = {}
    health_schedule = {"onTrack": 0, "atRisk": 0, "offTrack": 0, "noReport": 0}
    health_cost = {"onTrack": 0, "atRisk": 0, "offTrack": 0, "noReport": 0}
    health_scope = {"onTrack": 0, "atRisk": 0, "offTrack": 0, "noReport": 0}

    for card in initiatives:
        sub = card.subtype or "Other"
        by_subtype[sub] = by_subtype.get(sub, 0) + 1
        init_status = (card.attributes or {}).get("initiativeStatus", "Unknown")
        by_status[init_status] = by_status.get(init_status, 0) + 1

        report = latest.get(card.id)
        if report:
            health_schedule[report.schedule_health] += 1
            health_cost[report.cost_health] += 1
            health_scope[report.scope_health] += 1
        else:
            health_schedule["noReport"] += 1
            health_cost["noReport"] += 1
            health_scope["noReport"] += 1

    total_budget, total_actual = totals
    return {
        "total_initiatives": len(initiatives),
        "by_subtype": by_subtype,
        "by_status": by_status,
        "total_budget": total_budget,
        "total_actual": total_actual,
        "health_schedule": health_schedule,
        "health_cost": health_cost,
        "health_scope": health_scope,
    }


# ── Public (account-less) projection ────────────────────────────────────


@dataclass(frozen=True)
class PpmPortalConfig:
    """What a portfolio portal is allowed to publish.

    Read from ``WebPortal.card_config["ppm"]``. Anything missing or malformed
    falls back to the defaults below rather than raising — this parses
    admin-authored JSONB on a public request path. Money and names are off by
    default: a portal publishes either only when its config says ``true``.
    """

    show_costs: bool = False
    show_people: bool = False
    show_report_narrative: bool = True

    @classmethod
    def from_card_config(cls, card_config: dict | None) -> "PpmPortalConfig":
        cfg = (card_config or {}).get("ppm") if isinstance(card_config, dict) else None
        if not isinstance(cfg, dict):
            return cls()
        d = cls()

        def _flag(key: str, default: bool) -> bool:
            v = cfg.get(key, default)
            return v if isinstance(v, bool) else default

        return cls(
            show_costs=_flag("show_costs", d.show_costs),
            show_people=_flag("show_people", d.show_people),
            show_report_narrative=_flag("show_report_narrative", d.show_report_narrative),
        )


def _public_person(display_name: str | None, role_key: str | None = None) -> PpmPublicPerson | None:
    """A named person for the public payload, or ``None``.

    An unnamed user is omitted entirely rather than identified by their email
    address. This is the second half of the guard: ``build_gantt_items`` is
    called with ``allow_email_fallback=False`` so such a user reaches here with
    an empty name in the first place.
    """
    if not display_name or not display_name.strip():
        return None
    return PpmPublicPerson(display_name=display_name, role_key=role_key)


def public_rollup(rollup: PpmRollup | None, *, show_costs: bool) -> PpmPublicRollup | None:
    """A row's roll-up for the public board; the cost quartet only with ``show_costs``."""
    if rollup is None:
        return None
    return PpmPublicRollup(
        descendant_count=rollup.descendant_count,
        capex_planned=rollup.capex_planned if show_costs else None,
        capex_actual=rollup.capex_actual if show_costs else None,
        opex_planned=rollup.opex_planned if show_costs else None,
        opex_actual=rollup.opex_actual if show_costs else None,
        start_date=rollup.start_date,
        end_date=rollup.end_date,
    )


def to_public_portfolio(
    items: Sequence[PpmGanttItem],
    dashboard: dict,
    group_options: Sequence[PpmGroupOption],
    *,
    cfg: PpmPortalConfig,
    group_by: str | None,
) -> PpmPublicPortfolio:
    """Project the internal board onto the account-less public shape.

    This is an **opt-in** projection built field by field, not a filter that
    removes known-sensitive keys — a subtractive filter fails open, publishing
    whatever field someone adds to ``PpmGanttItem`` next.

    Three things are dropped unconditionally, whatever ``cfg`` says:

    * **User emails.** The caller builds the rows with
      ``allow_email_fallback=False``, so an unnamed user arrives with an empty
      name and ``_public_person`` drops them rather than publishing an address.
      Both halves are needed: the fallback collapses name and email into one
      field, so redaction alone could not tell them apart afterwards.
    * **``cost_budget`` / ``cost_actual``.** These are ``type: "cost"`` metamodel
      attributes on the Initiative card, and public portals always strip
      cost-typed fields (see ``get_public_portal``). ``show_costs`` governs only
      ``capex_*``/``opex_*``/``total_budget``, which are aggregates of the
      ``ppm_cost_lines``/``ppm_budget_lines`` tables — not card attributes, and
      so genuinely outside that invariant. The board renders neither of the two
      card attributes anyway.
    * **Identifiers other than the board's own rows.** ``group_id`` and every id
      in ``groups`` become an opaque per-response token, one per group card, so
      two rows sharing a group share its token (under a subtype grouping the
      anchor's own id, tokenised like every other group id, so ``group_anchor``
      names no new identifier), and ``latest_report_id`` / ``reporter_id`` /
      ``user_id`` are not emitted at all. The initiative ``id`` *is* a real card
      UUID because a portfolio portal links its rows to ``/ppm/{id}`` behind the
      login wall. ``parent_id`` is published so the board can nest its rows, and
      ``build_gantt_items`` sets it only when the parent is itself a row of this
      response — so it only ever repeats an ``id`` the payload already carries,
      and a parent the portal does not publish reads ``null``.

    ``rollup`` carries no identifier either. It is computed over the rows of this
    response, so an initiative outside the portal's filters adds nothing to a
    parent's derived figures or dates; its cost quartet follows ``show_costs``
    like the row's own costs, and its dates and count are published like the
    row's own dates.
    """
    group_tokens: dict[str, str] = {}

    public_items: list[PpmPublicItem] = []
    for it in items:
        public_groups = [
            PpmPublicGroup(id=group_tokens.setdefault(g.id, f"g{len(group_tokens)}"), name=g.name)
            for g in it.groups
        ]

        report: PpmPublicReport | None = None
        if it.latest_report is not None:
            r = it.latest_report
            report = PpmPublicReport(
                report_date=r.report_date,
                schedule_health=r.schedule_health,
                cost_health=r.cost_health,
                scope_health=r.scope_health,
                reporter=(
                    _public_person(r.reporter.display_name)
                    if (cfg.show_people and r.reporter)
                    else None
                ),
                summary=r.summary if cfg.show_report_narrative else None,
                accomplishments=r.accomplishments if cfg.show_report_narrative else None,
                next_steps=r.next_steps if cfg.show_report_narrative else None,
            )

        people: list[PpmPublicPerson] = []
        if cfg.show_people:
            for sh in it.stakeholders:
                if sh.role_key not in BOARD_ROLE_KEYS:
                    continue
                person = _public_person(sh.display_name, sh.role_key)
                if person:
                    people.append(person)

        public_items.append(
            PpmPublicItem(
                id=it.id,
                name=it.name,
                subtype=it.subtype,
                parent_id=it.parent_id,
                start_date=it.start_date,
                end_date=it.end_date,
                groups=public_groups,
                group_id=public_groups[0].id if public_groups else None,
                group_name=public_groups[0].name if public_groups else None,
                group_anchor=it.group_anchor,
                capex_planned=it.capex_planned if cfg.show_costs else None,
                capex_actual=it.capex_actual if cfg.show_costs else None,
                opex_planned=it.opex_planned if cfg.show_costs else None,
                opex_actual=it.opex_actual if cfg.show_costs else None,
                stakeholders=people,
                latest_report=report,
                rollup=public_rollup(it.rollup, show_costs=cfg.show_costs),
            )
        )

    return PpmPublicPortfolio(
        group_by=group_by,
        group_options=[
            PpmPublicGroupOption(
                type_key=o.type_key,
                label=o.type_label,
                translations=o.translations,
                icon=o.icon,
                color=o.color,
            )
            for o in group_options
        ],
        dashboard=PpmPublicDashboard(
            total_initiatives=dashboard.get("total_initiatives", 0),
            health_schedule=dashboard.get("health_schedule", {}),
            total_budget=dashboard.get("total_budget") if cfg.show_costs else None,
        ),
        items=public_items,
    )


# ── Board filters ───────────────────────────────────────────────────────

#: What the board's Filters section reads from each initiative: the reports'
#: client-side matcher needs the relations (with their side), the tags, the
#: subtype and the attributes. Lifecycle and the legacy ``org_ids`` stay out.
FILTER_ITEM_KEYS = ("id", "name", "subtype", "attributes", "relations", "tag_ids")


def card_filter_payload(payload: dict) -> dict:
    """The board's filter data, projected from a ``build_portfolio_payload``
    result for the Initiative type (already cost-redacted by the caller).

    Opt-in like ``to_public_portfolio``: only the keys the matcher reads go
    out. ``fields_schema`` and ``organizations`` are dropped — the facet fields
    come from the metamodel the client already holds.
    """
    return {
        "items": [_filter_item(item) for item in payload["items"]],
        "relation_types": payload["relation_types"],
        "groupable_types": payload["groupable_types"],
        "tag_groups": payload["tag_groups"],
    }


def _filter_item(item: dict) -> dict:
    """One initiative's filter data. The board is the portfolio NOW, so a
    relation not in effect today by its own dates matches no filter, and the
    dates themselves stay behind — the board has no time travel to spend them on.
    """
    out = {key: item[key] for key in FILTER_ITEM_KEYS}
    out["relations"] = relations_in_effect_now(item["relations"])
    return out


def empty_filter_payload() -> dict:
    """The filter data of an install without an Initiative card type."""
    return {"items": [], "relation_types": [], "groupable_types": {}, "tag_groups": []}
