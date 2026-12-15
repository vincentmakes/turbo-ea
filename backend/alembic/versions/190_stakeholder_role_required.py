"""Add ``required`` to stakeholder role definitions (discussion #1527).

A card type can mark each of its stakeholder roles mandatory: while nobody
holds a required role on a card, the card's data-quality score is pinned to 0
and an approval policy with the required-fields rule refuses to approve it.
The requirement is independent of ``counts_for_quality`` and does not apply
while the role is archived.

The column is brand new and off for every existing role, so nothing changes
until an admin opts in, and no stored score moves: the scorer pins a score
only for a required role.

Revision ID: 190
Revises: 189
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "190"
down_revision: Union[str, None] = "189"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column(
        "stakeholder_role_definitions",
        sa.Column(
            "required",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade() -> None:
    op.drop_column("stakeholder_role_definitions", "required")
