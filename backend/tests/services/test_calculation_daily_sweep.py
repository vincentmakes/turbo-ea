"""The nightly calculation run (``services/calculation_daily_sweep.py``).

A formula that reads the date — ``DAYS_BETWEEN(TODAY(), data.endDate)`` —
changes its result when the day turns, and nobody saves anything. A
calculation switched to "recalculate every night" is re-run once a day on
every ACTIVE card of its type; the calculations beside it that are not
switched on keep their stored values. Derived maintenance: no card event, no
move of ``updated_at``.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import select, update

from app.models.calculation import Calculation
from app.models.card import Card
from app.models.event import Event
from app.services import calculation_daily_sweep as nightly
from app.services import calculation_engine as engine
from app.services import relation_lifecycle_sweep as relation_sweep
from app.services.calculation_engine import run_calculations_for_card
from app.services.data_quality import calc_data_quality
from tests.conftest import create_budget_line, create_card, create_card_type
from tests.seams import session_factory_for

DAY = date(2026, 12, 1)
DAYS_LEFT = "DAYS_BETWEEN(TODAY(), data.endDate)"

FIELDS = [
    {
        "section": "Contract",
        "fields": [
            {"key": "endDate", "label": "End date", "type": "date", "weight": 1},
            {"key": "daysLeft", "label": "Days left", "type": "number", "weight": 1},
            {"key": "amount", "label": "Amount", "type": "number", "weight": 1},
            {"key": "doubled", "label": "Doubled", "type": "number", "weight": 1},
        ],
    }
]


def _calc(name, formula, target, *, nightly_on, card_type="Contract", active=True, order=0):
    return Calculation(
        name=name,
        formula=formula,
        target_type_key=card_type,
        target_field_key=target,
        is_active=active,
        recalculate_daily=nightly_on,
        execution_order=order,
    )


# ── when a run is owed (pure) ────────────────────────────────────────────────


class TestIsDue:
    def test_a_first_run_is_due(self):
        assert nightly.is_due(None, DAY) is True

    def test_due_the_day_after_the_last_run(self):
        assert nightly.is_due(DAY - timedelta(days=1), DAY) is True

    def test_due_after_a_long_outage(self):
        assert nightly.is_due(date(2020, 1, 1), DAY) is True

    def test_not_due_twice_the_same_day(self):
        assert nightly.is_due(DAY, DAY) is False

    def test_not_due_when_the_marker_is_ahead_of_the_clock(self):
        assert nightly.is_due(DAY + timedelta(days=1), DAY) is False


def test_the_slot_is_after_the_relation_sweeps():
    """00:15 UTC: the relation lifecycle sweep, whose result a formula may
    read, runs at 00:05."""
    from datetime import datetime, timezone

    assert nightly.RUN_MINUTE_UTC == 15
    now = datetime(2026, 6, 15, 13, 0, tzinfo=timezone.utc)
    wait = relation_sweep.seconds_until_next_run(now, minute=nightly.RUN_MINUTE_UTC)
    assert wait == 11 * 3600 + 15 * 60
    just_before = datetime(2026, 6, 15, 0, 10, tzinfo=timezone.utc)
    assert relation_sweep.seconds_until_next_run(just_before, minute=15) == 5 * 60
    # The relation sweep's own slot is unchanged.
    assert relation_sweep.seconds_until_next_run(just_before) == 86400 - 5 * 60


def test_the_two_jobs_keep_their_day_under_different_keys():
    assert nightly.MARKER_KEY == "calculationDailySweptThrough"
    assert nightly.MARKER_KEY != relation_sweep.MARKER_KEY


# ── the landscape ────────────────────────────────────────────────────────────


@pytest.fixture
async def land(db, monkeypatch):
    """Contracts counting the days to their end date with a nightly formula,
    beside a calculation that is not recalculated at night. Today is ``DAY``."""
    monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
    await create_card_type(db, key="Contract", label="Contract", fields_schema=FIELDS)
    db.add(_calc("Days left", DAYS_LEFT, "daysLeft", nightly_on=True))
    db.add(_calc("Doubled", "data.amount * 2", "doubled", nightly_on=False))
    await db.flush()
    return db


async def _contract(db, name, *, end="2026-12-04", days_left=99, **extra):
    """A contract whose stored values are stale: saved on an earlier day."""
    attributes = {"endDate": end, "daysLeft": days_left, "amount": 5, "doubled": 111} | extra
    return await create_card(db, card_type="Contract", name=name, attributes=attributes)


async def _stored(db, card) -> dict:
    return (await db.execute(select(Card.attributes).where(Card.id == card.id))).scalar_one()


# ── which cards ──────────────────────────────────────────────────────────────


class TestDailyCardIds:
    async def test_every_active_card_of_a_type_with_a_nightly_calculation(self, land):
        db = land
        first = await _contract(db, "first")
        second = await _contract(db, "second")
        assert await nightly.daily_card_ids(db) == sorted([first.id, second.id])

    async def test_an_archived_card_is_left_out(self, land):
        db = land
        await create_card(db, card_type="Contract", name="gone", status="ARCHIVED")
        kept = await _contract(db, "kept")
        assert await nightly.daily_card_ids(db) == [kept.id]

    async def test_a_type_without_a_nightly_calculation_is_left_out(self, land):
        db = land
        await create_card_type(db, key="Application", label="Application")
        db.add(_calc("Plain", "1", "one", nightly_on=False, card_type="Application"))
        await create_card(db, card_type="Application", name="app")
        assert await nightly.daily_card_ids(db) == []

    async def test_an_inactive_nightly_calculation_lists_nothing(self, db):
        await create_card_type(db, key="Contract", label="Contract", fields_schema=FIELDS)
        db.add(_calc("Off", DAYS_LEFT, "daysLeft", nightly_on=True, active=False))
        await _contract(db, "c")
        assert await nightly.daily_card_ids(db) == []

    async def test_an_active_calculation_that_is_not_nightly_lists_nothing(self, db):
        await create_card_type(db, key="Contract", label="Contract", fields_schema=FIELDS)
        db.add(_calc("On", DAYS_LEFT, "daysLeft", nightly_on=False, active=True))
        await _contract(db, "c")
        assert await nightly.daily_card_ids(db) == []

    async def test_the_deepest_cards_come_first(self, land):
        """Children before their parent, so a nightly roll-up settles in one
        run; within one depth, by id."""
        db = land
        root = await _contract(db, "root", hierarchyLevel=1)
        leaf = await _contract(db, "leaf", hierarchyLevel=3)
        middle = await _contract(db, "middle", hierarchyLevel=2)
        flat = await _contract(db, "flat")  # no level: sorts as a root
        odd = await _contract(db, "odd", hierarchyLevel="deep")  # not a number: likewise
        ids = await nightly.daily_card_ids(db)
        assert ids[:2] == [leaf.id, middle.id]
        assert ids[2:] == sorted([root.id, flat.id, odd.id])


# ── a whole run ──────────────────────────────────────────────────────────────


class TestRun:
    async def test_the_nightly_calculation_is_rerun_and_the_day_recorded(
        self, land, card_update_sql
    ):
        db = land
        card = await _contract(db, "c")
        card.data_quality = 55.5  # a stale score no canonical rescore produces
        await db.flush()
        events_before = (await db.execute(select(Event.id))).all()
        card_update_sql.clear()

        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 1

        await db.refresh(card)
        assert card.attributes["daysLeft"] == 3
        assert card.data_quality != 55.5
        assert card.data_quality == await calc_data_quality(db, card)
        # Derived maintenance: the work was real, and it neither moved
        # updated_at nor wrote a card event.
        assert card_update_sql.statements
        assert not card_update_sql.bumped()
        assert (await db.execute(select(Event.id))).all() == events_before
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == DAY

    async def test_a_calculation_that_is_not_nightly_keeps_its_stored_value(self, land):
        """The switch is per calculation: ``doubled`` (5 * 2 if it ran) is not
        touched, and only the nightly calculation records a run."""
        db = land
        card = await _contract(db, "c")
        await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY)
        await db.refresh(card)
        assert card.attributes["daysLeft"] == 3
        assert card.attributes["doubled"] == 111
        ran = {
            c.name: c.last_run_at is not None
            for c in (await db.execute(select(Calculation))).scalars()
        }
        assert ran == {"Days left": True, "Doubled": False}

    async def test_the_count_drops_when_the_day_turns(self, land, monkeypatch):
        db = land
        card = await _contract(db, "c")
        factory = session_factory_for(db)
        await nightly.run_calculation_daily_sweep(factory, today=DAY)
        assert (await _stored(db, card))["daysLeft"] == 3

        tomorrow = DAY + timedelta(days=1)
        monkeypatch.setattr(engine, "_utc_today", lambda: tomorrow)
        assert await nightly.run_calculation_daily_sweep(factory, today=tomorrow) == 1
        assert (await _stored(db, card))["daysLeft"] == 2
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == tomorrow

    async def test_a_second_run_the_same_day_does_nothing(self, land):
        db = land
        card = await _contract(db, "c")
        factory = session_factory_for(db)
        assert await nightly.run_calculation_daily_sweep(factory, today=DAY) == 1
        card.attributes = {**card.attributes, "daysLeft": 42}
        await db.flush()
        assert await nightly.run_calculation_daily_sweep(factory, today=DAY) == 0
        assert (await _stored(db, card))["daysLeft"] == 42

    async def test_a_run_that_is_not_owed_does_not_even_list_the_cards(self, land, monkeypatch):
        db = land
        await _contract(db, "c")
        await relation_sweep.write_marker(db, DAY, nightly.MARKER_KEY)
        listed: list[int] = []

        async def counting(session):
            listed.append(1)
            return []

        monkeypatch.setattr(nightly, "daily_card_ids", counting)
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 0
        assert listed == []
        # … and a run that is owed lists them once.
        await nightly.run_calculation_daily_sweep(
            session_factory_for(db), today=DAY + timedelta(days=1)
        )
        assert listed == [1]

    async def test_the_default_day_is_today(self, land, monkeypatch):
        """Without ``today`` the run records the UTC day: the sweep reads its
        own clock (the day after here), not the formula's (``DAY``)."""
        db = land
        tomorrow = DAY + timedelta(days=1)
        monkeypatch.setattr(nightly, "_utc_today", lambda: tomorrow)
        await _contract(db, "c")
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db)) == 1
        recorded = await relation_sweep.read_marker(db, nightly.MARKER_KEY)
        assert recorded == tomorrow

    async def test_nothing_to_do_still_records_the_day(self, db):
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 0
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == DAY

    async def test_the_relation_sweeps_day_is_left_alone(self, land):
        db = land
        earlier = DAY - timedelta(days=3)
        await relation_sweep.write_marker(db, earlier)
        await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY)
        assert await relation_sweep.read_marker(db) == earlier
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == DAY

    async def test_each_card_is_its_own_short_transaction(self, land, monkeypatch):
        db = land
        for i in range(3):
            await _contract(db, f"n{i}")
        commits: list[str] = []
        real_commit = db.commit

        async def counting_commit():
            commits.append("commit")
            await real_commit()

        monkeypatch.setattr(db, "commit", counting_commit)
        seen: list[tuple[int, bool]] = []
        real = nightly.recalculate_card

        async def spy(session, card_id, *, daily_only):
            seen.append((len(commits), daily_only))
            return await real(session, card_id, daily_only=daily_only)

        monkeypatch.setattr(nightly, "recalculate_card", spy)
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 3
        # The listing commits first, then one commit per card, then the day.
        assert seen == [(1, True), (2, True), (3, True)]
        assert len(commits) == 5

    async def test_a_failing_card_does_not_stop_the_others(self, land, monkeypatch, caplog):
        db = land
        bad = await _contract(db, "bad")
        good = await _contract(db, "good")
        real = nightly.recalculate_card

        async def flaky(session, card_id, *, daily_only):
            if card_id == bad.id:
                raise RuntimeError("down")
            return await real(session, card_id, daily_only=daily_only)

        monkeypatch.setattr(nightly, "recalculate_card", flaky)
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 1
        assert (await _stored(db, good))["daysLeft"] == 3
        assert f"Nightly calculation run could not recalculate card {bad.id}" in [
            r.getMessage() for r in caplog.records if r.name == nightly.logger.name
        ]

    async def test_a_failure_leaves_the_day_unrecorded(self, land, monkeypatch, caplog):
        db = land
        yesterday = DAY - timedelta(days=1)
        await relation_sweep.write_marker(db, yesterday, nightly.MARKER_KEY)
        card = await _contract(db, "a")
        await _contract(db, "b")
        calls: list[int] = []

        async def boom(session, card_id, *, daily_only):
            calls.append(1)
            raise RuntimeError("down")

        monkeypatch.setattr(nightly, "recalculate_card", boom)
        factory = session_factory_for(db)
        with caplog.at_level(logging.WARNING, logger=nightly.logger.name):
            assert await nightly.run_calculation_daily_sweep(factory, today=DAY) == 0
        assert len(calls) == 2  # both cards were tried
        assert [
            r.getMessage()
            for r in caplog.records
            if r.name == nightly.logger.name and r.levelno == logging.WARNING
        ] == [
            "Nightly calculation run: 2 of 2 card(s) failed; "
            "the run for 2026-12-01 will be repeated"
        ]
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == yesterday
        # The next run does the list again, and records the day once all succeed.
        monkeypatch.undo()
        monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
        assert await nightly.run_calculation_daily_sweep(factory, today=DAY) == 2
        assert (await _stored(db, card))["daysLeft"] == 3
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == DAY

    async def test_a_failed_card_rolls_back_its_own_work_only(self, land, monkeypatch):
        db = land
        card = await _contract(db, "half")
        from app.services import card_write_service

        real_rescore = card_write_service.recalculate_and_rescore

        async def half_then_fail(session, card, *, daily_only):
            await real_rescore(session, card, daily_only=daily_only)
            await session.flush()
            raise RuntimeError("after the write")

        monkeypatch.setattr(card_write_service, "recalculate_and_rescore", half_then_fail)
        await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY)
        await db.refresh(card)
        assert card.attributes["daysLeft"] == 99  # rolled back, not half-written
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) is None

    async def test_a_card_archived_after_the_listing_is_skipped(self, land, monkeypatch):
        db = land
        card = await _contract(db, "archived")
        other = await _contract(db, "other")
        real = nightly.daily_card_ids

        async def then_archive(session):
            ids = await real(session)
            await session.execute(update(Card).where(Card.id == card.id).values(status="ARCHIVED"))
            return ids

        monkeypatch.setattr(nightly, "daily_card_ids", then_archive)
        assert await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY) == 1
        assert (await _stored(db, card))["daysLeft"] == 99
        assert (await _stored(db, other))["daysLeft"] == 3
        # Skipping an archived card is not a failure.
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) == DAY

    async def test_an_edit_committed_after_the_listing_is_kept(self, land, monkeypatch):
        # The card is re-read under its lock: the whole `attributes` rewrite
        # starts from what is stored now, not from what was loaded earlier.
        db = land
        card = await _contract(db, "edited")
        real = nightly.daily_card_ids

        async def then_edit(session):
            ids = await real(session)
            # Behind the identity map's back, as another request would.
            await session.execute(
                update(Card)
                .where(Card.id == card.id)
                .values(attributes={"endDate": "2026-12-11", "daysLeft": 99, "note": "edited"})
                .execution_options(synchronize_session=False)
            )
            return ids

        monkeypatch.setattr(nightly, "daily_card_ids", then_edit)
        await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY)
        assert await _stored(db, card) == {
            "endDate": "2026-12-11",
            "daysLeft": 10,
            "note": "edited",
        }

    async def test_a_ppm_owned_field_is_not_overwritten(self, db, monkeypatch):
        # A nightly calculation targeting an Initiative's costBudget must not
        # overwrite the value PPM syncs from its budget lines.
        monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
        await create_card_type(db, key="Initiative", label="Initiative")
        for field in ("costBudget", "daysLeft"):
            db.add(_calc(field, DAYS_LEFT, field, nightly_on=True, card_type="Initiative"))
        init = await create_card(
            db,
            card_type="Initiative",
            name="init",
            attributes={"endDate": "2026-12-04", "costBudget": 5000, "daysLeft": 99},
        )
        await create_budget_line(db, initiative_id=init.id, amount=5000)
        await nightly.run_calculation_daily_sweep(session_factory_for(db), today=DAY)
        await db.refresh(init)
        assert init.attributes["daysLeft"] == 3  # the run did its work
        assert init.attributes["costBudget"] == 5000  # but left PPM's field alone

    async def test_the_default_factory_is_the_app_session(self, land, patched_async_session):
        """Called without a factory, it opens the app's own sessions."""
        db = land
        card = await _contract(db, "c")
        assert await nightly.run_calculation_daily_sweep(today=DAY) == 1
        assert (await _stored(db, card))["daysLeft"] == 3


