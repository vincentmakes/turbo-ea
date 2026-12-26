from __future__ import annotations

import json
import logging
import re
import uuid
from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, selectinload

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.card_type import CardType
from app.models.event import Event
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.sso_invitation import SsoInvitation
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.survey import SurveyResponse
from app.models.tag import CardTag, Tag, TagGroup
from app.models.todo import Todo
from app.models.user import User
from app.models.user_favorite import UserFavorite
from app.services.card_flags import (
    EOL_BUCKETS,
    connected_card_ids,
    eol_bucket_condition,
    eol_type_keys,
    has_eol_coverage,
    has_eol_link,
    has_manual_eol,
    orphaned_condition,
    stakeholder_condition,
    stale_condition,
    stale_cutoff,
)
from app.services.card_logo_service import logo_updated_map
from app.services.card_read_scope import (
    CardReadScope,
    event_read_filters,
    scrub_event_payloads,
)
from app.services.cost_attribution import (
    SPLIT,
    attribute_related_costs,
    distinct_total,
    group_costs,
    link_counts,
    parse_attribution,
    primary_group,
    split_share,
)
from app.services.cost_field_filter import cost_field_keys_from_card_schema
from app.services.cost_redaction import (
    card_cost_redaction_map,
    redact_portfolio_costs,
    redacted_attributes,
    relation_cost_redaction_map,
    types_showing_costs,
    without_cost_keys,
)
from app.services.cost_value import cost_value
from app.services.dashboard_query import DIMENSION_FIELD_TYPES
from app.services.data_quality_bands import DQ_BAND_BOUNDS, band_of, dq_band_condition
from app.services.document_event_scope import document_event_read_filters
from app.services.eol_custom_service import is_custom_product, load_custom_cycles
from app.services.eol_service import (
    eol_status,
    fetch_cycles_for_products,
    find_cycle,
    manual_eol_status,
)
from app.services.event_cost_scrub import scrub_event_costs
from app.services.fiscal_year import current_fiscal_year, get_fiscal_year_start
from app.services.kpi_snapshot_service import (
    compute_trend_block,
    get_comparison_snapshot,
)
from app.services.lifecycle import (
    current_lifecycle_phase,
    is_live_in_fiscal_year,
    lifecycle_breadth,
    lifecycle_in_effect_sql,
    link_keys_in_effect,
    live_relations_in_fiscal_year,
)
from app.services.permission_service import PermissionService
from app.services.portfolio_payload import (
    build_portfolio_payload,
    dated_relations_by_card,
    roadmap_from_portfolio,
    roadmap_rows,
)
from app.services.ppm_fiscal_costs import load_fiscal_costs
from app.services.stakeholder_filter_data import with_stakeholder_filter_data

router = APIRouter(prefix="/reports", tags=["reports"])

log = logging.getLogger(__name__)


def _current_lifecycle_phase(lifecycle: dict | None) -> str | None:
    """Determine which lifecycle phase a card is currently in based on dates.

    Thin alias kept for the call sites in this module — the implementation
    moved to `services/lifecycle.py` when the descendant relation roll-up
    needed the same phase precedence to sort by.
    """
    return current_lifecycle_phase(lifecycle)


