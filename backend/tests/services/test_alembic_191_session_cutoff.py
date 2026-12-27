"""Migration 191 adds the session cut-off and the set-password link's expiry as
the model declares them (nullable, no default, so nobody is signed out) and gives
every set-password link still open at the upgrade one more week."""

from __future__ import annotations

import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path

import sqlalchemy as sa

from app.models.user import SETUP_LINK_TTL, User
from tests.conftest import create_user

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "191_session_cutoff_and_setup_link_expiry.py"
)
_spec = importlib.util.spec_from_file_location("mig191", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()
COLUMNS = {"sessions_valid_after", "password_setup_token_expires_at"}


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("191", "190")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def test_upgrade_adds_exactly_the_models_two_columns_then_stamps(monkeypatch):
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    ran: list[sa.Update] = []

    def execute(statement):
        assert len(added) == 2  # the column is there before it is filled
        ran.append(statement)

    monkeypatch.setattr(mig.op, "execute", execute)
    before = datetime.now(timezone.utc)
    mig.upgrade()
    after = datetime.now(timezone.utc)
    (statement,) = ran
    (stamp,) = statement.compile().params.values()
    assert before + timedelta(days=7) <= stamp <= after + timedelta(days=7)
    assert set(added) == {("users", name) for name in COLUMNS}
    for (_table, name), column in added.items():
        for declared in (column, User.__table__.columns[name]):
            assert isinstance(declared.type, sa.DateTime) and declared.type.timezone is True
            assert declared.nullable is True
            assert declared.server_default is None


def test_downgrade_drops_them(monkeypatch):
    dropped: list[tuple[str, str]] = []
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert sorted(dropped) == sorted(("users", name) for name in COLUMNS)


def test_the_lifetime_is_the_one_a_new_link_gets():
    assert mig.OPEN_LINK_TTL == timedelta(days=7) == SETUP_LINK_TTL


async def test_only_an_open_link_gets_a_stamp(db):
    invited = await create_user(db, email="invited@test.com")
    invited.password_setup_token = "link-1"
    invited.password_setup_token_expires_at = None  # as every row before 191
    plain = await create_user(db, email="plain@test.com")
    await db.flush()
    now = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)

    await db.execute(mig._stamp_open_links(now))

    await db.refresh(invited)
    await db.refresh(plain)
    assert invited.password_setup_token == "link-1"
    assert invited.password_setup_token_expires_at == datetime(
        2026, 5, 8, 9, 0, tzinfo=timezone.utc
    )
    assert plain.password_setup_token_expires_at is None
