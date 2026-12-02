"""Integration tests for the M:N step ↔ Organization links on process flows.

Covers:
- PUT /bpm/processes/{id}/elements/{element_id} with organization_ids
  (set, extend, clear, validation)
- GET /bpm/processes/{id}/elements serialization of `organizations`
- Draft pre-linking (draft-elements PUT/GET) and publish applying the links
- Step ↔ Organization links are informative only: no relProcessToOrg
  card-to-card relation is ever created from them
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.models.process_element import ProcessElement, ProcessElementOrganization
from app.models.process_flow_version import ProcessFlowVersion
from app.models.relation import Relation
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation_type,
    create_role,
    create_user,
)

SIMPLE_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <task id="task_quote" name="Create Quote" />
    <task id="task_invoice" name="Send Invoice" />
  </process>
</definitions>
"""


@pytest.fixture
async def org_env(db):
    """Roles, types, users, a BusinessProcess with two extracted elements."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="viewer",
        label="Viewer",
        permissions={"bpm.view": True, "bpm.edit": False},
    )
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    await create_card_type(db, key="Organization", label="Organization")
    await create_card_type(db, key="Application", label="Application")
    await create_relation_type(
        db,
        key="relProcessToOrg",
        label="is owned by",
        source_type_key="BusinessProcess",
        target_type_key="Organization",
    )

    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")

    process = await create_card(
        db, card_type="BusinessProcess", name="Order to Cash", user_id=admin.id
    )
    org_sales = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
    org_finance = await create_card(db, card_type="Organization", name="Finance", user_id=admin.id)
    app = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)

    elem = ProcessElement(
        process_id=process.id,
        bpmn_element_id="task_quote",
        element_type="task",
        name="Create Quote",
        lane_name="Sales",
        sequence_order=0,
    )
    db.add(elem)
    await db.flush()

    return {
        "admin": admin,
        "viewer": viewer,
        "process": process,
        "org_sales": org_sales,
        "org_finance": org_finance,
        "app": app,
        "elem": elem,
    }


async def _junction_org_ids(db, element_id):
    rows = await db.execute(
        select(ProcessElementOrganization.organization_id).where(
            ProcessElementOrganization.element_id == element_id
        )
    )
    return {row[0] for row in rows.all()}


class TestElementOrganizationLinks:
    async def test_link_multiple_orgs_to_one_step(self, client, db, org_env):
        process, elem = org_env["process"], org_env["elem"]
        sales, finance = org_env["org_sales"], org_env["org_finance"]
        process_id, elem_id = process.id, elem.id
        sales_id, finance_id = sales.id, finance.id
        headers = auth_headers(org_env["admin"])

        resp = await client.put(
            f"/api/v1/bpm/processes/{process_id}/elements/{elem_id}",
            json={"organization_ids": [str(sales_id), str(finance_id)]},
            headers=headers,
        )
        assert resp.status_code == 200
        assert await _junction_org_ids(db, elem_id) == {sales_id, finance_id}

        # Expire the shared test session so the GET's selectinload repopulates
        # the (noload) organizations relationship on the identity-mapped row.
        db.expire_all()
        elems = (
            await client.get(f"/api/v1/bpm/processes/{process_id}/elements", headers=headers)
        ).json()
        quote = next(e for e in elems if e["bpmn_element_id"] == "task_quote")
        assert {o["name"] for o in quote["organizations"]} == {"Sales", "Finance"}

        # Informative only: linking a step never creates a card-to-card
        # relation (process <-> Organization relations live on the card).
        rels = await db.execute(
            select(Relation).where(
                Relation.type == "relProcessToOrg",
                Relation.source_id == process_id,
            )
        )
        assert rels.scalars().all() == []

    async def test_replace_and_clear_org_links(self, client, db, org_env):
        process, elem = org_env["process"], org_env["elem"]
        sales, finance = org_env["org_sales"], org_env["org_finance"]
        headers = auth_headers(org_env["admin"])

        await client.put(
            f"/api/v1/bpm/processes/{process.id}/elements/{elem.id}",
            json={"organization_ids": [str(sales.id), str(finance.id)]},
            headers=headers,
        )
        # Remove one (chip delete sends the remaining list).
        resp = await client.put(
            f"/api/v1/bpm/processes/{process.id}/elements/{elem.id}",
            json={"organization_ids": [str(finance.id)]},
            headers=headers,
        )
        assert resp.status_code == 200
        assert await _junction_org_ids(db, elem.id) == {finance.id}

        # Clear all.
        resp = await client.put(
            f"/api/v1/bpm/processes/{process.id}/elements/{elem.id}",
            json={"organization_ids": []},
            headers=headers,
        )
        assert resp.status_code == 200
        assert await _junction_org_ids(db, elem.id) == set()

    async def test_non_organization_card_404(self, client, db, org_env):
        resp = await client.put(
            f"/api/v1/bpm/processes/{org_env['process'].id}/elements/{org_env['elem'].id}",
            json={"organization_ids": [str(org_env["app"].id)]},
            headers=auth_headers(org_env["admin"]),
        )
        assert resp.status_code == 404
        assert await _junction_org_ids(db, org_env["elem"].id) == set()

    async def test_viewer_cannot_edit(self, client, org_env):
        resp = await client.put(
            f"/api/v1/bpm/processes/{org_env['process'].id}/elements/{org_env['elem'].id}",
            json={"organization_ids": [str(org_env["org_sales"].id)]},
            headers=auth_headers(org_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_omitting_field_keeps_links(self, client, db, org_env):
        """A PUT that doesn't mention organization_ids leaves the links alone."""
        process, elem, sales = org_env["process"], org_env["elem"], org_env["org_sales"]
        headers = auth_headers(org_env["admin"])
        await client.put(
            f"/api/v1/bpm/processes/{process.id}/elements/{elem.id}",
            json={"organization_ids": [str(sales.id)]},
            headers=headers,
        )
        resp = await client.put(
            f"/api/v1/bpm/processes/{process.id}/elements/{elem.id}",
            json={"custom_fields": {"tcode": "SE16"}},
            headers=headers,
        )
        assert resp.status_code == 200
        assert await _junction_org_ids(db, elem.id) == {sales.id}