@router.get("/dashboard")
async def dashboard(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    # Every aggregate below counts only the cards the caller may read.
    read_scope = await CardReadScope.load(db, user)
    readable = read_scope.where(Card, mode="module")
    # Count by type
    type_counts = await db.execute(
        select(Card.type, func.count(Card.id))
        .where(Card.status == "ACTIVE", *readable)
        .group_by(Card.type)
    )
    by_type = {row[0]: row[1] for row in type_counts.all()}

    # Total
    total = sum(by_type.values())

    # Average completion
    avg_result = await db.execute(
        select(func.avg(Card.data_quality)).where(Card.status == "ACTIVE", *readable)
    )
    avg_data_quality = avg_result.scalar() or 0

    # Approval status distribution
    status_counts = await db.execute(
        select(Card.approval_status, func.count(Card.id))
        .where(Card.status == "ACTIVE", *readable)
        .group_by(Card.approval_status)
    )
    statuses = {row[0]: row[1] for row in status_counts.all()}

    # Data quality distribution (buckets) – computed in SQL
    dq_result = await db.execute(
        select(
            func.sum(case((Card.data_quality < 25, 1), else_=0)).label("dq_0_25"),
            func.sum(case((Card.data_quality.between(25, 49.999), 1), else_=0)).label("dq_25_50"),
            func.sum(case((Card.data_quality.between(50, 74.999), 1), else_=0)).label("dq_50_75"),
            func.sum(case((Card.data_quality >= 75, 1), else_=0)).label("dq_75_100"),
        ).where(Card.status == "ACTIVE", *readable)
    )
    dq_row = dq_result.one()
    data_quality_dist = {
        "0-25": dq_row.dq_0_25 or 0,
        "25-50": dq_row.dq_25_50 or 0,
        "50-75": dq_row.dq_50_75 or 0,
        "75-100": dq_row.dq_75_100 or 0,
    }

    # Lifecycle phase distribution
    lifecycle_result = await db.execute(
        select(Card.lifecycle).where(Card.status == "ACTIVE", *readable)
    )
    lifecycle_dist: dict[str, int] = {
        "plan": 0,
        "phaseIn": 0,
        "active": 0,
        "phaseOut": 0,
        "endOfLife": 0,
        "none": 0,
    }
    for (lc,) in lifecycle_result.all():
        phase = _current_lifecycle_phase(lc)
        if phase and phase in lifecycle_dist:
            lifecycle_dist[phase] += 1
        else:
            lifecycle_dist["none"] += 1

    # Recent events. Many event payloads (`card.updated`, approval changes)
    # don't include the card name in `data`, so we resolve names server-side
    # in a single batch lookup keyed on `card_id` to keep the dashboard's
    # Recent Activity panel readable without extra round-trips.
    events_result = await db.execute(
        select(Event)
        # Recent Activity is landscape activity, card-less or not (a SoAW
        # signature, a rollback). ``ops.*`` events are operator actions on the
        # instance itself and would show a viewer what admins did, so they are
        # the one family left out. Decision and SoAW events name the document,
        # so they reach only a reader who may open it.
        .where(
            ~Event.event_type.startswith("ops.", autoescape=True),
            *event_read_filters(read_scope),
            *await document_event_read_filters(db, user),
        )
        .options(selectinload(Event.user))
        .order_by(Event.created_at.desc())
        .limit(20)
    )
    events_list = list(events_result.scalars().all())
    referenced_card_ids = {e.card_id for e in events_list if e.card_id is not None}
    name_by_card_id: dict[uuid.UUID, str] = {}
    if referenced_card_ids:
        card_rows = await db.execute(
            select(Card.id, Card.name).where(Card.id.in_(referenced_card_ids))
        )
        name_by_card_id = {cid: name for cid, name in card_rows.all()}

    def _resolve_name(e: Event) -> str | None:
        data_name = (e.data or {}).get("name") if isinstance(e.data, dict) else None
        if isinstance(data_name, str) and data_name:
            return data_name
        if e.card_id is not None:
            return name_by_card_id.get(e.card_id)
        return None

    payloads = await scrub_event_payloads(db, read_scope, [e.data for e in events_list])
    payloads = await scrub_event_costs(
        db, user, [(e.card_id, data) for e, data in zip(events_list, payloads)]
    )
    recent_events = [
        {
            "id": str(e.id),
            "card_id": str(e.card_id) if e.card_id else None,
            "card_name": _resolve_name(e),
            "event_type": e.event_type,
            "data": data,
            "user_display_name": e.user.display_name if e.user else None,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e, data in zip(events_list, payloads)
    ]

    # Trend indicators vs ~30 days ago (cold-start safe — returns nulls when
    # no comparable snapshot exists).
    avg_dq_rounded = round(avg_data_quality, 1)
    current_kpis = {
        "total_cards": total,
        "avg_data_quality": avg_dq_rounded,
        "approved_count": statuses.get("APPROVED", 0),
        "broken_count": statuses.get("BROKEN", 0),
    }
    # KPI snapshots are landscape-wide: comparing a restricted reader's totals
    # against them would show a "trend" that is only the hidden cards.
    if read_scope.is_unrestricted(mode="module"):
        previous_snapshot = await get_comparison_snapshot(db, days_ago=30)
        trends = compute_trend_block(current=current_kpis, previous=previous_snapshot)
    else:
        trends = None

    return {
        "total_cards": total,
        "by_type": by_type,
        "avg_data_quality": avg_dq_rounded,
        "approval_statuses": statuses,
        "data_quality_distribution": data_quality_dist,
        "lifecycle_distribution": lifecycle_dist,
        "recent_events": recent_events,
        "trends": trends,
    }


@router.get("/my-workspace")
async def my_workspace_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Per-user counters for the Dashboard → My Workspace tab.

    All counters are inherently scoped to the calling user — no permission
    key beyond authentication is required.
    """
    today = datetime.now(timezone.utc).date()
    # Counters agree with the lists they front: favorites (module mode, like
    # GET /favorites) and the stakeholder / created lists (inventory mode).
    read_scope = await CardReadScope.load(db, user)

    # Favorites (one row per favorited card).
    favorite_count = (
        await db.execute(
            select(func.count(UserFavorite.id))
            .join(Card, Card.id == UserFavorite.card_id)
            .where(UserFavorite.user_id == user.id, *read_scope.where(Card, mode="module"))
        )
    ).scalar() or 0

    # Distinct cards on which the user holds at least one stakeholder role.
    stakeholder_card_count = (
        await db.execute(
            select(func.count(func.distinct(Stakeholder.card_id)))
            .join(Card, Card.id == Stakeholder.card_id)
            .where(Stakeholder.user_id == user.id, *read_scope.where(Card, mode="inventory"))
        )
    ).scalar() or 0

    # Open todos assigned to the user. The "Created by me" view lives in
    # its own tab on /todos — surface only assigned items here so the
    # counter matches the My Open Todos preview rendered just below it.
    open_todo_count = (
        await db.execute(
            select(func.count(Todo.id)).where(
                Todo.assigned_to == user.id,
                Todo.status == "open",
            )
        )
    ).scalar() or 0

    # Pending survey responses for the user.
    pending_survey_count = (
        await db.execute(
            select(func.count(SurveyResponse.id)).where(
                SurveyResponse.user_id == user.id,
                SurveyResponse.status == "pending",
            )
        )
    ).scalar() or 0

    # "Needs my attention": overdue open todos + cards I'm a stakeholder on
    # whose approval is BROKEN. We count *distinct* items so a card that's
    # both broken and has an overdue todo on it isn't counted twice.
    overdue_todo_count = (
        await db.execute(
            select(func.count(Todo.id)).where(
                Todo.assigned_to == user.id,
                Todo.status == "open",
                Todo.due_date.is_not(None),
                Todo.due_date < today,
            )
        )
    ).scalar() or 0

    # "Cards I'm responsible for" means cards I hold a stakeholder role
    # on — same notion of ownership the todos counter uses (assigned to
    # me). Cards I only created but have no role on are intentionally
    # excluded; assign yourself as a stakeholder if you want them to
    # appear here.
    broken_card_count = (
        await db.execute(
            select(func.count(func.distinct(Card.id)))
            .join(Stakeholder, Stakeholder.card_id == Card.id)
            .where(
                Stakeholder.user_id == user.id,
                Card.status == "ACTIVE",
                Card.approval_status == "BROKEN",
                *read_scope.where(Card, mode="inventory"),
            )
        )
    ).scalar() or 0

    attention_count = overdue_todo_count + broken_card_count

    # Cards the user created (uses Card.created_by — much cheaper than the
    # events table). Excludes archived cards and hidden card types so the
    # count agrees with the /cards/my-created listing.
    hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
    created_count = (
        await db.execute(
            select(func.count(Card.id)).where(
                Card.created_by == user.id,
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *read_scope.where(Card, mode="inventory"),
            )
        )
    ).scalar() or 0

    return {
        "favorite_count": favorite_count,
        "stakeholder_card_count": stakeholder_card_count,
        "open_todo_count": open_todo_count,
        "pending_survey_count": pending_survey_count,
        "attention_count": attention_count,
        "overdue_todo_count": overdue_todo_count,
        "broken_card_count": broken_card_count,
        "created_count": created_count,
    }


@router.get("/admin-dashboard")
async def admin_dashboard_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """System-wide governance and adoption metrics for the Dashboard → Admin tab.

    Gated on `admin.users` so it lines up with the existing admin nav. Avoids
    duplicating the Data Quality report — focuses on stakeholder coverage,
    user adoption, todo backlog, and approval pipeline health.
    """
    await PermissionService.require_permission(db, user, "admin.users")

    now = datetime.now(timezone.utc)
    today = now.date()
    thirty_days_ago = now - timedelta(days=30)
    ninety_days_ago = now - timedelta(days=90)

    hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")

    # ---- KPI strip --------------------------------------------------------
    total_users = (
        await db.execute(select(func.count(User.id)).where(User.is_active == True))  # noqa: E712
    ).scalar() or 0
    active_users_30d = (
        await db.execute(
            select(func.count(User.id)).where(
                User.is_active == True,  # noqa: E712
                User.last_login.is_not(None),
                User.last_login >= thirty_days_ago,
            )
        )
    ).scalar() or 0

    # Cards lacking *any* stakeholder assignment.
    cards_without_stakeholders = (
        await db.execute(
            select(func.count(Card.id)).where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
                stakeholder_condition(False),
            )
        )
    ).scalar() or 0

    overdue_todos_total = (
        await db.execute(
            select(func.count(Todo.id)).where(
                Todo.status == "open",
                Todo.due_date.is_not(None),
                Todo.due_date < today,
            )
        )
    ).scalar() or 0

    stuck_approvals = (
        await db.execute(
            select(func.count(Card.id)).where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
                Card.approval_status == "DRAFT",
                Card.updated_at < thirty_days_ago,
            )
        )
    ).scalar() or 0

    broken_total = (
        await db.execute(
            select(func.count(Card.id)).where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
                Card.approval_status == "BROKEN",
            )
        )
    ).scalar() or 0

    # ---- Top contributors (last 30d) -------------------------------------
    contrib_rows = (
        await db.execute(
            select(
                User.id,
                User.display_name,
                User.email,
                func.count(Event.id).label("event_count"),
            )
            .join(Event, Event.user_id == User.id)
            .where(
                Event.created_at >= thirty_days_ago,
                Event.event_type.in_(
                    (
                        "card.created",
                        "card.updated",
                        "card.archived",
                        "card.restored",
                        "card.approval_status.approve",
                        "card.approval_status.reject",
                        "card.approval_status.reset",
                    )
                ),
            )
            .group_by(User.id, User.display_name, User.email)
            .order_by(func.count(Event.id).desc())
            .limit(10)
        )
    ).all()
    top_contributors = [
        {
            "user_id": str(r.id),
            "display_name": r.display_name,
            "email": r.email,
            "event_count": int(r.event_count),
        }
        for r in contrib_rows
    ]

    # ---- Stakeholder coverage by type ------------------------------------
    type_total_rows = (
        await db.execute(
            select(Card.type, func.count(Card.id))
            .where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
            )
            .group_by(Card.type)
        )
    ).all()
    type_with_sh_rows = (
        await db.execute(
            select(Card.type, func.count(func.distinct(Card.id)))
            .join(Stakeholder, Stakeholder.card_id == Card.id)
            .where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
            )
            .group_by(Card.type)
        )
    ).all()
    with_sh_by_type = {row[0]: int(row[1]) for row in type_with_sh_rows}
    coverage_by_type = []
    for type_key, total in type_total_rows:
        total_int = int(total)
        with_sh = with_sh_by_type.get(type_key, 0)
        missing = total_int - with_sh
        coverage_by_type.append(
            {
                "type": type_key,
                "total": total_int,
                "with_stakeholders": with_sh,
                "missing": missing,
            }
        )
    coverage_by_type.sort(key=lambda r: r["missing"], reverse=True)

    # ---- Idle users + pending SSO invitations ----------------------------
    idle_rows = (
        await db.execute(
            select(User.id, User.display_name, User.email, User.last_login, User.role)
            .where(
                User.is_active == True,  # noqa: E712
                ((User.last_login.is_(None)) | (User.last_login < ninety_days_ago)),
            )
            .order_by(User.last_login.is_(None).desc(), User.last_login.asc())
            .limit(10)
        )
    ).all()
    idle_users = [
        {
            "user_id": str(r.id),
            "display_name": r.display_name,
            "email": r.email,
            "last_login": r.last_login.isoformat() if r.last_login else None,
            "role": r.role,
        }
        for r in idle_rows
    ]

    # SSO invitations are considered pending while no User row exists for the
    # invited email yet (the invitation row is created on invite and remains
    # for the historical role-mapping; the user record is what signals redemption).
    existing_user_emails_sq = select(User.email)
    pending_sso_count = (
        await db.execute(
            select(func.count(SsoInvitation.id)).where(
                SsoInvitation.email.not_in(existing_user_emails_sq)
            )
        )
    ).scalar() or 0

    # ---- Approval pipeline by type ---------------------------------------
    pipeline_rows = (
        await db.execute(
            select(Card.type, Card.approval_status, func.count(Card.id))
            .where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
                Card.approval_status.in_(("DRAFT", "BROKEN", "REJECTED")),
            )
            .group_by(Card.type, Card.approval_status)
        )
    ).all()
    pipeline_by_type: dict[str, dict[str, int]] = {}
    for type_key, status, count in pipeline_rows:
        bucket = pipeline_by_type.setdefault(type_key, {"DRAFT": 0, "BROKEN": 0, "REJECTED": 0})
        bucket[status] = int(count)
    approval_pipeline = [
        {
            "type": type_key,
            "draft": buckets["DRAFT"],
            "broken": buckets["BROKEN"],
            "rejected": buckets["REJECTED"],
            "total": buckets["DRAFT"] + buckets["BROKEN"] + buckets["REJECTED"],
        }
        for type_key, buckets in pipeline_by_type.items()
    ]
    approval_pipeline.sort(key=lambda r: r["total"], reverse=True)

    # ---- Recent system activity (50 events) ------------------------------
    sys_events_result = await db.execute(
        select(Event)
        .where(
            *event_read_filters(await CardReadScope.load(db, user)),
            *await document_event_read_filters(db, user),
        )
        .options(selectinload(Event.user))
        .order_by(Event.created_at.desc())
        .limit(50)
    )
    sys_events_list = list(sys_events_result.scalars().all())
    sys_card_ids = {e.card_id for e in sys_events_list if e.card_id is not None}
    sys_name_by_card_id: dict[uuid.UUID, str] = {}
    if sys_card_ids:
        rows = await db.execute(select(Card.id, Card.name).where(Card.id.in_(sys_card_ids)))
        sys_name_by_card_id = {cid: name for cid, name in rows.all()}

    def _resolve_sys_name(e: Event) -> str | None:
        data_name = (e.data or {}).get("name") if isinstance(e.data, dict) else None
        if isinstance(data_name, str) and data_name:
            return data_name
        if e.card_id is not None:
            return sys_name_by_card_id.get(e.card_id)
        return None

    sys_payloads = await scrub_event_payloads(
        db, await CardReadScope.load(db, user), [e.data for e in sys_events_list]
    )
    sys_payloads = await scrub_event_costs(
        db, user, [(e.card_id, data) for e, data in zip(sys_events_list, sys_payloads)]
    )
    recent_activity = [
        {
            "id": str(e.id),
            "card_id": str(e.card_id) if e.card_id else None,
            "card_name": _resolve_sys_name(e),
            "event_type": e.event_type,
            "data": data,
            "user_display_name": e.user.display_name if e.user else None,
            "created_at": e.created_at.isoformat() if e.created_at else None,
        }
        for e, data in zip(sys_events_list, sys_payloads)
    ]

    # ---- Unassigned + oldest overdue todos -------------------------------
    unassigned_todo_count = (
        await db.execute(
            select(func.count(Todo.id)).where(
                Todo.status == "open",
                Todo.assigned_to.is_(None),
            )
        )
    ).scalar() or 0

    oldest_overdue_rows = (
        await db.execute(
            select(
                Todo.id,
                Todo.description,
                Todo.due_date,
                Todo.card_id,
                User.id.label("assignee_id"),
                User.display_name.label("assignee_name"),
            )
            .join(User, User.id == Todo.assigned_to, isouter=True)
            .where(
                Todo.status == "open",
                Todo.due_date.is_not(None),
                Todo.due_date < today,
            )
            .order_by(Todo.due_date.asc())
            .limit(10)
        )
    ).all()
    oldest_overdue_todos = [
        {
            "id": str(r.id),
            "title": r.description,
            "due_date": r.due_date.isoformat() if r.due_date else None,
            "card_id": str(r.card_id) if r.card_id else None,
            "assignee_id": str(r.assignee_id) if r.assignee_id else None,
            "assignee_name": r.assignee_name,
        }
        for r in oldest_overdue_rows
    ]

    return {
        "kpis": {
            "total_users": int(total_users),
            "active_users_30d": int(active_users_30d),
            "cards_without_stakeholders": int(cards_without_stakeholders),
            "overdue_todos_total": int(overdue_todos_total),
            "stuck_approvals": int(stuck_approvals),
            "broken_total": int(broken_total),
            "pending_sso_invitations": int(pending_sso_count),
            "unassigned_todo_count": int(unassigned_todo_count),
        },
        "top_contributors": top_contributors,
        "stakeholder_coverage": coverage_by_type,
        "idle_users": idle_users,
        "approval_pipeline": approval_pipeline,
        "recent_activity": recent_activity,
        "oldest_overdue_todos": oldest_overdue_todos,
    }


@router.get("/stakeholder-directory")
async def stakeholder_directory(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Org-wide stakeholder directory keyed by card type → role → users.

    Powers the **Stakeholder directory** widget on the Admin tab. Returns
    the whole (card type → role → user → cards) tree in one round-trip,
    including each user's cards so the widget can expand a chip and show
    the cards inline without an extra fetch.
    """
    await PermissionService.require_permission(db, user, "admin.users")

    hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")

    # Fetch the raw join rows ungrouped — we group in Python so we can keep
    # the per-user card list (which a SQL group-by would collapse).
    rows = (
        await db.execute(
            select(
                Card.type,
                Stakeholder.role,
                Stakeholder.user_id,
                Card.id,
                Card.name,
            )
            .join(Stakeholder, Stakeholder.card_id == Card.id)
            .where(
                Card.status == "ACTIVE",
                Card.type.not_in(hidden_types_sq),
                *readable,
            )
        )
    ).all()

    if not rows:
        return {"card_types": []}

    # Collect everything we need to resolve in bulk: card types, role defs,
    # users. One round-trip each.
    type_keys = {r[0] for r in rows}
    user_ids = {r[2] for r in rows}

    type_meta_rows = (
        (await db.execute(select(CardType).where(CardType.key.in_(type_keys)))).scalars().all()
    )
    type_meta = {ct.key: ct for ct in type_meta_rows}

    srd_rows = (
        (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.card_type_key.in_(type_keys),
                    StakeholderRoleDefinition.is_archived == False,  # noqa: E712
                )
            )
        )
        .scalars()
        .all()
    )
    srd_map: dict[tuple[str, str], StakeholderRoleDefinition] = {
        (s.card_type_key, s.key): s for s in srd_rows
    }
    srd_sort: dict[tuple[str, str], int] = {
        (s.card_type_key, s.key): s.sort_order for s in srd_rows
    }

    user_rows = (await db.execute(select(User).where(User.id.in_(user_ids)))).scalars().all()
    user_meta = {u.id: u for u in user_rows}

    # Build nested tree: type → role → user → cards.
    # Per-user card lists are deduplicated by id (a card can theoretically
    # carry the same user in the same role twice — defensive).
    by_type: dict[str, dict] = {}
    type_total_holders: dict[str, set] = {}
    # Intermediate per-(type, role, user) card aggregation.
    user_cards: dict[tuple[str, str, object], dict[str, str]] = {}
    for type_key, role_key, user_id, card_id, card_name in rows:
        ct_node = by_type.setdefault(
            type_key,
            {
                "type_key": type_key,
                "type_label": None,
                "type_icon": None,
                "type_color": None,
                "roles": {},
            },
        )
        role_node = ct_node["roles"].setdefault(
            role_key,
            {
                "role_key": role_key,
                "role_label": role_key,
                "role_color": "#757575",
                "role_translations": {},
                "role_description": None,
                "users": {},
            },
        )
        if user_id not in role_node["users"]:
            u = user_meta.get(user_id)
            role_node["users"][user_id] = {
                "user_id": str(user_id),
                "display_name": (u.display_name if u else None) or (u.email if u else str(user_id)),
                "email": u.email if u else None,
                "cards": [],
            }
        bucket = user_cards.setdefault((type_key, role_key, user_id), {})
        bucket[str(card_id)] = card_name
        type_total_holders.setdefault(type_key, set()).add(user_id)

    # Flatten the per-user `cards` dicts onto each user node + sort by name.
    for (type_key, role_key, user_id), cards in user_cards.items():
        user_node = by_type[type_key]["roles"][role_key]["users"][user_id]
        user_node["cards"] = sorted(
            ({"id": cid, "name": cname} for cid, cname in cards.items()),
            key=lambda c: (c["name"] or "").lower(),
        )
        user_node["card_count"] = len(user_node["cards"])

    # Resolve type + role metadata and serialise into ordered lists.
    out_card_types = []
    for type_key, ct_node in by_type.items():
        meta = type_meta.get(type_key)
        ct_node["type_label"] = (meta.label if meta else type_key) or type_key
        ct_node["type_icon"] = meta.icon if meta else "category"
        ct_node["type_color"] = meta.color if meta else "#757575"

        # Resolve role metadata + order roles by sort_order then role_key.
        roles_list = []
        for role_key, role_node in ct_node["roles"].items():
            srd = srd_map.get((type_key, role_key))
            if srd is not None:
                role_node["role_label"] = srd.label
                role_node["role_color"] = srd.color or "#757575"
                role_node["role_translations"] = srd.translations or {}
                role_node["role_description"] = srd.description
            # Convert users dict → list, ordered by card_count desc, then name.
            users_list = list(role_node["users"].values())
            users_list.sort(key=lambda u: (-u["card_count"], (u["display_name"] or "").lower()))
            role_node["users"] = users_list
            roles_list.append(role_node)
        roles_list.sort(
            key=lambda r: (srd_sort.get((type_key, r["role_key"]), 9999), r["role_key"])
        )
        ct_node["roles"] = roles_list
        ct_node["holders_count"] = len(type_total_holders.get(type_key, set()))
        out_card_types.append(ct_node)

    # Order card types by total holders desc, then label.
    out_card_types.sort(key=lambda c: (-c["holders_count"], (c["type_label"] or "").lower()))

    return {"card_types": out_card_types}


