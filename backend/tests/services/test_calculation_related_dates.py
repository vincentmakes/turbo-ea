"""Lifecycle dates of the cards around a card, and of its relations, in a formula.

A formula always read its own card's dates (``data.lifecycle.endOfLife``). The
entries of ``relations.<key>``, ``children`` and ``parent`` carried the other
card's fields but not its lifecycle, and nothing carried the dates a relation
itself has — so "the first end of life among my IT components" could not be
written. These run the real context builder and the real evaluator.
"""

from __future__ import annotations

from datetime import date

import pytest

from app.models.calculation import Calculation
from app.services import calculation_engine as engine
from app.services import lifecycle
from app.services.calculation_engine import build_shared_context, run_calculations_for_card
from tests.conftest import (
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
)

DAY = date(2026, 12, 1)
FIRST_EOL = 'EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))'


@pytest.fixture
async def land(db, monkeypatch):
    # Both bindings: the engine reads its own for `TODAY()`, the relation-in-effect filter
    # reads `lifecycle`'s — freezing only the first let the real date pick the relations.
    monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
    monkeypatch.setattr(lifecycle, "_utc_today", lambda: DAY)
    await create_card_type(db, key="Application", label="Application", has_hierarchy=True)
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(
        db, key="relAppToITC", source_type_key="Application", target_type_key="ITComponent"
    )
    return db


async def _component(db, app, name, lifecycle, *, rel_lifecycle=None):
    itc = await create_card(db, card_type="ITComponent", name=name, lifecycle=lifecycle)
    await create_relation(
        db,
        type_key="relAppToITC",
        source_id=app.id,
        target_id=itc.id,
        lifecycle=rel_lifecycle or {},
    )
    return itc


def _calc(db, name, formula, target):
    db.add(
        Calculation(
            name=name,
            formula=formula,
            target_type_key="Application",
            target_field_key=target,
            is_active=True,
        )
    )


class TestRelatedCardDates:
    async def test_each_related_entry_carries_its_cards_lifecycle(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "DB", {"active": "2020-01-01", "endOfLife": "2027-03-01"})
        await _component(db, app, "Cache", {})
        shared = await build_shared_context(db, app)
        by_name = {e["name"]: e for e in shared["relations"]["relAppToITC"]}
        assert by_name["DB"]["lifecycle"] == {"active": "2020-01-01", "endOfLife": "2027-03-01"}
        # A card without dates: an empty object, so `.endOfLife` is a blank.
        assert by_name["Cache"]["lifecycle"] == {}
        assert by_name["Cache"].lifecycle.endOfLife is None

    async def test_the_first_end_of_life_among_the_components(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "DB", {"endOfLife": "2027-03-01"})
        await _component(db, app, "OS", {"endOfLife": "2026-12-11"})
        await _component(db, app, "Cache", {})
        _calc(db, "First EOL", FIRST_EOL, "firstEol")
        _calc(db, "Days to it", f"DAYS_BETWEEN(TODAY(), {FIRST_EOL})", "daysToFirstEol")
        _calc(db, "Last EOL", FIRST_EOL.replace("EARLIEST", "LATEST"), "lastEol")
        await db.flush()

        results = await run_calculations_for_card(db, app)

        assert [r["error"] for r in results] == [None, None, None]
        assert app.attributes["firstEol"] == "2026-12-11"
        assert app.attributes["daysToFirstEol"] == 10
        assert app.attributes["lastEol"] == "2027-03-01"

    async def test_no_component_with_that_date_leaves_the_field_empty(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "Cache", {})
        _calc(db, "Days to it", f"DAYS_BETWEEN(TODAY(), {FIRST_EOL})", "daysToFirstEol")
        await db.flush()
        results = await run_calculations_for_card(db, app)
        assert [r["success"] for r in results] == [True]
        assert "daysToFirstEol" not in app.attributes

    async def test_an_archived_component_is_not_counted(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "DB", {"endOfLife": "2027-03-01"})
        gone = await create_card(
            db,
            card_type="ITComponent",
            name="Gone",
            status="ARCHIVED",
            lifecycle={"endOfLife": "2021-01-01"},
        )
        await create_relation(db, type_key="relAppToITC", source_id=app.id, target_id=gone.id)
        _calc(db, "First EOL", FIRST_EOL, "firstEol")
        await db.flush()
        await run_calculations_for_card(db, app)
        assert app.attributes["firstEol"] == "2027-03-01"


