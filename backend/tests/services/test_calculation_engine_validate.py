"""validate_formula dummy-data seeding (requires a database for the CardType).

The validator builds dummy card data from fields_schema and dry-runs the
formula. It must seed realistic NON-ZERO numeric input: the old seeds (0 for
number/cost, "" for everything else including ext.* custom types) failed
legitimate formulas — `3 * data.rating` over an ext.* field evaluated
3 * "" → "" and blew up on the next arithmetic op, and any ratio over numeric
fields hit 0/(0*0) → ZeroDivisionError.
"""

from __future__ import annotations

from app.services.calculation_engine import validate_formula
from tests.conftest import create_card_type

FIELDS_SCHEMA = [
    {
        "section": "Autonomy",
        "fields": [
            {"key": "a1", "label": "Rating", "type": "ext.digital-autonomy.rating"},
            {"key": "mit", "label": "Mitigation", "type": "number"},
            {"key": "risk", "label": "Risk", "type": "number"},
            {"key": "imp", "label": "Impact", "type": "cost"},
            {"key": "flag", "label": "Flag", "type": "boolean"},
            {
                "key": "tier",
                "label": "Tier",
                "type": "single_select",
                "options": [{"key": "gold", "label": "Gold"}],
            },
        ],
    }
]


class TestValidateFormulaDummySeeding:
    async def test_arithmetic_over_ext_custom_field_validates(self, db):
        await create_card_type(db, key="Application", fields_schema=FIELDS_SCHEMA)
        result = await validate_formula("(3 * data.a1) / 7", "Application", db)
        assert result["valid"] is True, result

    async def test_division_over_numeric_fields_validates(self, db):
        await create_card_type(db, key="Application", fields_schema=FIELDS_SCHEMA)
        result = await validate_formula("data.mit / (data.risk * data.imp)", "Application", db)
        assert result["valid"] is True, result

    async def test_boolean_and_select_seeds_unchanged(self, db):
        await create_card_type(db, key="Application", fields_schema=FIELDS_SCHEMA)
        # boolean stays False; single_select stays the first option key.
        result = await validate_formula(
            'IF(data.flag, 1, IF(data.tier == "gold", 2, 3))', "Application", db
        )
        assert result["valid"] is True, result

    async def test_parent_and_hierarchy_level_validate(self, db):
        await create_card_type(db, key="Application", fields_schema=FIELDS_SCHEMA)
        # The dummy context supplies a populated parent + hierarchy_level, so a
        # formula referencing parent attributes and the level validates cleanly.
        result = await validate_formula(
            "IF(parent, parent.attributes.mit, data.mit) + hierarchy_level",
            "Application",
            db,
        )
        assert result["valid"] is True, result


DATE_SCHEMA = [
    {
        "section": "Contract",
        "fields": [
            {"key": "endDate", "label": "End date", "type": "date"},
            {"key": "daysLeft", "label": "Days left", "type": "number"},
        ],
    }
]
DAYS_LEFT = "DAYS_BETWEEN(TODAY(), data.endDate)"


class TestValidateDateFormulas:
    async def test_a_date_field_is_seeded_with_a_date(self, db):
        """Seeded with a number (as it was) the preview of a date formula was
        None; seeded with today it is a real result."""
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula(DAYS_LEFT, "Contract", db)
        assert result["valid"] is True, result
        assert result["preview_result"] == 0

    async def test_the_seed_is_the_day_today_returns(self, db, monkeypatch):
        from datetime import date

        from app.services import calculation_engine as engine

        monkeypatch.setattr(engine, "_utc_today", lambda: date(2026, 12, 1))
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula("data.endDate", "Contract", db)
        assert result["preview_result"] == "2026-12-01"

    async def test_arithmetic_on_a_date_field_is_refused(self, db):
        """It fails on every card at runtime (text plus a number), so it no
        longer validates either."""
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula("data.endDate + 1", "Contract", db)
        assert result["valid"] is False

    async def test_today_without_the_nightly_switch_warns(self, db):
        from app.services.calculation_lint import TODAY_WITHOUT_NIGHTLY

        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula(DAYS_LEFT, "Contract", db)
        assert result["warnings"] == [TODAY_WITHOUT_NIGHTLY]

    async def test_today_with_the_nightly_switch_does_not(self, db):
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula(DAYS_LEFT, "Contract", db, recalculate_daily=True)
        assert result["valid"] is True
        assert result["warnings"] == []

    async def test_the_warning_joins_the_formula_warnings(self, db):
        from app.services.calculation_lint import TODAY_WITHOUT_NIGHTLY

        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        formula = 'x = SUM(PLUCK(children, "cost"))\n' + DAYS_LEFT
        result = await validate_formula(formula, "Contract", db)
        assert len(result["warnings"]) == 2
        assert result["warnings"][1] == TODAY_WITHOUT_NIGHTLY
        assert '"attributes.cost"' in result["warnings"][0]


class TestValidateLifecycleFormulas:
    async def test_a_formula_over_the_cards_lifecycle_previews_a_result(self, db):
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula(
            "DAYS_BETWEEN(TODAY(), data.lifecycle.endOfLife)", "Contract", db
        )
        assert result["valid"] is True, result
        assert result["preview_result"] == 0

    async def test_arithmetic_on_a_lifecycle_date_is_refused(self, db):
        """It fails on every card that has the date, so it no longer validates."""
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula("data.lifecycle.endOfLife + 1", "Contract", db)
        assert result["valid"] is False

    async def test_a_formula_over_related_cards_dates_validates(self, db):
        """No related card in the sample: a blank preview, not an error."""
        await create_card_type(db, key="Contract", fields_schema=DATE_SCHEMA)
        result = await validate_formula(
            'DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(children, "lifecycle.endOfLife")))',
            "Contract",
            db,
        )
        assert result["valid"] is True, result
        assert result["preview_result"] is None
        assert result["warnings"] == [
            w for w in result["warnings"] if "TODAY()" in w
        ]  # only the nightly hint, no key-path warning
