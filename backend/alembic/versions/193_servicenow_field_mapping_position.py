"""Store the order of a ServiceNow mapping's field rows.

``servicenow_field_mappings.position``: the row's place in the list as it was
saved. The sync applies the rows in this order (when two target the same field,
the last one wins), and until now nothing recorded it.

Existing rows are numbered once per mapping. All rows of one save share their
``created_at``, so the tiebreak is ``ctid``, the row's place in the table: that
is the order an unordered read returns them in today, and the order they were
inserted in unless the table's free space was reused. The random ``id`` would
shuffle every mapping at the upgrade.
"""

from typing import Union

import sqlalchemy as sa

from alembic import op

revision: str = "193"
down_revision: Union[str, None] = "192"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

TABLE = "servicenow_field_mappings"


def _number_existing_rows() -> sa.Update:
    rows = sa.table(
        TABLE,
        sa.column("id"),
        sa.column("mapping_id"),
        sa.column("created_at"),
        sa.column("ctid"),
        sa.column("position", sa.Integer),
    )
    numbered = sa.select(
        rows.c.id,
        (
            sa.func.row_number().over(
                partition_by=rows.c.mapping_id, order_by=(rows.c.created_at, rows.c.ctid)
            )
            - 1
        ).label("position"),
    ).subquery("numbered")
    return sa.update(rows).where(rows.c.id == numbered.c.id).values(position=numbered.c.position)


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("position", sa.Integer(), nullable=False, server_default="0"))
    op.execute(_number_existing_rows())


def downgrade() -> None:
    op.drop_column(TABLE, "position")
