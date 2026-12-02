"""Pools and lanes as process element rows; ``process_elements.lane_element_id``.

BPMN pools (``bpmn:Participant``) and lanes (``bpmn:Lane``) become rows of
``process_elements`` (``element_type`` ``participant`` / ``lane``) so an
Organization card can be linked to a swimlane through the existing
``process_element_organizations`` junction. The new parser-derived column
``lane_element_id`` holds the BPMN id of each row's direct container (a step's
lane, else its pool; a lane's parent lane, else its pool), which is what lets a
step inherit the organisations of the nearest linked container at read time.

Both are derived from the stored BPMN XML, so — following migration 149 — the
processes that already hold element rows are re-parsed with the *current*
parser: ``lane_element_id`` and ``lane_name`` (a sub-process child now reads
its sub-process's lane) are UPDATEd on the rows that exist, and the pool and
lane rows are INSERTed with no links. The source is the latest published flow
version, else the latest legacy diagram. A process whose elements were deleted
on purpose stays empty.

All migrations of an upgrade share one transaction, so each process's writes
run in their own savepoint: one unparseable diagram or one row the database
refuses rolls back that process alone. The plan for a process is computed in
full before anything is written (``plan_process``, pure, unit-tested), and a
value too long for its column is skipped rather than failing the process.

Revision ID: 185
Revises: 184
"""

# No ``from __future__ import annotations``: Alembic executes this module
# without registering it in ``sys.modules``, and ``@dataclass`` then cannot
# resolve string annotations.
from dataclasses import dataclass, field
from typing import Any, Union

import sqlalchemy as sa
from sqlalchemy.sql import text

from alembic import op

revision: str = "185"
down_revision: Union[str, None] = "184"
branch_labels: Union[str, None] = None
depends_on: Union[str, None] = None

#: Column widths on ``process_elements`` (``bpmn_element_id`` /
#: ``lane_element_id`` / ``lane_name`` are String(200), ``name`` String(500)).
MAX_ID = 200
MAX_LANE_NAME = 200
MAX_NAME = 500

LANE_TYPES = ("lane", "participant")


@dataclass
class ProcessPlan:
    """What the backfill writes for one process."""

    # (bpmn_element_id, lane_element_id, lane_name) for rows that exist.
    updates: list[tuple[str, str | None, str | None]] = field(default_factory=list)
    # One dict per pool / lane row to insert.
    inserts: list[dict[str, Any]] = field(default_factory=list)


def _fits(value: str | None, limit: int) -> bool:
    return value is None or len(value) <= limit


def plan_process(parsed: Any, existing: set[str]) -> ProcessPlan:
    """The writes for one process, from its parse and the ``bpmn_element_id``s
    it already holds. Pure: no database.

    A step that exists gets its ``lane_element_id`` and ``lane_name``; a pool or
    lane that does not exist yet is inserted with its container. A value too
    long for its column skips that one row.
    """
    plan = ProcessPlan()
    for element in parsed.elements:
        if element.bpmn_element_id not in existing:
            continue
        if not _fits(element.lane_element_id, MAX_ID) or not _fits(
            element.lane_name, MAX_LANE_NAME
        ):
            continue
        plan.updates.append((element.bpmn_element_id, element.lane_element_id, element.lane_name))
    for lane in parsed.lanes:
        if lane.bpmn_element_id in existing:
            continue
        if (
            not _fits(lane.bpmn_element_id, MAX_ID)
            or not _fits(lane.lane_element_id, MAX_ID)
            or not _fits(lane.name, MAX_NAME)
        ):
            continue
        plan.inserts.append(
            {
                "bid": lane.bpmn_element_id,
                "etype": lane.element_type,
                "name": lane.name,
                "lane_el": lane.lane_element_id,
                "seq": lane.sequence_order,
            }
        )
    return plan


def _columns(table: str) -> set[str]:
    from sqlalchemy import inspect as sa_inspect

    return {c["name"] for c in sa_inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if "lane_element_id" not in _columns("process_elements"):
        op.add_column(
            "process_elements",
            sa.Column("lane_element_id", sa.String(length=200), nullable=True),
        )
    _backfill()


def _source_xml(conn: Any, process_id: Any) -> str | None:
    source = conn.execute(
        text(
            """
            SELECT bpmn_xml FROM process_flow_versions
            WHERE process_id = :pid AND status = 'published'
            ORDER BY revision DESC
            LIMIT 1
            """
        ),
        {"pid": process_id},
    ).scalar()
    if source:
        return source
    return conn.execute(
        text(
            """
            SELECT bpmn_xml FROM process_diagrams
            WHERE process_id = :pid
            ORDER BY version DESC
            LIMIT 1
            """
        ),
        {"pid": process_id},
    ).scalar()


def _apply(conn: Any, process_id: Any, plan: ProcessPlan) -> None:
    for bid, lane_element_id, lane_name in plan.updates:
        conn.execute(
            text(
                """
                UPDATE process_elements
                SET lane_element_id = :lane_el, lane_name = :lane
                WHERE process_id = :pid AND bpmn_element_id = :bid
                """
            ),
            {"lane_el": lane_element_id, "lane": lane_name, "pid": process_id, "bid": bid},
        )
    for row in plan.inserts:
        conn.execute(
            text(
                """
                INSERT INTO process_elements
                    (id, created_at, updated_at, process_id, bpmn_element_id,
                     element_type, name, is_automated, sequence_order,
                     lane_element_id, custom_fields)
                VALUES
                    (gen_random_uuid(), now(), now(), :pid, :bid,
                     :etype, :name, false, :seq,
                     :lane_el, '{}'::jsonb)
                """
            ),
            {"pid": process_id, **row},
        )


def _backfill() -> None:
    # Imported lazily so the parser is only loaded when the migration runs.
    from app.services.bpmn_parser import parse_bpmn

    conn = op.get_bind()
    process_ids = [
        row[0] for row in conn.execute(text("SELECT DISTINCT process_id FROM process_elements"))
    ]
    for process_id in process_ids:
        try:
            with conn.begin_nested():
                source = _source_xml(conn, process_id)
                if not source:
                    continue
                parsed = parse_bpmn(source)
                existing = {
                    row[0]
                    for row in conn.execute(
                        text(
                            "SELECT bpmn_element_id FROM process_elements WHERE process_id = :pid"
                        ),
                        {"pid": process_id},
                    )
                }
                _apply(conn, process_id, plan_process(parsed, existing))
        except Exception:  # noqa: BLE001 - one bad diagram must not fail an upgrade
            continue


def downgrade() -> None:
    op.execute(text("DELETE FROM process_elements WHERE element_type IN ('lane', 'participant')"))
    if "lane_element_id" in _columns("process_elements"):
        op.drop_column("process_elements", "lane_element_id")
