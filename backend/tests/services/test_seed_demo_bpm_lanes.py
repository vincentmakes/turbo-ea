"""The demo order-to-cash process carries its pool and lanes as rows, with
three lanes linked to demo Organizations that the steps inherit.

Static half: every lane named in ``_OTC_LANE_ORGANIZATIONS`` is a lane of the
demo XML and every organisation is a demo Organization card. DB half: the
seeder writes the rows, each step's container and the junction rows, and skips
an organisation the install does not have.
"""

from __future__ import annotations

from sqlalchemy import select

from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.services.bpmn_parser import parse_bpmn
from app.services.seed_demo import ORGANIZATIONS
from app.services.seed_demo_bpm import (
    _OTC_ELEMENTS,
    _OTC_LANE_ORGANIZATIONS,
    _make_otc_bpmn,
    seed_bpm_demo_data,
)
from tests.conftest import create_card, create_card_type

_PARSED = parse_bpmn(_make_otc_bpmn(None, None))


def test_every_linked_lane_is_a_lane_of_the_demo_diagram():
    lanes = {r.bpmn_element_id for r in _PARSED.lanes if r.element_type == "lane"}
    assert set(_OTC_LANE_ORGANIZATIONS) <= lanes
    assert len(_OTC_LANE_ORGANIZATIONS) == 3


def test_every_linked_organization_is_a_demo_organization():
    names = {o["name"] for o in ORGANIZATIONS if o["type"] == "Organization"}
    missing = set(_OTC_LANE_ORGANIZATIONS.values()) - names
    assert not missing


def test_every_hand_built_step_has_a_lane_in_the_diagram():
    containers = {e.bpmn_element_id: e.lane_element_id for e in _PARSED.elements}
    for bpmn_id, *_ in _OTC_ELEMENTS:
        assert containers.get(bpmn_id, "").startswith("Lane_"), bpmn_id


async def test_the_seeder_writes_pool_and_lane_rows_with_their_links(db):
    await create_card_type(db, key="Organization", label="Organization")
    sales = await create_card(db, card_type="Organization", name="Sales & Marketing")
    finance = await create_card(db, card_type="Organization", name="Finance & Controlling")
    # "Supply Chain & Logistics" is deliberately absent: its lane stays unlinked.

    result = await seed_bpm_demo_data(db)
    assert result["elements"] == len(_OTC_ELEMENTS)

    rows = (await db.execute(select(ProcessElement))).scalars().all()
    by_id = {r.bpmn_element_id: r for r in rows}
    assert by_id["Part_1"].element_type == "participant"
    for lane in ("Lane_Sales", "Lane_Finance", "Lane_Warehouse"):
        assert by_id[lane].element_type == "lane"
        assert by_id[lane].lane_element_id == "Part_1"
    assert by_id["Task_ReceiveOrder"].lane_element_id == "Lane_Sales"
    assert by_id["Task_Invoice"].lane_element_id == "Lane_Finance"
    assert by_id["Task_PickPack"].lane_element_id == "Lane_Warehouse"

    junction = (
        await db.execute(
            select(ProcessElement.bpmn_element_id, ProcessElementOrganization.organization_id).join(
                ProcessElementOrganization,
                ProcessElementOrganization.element_id == ProcessElement.id,
            )
        )
    ).all()
    assert sorted((bid, oid) for bid, oid in junction) == sorted(
        [("Lane_Sales", sales.id), ("Lane_Finance", finance.id)]
    )
