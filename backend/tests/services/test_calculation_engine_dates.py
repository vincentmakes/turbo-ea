"""The formula language's date functions: ``TODAY()`` and ``DAYS_BETWEEN()``.

Discussion 1468 asked for the days left until a date field. A date reaches a
formula as the text a date field stores (``YYYY-MM-DD``), so before these two
functions there was no way to subtract one from another, and no "today".
Neither raises: a blank or a non-date gives ``None``, like every other built-in.

No database: the evaluator and the functions are pure.
"""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from app.services import calculation_engine as engine
from app.services.calculation_engine import (
    _DAYS_BETWEEN,
    _TODAY,
    SAFE_FUNCTIONS,
    _DotDict,
    _evaluate_formula,
    base_context_roots,
)

DAY = date(2026, 12, 1)


@pytest.fixture
def today(monkeypatch):
    """Pin the engine's day."""
    monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
    return DAY


def _ctx(**data):
    return base_context_roots(data=_DotDict(data))


class TestToday:
    def test_is_the_day_as_a_date_field_stores_it(self, today):
        assert _TODAY() == "2026-12-01"

    def test_is_the_utc_day_not_the_hosts(self, monkeypatch):
        """UTC already says 1 October; the host's clock still says 30 September."""
        from app.services import lifecycle

        class _UtcOnlyClock(datetime):
            @classmethod
            def now(cls, tz=None):
                if tz is timezone.utc:
                    return datetime(2025, 10, 1, 0, 30, tzinfo=timezone.utc)
                return datetime(2025, 9, 30, 20, 30)

        monkeypatch.setattr(lifecycle, "datetime", _UtcOnlyClock)
        assert _TODAY() == "2025-10-01"

    def test_both_functions_are_offered_to_formulas(self):
        assert SAFE_FUNCTIONS["TODAY"] is _TODAY
        assert SAFE_FUNCTIONS["DAYS_BETWEEN"] is _DAYS_BETWEEN

    def test_a_formula_calls_it(self, today):
        assert _evaluate_formula("TODAY()", _ctx()) == "2026-12-01"

    @pytest.mark.parametrize(
        ("end_date", "overdue"),
        [("2026-11-30", True), ("2026-12-01", False), ("2026-12-02", False)],
    )
    def test_it_compares_with_a_date_field(self, today, end_date, overdue):
        assert _evaluate_formula("data.endDate < TODAY()", _ctx(endDate=end_date)) is overdue


class TestDaysBetween:
    def test_the_days_left_until_a_date_field(self, today):
        """The formula discussion 1468 asked for."""
        ctx = _ctx(endDate="2026-12-04")
        assert _evaluate_formula("DAYS_BETWEEN(TODAY(), data.endDate)", ctx) == 3

    def test_it_counts_from_the_first_date_to_the_second(self):
        assert _DAYS_BETWEEN("2026-12-01", "2026-12-04") == 3
        assert _DAYS_BETWEEN("2026-12-04", "2026-12-01") == -3

    def test_the_same_day_is_zero(self):
        result = _DAYS_BETWEEN("2026-12-01", "2026-12-01")
        assert result == 0
        assert result is not None

    def test_it_counts_calendar_days_across_months_and_years(self):
        assert _DAYS_BETWEEN("2025-12-31", "2026-01-01") == 1
        assert _DAYS_BETWEEN("2024-02-28", "2024-03-01") == 2  # a leap year
        assert _DAYS_BETWEEN("2026-01-01", "2027-01-01") == 365

    def test_the_result_is_a_whole_number(self):
        assert type(_DAYS_BETWEEN("2026-12-01", "2026-12-04")) is int

    def test_an_iso_timestamp_counts_as_its_day(self):
        """What an import or the API may have left in a date field."""
        assert _DAYS_BETWEEN("2026-12-01T23:59:00+00:00", "2026-12-04") == 3
        assert _DAYS_BETWEEN("2026-12-01", "2026-12-04T00:00:01") == 3

    @pytest.mark.parametrize("blank", [None, ""])
    def test_a_blank_on_either_side_is_none(self, blank):
        assert _DAYS_BETWEEN(blank, "2026-12-04") is None
        assert _DAYS_BETWEEN("2026-12-01", blank) is None

    @pytest.mark.parametrize("junk", ["soon", "2026-13-01", "01/12/2026", 20261204, 3.5, True, []])
    def test_anything_that_is_not_a_date_is_none(self, junk):
        assert _DAYS_BETWEEN("2026-12-01", junk) is None
        assert _DAYS_BETWEEN(junk, "2026-12-04") is None

    def test_an_empty_date_field_does_not_fail_the_formula(self, today):
        assert _evaluate_formula("DAYS_BETWEEN(TODAY(), data.endDate)", _ctx()) is None

    def test_a_lifecycle_date_is_a_date(self, today):
        ctx = _ctx(lifecycle=_DotDict({"endOfLife": "2026-12-31"}))
        formula = "DAYS_BETWEEN(TODAY(), data.lifecycle.endOfLife)"
        assert _evaluate_formula(formula, ctx) == 30
        # A phase with no date is a blank, not an error.
        assert _evaluate_formula("DAYS_BETWEEN(TODAY(), data.lifecycle.active)", ctx) is None

    def test_two_date_fields(self):
        ctx = _ctx(startDate="2026-05-18", endDate="2026-12-04")
        assert _evaluate_formula("DAYS_BETWEEN(data.startDate, data.endDate)", ctx) == 200

    def test_a_blank_result_counts_as_zero_when_blanks_do(self, today):
        formula = "DAYS_BETWEEN(TODAY(), data.endDate) + 1"
        assert _evaluate_formula(formula, _ctx(), blanks_as_zero=True) == 1
        with pytest.raises(TypeError):
            _evaluate_formula(formula, _ctx())
