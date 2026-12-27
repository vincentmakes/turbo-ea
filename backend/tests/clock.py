"""Pin the application's clock, so a test and the code it exercises agree on the day.

Nearly every "today" in the app is ``datetime.now(timezone.utc)`` read inline. A
test that works out its own "today" and compares it with one the app reads later
fails whenever midnight UTC falls between the two. ``pin_clock`` makes the named
modules read the moment the test chose instead.

Where a module already has a function for its day (``lifecycle._utc_today``,
``decision_standing._today_utc``, ``dashboard_kpi_service._today``), or the
function under test takes ``today=``, use that; this is for the modules that
offer neither. Only the modules passed are pinned: the token clock and the
database's own timestamps keep running.
"""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from types import ModuleType

import pytest


def pin_clock(monkeypatch: pytest.MonkeyPatch, day: date, *modules: ModuleType) -> None:
    """Make ``datetime.now()`` in each of ``modules`` answer noon UTC on ``day``."""
    moment = datetime.combine(day, time(12), tzinfo=timezone.utc)

    class _AnyDatetime(type):
        # The module's own ``isinstance(value, datetime)`` still has to accept
        # the ordinary datetimes it is handed.
        def __instancecheck__(cls, value: object) -> bool:
            return isinstance(value, datetime)

    class PinnedDatetime(datetime, metaclass=_AnyDatetime):
        @classmethod
        def now(cls, tz=None):
            return moment.astimezone(tz) if tz else moment.replace(tzinfo=None)

    for module in modules:
        monkeypatch.setattr(module, "datetime", PinnedDatetime)
