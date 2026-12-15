"""The diagram version service (``app/services/diagram_versions.py``)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import event as sa_event
from sqlalchemy import select

from app.models.diagram_version import DiagramVersion
from app.services import diagram_versions as dv
from tests.conftest import create_diagram, create_role, create_user


def _xml(n: int) -> str:
    return f'<mxGraphModel><root><mxCell id="v" value="{n}"/></root></mxGraphModel>'


# ── page_count (pure) ──────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("xml", "pages"),
    [
        (None, 0),
        ("", 0),
        ("not drawio at all", 0),
        ("<mxGraphModel/>", 1),
        ("<mxGraphModel><root/></mxGraphModel>", 1),
        ('<mxGraphModel dx="1"><root/></mxGraphModel>', 1),
        ("<mxfile></mxfile>", 0),
        ('<mxfile host="x"><diagram id="a">abc</diagram></mxfile>', 1),
        (
            '<mxfile><diagram id="a"><mxGraphModel/></diagram>'
            '<diagram name="b"><mxGraphModel/></diagram><diagram>Zm9v</diagram></mxfile>',
            3,
        ),
        # Element names that merely start with the words are not pages.
        ("<mxGraphModelX/>", 0),
        ('<mxfile><diagramX id="a"/><diagram/></mxfile>', 1),
        ("<mxfile><diagrams/></mxfile>", 0),
    ],
)
def test_page_count(xml, pages):
    assert dv.page_count(xml) == pages


def test_xml_of():
    assert dv.xml_of(None) == ""
    assert dv.xml_of({}) == ""
    assert dv.xml_of({"xml": None}) == ""
    assert dv.xml_of({"xml": 5}) == ""
    assert dv.xml_of({"xml": "<x/>"}) == "<x/>"


def test_twenty_are_kept():
    assert dv.MAX_DIAGRAM_VERSIONS == 20


# ── record_version / prune (database) ──────────────────────────────────────────


@pytest.fixture
async def user(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    return await create_user(db, email="saver@test.com", role="admin")


async def _rows(db, diagram_id) -> list[DiagramVersion]:
    res = await db.execute(
        select(DiagramVersion)
        .where(DiagramVersion.diagram_id == diagram_id)
        .order_by(DiagramVersion.version_no)
    )
    return list(res.scalars().all())


async def _save(db, diagram, user, n: int, *, old: dict | None = None) -> DiagramVersion:
    diagram.data = {"xml": _xml(n)}
    return await dv.record_version(db, diagram, user=user, kind=dv.KIND_SAVE, old_data=old)


class TestRecordVersion:
    async def test_baseline_only_when_old_canvas_has_xml(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1, old={"xml": ""})
        await _save(db, d, user, 2, old=None)
        assert [(r.version_no, r.kind) for r in await _rows(db, d.id)] == [(1, "save"), (2, "save")]

    async def test_baseline_first_then_the_new_state(self, db, user):
        d = await create_diagram(db, data={})
        when = datetime(2021, 1, 2, 3, 4, tzinfo=UTC)
        d.data = {"xml": _xml(2), "notation": "archimate"}
        row = await dv.record_version(
            db,
            d,
            user=user,
            kind=dv.KIND_SAVE,
            old_data={"xml": _xml(1), "thumbnail": "t"},
            previous_updated_at=when,
        )
        baseline, save = await _rows(db, d.id)
        assert row is save
        assert (baseline.version_no, baseline.kind, baseline.saved_by) == (1, "baseline", None)
        assert baseline.data == {"xml": _xml(1), "thumbnail": "t"}
        assert baseline.created_at == when
        assert (baseline.page_count, baseline.xml_chars) == (1, len(_xml(1)))
        assert (save.version_no, save.kind, save.saved_by) == (2, "save", user.id)
        assert save.data == {"xml": _xml(2), "notation": "archimate"}
        assert save.restored_from is None

    async def test_no_second_baseline_once_versions_exist(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1, old={"xml": _xml(0)})
        await _save(db, d, user, 2, old={"xml": _xml(1)})
        kinds = [r.kind for r in await _rows(db, d.id)]
        assert kinds == ["baseline", "save", "save"]

    async def test_save_after_save_adds_exactly_one_version(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        await _save(db, d, user, 2, old={"xml": _xml(1)})
        assert [(r.version_no, r.kind) for r in await _rows(db, d.id)] == [(1, "save"), (2, "save")]

    async def test_an_outgoing_state_no_version_holds_is_kept_first(self, db, user):
        # A view-only PATCH (or a workspace import) changed the stored data
        # after version 1 without recording a version.
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        drifted = {"xml": _xml(1), "view": {"mode": "card_type"}}
        when = datetime(2022, 2, 3, 4, 5, tzinfo=UTC)
        d.data = {"xml": _xml(2)}
        row = await dv.record_version(
            db, d, user=user, kind=dv.KIND_SAVE, old_data=drifted, previous_updated_at=when
        )
        rows = await _rows(db, d.id)
        assert [(r.version_no, r.kind) for r in rows] == [(1, "save"), (2, "baseline"), (3, "save")]
        kept = rows[1]
        assert kept.data == drifted
        assert (kept.saved_by, kept.created_at) == (None, when)
        assert row is rows[2]
        assert row.data == {"xml": _xml(2)}

    async def test_an_outgoing_state_without_xml_is_not_kept(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        await _save(db, d, user, 2, old={"view": {"mode": "card_type"}})
        assert [r.kind for r in await _rows(db, d.id)] == ["save", "save"]

    async def test_the_version_data_is_a_copy(self, db, user):
        d = await create_diagram(db, data={})
        row = await _save(db, d, user, 1)
        d.data["xml"] = "changed"
        assert row.data == {"xml": _xml(1)}

    async def test_no_user_is_allowed(self, db):
        d = await create_diagram(db, data={})
        d.data = {"xml": _xml(1)}
        row = await dv.record_version(db, d, user=None, kind=dv.KIND_SAVE)
        assert row.saved_by is None

    async def test_the_diagram_row_is_locked_before_numbering(self, db, user):
        d = await create_diagram(db, data={})
        seen: list[str] = []
        bind = db.sync_session.get_bind()

        def _record(conn, cursor, statement, parameters, context, executemany):
            seen.append(statement)

        sa_event.listen(bind, "before_cursor_execute", _record)
        try:
            await _save(db, d, user, 1)
        finally:
            sa_event.remove(bind, "before_cursor_execute", _record)
        locks = [i for i, s in enumerate(seen) if "FOR UPDATE" in s and "diagrams" in s]
        numbering = [i for i, s in enumerate(seen) if "max(diagram_versions.version_no)" in s]
        assert locks and numbering
        assert locks[0] < numbering[0]

    @pytest.mark.parametrize(("saves", "kept_from"), [(19, 1), (20, 1), (21, 2), (23, 4)])
    async def test_prune_boundaries(self, db, user, saves, kept_from):
        d = await create_diagram(db, data={})
        for n in range(1, saves + 1):
            await _save(db, d, user, n)
        rows = await _rows(db, d.id)
        assert [r.version_no for r in rows] == list(range(kept_from, saves + 1))
        assert len(rows) == min(saves, 20)

    async def test_numbering_keeps_rising_after_pruning(self, db, user):
        d = await create_diagram(db, data={})
        for n in range(1, 23):
            await _save(db, d, user, n)
        row = await _save(db, d, user, 23)
        assert row.version_no == 23
        assert [r.version_no for r in await _rows(db, d.id)][0] == 4

    async def test_prune_reports_how_many_went(self, db, user):
        d = await create_diagram(db, data={})
        for n in range(1, 21):
            await _save(db, d, user, n)
        assert await dv.prune_versions(db, d.id) == 0
        # Two more rows past the cap, written directly.
        for n in (21, 22):
            db.add(DiagramVersion(diagram_id=d.id, version_no=n, kind="save", data={}))
        await db.flush()
        assert await dv.prune_versions(db, d.id) == 2
        assert [r.version_no for r in await _rows(db, d.id)] == list(range(3, 23))

    async def test_prune_leaves_other_diagrams_alone(self, db, user):
        d = await create_diagram(db, data={})
        other = await create_diagram(db, data={})
        await _save(db, other, user, 1)
        for n in range(1, 22):
            await _save(db, d, user, n)
        assert [r.version_no for r in await _rows(db, other.id)] == [1]


class TestReadAndRestore:
    async def test_list_is_newest_first_and_marks_the_current(self, db, user):
        d = await create_diagram(db, data={})
        for n in (1, 2, 3):
            await _save(db, d, user, n)
        listed = await dv.list_versions(db, d.id)
        assert [v["version_no"] for v in listed] == [3, 2, 1]
        assert [v["is_current"] for v in listed] == [True, False, False]
        assert listed[0]["saved_by"] == {"id": str(user.id), "display_name": "Test User"}
        assert "data" not in listed[0]

    async def test_no_version_is_current_when_the_stored_data_drifted(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        newest = await _save(db, d, user, 2)
        await db.flush()
        assert [v["is_current"] for v in await dv.list_versions(db, d.id)] == [True, False]
        assert await dv.is_current(db, newest) is True
        d.data = {"xml": _xml(2), "view": {"mode": "card_type"}}
        await db.flush()
        assert [v["is_current"] for v in await dv.list_versions(db, d.id)] == [False, False]
        assert await dv.is_current(db, newest) is False

    async def test_list_never_selects_the_data_column(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        seen: list[str] = []
        bind = db.sync_session.get_bind()

        def _record(conn, cursor, statement, parameters, context, executemany):
            seen.append(statement)

        sa_event.listen(bind, "before_cursor_execute", _record)
        try:
            await dv.list_versions(db, d.id)
        finally:
            sa_event.remove(bind, "before_cursor_execute", _record)
        # One statement compares the newest version's data with the diagram's
        # in the database (a boolean comes back, never a canvas); the list
        # itself selects only summary columns.
        assert len(seen) == 2
        compare, listing = seen
        assert "diagram_versions.data = diagrams.data" in compare
        assert "diagram_versions.data" not in compare.replace(
            "diagram_versions.data = diagrams.data", ""
        )
        assert "diagram_versions.data" not in listing

    async def test_get_version_is_scoped_to_its_diagram(self, db, user):
        d = await create_diagram(db, data={})
        other = await create_diagram(db, data={})
        row = await _save(db, d, user, 1)
        assert await dv.get_version(db, d.id, row.id) is row
        assert await dv.get_version(db, other.id, row.id) is None

    async def test_is_current_and_saver_name(self, db, user):
        d = await create_diagram(db, data={})
        first = await _save(db, d, user, 1)
        second = await _save(db, d, user, 2)
        await db.flush()
        assert await dv.is_current(db, second) is True
        # Not the newest, although it would hold the same data.
        d.data = dict(first.data)
        await db.flush()
        assert await dv.is_current(db, first) is False
        assert await dv.saver_name(db, first) == "Test User"
        first.saved_by = None
        assert await dv.saver_name(db, first) is None

    async def test_restore_sets_the_data_and_records_a_restore(self, db, user):
        d = await create_diagram(db, name="Keep", data={})
        await _save(db, d, user, 1)
        card_ref = "11111111-2222-3333-4444-555555555555"
        d.data = {"xml": f'<mxGraphModel><root><mxCell cardId="{card_ref}"/></root></mxGraphModel>'}
        await dv.record_version(db, d, user=user, kind=dv.KIND_SAVE)
        await _save(db, d, user, 3)
        target = (await _rows(db, d.id))[1]

        row = await dv.restore_version(db, d, target, user=user)
        assert d.data["xml"] == target.data["xml"]
        assert d.data["card_refs"] == [card_ref]
        assert d.name == "Keep"
        assert (row.version_no, row.kind, row.restored_from) == (4, "restore", 2)
        assert row.data == d.data
        # The version restored from is untouched.
        assert "card_refs" not in target.data

    async def test_restore_keeps_a_drifted_state_as_a_version_first(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        await _save(db, d, user, 2)
        drifted = {"xml": _xml(2), "view": {"mode": "card_type"}}
        d.data = dict(drifted)
        target = (await _rows(db, d.id))[0]
        when = datetime(2023, 3, 4, 5, 6, tzinfo=UTC)

        row = await dv.restore_version(db, d, target, user=user, previous_updated_at=when)
        rows = await _rows(db, d.id)
        assert [(r.version_no, r.kind, r.restored_from) for r in rows] == [
            (1, "save", None),
            (2, "save", None),
            (3, "baseline", None),
            (4, "restore", 1),
        ]
        assert rows[2].data == drifted
        assert (rows[2].saved_by, rows[2].created_at) == (None, when)
        assert row is rows[3]

    async def test_restore_of_an_unchanged_canvas_adds_only_the_restore(self, db, user):
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        await _save(db, d, user, 2)
        target = (await _rows(db, d.id))[0]
        await dv.restore_version(db, d, target, user=user)
        assert [r.kind for r in await _rows(db, d.id)] == ["save", "save", "restore"]


# ── two diagrams, two savers, and the statements themselves ───────────────────


def _capture(db):
    """Record every statement (and its parameters) the session sends."""
    seen: list[tuple[str, object]] = []
    bind = db.sync_session.get_bind()

    def _record(conn, cursor, statement, parameters, context, executemany):
        seen.append((statement, parameters))

    sa_event.listen(bind, "before_cursor_execute", _record)
    return seen, lambda: sa_event.remove(bind, "before_cursor_execute", _record)


class TestTwoDiagramsAreKeptApart:
    """Versions of different diagrams carry the same numbers; nothing that
    reads one diagram's versions may see another's."""

    async def test_another_diagrams_newest_data_is_not_this_ones(self, db, user):
        # The other diagram's version 1 holds exactly the canvas this one is
        # about to replace, and was written first.
        other = await create_diagram(db, data={})
        await _save(db, other, user, 7)
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        d.data = {"xml": _xml(2)}
        await dv.record_version(db, d, user=user, kind=dv.KIND_SAVE, old_data={"xml": _xml(7)})
        rows = await _rows(db, d.id)
        assert [(r.version_no, r.kind) for r in rows] == [(1, "save"), (2, "baseline"), (3, "save")]
        assert rows[1].data == {"xml": _xml(7)}

    async def test_this_diagrams_newest_data_is_found_among_others(self, db, user):
        # This diagram's version 1 holds the outgoing canvas; another diagram's
        # version 1, written after it, holds something else.
        d = await create_diagram(db, data={})
        await _save(db, d, user, 1)
        other = await create_diagram(db, data={})
        await _save(db, other, user, 9)
        d.data = {"xml": _xml(2)}
        await dv.record_version(db, d, user=user, kind=dv.KIND_SAVE, old_data={"xml": _xml(1)})
        assert [(r.version_no, r.kind) for r in await _rows(db, d.id)] == [
            (1, "save"),
            (2, "save"),
        ]

    async def test_current_and_list_read_only_their_own_diagram(self, db, user):
        a = await create_diagram(db, data={})
        b = await create_diagram(db, data={})
        a_newest = await _save(db, a, user, 1)
        b_newest = await _save(db, b, user, 1)
        b.data = {"xml": _xml(1), "view": {"mode": "card_type"}}  # b drifted
        await db.flush()
        assert await dv.is_current(db, a_newest) is True
        assert await dv.is_current(db, b_newest) is False
        a_list = await dv.list_versions(db, a.id)
        b_list = await dv.list_versions(db, b.id)
        assert [(v["id"], v["is_current"]) for v in a_list] == [(str(a_newest.id), True)]
        assert [(v["id"], v["is_current"]) for v in b_list] == [(str(b_newest.id), False)]


class TestListNamesTheSaver:
    async def test_each_version_names_its_own_saver_and_a_baseline_nobody(self, db, user):
        other = await create_user(
            db, email="second@test.com", role="admin", display_name="Second Saver"
        )
        d = await create_diagram(db, data={})
        d.data = {"xml": _xml(1)}
        await dv.record_version(
            db, d, user=user, kind=dv.KIND_SAVE, old_data={"xml": _xml(0)}
        )  # baseline (nobody) + save by ``user``
        await _save(db, d, other, 2, old={"xml": _xml(1)})
        listed = await dv.list_versions(db, d.id)
        assert [(v["version_no"], v["saved_by"]) for v in listed] == [
            (3, {"id": str(other.id), "display_name": "Second Saver"}),
            (2, {"id": str(user.id), "display_name": "Test User"}),
            (1, None),
        ]

    async def test_every_row_has_an_iso_created_at(self, db, user):
        d = await create_diagram(db, data={})
        when = datetime(2021, 6, 7, 8, 9, 10, tzinfo=UTC)
        d.data = {"xml": _xml(1)}
        await dv.record_version(
            db, d, user=user, kind=dv.KIND_SAVE, old_data={"xml": _xml(0)}, previous_updated_at=when
        )
        listed = await dv.list_versions(db, d.id)
        assert len(listed) == 2
        for v in listed:
            assert isinstance(v["created_at"], str)
            assert datetime.fromisoformat(v["created_at"]).tzinfo is not None
        assert datetime.fromisoformat(listed[1]["created_at"]) == when


class TestPruneCount:
    async def test_several_deleted_are_counted_exactly(self, db, user):
        d = await create_diagram(db, data={})
        for n in range(1, 26):
            db.add(DiagramVersion(diagram_id=d.id, version_no=n, kind="save", data={}))
        await db.flush()
        assert await dv.prune_versions(db, d.id) == 5
        assert await dv.prune_versions(db, d.id) == 0

    async def test_a_delete_that_matched_nothing_reports_zero(self):
        # A concurrent prune can remove the cutoff row between the read and the
        # delete: the delete then matches no row and nothing went.
        class _Result:
            rowcount = 0

        class _Session:
            async def scalar(self, stmt):
                return 3

            async def execute(self, stmt):
                return _Result()

        assert await dv.prune_versions(_Session(), uuid.uuid4()) == 0


class TestStatements:
    async def test_the_lock_targets_exactly_the_diagrams_own_row(self, db, user):
        d = await create_diagram(db, data={})
        await create_diagram(db, data={})
        seen, stop = _capture(db)
        try:
            await dv._lock_and_last_no(db, d.id)
        finally:
            stop()
        locks = [(s, p) for s, p in seen if "FOR UPDATE" in s]
        assert len(locks) == 1
        stmt, params = locks[0]
        flat = " ".join(stmt.split())
        assert flat.startswith("SELECT diagrams.id FROM diagrams WHERE diagrams.id = ")
        assert "!=" not in flat
        assert flat.endswith("FOR UPDATE")
        assert list(params) == [d.id]

    async def test_current_version_and_prune_read_one_row(self, db, user):
        d = await create_diagram(db, data={})
        for n in range(1, 22):
            db.add(DiagramVersion(diagram_id=d.id, version_no=n, kind="save", data={}))
        await db.flush()
        seen, stop = _capture(db)
        try:
            await dv._current_version_no(db, d.id)
            await dv.prune_versions(db, d.id)
        finally:
            stop()
        current, cutoff = seen[0], seen[1]
        assert "diagram_versions.data = diagrams.data" in current[0]
        assert "LIMIT" in current[0]
        assert list(current[1])[-1] == 1
        assert "OFFSET" in cutoff[0] and "LIMIT" in cutoff[0]
        assert list(cutoff[1])[1:] == [1, dv.MAX_DIAGRAM_VERSIONS]