# ── the pieces it shares with the write paths ────────────────────────────────


class TestDailyOnly:
    async def test_the_engine_runs_only_the_nightly_calculations(self, land):
        db = land
        card = await _contract(db, "c")
        results = await run_calculations_for_card(db, card, daily_only=True)
        assert [r["name"] for r in results] == ["Days left"]
        assert card.attributes["doubled"] == 111

    async def test_every_other_run_still_runs_them_all(self, land):
        """A save, a relation change, a manual run: nightly or not."""
        db = land
        card = await _contract(db, "c")
        results = await run_calculations_for_card(db, card)
        assert sorted(r["name"] for r in results) == ["Days left", "Doubled"]
        assert card.attributes["daysLeft"] == 3
        assert card.attributes["doubled"] == 10

    async def test_the_nightly_calculations_keep_their_execution_order(self, db, monkeypatch):
        monkeypatch.setattr(engine, "_utc_today", lambda: DAY)
        await create_card_type(db, key="Contract", label="Contract", fields_schema=FIELDS)
        db.add(_calc("Weeks", "data.daysLeft / 7", "weeksLeft", nightly_on=True, order=2))
        db.add(_calc("Days", DAYS_LEFT, "daysLeft", nightly_on=True, order=1))
        await db.flush()
        card = await _contract(db, "c", end="2026-12-15")
        results = await run_calculations_for_card(db, card, daily_only=True)
        assert [r["name"] for r in results] == ["Days", "Weeks"]
        assert card.attributes["weeksLeft"] == 2

    async def test_the_relation_sweep_still_runs_every_calculation(self, land):
        db = land
        card = await _contract(db, "c")
        assert await relation_sweep.recalculate_card(db, card.id) is True
        assert card.attributes["doubled"] == 10
        assert card.attributes["daysLeft"] == 3

    async def test_recalculate_card_daily_only_skips_archived_and_unknown_ids(self, land):
        db = land
        gone = await create_card(db, card_type="Contract", name="gone", status="ARCHIVED")
        assert await relation_sweep.recalculate_card(db, gone.id, daily_only=True) is False
        assert await relation_sweep.recalculate_card(db, uuid.uuid4(), daily_only=True) is False


class TestMarkerKeys:
    async def test_a_day_is_read_back_under_the_key_it_was_written(self, db):
        await relation_sweep.write_marker(db, DAY, "someJobSweptThrough")
        assert await relation_sweep.read_marker(db, "someJobSweptThrough") == DAY
        assert await relation_sweep.read_marker(db) is None
        assert await relation_sweep.read_marker(db, nightly.MARKER_KEY) is None

    async def test_the_default_key_is_the_relation_sweeps(self, db):
        await relation_sweep.write_marker(db, DAY)
        assert await relation_sweep.read_marker(db, relation_sweep.MARKER_KEY) == DAY