class TestDraftOrganizationPreLinking:
    async def test_draft_prelink_and_publish(self, client, db, org_env):
        """Pre-link organizations on a draft, publish, and the junction rows +
        relations land on the extracted elements."""
        process = org_env["process"]
        sales, finance = org_env["org_sales"], org_env["org_finance"]
        process_id = process.id
        sales_id, finance_id = sales.id, finance.id
        headers = auth_headers(org_env["admin"])

        draft = (
            await client.post(
                f"/api/v1/bpm/processes/{process_id}/flow/drafts",
                json={"bpmn_xml": SIMPLE_BPMN},
                headers=headers,
            )
        ).json()
        draft_id = draft["id"]

        resp = await client.put(
            f"/api/v1/bpm/processes/{process_id}/flow/versions/{draft_id}"
            "/draft-elements/task_quote",
            json={"organization_ids": [str(sales_id), str(finance_id)]},
            headers=headers,
        )
        assert resp.status_code == 200

        # The draft merge view resolves the linked org names.
        draft_elems = (
            await client.get(
                f"/api/v1/bpm/processes/{process_id}/flow/versions/{draft_id}/draft-elements",
                headers=headers,
            )
        ).json()
        quote = next(e for e in draft_elems if e["bpmn_element_id"] == "task_quote")
        assert {o["name"] for o in quote["organizations"]} == {"Sales", "Finance"}

        # Submit + approve → published; links applied to the elements table.
        resp = await client.post(
            f"/api/v1/bpm/processes/{process_id}/flow/versions/{draft_id}/submit",
            headers=headers,
        )
        assert resp.status_code == 200
        resp = await client.post(
            f"/api/v1/bpm/processes/{process_id}/flow/versions/{draft_id}/approve",
            headers=headers,
        )
        assert resp.status_code == 200

        db.expire_all()
        elems = (
            await client.get(f"/api/v1/bpm/processes/{process_id}/elements", headers=headers)
        ).json()
        quote = next(e for e in elems if e["bpmn_element_id"] == "task_quote")
        assert {o["name"] for o in quote["organizations"]} == {"Sales", "Finance"}

        # Publishing applies the informative step links but never creates
        # card-to-card relations for organizations.
        rels = await db.execute(
            select(Relation).where(
                Relation.type == "relProcessToOrg",
                Relation.source_id == process_id,
            )
        )
        assert rels.scalars().all() == []

    async def test_clearing_orgs_in_a_draft_clears_them_at_publish(self, client, db, org_env):
        """An explicit clear in a draft has to survive to the elements table.

        The draft link is what publishing reads, so a cleared list that was
        simply dropped from the payload looked like «said nothing», and the
        organizations the step already carried came straight back.
        """
        process_id = org_env["process"].id
        sales_id, finance_id = org_env["org_sales"].id, org_env["org_finance"].id
        elem_id = org_env["elem"].id
        headers = auth_headers(org_env["admin"])

        # The step starts out linked in the published elements table.
        resp = await client.put(
            f"/api/v1/bpm/processes/{process_id}/elements/{elem_id}",
            json={"organization_ids": [str(sales_id), str(finance_id)]},
            headers=headers,
        )
        assert resp.status_code == 200
        assert await _junction_org_ids(db, elem_id) == {sales_id, finance_id}

        draft_id = (
            await client.post(
                f"/api/v1/bpm/processes/{process_id}/flow/drafts",
                json={"bpmn_xml": SIMPLE_BPMN},
                headers=headers,
            )
        ).json()["id"]
        base = f"/api/v1/bpm/processes/{process_id}/flow/versions/{draft_id}"

        resp = await client.put(
            f"{base}/draft-elements/task_quote",
            json={"organization_ids": []},
            headers=headers,
        )
        assert resp.status_code == 200

        draft_elems = (await client.get(f"{base}/draft-elements", headers=headers)).json()
        quote = next(e for e in draft_elems if e["bpmn_element_id"] == "task_quote")
        assert quote["organizations"] == []

        assert (await client.post(f"{base}/submit", headers=headers)).status_code == 200
        assert (await client.post(f"{base}/approve", headers=headers)).status_code == 200

        db.expire_all()
        assert await _junction_org_ids(db, elem_id) == set()

    async def test_a_published_org_link_seeds_a_draft_made_afterwards(self, client, db, org_env):
        """A draft created from the published version starts from its links.

        Editing the published elements table is metadata on top of an approved
        flow; the next draft picks it up, which is what keeps the editor and
        the tables showing one set of links.
        """
        process_id = org_env["process"].id
        sales_id = org_env["org_sales"].id
        headers = auth_headers(org_env["admin"])

        first = (
            await client.post(
                f"/api/v1/bpm/processes/{process_id}/flow/drafts",
                json={"bpmn_xml": SIMPLE_BPMN},
                headers=headers,
            )
        ).json()["id"]
        first_base = f"/api/v1/bpm/processes/{process_id}/flow/versions/{first}"
        assert (await client.post(f"{first_base}/submit", headers=headers)).status_code == 200
        assert (await client.post(f"{first_base}/approve", headers=headers)).status_code == 200

        db.expire_all()
        elems = (
            await client.get(f"/api/v1/bpm/processes/{process_id}/elements", headers=headers)
        ).json()
        quote_row = next(e for e in elems if e["bpmn_element_id"] == "task_quote")
        resp = await client.put(
            f"/api/v1/bpm/processes/{process_id}/elements/{quote_row['id']}",
            json={"organization_ids": [str(sales_id)]},
            headers=headers,
        )
        assert resp.status_code == 200

        # Every request gets its own session in production; the test shares
        # one, so drop the identity map before the seeding query reads the
        # junction rows the PUT above inserted.
        db.expire_all()

        second = (
            await client.post(
                f"/api/v1/bpm/processes/{process_id}/flow/drafts",
                json={"bpmn_xml": "", "based_on_id": first},
                headers=headers,
            )
        ).json()["id"]
        draft_elems = (
            await client.get(
                f"/api/v1/bpm/processes/{process_id}/flow/versions/{second}/draft-elements",
                headers=headers,
            )
        ).json()
        quote = next(e for e in draft_elems if e["bpmn_element_id"] == "task_quote")
        assert {o["name"] for o in quote["organizations"]} == {"Sales"}


