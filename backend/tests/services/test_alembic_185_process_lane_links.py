"""Migration 185: pools and lanes as process element rows, ``lane_element_id``.

The column must match the model, the backfill plan (``plan_process``, pure) must
update the steps a process already holds and insert its pools and lanes, values
too long for their column are skipped, and one failing process must not stop
the others. No DB: the migration module is loaded off disk and its connection
faked.
"""

from __future__ import annotations

import importlib.util
from contextlib import contextmanager
from pathlib import Path

import sqlalchemy as sa

from app.models.process_element import ProcessElement
from app.services.bpmn_parser import parse_bpmn

_MIG_PATH = (
    Path(__file__).resolve().parents[2] / "alembic" / "versions" / "185_process_lane_links.py"
)
_spec = importlib.util.spec_from_file_location("mig185", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)

_NS = 'xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"'
XML = f"""<definitions {_NS}>
  <collaboration id="c"><participant id="Pool" name="Company" processRef="Pr" /></collaboration>
  <process id="Pr">
    <laneSet id="ls">
      <lane id="Lane_S" name="Sales"><flowNodeRef>t1</flowNodeRef>
        <flowNodeRef>sub</flowNodeRef></lane>
      <lane id="Lane_F" name="Finance"><flowNodeRef>t2</flowNodeRef></lane>
    </laneSet>
    <task id="t1" name="One" /><task id="t2" name="Two" />
    <subProcess id="sub"><task id="child" name="Child" /></subProcess>
  </process>
</definitions>"""


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("185", "184")


def test_the_column_matches_the_model(monkeypatch):
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(mig, "_columns", lambda table: set())
    monkeypatch.setattr(mig, "_backfill", lambda: None)
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    mig.upgrade()
    assert set(added) == {("process_elements", "lane_element_id")}
    column = added[("process_elements", "lane_element_id")]
    model = ProcessElement.__table__.columns["lane_element_id"]
    assert isinstance(column.type, sa.String) and isinstance(model.type, sa.String)
    assert column.type.length == model.type.length == 200
    assert column.nullable is True and model.nullable is True


def test_upgrade_is_idempotent_on_the_column(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(mig, "_columns", lambda table: {"lane_element_id"})
    monkeypatch.setattr(mig, "_backfill", lambda: calls.append("backfill"))
    monkeypatch.setattr(mig.op, "add_column", lambda *a: calls.append("add"))
    mig.upgrade()
    assert calls == ["backfill"]


def test_downgrade_deletes_lane_rows_then_drops_the_column(monkeypatch):
    done: list[object] = []
    monkeypatch.setattr(mig, "_columns", lambda table: {"lane_element_id"})
    monkeypatch.setattr(mig.op, "execute", lambda stmt: done.append(str(stmt)))
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: done.append((table, name)))
    mig.downgrade()
    assert done == [
        "DELETE FROM process_elements WHERE element_type IN ('lane', 'participant')",
        ("process_elements", "lane_element_id"),
    ]


class TestPlanProcess:
    def test_existing_steps_are_updated_and_lanes_inserted(self):
        plan = mig.plan_process(parse_bpmn(XML), {"t1", "t2", "sub", "child"})
        assert sorted(plan.updates) == [
            ("child", "Lane_S", "Sales"),
            ("sub", "Lane_S", "Sales"),
            ("t1", "Lane_S", "Sales"),
            ("t2", "Lane_F", "Finance"),
        ]
        assert [(r["bid"], r["etype"], r["name"], r["lane_el"]) for r in plan.inserts] == [
            ("Pool", "participant", "Company", None),
            ("Lane_S", "lane", "Sales", "Pool"),
            ("Lane_F", "lane", "Finance", "Pool"),
        ]
        parsed = parse_bpmn(XML)
        assert [r["seq"] for r in plan.inserts] == [r.sequence_order for r in parsed.lanes]

    def test_an_id_less_lane_keeps_its_steps_lane_name(self):
        """The backfill UPDATEs ``lane_name``: a lane without an id is not a
        row, but its steps must keep the Lane value they were published with."""
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="Pool" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="ls"><lane name="Sales"><flowNodeRef>T1</flowNodeRef></lane></laneSet>
            <task id="T1" />
          </process>
        </definitions>"""
        plan = mig.plan_process(parse_bpmn(xml), {"T1"})
        assert plan.updates == [("T1", "Pool", "Sales")]
        assert [r["bid"] for r in plan.inserts] == ["Pool"]

    def test_a_step_the_process_does_not_hold_is_left_alone(self):
        plan = mig.plan_process(parse_bpmn(XML), {"t1"})
        assert plan.updates == [("t1", "Lane_S", "Sales")]

    def test_a_lane_that_already_exists_is_not_inserted_twice(self):
        plan = mig.plan_process(parse_bpmn(XML), {"Pool", "Lane_S"})
        assert [r["bid"] for r in plan.inserts] == ["Lane_F"]

    def test_over_long_values_are_skipped(self):
        long_id, long_name = "L" * 201, "N" * 501
        xml = f"""<definitions {_NS}>
          <collaboration id="c">
            <participant id="Pool" name="{long_name}" processRef="Pr" />
          </collaboration>
          <process id="Pr">
            <laneSet id="ls">
              <lane id="{long_id}" name="Long id"><flowNodeRef>a</flowNodeRef></lane>
              <lane id="Ok" name="{"x" * 201}"><flowNodeRef>b</flowNodeRef></lane>
              <lane id="Fine" name="{"y" * 200}"><flowNodeRef>c</flowNodeRef></lane>
            </laneSet>
            <task id="a" /><task id="b" /><task id="c" />
          </process>
        </definitions>"""
        plan = mig.plan_process(parse_bpmn(xml), {"a", "b", "c"})
        # `a` would point at a 201-char id; `b` would carry a 201-char lane name.
        assert plan.updates == [("c", "Fine", "y" * 200)]
        # The 501-char pool name and the 201-char lane id are not inserted; a
        # 201-char lane name fits `name` (500) and is.
        assert [r["bid"] for r in plan.inserts] == ["Ok", "Fine"]

    def test_a_lane_whose_container_id_is_too_long_is_skipped(self):
        long_pool = "P" * 201
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="{long_pool}" processRef="Pr" /></collaboration>
          <process id="Pr"><laneSet id="ls"><lane id="L" /></laneSet></process>
        </definitions>"""
        assert mig.plan_process(parse_bpmn(xml), set()).inserts == []

    def test_boundaries_are_inclusive(self):
        assert mig._fits(None, 1)
        assert mig._fits("x" * 200, mig.MAX_ID)
        assert not mig._fits("x" * 201, mig.MAX_ID)
        assert (mig.MAX_ID, mig.MAX_LANE_NAME, mig.MAX_NAME) == (200, 200, 500)


