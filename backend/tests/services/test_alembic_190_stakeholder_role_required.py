"""Migration 190 adds a stakeholder role's ``required`` flag (#1527) as the
model declares it: NOT NULL and off for every existing role. No DB: read off
the model and the migration module."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa

from app.models.stakeholder_role_definition import StakeholderRoleDefinition

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "190_stakeholder_role_required.py"
)
_spec = importlib.util.spec_from_file_location("mig190", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("190", "189")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def test_upgrade_adds_exactly_the_flag_not_null_and_off(monkeypatch):
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    monkeypatch.setattr(
        mig.op, "execute", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("no data"))
    )
    mig.upgrade()
    table = StakeholderRoleDefinition.__table__.name
    assert set(added) == {(table, "required")}
    column = added[(table, "required")]
    model = StakeholderRoleDefinition.__table__.columns["required"]
    assert isinstance(column.type, sa.Boolean) and isinstance(model.type, sa.Boolean)
    assert column.nullable is False and model.nullable is False
    assert str(column.server_default.arg.compile()) == "false"
    assert model.server_default.arg == "false"
    assert model.default.arg is False


def test_downgrade_drops_it(monkeypatch):
    dropped: list[tuple[str, str]] = []
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert dropped == [("stakeholder_role_definitions", "required")]