@router.get("/landscape")
async def landscape(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str = Query("Application"),
    group_by: str = Query("BusinessCapability"),
):
    """Landscape report: cards grouped by a related type."""
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    # Type-aware: a View deny on the target type takes `costs.view` away for
    # its cards (the few a stakeholder role still lets the reader open).
    can_view_costs_global = await PermissionService.has_app_permission(
        db, user, "costs.view", card_type_key=type
    )
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    # Get all cards of the target type
    result = await db.execute(
        select(Card).where(Card.type == type, Card.status == "ACTIVE", *readable)
    )
    sheets = result.scalars().all()
    # Resolve cost field keys for the target type once
    target_type_result = await db.execute(
        select(CardType.fields_schema).where(CardType.key == type)
    )
    target_cost_keys = (
        cost_field_keys_from_card_schema(target_type_result.scalar_one_or_none())
        if not can_view_costs_global
        else frozenset()
    )

    def _strip_attrs(attrs: dict | None) -> dict | None:
        if not attrs or not target_cost_keys:
            return attrs
        return {k: v for k, v in attrs.items() if k not in target_cost_keys}

    # Get group cards (must come before relations query so IDs are available)
    group_result = await db.execute(
        select(Card).where(Card.type == group_by, Card.status == "ACTIVE", *readable)
    )
    groups = group_result.scalars().all()

    # Get relations connecting only the two relevant sets of IDs
    sheet_ids = [card.id for card in sheets]
    group_ids = [g.id for g in groups]
    # Only relations in effect today group a card: the landscape is "now".
    rels_result = await db.execute(
        select(Relation).where(
            ((Relation.source_id.in_(sheet_ids)) & (Relation.target_id.in_(group_ids)))
            | ((Relation.source_id.in_(group_ids)) & (Relation.target_id.in_(sheet_ids))),
            lifecycle_in_effect_sql(Relation),
        )
    )
    rels = rels_result.scalars().all()

    # Build mapping: group_id -> [card]
    sheet_map = {str(card.id): card for card in sheets}
    group_map = {}
    for g in groups:
        group_map[str(g.id)] = {"id": str(g.id), "name": g.name, "items": []}

    # A card may reach the same group through several relation types (the metamodel
    # allows any number per ordered card-type pair) — list it once per group.
    seen_in_group: dict[str, set[str]] = {gid: set() for gid in group_map}

    def _add_to_group(group_id: str, card: Card) -> None:
        card_id = str(card.id)
        if card_id in seen_in_group[group_id]:
            return
        seen_in_group[group_id].add(card_id)
        group_map[group_id]["items"].append(
            {
                "id": card_id,
                "name": card.name,
                "type": card.type,
                "attributes": _strip_attrs(card.attributes),
                "lifecycle": card.lifecycle,
            }
        )

    for rel in rels:
        sid, tid = str(rel.source_id), str(rel.target_id)
        if sid in sheet_map and tid in group_map:
            _add_to_group(tid, sheet_map[sid])
        elif tid in sheet_map and sid in group_map:
            _add_to_group(sid, sheet_map[tid])

    # Ungrouped
    grouped_ids = set()
    for g in group_map.values():
        for item in g["items"]:
            grouped_ids.add(item["id"])
    ungrouped = [
        {
            "id": str(card.id),
            "name": card.name,
            "type": card.type,
            "attributes": _strip_attrs(card.attributes),
        }
        for card in sheets
        if str(card.id) not in grouped_ids
    ]

    return {
        "groups": list(group_map.values()),
        "ungrouped": ungrouped,
    }


def _valid_field_keys(fields_schema: list[dict] | None) -> set[str]:
    """Extract all valid field keys from a card type's fields_schema."""
    keys: set[str] = set()
    for section in fields_schema or []:
        for field in section.get("fields", []):
            if field.get("key"):
                keys.add(field["key"])
    return keys


# M-3: Regex for safe attribute key format (alphanumeric + underscore/camelCase)
_SAFE_KEY_RE = re.compile(r"^[a-zA-Z_][a-zA-Z0-9_]{0,63}$")


@router.get("/portfolio")
async def portfolio(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str = Query("Application"),
    x_axis: str = Query("functionalFit"),
    y_axis: str = Query("technicalFit"),
    size_field: str = Query("costTotalAnnual"),
    color_field: str = Query("businessCriticality"),
):
    """Portfolio scatter/bubble chart data."""
    await PermissionService.require_permission(db, user, "reports.portfolio")

    # M-3: Validate field params against the type's schema + safe format
    type_result = await db.execute(select(CardType).where(CardType.key == type))
    type_def = type_result.scalars().first()
    allowed_keys = _valid_field_keys(type_def.fields_schema if type_def else None)

    for param_name, param_val in [
        ("x_axis", x_axis),
        ("y_axis", y_axis),
        ("size_field", size_field),
        ("color_field", color_field),
    ]:
        if not _SAFE_KEY_RE.match(param_val):
            raise HTTPException(400, f"Invalid {param_name}: {param_val!r}")
        if allowed_keys and param_val not in allowed_keys:
            raise HTTPException(400, f"Unknown field '{param_val}' for type '{type}'")

    # If any of the chosen axes is a cost field, the caller must hold costs.view —
    # the portfolio aggregates landscape-wide so per-card stakeholder access is
    # not meaningful here.
    cost_keys = cost_field_keys_from_card_schema(type_def.fields_schema if type_def else None)
    if cost_keys & {x_axis, y_axis, size_field, color_field}:
        await PermissionService.require_permission(db, user, "costs.view")

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    result = await db.execute(
        select(Card).where(Card.type == type, Card.status == "ACTIVE", *readable)
    )
    sheets = result.scalars().all()
    items = []
    for card in sheets:
        attrs = card.attributes or {}
        items.append(
            {
                "id": str(card.id),
                "name": card.name,
                "x": attrs.get(x_axis),
                "y": attrs.get(y_axis),
                "size": attrs.get(size_field, 0),
                "color": attrs.get(color_field),
                "lifecycle": card.lifecycle,
            }
        )
    return {"items": items, "x_axis": x_axis, "y_axis": y_axis}


