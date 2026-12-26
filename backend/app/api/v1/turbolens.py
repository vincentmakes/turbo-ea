"""TurboLens native integration — AI-powered EA intelligence.

Direct service calls replacing the old proxy-to-container pattern.
All TurboLens AI services now query the cards table directly and
use Turbo EA's AI configuration from app_settings.
"""

from __future__ import annotations

import enum
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Iterable, Sequence

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Float as SAFloat
from sqlalchemy import cast, func, not_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.compliance_regulation import ComplianceRegulation
from app.models.turbolens import (
    TurboLensAnalysisRun,
    TurboLensAssessment,
    TurboLensComplianceFinding,
    TurboLensDuplicateCluster,
    TurboLensModernization,
    TurboLensVendorAnalysis,
    TurboLensVendorHierarchy,
)
from app.models.user import User
from app.schemas.turbolens import (
    ComplianceBundleOut,
    ComplianceFindingAiVerdict,
    ComplianceFindingBulkDecisionUpdate,
    ComplianceFindingBulkDelete,
    ComplianceFindingBulkResult,
    ComplianceFindingCreate,
    ComplianceFindingDecisionUpdate,
    ComplianceFindingDetailUpdate,
    ComplianceFindingOut,
    DuplicateClusterOut,
    ModernizationOut,
    SecurityOverviewOut,
    SecurityScanRequest,
    TurboLensAnalysisRunOut,
    TurboLensArchitectRequest,
    TurboLensAssessmentCreate,
    TurboLensAssessmentUpdate,
    TurboLensCommitRequest,
    TurboLensDuplicateStatusUpdate,
    TurboLensModernizeRequest,
    TurboLensOverviewOut,
    TurboLensStatusOut,
    VendorAnalysisOut,
    VendorHierarchyOut,
)
from app.services.card_read_scope import CardReadScope, require_card_readable
from app.services.card_search import card_search_filter, card_search_rank
from app.services.cost_redaction import (
    card_cost_redaction_map,
    redacted_attributes,
    types_showing_costs,
)
from app.services.permission_service import PermissionService
from app.services.turbolens_ai import get_ai_config, is_ai_configured

logger = logging.getLogger(__name__)


# ── Enums ─────────────────────────────────────────────────────────────────


class AnalysisType(str, enum.Enum):
    VENDOR_ANALYSIS = "vendor_analysis"
    VENDOR_RESOLUTION = "vendor_resolution"
    DUPLICATE_DETECTION = "duplicate_detection"
    MODERNIZATION = "modernization"
    ARCHITECT = "architect"
    ARCHITECT_COMMIT = "architect_commit"
    COMPLIANCE = "compliance"


COMPLIANCE_SCAN_TYPES = (AnalysisType.COMPLIANCE,)

#: The runs whose stored ``results`` are counts, a card type key or scan
#: progress, never a card. The Architecture AI's are the model's own mapping
#: of the landscape and the Initiative it created. A new kind of run is
#: withheld from restricted readers until it is listed here.
CARDLESS_RUN_TYPES = (
    AnalysisType.VENDOR_ANALYSIS,
    AnalysisType.VENDOR_RESOLUTION,
    AnalysisType.DUPLICATE_DETECTION,
    AnalysisType.MODERNIZATION,
    AnalysisType.COMPLIANCE,
)


class AnalysisStatus(str, enum.Enum):
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


# ── Background task helper ────────────────────────────────────────────────


async def _run_analysis(
    run_id: str,
    service_fn: Callable[[AsyncSession], Awaitable[dict[str, Any]]],
    label: str,
) -> None:
    """Generic background task runner that updates TurboLensAnalysisRun status."""
    from app.database import async_session

    async with async_session() as db:
        try:
            result = await service_fn(db)

            run = await db.get(TurboLensAnalysisRun, uuid.UUID(run_id))
            if run:
                run.status = AnalysisStatus.COMPLETED
                run.completed_at = datetime.now(timezone.utc)
                run.results = result
                await db.commit()
        except Exception as e:
            logger.exception("%s failed: %s", label, e)
            # Use a fresh session since the original may be in a bad state
            async with async_session() as db2:
                run = await db2.get(TurboLensAnalysisRun, uuid.UUID(run_id))
                if run:
                    run.status = AnalysisStatus.FAILED
                    run.completed_at = datetime.now(timezone.utc)
                    run.error_message = str(e)
                    await db2.commit()


