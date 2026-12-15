"""Version history for free-draw diagrams (discussion #1526).

One table, ``diagram_versions``: every save of a diagram that changes its
canvas, and every restore, is kept as an immutable row holding the diagram's
whole ``data`` dict (every page). The newest 20 per diagram are kept; the
service in ``app/services/diagram_versions.py`` is the only writer.

Nothing is backfilled: the first save of a diagram that already has a canvas
stores that canvas as a ``baseline`` version before the save itself.

Revision ID: 188
Revises: 187
"""

from typing import Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

from alembic import op

revision: str = "188"
down_revision: Union[str, None] = "187"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.create_table(
        "diagram_versions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "diagram_id",
            UUID(as_uuid=True),
            sa.ForeignKey("diagrams.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("restored_from", sa.Integer(), nullable=True),
        sa.Column("data", JSONB(), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("xml_chars", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "saved_by",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("saved_via", sa.String(20), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("diagram_id", "version_no", name="uq_diagram_versions_diagram_no"),
    )
    op.create_index("ix_diagram_versions_diagram_id", "diagram_versions", ["diagram_id"])


def downgrade() -> None:
    op.drop_index("ix_diagram_versions_diagram_id", table_name="diagram_versions")
    op.drop_table("diagram_versions")
