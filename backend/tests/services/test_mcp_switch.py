"""``mcp_switch``: the one reading of the "Enable MCP" switch, and the answer
every paused request gets."""

from __future__ import annotations

import pytest

from app.models.app_settings import AppSettings
from app.services import mcp_switch
from tests.mcp_switch_helpers import switch_mcp


async def test_off_on_an_instance_with_no_settings_row(db):
    assert await db.get(AppSettings, "default") is None
    assert await mcp_switch.is_on(db) is False


@pytest.mark.parametrize(
    "general",
    [None, {}, {"sso": {"enabled": True}}, {"mcp": {}}, {"mcp": None}, {"mcp": ["enabled"]}],
)
async def test_off_when_it_was_never_set(db, general):
    db.add(AppSettings(id="default", general_settings=general))
    await db.flush()
    assert await mcp_switch.is_on(db) is False


@pytest.mark.parametrize(
    ("stored", "on"), [(True, True), (False, False), (None, False), ("false", False), (1, False)]
)
async def test_on_only_for_a_stored_true(db, stored, on):
    await switch_mcp(db, stored)
    assert await mcp_switch.is_on(db) is on


async def test_a_change_is_read_at_once(db):
    await switch_mcp(db, True)
    assert await mcp_switch.is_on(db) is True
    await switch_mcp(db, False)
    assert await mcp_switch.is_on(db) is False


async def test_nothing_is_raised_while_on(db):
    await switch_mcp(db, True)
    assert await mcp_switch.require_on(db) is None


async def test_the_refusal_while_off(db):
    with pytest.raises(mcp_switch.McpPausedError) as exc:
        await mcp_switch.require_on(db)
    assert exc.value.status_code == 503
    assert exc.value.detail == {
        "code": "mcp_paused",
        "message": (
            "MCP is switched off by an administrator. The connection is paused, "
            "not ended: it works again once MCP is switched on."
        ),
    }
    assert exc.value.headers == {"Retry-After": "60"}