async def _create_analysis_run(
    db: AsyncSession,
    analysis_type: AnalysisType,
    user: User,
) -> TurboLensAnalysisRun:
    """Create an analysis run, raising 409 if one is already running."""
    existing = await db.execute(
        select(TurboLensAnalysisRun).where(
            TurboLensAnalysisRun.analysis_type == analysis_type,
            TurboLensAnalysisRun.status == AnalysisStatus.RUNNING,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(409, f"{analysis_type.value} analysis is already running")

    run = TurboLensAnalysisRun(
        id=uuid.uuid4(),
        analysis_type=analysis_type,
        status=AnalysisStatus.RUNNING,
        started_at=datetime.now(timezone.utc),
        created_by=user.id,
    )
    db.add(run)
    await db.commit()
    return run


router = APIRouter(prefix="/turbolens", tags=["TurboLens"])

# Sibling router for routes that semantically belong under /cards/{id}/...
# Mounted by api/v1/router.py alongside the main `router`. Kept here so the
# compliance code lives in one file but exposed at the URL users expect.
cards_router = APIRouter(prefix="/cards", tags=["TurboLens"])

# Compliance scanner sibling router. The compliance scanner conceptually
# moved out of TurboLens when the CVE half of the old "Security &
# Compliance" tab was removed — it's now a GRC concern, not an AI-
# intelligence one. Routes are physically defined further down in this
# file (they share _run_analysis / _create_analysis_run / _load_card_meta
# / AnalysisType helpers with the rest of the TurboLens AI scaffolding)
# but mounted at /compliance/* via this dedicated router so URL paths,
# OpenAPI tags, and permission keys are clean.
compliance_router = APIRouter(prefix="/compliance", tags=["Compliance"])


# ── Status & Overview ──────────────────────────────────────────────────────


@router.get("/status")
async def turbolens_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TurboLensStatusOut:
    """Check if TurboLens AI is configured, enabled, and ready."""
    from app.models.app_settings import AppSettings

    config = await get_ai_config(db)
    configured = is_ai_configured(config)

    settings_row = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = settings_row.scalar_one_or_none()
    general = (row.general_settings if row else None) or {}
    enabled = bool(general.get("turboLensEnabled", True))

    return TurboLensStatusOut(
        ai_configured=configured,
        ready=configured and enabled,
        enabled=enabled,
    )


#: The card types the vendor analyses read beside the Provider: they add up
#: their ``costTotalAnnual`` and describe them to the model
#: (``turbolens_vendors._load_cards_with_vendors``).
_VENDOR_SOURCE_TYPES = frozenset({"Application", "ITComponent"})


async def _total_annual_cost(
    db: AsyncSession, user: User, cards_by_type: dict[str, int], active: tuple[Any, ...]
) -> float:
    """The annual cost of the ``active`` cards, over the card types whose
    costs the reader's role shows (``types_showing_costs``): 0 without
    ``costs.view``, which the dashboard shows as no figure at all."""
    shown = await types_showing_costs(db, user, cards_by_type)
    if not shown:
        return 0
    result = await db.execute(
        select(func.sum(cast(Card.attributes["costTotalAnnual"].as_string(), SAFloat))).where(
            *active, Card.type.in_(shown), Card.attributes["costTotalAnnual"].isnot(None)
        )
    )
    return result.scalar() or 0


async def _hide_vendor_costs(
    db: AsyncSession, user: User, vendors: Iterable[VendorAnalysisOut | VendorHierarchyOut]
) -> None:
    """Set each vendor's ``total_cost`` to 0 for a reader whose role does not
    show the costs it adds up. The stored figure is one sum over applications
    and IT components, so it cannot be split by type: both must be shown."""
    if await types_showing_costs(db, user, _VENDOR_SOURCE_TYPES) == _VENDOR_SOURCE_TYPES:
        return
    for vendor in vendors:
        vendor.total_cost = 0


async def _analysis_counts(db: AsyncSession, user: User) -> tuple[int, int, int]:
    """How many vendors, duplicate clusters and modernization assessments the
    reader's own lists hold."""
    if await _reads_whole_landscape(db, user):
        vendors, clusters, modernizations = [
            (await db.execute(select(func.count()).select_from(model))).scalar_one()
            for model in (
                TurboLensVendorAnalysis,
                TurboLensDuplicateCluster,
                TurboLensModernization,
            )
        ]
        return vendors, clusters, modernizations
    return (
        len(await _vendors_for_reader(db, user)),
        len(await _clusters_for_reader(db, user)),
        len(await _modernizations_for_reader(db, user)),
    )


@router.get("/overview")
async def turbolens_overview(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TurboLensOverviewOut:
    """Dashboard KPIs: card counts, quality, vendor/duplicate summaries."""
    await PermissionService.require_permission(db, user, "turbolens.view")

    # Every KPI below counts only the cards the reader may see.
    read_scope = await CardReadScope.load(db, user)
    active = (Card.status != "ARCHIVED", *read_scope.where(Card, mode="module"))

    # Card counts by type
    type_counts = await db.execute(
        select(Card.type, func.count(Card.id)).where(*active).group_by(Card.type)
    )
    cards_by_type = {t: c for t, c in type_counts.all()}
    total_cards = sum(cards_by_type.values())

    # Average data quality
    quality_result = await db.execute(select(func.avg(Card.data_quality)).where(*active))
    quality_avg = quality_result.scalar() or 0

    # Quality distribution: Bronze (<45), Silver (45-79), Gold (>=80)
    bronze_result = await db.execute(
        select(func.count(Card.id)).where(*active, Card.data_quality < 45)
    )
    silver_result = await db.execute(
        select(func.count(Card.id)).where(*active, Card.data_quality >= 45, Card.data_quality < 80)
    )
    gold_result = await db.execute(
        select(func.count(Card.id)).where(*active, Card.data_quality >= 80)
    )
    quality_bronze = bronze_result.scalar() or 0
    quality_silver = silver_result.scalar() or 0
    quality_gold = gold_result.scalar() or 0

    # Total annual IT cost
    total_cost = await _total_annual_cost(db, user, cards_by_type, active)

    v_count, dup_count, mod_count = await _analysis_counts(db, user)

    # Top issues: low quality cards
    low_quality = await db.execute(
        select(Card.id, Card.name, Card.type, Card.data_quality)
        .where(*active, Card.data_quality < 40)
        .order_by(Card.data_quality.asc())
        .limit(10)
    )
    top_issues = [
        {
            "id": str(r.id),
            "name": r.name,
            "type": r.type,
            "data_quality": r.data_quality,
        }
        for r in low_quality.all()
    ]

    return TurboLensOverviewOut(
        total_cards=total_cards,
        cards_by_type=cards_by_type,
        quality_avg=round(quality_avg, 1),
        quality_bronze=quality_bronze,
        quality_silver=quality_silver,
        quality_gold=quality_gold,
        total_cost=round(total_cost, 2),
        vendor_count=v_count,
        duplicate_clusters=dup_count,
        modernization_count=mod_count,
        top_issues=top_issues,
    )


# ── Vendor Analysis ───────────────────────────────────────────────────────


@router.post("/vendors/analyse")
async def trigger_vendor_analysis(
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trigger vendor categorisation (background task)."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    run = await _create_analysis_run(db, AnalysisType.VENDOR_ANALYSIS, user)

    async def _service(db_: AsyncSession) -> dict[str, Any]:
        from app.services.turbolens_vendors import analyse_vendors

        return await analyse_vendors(db_)

    background_tasks.add_task(_run_analysis, str(run.id), _service, "Vendor analysis")
    return {"run_id": str(run.id), "status": "running"}


async def _vendors_for_reader(db: AsyncSession, user: User) -> list[VendorAnalysisOut]:
    """The categorised vendors as the reader may see them."""
    result = await db.execute(
        select(TurboLensVendorAnalysis).order_by(TurboLensVendorAnalysis.app_count.desc())
    )
    vendors = [
        VendorAnalysisOut.model_validate(v, from_attributes=True) for v in result.scalars().all()
    ]
    await _hide_vendor_costs(db, user, vendors)
    read_scope = await CardReadScope.load(db, user)
    if read_scope.is_unrestricted(mode="module"):
        return vendors
    # A vendor is a Provider card, and `app_list` names the Application and IT
    # Component cards linked to it: a reader denied Provider sees no vendors,
    # and a card hidden from them is dropped from every list it appears in.
    if not read_scope.type_readable("Provider", mode="module"):
        return []
    hidden_names = await _hidden_vendor_card_names(db, read_scope)
    out: list[VendorAnalysisOut] = []
    for v in vendors:
        apps = [name for name in (v.app_list or []) if name not in hidden_names]
        if v.app_list and not apps:
            continue  # the vendor exists only through cards the reader may not see
        v.app_list = apps
        v.app_count = len(apps)
        _withhold_text(read_scope, v, _VENDOR_SOURCE_TYPES, "reasoning")
        out.append(v)
    return out


@router.get("/vendors")
async def get_vendors(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[VendorAnalysisOut]:
    """Get categorised vendors."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    return await _vendors_for_reader(db, user)


def _withhold_text(
    read_scope: CardReadScope, row: BaseModel, source_types: Iterable[str], *fields: str
) -> None:
    """Empty ``fields`` of ``row``, the text the model wrote from cards of
    ``source_types``, when one of those types is hidden from the reader's
    role: the text can name any of the cards it was written from."""
    if not all(read_scope.type_readable(key, mode="module") for key in source_types):
        for field in fields:
            setattr(row, field, "")


async def _hidden_vendor_card_names(db: AsyncSession, read_scope: CardReadScope) -> set[str]:
    """Names of every card ``read_scope`` may not read.

    The vendor analysis stores card *names* (``turbolens_vendors``), so the
    filter has to work by name, and it takes every type rather than only the
    two the analysis draws on today: a hidden card is hidden whatever wrote
    its name into the list. ``clause`` is never ``None`` here since the caller
    has already ruled out an unrestricted scope.
    """
    readable = read_scope.clause(Card, mode="module")
    if readable is None:
        return set()
    rows = await db.execute(select(Card.name).where(not_(readable)))
    return {name for (name,) in rows.all()}


# ── Vendor Resolution ─────────────────────────────────────────────────────


@router.post("/vendors/resolve")
async def trigger_vendor_resolution(
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trigger vendor hierarchy resolution (background task)."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    run = await _create_analysis_run(db, AnalysisType.VENDOR_RESOLUTION, user)

    async def _service(db_: AsyncSession) -> dict[str, Any]:
        from app.services.turbolens_vendors import resolve_vendors

        return await resolve_vendors(db_)

    background_tasks.add_task(_run_analysis, str(run.id), _service, "Vendor resolution")
    return {"run_id": str(run.id), "status": "running"}


@router.get("/vendors/hierarchy")
async def get_vendor_hierarchy(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[VendorHierarchyOut]:
    """Get canonical vendor hierarchy tree."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    # Every node is a Provider card (by canonical name); a reader denied that
    # type sees none. The payload carries counts and costs, never card names.
    read_scope = await CardReadScope.load(db, user)
    if not read_scope.type_readable("Provider", mode="module"):
        return []

    result = await db.execute(
        select(TurboLensVendorHierarchy).order_by(TurboLensVendorHierarchy.app_count.desc())
    )
    nodes = [
        VendorHierarchyOut.model_validate(v, from_attributes=True) for v in result.scalars().all()
    ]
    await _hide_vendor_costs(db, user, nodes)
    return nodes


# ── Duplicate Detection ───────────────────────────────────────────────────


@router.post("/duplicates/analyse")
async def trigger_duplicate_detection(
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trigger duplicate detection (background task)."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    run = await _create_analysis_run(db, AnalysisType.DUPLICATE_DETECTION, user)

    async def _service(db_: AsyncSession) -> dict[str, Any]:
        from app.services.turbolens_duplicates import detect_duplicates

        return await detect_duplicates(db_)

    background_tasks.add_task(_run_analysis, str(run.id), _service, "Duplicate detection")
    return {"run_id": str(run.id), "status": "running"}


#: What the model writes about a cluster.
_CLUSTER_TEXT = ("cluster_name", "functional_domain", "evidence", "recommendation")


async def _readable_clusters(
    db: AsyncSession, user: User, clusters: list[DuplicateClusterOut]
) -> list[DuplicateClusterOut]:
    """The ``clusters`` as the reader may see them."""
    read_scope = await CardReadScope.load(db, user)
    if read_scope.is_unrestricted(mode="module"):
        return clusters
    # A cluster is about cards of one type: when the reader may not see that
    # type only the cards they hold a role on are left of it; from the rest,
    # members hidden from them are dropped.
    member_ids: set[uuid.UUID] = set()
    for c in clusters:
        for cid in c.card_ids or []:
            try:
                member_ids.add(uuid.UUID(cid))
            except ValueError:
                continue
    rows = await db.execute(select(Card.id, Card.type, Card.name).where(Card.id.in_(member_ids)))
    names: dict[str, str] = {}
    hidden: set[str] = set()
    for card_id, type_key, name in rows.all():
        if read_scope.readable(card_id, type_key, mode="module"):
            names[str(card_id)] = name
        else:
            hidden.add(str(card_id))
    out: list[DuplicateClusterOut] = []
    for c in clusters:
        ids = c.card_ids or []
        type_readable = read_scope.type_readable(c.card_type, mode="module")
        if type_readable:
            keep = [cid for cid in ids if cid not in hidden]
        else:
            keep = [cid for cid in ids if cid in names]
        if len(keep) < 2 and (ids or not type_readable):
            continue  # not a duplicate cluster as far as this reader can tell
        if len(keep) < len(ids):
            # The stored names are in no order that says whose they are, and
            # the model wrote its text from every member.
            c.card_ids = keep
            c.card_names = [names[cid] for cid in keep if cid in names]
            for field in _CLUSTER_TEXT:
                setattr(c, field, "")
        # The model is told each member's vendors too.
        _withhold_text(read_scope, c, ("Provider",), *_CLUSTER_TEXT)
        out.append(c)
    return out


async def _cluster_for_reader(
    db: AsyncSession, user: User, cluster: TurboLensDuplicateCluster
) -> DuplicateClusterOut | None:
    """One cluster as the reader may see it, ``None`` when they may not."""
    out = DuplicateClusterOut.model_validate(cluster, from_attributes=True)
    return next(iter(await _readable_clusters(db, user, [out])), None)


async def _clusters_for_reader(db: AsyncSession, user: User) -> list[DuplicateClusterOut]:
    """The stored duplicate clusters as the reader may see them."""
    result = await db.execute(
        select(TurboLensDuplicateCluster).order_by(TurboLensDuplicateCluster.analysed_at.desc())
    )
    clusters = [
        DuplicateClusterOut.model_validate(c, from_attributes=True) for c in result.scalars().all()
    ]
    return await _readable_clusters(db, user, clusters)


@router.get("/duplicates")
async def get_duplicates(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[DuplicateClusterOut]:
    """Get duplicate clusters."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    return await _clusters_for_reader(db, user)


@router.patch("/duplicates/{cluster_id}/status")
async def update_duplicate_status(
    cluster_id: str,
    body: TurboLensDuplicateStatusUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Update cluster status (confirm/dismiss/investigate)."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    cluster = await db.get(TurboLensDuplicateCluster, uuid.UUID(cluster_id))
    if not cluster or not await _cluster_for_reader(db, user, cluster):
        raise HTTPException(404, "Cluster not found")

    valid_statuses = {"pending", "confirmed", "investigating", "dismissed"}
    if body.status not in valid_statuses:
        raise HTTPException(400, f"Invalid status. Must be one of: {valid_statuses}")

    cluster.status = body.status
    await db.commit()
    await db.refresh(cluster)
    return await _cluster_for_reader(db, user, cluster)


# ── Modernization ─────────────────────────────────────────────────────────


@router.post("/duplicates/modernize")
async def trigger_modernization(
    body: TurboLensModernizeRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trigger modernization assessment for a card type."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    run = await _create_analysis_run(db, AnalysisType.MODERNIZATION, user)

    target_type = body.target_type
    modernization_type = body.modernization_type

    async def _service(db_: AsyncSession) -> dict[str, Any]:
        from app.services.turbolens_duplicates import assess_modernization

        return await assess_modernization(db_, target_type, modernization_type)

    background_tasks.add_task(_run_analysis, str(run.id), _service, "Modernization")
    return {"run_id": str(run.id), "status": "running"}


async def _modernizations_for_reader(db: AsyncSession, user: User) -> list[ModernizationOut]:
    """The modernization assessments as the reader may see them."""
    result = await db.execute(
        select(TurboLensModernization).order_by(TurboLensModernization.analysed_at.desc())
    )
    items = [
        ModernizationOut.model_validate(m, from_attributes=True) for m in result.scalars().all()
    ]
    read_scope = await CardReadScope.load(db, user)
    if read_scope.is_unrestricted(mode="module"):
        return items
    ids = {uuid.UUID(m.card_id) for m in items if m.card_id}
    hidden = {str(i) for i in await read_scope.hidden_card_ids(db, ids, mode="module")}
    items = [
        m
        for m in items
        if m.card_id not in hidden and read_scope.type_readable(m.target_type, mode="module")
    ]
    for m in items:
        # The advice is written with each card's vendors in view.
        _withhold_text(read_scope, m, ("Provider",), "current_tech", "recommendation")
    return items


@router.get("/duplicates/modernizations")
async def get_modernizations(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ModernizationOut]:
    """Get modernization assessments."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    return await _modernizations_for_reader(db, user)


# ── Architecture AI ───────────────────────────────────────────────────────


def _ordered_by_relevance(q, search: str | None):
    """Best matches first when the user typed something, alphabetical otherwise.

    These two endpoints back type-ahead pickers, so the whole point of the
    order is "what I typed, at the top" (#918).
    """
    if search:
        return q.order_by(card_search_rank(search).asc(), Card.name.asc())
    return q.order_by(Card.name.asc())


@router.get("/architect/objectives")
async def architect_objectives(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    search: str | None = None,
):
    """Search Objective cards for architect objective selection."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    q = select(Card).where(
        Card.type == "Objective",
        Card.status != "ARCHIVED",
        *(await CardReadScope.load(db, user)).where(Card, mode="module"),
    )
    if search:
        q = q.where(card_search_filter(search))
    q = _ordered_by_relevance(q, search).limit(50)
    result = await db.execute(q)
    cards: list[Card] = list(result.scalars().all())
    return [
        {
            "id": str(c.id),
            "name": c.name,
            "description": c.description,
            "subtype": c.subtype,
        }
        for c in cards
    ]


@router.get("/architect/capabilities")
async def architect_capabilities(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    search: str | None = None,
):
    """Search BusinessCapability cards for architect capability selection."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    q = select(Card).where(
        Card.type == "BusinessCapability",
        Card.status != "ARCHIVED",
        *(await CardReadScope.load(db, user)).where(Card, mode="module"),
    )
    if search:
        q = q.where(card_search_filter(search))
    q = _ordered_by_relevance(q, search).limit(50)
    result = await db.execute(q)
    cards: list[Card] = list(result.scalars().all())
    return [
        {
            "id": str(c.id),
            "name": c.name,
            "description": c.description,
        }
        for c in cards
    ]


@router.get("/architect/objective-dependencies")
async def architect_objective_dependencies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    objective_ids: str = "",
):
    """Fetch dependency subgraph for selected Objectives (BFS depth 3)."""
    from app.models.relation import Relation
    from app.models.relation_type import RelationType
    from app.services.lifecycle import lifecycle_in_effect_sql

    await PermissionService.require_permission(db, user, "turbolens.manage")

    ids = [oid.strip() for oid in objective_ids.split(",") if oid.strip()]
    if not ids:
        return {"nodes": [], "edges": []}

    # Load all active cards the reader may see — a hidden card is neither a
    # node nor a bridge in the dependency walk.
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    full_result = await db.execute(select(Card).where(Card.status == "ACTIVE", *readable))
    all_cards = full_result.scalars().all()
    card_map = {str(c.id): c for c in all_cards}

    # Validate objective IDs
    seed_ids = {oid for oid in ids if oid in card_map}
    if not seed_ids:
        return {"nodes": [], "edges": []}

    # Load all relations + relation type labels
    all_card_ids = list(card_map.keys())
    card_uuids = [uuid.UUID(cid) for cid in all_card_ids]
    # The dependency graph of the landscape now: relations in effect only.
    rels_result = await db.execute(
        select(Relation).where(
            (Relation.source_id.in_(card_uuids)) | (Relation.target_id.in_(card_uuids)),
            lifecycle_in_effect_sql(Relation),
        )
    )
    rels = rels_result.scalars().all()

    rt_result = await db.execute(
        select(RelationType.key, RelationType.label, RelationType.reverse_label)
    )
    rel_type_info = {row[0]: {"label": row[1], "reverse_label": row[2]} for row in rt_result.all()}

    # BFS depth 3
    adj: dict[str, list[tuple[str, str]]] = {}
    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in card_map and tid in card_map:
            adj.setdefault(sid, []).append((tid, r.type))
            adj.setdefault(tid, []).append((sid, r.type))

    # BFS depth-1: only direct neighbors of selected objectives
    visited: set[str] = set(seed_ids)
    for nid in seed_ids:
        for neighbor, _ in adj.get(nid, []):
            visited.add(neighbor)

    # Build ancestor path
    def _ancestor_path(card_id: str) -> list[str]:
        path: list[str] = []
        cur = card_map.get(card_id)
        seen: set[str] = set()
        while cur and cur.parent_id:
            pid = str(cur.parent_id)
            if pid in seen:
                break
            seen.add(pid)
            parent = card_map.get(pid)
            if not parent:
                break
            path.insert(0, parent.name)
            cur = parent
        return path

    redact = await card_cost_redaction_map(db, user, [card_map[nid] for nid in visited])
    nodes = []
    for nid in visited:
        card = card_map.get(nid)
        if not card:
            continue
        nodes.append(
            {
                "id": nid,
                "name": card.name,
                "type": card.type,
                "lifecycle": card.lifecycle,
                "attributes": redacted_attributes(card, redact),
                "parent_id": str(card.parent_id) if card.parent_id else None,
                "path": _ancestor_path(nid),
            }
        )

    edges = []
    seen_edges: set[str] = set()
    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        if sid in visited and tid in visited:
            # Keyed by card pair AND relation type: several relation types may
            # connect the same two cards, each with its own verb, so each
            # contributes its own edge. Two rows of the SAME type still collapse.
            edge_key = f"{min(sid, tid)}:{max(sid, tid)}:{r.type}"
            if edge_key not in seen_edges:
                seen_edges.add(edge_key)
                rt_info = rel_type_info.get(r.type, {})
                edges.append(
                    {
                        "source": sid,
                        "target": tid,
                        "type": r.type,
                        "label": rt_info.get("label", r.type),
                        "reverse_label": rt_info.get("reverse_label"),
                    }
                )

    return {"nodes": nodes, "edges": edges}


def _run_for_restricted_reader(run: TurboLensAnalysisRun) -> TurboLensAnalysisRunOut:
    """A run as a reader with a hidden card type gets it: that it ran, when
    and how it ended. ``results`` count cards of every type, and an
    ``error_message`` is the raw exception, which can quote a stored row."""
    out = TurboLensAnalysisRunOut.model_validate(run, from_attributes=True)
    out.results = None
    out.error_message = None
    return out


async def _run_for_reader(
    db: AsyncSession, user: User, run: TurboLensAnalysisRun
) -> TurboLensAnalysisRunOut:
    """``run`` in full, or its status alone (``_run_for_restricted_reader``)."""
    if await _reads_whole_landscape(db, user):
        return TurboLensAnalysisRunOut.model_validate(run, from_attributes=True)
    return _run_for_restricted_reader(run)


async def _reads_whole_landscape(db: AsyncSession, user: User) -> bool:
    """Whether no card type is hidden from the reader's role."""
    return (await CardReadScope.load(db, user)).is_unrestricted(mode="module")


async def _assessment_or_404(
    db: AsyncSession, user: User, assessment_id: str
) -> TurboLensAssessment:
    """A saved assessment; 404 when missing, or when a card type is hidden
    from the reader.

    An assessment is the Architecture AI's own output over the whole landscape
    (``_require_whole_landscape``): its session names cards by id, by name and
    in the model's prose, so there is no version of it a restricted reader
    could be given.
    """
    assessment = None
    if await _reads_whole_landscape(db, user):
        assessment = await db.get(TurboLensAssessment, uuid.UUID(assessment_id))
    if not assessment:
        raise HTTPException(404, "Assessment not found")
    return assessment


async def _require_whole_landscape(db: AsyncSession, user: User) -> None:
    """The Architecture AI reasons over the whole landscape.

    Its prompts carry every card's name and relations, its dedupe resolves
    against existing cards and its commit writes relations — none of which can
    honour a card-type View deny without leaking or silently diverging. A user
    whose role is denied View on any card type may not run it.
    """
    if not await _reads_whole_landscape(db, user):
        raise HTTPException(403, "The Architecture AI needs read access to every card type")


@router.post("/architect/phase1")
async def architect_phase1(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 1: business & functional clarification questions."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement:
        raise HTTPException(400, "Requirement is required for Phase 1")

    from app.services.turbolens_architect import phase1_questions

    obj_ids = body.objective_ids if isinstance(body.objective_ids, list) else []
    caps = body.selected_capabilities if isinstance(body.selected_capabilities, list) else []
    result = await phase1_questions(db, body.requirement, obj_ids or None, caps or None)
    return result


@router.post("/architect/phase2")
async def architect_phase2(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 2: technical & NFR deep-dive questions."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement or not body.phase1_qa:
        raise HTTPException(400, "Requirement and phase1QA are required for Phase 2")

    from app.services.turbolens_architect import phase2_questions

    qa_list = body.phase1_qa if isinstance(body.phase1_qa, list) else []
    obj_ids = body.objective_ids if isinstance(body.objective_ids, list) else []
    caps = body.selected_capabilities if isinstance(body.selected_capabilities, list) else []
    result = await phase2_questions(db, body.requirement, qa_list, obj_ids or None, caps or None)
    return result


@router.post("/architect/phase3/options")
async def architect_phase3_options(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 3a: generate solution options."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement or not body.all_qa:
        raise HTTPException(400, "Requirement and allQA are required")

    from app.services.turbolens_architect import phase3_options

    qa_list = body.all_qa if isinstance(body.all_qa, list) else []
    obj_ids = body.objective_ids if isinstance(body.objective_ids, list) else []
    caps = body.selected_capabilities if isinstance(body.selected_capabilities, list) else []
    return await phase3_options(db, body.requirement, qa_list, obj_ids or None, caps or None)


@router.post("/architect/phase3/gaps")
async def architect_phase3_gaps(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 3b: identify products needed for the business requirements."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement or not body.all_qa:
        raise HTTPException(400, "Requirement and allQA are required")
    if not body.selected_option:
        raise HTTPException(400, "selectedOption is required for gap analysis")

    from app.services.turbolens_architect import phase3_gaps

    qa_list = body.all_qa if isinstance(body.all_qa, list) else []
    option = body.selected_option if isinstance(body.selected_option, dict) else {}
    obj_ids = body.objective_ids if isinstance(body.objective_ids, list) else []
    caps = body.selected_capabilities if isinstance(body.selected_capabilities, list) else []
    return await phase3_gaps(db, body.requirement, qa_list, option, obj_ids or None, caps or None)


@router.post("/architect/phase3/deps")
async def architect_phase3_deps(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 3c: dependency analysis for selected products."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement or not body.all_qa:
        raise HTTPException(400, "Requirement and allQA are required")
    if not body.selected_option:
        raise HTTPException(400, "selectedOption is required")
    if not body.selected_products:
        raise HTTPException(400, "selectedProducts is required")

    from app.services.turbolens_architect import phase3_deps

    qa_list = body.all_qa if isinstance(body.all_qa, list) else []
    option = body.selected_option if isinstance(body.selected_option, dict) else {}
    products = body.selected_products if isinstance(body.selected_products, list) else []
    return await phase3_deps(db, body.requirement, qa_list, option, products)


@router.post("/architect/phase3")
async def architect_phase3(
    body: TurboLensArchitectRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Phase 4: capability mapping with selected option context."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    if not body.requirement or not body.all_qa:
        raise HTTPException(400, "Requirement and allQA are required for Phase 3")

    from app.models.relation import Relation
    from app.models.relation_type import RelationType
    from app.services.lifecycle import lifecycle_in_effect_sql
    from app.services.turbolens_architect import phase3_capability_mapping

    qa_list = body.all_qa if isinstance(body.all_qa, list) else []
    obj_ids = body.objective_ids or []
    option = body.selected_option if isinstance(body.selected_option, dict) else None

    # Fetch dependency subgraph for the selected objectives
    dep_graph: dict[str, Any] = {"nodes": [], "edges": []}
    if obj_ids:
        full_result = await db.execute(select(Card).where(Card.status == "ACTIVE"))
        all_cards = full_result.scalars().all()
        card_map = {str(c.id): c for c in all_cards}

        seed_ids = {oid for oid in obj_ids if oid in card_map}
        if seed_ids:
            card_uuids = [uuid.UUID(cid) for cid in card_map]
            # The landscape now: relations in effect only.
            rels_result = await db.execute(
                select(Relation).where(
                    (Relation.source_id.in_(card_uuids)) | (Relation.target_id.in_(card_uuids)),
                    lifecycle_in_effect_sql(Relation),
                )
            )
            rels = rels_result.scalars().all()

            rt_result = await db.execute(
                select(
                    RelationType.key,
                    RelationType.label,
                    RelationType.reverse_label,
                )
            )
            rel_type_info = {
                row[0]: {"label": row[1], "reverse_label": row[2]} for row in rt_result.all()
            }

            adj: dict[str, list[tuple[str, str]]] = {}
            for r in rels:
                sid, tid = str(r.source_id), str(r.target_id)
                if sid in card_map and tid in card_map:
                    adj.setdefault(sid, []).append((tid, r.type))
                    adj.setdefault(tid, []).append((sid, r.type))

            # BFS depth-1: only direct neighbors of selected objectives
            visited: set[str] = set(seed_ids)
            for nid in seed_ids:
                for neighbor, _ in adj.get(nid, []):
                    visited.add(neighbor)

            dep_nodes = []
            for nid in visited:
                card = card_map.get(nid)
                if card:
                    dep_nodes.append(
                        {
                            "id": nid,
                            "name": card.name,
                            "type": card.type,
                            "subtype": card.subtype,
                        }
                    )

            dep_edges = []
            seen_e: set[str] = set()
            for r in rels:
                sid, tid = str(r.source_id), str(r.target_id)
                if sid in visited and tid in visited:
                    # Per (card pair, relation type) — see the note above.
                    ek = f"{min(sid, tid)}:{max(sid, tid)}:{r.type}"
                    if ek not in seen_e:
                        seen_e.add(ek)
                        rt_info = rel_type_info.get(r.type, {})
                        dep_edges.append(
                            {
                                "source": sid,
                                "target": tid,
                                "type": r.type,
                                "label": rt_info.get("label", r.type),
                                "reverse_label": rt_info.get("reverse_label"),
                            }
                        )

            dep_graph = {"nodes": dep_nodes, "edges": dep_edges}

    sel_recs = body.selected_recommendations or []
    caps = body.selected_capabilities if isinstance(body.selected_capabilities, list) else []
    result = await phase3_capability_mapping(
        db,
        body.requirement,
        qa_list,
        obj_ids,
        dep_graph,
        option,
        sel_recs,
        caps or None,
    )

    # Record the run
    run = TurboLensAnalysisRun(
        id=uuid.uuid4(),
        analysis_type=AnalysisType.ARCHITECT,
        status=AnalysisStatus.COMPLETED,
        started_at=datetime.now(timezone.utc),
        completed_at=datetime.now(timezone.utc),
        results=result,
        created_by=user.id,
    )
    db.add(run)
    await db.commit()

    return result


# ── Security & Compliance ─────────────────────────────────────────────────


async def _load_card_names(db: AsyncSession, card_ids: set[uuid.UUID]) -> dict[str, str]:
    if not card_ids:
        return {}
    result = await db.execute(select(Card.id, Card.name).where(Card.id.in_(card_ids)))
    return {str(cid): name for cid, name in result.all()}


async def _load_card_meta(
    db: AsyncSession, card_ids: set[uuid.UUID]
) -> dict[str, tuple[str, str, bool | None]]:
    """Resolve card_id → (name, type, has_ai_features) for N findings in one query.

    ``has_ai_features`` is read from ``Card.attributes["hasAiFeatures"]``
    (a "yes" / "no" select attribute populated by the AI-verdict
    workflow). ``None`` means the user hasn't recorded a verdict yet —
    the frontend renders no chip in that case.
    """
    if not card_ids:
        return {}
    result = await db.execute(
        select(Card.id, Card.name, Card.type, Card.attributes).where(Card.id.in_(card_ids))
    )
    out: dict[str, tuple[str, str, bool | None]] = {}
    for cid, name, type_, attrs in result.all():
        raw = (attrs or {}).get("hasAiFeatures") if isinstance(attrs, dict) else None
        has_ai: bool | None = None
        if isinstance(raw, bool):
            has_ai = raw
        elif isinstance(raw, str):
            if raw.lower() in ("yes", "true"):
                has_ai = True
            elif raw.lower() in ("no", "false"):
                has_ai = False
        out[str(cid)] = (name, type_, has_ai)
    return out


async def _readable_findings(
    db: AsyncSession, user: User, rows: Sequence[TurboLensComplianceFinding]
) -> list[TurboLensComplianceFinding]:
    """``rows`` without the findings about a card hidden from the reader;
    findings that name no card (landscape-wide) are kept."""
    read_scope = await CardReadScope.load(db, user)
    hidden = await read_scope.hidden_card_ids(
        db, {r.card_id for r in rows if r.card_id}, mode="module"
    )
    return [r for r in rows if r.card_id not in hidden]


@compliance_router.post("/compliance-scan")
async def trigger_compliance_scan(
    body: SecurityScanRequest | None,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Trigger the compliance (per-regulation AI gap analysis) pipeline only."""
    await PermissionService.require_permission(db, user, "compliance.manage")

    run = await _create_analysis_run(db, AnalysisType.COMPLIANCE, user)
    # When the client doesn't filter, the service loads every enabled
    # regulation from the DB. We pass the filter through verbatim and let
    # the service intersect with the enabled set.
    regulations = body.regulations if body else None
    user_id = str(user.id)

    async def _service(db_: AsyncSession) -> dict[str, Any]:
        from app.services.compliance_scanner import run_compliance_scan

        return await run_compliance_scan(db_, run.id, user_id, regulations=regulations)

    background_tasks.add_task(_run_analysis, str(run.id), _service, "Compliance scan")
    return {"run_id": str(run.id), "status": "running"}


@compliance_router.get("/active-runs")
async def security_active_runs(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, TurboLensAnalysisRunOut | None]:
    """Return the latest running compliance scan.

    Used by the UI on mount to reattach polling and show progress even
    after a page refresh. ``compliance`` is ``null`` when no scan is
    currently running.
    """
    await PermissionService.require_permission(db, user, "compliance.view")

    out: dict[str, TurboLensAnalysisRunOut | None] = {"compliance": None}
    result = await db.execute(
        select(TurboLensAnalysisRun)
        .where(
            TurboLensAnalysisRun.analysis_type == AnalysisType.COMPLIANCE,
            TurboLensAnalysisRun.status == AnalysisStatus.RUNNING,
        )
        .order_by(TurboLensAnalysisRun.started_at.desc())
        .limit(1)
    )
    run = result.scalar_one_or_none()
    if run:
        out["compliance"] = await _run_for_reader(db, user, run)
    return out


@compliance_router.get("/overview")
async def security_overview(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SecurityOverviewOut:
    """KPIs for the compliance scanner dashboard."""
    await PermissionService.require_permission(db, user, "compliance.view")

    from app.schemas.turbolens import SecurityScanRunOut
    from app.services.compliance_scanner import compliance_score

    whole_landscape = await _reads_whole_landscape(db, user)

    async def _latest(scan_type: AnalysisType) -> SecurityScanRunOut:
        result = await db.execute(
            select(TurboLensAnalysisRun)
            .where(TurboLensAnalysisRun.analysis_type == scan_type)
            .order_by(TurboLensAnalysisRun.started_at.desc())
            .limit(1)
        )
        row = result.scalar_one_or_none()
        if row is None:
            return SecurityScanRunOut()
        if not whole_landscape:
            # The figures of a scan cover every card (`_run_for_restricted_reader`).
            return SecurityScanRunOut(
                run_id=str(row.id),
                status=row.status,
                started_at=row.started_at,
                completed_at=row.completed_at,
            )
        # While the scan is running, results holds the progress dict.
        # Once complete, it holds the final summary. Split them apart.
        progress = None
        summary = None
        if isinstance(row.results, dict):
            if row.status == AnalysisStatus.RUNNING:
                progress = row.results.get("progress") or None
            else:
                summary = row.results
        return SecurityScanRunOut(
            run_id=str(row.id),
            status=row.status,
            started_at=row.started_at,
            completed_at=row.completed_at,
            error=row.error_message,
            progress=progress,
            summary=summary,
        )

    compliance_run = await _latest(AnalysisType.COMPLIANCE)

    compliance_res = await db.execute(select(TurboLensComplianceFinding))
    compliance_rows = await _readable_findings(db, user, compliance_res.scalars().all())

    by_regulation: dict[str, list[TurboLensComplianceFinding]] = {}
    for comp_row in compliance_rows:
        by_regulation.setdefault(comp_row.regulation, []).append(comp_row)
    compliance_scores = {reg: compliance_score(rows) for reg, rows in by_regulation.items()}

    compliance_by_status: dict[str, dict[str, int]] = {}
    for reg, reg_rows in by_regulation.items():
        status_counts: dict[str, int] = {}
        for comp_row in reg_rows:
            status_counts[comp_row.status] = status_counts.get(comp_row.status, 0) + 1
        compliance_by_status[reg] = status_counts

    return SecurityOverviewOut(
        compliance_run=compliance_run,
        compliance_scores=compliance_scores,
        compliance_by_status=compliance_by_status,
    )


@compliance_router.get("/compliance")
async def list_compliance(
    regulation: str | None = None,
    status: str | None = None,
    include_auto_resolved: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ComplianceBundleOut]:
    """Bundle compliance findings by regulation for the GRC grid.

    Hides ``auto_resolved`` findings by default — these are stale rows
    that a previous re-scan no longer reported. Pass
    ``include_auto_resolved=true`` to opt into seeing them (e.g. for an
    audit-trail view). Mirrors the default on
    ``GET /cards/{id}/compliance-findings``.
    """
    await PermissionService.require_permission(db, user, "compliance.view")

    from app.services.compliance_scanner import (
        compliance_score,
        compliance_to_dict,
        load_regulation_meta,
        load_reviewer_names,
        load_risk_references,
    )

    stmt = select(TurboLensComplianceFinding)
    if regulation:
        stmt = stmt.where(TurboLensComplianceFinding.regulation == regulation)
    if status:
        stmt = stmt.where(TurboLensComplianceFinding.status == status)
    if not include_auto_resolved:
        stmt = stmt.where(TurboLensComplianceFinding.auto_resolved.is_(False))

    rows_res = await db.execute(stmt)
    rows = await _readable_findings(db, user, rows_res.scalars().all())

    card_ids = {r.card_id for r in rows if r.card_id}
    meta_map = await _load_card_meta(db, card_ids)
    risk_refs = await load_risk_references(db, {r.risk_id for r in rows if r.risk_id})
    reviewer_names = await load_reviewer_names(db, {r.reviewed_by for r in rows if r.reviewed_by})

    grouped: dict[str, list[TurboLensComplianceFinding]] = {}
    for row in rows:
        grouped.setdefault(row.regulation, []).append(row)

    reg_meta = await load_regulation_meta(db)

    # Order: every known regulation (per the table's sort_order), then any
    # orphan keys still referenced by findings (regulation deleted but
    # findings remain — render as a muted "unknown" tab).
    if regulation:
        order: list[str] = [regulation]
    else:
        # Enabled regulations always appear; disabled ones only while they
        # still carry findings (so historical data stays auditable). Disabled
        # regulations with no findings are hidden to keep the slider focused on
        # what's relevant to this install (issue #668).
        known_keys = [k for k, m in reg_meta.items() if m["is_enabled"] or k in grouped]
        orphan_keys = sorted(k for k in grouped.keys() if k not in reg_meta)
        order = known_keys + orphan_keys

    bundles: list[ComplianceBundleOut] = []
    for reg in order:
        reg_rows = grouped.get(reg, [])
        meta = reg_meta.get(reg)
        items = [
            ComplianceFindingOut.model_validate(
                compliance_to_dict(
                    row,
                    (meta_map.get(str(row.card_id)) or (None, None, None))[0]
                    if row.card_id
                    else None,
                    card_type=(meta_map.get(str(row.card_id)) or (None, None, None))[1]
                    if row.card_id
                    else None,
                    card_has_ai_features=(meta_map.get(str(row.card_id)) or (None, None, None))[2]
                    if row.card_id
                    else None,
                    risk_reference=risk_refs.get(str(row.risk_id)) if row.risk_id else None,
                    reviewer_name=(
                        reviewer_names.get(str(row.reviewed_by)) if row.reviewed_by else None
                    ),
                )
            )
            for row in reg_rows
        ]
        bundles.append(
            ComplianceBundleOut(
                regulation=reg,
                label=meta["label"] if meta else reg,
                is_enabled=meta["is_enabled"] if meta else False,
                is_known=meta is not None,
                score=compliance_score(reg_rows),
                findings=items,
            )
        )
    return bundles


# Lifecycle states the user can set explicitly. ``risk_tracked`` is set by
# the promote endpoint, never user-settable here.
_USER_SETTABLE_COMPLIANCE_DECISIONS: frozenset[str] = frozenset(
    {"new", "in_review", "mitigated", "verified", "accepted", "not_applicable"}
)

_VALID_COMPLIANCE_STATUSES: frozenset[str] = frozenset(
    {"compliant", "partial", "non_compliant", "not_applicable", "review_needed"}
)
_VALID_SEVERITIES: frozenset[str] = frozenset({"critical", "high", "medium", "low", "info"})


@compliance_router.post("/compliance-findings", response_model=ComplianceFindingOut)
async def create_compliance_finding_manual(
    body: ComplianceFindingCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingOut:
    """Manually create a compliance finding (auditor / analyst entry).

    Creates a synthetic "manual" :class:`TurboLensAnalysisRun` row to
    satisfy the FK (``run_id`` is non-null), computes ``finding_key``
    via the same recipe as the scanner so a later re-scan can upsert
    cleanly, and persists the finding with ``decision='new'`` and
    ``ai_detected=False``. Requires ``compliance.manage``.
    """
    await PermissionService.require_permission(db, user, "compliance.manage")

    reg_key = (body.regulation or "").strip()
    if not reg_key:
        raise HTTPException(400, "regulation is required")
    # The regulation must be known to the system. Both enabled and
    # disabled regulations are accepted so historical findings can be
    # re-created against a regulation that's been temporarily disabled.
    reg_exists = await db.execute(
        select(ComplianceRegulation).where(ComplianceRegulation.key == reg_key)
    )
    if reg_exists.scalar_one_or_none() is None:
        raise HTTPException(
            400,
            f"Unknown regulation '{reg_key}'. Add it under Admin → Metamodel → Regulations first.",
        )
    if body.status not in _VALID_COMPLIANCE_STATUSES:
        raise HTTPException(
            400,
            f"status must be one of: {', '.join(sorted(_VALID_COMPLIANCE_STATUSES))}",
        )
    if body.severity not in _VALID_SEVERITIES:
        raise HTTPException(400, f"severity must be one of: {', '.join(sorted(_VALID_SEVERITIES))}")
    if not body.requirement.strip():
        raise HTTPException(400, "requirement is required")

    card_uuid: uuid.UUID | None = None
    card_name: str | None = None
    card_type: str | None = None
    card_has_ai_features: bool | None = None
    if body.card_id:
        try:
            card_uuid = uuid.UUID(body.card_id)
        except ValueError as exc:
            raise HTTPException(400, "Invalid card_id") from exc
        meta = await _load_card_meta(db, {card_uuid})
        nt = meta.get(str(card_uuid))
        if not nt:
            raise HTTPException(404, "Card not found")
        card_name, card_type, card_has_ai_features = nt

    scope_type = "card" if card_uuid else "landscape"

    # Synthetic run so the FK + audit trail stays sane.
    run = TurboLensAnalysisRun(
        id=uuid.uuid4(),
        analysis_type=AnalysisType.COMPLIANCE,
        status=AnalysisStatus.COMPLETED,
        started_at=datetime.now(timezone.utc),
        completed_at=datetime.now(timezone.utc),
        created_by=user.id,
        results={"manual": True},
    )
    db.add(run)
    await db.flush()

    from app.services.compliance_scanner import (
        compliance_to_dict,
        compute_finding_key,
    )

    finding_key = compute_finding_key(
        scope_type,
        card_uuid,
        body.regulation,
        body.regulation_article,
        body.requirement,
    )

    row = TurboLensComplianceFinding(
        id=uuid.uuid4(),
        run_id=run.id,
        regulation=body.regulation,
        regulation_article=body.regulation_article,
        card_id=card_uuid,
        scope_type=scope_type,
        category=body.category or "",
        requirement=body.requirement,
        status=body.status,
        severity=body.severity,
        gap_description=body.gap_description or "",
        evidence=body.evidence,
        remediation=body.remediation,
        ai_detected=False,
        finding_key=finding_key,
        decision="new",
        reviewed_by=user.id,
        reviewed_at=datetime.now(timezone.utc),
        review_note="Manually created finding.",
        last_seen_run_id=run.id,
        auto_resolved=False,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)

    return ComplianceFindingOut.model_validate(
        compliance_to_dict(
            row,
            card_name,
            card_type=card_type,
            card_has_ai_features=card_has_ai_features,
        )
    )


@compliance_router.patch("/compliance-findings/bulk")
async def bulk_update_compliance_findings(
    body: ComplianceFindingBulkDecisionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingBulkResult:
    """Bulk-transition multiple compliance findings to one decision.

    Per-row lifecycle validation still runs — a row whose current
    decision can't legally transition to ``body.decision`` is reported
    in ``skipped`` (with ``reason="illegal_transition"``) instead of
    failing the whole batch. Risk-tracked findings with an open Risk
    are also skipped (``reason="risk_tracked"``); the linked Risk has
    to be closed first via the Risk lifecycle. Missing ids are
    skipped with ``reason="not_found"``.

    The reviewer (``reviewed_by`` / ``reviewed_at``) is set to the
    caller on every successful row, mirroring the per-row endpoint.

    NOTE: this route MUST be declared before the single-row
    ``PATCH /compliance/compliance-findings/{finding_id}`` so FastAPI
    matches the literal ``bulk`` segment first. Don't reorder.
    """
    from app.services.compliance_scanner import compliance_lifecycle_allowed

    await PermissionService.require_permission(db, user, "compliance.manage")

    decision = (body.decision or "").strip()
    if decision not in _USER_SETTABLE_COMPLIANCE_DECISIONS:
        raise HTTPException(
            400,
            "decision must be one of: " + ", ".join(sorted(_USER_SETTABLE_COMPLIANCE_DECISIONS)),
        )
    note = (body.review_note or "").strip() or None
    if decision == "accepted" and not note:
        raise HTTPException(400, "review_note is required when accepting findings")
    if not body.ids:
        return ComplianceFindingBulkResult(updated=0, skipped=[])

    try:
        ids = [uuid.UUID(i) for i in body.ids]
    except ValueError as exc:
        raise HTTPException(400, "ids contains an invalid UUID") from exc

    rows = (
        (
            await db.execute(
                select(TurboLensComplianceFinding).where(TurboLensComplianceFinding.id.in_(ids))
            )
        )
        .scalars()
        .all()
    )
    found_ids = {row.id for row in rows}

    skipped: list[dict[str, str]] = []
    for missing in ids:
        if missing not in found_ids:
            skipped.append({"id": str(missing), "reason": "not_found"})

    now = datetime.now(timezone.utc)
    updated = 0
    for row in rows:
        if row.decision == "risk_tracked" and row.risk_id is not None:
            skipped.append({"id": str(row.id), "reason": "risk_tracked"})
            continue
        if not compliance_lifecycle_allowed(row.decision, decision):
            skipped.append({"id": str(row.id), "reason": "illegal_transition"})
            continue
        row.decision = decision
        row.review_note = note
        row.reviewed_by = user.id
        row.reviewed_at = now
        updated += 1
    await db.commit()
    return ComplianceFindingBulkResult(updated=updated, skipped=skipped)


@compliance_router.patch("/compliance-findings/{finding_id}")
async def update_compliance_finding_decision(
    finding_id: str,
    body: ComplianceFindingDecisionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingOut:
    """Transition a compliance finding's lifecycle state.

    Allowed transitions follow ``compliance_lifecycle_allowed`` in
    ``services.compliance_scanner``. ``accepted`` requires a
    ``review_note``. ``risk_tracked`` is set by
    ``POST /risks/promote/compliance/{id}`` (not here) and once a
    finding is risk-tracked, manual transitions are blocked until the
    linked Risk closes — the Risk lifecycle drives the finding via
    ``compliance_risk_sync.propagate_risk_to_findings``.
    """
    from app.services.compliance_scanner import compliance_lifecycle_allowed

    await PermissionService.require_permission(db, user, "compliance.manage")
    decision = (body.decision or "").strip()
    if decision not in _USER_SETTABLE_COMPLIANCE_DECISIONS:
        raise HTTPException(
            400,
            "decision must be one of: " + ", ".join(sorted(_USER_SETTABLE_COMPLIANCE_DECISIONS)),
        )
    note = (body.review_note or "").strip() or None
    if decision == "accepted" and not note:
        raise HTTPException(400, "review_note is required when accepting a finding")

    row = await db.get(TurboLensComplianceFinding, uuid.UUID(finding_id))
    if not row:
        raise HTTPException(404, "Finding not found")

    # Cannot overwrite an active risk_tracked decision through this
    # endpoint — the user must close the linked Risk first.
    if row.decision == "risk_tracked" and row.risk_id is not None:
        raise HTTPException(
            409,
            "Finding is tracked by a Risk. Close or unlink the Risk first.",
        )

    if not compliance_lifecycle_allowed(row.decision, decision):
        raise HTTPException(
            409,
            f"Illegal lifecycle transition: {row.decision} → {decision}.",
        )

    row.decision = decision
    row.review_note = note
    row.reviewed_by = user.id
    row.reviewed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)

    from app.services.compliance_scanner import (
        compliance_to_dict,
        load_reviewer_names,
        load_risk_references,
    )

    card_name = None
    card_type = None
    card_has_ai_features: bool | None = None
    if row.card_id:
        meta = await _load_card_meta(db, {row.card_id})
        nt = meta.get(str(row.card_id))
        if nt:
            card_name, card_type, card_has_ai_features = nt
    risk_refs = await load_risk_references(db, {row.risk_id}) if row.risk_id else {}
    reviewer_names = await load_reviewer_names(db, {row.reviewed_by}) if row.reviewed_by else {}
    return ComplianceFindingOut.model_validate(
        compliance_to_dict(
            row,
            card_name,
            card_type=card_type,
            card_has_ai_features=card_has_ai_features,
            risk_reference=risk_refs.get(str(row.risk_id)) if row.risk_id else None,
            reviewer_name=(reviewer_names.get(str(row.reviewed_by)) if row.reviewed_by else None),
        )
    )


@compliance_router.patch("/compliance-findings/{finding_id}/details")
async def update_compliance_finding_details(
    finding_id: str,
    body: ComplianceFindingDetailUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingOut:
    """Edit a finding's descriptive / assessment fields.

    Distinct from ``PATCH /compliance-findings/{id}`` which only
    transitions the lifecycle ``decision``. This endpoint updates the
    human-authored content of a finding — compliance ``status``,
    ``severity``, ``requirement``, gap/evidence/remediation, category,
    article, regulation, and linked card — without touching the lifecycle
    state. The ``finding_key`` is recomputed so a later re-scan still
    upserts cleanly. Requires ``compliance.manage``.
    """
    await PermissionService.require_permission(db, user, "compliance.manage")

    row = await db.get(TurboLensComplianceFinding, uuid.UUID(finding_id))
    if not row:
        raise HTTPException(404, "Finding not found")

    data = body.model_dump(exclude_unset=True)

    if "status" in data and data["status"] not in _VALID_COMPLIANCE_STATUSES:
        raise HTTPException(
            400,
            f"status must be one of: {', '.join(sorted(_VALID_COMPLIANCE_STATUSES))}",
        )
    if "severity" in data and data["severity"] not in _VALID_SEVERITIES:
        raise HTTPException(400, f"severity must be one of: {', '.join(sorted(_VALID_SEVERITIES))}")
    if "requirement" in data and not (data["requirement"] or "").strip():
        raise HTTPException(400, "requirement is required")

    card_name: str | None = None
    card_type: str | None = None
    card_has_ai_features: bool | None = None
    if "card_id" in data:
        new_card_id = data["card_id"]
        if new_card_id:
            try:
                card_uuid = uuid.UUID(new_card_id)
            except ValueError as exc:
                raise HTTPException(400, "Invalid card_id") from exc
            meta = await _load_card_meta(db, {card_uuid})
            nt = meta.get(str(card_uuid))
            if not nt:
                raise HTTPException(404, "Card not found")
            card_name, card_type, card_has_ai_features = nt
            row.card_id = card_uuid
            row.scope_type = "card"
        else:
            row.card_id = None
            row.scope_type = "landscape"

    if "regulation" in data and data["regulation"]:
        reg_key = data["regulation"].strip()
        reg_exists = await db.execute(
            select(ComplianceRegulation).where(ComplianceRegulation.key == reg_key)
        )
        if reg_exists.scalar_one_or_none() is None:
            raise HTTPException(400, f"Unknown regulation '{reg_key}'.")
        row.regulation = reg_key

    for field in (
        "regulation_article",
        "category",
        "requirement",
        "status",
        "severity",
        "gap_description",
        "evidence",
        "remediation",
    ):
        if field in data:
            setattr(row, field, data[field])

    # Keep finding_key consistent with the (possibly changed) identity
    # fields so a later re-scan upserts onto this row rather than duplicating.
    from app.services.compliance_scanner import (
        compliance_to_dict,
        compute_finding_key,
        load_reviewer_names,
        load_risk_references,
    )

    row.finding_key = compute_finding_key(
        row.scope_type,
        row.card_id,
        row.regulation,
        row.regulation_article,
        row.requirement,
    )
    await db.commit()
    await db.refresh(row)

    if row.card_id and card_name is None:
        meta = await _load_card_meta(db, {row.card_id})
        nt = meta.get(str(row.card_id))
        if nt:
            card_name, card_type, card_has_ai_features = nt

    risk_refs = await load_risk_references(db, {row.risk_id}) if row.risk_id else {}
    reviewer_names = await load_reviewer_names(db, {row.reviewed_by}) if row.reviewed_by else {}
    return ComplianceFindingOut.model_validate(
        compliance_to_dict(
            row,
            card_name,
            card_type=card_type,
            card_has_ai_features=card_has_ai_features,
            risk_reference=risk_refs.get(str(row.risk_id)) if row.risk_id else None,
            reviewer_name=(reviewer_names.get(str(row.reviewed_by)) if row.reviewed_by else None),
        )
    )


@compliance_router.delete("/compliance-findings/bulk")
async def bulk_delete_compliance_findings(
    body: ComplianceFindingBulkDelete,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingBulkResult:
    """Bulk-delete compliance findings.

    Same permission gate as the single-row delete (``compliance.manage``,
    granted to admin only by default). The linked Risk on any row is NOT
    cascaded — Risks are independent records once promoted. Missing ids
    are reported in ``skipped`` with ``reason="not_found"`` rather than
    failing the whole batch.
    """
    await PermissionService.require_permission(db, user, "compliance.manage")

    if not body.ids:
        return ComplianceFindingBulkResult(updated=0, skipped=[])

    try:
        ids = [uuid.UUID(i) for i in body.ids]
    except ValueError as exc:
        raise HTTPException(400, "ids contains an invalid UUID") from exc

    rows = (
        (
            await db.execute(
                select(TurboLensComplianceFinding).where(TurboLensComplianceFinding.id.in_(ids))
            )
        )
        .scalars()
        .all()
    )
    found_ids = {row.id for row in rows}

    skipped: list[dict[str, str]] = []
    for missing in ids:
        if missing not in found_ids:
            skipped.append({"id": str(missing), "reason": "not_found"})

    for row in rows:
        await db.delete(row)
    await db.commit()
    return ComplianceFindingBulkResult(updated=len(rows), skipped=skipped)


@compliance_router.delete("/compliance-findings/{finding_id}", status_code=204)
async def delete_compliance_finding(
    finding_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Permanently delete a compliance finding.

    Admin-grade action gated by ``compliance.manage`` (granted
    only to the admin role by default). The linked Risk (if any) is
    NOT cascaded — risks are independent records once promoted; the
    finding's row is simply removed. The next compliance scan will
    re-emit the finding if the LLM still reports it for the same
    card+regulation+article+requirement.
    """
    await PermissionService.require_permission(db, user, "compliance.manage")
    row = await db.get(TurboLensComplianceFinding, uuid.UUID(finding_id))
    if not row:
        raise HTTPException(404, "Finding not found")
    await db.delete(row)
    await db.commit()


@compliance_router.post("/compliance-findings/{finding_id}/ai-verdict")
async def submit_ai_verdict(
    finding_id: str,
    body: ComplianceFindingAiVerdict,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplianceFindingOut:
    """Record the user's verdict on the scanner's AI-detection claim.

    Persists ``hasAiFeatures`` (true / false) on the impacted card and
    advances the finding's lifecycle to ``in_review`` with an audit
    review note. The card must exist; landscape-scoped findings (no
    ``card_id``) cannot receive a verdict.
    """
    await PermissionService.require_permission(db, user, "compliance.manage")

    verdict = (body.verdict or "").strip()
    if verdict not in ("confirmed", "rejected"):
        raise HTTPException(400, "verdict must be 'confirmed' or 'rejected'")

    row = await db.get(TurboLensComplianceFinding, uuid.UUID(finding_id))
    if not row:
        raise HTTPException(404, "Finding not found")
    if row.card_id is None:
        raise HTTPException(400, "Finding is not scoped to a specific card")

    card_result = await db.execute(select(Card).where(Card.id == row.card_id))
    card = card_result.scalar_one_or_none()
    if card is None:
        raise HTTPException(404, "Impacted card not found")

    from app.services import card_approval
    from app.services.calculation_engine import run_calculations_for_card
    from app.services.data_quality import calc_data_quality
    from app.services.event_bus import event_bus

    new_value = verdict == "confirmed"
    old_attrs = dict(card.attributes or {})
    old_value = old_attrs.get("hasAiFeatures")
    if old_value != new_value:
        old_attrs["hasAiFeatures"] = new_value
        card.attributes = old_attrs
        card.updated_by = user.id
        approval_broke = card_approval.break_approval(card, ("attributes",))
        card.data_quality = await calc_data_quality(db, card)
        await run_calculations_for_card(db, card)
        changes: dict[str, dict] = {
            "attributes": {
                "old": {"hasAiFeatures": old_value},
                "new": {"hasAiFeatures": new_value},
            }
        }
        if approval_broke:
            changes["approval_status"] = card_approval.approval_change_entry()
        await event_bus.publish(
            "card.updated",
            {"id": str(card.id), "changes": changes},
            db=db,
            card_id=card.id,
            user_id=user.id,
        )
        if approval_broke:
            await card_approval.notify_approval_broken(
                db, card=card, actor_id=user.id, actor_display_name=user.display_name
            )

    # Move the finding into in_review unless it's already in a state the
    # user has explicitly chosen (mitigated/verified/accepted/risk_tracked).
    if row.decision in ("new", "in_review", "not_applicable"):
        row.decision = "in_review"
    row.review_note = "AI verdict: confirmed" if verdict == "confirmed" else "AI verdict: rejected"
    row.reviewed_by = user.id
    row.reviewed_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(row)

    from app.services.compliance_scanner import (
        compliance_to_dict,
        load_reviewer_names,
        load_risk_references,
    )

    meta_map = await _load_card_meta(db, {row.card_id})
    nt = meta_map.get(str(row.card_id))
    card_name, card_type, card_has_ai_features = nt if nt else (None, None, None)
    risk_refs = await load_risk_references(db, {row.risk_id}) if row.risk_id else {}
    reviewer_names = await load_reviewer_names(db, {row.reviewed_by}) if row.reviewed_by else {}
    return ComplianceFindingOut.model_validate(
        compliance_to_dict(
            row,
            card_name,
            card_type=card_type,
            card_has_ai_features=card_has_ai_features,
            risk_reference=risk_refs.get(str(row.risk_id)) if row.risk_id else None,
            reviewer_name=(reviewer_names.get(str(row.reviewed_by)) if row.reviewed_by else None),
        )
    )


@cards_router.get("/{card_id}/compliance-findings")
async def list_card_compliance_findings(
    card_id: str,
    include_auto_resolved: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ComplianceFindingOut]:
    """All compliance findings scoped to a single card.

    Ordered by severity then regulation/article. Used by the Compliance
    tab on the Card Detail page (mirrors ``GET /cards/{id}/risks``).
    """
    await PermissionService.require_permission(db, user, "compliance.view")
    try:
        card_uuid = uuid.UUID(card_id)
    except ValueError as exc:
        raise HTTPException(400, "Invalid card id") from exc
    await require_card_readable(db, user, card_uuid, mode="module")

    stmt = select(TurboLensComplianceFinding).where(TurboLensComplianceFinding.card_id == card_uuid)
    if not include_auto_resolved:
        stmt = stmt.where(TurboLensComplianceFinding.auto_resolved.is_(False))
    rows = list((await db.execute(stmt)).scalars().all())

    from app.services.compliance_scanner import (
        compliance_to_dict,
        load_reviewer_names,
        load_risk_references,
    )

    meta_map = await _load_card_meta(db, {card_uuid})
    nt = meta_map.get(str(card_uuid))
    card_name, card_type, card_has_ai_features = nt if nt else (None, None, None)
    risk_refs = await load_risk_references(db, {r.risk_id for r in rows if r.risk_id})
    reviewer_names = await load_reviewer_names(db, {r.reviewed_by for r in rows if r.reviewed_by})

    severity_order = {
        "critical": 0,
        "high": 1,
        "medium": 2,
        "low": 3,
        "info": 4,
    }
    rows.sort(
        key=lambda r: (
            severity_order.get(r.severity, 99),
            r.regulation,
            r.regulation_article or "",
        )
    )

    return [
        ComplianceFindingOut.model_validate(
            compliance_to_dict(
                row,
                card_name,
                card_type=card_type,
                card_has_ai_features=card_has_ai_features,
                risk_reference=risk_refs.get(str(row.risk_id)) if row.risk_id else None,
                reviewer_name=(
                    reviewer_names.get(str(row.reviewed_by)) if row.reviewed_by else None
                ),
            )
        )
        for row in rows
    ]


# ── Analysis History ──────────────────────────────────────────────────────


async def _visible_runs(db: AsyncSession, user: User) -> list[TurboLensAnalysisRunOut]:
    """The 100 newest runs the reader may see (``_visible_run``)."""
    newest = select(TurboLensAnalysisRun).order_by(TurboLensAnalysisRun.started_at.desc())
    if await _reads_whole_landscape(db, user):
        rows = await db.execute(newest.limit(100))
        return [
            TurboLensAnalysisRunOut.model_validate(r, from_attributes=True)
            for r in rows.scalars().all()
        ]
    rows = await db.execute(
        newest.where(TurboLensAnalysisRun.analysis_type.in_(CARDLESS_RUN_TYPES)).limit(100)
    )
    return [_run_for_restricted_reader(r) for r in rows.scalars().all()]


async def _visible_run(
    db: AsyncSession, user: User, run_id: uuid.UUID
) -> TurboLensAnalysisRunOut | None:
    """A run in full for a reader of the whole landscape. For one with a
    hidden card type: ``None`` where it can name a card, as for an assessment
    (``_assessment_or_404``), else its status alone — which is what the page
    that started it polls."""
    run = await db.get(TurboLensAnalysisRun, run_id)
    if run is None:
        return None
    if run.analysis_type not in CARDLESS_RUN_TYPES and not await _reads_whole_landscape(db, user):
        return None
    return await _run_for_reader(db, user, run)


@router.get("/analysis-runs")
async def get_analysis_runs(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[TurboLensAnalysisRunOut]:
    """List analysis runs."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    return await _visible_runs(db, user)


@router.get("/analysis-runs/{run_id}")
async def get_analysis_run(
    run_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get a specific analysis run with results."""
    await PermissionService.require_permission(db, user, "turbolens.view")

    run = await _visible_run(db, user, uuid.UUID(run_id))
    if not run:
        raise HTTPException(404, "Analysis run not found")
    return run


# ── Assessments ──────────────────────────────────────────────────────────


async def _assessment_to_dict(
    db: AsyncSession, a: TurboLensAssessment, *, full: bool = False
) -> dict:
    """Convert assessment model to response dict."""
    creator_name = None
    if a.created_by:
        u = await db.get(User, a.created_by)
        if u:
            creator_name = u.display_name

    initiative_name = None
    if a.initiative_id:
        card = await db.get(Card, a.initiative_id)
        if card:
            initiative_name = card.name

    data: dict[str, Any] = {
        "id": str(a.id),
        "title": a.title,
        "requirement": a.requirement,
        "status": a.status,
        "initiative_id": str(a.initiative_id) if a.initiative_id else None,
        "initiative_name": initiative_name,
        "created_by": str(a.created_by) if a.created_by else None,
        "created_by_name": creator_name,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "updated_at": a.updated_at.isoformat() if a.updated_at else None,
    }
    if full:
        data["session_data"] = a.session_data
    else:
        data["session_data"] = None
    return data


@router.post("/assessments")
async def save_assessment(
    body: TurboLensAssessmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Save an architecture assessment session."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    assessment = TurboLensAssessment(
        id=uuid.uuid4(),
        title=body.title,
        requirement=body.requirement,
        session_data=body.session_data,
        status="saved",
        created_by=user.id,
    )
    db.add(assessment)
    await db.commit()
    await db.refresh(assessment)
    return await _assessment_to_dict(db, assessment, full=True)


@router.get("/assessments")
async def list_assessments(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List all architecture assessments."""
    await PermissionService.require_permission(db, user, "turbolens.view")
    if not await _reads_whole_landscape(db, user):
        return []  # see `_assessment_or_404`

    result = await db.execute(
        select(TurboLensAssessment).order_by(TurboLensAssessment.created_at.desc()).limit(100)
    )
    assessments = result.scalars().all()
    return [await _assessment_to_dict(db, a) for a in assessments]


@router.get("/assessments/{assessment_id}")
async def get_assessment(
    assessment_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get a full assessment with session data."""
    await PermissionService.require_permission(db, user, "turbolens.view")

    assessment = await _assessment_or_404(db, user, assessment_id)
    return await _assessment_to_dict(db, assessment, full=True)


@router.patch("/assessments/{assessment_id}")
async def update_assessment(
    assessment_id: str,
    body: TurboLensAssessmentUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Update a saved (non-committed) assessment."""
    await PermissionService.require_permission(db, user, "turbolens.manage")

    assessment = await _assessment_or_404(db, user, assessment_id)
    if assessment.status == "committed":
        raise HTTPException(409, "Cannot update a committed assessment")

    if body.title is not None:
        assessment.title = body.title
    if body.requirement is not None:
        assessment.requirement = body.requirement
    if body.session_data is not None:
        assessment.session_data = body.session_data

    await db.commit()
    await db.refresh(assessment)
    return await _assessment_to_dict(db, assessment, full=True)


# ── Commit & Create Initiative ───────────────────────────────────────────


@router.post("/architect/commit")
async def architect_commit(
    body: TurboLensCommitRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Commit an assessment: create Initiative, cards, relations, and ADR."""
    await PermissionService.require_permission(db, user, "turbolens.manage")
    await _require_whole_landscape(db, user)

    assessment = await db.get(TurboLensAssessment, uuid.UUID(body.assessment_id))
    if not assessment:
        raise HTTPException(404, "Assessment not found")
    if assessment.status == "committed":
        raise HTTPException(409, "Assessment already committed")

    run = await _create_analysis_run(db, AnalysisType.ARCHITECT_COMMIT, user)

    commit_data = {
        "assessment_id": body.assessment_id,
        "initiative_name": body.initiative_name,
        "start_date": body.start_date,
        "end_date": body.end_date,
        "selected_card_ids": body.selected_card_ids,
        "selected_relation_indices": body.selected_relation_indices,
        "objective_ids": body.objective_ids,
        "renamed_cards": body.renamed_cards,
        "user_id": str(user.id),
    }

    async def _commit(db_: AsyncSession) -> dict[str, Any]:
        from app.services.turbolens_commit import execute_commit

        return await execute_commit(db_, str(run.id), commit_data)

    background_tasks.add_task(_run_analysis, str(run.id), _commit, "ArchitectCommit")
    return {"run_id": str(run.id), "status": "running"}
