"""BPM — BPMN 2.0 diagram CRUD, element extraction, and EA linking."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user
from app.database import get_db
from app.models.card import Card
from app.models.process_diagram import ProcessDiagram
from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.models.process_message_flow import ProcessMessageFlow
from app.models.user import User
from app.schemas.bpm import DiagramSave, ElementUpdate, MessageFlowUpdate
from app.services.bpmn_parser import ARTEFACT_TYPES, is_lane_type, parse_bpmn, parse_bpmn_xml
from app.services.card_read_scope import CardReadScope, is_card_readable
from app.services.element_relation_sync import element_link_ids, sync_element_relations
from app.services.event_bus import event_bus
from app.services.permission_service import PermissionService
from app.services.process_element_sync import (
    message_flow_to_dict,
    sync_process_elements,
    sync_process_message_flows,
    validate_process_link,
)
from app.services.process_lane_orgs import inherited_organizations

router = APIRouter(prefix="/bpm", tags=["bpm"])

# ── BPMN starter templates ──────────────────────────────────────────────

TEMPLATES = [
    {
        "key": "blank",
        "name": "Blank Diagram",
        "description": "Empty diagram with a start and end event.",
        "category": "General",
    },
    {
        "key": "collaboration",
        "name": "Collaboration",
        "description": "Two pools exchanging messages: request → handle → confirmation.",
        "category": "General",
    },
    {
        "key": "simple-approval",
        "name": "Simple Approval",
        "description": "Submit → Review → Approve/Reject flow with two lanes.",
        "category": "General",
    },
    {
        "key": "order-to-cash",
        "name": "Order to Cash",
        "description": "Receive Order → Check Credit → Ship → Invoice → Payment.",
        "category": "Enterprise",
    },
    {
        "key": "procure-to-pay",
        "name": "Procure to Pay",
        "description": "Requisition → Approve → PO → Receive Goods → Payment.",
        "category": "Enterprise",
    },
    {
        "key": "hire-to-retire",
        "name": "Hire to Retire",
        "description": "Post Position → Screen → Interview → Offer → Onboard.",
        "category": "HR",
    },
    {
        "key": "incident-management",
        "name": "Incident Management",
        "description": "Log → Classify → Investigate → Resolve → Close.",
        "category": "ITIL",
    },
]


async def _get_process_or_404(db: AsyncSession, process_id: uuid.UUID, user: User) -> Card:
    """The ACTIVE BusinessProcess, 404 when missing or hidden from ``user``."""
    result = await db.execute(
        select(Card).where(
            Card.id == process_id,
            Card.type == "BusinessProcess",
            Card.status == "ACTIVE",
        )
    )
    card = result.scalar_one_or_none()
    if not card:
        raise HTTPException(404, "Business process not found")
    if not await is_card_readable(db, user, card.id, mode="module", type_key=card.type):
        raise HTTPException(404, "Business process not found")
    return card


# ── Diagram endpoints ────────────────────────────────────────────────────


@router.get("/processes/{process_id}/diagram")
async def get_diagram(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessDiagram)
        .where(ProcessDiagram.process_id == pid)
        .order_by(ProcessDiagram.version.desc())
        .limit(1)
    )
    diagram = result.scalar_one_or_none()
    if not diagram:
        return None
    return {
        "id": str(diagram.id),
        "process_id": str(diagram.process_id),
        "bpmn_xml": diagram.bpmn_xml,
        "svg_thumbnail": diagram.svg_thumbnail,
        "version": diagram.version,
        "created_by": str(diagram.created_by) if diagram.created_by else None,
        "created_at": diagram.created_at.isoformat() if diagram.created_at else None,
    }


@router.put("/processes/{process_id}/diagram")
async def save_diagram(
    process_id: str,
    body: DiagramSave,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, current_user, "bpm.edit")
    pid = uuid.UUID(process_id)
    process = await _get_process_or_404(db, pid, current_user)

    # Dry-run isolation — see the matching comment in `cards.py` bulk-create.
    dry_run_savepoint = await db.begin_nested() if body.dry_run else None

    # Get current version
    existing = await db.execute(
        select(ProcessDiagram)
        .where(ProcessDiagram.process_id == pid)
        .order_by(ProcessDiagram.version.desc())
        .limit(1)
    )
    current = existing.scalar_one_or_none()
    new_version = (current.version + 1) if current else 1

    diagram = ProcessDiagram(
        process_id=pid,
        bpmn_xml=body.bpmn_xml,
        svg_thumbnail=body.svg_thumbnail,
        version=new_version,
        created_by=current_user.id,
    )
    db.add(diagram)

    # Parse XML and upsert the derived rows (EA links on surviving rows are kept)
    parsed = parse_bpmn(body.bpmn_xml)
    extracted = parsed.elements
    rows = await sync_process_elements(db, pid, parsed)
    await sync_process_message_flows(db, pid, parsed)
    # A step whose XML process reference resolved to a card is a link the XML
    # itself made — mint its `calls` relation now, as the element table would.
    await sync_element_relations(
        db,
        pid,
        {"business_process_id": {r.business_process_id for r in rows if r.business_process_id}},
    )

    # Publish event — skipped in dry-run mode since nothing is persisted.
    if not body.dry_run:
        await event_bus.publish(
            "process_diagram.saved",
            {
                "process_name": process.name,
                "version": new_version,
                "element_count": len(extracted),
            },
            db=db,
            card_id=pid,
            user_id=current_user.id,
        )

    # Capture identifiers before potential rollback — these are stable
    # within the savepoint and surfacing them in the response gives the
    # MCP client direct evidence that the row was created vs. inferring
    # from version/element_count.
    diagram_id = str(diagram.id)
    bpmn_xml_bytes = len(body.bpmn_xml)
    flow_nodes_extracted = len(extracted)
    if body.dry_run:
        assert dry_run_savepoint is not None
        await dry_run_savepoint.rollback()
    else:
        await db.commit()
    return {
        # Stable ProcessDiagram row id. Allows a GET round-trip to verify
        # the XML was stored intact.
        "diagram_id": diagram_id if not body.dry_run else None,
        "version": new_version,
        # `element_count` is the count of *flow nodes* (tasks, gateways,
        # events) extracted into the ProcessElement table for the EA
        # cross-reference UI. Sequence flows, lanes, BPMNDI elements and
        # pool/collaboration metadata are NOT in this count — they live
        # inside `bpmn_xml` and round-trip verbatim. Use
        # `bpmn_xml_bytes` below to confirm the full payload was stored.
        "element_count": flow_nodes_extracted,
        "flow_nodes_extracted": flow_nodes_extracted,
        "bpmn_xml_bytes": bpmn_xml_bytes,
        "dry_run": body.dry_run,
    }


@router.delete("/processes/{process_id}/diagram")
async def delete_diagram(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete all diagram versions and extracted elements for a process."""
    await PermissionService.require_permission(db, current_user, "bpm.edit")

    pid = uuid.UUID(process_id)
    process = await _get_process_or_404(db, pid, current_user)

    # Delete all extracted elements and message flows
    elements = await db.execute(select(ProcessElement).where(ProcessElement.process_id == pid))
    for elem in elements.scalars().all():
        await db.delete(elem)
    await db.execute(delete(ProcessMessageFlow).where(ProcessMessageFlow.process_id == pid))

    # Delete all diagram versions
    diagrams = await db.execute(select(ProcessDiagram).where(ProcessDiagram.process_id == pid))
    for diag in diagrams.scalars().all():
        await db.delete(diag)

    await event_bus.publish(
        "process_diagram.deleted",
        {"process_name": process.name},
        db=db,
        card_id=pid,
        user_id=current_user.id,
    )

    await db.commit()
    return {"ok": True}


