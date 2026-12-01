"""The formula language's date functions: ``TODAY()``, ``DAYS_BETWEEN()`` and
the parts of a date, ``YEAR()`` / ``MONTH()`` / ``DAY()``, and the first and
last date of a list, ``EARLIEST()`` / ``LATEST()``.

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
    _DAY,
    _DAYS_BETWEEN,
    _EARLIEST,
    _LATEST,
    _MONTH,
    _TODAY,
    _YEAR,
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


class TestDateParts:
    def test_each_part_of_a_date(self):
        assert _YEAR("2026-12-04") == 2026
        assert _MONTH("2026-12-04") == 12
        assert _DAY("2026-12-04") == 4

    def test_the_parts_are_not_mixed_up(self):
        """A date whose three parts all differ, and where month and day could
        each pass for the other."""
        assert (_YEAR("2031-02-11"), _MONTH("2031-02-11"), _DAY("2031-02-11")) == (2031, 2, 11)

    def test_the_parts_are_whole_numbers(self):
        assert [type(f("2026-01-09")) for f in (_YEAR, _MONTH, _DAY)] == [int, int, int]
        assert _MONTH("2026-01-09") == 1  # not "01"
        assert _DAY("2026-01-09") == 9

    def test_an_iso_timestamp_counts_as_its_day(self):
        stamp = "2026-12-04T23:59:00+00:00"
        assert (_YEAR(stamp), _MONTH(stamp), _DAY(stamp)) == (2026, 12, 4)

    @pytest.mark.parametrize("fn", [_YEAR, _MONTH, _DAY])
    @pytest.mark.parametrize("value", [None, "", "soon", "2026-13-01", 20261204, 3.5, True, []])
    def test_a_blank_or_a_non_date_is_none(self, fn, value):
        assert fn(value) is None

    def test_they_are_offered_to_formulas(self):
        assert SAFE_FUNCTIONS["YEAR"] is _YEAR
        assert SAFE_FUNCTIONS["MONTH"] is _MONTH
        assert SAFE_FUNCTIONS["DAY"] is _DAY

    @pytest.mark.parametrize(
        ("end_date", "this_year"),
        [("2026-12-31", True), ("2026-01-01", True), ("2027-01-01", False), (None, False)],
    )
    def test_ends_this_year(self, today, end_date, this_year):
        """The manual's example; an empty date is simply not this year."""
        ctx = _ctx(endDate=end_date)
        assert _evaluate_formula("YEAR(data.endDate) == YEAR(TODAY())", ctx) is this_year

    @pytest.mark.parametrize(
        ("end_date", "quarter"),
        [("2026-01-15", 1), ("2026-03-31", 1), ("2026-04-01", 2), ("2026-12-04", 4), (None, None)],
    )
    def test_the_quarter_of_a_date(self, end_date, quarter):
        """The manual's example, guarded for an empty date."""
        formula = "IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)"
        assert _evaluate_formula(formula, _ctx(endDate=end_date)) == quarter

    def test_a_part_of_a_lifecycle_date(self):
        ctx = _ctx(lifecycle=_DotDict({"endOfLife": "2029-06-30"}))
        assert _evaluate_formula("YEAR(data.lifecycle.endOfLife)", ctx) == 2029
        assert _evaluate_formula("DAY(data.lifecycle.active)", ctx) is None


class TestEarliestAndLatest:
    """``MIN`` / ``MAX`` read numbers only, so a list of dates needs its own
    pair — the end-of-life dates of a card's components, say."""

    DATES = ["2030-06-30", "2027-01-15", "2029-12-31"]

    def test_the_first_and_the_last_date_of_a_list(self):
        assert _EARLIEST(self.DATES) == "2027-01-15"
        assert _LATEST(self.DATES) == "2030-06-30"

    def test_the_order_of_the_list_does_not_matter(self):
        assert _EARLIEST(list(reversed(self.DATES))) == "2027-01-15"
        assert _LATEST(sorted(self.DATES)) == "2030-06-30"

    def test_one_date_is_both(self):
        assert _EARLIEST(["2027-01-15"]) == "2027-01-15"
        assert _LATEST(["2027-01-15"]) == "2027-01-15"

    def test_dates_compare_as_dates_not_as_text(self):
        """As text "2027-01-15T…" sorts after "2027-01-15"; and a later day
        of an earlier month must not win."""
        mixed = ["2027-01-15T23:00:00+00:00", "2027-01-16", "2026-12-31"]
        assert _EARLIEST(mixed) == "2026-12-31"
        assert _LATEST(mixed) == "2027-01-16"

    def test_the_result_is_a_plain_date_even_from_a_timestamp(self):
        assert _EARLIEST(["2027-01-15T23:00:00+00:00"]) == "2027-01-15"
        assert _LATEST(["2027-01-15T23:00:00+00:00"]) == "2027-01-15"

    def test_blanks_and_non_dates_are_skipped(self):
        """What PLUCK returns for cards without that date, or with junk in it."""
        ragged = [None, "", "2029-12-31", "soon", 20270101, "2027-01-15", True, []]
        assert _EARLIEST(ragged) == "2027-01-15"
        assert _LATEST(ragged) == "2029-12-31"

    @pytest.mark.parametrize("fn", [_EARLIEST, _LATEST])
    @pytest.mark.parametrize("values", [[], [None, "", "soon"], None, "2027-01-15", 5, {"a": 1}])
    def test_no_date_at_all_is_none(self, fn, values):
        """An empty list, a list without a date, and anything that is not a
        list — a single date passed by mistake included."""
        assert fn(values) is None

    def test_a_tuple_is_a_list(self):
        assert _EARLIEST(("2029-12-31", "2027-01-15")) == "2027-01-15"
        assert _LATEST(("2029-12-31", "2027-01-15")) == "2029-12-31"

    def test_they_are_offered_to_formulas(self):
        assert SAFE_FUNCTIONS["EARLIEST"] is _EARLIEST
        assert SAFE_FUNCTIONS["LATEST"] is _LATEST

    def test_the_first_end_of_life_among_related_cards(self, today):
        """The manual's example, on the entries a formula sees."""
        components = [
            _DotDict({"name": "DB", "lifecycle": _DotDict({"endOfLife": "2027-03-01"})}),
            _DotDict({"name": "OS", "lifecycle": _DotDict({"endOfLife": "2026-12-11"})}),
            _DotDict({"name": "Cache", "lifecycle": _DotDict({})}),
        ]
        ctx = base_context_roots(relations=_DotDict({"relAppToITC": components}))
        first = 'EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))'
        assert _evaluate_formula(first, ctx) == "2026-12-11"
        assert _evaluate_formula(f"DAYS_BETWEEN(TODAY(), {first})", ctx) == 10
        # No component has the date: a blank, not an error.
        none = base_context_roots(relations=_DotDict({"relAppToITC": components[2:]}))
        assert _evaluate_formula(f"DAYS_BETWEEN(TODAY(), {first})", none) is None
