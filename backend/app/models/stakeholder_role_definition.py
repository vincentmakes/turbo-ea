from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class StakeholderRoleDefinition(Base, UUIDMixin, TimestampMixin):
    """Per-card-type stakeholder role with granular permissions."""

    __tablename__ = "stakeholder_role_definitions"
    __table_args__ = (UniqueConstraint("card_type_key", "key", name="uq_srd_type_key"),)

    card_type_key: Mapped[str] = mapped_column(
        String(100),
        ForeignKey("card_types.key", ondelete="CASCADE"),
        nullable=False,
    )
    key: Mapped[str] = mapped_column(String(50), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    color: Mapped[str] = mapped_column(String(20), default="#757575")
    permissions: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    # Whether holding this role fills the card's "stakeholders" data-quality
    # slot. Off for purely passive roles (the built-in ``observer``), so
    # watching a card never inflates its completeness score.
    counts_for_quality: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    # Whether a card of the type must have somebody in this role (#1527): while
    # nobody holds it the card's data-quality score is pinned to 0, and an
    # approval policy with the required-fields rule refuses to approve it.
    # Independent of ``counts_for_quality``; an archived role's requirement
    # does not apply.
    required: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    archived_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    translations: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