class TestChildAndParentDates:
    async def test_children_and_the_parent_carry_their_lifecycle(self, land):
        db = land
        parent = await create_card(
            db, card_type="Application", name="Suite", lifecycle={"endOfLife": "2031-01-01"}
        )
        app = await create_card(db, card_type="Application", name="CRM", parent_id=parent.id)
        await create_card(
            db,
            card_type="Application",
            name="Module A",
            parent_id=app.id,
            lifecycle={"active": "2024-05-01"},
        )
        await create_card(
            db,
            card_type="Application",
            name="Module B",
            parent_id=app.id,
            lifecycle={"active": "2023-02-01"},
        )
        _calc(db, "First module", 'EARLIEST(PLUCK(children, "lifecycle.active"))', "firstModule")
        _calc(
            db,
            "Days to the suite's end",
            "IF(parent, DAYS_BETWEEN(TODAY(), parent.lifecycle.endOfLife), None)",
            "daysToSuiteEnd",
        )
        await db.flush()
        results = await run_calculations_for_card(db, app)
        assert [r["error"] for r in results] == [None, None]
        assert app.attributes["firstModule"] == "2023-02-01"
        assert app.attributes["daysToSuiteEnd"] == (date(2031, 1, 1) - DAY).days

    async def test_a_parent_without_dates_has_an_empty_lifecycle(self, land):
        db = land
        parent = await create_card(db, card_type="Application", name="Suite")
        app = await create_card(db, card_type="Application", name="CRM", parent_id=parent.id)
        shared = await build_shared_context(db, app)
        assert shared["parent"]["lifecycle"] == {}
        assert shared["parent"].lifecycle.endOfLife is None


class TestRelationDates:
    async def test_a_relation_entry_carries_the_relations_own_dates(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(
            db,
            app,
            "DB",
            {"endOfLife": "2027-03-01"},
            rel_lifecycle={"active": "2025-01-01", "endOfLife": "2026-12-21"},
        )
        await _component(db, app, "Cache", {"endOfLife": "2030-01-01"})
        shared = await build_shared_context(db, app)
        by_name = {e["name"]: e for e in shared["relations"]["relAppToITC"]}
        # The relation's dates, apart from the related card's.
        assert by_name["DB"]["rel_lifecycle"] == {"active": "2025-01-01", "endOfLife": "2026-12-21"}
        assert by_name["DB"]["lifecycle"] == {"endOfLife": "2027-03-01"}
        assert by_name["Cache"]["rel_lifecycle"] == {}

    async def test_the_days_until_the_first_relation_ends(self, land):
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "DB", {}, rel_lifecycle={"endOfLife": "2026-12-21"})
        await _component(db, app, "OS", {}, rel_lifecycle={"endOfLife": "2027-06-30"})
        first_end = 'EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife"))'
        formula = f"DAYS_BETWEEN(TODAY(), {first_end})"
        _calc(db, "Days to first end", formula, "daysToFirstEnd")
        await db.flush()
        await run_calculations_for_card(db, app)
        assert app.attributes["daysToFirstEnd"] == 20

    async def test_a_relation_that_is_not_in_effect_is_not_listed(self, land):
        """``relations`` holds what counts today, so the dates read are those
        of current relations: one ended last year contributes nothing."""
        db = land
        app = await create_card(db, card_type="Application", name="CRM")
        await _component(db, app, "Old", {}, rel_lifecycle={"endOfLife": "2000-01-01"})
        await _component(db, app, "Now", {}, rel_lifecycle={"endOfLife": "2099-12-31"})
        shared = await build_shared_context(db, app)
        assert [e["name"] for e in shared["relations"]["relAppToITC"]] == ["Now"]
