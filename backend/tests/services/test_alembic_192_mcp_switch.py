"""Migration 192 turns the MCP switch on where AI tools are connected and no
administrator ever set it, so the upgrade that makes the switch take effect
pauses nobody by surprise. A stored value always wins."""

from __future__ import annotations

import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models.app_settings import AppSettings
from app.models.mcp_session import McpSession
from tests.conftest import create_user

_MIG_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "192_mcp_switch_on_where_in_use.py"
)
_spec = importlib.util.spec_from_file_location("mig192", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()

DAY = timedelta(days=1)
#: (revoked, idle end, fixed end) as offsets from now; ``None`` is unset.
LIVE = (None, DAY, None)
LIVE_WITH_AN_END = (None, DAY, DAY)
REVOKED = (-DAY, DAY, DAY)
IDLE_TOO_LONG = (None, -DAY, DAY)
TOO_OLD = (None, DAY, -DAY)


async def _run(db, monkeypatch, *, connections, general="no row", step="upgrade") -> object:
    """Run the step over one settings row and these connections; what is stored after."""
    if general != "no row":
        db.add(AppSettings(id="default", general_settings=general))
    user = await create_user(db, email="ea@test.com")
    now = datetime.now(timezone.utc)
    for revoked, idle, end in connections:
        db.add(
            McpSession(
                user_id=user.id,
                client_name="Claude",
                scope="mcp:read",
                revoked_at=None if revoked is None else now + revoked,
                idle_expires_at=now + idle,
                expires_at=None if end is None else now + end,
            )
        )
    await db.flush()

    def run(session):
        monkeypatch.setattr(mig.op, "get_bind", session.connection)
        getattr(mig, step)()

    await db.run_sync(run)
    rows = (await db.execute(select(AppSettings.general_settings))).scalars().all()
    return rows[0] if rows else "no row"


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("192", "191")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


@pytest.mark.parametrize("live", [LIVE, LIVE_WITH_AN_END])
@pytest.mark.parametrize(
    ("before", "after"),
    [
        (None, {"mcp": {"enabled": True}}),
        ({}, {"mcp": {"enabled": True}}),
        ({"mcp": None}, {"mcp": {"enabled": True}}),
        (
            {"currency": "CHF", "mcp": {"note": "x"}},
            {"currency": "CHF", "mcp": {"note": "x", "enabled": True}},
        ),
    ],
)
async def test_never_set_and_in_use_is_turned_on(db, monkeypatch, before, after, live):
    assert await _run(db, monkeypatch, general=before, connections=[REVOKED, live]) == after


@pytest.mark.parametrize("ended", [[], [REVOKED, IDLE_TOO_LONG, TOO_OLD]])
async def test_never_set_and_not_in_use_is_left_alone(db, monkeypatch, ended):
    before = {"currency": "CHF"}
    assert await _run(db, monkeypatch, general=before, connections=ended) == {"currency": "CHF"}


@pytest.mark.parametrize("value", [True, False, None])
async def test_a_stored_value_wins(db, monkeypatch, value):
    general = {"mcp": {"enabled": value}}
    stored = await _run(db, monkeypatch, general=general, connections=[LIVE])
    assert stored == {"mcp": {"enabled": value}}


@pytest.mark.parametrize("general", [["x"], {"mcp": "on"}])
async def test_an_unreadable_value_is_left_alone(db, monkeypatch, general):
    assert await _run(db, monkeypatch, general=general, connections=[LIVE]) == general


async def test_no_settings_row_is_no_error(db, monkeypatch):
    assert await _run(db, monkeypatch, connections=[LIVE]) == "no row"


async def test_the_downgrade_changes_nothing(db, monkeypatch):
    general = {"mcp": {"enabled": True}}
    stored = await _run(db, monkeypatch, general=general, connections=[LIVE], step="downgrade")
    assert stored == {"mcp": {"enabled": True}}
