"""The rule that moves ``users.last_login`` while a session is used (#1537).

No database: ``touch_last_login`` only assigns to the user it is handed.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.session_activity import TOUCH_INTERVAL, is_due, touch_last_login

NOW = datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc)


def test_the_interval_is_five_minutes():
    assert TOUCH_INTERVAL == timedelta(minutes=5)


class TestIsDue:
    def test_never_set_is_due(self):
        assert is_due(None, NOW) is True

    def test_exactly_one_interval_old_is_due(self):
        assert is_due(NOW - TOUCH_INTERVAL, NOW) is True

    def test_one_microsecond_younger_is_not_due(self):
        assert is_due(NOW - TOUCH_INTERVAL + timedelta(microseconds=1), NOW) is False

    def test_just_now_is_not_due(self):
        assert is_due(NOW, NOW) is False

    def test_a_value_in_the_future_is_not_due(self):
        assert is_due(NOW + timedelta(hours=1), NOW) is False

    def test_days_old_is_due(self):
        assert is_due(NOW - timedelta(days=3), NOW) is True


class TestTouchLastLogin:
    async def test_a_stale_value_is_replaced_by_now(self):
        stale = datetime.now(timezone.utc) - timedelta(days=3)
        user = SimpleNamespace(last_login=stale)
        before = datetime.now(timezone.utc)

        assert await touch_last_login(None, user, {"sub": "u"}) is True

        after = datetime.now(timezone.utc)
        assert before <= user.last_login <= after
        assert user.last_login.tzinfo is not None

    async def test_never_set_is_set(self):
        user = SimpleNamespace(last_login=None)
        before = datetime.now(timezone.utc)

        assert await touch_last_login(None, user, {"sub": "u"}) is True

        assert user.last_login is not None
        assert user.last_login >= before

    async def test_a_fresh_value_is_left_alone(self):
        fresh = datetime.now(timezone.utc) - timedelta(minutes=1)
        user = SimpleNamespace(last_login=fresh)

        assert await touch_last_login(None, user, {"sub": "u"}) is False

        assert user.last_login == fresh

    async def test_an_mcp_connection_token_writes_nothing_even_when_due(self):
        stale = datetime.now(timezone.utc) - timedelta(days=3)
        user = SimpleNamespace(last_login=stale)

        assert await touch_last_login(None, user, {"sub": "u", "msid": "s"}) is False

        assert user.last_login == stale

    async def test_an_mcp_connection_token_leaves_a_never_set_value_unset(self):
        user = SimpleNamespace(last_login=None)

        assert await touch_last_login(None, user, {"msid": "s"}) is False

        assert user.last_login is None

    async def test_the_session_is_neither_committed_nor_rolled_back(self):
        class _Session:
            def __init__(self) -> None:
                self.calls: list[str] = []

            async def commit(self) -> None:
                self.calls.append("commit")

            async def rollback(self) -> None:
                self.calls.append("rollback")

        db = _Session()
        user = SimpleNamespace(last_login=None)

        assert await touch_last_login(db, user, {}) is True

        assert db.calls == []
