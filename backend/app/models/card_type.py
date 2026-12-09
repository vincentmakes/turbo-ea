from __future__ import annotations

from sqlalchemy import Boolean, Integer, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class CardType(Base, UUIDMixin, TimestampMixin):
    """Configurable metamodel: defines a card type with its field schema."""

    __tablename__ = "card_types"

    key: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str] = mapped_column(String(100), default="category")
    color: Mapped[str] = mapped_column(String(20), default="#1976d2")
    # A key of the ``card_type_categories`` registry (no FK — see that model).
    category: Mapped[str | None] = mapped_column(String(100))
    has_hierarchy: Mapped[bool] = mapped_column(Boolean, default=False)
    has_successors: Mapped[bool] = mapped_column(Boolean, default=False)
    # Whether editors may upload a per-card logo image (shown in place of this
    # type's icon, with the icon kept as a corner badge). Governs display and
    # upload only — never the serving endpoint, so switching it off hides logos
    # without destroying them.
    allow_card_logo: Mapped[bool] = mapped_column(Boolean, default=False)
    # The ArchiMate element this type is drawn as in an ArchiMate-notation
    # diagram (an id of ``services/archimate.ARCHIMATE_ELEMENTS``); NULL is
    # unmapped. A subtype may override it with its own ``archimate_element``
    # prop inside ``subtypes`` (absent = inherit). Migration 186.
    archimate_element: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # Approval requirements (discussion #1494), checked only at the moment a
    # card of this type is approved (``services/approval_gate.py``): every
    # visible required field filled, and a minimum data-quality score as
    # displayed (1-100, NULL = none). Both off by default. Never part of the
    # scoring signature, so editing them rescores nothing. Migration 187.
    approval_requires_fields: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    approval_min_data_quality: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    subtypes: Mapped[list | None] = mapped_column(
        JSONB, default=list
    )  # [{key, label, …, archimate_element?}]
    # Vocabulary for labelling a parent/child link on hierarchical types
    # (discussion #1100): [{key, label, color, translations}]. Empty means the
    # feature is invisible, which is why every pre-existing install is unchanged.
    hierarchy_labels: Mapped[list | None] = mapped_column(JSONB, default=list, server_default="[]")
    fields_schema: Mapped[list] = mapped_column(JSONB, default=list)
    stakeholder_roles: Mapped[list | None] = mapped_column(JSONB, default=list)  # [{key, label}]
    section_config: Mapped[dict | None] = mapped_column(
        JSONB, default=dict
    )  # {sectionKey: {defaultExpanded, hidden}}
    # Human-readable card ID config: {mode: "off"|"auto", prefix, start, padding}.
    # "auto" = system-generated {prefix}{number}. Empty dict means the feature is
    # off (mode defaults to "off").
    reference_config: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    # Per-role overrides of the four type-scoped inventory permissions:
    # {role_key: {"inventory.create": bool, ...}}. Only explicitly overridden
    # cells are stored — an absent key inherits the role's global grant. The
    # admin (wildcard) role can never appear here.
    role_permissions: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    built_in: Mapped[bool] = mapped_column(Boolean, default=True)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    translations: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
