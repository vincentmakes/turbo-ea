from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class PpmTask(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "ppm_tasks"

    initiative_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("cards.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="todo")
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="medium")
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    tags: Mapped[list | None] = mapped_column(JSONB, default=list)
    wbs_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ppm_wbs.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # An optional link to the item in another tool (Jira, Planner, Azure
    # DevOps, ...): http(s) only, and a display name only with a URL
    # (services/ppm_external_ref.py). A link only, never synchronised.
    external_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    external_ref: Mapped[str | None] = mapped_column(String(200), nullable=True)