@router.get("/processes/{process_id}/diagram/versions")
async def list_diagram_versions(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessDiagram)
        .where(ProcessDiagram.process_id == pid)
        .order_by(ProcessDiagram.version.desc())
    )
    return [
        {
            "id": str(d.id),
            "version": d.version,
            "created_by": str(d.created_by) if d.created_by else None,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in result.scalars().all()
    ]


@router.get("/processes/{process_id}/diagram/export/bpmn")
async def export_bpmn(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessDiagram)
        .where(ProcessDiagram.process_id == pid)
        .order_by(ProcessDiagram.version.desc())
        .limit(1)
    )
    diagram = result.scalar_one_or_none()
    if not diagram:
        raise HTTPException(404, "No diagram found")
    from fastapi.responses import Response

    return Response(
        content=diagram.bpmn_xml,
        media_type="application/xml",
        headers={"Content-Disposition": f'attachment; filename="process-{process_id}.bpmn"'},
    )


@router.get("/processes/{process_id}/diagram/export/svg")
async def export_svg(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessDiagram)
        .where(ProcessDiagram.process_id == pid)
        .order_by(ProcessDiagram.version.desc())
        .limit(1)
    )
    diagram = result.scalar_one_or_none()
    if not diagram or not diagram.svg_thumbnail:
        raise HTTPException(404, "No SVG thumbnail available")
    from fastapi.responses import Response

    return Response(
        content=diagram.svg_thumbnail,
        media_type="image/svg+xml",
        headers={"Content-Disposition": f'attachment; filename="process-{process_id}.svg"'},
    )


