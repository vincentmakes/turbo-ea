"""BPM-specific report endpoints."""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.models.process_flow_version import ProcessFlowVersion
from app.models.relation import Relation
from app.models.user import User
from app.services import process_map_service
from app.services.bpmn_parser import is_lane_type
from app.services.card_read_scope import CardReadScope
from app.services.cost_redaction import (
    card_cost_redaction_map,
    redacted_attributes,
    relation_cost_redaction_map,
    without_cost_keys,
)
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.permission_service import PermissionService
from app.services.process_lane_orgs import inherited_organizations

router = APIRouter(prefix="/reports/bpm", tags=["reports"])


async def _shown_relation_attributes(
    db: AsyncSession, user: User, rels: Sequence[Relation]
) -> dict[uuid.UUID, dict]:
    """Relation id -> the attributes the reader gets, costs they may not see
    left out."""
    redact = await relation_cost_redaction_map(db, user, ((r.type, r.source_id) for r in rels))
    return {
        r.id: without_cost_keys(r.attributes, redact.get((r.type, r.source_id))) or {} for r in rels
    }


@router.get("/dashboard")
async def bpm_dashboard(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """BPM KPIs: counts, maturity distribution, automation levels, risk."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    # All active BusinessProcess cards the reader may see
    result = await db.execute(
        select(Card).where(
            Card.type == "BusinessProcess",
            Card.status == "ACTIVE",
            *readable,
        )
    )
    processes = result.scalars().all()
    total = len(processes)

    by_process_type: dict[str, int] = {}
    by_maturity: dict[str, int] = {}
    by_automation: dict[str, int] = {}
    by_risk: dict[str, int] = {}
    top_risk: list[dict] = []

    for p in processes:
        attrs = p.attributes or {}
        pt = attrs.get("processType", "unknown")
        by_process_type[pt] = by_process_type.get(pt, 0) + 1
        mat = attrs.get("maturity", "unknown")
        by_maturity[mat] = by_maturity.get(mat, 0) + 1
        auto = attrs.get("automationLevel", "unknown")
        by_automation[auto] = by_automation.get(auto, 0) + 1
        risk = attrs.get("riskLevel", "unknown")
        by_risk[risk] = by_risk.get(risk, 0) + 1
        if risk in ("high", "critical"):
            top_risk.append(
                {
                    "id": str(p.id),
                    "name": p.name,
                    "risk": risk,
                    "maturity": mat,
                }
            )

    def _risk_order(x: dict) -> int:
        order = {"critical": 0, "high": 1}
        return order.get(x["risk"], 99)

    top_risk.sort(key=_risk_order)

    # Diagram coverage (count processes with a published flow version)
    diag_result = await db.execute(
        select(ProcessFlowVersion.process_id)
        .where(ProcessFlowVersion.status == "published")
        .distinct()
    )
    # Coverage of the processes counted above, not of every process there is.
    process_ids = {p.id for p in processes}
    processes_with_diagrams = sum(1 for (pid,) in diag_result.all() if pid in process_ids)

    return {
        "total_processes": total,
        "by_process_type": by_process_type,
        "by_maturity": by_maturity,
        "by_automation": by_automation,
        "by_risk": by_risk,
        "top_risk_processes": top_risk[:10],
        "diagram_coverage": {
            "with_diagram": processes_with_diagrams,
            "total": total,
            "percentage": round(processes_with_diagrams / total * 100, 1) if total else 0,
        },
    }


@router.get("/capability-process-matrix")
async def capability_process_matrix(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Capability × Process cross-reference grid."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    # Filters the one canonical relation type on purpose. Several relation types may
    # now share an ordered card-type pair, so these reports are blind to a second one
    # an admin adds — but widening by endpoint card type is NOT safe here: the
    # BusinessProcess self-pair carries both relProcessDependency and
    # relProcessSuccessor, which mean different things. Widen per report, by name.
    result = await db.execute(
        select(Relation).where(Relation.type == "relProcessToBC", lifecycle_in_effect_sql(Relation))
    )
    rels = result.scalars().all()

    # Load the related cards
    process_ids = {r.source_id for r in rels}
    cap_ids = {r.target_id for r in rels}
    all_ids = process_ids | cap_ids

    if not all_ids:
        return {"rows": [], "columns": [], "cells": []}

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    card_result = await db.execute(select(Card).where(Card.id.in_(all_ids), *readable))
    card_map = {card.id: card for card in card_result.scalars().all()}

    rows = [{"id": str(pid), "name": card_map[pid].name} for pid in process_ids if pid in card_map]
    columns = [{"id": str(cid), "name": card_map[cid].name} for cid in cap_ids if cid in card_map]
    shown = await _shown_relation_attributes(db, user, rels)
    # A cell is only as visible as both of its ends.
    cells = [
        {
            "process_id": str(r.source_id),
            "capability_id": str(r.target_id),
            "attributes": shown[r.id],
        }
        for r in rels
        if r.source_id in card_map and r.target_id in card_map
    ]

    return {"rows": rows, "columns": columns, "cells": cells}


@router.get("/process-application-matrix")
async def process_application_matrix(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Process × Application cross-reference grid (process-level + element-level links)."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    # Process-level relations
    rel_result = await db.execute(
        select(Relation).where(
            Relation.type == "relProcessToApp", lifecycle_in_effect_sql(Relation)
        )
    )
    rels = rel_result.scalars().all()

    # Element-level application links
    elem_result = await db.execute(
        select(ProcessElement).where(ProcessElement.application_id.isnot(None))
    )
    elem_links = elem_result.scalars().all()

    # Collect unique ids
    process_ids: set = set()
    app_ids: set = set()
    cells: list[dict] = []

    shown = await _shown_relation_attributes(db, user, rels)
    for r in rels:
        process_ids.add(r.source_id)
        app_ids.add(r.target_id)
        cells.append(
            {
                "process_id": str(r.source_id),
                "application_id": str(r.target_id),
                "source": "relation",
                "attributes": shown[r.id],
            }
        )

    for e in elem_links:
        process_ids.add(e.process_id)
        app_ids.add(e.application_id)
        cells.append(
            {
                "process_id": str(e.process_id),
                "application_id": str(e.application_id),
                "source": "element",
                "element_name": e.name,
                "element_type": e.element_type,
                "event_definition_type": e.event_definition_type,
                "definition_name": e.definition_name,
            }
        )

    all_ids = process_ids | app_ids
    if not all_ids:
        return {"rows": [], "columns": [], "cells": []}

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    card_result = await db.execute(select(Card).where(Card.id.in_(all_ids), *readable))
    card_map = {card.id: card for card in card_result.scalars().all()}

    rows = [{"id": str(pid), "name": card_map[pid].name} for pid in process_ids if pid in card_map]
    columns = [{"id": str(aid), "name": card_map[aid].name} for aid in app_ids if aid in card_map]
    # A cell is only as visible as both of its ends.
    visible = {str(cid) for cid in card_map}
    cells = [c for c in cells if c["process_id"] in visible and c["application_id"] in visible]

    return {"rows": rows, "columns": columns, "cells": cells}


@router.get("/process-dependencies")
async def process_dependencies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Dependency graph data: nodes + edges for force-directed visualization."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    result = await db.execute(
        select(Relation).where(
            Relation.type == "relProcessDependency", lifecycle_in_effect_sql(Relation)
        )
    )
    rels = result.scalars().all()

    node_ids = set()
    edges = []
    for r in rels:
        node_ids.add(r.source_id)
        node_ids.add(r.target_id)
        edges.append(
            {
                "source": str(r.source_id),
                "target": str(r.target_id),
                "id": str(r.id),
            }
        )

    if not node_ids:
        return {"nodes": [], "edges": []}

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    card_result = await db.execute(select(Card).where(Card.id.in_(node_ids), *readable))
    cards = card_result.scalars().all()
    redact = await card_cost_redaction_map(db, user, cards)
    nodes = [
        {
            "id": str(card.id),
            "name": card.name,
            "subtype": card.subtype,
            "attributes": redacted_attributes(card, redact) or {},
        }
        for card in cards
    ]
    # An edge is only as visible as both of its ends.
    visible = {n["id"] for n in nodes}
    edges = [e for e in edges if e["source"] in visible and e["target"] in visible]

    return {"nodes": nodes, "edges": edges}


@router.get("/capability-heatmap")
async def capability_heatmap(
    metric: str = Query(
        "process_count",
        description="Metric: process_count, maturity, strategicImportance",
    ),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Capability tree colored by a chosen metric."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    read_scope = await CardReadScope.load(db, user)
    # Load capabilities
    cap_result = await db.execute(
        select(Card).where(
            Card.type == "BusinessCapability",
            Card.status == "ACTIVE",
            *read_scope.where(Card, mode="module"),
        )
    )
    capabilities = cap_result.scalars().all()

    # Load process→capability relations
    rel_result = await db.execute(
        select(Relation).where(Relation.type == "relProcessToBC", lifecycle_in_effect_sql(Relation))
    )
    rels = rel_result.scalars().all()
    # A process the reader may not see is not counted.
    readable_processes = await read_scope.readable_card_ids(
        db, {r.source_id for r in rels}, mode="module"
    )

    # Count processes per capability
    process_count: dict = {}
    for r in rels:
        if r.source_id not in readable_processes:
            continue
        cid = r.target_id
        process_count[cid] = process_count.get(cid, 0) + 1

    redact = await card_cost_redaction_map(db, user, capabilities)
    items = []
    for cap in capabilities:
        attrs = redacted_attributes(cap, redact) or {}
        value = None
        if metric == "process_count":
            value = process_count.get(cap.id, 0)
        elif metric == "maturity":
            mat_key = attrs.get("maturity")
            mat_map = {"initial": 1, "managed": 2, "defined": 3, "measured": 4, "optimized": 5}
            value = mat_map.get(mat_key, 0)
        elif metric == "strategicImportance":
            si_key = attrs.get("strategicImportance")
            si_map = {"low": 1, "medium": 2, "high": 3, "critical": 4}
            value = si_map.get(si_key, 0)

        items.append(
            {
                "id": str(cap.id),
                "name": cap.name,
                "parent_id": str(cap.parent_id) if cap.parent_id else None,
                "level": (attrs.get("capabilityLevel") or "L1"),
                "metric_value": value,
                "attributes": attrs,
            }
        )

    return {"metric": metric, "items": items}


@router.get("/process-organization-matrix")
async def process_organization_matrix(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Process × Organization execution grid, built from the informative
    step ↔ Organization links (never from card relations).

    One cell per (process, organization) pair with the executed steps
    embedded, so the frontend can render both the matrix and the per-process
    drill-down from a single call.
    """
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")

    result = await db.execute(
        select(ProcessElement, ProcessElementOrganization.organization_id)
        .join(
            ProcessElementOrganization,
            ProcessElementOrganization.element_id == ProcessElement.id,
        )
        .order_by(ProcessElement.process_id, ProcessElement.sequence_order)
    )
    links = result.all()

    # Stored links per process: own links of the steps, and the links of the
    # pools and lanes the steps inherit from.
    orgs_of: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = {}
    for elem, org_id in links:
        orgs_of.setdefault(elem.process_id, {}).setdefault(elem.bpmn_element_id, []).append(org_id)
    lane_linked = {elem.process_id for elem, _ in links if is_lane_type(elem.element_type)}
    rows_of: dict[uuid.UUID, list[ProcessElement]] = {}
    if lane_linked:
        all_rows = await db.execute(
            select(ProcessElement)
            .where(ProcessElement.process_id.in_(lane_linked))
            .order_by(ProcessElement.process_id, ProcessElement.sequence_order)
        )
        for elem in all_rows.scalars().all():
            rows_of.setdefault(elem.process_id, []).append(elem)

    process_ids: set = set()
    org_ids: set = set()
    steps_by_pair: dict[tuple, list[dict]] = {}
    listed: set[tuple] = set()

    def _add(elem: ProcessElement, org_id: uuid.UUID, source: ProcessElement | None) -> None:
        key = (elem.process_id, org_id, elem.id)
        if key in listed:
            return
        listed.add(key)
        process_ids.add(elem.process_id)
        org_ids.add(org_id)
        steps_by_pair.setdefault((elem.process_id, org_id), []).append(
            {
                "element_id": str(elem.id),
                "element_name": elem.name,
                "element_type": elem.element_type,
                "event_definition_type": elem.event_definition_type,
                "definition_name": elem.definition_name,
                "lane_name": elem.lane_name,
                # Linked through the pool or lane the step sits in, not on the
                # step itself; `from_*` name that container.
                "inherited": source is not None,
                "from_name": source.name if source is not None else None,
                "from_type": source.element_type if source is not None else None,
                "_order": elem.sequence_order or 0,
            }
        )

    # A pool or lane is never a step: its own links only feed inheritance.
    for elem, org_id in links:
        if not is_lane_type(elem.element_type):
            _add(elem, org_id, None)

    # Inherited entries, for NAMED steps only (an unnamed gateway or event
    # would inflate every count). The container is chosen on the stored links;
    # the read scope below then drops what the reader may not see.
    for pid, rows in rows_of.items():
        by_bpmn_id = {r.bpmn_element_id: r for r in rows}
        inherited = inherited_organizations(
            ((r.bpmn_element_id, r.element_type, r.lane_element_id) for r in rows),
            orgs_of.get(pid, {}),
        )
        for r in rows:
            found = inherited.get(r.bpmn_element_id)
            if found is None or not (r.name or "").strip():
                continue
            for org_id in found.organizations:
                _add(r, org_id, by_bpmn_id[found.from_element_id])

    for steps in steps_by_pair.values():
        steps.sort(key=lambda step: step.pop("_order"))

    all_ids = process_ids | org_ids
    if not all_ids:
        return {"rows": [], "columns": [], "cells": []}

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    card_result = await db.execute(
        select(Card).where(Card.id.in_(all_ids), Card.status == "ACTIVE", *readable)
    )
    card_map = {card.id: card for card in card_result.scalars().all()}

    rows = [
        {"id": str(pid), "name": card_map[pid].name}
        for pid in sorted(process_ids, key=lambda i: card_map[i].name if i in card_map else "")
        if pid in card_map
    ]
    columns = [
        {"id": str(oid), "name": card_map[oid].name}
        for oid in sorted(org_ids, key=lambda i: card_map[i].name if i in card_map else "")
        if oid in card_map
    ]
    cells = [
        {
            "process_id": str(pid),
            "organization_id": str(oid),
            "steps": steps,
        }
        for (pid, oid), steps in steps_by_pair.items()
        if pid in card_map and oid in card_map
    ]

    return {"rows": rows, "columns": columns, "cells": cells}


@router.get("/element-application-map")
async def element_application_map(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Which BPMN elements use which applications — grouped by application."""
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    result = await db.execute(
        select(ProcessElement)
        .where(ProcessElement.application_id.isnot(None))
        .order_by(ProcessElement.application_id)
    )
    elements = result.scalars().all()

    # Group by application
    grouped: dict[str, list[dict]] = {}
    process_ids = set()
    for e in elements:
        app_id = str(e.application_id)
        process_ids.add(e.process_id)
        grouped.setdefault(app_id, []).append(
            {
                "element_id": str(e.id),
                "element_name": e.name,
                "element_type": e.element_type,
                "event_definition_type": e.event_definition_type,
                "definition_name": e.definition_name,
                "lane_name": e.lane_name,
                "process_id": str(e.process_id),
            }
        )

    # Resolve names
    all_ids = {uuid.UUID(aid) for aid in grouped} | process_ids
    if not all_ids:
        return []

    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    card_result = await db.execute(select(Card).where(Card.id.in_(all_ids), *readable))
    card_map = {str(card.id): card.name for card in card_result.scalars().all()}

    result_list = []
    for app_id, elems in grouped.items():
        # An application or process the reader may not see is left out.
        if app_id not in card_map:
            continue
        elems = [e for e in elems if e["process_id"] in card_map]
        if not elems:
            continue
        for elem in elems:
            elem["process_name"] = card_map.get(elem["process_id"], "")
        result_list.append(
            {
                "application_id": app_id,
                "application_name": card_map.get(app_id, ""),
                "elements": elems,
            }
        )

    return result_list


@router.get("/process-map")
async def process_map(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Process landscape map: hierarchy + related apps, data objects, orgs, contexts.

    The landscape itself is assembled by ``process_map_service`` so this route and
    the account-less Process Navigator portal are built from one implementation and
    cannot drift. The response shape below stays this route's own — the service
    returns the data, the route decides what an authenticated caller sees.
    """
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")

    data = await process_map_service.build_process_map(
        db, process_map_service.ProcessScope(), read_scope=await CardReadScope.load(db, user)
    )
    if not data.processes:
        return {"items": [], "organizations": [], "business_contexts": []}

    links = [link for linked in data.proc_apps.values() for link in linked]
    # Each card once: an application may serve many processes.
    cards = {c.id: c for c in [*data.processes, *(app for app, _ in links)]}
    redact = await card_cost_redaction_map(db, user, list(cards.values()))
    rel_redact = await relation_cost_redaction_map(
        db, user, ((rel.type, rel.source_id) for _, rel in links)
    )

    items = []
    for p in data.processes:
        pid = str(p.id)
        linked_apps, total_cost = process_map_service.linked_app_payloads(
            data.proc_apps.get(pid, []), redact, rel_redact
        )
        items.append(
            {
                "id": pid,
                "name": p.name,
                "subtype": p.subtype,
                "parent_id": str(p.parent_id) if p.parent_id else None,
                "attributes": redacted_attributes(p, redact) or {},
                "lifecycle": p.lifecycle or {},
                "app_count": len(linked_apps),
                "total_cost": total_cost,
                "apps": linked_apps,
                "data_objects": data.proc_data.get(pid, []),
                "org_ids": sorted(data.proc_orgs.get(pid, set())),
                "ctx_ids": sorted(data.proc_ctxs.get(pid, set())),
                "has_diagram": pid in data.published_ids,
                "element_count": data.element_counts.get(pid, 0),
            }
        )

    return {
        "items": items,
        "organizations": [{"id": str(o.id), "name": o.name} for o in data.organizations],
        "business_contexts": [{"id": str(c.id), "name": c.name} for c in data.business_contexts],
    }


@router.get("/value-stream-matrix")
async def value_stream_matrix(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Value-stream × Organization matrix with processes at intersections.

    Only shows BusinessContext items with subtype 'valueStream' as columns.
    Includes related apps and parent_id for nested process display.
    """
    await PermissionService.require_permission(db, user, "reports.bpm_dashboard")
    readable = (await CardReadScope.load(db, user)).where(Card, mode="module")
    # All active BusinessProcesses
    proc_result = await db.execute(
        select(Card)
        .where(
            Card.type == "BusinessProcess",
            Card.status == "ACTIVE",
            *readable,
        )
        .order_by(Card.name)
    )
    processes = proc_result.scalars().all()
    proc_map = {p.id: p for p in processes}

    if not proc_map:
        return {"contexts": [], "organizations": [], "cells": {}, "unassigned": []}

    # All Organizations (rows) — with hierarchy data
    org_result = await db.execute(
        select(Card)
        .where(
            Card.type == "Organization",
            Card.status == "ACTIVE",
            *readable,
        )
        .order_by(Card.name)
    )
    orgs = org_result.scalars().all()

    # Value Stream contexts only (columns)
    ctx_result = await db.execute(
        select(Card)
        .where(
            Card.type == "BusinessContext",
            Card.subtype == "valueStream",
            Card.status == "ACTIVE",
            *readable,
        )
        .order_by(Card.name)
    )
    contexts = ctx_result.scalars().all()

    # All Applications for linking
    app_result = await db.execute(
        select(Card).where(
            Card.type == "Application",
            Card.status == "ACTIVE",
            *readable,
        )
    )
    apps = app_result.scalars().all()
    app_map = {a.id: a for a in apps}

    # Fetch relevant relations
    proc_ids = list(proc_map.keys())
    rels_result = await db.execute(
        select(Relation).where(
            Relation.type.in_(
                [
                    "relProcessToOrg",
                    "relProcessToBizCtx",
                    "relProcessToApp",
                ]
            ),
            (Relation.source_id.in_(proc_ids)) | (Relation.target_id.in_(proc_ids)),
            lifecycle_in_effect_sql(Relation),
        )
    )
    rels = rels_result.scalars().all()

    proc_id_set = set(str(p) for p in proc_ids)
    org_id_set = set(str(o.id) for o in orgs)
    ctx_id_set = set(str(c.id) for c in contexts)
    app_id_set = set(str(a.id) for a in apps)

    # Map process → set of org ids, ctx ids, and app list
    p_orgs: dict[str, set[str]] = {}
    p_ctxs: dict[str, set[str]] = {}
    p_apps: dict[str, list] = {}

    for r in rels:
        sid, tid = str(r.source_id), str(r.target_id)
        rtype = r.type or ""

        if rtype == "relProcessToOrg":
            if sid in proc_id_set and tid in org_id_set:
                p_orgs.setdefault(sid, set()).add(tid)
            elif tid in proc_id_set and sid in org_id_set:
                p_orgs.setdefault(tid, set()).add(sid)

        elif rtype == "relProcessToBizCtx":
            if sid in proc_id_set and tid in ctx_id_set:
                p_ctxs.setdefault(sid, set()).add(tid)
            elif tid in proc_id_set and sid in ctx_id_set:
                p_ctxs.setdefault(tid, set()).add(sid)

        elif rtype == "relProcessToApp":
            if sid in proc_id_set and tid in app_id_set:
                a = app_map.get(r.target_id)
                if a:
                    p_apps.setdefault(sid, []).append(
                        {"id": tid, "name": a.name, "subtype": a.subtype}
                    )
            elif tid in proc_id_set and sid in app_id_set:
                a = app_map.get(r.source_id)
                if a:
                    p_apps.setdefault(tid, []).append(
                        {"id": sid, "name": a.name, "subtype": a.subtype}
                    )

    redact = await card_cost_redaction_map(db, user, [*processes, *contexts])

    # Build cells: { org_id: { ctx_id: [process_dicts] } }
    cells: dict[str, dict[str, list]] = {}
    assigned_ids: set[str] = set()

    # Pre-build proc_dict for every process so children can be inserted later
    proc_dicts: dict[str, dict] = {}
    for p in processes:
        pid = str(p.id)
        proc_dicts[pid] = {
            "id": pid,
            "name": p.name,
            "subtype": p.subtype,
            "parent_id": str(p.parent_id) if p.parent_id else None,
            "attributes": redacted_attributes(p, redact) or {},
            "lifecycle": p.lifecycle or {},
            "apps": p_apps.get(pid, []),
        }

    # Build parent→children map for hierarchy propagation
    children_of: dict[str | None, list[str]] = {}
    for p in processes:
        pid = str(p.id)
        parent = str(p.parent_id) if p.parent_id else None
        children_of.setdefault(parent, []).append(pid)

    # Phase 1: Assign processes to cells based on their own direct relations
    # Track which (org, ctx) pairs each process is assigned to
    proc_cells: dict[str, set[tuple[str, str]]] = {}

    for p in processes:
        pid = str(p.id)
        my_orgs = p_orgs.get(pid, set())
        my_ctxs = p_ctxs.get(pid, set())

        if my_orgs and my_ctxs:
            assigned_ids.add(pid)
            for oid in my_orgs:
                for cid in my_ctxs:
                    cells.setdefault(oid, {}).setdefault(cid, []).append(proc_dicts[pid])
                    proc_cells.setdefault(pid, set()).add((oid, cid))
        elif my_orgs and not my_ctxs:
            assigned_ids.add(pid)
            for oid in my_orgs:
                cells.setdefault(oid, {}).setdefault("__none__", []).append(proc_dicts[pid])
                proc_cells.setdefault(pid, set()).add((oid, "__none__"))
        elif my_ctxs and not my_orgs:
            assigned_ids.add(pid)
            for cid in my_ctxs:
                cells.setdefault("__none__", {}).setdefault(cid, []).append(proc_dicts[pid])
                proc_cells.setdefault(pid, set()).add(("__none__", cid))

    # Phase 2: Propagate children into their parent's cells
    # Walk the hierarchy top-down; children inherit parent cell assignments
    # if they don't have their own direct relations placing them elsewhere.
    def propagate_children(parent_pid: str):
        parent_cell_set = proc_cells.get(parent_pid, set())
        if not parent_cell_set:
            return
        for child_pid in children_of.get(parent_pid, []):
            child_dict = proc_dicts.get(child_pid)
            if not child_dict:
                continue
            child_own_cells = proc_cells.get(child_pid, set())
            # Add child to parent's cells where child isn't already present
            for oid, cid in parent_cell_set:
                if (oid, cid) not in child_own_cells:
                    cells.setdefault(oid, {}).setdefault(cid, []).append(child_dict)
                    proc_cells.setdefault(child_pid, set()).add((oid, cid))
                    assigned_ids.add(child_pid)
            # Recurse to propagate to grandchildren
            propagate_children(child_pid)

    # Start propagation from root processes (those without a parent)
    for root_pid in children_of.get(None, []):
        propagate_children(root_pid)

    unassigned = [
        {
            "id": str(p.id),
            "name": p.name,
            "subtype": p.subtype,
            "attributes": redacted_attributes(p, redact) or {},
        }
        for p in processes
        if str(p.id) not in assigned_ids
    ]

    def _org_dict(o):
        return {
            "id": str(o.id),
            "name": o.name,
            "subtype": o.subtype,
            "parent_id": str(o.parent_id) if o.parent_id else None,
        }

    def _ctx_dict(c):
        attrs = redacted_attributes(c, redact) or {}
        return {
            "id": str(c.id),
            "name": c.name,
            "subtype": c.subtype,
            "parent_id": str(c.parent_id) if c.parent_id else None,
            "attributes": attrs,
            "sort_order": attrs.get("sortOrder"),
            "column_width": attrs.get("columnWidth"),
        }

    return {
        "organizations": [_org_dict(o) for o in orgs],
        "contexts": [_ctx_dict(c) for c in contexts],
        "cells": cells,
        "unassigned": unassigned,
    }
