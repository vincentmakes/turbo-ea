from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDMixin
from app.models.provenance import current_origin


class DiagramVersion(Base, UUIDMixin):
    """One saved state of a free-draw diagram (discussion #1526).

    Written only by ``app/services/diagram_versions.py`` — on every save that
    changes the canvas and on every restore — and never updated afterwards: a
    version is immutable, so there is no ``updated_at``. ``data`` is the
    diagram's whole stored ``data`` dict (every page, view, labels, notation,
    thumbnail). The newest ``MAX_DIAGRAM_VERSIONS`` per diagram are kept.

    Deliberately not part of workspace transfer: a bundle would grow by up to
    twenty copies of every diagram.
    """

    __tablename__ = "diagram_versions"
    __table_args__ = (
        UniqueConstraint("diagram_id", "version_no", name="uq_diagram_versions_diagram_no"),
    )

    diagram_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("diagrams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version_no: Mapped[int] = mapped_column(Integer, nullable=False)
    # "save", "restore" or "baseline" (the canvas as it was before the first
    # versioned save).
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    # The version_no a restore came from.
    restored_from: Mapped[int | None] = mapped_column(Integer, nullable=True)
    data: Mapped[dict] = mapped_column(JSONB, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    xml_chars: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    saved_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # The channel, from the same source as ``ProvenanceMixin.updated_via``.
    saved_via: Mapped[str | None] = mapped_column(String(20), default=current_origin)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
