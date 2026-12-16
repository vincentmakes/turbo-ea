"""Version history for free-draw diagrams (discussion #1526).

The only writer of ``diagram_versions``. A version is the diagram's whole
stored ``data`` dict — every page of the DrawIO file plus its view, labels,
notation and thumbnail — recorded by ``PATCH /diagrams/{id}`` whenever the
canvas changes and by a restore. The newest ``MAX_DIAGRAM_VERSIONS`` per
diagram are kept.

Plain module-level functions on purpose (the mutation run skips decorated
ones). None of them commits or rolls back the session it is handed.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.diagram import Diagram
from app.models.diagram_version import DiagramVersion
from app.models.user import User
from app.services.drawio_refs import extract_card_refs

MAX_DIAGRAM_VERSIONS = 20

KIND_SAVE = "save"
KIND_RESTORE = "restore"
KIND_BASELINE = "baseline"

# A regex count, never an XML parser: the XML is user content and a parser
# that expands entities is a denial-of-service waiting to happen.
_MXFILE_RE = re.compile(r"<mxfile[\s>/]")
_DIAGRAM_RE = re.compile(r"<diagram[\s>/]")
_MODEL_RE = re.compile(r"<mxGraphModel[\s>/]")


def xml_of(data: dict | None) -> str:
    """The DrawIO XML a diagram ``data`` dict carries ("" when none)."""
    xml = (data or {}).get("xml")
    return xml if isinstance(xml, str) else ""


def page_count(xml: str | None) -> int:
    """How many pages a stored DrawIO document holds.

    An ``<mxfile>`` counts its ``<diagram>`` elements; a bare
    ``<mxGraphModel>`` is one page; anything else (empty included) is none.
    """
    if not xml:
        return 0
    if _MXFILE_RE.search(xml):
        return len(_DIAGRAM_RE.findall(xml))
    if _MODEL_RE.search(xml):
        return 1
    return 0


def _new_version(
    diagram_id: uuid.UUID,
    version_no: int,
    data: dict,
    *,
    kind: str,
    saved_by: uuid.UUID | None,
    restored_from: int | None = None,
    created_at: datetime | None = None,
) -> DiagramVersion:
    xml = xml_of(data)
    row = DiagramVersion(
        diagram_id=diagram_id,
        version_no=version_no,
        kind=kind,
        restored_from=restored_from,
        data=dict(data),
        page_count=page_count(xml),
        xml_chars=len(xml),
        saved_by=saved_by,
    )
    if created_at is not None:
        row.created_at = created_at
    return row


async def _lock_and_last_no(db: AsyncSession, diagram_id: uuid.UUID) -> int:
    """Lock the diagram row, then read its highest version number (0: none).

    The lock serialises two saves of one diagram: the second waits for the
    first to commit and then sees its number, instead of colliding on the
    unique constraint.
    """
    await db.execute(select(Diagram.id).where(Diagram.id == diagram_id).with_for_update())
    last = await db.scalar(
        select(func.max(DiagramVersion.version_no)).where(DiagramVersion.diagram_id == diagram_id)
    )
    return int(last or 0)


async def _newest_data(db: AsyncSession, diagram_id: uuid.UUID, last: int) -> dict | None:
    """The ``data`` of version ``last`` (``None`` when there is none): one row's
    canvas, read only to tell whether the outgoing state is already kept."""
    if last == 0:
        return None
    data: dict | None = await db.scalar(
        select(DiagramVersion.data).where(
            DiagramVersion.diagram_id == diagram_id,
            DiagramVersion.version_no == last,
        )
    )
    return data


async def _current_version_no(db: AsyncSession, diagram_id: uuid.UUID) -> int | None:
    """The number of the version the diagram holds now: its newest, when that
    version's ``data`` equals the stored ``data`` (compared in the database, so
    no canvas is loaded); ``None`` when the stored data moved since."""
    row = (
        await db.execute(
            select(DiagramVersion.version_no, DiagramVersion.data == Diagram.data)
            .join(Diagram, Diagram.id == DiagramVersion.diagram_id)
            .where(DiagramVersion.diagram_id == diagram_id)
            .order_by(DiagramVersion.version_no.desc())
            .limit(1)
        )
    ).first()
    if row is None or not row[1]:
        return None
    return int(row[0])


async def prune_versions(db: AsyncSession, diagram_id: uuid.UUID) -> int:
    """Delete every version but the newest ``MAX_DIAGRAM_VERSIONS``; return how
    many went."""
    cutoff = await db.scalar(
        select(DiagramVersion.version_no)
        .where(DiagramVersion.diagram_id == diagram_id)
        .order_by(DiagramVersion.version_no.desc())
        .offset(MAX_DIAGRAM_VERSIONS)
        .limit(1)
    )
    if cutoff is None:
        return 0
    result = await db.execute(
        delete(DiagramVersion).where(
            DiagramVersion.diagram_id == diagram_id,
            DiagramVersion.version_no <= cutoff,
        )
    )
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def record_version(
    db: AsyncSession,
    diagram: Diagram,
    *,
    user: User | None,
    kind: str,
    old_data: dict | None = None,
    restored_from: int | None = None,
    previous_updated_at: datetime | None = None,
) -> DiagramVersion:
    """Store ``diagram.data`` as the diagram's next version.

    When the outgoing canvas (``old_data``) held XML and no version holds it —
    the diagram has no version yet, or its stored ``data`` moved since the
    newest one (a view-only PATCH, a workspace import) — it is stored first as
    a ``baseline``, dated ``previous_updated_at`` (the diagram's last change
    before this one) and attributed to nobody. That protects every diagram
    drawn before version history existed, those created by MCP or the
    dependency-view export, and whatever a restore or a save replaces. Then
    the newest ``MAX_DIAGRAM_VERSIONS`` are kept.
    """
    last = await _lock_and_last_no(db, diagram.id)
    if xml_of(old_data) and await _newest_data(db, diagram.id, last) != old_data:
        last += 1
        db.add(
            _new_version(
                diagram.id,
                last,
                old_data or {},
                kind=KIND_BASELINE,
                saved_by=None,
                created_at=previous_updated_at,
            )
        )
    row = _new_version(
        diagram.id,
        last + 1,
        diagram.data or {},
        kind=kind,
        saved_by=user.id if user is not None else None,
        restored_from=restored_from,
    )
    db.add(row)
    await db.flush()
    await prune_versions(db, diagram.id)
    return row


async def list_versions(db: AsyncSession, diagram_id: uuid.UUID) -> list[dict]:
    """The diagram's versions, newest first, without their ``data``.

    Only the summary columns are selected: twenty rows of a large canvas are
    megabytes the list never shows. ``is_current`` marks the newest version
    only while it equals what the diagram holds.
    """
    current_no = await _current_version_no(db, diagram_id)
    rows = (
        await db.execute(
            select(
                DiagramVersion.id,
                DiagramVersion.version_no,
                DiagramVersion.kind,
                DiagramVersion.restored_from,
                DiagramVersion.created_at,
                DiagramVersion.saved_by,
                DiagramVersion.saved_via,
                DiagramVersion.page_count,
                DiagramVersion.xml_chars,
                User.display_name,
            )
            .outerjoin(User, User.id == DiagramVersion.saved_by)
            .where(DiagramVersion.diagram_id == diagram_id)
            .order_by(DiagramVersion.version_no.desc())
        )
    ).all()
    return [
        {
            "id": str(r.id),
            "version_no": r.version_no,
            "kind": r.kind,
            "restored_from": r.restored_from,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "saved_by": (
                {"id": str(r.saved_by), "display_name": r.display_name} if r.saved_by else None
            ),
            "saved_via": r.saved_via,
            "page_count": r.page_count,
            "xml_chars": r.xml_chars,
            "is_current": r.version_no == current_no,
        }
        for r in rows
    ]


async def get_version(
    db: AsyncSession, diagram_id: uuid.UUID, version_id: uuid.UUID
) -> DiagramVersion | None:
    """One version of this diagram, or ``None`` (a version of another diagram
    included)."""
    return await db.scalar(
        select(DiagramVersion).where(
            DiagramVersion.id == version_id,
            DiagramVersion.diagram_id == diagram_id,
        )
    )


async def is_current(db: AsyncSession, version: DiagramVersion) -> bool:
    """Whether ``version`` is its diagram's newest one and equals what the
    diagram holds now."""
    return await _current_version_no(db, version.diagram_id) == version.version_no


async def saver_name(db: AsyncSession, version: DiagramVersion) -> str | None:
    """The display name of whoever saved ``version`` (None: nobody / gone)."""
    if version.saved_by is None:
        return None
    return await db.scalar(select(User.display_name).where(User.id == version.saved_by))


async def restore_version(
    db: AsyncSession,
    diagram: Diagram,
    version: DiagramVersion,
    *,
    user: User | None,
    previous_updated_at: datetime | None = None,
) -> DiagramVersion:
    """Put ``version``'s canvas back on ``diagram`` and record it as a new
    version (``kind="restore"``), so the restore itself can be undone.

    Only ``data`` changes, with ``card_refs`` recomputed by the extractor
    ``update_diagram`` uses; the name, description, publishing state and the
    ``diagram_cards`` links are left alone.
    """
    old_data = diagram.data
    new_data = dict(version.data or {})
    new_data["card_refs"] = extract_card_refs(new_data)
    diagram.data = new_data
    return await record_version(
        db,
        diagram,
        user=user,
        kind=KIND_RESTORE,
        old_data=old_data,
        restored_from=version.version_no,
        previous_updated_at=previous_updated_at,
    )
