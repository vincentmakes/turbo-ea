"""The migration that adds ``position`` to the ServiceNow field rows declares it
as the model does and numbers the existing rows once per mapping, in the order
an unordered read returned them in."""

from __future__ import annotations

import importlib.util
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import sqlalchemy as sa

from app.models.servicenow import SnowConnection, SnowFieldMapping, SnowMapping

_VERSIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"
# Found by name, not by number: the number may change before the release.
(_MIG_PATH,) = _VERSIONS.glob("*_servicenow_field_mapping_position.py")
_spec = importlib.util.spec_from_file_location("mig_snow_position", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)


def test_the_file_name_carries_the_revision_and_no_app_code_is_imported():
    assert _MIG_PATH.name.split("_")[0] == mig.revision
    assert "from app" not in _MIG_PATH.read_text()


def test_upgrade_adds_the_models_column_then_numbers_the_rows(monkeypatch):
    ran: list[tuple] = []
    monkeypatch.setattr(mig.op, "add_column", lambda table, col: ran.append((table, col)))
    monkeypatch.setattr(mig.op, "execute", lambda stmt: ran.append(("execute", stmt)))
    mig.upgrade()
    (table, column), (step, statement) = ran
    assert (table, column.name) == ("servicenow_field_mappings", "position")
    assert step == "execute" and isinstance(statement, sa.Update)
    for declared in (column, SnowFieldMapping.__table__.columns["position"]):
        assert isinstance(declared.type, sa.Integer)
        assert declared.nullable is False
        assert declared.server_default.arg == "0"


def test_downgrade_drops_it(monkeypatch):
    dropped: list[tuple[str, str]] = []
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert dropped == [("servicenow_field_mappings", "position")]


async def test_existing_rows_are_numbered_per_mapping(db):
    conn = SnowConnection(name="S", instance_url="https://acme.service-now.com")
    db.add(conn)
    await db.flush()
    mappings = [
        SnowMapping(connection_id=conn.id, card_type_key="Application", snow_table=table)
        for table in ("one", "two")
    ]
    db.add_all(mappings)
    await db.flush()
    stamp = datetime(2026, 1, 1, tzinfo=timezone.utc)
    # Interleaved over two mappings, with ids that sort against the insertion;
    # the last row of each is the oldest, so ``created_at`` decides before place.
    for n in range(8):
        db.add(
            SnowFieldMapping(
                id=uuid.UUID(int=100 - n),
                mapping_id=mappings[n % 2].id,
                turbo_field=f"f{n}",
                created_at=stamp - timedelta(days=1) if n >= 6 else stamp,
            )
        )
        await db.flush()
    ctid = sa.literal_column("ctid")
    placed = (await db.execute(sa.select(SnowFieldMapping).order_by(ctid))).scalars().all()
    expected = {
        m.id: [
            r.turbo_field
            for r in sorted((r for r in placed if r.mapping_id == m.id), key=lambda r: r.created_at)
        ]
        for m in mappings
    }
    assert [names[0] for names in expected.values()] == ["f6", "f7"]

    await db.execute(mig._number_existing_rows())

    for mapping_id, names in expected.items():
        rows = await db.execute(
            sa.select(SnowFieldMapping.position, SnowFieldMapping.turbo_field)
            .where(SnowFieldMapping.mapping_id == mapping_id)
            .order_by(SnowFieldMapping.position)
        )
        assert [tuple(r) for r in rows] == list(enumerate(names))
