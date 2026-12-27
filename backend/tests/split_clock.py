"""A clock on which the machine's local date is not the UTC date.

``patch_clock(monkeypatch, module)`` replaces the ``datetime`` and ``date`` a
module looks up. It is 23:30 UTC on 10 March 2026 and the machine runs one hour
ahead, so it already reads 11 March locally: code that takes the local date
where it means UTC is off by exactly one day, at any hour the test runs.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from types import ModuleType

import pytest

UTC_NOW = datetime(2026, 3, 10, 23, 30, tzinfo=timezone.utc)
LOCAL_NOW = datetime(2026, 3, 11, 0, 30)


def split_datetime(utc_now: datetime, local_now: datetime) -> type[datetime]:
    """A ``datetime`` whose naive ``now()`` is ``local_now``."""

    class _SplitDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return local_now if tz is None else utc_now.astimezone(tz)

    return _SplitDatetime


class _LocalDate(date):
    @classmethod
    def today(cls):
        return LOCAL_NOW.date()


def patch_clock(monkeypatch: pytest.MonkeyPatch, *modules: ModuleType) -> None:
    for module in modules:
        for name, fake in (("datetime", split_datetime(UTC_NOW, LOCAL_NOW)), ("date", _LocalDate)):
            if hasattr(module, name):
                monkeypatch.setattr(module, name, fake)
