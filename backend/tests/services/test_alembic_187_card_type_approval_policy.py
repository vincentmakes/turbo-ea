"""Migration 187 adds a card type's approval requirements (#1494) as the model
declares them: the switch NOT NULL and off, the minimum nullable (no minimum)
for every existing type. No DB: read off the model and the migration module."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa

from app.models.card_type import CardType

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "187_card_type_approval_policy.py"
)
_spec = importlib.util.spec_from_file_location("mig187", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("187", "186")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def _added(monkeypatch) -> dict[tuple[str, str], sa.Column]:
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    mig.upgrade()
    return added


def test_upgrade_adds_exactly_the_two_columns(monkeypatch):
    added = _added(monkeypatch)
    table = CardType.__table__.name
    assert set(added) == {
        (table, "approval_requires_fields"),
        (table, "approval_min_data_quality"),
    }


def test_the_switch_is_not_null_and_off_for_existing_types(monkeypatch):
    column = _added(monkeypatch)[("card_types", "approval_requires_fields")]
    model = CardType.__table__.columns["approval_requires_fields"]
    assert isinstance(column.type, sa.Boolean) and isinstance(model.type, sa.Boolean)
    assert column.nullable is False and model.nullable is False
    assert str(column.server_default.arg.compile()) == "false"
    assert model.server_default.arg == "false"
    assert model.default.arg is False


def test_the_minimum_is_a_nullable_small_integer(monkeypatch):
    column = _added(monkeypatch)[("card_types", "approval_min_data_quality")]
    model = CardType.__table__.columns["approval_min_data_quality"]
    assert isinstance(column.type, sa.SmallInteger) and isinstance(model.type, sa.SmallInteger)
    assert column.nullable is True and model.nullable is True
    assert column.server_default is None and model.server_default is None


def test_downgrade_drops_both(monkeypatch):
    dropped: list[tuple[str, str]] = []
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert dropped == [
        ("card_types", "approval_min_data_quality"),
        ("card_types", "approval_requires_fields"),
    ]
