from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class Calculation(Base, UUIDMixin, TimestampMixin):
    """Admin-defined formula that auto-populates a card attribute field."""

    __tablename__ = "calculations"

    name: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    target_type_key: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    target_field_key: Mapped[str] = mapped_column(String(200), nullable=False)
    formula: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    # Opt-in: treat an empty numeric field as 0 rather than raising. Safe only
    # because unknown field keys are rejected at save time, so a None can no
    # longer be a typo — see services/calculation_lint.py.
    blanks_as_zero: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Opt-in: re-run this calculation on every ACTIVE card of its type once a
    # day, for a formula whose result changes as time passes (TODAY()). See
    # services/calculation_daily_sweep.py.
    recalculate_daily: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    execution_order: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