@router.post("/processes/{process_id}/diagram/import")
async def import_bpmn(
    process_id: str,
    file: UploadFile,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, current_user, "bpm.edit")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, current_user)
    content = await file.read()
    bpmn_xml = content.decode("utf-8")
    # Validate it's parseable BPMN
    try:
        parse_bpmn_xml(bpmn_xml)
    except Exception:
        raise HTTPException(400, "Invalid BPMN 2.0 XML file")
    # Save via the same logic as PUT
    body = DiagramSave(bpmn_xml=bpmn_xml)
    return await save_diagram(process_id, body, db, current_user)


# ── Element endpoints ────────────────────────────────────────────────────


@router.get("/processes/{process_id}/elements")
async def list_elements(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessElement)
        .options(
            selectinload(ProcessElement.application),
            selectinload(ProcessElement.data_object),
            selectinload(ProcessElement.it_component),
            selectinload(ProcessElement.business_process),
            selectinload(ProcessElement.organizations),
        )
        .where(ProcessElement.process_id == pid)
        .order_by(ProcessElement.sequence_order)
    )
    elements = result.scalars().all()
    # A link to a card the reader may not see is shown as no link at all.
    read_scope = await CardReadScope.load(db, user)
    # A step inherits the organisations of its nearest linked pool or lane.
    # The container is chosen on the STORED links, then read-scope filtered:
    # filtering first would show a restricted reader the pool's organisations
    # for a lane that holds only one hidden from them.
    by_bpmn_id = {e.bpmn_element_id: e for e in elements}
    inherited = inherited_organizations(
        ((e.bpmn_element_id, e.element_type, e.lane_element_id) for e in elements),
        {e.bpmn_element_id: list(e.organizations) for e in elements},
        key=lambda o: o.id,
    )

    def _inherited(e: ProcessElement) -> list[dict]:
        found = inherited.get(e.bpmn_element_id)
        if found is None:
            return []
        source = by_bpmn_id[found.from_element_id]
        return [
            {
                "id": str(o.id),
                "name": o.name,
                "from_element_id": source.bpmn_element_id,
                "from_type": source.element_type,
                "from_name": source.name,
            }
            for o in found.organizations
            if read_scope.readable(o.id, o.type, mode="module")
        ]

    def _ref(card: Card | None) -> tuple[str | None, str | None]:
        if card is None or not read_scope.readable(card.id, card.type, mode="module"):
            return None, None
        return str(card.id), card.name

    def _row(e: ProcessElement) -> dict:
        app_id, app_name = _ref(e.application)
        do_id, do_name = _ref(e.data_object)
        itc_id, itc_name = _ref(e.it_component)
        bp_id, bp_name = _ref(e.business_process)
        return {
            "id": str(e.id),
            "process_id": str(e.process_id),
            "bpmn_element_id": e.bpmn_element_id,
            "element_type": e.element_type,
            "name": e.name,
            "documentation": e.documentation,
            "lane_name": e.lane_name,
            "lane_element_id": e.lane_element_id,
            "is_automated": e.is_automated,
            "sequence_order": e.sequence_order,
            "event_definition_type": e.event_definition_type,
            "definition_name": e.definition_name,
            "application_id": app_id,
            "application_name": app_name,
            "data_object_id": do_id,
            "data_object_name": do_name,
            "it_component_id": itc_id,
            "it_component_name": itc_name,
            "called_element": e.called_element if bp_id or not e.business_process else None,
            "business_process_id": bp_id,
            "business_process_name": bp_name,
            "organizations": [
                {"id": str(o.id), "name": o.name}
                for o in e.organizations
                if read_scope.readable(o.id, o.type, mode="module")
            ],
            "inherited_organizations": _inherited(e),
            "custom_fields": e.custom_fields,
        }

    return [_row(e) for e in elements]


