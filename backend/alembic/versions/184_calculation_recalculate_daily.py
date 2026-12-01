"""Add ``calculations.recalculate_daily``.

Per-calculation opt-in: when set, the calculation is re-run once a day on every
ACTIVE card of its target type (``services/calculation_daily_sweep.py``), so a
formula whose result changes as time passes — ``DAYS_BETWEEN(TODAY(),
data.endDate)`` — does not freeze at the day each card was last saved.

Defaults to ``false``: an existing calculation keeps running only when its
card is saved, a relation changes or an admin runs it, exactly as before.

Revision ID: 184
Revises: 183
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "184"
down_revision: Union[str, None] = "183"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column(
        "calculations",
        sa.Column("recalculate_daily", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("calculations", "recalculate_daily")
