"""Tests for ``process_map_service.total_app_cost``.

Cost fields carry no numeric check on write, so a linked Application can hold a
string (an Excel import, an integration, an older client). The Process House
sums those costs, and one such value used to turn ``GET
/reports/bpm/process-map`` into a 500.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace

import pytest

from app.models.process_element import ProcessElement
from app.services.process_map_service import (
    BpmPortalConfig,
    linked_app_payloads,
    load_flow_coverage,
    to_public_flow,
    total_app_cost,
)
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


def _app(**attributes) -> dict:
    return {"attributes": attributes}


class TestTotalAppCost:
    def test_sums_numbers_under_either_key(self):
        apps = [_app(costTotalAnnual=100), _app(totalAnnualCost=50.5), _app()]
        assert total_app_cost(apps) == 150.5

    def test_prefers_cost_total_annual(self):
        assert total_app_cost([_app(costTotalAnnual=10, totalAnnualCost=99)]) == 10

    def test_coerces_numeric_strings(self):
        apps = [_app(costTotalAnnual="1200"), _app(totalAnnualCost=" 300.5 ")]
        assert total_app_cost(apps) == 1500.5

    def test_skips_values_that_are_not_numbers(self):
        apps = [
            _app(costTotalAnnual="n/a"),
            _app(costTotalAnnual=["100"]),
            _app(costTotalAnnual={"amount": 100}),
            _app(costTotalAnnual=True),
            _app(costTotalAnnual=None),
            _app(costTotalAnnual=7),
        ]
        assert total_app_cost(apps) == 7

    def test_skips_non_finite_values(self):
        # float() reads these, but they are not JSON and not a cost.
        apps = [
            _app(costTotalAnnual="nan"),
            _app(costTotalAnnual="inf"),
            _app(costTotalAnnual=float("-inf")),
            _app(costTotalAnnual=float("nan")),
            _app(costTotalAnnual=3),
        ]
        assert total_app_cost(apps) == 3

    def test_keeps_integer_costs_integral(self):
        total = total_app_cost([_app(costTotalAnnual=100), _app(totalAnnualCost=50)])
        assert total == 150
        assert isinstance(total, int)

    def test_falls_back_to_the_other_key_when_the_first_is_not_a_number(self):
        assert total_app_cost([_app(costTotalAnnual="tbd", totalAnnualCost=40)]) == 40

    def test_zero_for_no_apps(self):
        assert total_app_cost([]) == 0


def _linked(**overrides) -> tuple[SimpleNamespace, SimpleNamespace]:
    """An application and its relation to a process, as ``proc_apps`` holds them."""
    card = {
        "id": uuid.uuid4(),
        "name": "CRM",
        "subtype": "saas",
        "attributes": {"costTotalAnnual": 100, "tier": "gold"},
        "lifecycle": {"active": "2024-01-01"},
    }
    app = SimpleNamespace(**{**card, **overrides})
    rel = SimpleNamespace(
        type="relProcessToApp", source_id=uuid.uuid4(), attributes={"relCost": 5, "note": "n"}
    )
    return app, rel


class TestLinkedAppPayloads:
    def test_the_whole_entry(self):
        app, rel = _linked()
        assert linked_app_payloads([(app, rel)], {}, {}) == (
            [
                {
                    "id": str(app.id),
                    "name": "CRM",
                    "subtype": "saas",
                    "attributes": {"costTotalAnnual": 100, "tier": "gold"},
                    "lifecycle": {"active": "2024-01-01"},
                    "rel_attributes": {"relCost": 5, "note": "n"},
                }
            ],
            100,
        )

    def test_withheld_costs_leave_the_entry_and_the_sum(self):
        (app, rel), (other, other_rel) = _linked(), _linked(name="ERP")
        [entry, second], total = linked_app_payloads(
            [(app, rel), (other, other_rel)],
            {app.id: frozenset({"costTotalAnnual"})},
            {(rel.type, rel.source_id): frozenset({"relCost"})},
        )
        assert entry["attributes"] == {"tier": "gold"}
        assert entry["rel_attributes"] == {"note": "n"}
        assert second["attributes"] == {"costTotalAnnual": 100, "tier": "gold"}
        assert second["rel_attributes"] == {"relCost": 5, "note": "n"}
        assert total == 100

    def test_unset_bags_are_empty_objects(self):
        app, rel = _linked(attributes=None, lifecycle=None, subtype=None)
        rel.attributes = None
        [entry], total = linked_app_payloads([(app, rel)], {}, {})
        assert (entry["attributes"], entry["lifecycle"], entry["rel_attributes"]) == ({}, {}, {})
        assert entry["subtype"] is None
        assert total == 0


@pytest.fixture
async def process_map_env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    admin = await create_user(db, email="pm-admin@example.com", role="admin")
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    await create_card_type(
        db,
        key="Application",
        label="Application",
        fields_schema=[
            {
                "section": "Cost",
                "fields": [{"key": "costTotalAnnual", "label": "Annual Cost", "type": "cost"}],
            }
        ],
    )
    await create_relation_type(
        db,
        key="relProcessToApp",
        label="is supported by",
        source_type_key="BusinessProcess",
        target_type_key="Application",
    )
    process = await create_card(db, card_type="BusinessProcess", name="Order to Cash")
    for name, cost in [("Text Cost App", "not a number"), ("String Cost App", "250"), ("Num", 100)]:
        app = await create_card(db, name=name, attributes={"costTotalAnnual": cost})
        await create_relation(
            db, type_key="relProcessToApp", source_id=process.id, target_id=app.id
        )
    return {"admin": admin, "process": process}


class TestProcessMapEndpoint:
    async def test_a_string_cost_does_not_break_the_map(self, client, process_map_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(process_map_env["admin"]),
        )
        assert resp.status_code == 200
        (item,) = resp.json()["items"]
        assert item["name"] == "Order to Cash"
        assert item["app_count"] == 3
        assert item["total_cost"] == 350

    async def test_a_linked_application_as_the_map_lists_it(self, client, db, process_map_env):
        app = await create_card(
            db, name="CRM", subtype="saas", lifecycle={"active": "2024-01-01"}, attributes={}
        )
        await create_relation(
            db,
            type_key="relProcessToApp",
            source_id=process_map_env["process"].id,
            target_id=app.id,
        )
        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(process_map_env["admin"]),
        )
        (item,) = resp.json()["items"]
        assert {a["name"]: a for a in item["apps"]}["CRM"] == {
            "id": str(app.id),
            "name": "CRM",
            "subtype": "saas",
            "attributes": {},
            "lifecycle": {"active": "2024-01-01"},
            "rel_attributes": {},
        }

    async def test_an_application_pointing_at_the_process_is_on_the_map(
        self, client, db, process_map_env
    ):
        """A relation type running Application → Business Process puts the
        process at the TARGET end; the map reads it all the same."""
        await create_relation_type(
            db,
            key="relAppToProcess",
            label="automates",
            source_type_key="Application",
            target_type_key="BusinessProcess",
        )
        inbound = await create_card(db, name="Inbound", attributes={"costTotalAnnual": 50})
        await create_relation(
            db,
            type_key="relAppToProcess",
            source_id=inbound.id,
            target_id=process_map_env["process"].id,
        )
        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(process_map_env["admin"]),
        )
        assert resp.status_code == 200
        (item,) = resp.json()["items"]
        assert item["app_count"] == 4
        assert item["total_cost"] == 400


# ---------------------------------------------------------------------------
# Pools and lanes: the flow coverage count and the public flow projection
# ---------------------------------------------------------------------------


def _org(name: str) -> SimpleNamespace:
    return SimpleNamespace(id=uuid.uuid4(), name=name, type="Organization")


def _row(bid: str, etype: str = "task", container: str | None = None, *, orgs=(), name=None):
    return SimpleNamespace(
        bpmn_element_id=bid,
        element_type=etype,
        name=name if name is not None else bid,
        documentation=None,
        lane_name=None,
        is_automated=False,
        sequence_order=0,
        event_definition_type=None,
        definition_name=None,
        lane_element_id=container,
        application=None,
        data_object=None,
        it_component=None,
        business_process=None,
        organizations=list(orgs),
    )


_VERSION = SimpleNamespace(revision=3, approved_at=None, bpmn_xml="<x/>", svg_thumbnail=None)


class TestPublicFlowLanes:
    def _rows(self):
        sales, company, own = _org("Sales"), _org("Company"), _org("Own team")
        return [
            _row("t1", container="L1", orgs=[own]),
            _row("t2", container="P1"),
            _row("d1", "dataObjectReference", container=None),
            _row("P1", "participant", None, orgs=[company], name="Company pool"),
            _row("L1", "lane", "P1", orgs=[sales], name="Sales lane"),
        ]

    def test_lanes_are_split_out_of_the_steps(self):
        flow = to_public_flow(_VERSION, self._rows(), cfg=BpmPortalConfig(show_element_links=True))
        assert [s.bpmn_element_id for s in flow.steps] == ["t1", "t2", "d1"]
        assert [(lane.bpmn_element_id, lane.element_type, lane.name) for lane in flow.lanes] == [
            ("P1", "participant", "Company pool"),
            ("L1", "lane", "Sales lane"),
        ]

    def test_lane_organizations_and_inherited_ones_under_show_element_links(self):
        flow = to_public_flow(_VERSION, self._rows(), cfg=BpmPortalConfig(show_element_links=True))
        lanes = {lane.bpmn_element_id: lane for lane in flow.lanes}
        assert [(o.token, o.name) for o in lanes["L1"].organizations] == [("lo0", "Sales")]
        steps = {s.bpmn_element_id: s for s in flow.steps}
        assert [(o.token, o.name) for o in steps["t1"].organizations] == [("eo0", "Own team")]
        assert [(o.token, o.name, o.from_name) for o in steps["t1"].inherited_organizations] == [
            ("ei0", "Sales", "Sales lane")
        ]
        assert [(o.name, o.from_name) for o in steps["t2"].inherited_organizations] == [
            ("Company", "Company pool")
        ]
        assert steps["d1"].inherited_organizations == []

    def test_an_organization_the_step_holds_is_not_also_inherited(self):
        sales, finance = _org("Sales"), _org("Finance")
        rows = [
            _row("t1", container="L1", orgs=[finance]),
            _row("L1", "lane", None, orgs=[sales, finance], name="Lane"),
        ]
        flow = to_public_flow(_VERSION, rows, cfg=BpmPortalConfig(show_element_links=True))
        (step,) = flow.steps
        assert [o.name for o in step.organizations] == ["Finance"]
        assert [o.name for o in step.inherited_organizations] == ["Sales"]

    def test_no_links_without_show_element_links(self):
        flow = to_public_flow(_VERSION, self._rows(), cfg=BpmPortalConfig(show_element_links=False))
        assert [lane.bpmn_element_id for lane in flow.lanes] == ["P1", "L1"]
        assert all(lane.organizations == [] for lane in flow.lanes)
        assert all(s.inherited_organizations == [] for s in flow.steps)
        assert all(s.organizations == [] for s in flow.steps)

    def test_no_card_id_is_published(self):
        rows = self._rows()
        flow = to_public_flow(_VERSION, rows, cfg=BpmPortalConfig(show_element_links=True))
        dumped = flow.model_dump_json()
        for row in rows:
            for org in row.organizations:
                assert str(org.id) not in dumped

    def test_no_version_no_lanes(self):
        flow = to_public_flow(None, self._rows(), cfg=BpmPortalConfig(show_element_links=True))
        assert flow.steps == [] and flow.lanes == []


class TestFlowCoverageCount:
    async def test_pools_and_lanes_are_not_counted(self, db):
        await create_card_type(db, key="BusinessProcess", label="Business Process")
        process = await create_card(db, card_type="BusinessProcess", name="P")
        for bid, etype in [
            ("t1", "task"),
            ("d1", "dataObjectReference"),
            ("P1", "participant"),
            ("L1", "lane"),
            ("L2", "lane"),
        ]:
            db.add(ProcessElement(process_id=process.id, bpmn_element_id=bid, element_type=etype))
        await db.flush()
        _published, counts = await load_flow_coverage(db)
        assert counts[str(process.id)] == 2

    async def test_each_process_counts_its_own_steps(self, db):
        await create_card_type(db, key="BusinessProcess", label="Business Process")
        first = await create_card(db, card_type="BusinessProcess", name="First")
        second = await create_card(db, card_type="BusinessProcess", name="Second")
        lanes_only = await create_card(db, card_type="BusinessProcess", name="Lanes only")
        rows = {
            first: [("a", "task"), ("P", "participant"), ("L", "lane")],
            second: [("a", "task"), ("b", "userTask"), ("g", "exclusiveGateway"), ("L", "lane")],
            lanes_only: [("P", "participant"), ("L", "lane")],
        }
        for process, elements in rows.items():
            for bid, etype in elements:
                db.add(
                    ProcessElement(process_id=process.id, bpmn_element_id=bid, element_type=etype)
                )
        await db.flush()
        _published, counts = await load_flow_coverage(db)
        assert counts[str(first.id)] == 1
        assert counts[str(second.id)] == 3
        # A process holding only pool/lane rows has no steps to count.
        assert str(lanes_only.id) not in counts