class _Result:
    def __init__(self, rows=(), scalar=None):
        self._rows, self._scalar = list(rows), scalar

    def __iter__(self):
        return iter(self._rows)

    def scalar(self):
        return self._scalar


class _FakeConn:
    """Answers the backfill's queries from in-memory tables."""

    def __init__(self, *, published, diagrams, elements, fail_on=()):
        self.published, self.diagrams, self.elements = published, diagrams, elements
        self.fail_on = set(fail_on)
        self.writes: list[tuple[str, dict]] = []
        self.savepoints: list[str] = []

    @contextmanager
    def begin_nested(self):
        self.savepoints.append("open")
        mark = len(self.writes)
        try:
            yield
        except Exception:
            del self.writes[mark:]
            self.savepoints.append("rolled back")
            raise
        self.savepoints.append("released")

    def execute(self, stmt, params=None):
        sql = " ".join(str(stmt).split())
        params = params or {}
        if sql.startswith("SELECT DISTINCT process_id"):
            return _Result([(pid,) for pid in self.elements])
        if "FROM process_flow_versions" in sql:
            return _Result(scalar=self.published.get(params["pid"]))
        if "FROM process_diagrams" in sql:
            return _Result(scalar=self.diagrams.get(params["pid"]))
        if sql.startswith("SELECT bpmn_element_id"):
            return _Result([(bid,) for bid in self.elements[params["pid"]]])
        if params.get("pid") in self.fail_on and sql.startswith("INSERT"):
            raise RuntimeError("refused")
        self.writes.append((sql.split()[0], params))
        return _Result()


def test_backfill_reads_published_first_then_the_legacy_diagram(monkeypatch):
    conn = _FakeConn(
        published={"p1": XML},
        diagrams={"p1": "<not-xml", "p2": XML},
        elements={"p1": ["t1"], "p2": ["t2"], "p3": ["x"]},
    )
    monkeypatch.setattr(mig.op, "get_bind", lambda: conn)
    mig._backfill()
    updates = [(w[1]["pid"], w[1]["bid"]) for w in conn.writes if w[0] == "UPDATE"]
    assert updates == [("p1", "t1"), ("p2", "t2")]
    inserted = [(w[1]["pid"], w[1]["bid"]) for w in conn.writes if w[0] == "INSERT"]
    assert inserted == [(p, b) for p in ("p1", "p2") for b in ("Pool", "Lane_S", "Lane_F")]
    # p3 has no source: nothing written, its savepoint still closed cleanly.
    assert conn.savepoints.count("open") == 3


def test_one_failing_process_rolls_back_alone(monkeypatch):
    conn = _FakeConn(
        published={"bad": XML, "good": XML, "broken": "<unparseable"},
        diagrams={},
        elements={"bad": ["t1"], "broken": ["t1"], "good": ["t1"]},
        fail_on={"bad"},
    )
    monkeypatch.setattr(mig.op, "get_bind", lambda: conn)
    mig._backfill()
    assert {w[1]["pid"] for w in conn.writes} == {"good"}
    assert conn.savepoints.count("rolled back") == 2


def test_insert_writes_every_column_the_row_needs():
    conn = _FakeConn(published={}, diagrams={}, elements={})
    plan = mig.ProcessPlan(
        updates=[("t", "L", "Lane")],
        inserts=[{"bid": "L", "etype": "lane", "name": "Lane", "lane_el": "P", "seq": 4}],
    )
    mig._apply(conn, "pid", plan)
    assert conn.writes == [
        ("UPDATE", {"lane_el": "L", "lane": "Lane", "pid": "pid", "bid": "t"}),
        (
            "INSERT",
            {"pid": "pid", "bid": "L", "etype": "lane", "name": "Lane", "lane_el": "P", "seq": 4},
        ),
    ]