# ---------------------------------------------------------------------------
# Pools and lanes: Organization links and inheritance
# ---------------------------------------------------------------------------

LANES_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d">
  <collaboration id="c">
    <participant id="Pool" name="Company" processRef="Process_1" />
  </collaboration>
  <process id="Process_1" isExecutable="false">
    <laneSet id="ls">
      <lane id="Lane_A" name="Sales">
        <flowNodeRef>t_a</flowNodeRef>
        <childLaneSet id="cls">
          <lane id="Lane_A1" name="Inside sales"><flowNodeRef>t_a1</flowNodeRef></lane>
        </childLaneSet>
      </lane>
      <lane id="Lane_B" name="Finance"><flowNodeRef>t_b</flowNodeRef></lane>
    </laneSet>
    <task id="t_a" name="Quote" />
    <task id="t_a1" name="Call" />
    <task id="t_b" name="Invoice" />
    <task id="t_pool" name="Somewhere" />
    <dataObjectReference id="d_1" name="Order" />
  </process>
</definitions>
"""


@pytest.fixture
async def lane_env(client, db, org_env):
    """The org env plus a saved diagram with a pool, three lanes and steps."""
    # Plain values only: the tests expire the shared session between requests.
    headers = auth_headers(org_env["admin"])
    process_id = org_env["process"].id
    ids = {
        "process_id": process_id,
        "sales_id": org_env["org_sales"].id,
        "finance_id": org_env["org_finance"].id,
        "app_id": org_env["app"].id,
        "viewer_headers": auth_headers(org_env["viewer"]),
    }
    # Start from the lane diagram alone (the org env's hand-made row is not in it).
    resp = await client.put(
        f"/api/v1/bpm/processes/{process_id}/diagram",
        json={"bpmn_xml": LANES_BPMN},
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    db.expire_all()
    rows = (
        await client.get(f"/api/v1/bpm/processes/{process_id}/elements", headers=headers)
    ).json()
    return {**ids, "rows": {r["bpmn_element_id"]: r for r in rows}, "headers": headers}


async def _link(client, env, bpmn_id, payload, headers=None):
    row = env["rows"][bpmn_id]
    return await client.put(
        f"/api/v1/bpm/processes/{env['process_id']}/elements/{row['id']}",
        json=payload,
        headers=headers or env["headers"],
    )


async def _list(client, db, env, headers=None):
    db.expire_all()
    resp = await client.get(
        f"/api/v1/bpm/processes/{env['process_id']}/elements",
        headers=headers or env["headers"],
    )
    assert resp.status_code == 200, resp.text
    return {r["bpmn_element_id"]: r for r in resp.json()}


def _inherited(row):
    return [
        (o["name"], o["from_element_id"], o["from_type"], o["from_name"])
        for o in row["inherited_organizations"]
    ]


class TestLaneOrganizationLinks:
    async def test_pool_and_lane_rows_are_listed(self, lane_env):
        rows = lane_env["rows"]
        assert rows["Pool"]["element_type"] == "participant"
        assert rows["Pool"]["lane_element_id"] is None
        assert rows["Lane_A"]["element_type"] == "lane"
        assert rows["Lane_A"]["lane_element_id"] == "Pool"
        assert rows["Lane_A1"]["lane_element_id"] == "Lane_A"
        assert rows["t_a1"]["lane_element_id"] == "Lane_A1"
        assert rows["t_pool"]["lane_element_id"] == "Pool"
        assert rows["d_1"]["lane_element_id"] is None
        for bid in ("Pool", "Lane_A", "t_a", "d_1"):
            assert rows[bid]["inherited_organizations"] == []

    async def test_link_an_organization_to_a_lane(self, client, db, lane_env):
        sales_id = lane_env["sales_id"]
        resp = await _link(client, lane_env, "Lane_A", {"organization_ids": [str(sales_id)]})
        assert resp.status_code == 200, resp.text
        assert await _junction_org_ids(db, uuid.UUID(lane_env["rows"]["Lane_A"]["id"])) == {
            sales_id
        }
        rows = await _list(client, db, lane_env)
        assert [o["name"] for o in rows["Lane_A"]["organizations"]] == ["Sales"]
        assert rows["Lane_A"]["inherited_organizations"] == []

    async def test_viewer_cannot_link_a_lane(self, client, db, lane_env):
        resp = await _link(
            client,
            lane_env,
            "Lane_A",
            {"organization_ids": [str(lane_env["sales_id"])]},
            headers=lane_env["viewer_headers"],
        )
        assert resp.status_code == 403

    @pytest.mark.parametrize(
        "key", ["application_id", "data_object_id", "it_component_id", "business_process_id"]
    )
    async def test_a_single_link_on_a_lane_is_a_400(self, client, db, lane_env, key):
        resp = await _link(client, lane_env, "Lane_A", {key: str(lane_env["app_id"])})
        assert resp.status_code == 400
        assert "Organizations" in resp.json()["detail"]

    async def test_custom_fields_on_a_pool_is_a_400(self, client, db, lane_env):
        resp = await _link(client, lane_env, "Pool", {"custom_fields": {"x": 1}})
        assert resp.status_code == 400

    async def test_an_empty_single_link_on_a_lane_is_accepted(self, client, db, lane_env):
        resp = await _link(client, lane_env, "Lane_A", {"application_id": "", "custom_fields": {}})
        assert resp.status_code == 200

    async def test_a_step_still_takes_an_application(self, client, db, lane_env):
        resp = await _link(client, lane_env, "t_a", {"application_id": str(lane_env["app_id"])})
        assert resp.status_code == 200

    async def test_steps_inherit_from_the_nearest_linked_container(self, client, db, lane_env):
        sales_id, finance_id = lane_env["sales_id"], lane_env["finance_id"]
        await _link(client, lane_env, "Lane_A", {"organization_ids": [str(sales_id)]})
        await _link(client, lane_env, "Pool", {"organization_ids": [str(finance_id)]})
        rows = await _list(client, db, lane_env)
        assert _inherited(rows["t_a"]) == [("Sales", "Lane_A", "lane", "Sales")]
        # The nested lane holds nothing: its parent lane answers.
        assert _inherited(rows["t_a1"]) == [("Sales", "Lane_A", "lane", "Sales")]
        # Lane B holds nothing either: the pool answers.
        assert _inherited(rows["t_b"]) == [("Finance", "Pool", "participant", "Company")]
        assert _inherited(rows["t_pool"]) == [("Finance", "Pool", "participant", "Company")]
        # Artefacts, pools and lanes inherit nothing.
        for bid in ("d_1", "Pool", "Lane_A", "Lane_A1", "Lane_B"):
            assert rows[bid]["inherited_organizations"] == [], bid
        assert rows["t_a"]["inherited_organizations"][0]["id"] == str(sales_id)

    async def test_own_and_inherited_are_both_listed(self, client, db, lane_env):
        sales_id, finance_id = lane_env["sales_id"], lane_env["finance_id"]
        await _link(client, lane_env, "Lane_B", {"organization_ids": [str(sales_id)]})
        await _link(client, lane_env, "t_b", {"organization_ids": [str(finance_id)]})
        rows = await _list(client, db, lane_env)
        assert [o["name"] for o in rows["t_b"]["organizations"]] == ["Finance"]
        assert _inherited(rows["t_b"]) == [("Sales", "Lane_B", "lane", "Finance")]

    async def test_an_organization_the_step_holds_is_not_also_inherited(self, client, db, lane_env):
        sales_id, finance_id = lane_env["sales_id"], lane_env["finance_id"]
        await _link(
            client, lane_env, "Lane_B", {"organization_ids": [str(sales_id), str(finance_id)]}
        )
        await _link(client, lane_env, "t_b", {"organization_ids": [str(finance_id)]})
        rows = await _list(client, db, lane_env)
        assert [o["name"] for o in rows["t_b"]["organizations"]] == ["Finance"]
        assert _inherited(rows["t_b"]) == [("Sales", "Lane_B", "lane", "Finance")]

    async def test_a_step_holding_every_lane_organization_inherits_nothing(
        self, client, db, lane_env
    ):
        sales_id, finance_id = lane_env["sales_id"], lane_env["finance_id"]
        await _link(client, lane_env, "Lane_B", {"organization_ids": [str(sales_id)]})
        await _link(client, lane_env, "Pool", {"organization_ids": [str(finance_id)]})
        await _link(client, lane_env, "t_b", {"organization_ids": [str(sales_id)]})
        rows = await _list(client, db, lane_env)
        # Not the pool's Finance: the lane is still the nearest linked container.
        assert rows["t_b"]["inherited_organizations"] == []

    async def test_a_cleared_lane_falls_back_to_the_pool(self, client, db, lane_env):
        sales_id, finance_id = lane_env["sales_id"], lane_env["finance_id"]
        await _link(client, lane_env, "Lane_A", {"organization_ids": [str(sales_id)]})
        await _link(client, lane_env, "Pool", {"organization_ids": [str(finance_id)]})
        await _link(client, lane_env, "Lane_A", {"organization_ids": []})
        rows = await _list(client, db, lane_env)
        assert _inherited(rows["t_a"]) == [("Finance", "Pool", "participant", "Company")]

    async def test_lane_links_survive_a_resave(self, client, db, lane_env):
        sales_id = lane_env["sales_id"]
        await _link(client, lane_env, "Lane_A", {"organization_ids": [str(sales_id)]})
        resp = await client.put(
            f"/api/v1/bpm/processes/{lane_env['process_id']}/diagram",
            json={"bpmn_xml": LANES_BPMN},
            headers=lane_env["headers"],
        )
        assert resp.status_code == 200
        # Lanes are not counted as flow nodes.
        assert resp.json()["element_count"] == 5
        rows = await _list(client, db, lane_env)
        assert [o["name"] for o in rows["Lane_A"]["organizations"]] == ["Sales"]


class TestLaneInheritanceReadScope:
    @pytest.fixture
    async def scoped(self, client, db, lane_env):
        """A restricted reader whose role denies View on the ``Team`` type; the
        lane holds a Team card only, the pool a readable Organization."""
        await create_role(
            db,
            key="restricted",
            label="Restricted",
            permissions={"bpm.view": True, "inventory.view": True},
        )
        await create_card_type(
            db, key="Team", label="Team", role_permissions={"restricted": {"inventory.view": False}}
        )
        reader = await create_user(db, email="restricted@test.com", role="restricted")
        team = await create_card(db, card_type="Team", name="Secret Team")
        team_id, reader_headers = team.id, auth_headers(reader)
        lane_id = uuid.UUID(lane_env["rows"]["Lane_A"]["id"])
        db.add(ProcessElementOrganization(element_id=lane_id, organization_id=team_id))
        await db.flush()
        await _link(client, lane_env, "Pool", {"organization_ids": [str(lane_env["finance_id"])]})
        return {**lane_env, "reader_headers": reader_headers, "team_id": team_id}

    async def test_admin_sees_the_lane_card(self, client, db, scoped):
        rows = await _list(client, db, scoped)
        assert _inherited(rows["t_a"]) == [("Secret Team", "Lane_A", "lane", "Sales")]

    async def test_hidden_card_is_absent_and_the_pool_is_not_shown_instead(
        self, client, db, scoped
    ):
        rows = await _list(client, db, scoped, headers=scoped["reader_headers"])
        assert rows["t_a"]["inherited_organizations"] == []
        assert rows["t_a1"]["inherited_organizations"] == []
        assert rows["Lane_A"]["organizations"] == []
        # Lane B is unlinked, so the pool still answers there.
        assert _inherited(rows["t_b"]) == [("Finance", "Pool", "participant", "Company")]
        body = str(rows)
        assert "Secret Team" not in body
        assert str(scoped["team_id"]) not in body


class TestDraftLaneLinks:
    @pytest.fixture
    async def dl(self, client, db, org_env):
        headers = auth_headers(org_env["admin"])
        process_id = org_env["process"].id
        env = {
            "process_id": process_id,
            "sales_id": str(org_env["org_sales"].id),
            "finance_id": str(org_env["org_finance"].id),
            "app_id": str(org_env["app"].id),
            "headers": headers,
            "viewer_headers": auth_headers(org_env["viewer"]),
        }
        resp = await client.post(
            f"/api/v1/bpm/processes/{process_id}/flow/drafts",
            json={"bpmn_xml": LANES_BPMN},
            headers=headers,
        )
        assert resp.status_code in (200, 201), resp.text
        env["draft_id"] = resp.json()["id"]
        env["base"] = f"/api/v1/bpm/processes/{process_id}/flow/versions/{env['draft_id']}"
        return env

    async def _put(self, client, dl, bpmn_id, body, headers=None):
        return await client.put(
            f"{dl['base']}/draft-elements/{bpmn_id}", json=body, headers=headers or dl["headers"]
        )

    async def _draft_rows(self, client, db, dl, base=None, headers=None):
        db.expire_all()
        resp = await client.get(
            f"{base or dl['base']}/draft-elements", headers=headers or dl["headers"]
        )
        assert resp.status_code == 200, resp.text
        return {r["bpmn_element_id"]: r for r in resp.json()}

    async def _publish(self, client, base, headers):
        assert (await client.post(f"{base}/submit", headers=headers)).status_code == 200
        assert (await client.post(f"{base}/approve", headers=headers)).status_code == 200

    async def test_draft_elements_list_pools_and_lanes_after_the_steps(self, client, db, dl):
        resp = await client.get(f"{dl['base']}/draft-elements", headers=dl["headers"])
        rows = resp.json()
        ids = [r["bpmn_element_id"] for r in rows]
        assert ids[-4:] == ["Pool", "Lane_A", "Lane_A1", "Lane_B"]
        by_id = {r["bpmn_element_id"]: r for r in rows}
        assert by_id["Lane_A1"]["element_type"] == "lane"
        assert by_id["Lane_A1"]["lane_element_id"] == "Lane_A"
        assert by_id["t_a1"]["lane_element_id"] == "Lane_A1"
        assert by_id["Pool"]["organizations"] == []
        assert by_id["Pool"]["inherited_organizations"] == []

    async def test_link_a_lane_in_a_draft_and_steps_inherit(self, client, db, dl):
        resp = await self._put(client, dl, "Lane_A", {"organization_ids": [dl["sales_id"]]})
        assert resp.status_code == 200, resp.text
        resp = await self._put(client, dl, "Pool", {"organization_ids": [dl["finance_id"]]})
        assert resp.status_code == 200, resp.text
        rows = await self._draft_rows(client, db, dl)
        assert [o["name"] for o in rows["Lane_A"]["organizations"]] == ["Sales"]
        assert _inherited(rows["t_a1"]) == [("Sales", "Lane_A", "lane", "Sales")]
        assert rows["t_a1"]["inherited_organizations"][0]["id"] == dl["sales_id"]
        assert _inherited(rows["t_b"]) == [("Finance", "Pool", "participant", "Company")]
        assert rows["d_1"]["inherited_organizations"] == []
        assert rows["Lane_A"]["inherited_organizations"] == []

    async def test_an_organization_the_draft_step_holds_is_not_also_inherited(self, client, db, dl):
        both = [dl["sales_id"], dl["finance_id"]]
        assert (
            await self._put(client, dl, "Lane_B", {"organization_ids": both})
        ).status_code == 200
        resp = await self._put(client, dl, "t_b", {"organization_ids": [dl["finance_id"]]})
        assert resp.status_code == 200, resp.text
        rows = await self._draft_rows(client, db, dl)
        assert [o["name"] for o in rows["t_b"]["organizations"]] == ["Finance"]
        assert _inherited(rows["t_b"]) == [("Sales", "Lane_B", "lane", "Finance")]

    async def test_viewer_cannot_link_a_lane_in_a_draft(self, client, db, dl):
        resp = await self._put(
            client,
            dl,
            "Lane_A",
            {"organization_ids": [dl["sales_id"]]},
            headers=dl["viewer_headers"],
        )
        assert resp.status_code == 403

    @pytest.mark.parametrize(
        "key", ["application_id", "data_object_id", "it_component_id", "business_process_id"]
    )
    async def test_a_single_link_on_a_draft_lane_is_a_400(self, client, db, dl, key):
        resp = await self._put(client, dl, "Pool", {key: dl["app_id"]})
        assert resp.status_code == 400
        assert "Organizations" in resp.json()["detail"]

    async def test_custom_fields_on_a_draft_lane_is_a_400(self, client, db, dl):
        resp = await self._put(client, dl, "Lane_B", {"custom_fields": {"x": 1}})
        assert resp.status_code == 400

    async def test_a_shape_not_yet_saved_still_takes_a_link(self, client, db, dl):
        resp = await self._put(client, dl, "Task_Placed_Since", {"application_id": dl["app_id"]})
        assert resp.status_code == 200

    async def test_approval_applies_lane_links_to_the_rows(self, client, db, dl):
        await self._put(client, dl, "Lane_A", {"organization_ids": [dl["sales_id"]]})
        await self._publish(client, dl["base"], dl["headers"])
        db.expire_all()
        rows = {
            r["bpmn_element_id"]: r
            for r in (
                await client.get(
                    f"/api/v1/bpm/processes/{dl['process_id']}/elements", headers=dl["headers"]
                )
            ).json()
        }
        assert [o["name"] for o in rows["Lane_A"]["organizations"]] == ["Sales"]
        assert _inherited(rows["t_a"]) == [("Sales", "Lane_A", "lane", "Sales")]
        lane_id = uuid.UUID(rows["Lane_A"]["id"])
        assert await _junction_org_ids(db, lane_id) == {uuid.UUID(dl["sales_id"])}

    async def test_a_draft_from_the_published_flow_is_seeded_with_lane_links(self, client, db, dl):
        await self._put(client, dl, "Lane_A", {"organization_ids": [dl["sales_id"]]})
        await self._publish(client, dl["base"], dl["headers"])
        db.expire_all()
        second = (
            await client.post(
                f"/api/v1/bpm/processes/{dl['process_id']}/flow/drafts",
                json={"bpmn_xml": "", "based_on_id": dl["draft_id"]},
                headers=dl["headers"],
            )
        ).json()["id"]
        base = f"/api/v1/bpm/processes/{dl['process_id']}/flow/versions/{second}"
        rows = await self._draft_rows(client, db, dl, base=base)
        assert [o["name"] for o in rows["Lane_A"]["organizations"]] == ["Sales"]
        assert _inherited(rows["t_a"]) == [("Sales", "Lane_A", "lane", "Sales")]

    async def test_a_cleared_lane_sticks_at_publish(self, client, db, dl):
        await self._put(client, dl, "Lane_A", {"organization_ids": [dl["sales_id"]]})
        await self._publish(client, dl["base"], dl["headers"])
        db.expire_all()
        second = (
            await client.post(
                f"/api/v1/bpm/processes/{dl['process_id']}/flow/drafts",
                json={"bpmn_xml": "", "based_on_id": dl["draft_id"]},
                headers=dl["headers"],
            )
        ).json()["id"]
        base = f"/api/v1/bpm/processes/{dl['process_id']}/flow/versions/{second}"
        resp = await client.put(
            f"{base}/draft-elements/Lane_A", json={"organization_ids": []}, headers=dl["headers"]
        )
        assert resp.status_code == 200
        rows = await self._draft_rows(client, db, dl, base=base)
        assert rows["t_a"]["inherited_organizations"] == []
        await self._publish(client, base, dl["headers"])
        db.expire_all()
        rows = {
            r["bpmn_element_id"]: r
            for r in (
                await client.get(
                    f"/api/v1/bpm/processes/{dl['process_id']}/elements", headers=dl["headers"]
                )
            ).json()
        }
        assert rows["Lane_A"]["organizations"] == []
        assert rows["t_a"]["inherited_organizations"] == []

    async def test_a_hidden_card_on_a_draft_lane_is_not_replaced_by_the_pool(self, client, db, dl):
        await create_role(
            db,
            key="restricted",
            label="Restricted",
            permissions={"bpm.view": True, "inventory.view": True},
        )
        await create_card_type(
            db, key="Team", label="Team", role_permissions={"restricted": {"inventory.view": False}}
        )
        reader_headers = auth_headers(
            await create_user(db, email="restricted@test.com", role="restricted")
        )
        team_id = str((await create_card(db, card_type="Team", name="Secret Team")).id)
        version = (
            await db.execute(
                select(ProcessFlowVersion).where(ProcessFlowVersion.id == uuid.UUID(dl["draft_id"]))
            )
        ).scalar_one()
        version.draft_element_links = {
            "Lane_A": {"organization_ids": [team_id]},
            "Pool": {"organization_ids": [dl["finance_id"]]},
            # A deleted card is no link: Lane B falls through to the pool.
            "Lane_B": {"organization_ids": [str(uuid.uuid4())]},
        }
        await db.flush()

        admin_rows = await self._draft_rows(client, db, dl)
        assert _inherited(admin_rows["t_a"]) == [("Secret Team", "Lane_A", "lane", "Sales")]
        assert _inherited(admin_rows["t_b"]) == [("Finance", "Pool", "participant", "Company")]

        rows = await self._draft_rows(client, db, dl, headers=reader_headers)
        assert rows["t_a"]["inherited_organizations"] == []
        assert rows["t_a1"]["inherited_organizations"] == []
        assert rows["Lane_A"]["organizations"] == []
        assert _inherited(rows["t_b"]) == [("Finance", "Pool", "participant", "Company")]
        assert team_id not in str(rows) and "Secret Team" not in str(rows)

    async def test_publishing_applies_only_the_organization_link_to_a_lane(self, client, db, dl):
        """A forged draft link (written past the route) still cannot give a lane
        a single link or custom fields at publish."""
        version = (
            await db.execute(
                select(ProcessFlowVersion).where(ProcessFlowVersion.id == uuid.UUID(dl["draft_id"]))
            )
        ).scalar_one()
        version.draft_element_links = {
            "Lane_A": {
                "application_id": dl["app_id"],
                "custom_fields": {"x": 1},
                "organization_ids": [dl["sales_id"]],
            }
        }
        await db.flush()
        await self._publish(client, dl["base"], dl["headers"])
        db.expire_all()
        lane = (
            await db.execute(
                select(ProcessElement).where(
                    ProcessElement.process_id == dl["process_id"],
                    ProcessElement.bpmn_element_id == "Lane_A",
                )
            )
        ).scalar_one()
        assert lane.application_id is None
        assert not lane.custom_fields
        assert await _junction_org_ids(db, lane.id) == {uuid.UUID(dl["sales_id"])}