@router.put("/processes/{process_id}/elements/{element_id}")
async def update_element(
    process_id: str,
    element_id: str,
    body: ElementUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, current_user, "bpm.edit")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, current_user)
    result = await db.execute(
        select(ProcessElement).where(
            ProcessElement.id == uuid.UUID(element_id),
            ProcessElement.process_id == pid,
        )
    )
    elem = result.scalar_one_or_none()
    if not elem:
        raise HTTPException(404, "Element not found")

    if is_lane_type(elem.element_type):
        # A pool or lane takes the Organization link alone.
        if any(
            getattr(body, key)
            for key in (
                "application_id",
                "data_object_id",
                "it_component_id",
                "business_process_id",
            )
        ):
            raise HTTPException(400, "A pool or lane can only be linked to Organizations")
        if body.custom_fields:
            raise HTTPException(400, "A pool or lane takes no custom fields")

    read_scope = await CardReadScope.load(db, current_user)

    async def _link(current: uuid.UUID | None, raw: str) -> uuid.UUID | None:
        """A new FK link from client input, honouring the read scope.

        Linking a card hidden from the caller is a 404 (it does not exist for
        them); a *clear* of a link they were never shown keeps it.
        """
        if raw:
            target = uuid.UUID(raw)
            if target not in await read_scope.readable_card_ids(db, {target}, mode="module"):
                raise HTTPException(404, "Card not found")
            return target
        if current is not None and current not in await read_scope.readable_card_ids(
            db, {current}, mode="module"
        ):
            return current
        return None

    if body.application_id is not None:
        elem.application_id = await _link(elem.application_id, body.application_id)
    if body.data_object_id is not None:
        elem.data_object_id = await _link(elem.data_object_id, body.data_object_id)
    if body.it_component_id is not None:
        elem.it_component_id = await _link(elem.it_component_id, body.it_component_id)
    if body.business_process_id is not None:
        try:
            wanted_bp = uuid.UUID(body.business_process_id) if body.business_process_id else None
        except ValueError:
            wanted_bp = None  # validate_process_link reports the malformed id
        if wanted_bp is not None and wanted_bp not in await read_scope.readable_card_ids(
            db, {wanted_bp}, mode="module"
        ):
            raise HTTPException(404, "Card not found")
        if not body.business_process_id and elem.business_process_id is not None:
            # A clear aimed at a link the caller was never shown keeps it.
            if elem.business_process_id not in await read_scope.readable_card_ids(
                db, {elem.business_process_id}, mode="module"
            ):
                body.business_process_id = str(elem.business_process_id)
        if body.business_process_id:
            if elem.element_type in ARTEFACT_TYPES:
                raise HTTPException(400, "A data artefact cannot link a process")
            elem.business_process_id = await validate_process_link(
                db, pid, body.business_process_id
            )
        else:
            elem.business_process_id = None
    if body.organization_ids is not None:
        # Full replacement of the step's M:N Organization links. Informative
        # only — unlike the FK links below, this never creates a card-to-card
        # relation (process ↔ Organization relations are managed on the card).
        org_ids = {uuid.UUID(o) for o in body.organization_ids if o}
        if org_ids - await read_scope.readable_card_ids(db, org_ids, mode="module"):
            raise HTTPException(404, "Organization card not found")
        # The client was only shown the readable links; keep the hidden ones.
        existing_orgs = await db.execute(
            select(Card.id, Card.type)
            .join(ProcessElementOrganization, ProcessElementOrganization.organization_id == Card.id)
            .where(ProcessElementOrganization.element_id == elem.id)
        )
        org_ids = read_scope.keep_hidden(dict(existing_orgs.all()), org_ids, mode="module")
        if org_ids:
            found = await db.execute(
                select(Card.id).where(
                    Card.id.in_(org_ids),
                    Card.type == "Organization",
                    Card.status == "ACTIVE",
                )
            )
            if {row[0] for row in found.all()} != org_ids:
                raise HTTPException(404, "Organization card not found")
        await db.execute(
            delete(ProcessElementOrganization).where(
                ProcessElementOrganization.element_id == elem.id
            )
        )
        for oid in org_ids:
            db.add(ProcessElementOrganization(element_id=elem.id, organization_id=oid))
    if body.custom_fields is not None:
        elem.custom_fields = body.custom_fields

    # Sync newly linked cards → relations table (additive only)
    await sync_element_relations(db, pid, element_link_ids([elem]))

    await db.commit()
    await db.refresh(elem)
    return {"id": str(elem.id), "status": "updated"}