@router.get("/app-portfolio")
async def app_portfolio(
    type: str = Query("Application"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Portfolio report: all cards of the requested type with their relations
    for flexible client-side grouping by any attribute or related card type.

    Defaults to ``type=Application`` so the original Application Portfolio
    report keeps working without changes. The Flexible Portfolio report passes
    other card type keys (BusinessCapability, Initiative, ITComponent, ...).
    """
    await PermissionService.require_permission(db, user, "reports.portfolio")

    # 0. Validate the requested card type exists and is visible.
    all_types_result = await db.execute(select(CardType))
    all_types = all_types_result.scalars().all()
    target_type = next((t for t in all_types if t.key == type), None)
    if target_type is None or target_type.is_hidden:
        raise HTTPException(status_code=404, detail=f"Card type '{type}' not found")

    read_scope = await CardReadScope.load(db, user)
    payload = await build_portfolio_payload(db, read_scope, target_type, all_types)
    # Every attribute of every card, for client-side grouping: the cost
    # fields go only to a reader who may see them on the card itself.
    payload = await redact_portfolio_costs(db, user, payload, target_type)
    # Who holds which stakeholder role, for the Stakeholders filter — only for
    # a reader who may see who is assigned to these cards.
    return await with_stakeholder_filter_data(db, user, payload, target_type.key)


#: Hard ceiling on the number of relation edges the matrix will serialise. A
#: grid past this point is unreadable anyway; the response flags the cut so the
#: UI can tell the user to narrow the filter rather than quietly lying.
MATRIX_MAX_EDGES = 200_000

#: Sentinel meaning "this attribute has no value", mirroring EMPTY_FILTER_KEY in
#: ``frontend/src/components/FilterSelect.tsx``.
MATRIX_EMPTY_FILTER = "__empty__"


def _parse_matrix_attr_filters(
    raw: list[str], pair_schemas: dict[str, list[dict]]
) -> dict[tuple[str, str], tuple[str, set[str]]]:
    """Parse ``attr=<relationTypeKey>.<fieldKey>:<value>`` filters.

    Returns ``{(relation_type_key, field_key): (field_type, {values})}``. Values
    sharing a key OR together; different keys AND together (applied by the
    caller). The relation-type prefix is required because the same field key
    legitimately appears on several relation types with different option sets.

    Nothing here knows any attribute by name — the field and its type are looked
    up in the relation type's own ``attributes_schema``. A filter naming an
    unknown relation type or field is an error, never a silent no-op: a typo
    that quietly widens the result set is worse than a 400.
    """
    parsed: dict[tuple[str, str], tuple[str, set[str]]] = {}
    for item in raw:
        spec, sep, value = item.partition(":")
        rt_key, dot, field_key = spec.partition(".")
        if not sep or not dot or not rt_key or not field_key:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid attribute filter {item!r}; expected relationType.field:value",
            )
        schema = pair_schemas.get(rt_key)
        if schema is None:
            raise HTTPException(
                status_code=400,
                detail=f"Attribute filter {item!r} names a relation type not valid for these axes",
            )
        field = next((f for f in schema if f.get("key") == field_key), None)
        if field is None:
            raise HTTPException(
                status_code=400,
                detail=f"Attribute filter {item!r} names a field not declared on {rt_key}",
            )
        entry = parsed.setdefault((rt_key, field_key), (field.get("type") or "text", set()))
        entry[1].add(value)
    return parsed


async def _askable_attr_filters(
    db: AsyncSession,
    user: User,
    filters: dict[tuple[str, str], tuple[str, set[str]]],
    axes: set[str],
) -> dict[tuple[str, str], tuple[str, set[str]]]:
    """``filters`` without those on a cost the reader may not see: which cells
    are left would tell what the cells themselves withhold. A cost filter
    counts only where the reader's role shows costs on both axis types (a
    relation's costs follow its source card, which sits on either axis)."""
    if not any(field_type == "cost" for field_type, _ in filters.values()):
        return filters
    if await types_showing_costs(db, user, axes) == axes:
        return filters
    return {key: spec for key, spec in filters.items() if spec[0] != "cost"}


def _matrix_attr_clause(relation: Any, field_key: str, field_type: str, value: str):
    """One JSONB predicate over ``relation.attributes`` for a single attribute
    filter value (``relation``: the ``Relation`` the caller's query reads)."""
    if value == MATRIX_EMPTY_FILTER:
        # ``->>`` yields NULL for a NULL object, a missing key and a JSON null
        # alike, so this one test is every way of "not set".
        return relation.attributes[field_key].astext.is_(None)
    if field_type == "boolean":
        return relation.attributes.contains({field_key: value == "true"})
    if field_type in ("number", "percentage"):
        try:
            return relation.attributes.contains({field_key: float(value)})
        except ValueError:
            return relation.attributes[field_key].astext == value
    return relation.attributes.contains({field_key: value})


@router.get("/matrix")
async def matrix(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    row_type: str = Query("Application"),
    col_type: str = Query("BusinessCapability"),
    relation_types: str | None = Query(
        None, description="Comma-separated relation-type keys to restrict the grid to"
    ),
    attr: list[str] = Query(
        default_factory=list,
        description="Attribute filter, `relationTypeKey.fieldKey:value`. Repeatable.",
    ),
    direction: str = Query("any", pattern="^(any|forward|reverse)$"),
):
    """Matrix report: cross-reference grid between two card types.

    Each intersection carries the relations behind it — their relation type,
    their orientation relative to the row axis, and their attribute values — so
    the grid can show what the link *means*, not merely that one exists.

    ``direction`` is structural: ``forward`` keeps relations whose source is the
    row card, ``reverse`` those whose target is. Semantic notions of direction
    that a metamodel may express as a relation attribute are just attribute
    values, filtered through ``attr`` like any other.

    Only the *edges* are filtered server-side; the row and column card lists are
    always complete. Pruning cards here would break their ``parent_id`` chains
    and silently flatten the hierarchy the client rebuilds — the client already
    hides cards with no surviving edge, and can do so without a refetch.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")

    known_types = set(
        (
            await db.execute(select(CardType.key).where(CardType.key.in_([row_type, col_type])))
        ).scalars()
    )
    for key in (row_type, col_type):
        if key not in known_types:
            raise HTTPException(status_code=400, detail=f"Unknown card type {key!r}")

    # The whole relation-type table: small, and needed twice over. `declared`
    # is the subset the metamodel says connects these two axes — any number of
    # relation types may share an ordered pair, so this is a list, not a single
    # type per orientation — which is what the attribute filters are validated
    # against. `all_schemas` interprets the attributes of whatever type a
    # relation actually carries, which is not always a declared one.
    rt_rows = (
        await db.execute(
            select(
                RelationType.key,
                RelationType.attributes_schema,
                RelationType.source_type_key,
                RelationType.target_type_key,
            ).order_by(RelationType.sort_order, RelationType.key)
        )
    ).all()
    all_schemas = {key: (schema or []) for key, schema, _, _ in rt_rows}
    declared_keys = [
        key
        for key, _, src, tgt in rt_rows
        if (src == row_type and tgt == col_type) or (src == col_type and tgt == row_type)
    ]
    pair_schemas = {key: all_schemas[key] for key in declared_keys}

    # An explicit filter is checked against the real relation-type keys rather
    # than against the ones declared for this pair: a relation whose type was
    # declared elsewhere, renamed, or imported still connects these two cards
    # and still belongs in the grid. Only a key that exists nowhere is a typo.
    requested_types: set[str] | None = None
    if relation_types is not None:
        requested_types = {k.strip() for k in relation_types.split(",") if k.strip()}
        unknown = requested_types - set(all_schemas)
        if unknown:
            raise HTTPException(
                status_code=400, detail=f"Unknown relation type(s): {sorted(unknown)}"
            )

    attr_filters = await _askable_attr_filters(
        db, user, _parse_matrix_attr_filters(attr, pair_schemas), {row_type, col_type}
    )

    # Column-level selects: only id / name / parent_id are ever used, so there
    # is no reason to hydrate whole Card rows for both axes.
    #
    # Both axes and both ends of every edge are limited to the cards the
    # reader may see; "complete" means complete within that scope. A row
    # whose parent is hidden keeps a dangling parent_id, which the client
    # already treats as a root (as it does for an archived parent).
    read_scope = await CardReadScope.load(db, user)
    card_cols = select(Card.id, Card.name, Card.parent_id).where(
        Card.status == "ACTIVE", *read_scope.where(Card, mode="module")
    )
    rows = (await db.execute(card_cols.where(Card.type == row_type).order_by(Card.name))).all()
    cols = (
        rows
        if col_type == row_type
        else (await db.execute(card_cols.where(Card.type == col_type).order_by(Card.name))).all()
    )

    edges: list[tuple[str, str, str, str, dict]] = []
    if rows and cols:
        # Matched on the endpoint card types, not on the relation type: what
        # makes a relation belong in this grid is that it connects one card of
        # each axis. Restricting to the types the metamodel declares for the
        # pair would silently drop relations left behind by a renamed type, or
        # brought in by an import, and would empty the grid entirely for a pair
        # the metamodel says nothing about.
        src_card, tgt_card = aliased(Card), aliased(Card)
        stmt = (
            select(Relation.type, Relation.source_id, Relation.target_id, Relation.attributes)
            .join(src_card, Relation.source_id == src_card.id)
            .join(tgt_card, Relation.target_id == tgt_card.id)
            .where(
                src_card.status == "ACTIVE",
                tgt_card.status == "ACTIVE",
                or_(
                    and_(src_card.type == row_type, tgt_card.type == col_type),
                    and_(src_card.type == col_type, tgt_card.type == row_type),
                ),
                *read_scope.where(src_card, mode="module"),
                *read_scope.where(tgt_card, mode="module"),
                # A planned or ended relation is no cell of today's grid.
                lifecycle_in_effect_sql(Relation),
            )
        )
        if requested_types is not None:
            stmt = stmt.where(Relation.type.in_(sorted(requested_types)))
        for (rt_key, field_key), (field_type, values) in attr_filters.items():
            clauses = [
                _matrix_attr_clause(Relation, field_key, field_type, v) for v in sorted(values)
            ]
            # Scoped to its own relation type so a filter on one type never
            # silently discards relations of the other type on these axes.
            stmt = stmt.where(or_(Relation.type != rt_key, or_(*clauses)))

        edge_rows = (await db.execute(stmt)).all()
        redact = await relation_cost_redaction_map(
            db, user, ((rel_type, source_id) for rel_type, source_id, _, _ in edge_rows)
        )
        row_id_set = {str(row.id) for row in rows}
        for rel_type, source_id, target_id, attributes in edge_rows:
            sid, tid = str(source_id), str(target_id)
            if sid in row_id_set:
                row_id, col_id, orientation = sid, tid, "f"
            else:
                row_id, col_id, orientation = tid, sid, "r"
            if direction == "forward" and orientation != "f":
                continue
            if direction == "reverse" and orientation != "r":
                continue
            # Attributes are read through the relation's own schema, whichever
            # type it is; a type the metamodel no longer knows contributes none.
            declared = {f.get("key") for f in all_schemas.get(rel_type, [])}
            shown = without_cost_keys(attributes, redact.get((rel_type, source_id))) or {}
            kept = {k: v for k, v in shown.items() if k in declared and v is not None}
            edges.append((row_id, col_id, rel_type, orientation, kept))

    truncated = len(edges) > MATRIX_MAX_EDGES
    if truncated:
        edges = edges[:MATRIX_MAX_EDGES]

    # Intern the distinct attribute bags: a CRUD-style relation has at most a
    # handful of combinations across thousands of edges, so referencing them by
    # index keeps the payload proportional to the *variety*, not the volume.
    attr_sets: list[dict] = [{}]
    attr_index: dict[str, int] = {"{}": 0}

    # Index space for the edges: the types the metamodel declares for this pair,
    # then any other type the data actually turned up, so every edge can name
    # its type even when the metamodel has moved on.
    rt_keys = declared_keys + sorted(
        {rel_type for _, _, rel_type, _, _ in edges} - set(declared_keys)
    )
    rt_index = {key: i for i, key in enumerate(rt_keys)}

    cells: dict[tuple[str, str], list[list]] = {}
    if row_type == col_type:
        # Self-matrix: the diagonal is structural, not a relationship, so it is
        # present but carries no edges.
        for row in rows:
            cells[(str(row.id), str(row.id))] = []
    for row_id, col_id, rel_type, orientation, kept in edges:
        serialised = json.dumps(kept, sort_keys=True, default=str)
        idx = attr_index.get(serialised)
        if idx is None:
            idx = len(attr_sets)
            attr_index[serialised] = idx
            attr_sets.append(kept)
        cells.setdefault((row_id, col_id), []).append([rt_index[rel_type], orientation, idx])

    return {
        "rows": [
            {
                "id": str(r.id),
                "name": r.name,
                "parent_id": str(r.parent_id) if r.parent_id else None,
            }
            for r in rows
        ],
        "columns": [
            {
                "id": str(c.id),
                "name": c.name,
                "parent_id": str(c.parent_id) if c.parent_id else None,
            }
            for c in cols
        ],
        "relation_types": rt_keys,
        "attr_sets": attr_sets,
        "intersections": [
            {"row_id": row_id, "col_id": col_id, "e": e} for (row_id, col_id), e in cells.items()
        ],
        "truncated": truncated,
    }


@router.get("/roadmap")
async def roadmap(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str | None = Query(None),
):
    """Roadmap: lifecycle timeline data.

    With ``type`` naming a visible card type the cards also carry their
    relations and tags, with the relation types, related-card options and tag
    groups the Lifecycle report's filter section reads (the same payload as
    ``/reports/app-portfolio``). Without it — *All types* — or for a type that
    is unknown or hidden, the rows are the plain timeline rows.

    Deliberately behind this report's own gate rather than ``reports.portfolio``:
    the extra payload is metamodel and tag-group configuration, and every card
    in it — the rows, their related cards, the ancestor closure — stays inside
    the reader's ``CardReadScope``, so a reports-only role sees nothing here it
    could not see on the report itself.

    On both paths a card with relations that carry their own lifecycle dates
    lists them as ``relation_lifecycles`` — ``[{relation_type, direction,
    related_id, related_name, related_type, lifecycle}]``, sorted by the other
    card's name, present only when non-empty — for the report's relation
    sub-rows. These are every dated relation, planned and ended ones included,
    whose other card the reader may see (no relation attributes travel with
    them). A card with no dates of its own is listed when it has such
    relations. ``relations`` (the filters' input) stays the relations in
    effect today, without dates.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    read_scope = await CardReadScope.load(db, user)
    if type:
        all_types = (await db.execute(select(CardType))).scalars().all()
        target_type = next((t for t in all_types if t.key == type), None)
        if target_type is not None and not target_type.is_hidden:
            payload = await build_portfolio_payload(db, read_scope, target_type, all_types)
            payload = await redact_portfolio_costs(db, user, payload, target_type)
            dated = await dated_relations_by_card(db, read_scope, type_key=type)
            return await with_stakeholder_filter_data(
                db, user, roadmap_from_portfolio(payload, type, dated), type
            )
    q = select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    if type:
        q = q.where(Card.type == type)
    result = await db.execute(q)
    sheets = result.scalars().all()
    redact = await card_cost_redaction_map(db, user, sheets)
    dated = await dated_relations_by_card(db, read_scope, type_key=type or None)
    return {"items": roadmap_rows(sheets, redact, dated)}


async def _cards_showing_costs(db: AsyncSession, user: User, cards: Sequence[Card]) -> list[Card]:
    """The ``cards`` whose costs ``user`` may see, in their order.

    ``costs.view`` opens the cost reports, but does not reach every card they
    could count: a View deny on a card type takes it away there, and a card of
    that type read through a stakeholder role shows its costs only when the
    role grants ``card.view_costs``. A withheld cost is no item, no part of a
    group or a roll-up and no part of the total.
    """
    allowed = await PermissionService.card_ids_with_cost_access(db, user, [c.id for c in cards])
    return [c for c in cards if c.id in allowed]


def _grouping_field_keys(fields_schema: list[dict] | None) -> frozenset[str]:
    """The keys of the fields the Cost report's table can group by: single
    selects and yes/no fields (``isGroupableField`` in the client)."""
    return frozenset(
        field["key"]
        for section in fields_schema or []
        for field in section.get("fields", [])
        if field.get("type") in DIMENSION_FIELD_TYPES
    )


def _attributes_within(card: Card, keys: frozenset[str]) -> dict[str, Any]:
    """The card's attribute values under ``keys``, and nothing else of them."""
    return {k: v for k, v in (card.attributes or {}).items() if k in keys}


@router.get("/cost")
async def cost_report(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str = Query("Application"),
):
    """Cost aggregation report for the current fiscal year.

    Only cards live in the current fiscal year count, by the same rule as
    ``GET /reports/cost-treemap``, and only cards whose costs the caller may
    see. An Initiative's ``costBudget`` /
    ``costActual`` count only its PPM lines in the current fiscal year when it
    has lines of that kind (``app.services.ppm_fiscal_costs``). An item whose
    lines also fall outside the current fiscal year carries ``lifetime_cost``,
    the all-years total of those lines (summed over the type's cost fields,
    a field without such lines adding its year's figure); it is absent when
    the year's figure is already the whole.
    """
    # `costs.view` is the whole gate here, not an add-on. Elsewhere a report
    # carries its own base permission and adds `costs.view` only when the
    # request actually returns money (portfolio when an axis is a cost field,
    # capability-heatmap when metric == "total_cost"). This report is entirely
    # cost data, so its subject permission *is* its base permission — and
    # `costs.view` is documented as covering cost reports.
    await PermissionService.require_permission(db, user, "costs.view")

    # Detect cost fields from type schema
    type_result = await db.execute(select(CardType).where(CardType.key == type))
    type_def = type_result.scalars().first()
    cost_field_keys = []
    for section in type_def.fields_schema if type_def else []:
        for field in section.get("fields", []):
            if field.get("type") == "cost":
                cost_field_keys.append(field["key"])

    fy_start = await get_fiscal_year_start(db)
    fy = current_fiscal_year(fy_start)

    read_scope = await CardReadScope.load(db, user)
    result = await db.execute(
        select(Card).where(
            Card.type == type, Card.status == "ACTIVE", *read_scope.where(Card, mode="module")
        )
    )
    sheets = [
        c for c in result.scalars().all() if is_live_in_fiscal_year(c.lifecycle, fy, fy_start)
    ]
    sheets = await _cards_showing_costs(db, user, sheets)
    # An Initiative's PPM-owned fields count this year's lines only.
    fiscal_costs = await load_fiscal_costs(
        db,
        card_type=type,
        field_keys=cost_field_keys,
        initiative_ids=[c.id for c in sheets],
        fiscal_year=fy,
        start_month=fy_start,
    )
    items = []
    total = 0
    for card in sheets:
        cost, lifetime = fiscal_costs.total(card.id, cost_field_keys, card.attributes)
        if cost:
            item: dict = {"id": str(card.id), "name": card.name, "cost": cost}
            if lifetime is not None:
                item["lifetime_cost"] = lifetime
            items.append(item)
            total += cost
    items.sort(key=lambda x: x["cost"], reverse=True)
    return {"items": items, "total": total, "fiscal_year": fy, "fiscal_year_start": fy_start}


@router.get("/cost-treemap")
async def cost_treemap(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    type: str = Query("Application"),
    cost_field: str = Query("costTotalAnnual"),
    group_by: str | None = Query(None),
    aggregate: list[str] | None = Query(None),
    parent_card_id: uuid.UUID | None = Query(None),
    attribution: str = Query("full"),
):
    """Cost treemap: items with cost, optionally grouped by a related type.

    Costs are annual and shown for the current fiscal year only: a card counts,
    at its full annual cost, when the current fiscal year falls between the one
    it goes ``active`` in and the one its ``endOfLife`` falls in, both included —
    no pro-rating, so a card retired in an earlier fiscal year is left out. A
    card carries one annual figure, so projecting it onto other years would
    only restate today's number; that is why there is no year parameter. The
    rule applies to the primary cards and, in ``aggregate`` mode, to the related
    cards being summed, so a retired IT Component stops adding to its
    Application's total. The response names the fiscal year (``fiscal_year``)
    and the workspace's start month (``fiscal_year_start``).

    An Initiative's PPM-owned fields (``costBudget``, ``costActual``) store the
    all-years total of its PPM lines, so wherever they are read here — as
    ``cost_field`` or as an ``aggregate`` source — an Initiative that has
    budget lines counts only those of the current fiscal year, and one that
    has cost lines counts only the actuals dated in it (an undated line counts
    in no year). An Initiative without lines of that kind keeps its stored
    figure. Outside ``aggregate`` mode, an item whose lines also fall outside
    the current fiscal year carries ``lifetime_cost``: the all-years total of
    its PPM lines, absent when it equals the year's figure; in a ``split``
    drill (``parent_card_id`` set) it is shared by the same count as ``cost``,
    so both are this tile's share (``app.services.ppm_fiscal_costs``). Such an
    item also says where its figure comes from in ``cost_basis``:
    ``"ppm_lines"`` when it is read from the Initiative's PPM lines, or
    ``"card_value"`` when the Initiative has no lines of that kind and the
    figure is the card's stored field, counted as it is (typed, imported or
    written by a calculation — the value does not say which); absent for any
    other card or field.

    Only a card whose costs the caller may see counts, as an item, in a group
    or in a roll-up. An item's ``attributes`` hold the values of the type's
    single-select and yes/no fields, the ones the table groups by.

    When ``aggregate`` is non-empty, each entry is a ``"<typeKey>:<costFieldKey>"``
    pair identifying a cost field on a related card type. The endpoint sums that
    field across each primary card's related cards (relations resolved
    bidirectionally, parallel relations de-duped) and adds the per-pair totals.
    Because every pair targets a different card type **or** a different cost field
    on the same type, no related card contributes more than once to a given
    primary card's roll-up. This lets a type that has no cost field of its own
    (e.g. Provider) display costs sourced from related Applications, IT
    Components, etc., even all of them at once.

    When ``parent_card_id`` is set, the primary card set is restricted to cards
    that have at least one relation (in either direction) to that parent. This
    powers the treemap drill-down — clicking a parent rectangle re-queries with
    the related type as ``type`` and the parent's id as ``parent_card_id``.

    ``attribution`` (``"full"``, the default, or ``"split"``) decides what a
    related card shared by several cards contributes to each (discussion #1362;
    the arithmetic is ``app.services.cost_attribution``):

    * In ``aggregate`` mode each item lists the related cards it sums
      (``source_ids``) and the response maps every one of them to its full cost
      (``source_costs``). ``full`` puts a related card's whole cost on every
      card it links to, and ``total`` counts each related card once, so it is
      no longer the sum of the tiles when one is shared. ``split`` divides the
      cost equally between the readable, active, live cards of ``type`` it
      links to — counted before the ``parent_card_id`` restriction, so a drill
      never changes a share, and never counting a card the reader cannot see —
      and ``total`` is the sum of the items.
    * Without ``aggregate`` but with ``parent_card_id``, ``split`` divides each
      item's own cost by the number of readable live cards of the parent's
      type it links to, so the drilled panel adds up to the parent's tile.
      Without either, ``attribution`` changes nothing.
    * With ``group_by``, each item lists every group it links to (``groups``,
      sorted) and is filed under the alphabetically first (``group``); a group's
      ``cost`` counts an item in full in each of its groups (``full``) or
      shares it equally between them (``split``).
    """
    # See `cost_report` above: `costs.view` alone gates a report that is
    # nothing but costs.
    await PermissionService.require_permission(db, user, "costs.view")
    # M-3: Validate cost_field format
    if not _SAFE_KEY_RE.match(cost_field):
        raise HTTPException(400, f"Invalid cost_field: {cost_field!r}")
    try:
        attribution = parse_attribution(attribution)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    fy_start = await get_fiscal_year_start(db)
    fy = current_fiscal_year(fy_start)
    read_scope = await CardReadScope.load(db, user)
    result = await db.execute(
        select(Card).where(
            Card.type == type, Card.status == "ACTIVE", *read_scope.where(Card, mode="module")
        )
    )
    sheets = [
        c for c in result.scalars().all() if is_live_in_fiscal_year(c.lifecycle, fy, fy_start)
    ]
    type_def = (await db.execute(select(CardType).where(CardType.key == type))).scalars().first()
    grouping_keys = _grouping_field_keys(type_def.fields_schema if type_def else None)
    # The unrestricted live set: a split share is counted over every card of
    # ``type`` a related card links to, before the drill restriction below.
    all_sheets = sheets

    parent: Card | None = None
    if parent_card_id is not None:
        # Restrict sheets to those linked (in either direction) to the parent card.
        # A parent hidden from the reader has no linked cards as far as they know.
        # The parent only has to be readable, not ACTIVE: a saved drill into a
        # card archived since still lists the cards it is related to.
        parent = (
            await db.execute(
                select(Card).where(
                    Card.id == parent_card_id,
                    *read_scope.where(Card, mode="module"),
                )
            )
        ).scalar_one_or_none()
        sheet_ids = [c.id for c in sheets] if parent is not None else []
        if sheet_ids:
            edges_result = await db.execute(
                select(Relation).where(
                    ((Relation.source_id == parent_card_id) & (Relation.target_id.in_(sheet_ids)))
                    | ((Relation.target_id == parent_card_id) & (Relation.source_id.in_(sheet_ids)))
                )
            )
            linked_ids: set[uuid.UUID] = set()
            # The link to the parent counts in this fiscal year, as the cards do.
            for r in live_relations_in_fiscal_year(edges_result.scalars().all(), fy, fy_start):
                if r.source_id == parent_card_id:
                    linked_ids.add(r.target_id)
                else:
                    linked_ids.add(r.source_id)
            sheets = [c for c in sheets if c.id in linked_ids]
        else:
            sheets = []

    items: list[dict] = []
    total = 0.0

    if aggregate:
        # Parse and validate "<typeKey>:<fieldKey>" pairs; reject duplicates so the
        # same pair can never be summed twice by accident.
        pairs: list[tuple[str, str]] = []
        seen_pairs: set[tuple[str, str]] = set()
        for entry in aggregate:
            if entry.count(":") != 1:
                raise HTTPException(400, f"Invalid aggregate spec: {entry!r}")
            type_key, field_key = entry.split(":", 1)
            if not _SAFE_KEY_RE.match(type_key) or not _SAFE_KEY_RE.match(field_key):
                raise HTTPException(400, f"Invalid aggregate spec: {entry!r}")
            pair = (type_key, field_key)
            if pair in seen_pairs:
                raise HTTPException(400, f"Duplicate aggregate spec: {entry!r}")
            seen_pairs.add(pair)
            pairs.append(pair)

        # Validate every pair against the metamodel up-front.
        for type_key, field_key in pairs:
            rel_type_result = await db.execute(select(CardType).where(CardType.key == type_key))
            rel_type_def = rel_type_result.scalars().first()
            if rel_type_def is None:
                raise HTTPException(400, f"Unknown aggregate type: {type_key!r}")
            valid_cost_field = any(
                f.get("key") == field_key and f.get("type") == "cost"
                for section in (rel_type_def.fields_schema or [])
                for f in section.get("fields", [])
            )
            if not valid_cost_field:
                raise HTTPException(
                    400,
                    f"{field_key!r} is not a cost field on {type_key!r}",
                )

        # Every live card of ``type``, not just the drilled ones, so a related
        # card's split denominator does not depend on the drill.
        primary_ids = [card.id for card in all_sheets]
        primary_id_set = {str(card.id) for card in all_sheets}
        # Request-wide: primary id -> related ids it sums, and related id -> its
        # cost summed over the selected fields of its type (one card, one source).
        sources_by_primary: dict[str, set[str]] = {}
        source_cost: dict[str, float] = {}

        for type_key, field_key in pairs:
            # Hidden related cards are never summed into a visible card's total.
            rel_result = await db.execute(
                select(Card).where(
                    Card.type == type_key,
                    Card.status == "ACTIVE",
                    *read_scope.where(Card, mode="module"),
                )
            )
            # A related card outside the current fiscal year contributes nothing.
            related_cards = [
                c
                for c in rel_result.scalars().all()
                if is_live_in_fiscal_year(c.lifecycle, fy, fy_start)
            ]
            related_cards = await _cards_showing_costs(db, user, related_cards)
            # An Initiative's PPM-owned field counts this year's lines only.
            related_costs = await load_fiscal_costs(
                db,
                card_type=type_key,
                field_keys=[field_key],
                initiative_ids=[c.id for c in related_cards],
                fiscal_year=fy,
                start_month=fy_start,
            )
            related_cost_by_id = {
                str(c.id): related_costs.value(c.id, field_key, c.attributes) for c in related_cards
            }
            related_id_set = {str(c.id) for c in related_cards}
            related_ids = [c.id for c in related_cards]

            if primary_ids and related_ids:
                edges_result = await db.execute(
                    select(Relation).where(
                        (
                            (Relation.source_id.in_(primary_ids))
                            & (Relation.target_id.in_(related_ids))
                        )
                        | (
                            (Relation.source_id.in_(related_ids))
                            & (Relation.target_id.in_(primary_ids))
                        )
                    )
                )
                # A relation outside the fiscal year sums nothing through it.
                edges = live_relations_in_fiscal_year(edges_result.scalars().all(), fy, fy_start)
            else:
                edges = []

            # Per primary card, dedupe related ids across parallel relation types.
            per_primary: dict[str, set[str]] = {}
            for r in edges:
                sid, tid = str(r.source_id), str(r.target_id)
                if sid in primary_id_set and tid in related_id_set:
                    per_primary.setdefault(sid, set()).add(tid)
                elif tid in primary_id_set and sid in related_id_set:
                    per_primary.setdefault(tid, set()).add(sid)

            linked_here: set[str] = set()
            for primary_id, linked in per_primary.items():
                sources_by_primary.setdefault(primary_id, set()).update(linked)
                linked_here |= linked
            for rid in linked_here:
                source_cost[rid] = source_cost.get(rid, 0.0) + related_cost_by_id.get(rid, 0)

        cost_by_primary = attribute_related_costs(
            sources_by_primary, source_cost, link_counts(sources_by_primary), attribution
        )

        emitted_sources: dict[str, set[str]] = {}
        for card in sheets:
            cid = str(card.id)
            cost = cost_by_primary.get(cid, 0.0)
            if not cost:
                continue
            emitted_sources[cid] = sources_by_primary[cid]
            items.append(
                {
                    "id": cid,
                    "name": card.name,
                    "cost": cost,
                    "lifecycle": card.lifecycle,
                    "attributes": _attributes_within(card, grouping_keys),
                    "source_ids": sorted(sources_by_primary[cid]),
                }
            )
            total += cost
        if attribution != SPLIT:
            # The tiles overlap where a related card is shared: count it once.
            total = distinct_total(emitted_sources, source_cost)
        source_costs = {
            rid: source_cost[rid] for linked in emitted_sources.values() for rid in linked
        }
    else:
        # Here a row's figure is the card's own cost; above, it is the sum of
        # the related cards', which were narrowed there.
        sheets = await _cards_showing_costs(db, user, sheets)
        # Drill-down with split: each item's own cost is shared between the
        # readable live cards of the parent's type it links to.
        parent_links: dict[str, int] = {}
        if parent is not None and attribution == SPLIT and sheets:
            parent_links = await _parent_type_link_counts(
                db, read_scope, parent.type, [c.id for c in sheets], fy, fy_start
            )
        # An Initiative's PPM-owned field counts this year's lines only, before
        # any split, so Split equally divides the year's figure.
        fiscal_costs = await load_fiscal_costs(
            db,
            card_type=type,
            field_keys=[cost_field],
            initiative_ids=[c.id for c in sheets],
            fiscal_year=fy,
            start_month=fy_start,
        )
        for card in sheets:
            cost = fiscal_costs.value(card.id, cost_field, card.attributes)
            lifetime = fiscal_costs.lifetime(card.id, cost_field)
            if parent is not None and attribution == SPLIT:
                # The all-years figure is shared the same way, so the note
                # compares the tile's share of the year with its share of all.
                count = parent_links.get(str(card.id), 0)
                cost = split_share(cost, count)
                if lifetime is not None:
                    lifetime = split_share(lifetime, count)
            if not cost:
                continue
            out_item: dict = {
                "id": str(card.id),
                "name": card.name,
                "cost": cost,
                "lifecycle": card.lifecycle,
                "attributes": _attributes_within(card, grouping_keys),
            }
            if lifetime is not None:
                out_item["lifetime_cost"] = lifetime
            basis = fiscal_costs.basis(type, card.id, cost_field, card.attributes)
            if basis is not None:
                out_item["cost_basis"] = basis
            items.append(out_item)
            total += cost
    items.sort(key=lambda x: x["cost"], reverse=True)

    groups = None
    if group_by:
        # Get group cards
        grp_result = await db.execute(
            select(Card).where(
                Card.type == group_by,
                Card.status == "ACTIVE",
                *read_scope.where(Card, mode="module"),
            )
        )
        grp_sheets = grp_result.scalars().all()
        grp_map = {str(g.id): g.name for g in grp_sheets}

        # Get relations
        sheet_ids = [card.id for card in sheets]
        grp_ids = [g.id for g in grp_sheets]
        rels_result = await db.execute(
            select(Relation).where(
                ((Relation.source_id.in_(sheet_ids)) & (Relation.target_id.in_(grp_ids)))
                | ((Relation.source_id.in_(grp_ids)) & (Relation.target_id.in_(sheet_ids)))
            )
        )
        rels = live_relations_in_fiscal_year(rels_result.scalars().all(), fy, fy_start)

        # Item -> every group it links to. An item linked to two group cards
        # belongs to both; it is filed under the alphabetically first so the
        # single ``group`` no longer depends on which relation row came last.
        item_groups: dict[str, set[str]] = {}
        for r in rels:
            sid, tid = str(r.source_id), str(r.target_id)
            if tid in grp_map:
                item_groups.setdefault(sid, set()).add(grp_map[tid])
            elif sid in grp_map:
                item_groups.setdefault(tid, set()).add(grp_map[sid])

        for item in items:
            names = sorted(item_groups.get(item["id"], ()))
            item["groups"] = names
            item["group"] = primary_group(names)

        groups_dict = group_costs(items, attribution)
        groups = [
            {"name": k, "cost": v} for k, v in sorted(groups_dict.items(), key=lambda x: -x[1])
        ]

    payload: dict = {
        "items": items,
        "total": total,
        "groups": groups,
        "fiscal_year": fy,
        "fiscal_year_start": fy_start,
        "attribution": attribution,
    }
    if aggregate:
        payload["source_costs"] = source_costs
    return payload


async def _parent_type_link_counts(
    db: AsyncSession,
    read_scope: CardReadScope,
    parent_type: str,
    sheet_ids: list[uuid.UUID],
    fy: int,
    fy_start: int,
) -> dict[str, int]:
    """Sheet id -> number of readable, active, live cards of ``parent_type``
    linked to it in either direction, each card counted once whatever the
    number of relation types between them."""
    parents_result = await db.execute(
        select(Card.id, Card.lifecycle).where(
            Card.type == parent_type,
            Card.status == "ACTIVE",
            *read_scope.where(Card, mode="module"),
        )
    )
    parent_ids = [
        card_id
        for card_id, lifecycle in parents_result.all()
        if is_live_in_fiscal_year(lifecycle, fy, fy_start)
    ]
    if not parent_ids:
        return {}
    parent_id_set = {str(pid) for pid in parent_ids}
    sheet_id_set = {str(sid) for sid in sheet_ids}
    rels = (
        (
            await db.execute(
                select(Relation).where(
                    ((Relation.source_id.in_(parent_ids)) & (Relation.target_id.in_(sheet_ids)))
                    | ((Relation.source_id.in_(sheet_ids)) & (Relation.target_id.in_(parent_ids)))
                )
            )
        )
        .scalars()
        .all()
    )
    linked: dict[str, set[str]] = {}
    # A share is split only between the cards a link counts for this year.
    rels = live_relations_in_fiscal_year(rels, fy, fy_start)
    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in parent_id_set and tid in sheet_id_set:
            linked.setdefault(tid, set()).add(sid)
        if tid in parent_id_set and sid in sheet_id_set:
            linked.setdefault(sid, set()).add(tid)
    return {sheet_id: len(parents) for sheet_id, parents in linked.items()}


@router.get("/capability-heatmap")
async def capability_heatmap(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    metric: str = Query("app_count"),
    attribution: str = Query("full"),
):
    """Business capability heatmap data with hierarchy.

    ``total_cost`` per capability sums its applications' cost fields. With
    ``attribution="full"`` (the default) an application linked to several
    capabilities counts in full on each; with ``"split"`` its cost is divided
    equally between the readable capabilities it links to. Each application
    lists those capabilities (``capability_ids``) so the page can roll a branch
    up without counting a shared application twice.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    # M-3: Whitelist valid metric values
    if metric not in {"app_count", "total_cost", "risk_count"}:
        raise HTTPException(400, f"Invalid metric: {metric!r}")
    try:
        attribution = parse_attribution(attribution)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if metric == "total_cost":
        await PermissionService.require_permission(db, user, "costs.view")
    # The costs are the applications', so a View deny on Application takes
    # `costs.view` away here too.
    can_view_costs_global = await PermissionService.has_app_permission(
        db, user, "costs.view", card_type_key="Application"
    )
    read_scope = await CardReadScope.load(db, user)
    readable = read_scope.where(Card, mode="module")
    # Get all business capabilities
    caps_result = await db.execute(
        select(Card)
        .where(
            Card.type == "BusinessCapability",
            Card.status == "ACTIVE",
            *readable,
        )
        .order_by(Card.name)
    )
    caps = caps_result.scalars().all()
    cap_ids = [c.id for c in caps]

    # Get Application type schema for dynamic field resolution
    app_type_result = await db.execute(select(CardType).where(CardType.key == "Application"))
    app_type = app_type_result.scalars().first()
    app_fields_schema = app_type.fields_schema if app_type else []

    # Detect cost fields from schema
    cost_field_keys = []
    for section in app_fields_schema or []:
        for field in section.get("fields", []):
            if field.get("type") == "cost":
                cost_field_keys.append(field["key"])

    # Get related applications via relations
    apps_result = await db.execute(
        select(Card).where(Card.type == "Application", Card.status == "ACTIVE", *readable)
    )
    apps = apps_result.scalars().all()
    app_map = {str(a.id): a for a in apps}

    # Get ALL relations touching applications (for dynamic filtering by any related type)
    app_ids = [a.id for a in apps]
    rels_result = await db.execute(
        select(Relation).where(
            (Relation.source_id.in_(cap_ids + app_ids))
            | (Relation.target_id.in_(cap_ids + app_ids))
        )
    )
    rels = rels_result.scalars().all()

    # Collect IDs of all related non-application cards
    related_ids: set[str] = set()
    app_id_set = {str(a.id) for a in apps}
    cap_id_set = {str(c.id) for c in caps}
    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in app_id_set:
            related_ids.add(tid)
        elif tid in app_id_set:
            related_ids.add(sid)
    related_ids -= app_id_set
    related_ids -= cap_id_set

    # Fetch related cards in bulk. Applications are seeded first so an
    # application-to-application relation (a self-referencing type) resolves —
    # excluding them dropped such rows from the filter maps altogether.
    related_map: dict[str, dict] = {
        str(a.id): {"id": str(a.id), "name": a.name, "type": a.type} for a in apps
    }
    if related_ids:
        rel_cards_result = await db.execute(
            select(Card).where(Card.id.in_(list(related_ids)), Card.status == "ACTIVE", *readable)
        )
        for card in rel_cards_result.scalars().all():
            related_map[str(card.id)] = {"id": str(card.id), "name": card.name, "type": card.type}

    # Build cap_id -> [app_card] and app -> {type: [related_id]} mappings
    cap_apps: dict[str, list] = {str(c.id): [] for c in caps}
    app_related: dict[str, dict[str, list[str]]] = {}  # app_id -> {type_key: [related_id, ...]}
    # Same shape keyed by RELATION type, so the report can filter "owned by" apart
    # from "used by" when several relation types reach one card type. The
    # card-type map above stays — it is the union, and what existing saved
    # reports and deep links are keyed on.
    app_related_by_rel: dict[str, dict[str, list[str]]] = {}
    # Both maps are keyed by CARD, while `rels` carries one row per relation — and
    # two cards may be connected by several relation types. Track what has been
    # added so a capability never lists the same application twice.
    cap_app_seen: dict[str, set[str]] = {cid: set() for cid in cap_apps}
    # The lifecycles of the relations linking each capability to each app, for
    # the map's time travel: the client places an app under a capability only
    # while one of them is in effect at the travelled date. Kept per
    # (capability, app) because two relation types may link the same pair; an
    # undated link makes the pair always linked, which is sent as nothing.
    cap_app_link_lcs: dict[tuple[str, str], list[dict]] = {}
    cap_app_undated: set[tuple[str, str]] = set()
    # App -> the readable capabilities it is linked to, derived from `cap_apps`
    # links only (both ends already read-scoped), never from raw relation rows.
    app_caps: dict[str, set[str]] = {}

    def _link_cap_app(cap_id: str, app_id: str, lifecycle: dict | None) -> None:
        if lifecycle:
            cap_app_link_lcs.setdefault((cap_id, app_id), []).append(lifecycle)
        else:
            cap_app_undated.add((cap_id, app_id))
        if app_id in cap_app_seen[cap_id]:
            return
        cap_app_seen[cap_id].add(app_id)
        cap_apps[cap_id].append(app_map[app_id])
        app_caps.setdefault(app_id, set()).add(cap_id)

    # The same for the filter maps: per application, per relation-type key (and
    # side), per related card, the lifecycles of the relations behind the entry
    # — only where every one of them is dated, so the client can tell which
    # related cards an application is linked to at the travelled date. An
    # undated link is sent as nothing, which reads as always in effect.
    related_link_lcs: dict[tuple[str, str, str], list[dict]] = {}
    related_link_undated: set[tuple[str, str, str]] = set()

    def _note_related_link(
        app_id: str, rel_key: str, related_id: str, lifecycle: dict | None
    ) -> None:
        key = (app_id, rel_key, related_id)
        if lifecycle:
            related_link_lcs.setdefault(key, []).append(lifecycle)
        else:
            related_link_undated.add(key)

    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in cap_id_set and tid in app_map:
            _link_cap_app(sid, tid, r.lifecycle)
        elif tid in cap_id_set and sid in app_map:
            _link_cap_app(tid, sid, r.lifecycle)
        # app -> related card relations (for filtering). `if`/`if`, not `elif`:
        # a self-referencing row belongs to BOTH applications, and lands under
        # a per-side key (`<type>__out` / `<type>__in`) so the report can tell
        # "has site" from "is site of"; a cross-type row keeps the bare key.
        # Both ends are portfolio cards ⇒ the type is self-referencing (the
        # portfolio is every active card of one type).
        self_pair = sid in app_id_set and tid in app_id_set
        if sid in app_id_set and tid in related_map:
            app_related.setdefault(sid, {}).setdefault(related_map[tid]["type"], []).append(tid)
            rel_key = f"{r.type}__out" if self_pair else r.type
            app_related_by_rel.setdefault(sid, {}).setdefault(rel_key, []).append(tid)
            _note_related_link(sid, rel_key, tid, r.lifecycle)
        if tid in app_id_set and sid in related_map:
            app_related.setdefault(tid, {}).setdefault(related_map[sid]["type"], []).append(sid)
            rel_key = f"{r.type}__in" if self_pair else r.type
            app_related_by_rel.setdefault(tid, {}).setdefault(rel_key, []).append(sid)
            _note_related_link(tid, rel_key, sid, r.lifecycle)

    # Tag assignments per application (for tag filter)
    cap_app_tag_ids: dict[str, list[str]] = {}
    if app_ids:
        ct_rows = await db.execute(select(CardTag).where(CardTag.card_id.in_(app_ids)))
        for ct in ct_rows.scalars().all():
            cap_app_tag_ids.setdefault(str(ct.card_id), []).append(str(ct.tag_id))

    tg_rows = await db.execute(select(TagGroup).order_by(TagGroup.name))
    cap_tag_groups_payload = []
    for tg in tg_rows.scalars().all():
        if tg.restrict_to_types and "Application" not in tg.restrict_to_types:
            continue
        t_rows = await db.execute(select(Tag).where(Tag.tag_group_id == tg.id).order_by(Tag.name))
        cap_tag_groups_payload.append(
            {
                "id": str(tg.id),
                "name": tg.name,
                "mode": tg.mode,
                "tags": [
                    {"id": str(t.id), "name": t.name, "color": t.color}
                    for t in t_rows.scalars().all()
                ],
            }
        )

    related_lifecycles_by_app: dict[str, dict[str, dict[str, list[dict]]]] = {}
    for (aid, rel_key, related_id), lcs in related_link_lcs.items():
        if (aid, rel_key, related_id) in related_link_undated:
            continue
        related_lifecycles_by_app.setdefault(aid, {}).setdefault(rel_key, {})[related_id] = lcs

    def _app_to_dict(a):
        aid = str(a.id)
        by_type = app_related.get(aid, {})
        attrs = a.attributes
        if attrs and not can_view_costs_global and cost_field_keys:
            attrs = {k: v for k, v in attrs.items() if k not in cost_field_keys}
        out = {
            "id": aid,
            "name": a.name,
            "subtype": a.subtype,
            "attributes": attrs,
            "lifecycle": a.lifecycle,
            # Deduped: a related card reached through two relation types is one
            # card, and these lists drive filter matching and counts.
            "org_ids": sorted(set(by_type.get("Organization", []))),
            "related_by_type": {k: sorted(set(v)) for k, v in by_type.items()},
            "related_by_rel_type": {
                k: sorted(set(v)) for k, v in app_related_by_rel.get(aid, {}).items()
            },
            "tag_ids": cap_app_tag_ids.get(aid, []),
            "capability_ids": sorted(app_caps.get(aid, ())),
        }
        # `{relation-type key (per side as in related_by_rel_type): {related id:
        # [lifecycle, …]}}` for the entries whose every relation is dated; the
        # key is absent when none is, like `app_link_lifecycles`.
        related_lifecycles = related_lifecycles_by_app.get(aid)
        if related_lifecycles:
            out["related_link_lifecycles"] = related_lifecycles
        return out

    # Collect relation filter options grouped by type (visible types only)
    all_type_keys_result = await db.execute(select(CardType).where(CardType.is_hidden.is_(False)))
    visible_type_keys = {t.key for t in all_type_keys_result.scalars().all()}

    filterable_types: dict[str, list[dict]] = {}
    for rd in related_map.values():
        ft = rd["type"]
        if ft not in visible_type_keys:
            continue
        if ft not in filterable_types:
            filterable_types[ft] = []
        filterable_types[ft].append(rd)
    for members in filterable_types.values():
        members.sort(key=lambda x: x["name"])

    # The three aggregates are the map NOW (an assistant reads them verbatim
    # through `get_capability_heatmap`): they count a capability-application
    # pair only while a relation linking the two is in effect today, and a
    # split share divides between the capabilities linked today. The `apps`
    # lists stay complete — the web client recomputes every figure itself at
    # the travelled date from them and `app_link_lifecycles`.
    today_pairs = link_keys_in_effect(cap_app_link_lcs, cap_app_undated)
    caps_today: dict[str, int] = {}
    for _cid, aid in today_pairs:
        caps_today[aid] = caps_today.get(aid, 0) + 1

    # Build hierarchy-aware data
    cap_redact = await card_cost_redaction_map(db, user, caps)
    items = []
    for c in caps:
        cid = str(c.id)
        linked_apps = cap_apps.get(cid, [])
        apps_today = [a for a in linked_apps if (cid, str(a.id)) in today_pairs]
        app_count = len(apps_today)

        total_cost = 0.0
        if can_view_costs_global:
            for a in apps_today:
                attrs = a.attributes or {}
                app_cost = sum(cost_value(attrs.get(ck)) for ck in cost_field_keys)
                if attribution == SPLIT:
                    app_cost = split_share(app_cost, caps_today[str(a.id)])
                total_cost += app_cost

        risk_count = sum(1 for a in apps_today if (a.lifecycle or {}).get("endOfLife"))

        item = {
            "id": cid,
            "name": c.name,
            "parent_id": str(c.parent_id) if c.parent_id else None,
            "app_count": app_count,
            "total_cost": total_cost,
            "risk_count": risk_count,
            "attributes": redacted_attributes(c, cap_redact),
            "apps": [_app_to_dict(a) for a in linked_apps],
        }
        # Only the links every relation of which is dated; the key is absent
        # when none is, so an undated landscape pays nothing for it.
        link_lifecycles = {
            str(a.id): cap_app_link_lcs[(cid, str(a.id))]
            for a in linked_apps
            if (cid, str(a.id)) in cap_app_link_lcs and (cid, str(a.id)) not in cap_app_undated
        }
        if link_lifecycles:
            item["app_link_lifecycles"] = link_lifecycles
        items.append(item)

    payload = {
        "items": items,
        "metric": metric,
        "attribution": attribution,
        "filterable_types": filterable_types,
        # Relation types reaching each filterable card type, so the report can
        # offer a facet per relationship when several share a card-type pair.
        "relation_types": [
            {
                "key": rt.key,
                "label": rt.label,
                "reverse_label": rt.reverse_label,
                "source_type_key": rt.source_type_key,
                "target_type_key": rt.target_type_key,
                "other_type_key": (
                    rt.target_type_key
                    if rt.source_type_key == "Application"
                    else rt.source_type_key
                ),
                "translations": rt.translations or {},
            }
            for rt in (
                await db.execute(
                    select(RelationType).where(
                        RelationType.is_hidden.is_(False),
                        or_(
                            RelationType.source_type_key == "Application",
                            RelationType.target_type_key == "Application",
                        ),
                    )
                )
            )
            .scalars()
            .all()
        ],
        "fields_schema": app_fields_schema,
        "tag_groups": cap_tag_groups_payload,
    }
    # No facet for a relationship whose other end the reader may not see.
    payload["relation_types"] = [
        rt
        for rt in payload["relation_types"]
        if read_scope.type_readable(rt["other_type_key"], mode="module")
    ]
    return payload


def _speaks_for_collapse(candidate: Relation, current: Relation, today: date) -> bool:
    """Whether ``candidate`` should replace ``current`` as the one row an edge
    collapsing several rows of one relation type carries: wider dates
    (``lifecycle_breadth``) win, then the smaller id."""
    cand = lifecycle_breadth(candidate.lifecycle, on=today)
    held = lifecycle_breadth(current.lifecycle, on=today)
    if cand > held:
        return True
    if cand < held:
        return False
    return str(candidate.id) < str(current.id)


@router.get("/dependencies")
async def dependencies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    center_id: str | None = Query(None),
    depth: int = Query(2, ge=1, le=3),
    type: str | None = Query(None),
    in_effect_only: bool = Query(
        False,
        description=(
            "Drop relations not in effect today by their own lifecycle dates. Off by "
            "default: the Dependencies report travels in time and filters each edge "
            "at the travelled date from its `lifecycle`."
        ),
    ),
):
    """Dependency / interface map: nodes + edges for graph rendering.

    Every relation is returned by default, each edge carrying its own
    ``lifecycle`` when it has dates (absent means always in effect), so the
    report can decide what a relation does at the date it travels to. With
    ``in_effect_only`` the graph is the landscape today — what an impact
    analysis asks about — and the BFS never walks a planned or ended relation.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    # Always load ALL active cards for ancestor path resolution — every card the
    # reader may see. Filtering this one load removes hidden cards from the
    # nodes, from every edge (both ends must be visible) and from ancestor
    # paths, and stops the BFS from bridging through a hidden card.
    read_scope = await CardReadScope.load(db, user)
    full_result = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    )
    all_sheets = full_result.scalars().all()
    full_map = {str(card.id): card for card in all_sheets}

    # Apply optional type filter for the graph scope
    if type:
        sheet_map = {k: v for k, v in full_map.items() if v.type == type}
    else:
        sheet_map = dict(full_map)

    # Get relations involving visible cards + relation type labels
    all_card_ids = list(sheet_map.keys())
    if all_card_ids:
        card_uuids = [uuid.UUID(cid) for cid in all_card_ids]
        rels_stmt = select(Relation).where(
            (Relation.source_id.in_(card_uuids)) | (Relation.target_id.in_(card_uuids))
        )
        if in_effect_only:
            rels_stmt = rels_stmt.where(lifecycle_in_effect_sql(Relation))
        rels_result = await db.execute(rels_stmt)
    else:
        rels_result = await db.execute(select(Relation).where(False))
    rels = rels_result.scalars().all()

    rt_result = await db.execute(
        select(RelationType.key, RelationType.label, RelationType.reverse_label)
    )
    rel_type_info = {row[0]: {"label": row[1], "reverse_label": row[2]} for row in rt_result.all()}

    # If center_id, do BFS to limited depth
    if center_id and center_id in sheet_map:
        # Build adjacency list
        adj: dict[str, list[tuple[str, str]]] = {}  # id -> [(neighbor_id, rel_type)]
        for r in rels:
            sid, tid = str(r.source_id), str(r.target_id)
            if sid in sheet_map and tid in sheet_map:
                adj.setdefault(sid, []).append((tid, r.type))
                adj.setdefault(tid, []).append((sid, r.type))

        # BFS
        visited: set[str] = {center_id}
        frontier: set[str] = {center_id}
        for _ in range(depth):
            next_frontier: set[str] = set()
            for nid in frontier:
                for neighbor, _ in adj.get(nid, []):
                    if neighbor not in visited:
                        visited.add(neighbor)
                        next_frontier.add(neighbor)
            frontier = next_frontier

        visible_ids = visited
    else:
        visible_ids = set(all_card_ids)

    # Helper: build ancestor path names (root-first) using full_map
    def _ancestor_path(card_id: str) -> list[str]:
        path: list[str] = []
        cur = full_map.get(card_id)
        seen: set[str] = set()
        while cur and cur.parent_id:
            pid = str(cur.parent_id)
            if pid in seen:
                break
            seen.add(pid)
            parent = full_map.get(pid)
            if not parent:
                break
            path.insert(0, parent.name)
            cur = parent
        return path

    # Build nodes
    visible_cards = [c for c in (sheet_map.get(nid) for nid in visible_ids) if c]
    # One pair of bulk queries for the whole graph, not one per node. Cards
    # whose type has logos switched off never appear in the map, so the view
    # needs no rule of its own.
    logos = await logo_updated_map(db, visible_cards)
    redact = await card_cost_redaction_map(db, user, visible_cards)

    nodes = []
    for nid in visible_ids:
        card = sheet_map.get(nid)
        if not card:
            continue
        logo_at = logos.get(card.id)
        nodes.append(
            {
                "id": nid,
                "name": card.name,
                "type": card.type,
                "subtype": card.subtype,
                # The card's other name: the Layered Dependency View offers it
                # as an "Alias" row under the name, like the subtype (#1211).
                "alias": card.alias,
                "lifecycle": card.lifecycle,
                "attributes": redacted_attributes(card, redact),
                "parent_id": str(card.parent_id) if card.parent_id else None,
                "path": _ancestor_path(nid),
                "logo_updated_at": logo_at.isoformat() if logo_at else None,
            }
        )

    # Build edges (only between visible nodes). Keyed by card pair AND
    # relation type: two cards may be connected by several relation types and
    # each carries its own verb / attributes, so each contributes its own edge. Two
    # rows of the SAME type between the same pair (either direction, a
    # self-referencing type) still collapse to one — and the row that speaks for
    # them is the one whose dates cover the most (`lifecycle_breadth`): undated
    # if any row is, else one in effect today, else the one ending latest. Ties
    # go to the smaller row id, so the choice never depends on row order.
    collapsed: dict[str, Relation] = {}
    today = datetime.now(timezone.utc).date()
    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in visible_ids and tid in visible_ids:
            edge_key = f"{min(sid, tid)}:{max(sid, tid)}:{r.type}"
            current = collapsed.get(edge_key)
            if current is None or _speaks_for_collapse(r, current, today):
                collapsed[edge_key] = r
    edge_redact = await relation_cost_redaction_map(
        db, user, ((r.type, r.source_id) for r in collapsed.values())
    )
    edges = []
    for r in collapsed.values():
        rt_info = rel_type_info.get(r.type, {})
        edge = {
            "source": str(r.source_id),
            "target": str(r.target_id),
            "type": r.type,
            "label": rt_info.get("label", r.type),
            "reverse_label": rt_info.get("reverse_label"),
            "description": r.description,
            "attributes": without_cost_keys(r.attributes, edge_redact.get((r.type, r.source_id))),
        }
        # The relation's own dates, for the client's time travel. Only a dated
        # relation carries the key: absent means always in effect.
        if r.lifecycle:
            edge["lifecycle"] = r.lifecycle
        edges.append(edge)

    return {"nodes": nodes, "edges": edges}


@router.get("/data-quality")
async def data_quality(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    """Data quality & completeness dashboard.

    Counts only the cards the reader may see. ``orphaned`` stays the system
    truth — "no relation at all", counting relations to hidden cards — so the
    tile keeps agreeing with ``orphaned_condition()`` behind its drill-down.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    read_scope = await CardReadScope.load(db, user)
    result = await db.execute(
        select(Card).where(Card.status == "ACTIVE", *read_scope.where(Card, mode="module"))
    )
    sheets = result.scalars().all()

    # By-type stats
    type_stats: dict[str, dict] = {}
    all_data_quality_scores = []
    for card in sheets:
        t = card.type
        if t not in type_stats:
            type_stats[t] = {
                "total": 0,
                "complete": 0,
                "partial": 0,
                "minimal": 0,
                "sum_data_quality": 0,
            }
        ts = type_stats[t]
        ts["total"] += 1
        ts["sum_data_quality"] += card.data_quality or 0
        all_data_quality_scores.append(card.data_quality or 0)
        ts[band_of(card.data_quality)] += 1

    # Overall completion
    overall = (
        round(sum(all_data_quality_scores) / len(all_data_quality_scores), 1)
        if all_data_quality_scores
        else 0
    )

    # Lifecycle completeness
    with_lifecycle = sum(1 for card in sheets if card.lifecycle and any(card.lifecycle.values()))

    # Orphaned items (no relation in effect) — the inventory filter's own
    # definition (`card_flags.connected_card_ids`), so the tile and the view it
    # deep-links to agree.
    all_ids = {str(card.id) for card in sheets}
    connected_result = await db.execute(connected_card_ids())
    connected = {str(row[0]) for row in connected_result.all()}
    orphaned = len(all_ids - connected)

    # Stale items — same cutoff the inventory's Stale filter uses, so the tile
    # and the view it deep-links to always agree.
    cutoff = stale_cutoff()
    stale = sum(1 for card in sheets if card.updated_at and card.updated_at < cutoff)

    # EOL coverage, per card type. Only the types that track End of Life (the
    # type's own End of Life section toggle — Applications and IT Components
    # unless an admin says otherwise) can carry one, so this counts that
    # population rather than every card — a share of the whole inventory
    # would read as a rounding error.
    # Split by where the information came from, because the two are not
    # interchangeable: a vendor link keeps itself current, a hand-entered date
    # is only as good as the last person to review it. Same predicates as the
    # EOL report (`card_flags`), so the chart and the report agree.
    eol_coverage = []
    for type_key in await eol_type_keys(db):
        of_type = [card for card in sheets if card.type == type_key]
        if not of_type:
            continue
        linked = sum(1 for card in of_type if has_eol_link(card.attributes))
        manual = sum(
            1
            for card in of_type
            if not has_eol_link(card.attributes) and has_manual_eol(card.lifecycle)
        )
        eol_coverage.append(
            {
                "type": type_key,
                "linked": linked,
                "manual": manual,
                # The negation of the shared predicate, not `total - linked
                # - manual`: deriving it arithmetically would be a second
                # definition of "missing" that could drift from the one the
                # EOL report uses.
                "missing": sum(
                    1 for card in of_type if not has_eol_coverage(card.attributes, card.lifecycle)
                ),
                "total": len(of_type),
            }
        )

    # By-type breakdown
    by_type = []
    for t, ts in sorted(
        type_stats.items(), key=lambda x: x[1]["sum_data_quality"] / max(x[1]["total"], 1)
    ):
        by_type.append(
            {
                "type": t,
                "total": ts["total"],
                "complete": ts["complete"],
                "partial": ts["partial"],
                "minimal": ts["minimal"],
                "avg_data_quality": round(ts["sum_data_quality"] / max(ts["total"], 1), 1),
            }
        )

    # Worst offenders (20 lowest completion)
    worst = sorted(sheets, key=lambda card: card.data_quality or 0)[:20]
    worst_items = [
        {
            "id": str(card.id),
            "name": card.name,
            "type": card.type,
            "data_quality": card.data_quality or 0,
            "updated_at": card.updated_at.isoformat() if card.updated_at else None,
        }
        for card in worst
    ]

    return {
        "overall_data_quality": overall,
        "total_items": len(sheets),
        "with_lifecycle": with_lifecycle,
        "orphaned": orphaned,
        "stale": stale,
        "eol_coverage": eol_coverage,
        "by_type": by_type,
        "worst_items": worst_items,
    }


@router.get("/data-quality/cards")
async def data_quality_cards(
    type: str | None = Query(default=None, description="Card type key"),
    band: str | None = Query(default=None, description="complete | partial | minimal"),
    scope: str | None = Query(
        default=None,
        description=(
            "orphaned | stale | eol_linked | eol_manual | eol_missing. The three "
            "`eol_*` scopes are the EOL coverage chart's segments and pair with `type`."
        ),
    ),
    limit: int = Query(default=200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The cards behind one slice of the data-quality dashboard.

    Backs the side panel opened by clicking a bar segment / KPI tile: same
    population as `/reports/data-quality` (ACTIVE cards only), narrowed to one
    type, quality band and/or flag. `total` is the untruncated count so the
    panel can say "showing N of M".
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")

    if band is not None and band not in DQ_BAND_BOUNDS:
        raise HTTPException(status_code=400, detail=f"Unknown band: {band}")
    eol_scopes = {f"eol_{bucket}": bucket for bucket in EOL_BUCKETS}
    if scope is not None and scope not in ("orphaned", "stale", *eol_scopes):
        raise HTTPException(status_code=400, detail=f"Unknown scope: {scope}")

    read_scope = await CardReadScope.load(db, user)
    conditions = [Card.status == "ACTIVE", *read_scope.where(Card, mode="module")]
    if type:
        conditions.append(Card.type == type)
    if band:
        conditions.append(dq_band_condition([band]))
    if scope == "stale":
        conditions.append(stale_condition())
    elif scope == "orphaned":
        conditions.append(orphaned_condition())
    elif scope in eol_scopes:
        conditions.append(
            eol_bucket_condition(eol_scopes[scope], eol_types=await eol_type_keys(db))
        )

    total_result = await db.execute(select(func.count()).select_from(Card).where(*conditions))
    total = total_result.scalar_one()

    result = await db.execute(
        select(Card)
        .where(*conditions)
        .order_by(Card.data_quality.asc(), Card.name.asc())
        .limit(limit)
    )
    cards = result.scalars().all()

    return {
        "total": total,
        "items": [
            {
                "id": str(card.id),
                "name": card.name,
                "type": card.type,
                "subtype": card.subtype,
                "data_quality": card.data_quality or 0,
                "updated_at": card.updated_at.isoformat() if card.updated_at else None,
            }
            for card in cards
        ],
    }


# ---------------------------------------------------------------------------
#  EOL Risk & Impact report
# ---------------------------------------------------------------------------

# The classifiers and the upstream fetch live in `services/eol_service.py`:
# the inventory grid asks the same question of the same cards, and two
# implementations of "approaching" would be two different answers to the same
# user looking at one component in two places.


@router.get("/eol")
async def eol_report(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """End-of-Life risk & impact report.

    Returns every card of a type that tracks End of Life (Applications and IT
    Components by default; see ``card_flags.type_tracks_eol``) with linked EOL data
    (from endoflife.date API) *or* manually maintained lifecycle dates,
    enriched with live cycle information and impact mapping
    (IT Component → related Applications).

    Each item includes a ``source`` field: ``"api"`` for items linked
    to endoflife.date, ``"custom"`` for items linked to one of the
    organisation's own custom EOL products, ``"manual"`` for items with only a hand-entered
    ``endOfLife`` lifecycle date, and ``"none"`` for cards carrying neither.

    Those last ones (``status: "missing"``) are the answer to "which of my
    hundreds of IT Components has nobody recorded an end of life for?"
    ([#1065](https://github.com/vincentmakes/turbo-ea/discussions/1065)). The
    report used to drop them silently, which made the one question the report
    is best placed to answer the one it could not.
    """
    await PermissionService.require_permission(db, user, "reports.ea_dashboard")
    read_scope = await CardReadScope.load(db, user)
    # 1. Fetch every active card the reader may see of a type that tracks End
    #    of Life (`card_flags.type_tracks_eol`)
    eol_types = await eol_type_keys(db)
    result = await db.execute(
        select(Card).where(
            Card.status == "ACTIVE",
            Card.type.in_(eol_types),
            *read_scope.where(Card, mode="module"),
        )
    )
    all_sheets = result.scalars().all()

    # Split into API-linked, manually-maintained, and uncovered sets. The
    # coverage predicates come from `card_flags` so the report, the Data
    # Quality tile and the inventory filter cannot disagree about which cards
    # count as "missing".
    api_sheets = []
    manual_sheets = []
    missing_sheets = []

    for card in all_sheets:
        if has_eol_link(card.attributes):
            api_sheets.append(card)
        elif has_manual_eol(card.lifecycle):
            manual_sheets.append(card)
        else:
            missing_sheets.append(card)

    if not all_sheets:
        return {
            "items": [],
            "summary": {
                "eol": 0,
                "approaching": 0,
                "supported": 0,
                "missing": 0,
                "impacted_apps": 0,
                "manual": 0,
            },
        }

    # 2. Batch-fetch unique products from endoflife.date (for API-linked
    #    items). Links to a custom EOL product resolve from the database
    #    instead and are never sent upstream.
    linked_products = {(card.attributes or {})["eol_product"] for card in api_sheets}
    custom_cycles = await load_custom_cycles(db, linked_products)
    product_cycles = await fetch_cycles_for_products(linked_products)

    # 3. Get relations between ITComponent and Application for impact mapping.
    #    Uncovered components are included: "what would this hit if it went
    #    end of life" is exactly the argument for going and finding out.
    all_eol_sheets = api_sheets + manual_sheets + missing_sheets
    it_ids = [card.id for card in all_eol_sheets if card.type == "ITComponent"]
    app_map = {str(card.id): card for card in all_sheets if card.type == "Application"}
    if it_ids and "Application" not in eol_types:
        # Applications are the impact, whether or not they track End of Life
        # themselves: an admin who turned EOL off for them still needs to see
        # which of them a component going end of life would hit.
        apps = await db.execute(
            select(Card).where(
                Card.status == "ACTIVE",
                Card.type == "Application",
                *read_scope.where(Card, mode="module"),
            )
        )
        app_map = {str(card.id): card for card in apps.scalars().all()}
    it_to_apps: dict[str, list[dict]] = {}

    if it_ids:
        # Only a relation in effect today makes an application impacted.
        rels_result = await db.execute(
            select(Relation).where(
                (Relation.source_id.in_(it_ids)) | (Relation.target_id.in_(it_ids)),
                lifecycle_in_effect_sql(Relation),
            )
        )
        rels = rels_result.scalars().all()
        it_id_strs = {str(i) for i in it_ids}
        # An ITComponent may reach the same Application through several relation
        # types; list each affected application ONCE, so the per-item count
        # agrees with `summary.impacted_apps` (which is a set).
        seen_apps: dict[str, set[str]] = {}

        def _add_app(it_id: str, app_id: str) -> None:
            if app_id in seen_apps.setdefault(it_id, set()):
                return
            seen_apps[it_id].add(app_id)
            it_to_apps.setdefault(it_id, []).append(
                {
                    "id": app_id,
                    "name": app_map[app_id].name,
                    "lifecycle": app_map[app_id].lifecycle,
                }
            )

        for r in rels:
            sid, tid = str(r.source_id), str(r.target_id)
            # ITComponent → Application relation in either direction
            if sid in it_id_strs and tid in app_map:
                _add_app(sid, tid)
            elif tid in it_id_strs and sid in app_map:
                _add_app(tid, sid)

    # 4. Build response items
    items = []
    counts = {"eol": 0, "approaching": 0, "supported": 0}
    manual_count = 0
    eol_impacted_app_ids: set[str] = set()
    approaching_impacted_app_ids: set[str] = set()

    # 4a. API-linked items
    for card in api_sheets:
        attrs = card.attributes or {}
        product = attrs["eol_product"]
        cycle_key = str(attrs["eol_cycle"])

        # Match cycle data
        is_custom = is_custom_product(product)
        cycles = (custom_cycles if is_custom else product_cycles).get(product, [])
        cycle_data = find_cycle(cycles, cycle_key)

        status = "unknown"
        if cycle_data:
            status = eol_status(cycle_data.get("eol"), cycle_data.get("support"))

        if status in counts:
            counts[status] += 1

        # Impact: affected apps
        affected_apps = it_to_apps.get(str(card.id), [])
        if card.type == "ITComponent":
            for app in affected_apps:
                if status == "eol":
                    eol_impacted_app_ids.add(app["id"])
                elif status == "approaching":
                    approaching_impacted_app_ids.add(app["id"])

        items.append(
            {
                "id": str(card.id),
                "name": card.name,
                "type": card.type,
                "subtype": card.subtype,
                "eol_product": product,
                "eol_product_title": cycles[0].get("title") if is_custom and cycles else None,
                "eol_cycle": cycle_key,
                "status": status,
                "source": "custom" if is_custom else "api",
                "cycle_data": cycle_data,
                "lifecycle": card.lifecycle,
                "affected_apps": affected_apps,
            }
        )

    # 4b. Manually maintained items (lifecycle.endOfLife set, no API link)
    for card in manual_sheets:
        lifecycle = card.lifecycle or {}
        status = manual_eol_status(lifecycle)
        manual_count += 1

        if status in counts:
            counts[status] += 1

        # Impact: affected apps
        affected_apps = it_to_apps.get(str(card.id), [])
        if card.type == "ITComponent":
            for app in affected_apps:
                if status == "eol":
                    eol_impacted_app_ids.add(app["id"])
                elif status == "approaching":
                    approaching_impacted_app_ids.add(app["id"])

        # Build synthetic cycle_data from lifecycle dates for timeline display
        manual_cycle_data = {}
        if lifecycle.get("active"):
            manual_cycle_data["releaseDate"] = lifecycle["active"]
        if lifecycle.get("phaseOut"):
            manual_cycle_data["support"] = lifecycle["phaseOut"]
        if lifecycle.get("endOfLife"):
            manual_cycle_data["eol"] = lifecycle["endOfLife"]

        items.append(
            {
                "id": str(card.id),
                "name": card.name,
                "type": card.type,
                "subtype": card.subtype,
                "eol_product": None,
                "eol_cycle": None,
                "status": status,
                "source": "manual",
                "cycle_data": manual_cycle_data if manual_cycle_data else None,
                "lifecycle": lifecycle,
                "affected_apps": affected_apps,
            }
        )

    # 4c. Cards nobody has recorded any end-of-life information for. They
    #     carry no dates, so they have no place on the timeline — but they are
    #     the population an architect has to work through, and until #1065
    #     nothing outside the admin mass-link screen listed them.
    for card in missing_sheets:
        items.append(
            {
                "id": str(card.id),
                "name": card.name,
                "type": card.type,
                "subtype": card.subtype,
                "eol_product": None,
                "eol_cycle": None,
                "status": "missing",
                "source": "none",
                "cycle_data": None,
                "lifecycle": card.lifecycle,
                "affected_apps": it_to_apps.get(str(card.id), []),
            }
        )

    # Sort: EOL first, then approaching, then supported, then the unrecorded.
    # "Missing" sorts last on purpose: it is a backlog to work through, not a
    # risk to act on today, and putting it above `supported` would bury the
    # cards whose dates someone has actually checked.
    status_order = {"eol": 0, "approaching": 1, "unknown": 2, "supported": 3, "missing": 4}
    items.sort(key=lambda x: (status_order.get(x["status"], 9), x["name"]))

    return {
        "items": items,
        "summary": {
            "eol": counts["eol"],
            "approaching": counts["approaching"],
            "supported": counts["supported"],
            "missing": len(missing_sheets),
            "impacted_apps": len(eol_impacted_app_ids),
            "approaching_impacted_apps": len(approaching_impacted_app_ids - eol_impacted_app_ids),
            "manual": manual_count,
        },
    }
