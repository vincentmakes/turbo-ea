"""Migration 184 adds a calculation's nightly switch as the model declares it:
NOT NULL and off for every existing calculation. No DB: read off the model and
the migration module."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa

from app.models.calculation import Calculation

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "184_calculation_recalculate_daily.py"
)
_spec = importlib.util.spec_from_file_location("mig184", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("184", "183")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def test_the_column_is_not_null_and_off_for_existing_calculations(monkeypatch):
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    mig.upgrade()
    assert set(added) == {(Calculation.__table__.name, "recalculate_daily")}

    column = added[("calculations", "recalculate_daily")]
    model = Calculation.__table__.columns["recalculate_daily"]
    assert isinstance(column.type, sa.Boolean) and isinstance(model.type, sa.Boolean)
    assert column.nullable is False and model.nullable is False
    # Existing rows take the server default; a new row the model's.
    assert str(column.server_default.arg.compile()) == "false"
    assert model.default.arg is False


def test_downgrade_drops_it(monkeypatch):
    dropped: list[tuple[str, str]] = []
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert dropped == [("calculations", "recalculate_daily")]