# ── Message flow endpoints ───────────────────────────────────────────────


@router.get("/processes/{process_id}/message-flows")
async def list_message_flows(
    process_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The messages exchanged between the pools of the process's diagram."""
    await PermissionService.require_permission(db, user, "bpm.view")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, user)
    result = await db.execute(
        select(ProcessMessageFlow)
        .options(selectinload(ProcessMessageFlow.interface))
        .where(ProcessMessageFlow.process_id == pid)
        .order_by(ProcessMessageFlow.sequence_order)
    )
    read_scope = await CardReadScope.load(db, user)
    out = []
    for f in result.scalars().all():
        row = message_flow_to_dict(f)
        # An Interface hidden from the reader is shown as no link.
        if f.interface is not None and not read_scope.readable(
            f.interface.id, f.interface.type, mode="module"
        ):
            row["interface_id"] = None
            row["interface_name"] = None
        out.append(row)
    return out


@router.patch("/processes/{process_id}/message-flows/{flow_id}")
async def update_message_flow(
    process_id: str,
    flow_id: str,
    body: MessageFlowUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Link a message flow to the Interface card it realises (``null`` clears).

    Informative only — like a step's Organization links, no card-to-card
    relation is derived from it.
    """
    await PermissionService.require_permission(db, current_user, "bpm.edit")
    pid = uuid.UUID(process_id)
    await _get_process_or_404(db, pid, current_user)
    result = await db.execute(
        select(ProcessMessageFlow)
        .options(selectinload(ProcessMessageFlow.interface))
        .where(
            ProcessMessageFlow.id == uuid.UUID(flow_id),
            ProcessMessageFlow.process_id == pid,
        )
    )
    flow = result.scalar_one_or_none()
    if not flow:
        raise HTTPException(404, "Message flow not found")

    iface: Card | None = None
    if body.interface_id:
        iface_id = uuid.UUID(body.interface_id)
        found = await db.execute(
            select(Card).where(
                Card.id == iface_id,
                Card.type == "Interface",
                Card.status == "ACTIVE",
            )
        )
        iface = found.scalar_one_or_none()
        if not iface or not await is_card_readable(
            db, current_user, iface.id, mode="module", type_key=iface.type
        ):
            raise HTTPException(404, "Interface card not found")
        flow.interface_id = iface_id
    elif flow.interface_id is None or await is_card_readable(
        db, current_user, flow.interface_id, mode="module", type_key="Interface"
    ):
        flow.interface_id = None
    # else: a clear aimed at a link the caller was never shown keeps it, as an
    # element's links do (`update_element`). The response reads as unlinked,
    # exactly as the list shows a hidden Interface.

    await db.commit()
    # The `interface` relationship is `noload`, so the identity-mapped row
    # still carries the pre-PATCH value — answer from the card just validated.
    return {
        **message_flow_to_dict(flow),
        "interface_id": str(iface.id) if iface else None,
        "interface_name": iface.name if iface else None,
    }


# ── Template endpoints ───────────────────────────────────────────────────


@router.get("/templates")
async def list_templates(
    user: User = Depends(get_current_user),
):
    return TEMPLATES


@router.get("/templates/{template_key}")
async def get_template(
    template_key: str,
    user: User = Depends(get_current_user),
):
    tmpl = next((t for t in TEMPLATES if t["key"] == template_key), None)
    if not tmpl:
        raise HTTPException(404, "Template not found")

    # Return BPMN XML from bundled templates
    import pathlib

    # Use the validated key from the hardcoded TEMPLATES constant (not the
    # raw user input) so the path is never controlled by external data.
    safe_key = tmpl["key"]
    template_dir = pathlib.Path(__file__).resolve().parent.parent.parent.parent / "bpmn_templates"
    template_file = template_dir / f"{safe_key}.bpmn"
    if template_file.exists():
        bpmn_xml = template_file.read_text()
    else:
        # Fallback: return a minimal blank BPMN
        bpmn_xml = _blank_bpmn()

    return {**tmpl, "bpmn_xml": bpmn_xml}


def _blank_bpmn() -> str:
    return """<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
                  id="Definitions_1"
                  targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" name="Start" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_1" bpmnElement="StartEvent_1">
        <dc:Bounds x="180" y="160" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="186" y="203" width="24" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>"""
