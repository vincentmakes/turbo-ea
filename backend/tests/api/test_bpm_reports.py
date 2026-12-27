"""Integration tests for BPM report endpoints.

Covers all 8 endpoints in bpm_reports.py: dashboard, capability-process-matrix,
process-application-matrix, process-dependencies, capability-heatmap,
element-application-map, process-map, and value-stream-matrix.

Integration tests requiring a PostgreSQL test database.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)


@pytest.fixture
async def bpm_env(db):
    """Set up card types and relations needed for BPM reports."""
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(
        db,
        key="viewer",
        label="Viewer",
        permissions={"reports.bpm_dashboard": False},
    )
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")

    await create_card_type(db, key="BusinessProcess", label="Business Process", has_hierarchy=True)
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(
        db, key="BusinessCapability", label="Business Capability", has_hierarchy=True
    )
    await create_card_type(db, key="DataObject", label="Data Object")
    await create_card_type(db, key="Organization", label="Organization")
    await create_card_type(db, key="BusinessContext", label="Business Context")

    await create_relation_type(
        db,
        key="relProcessToApp",
        label="Process to App",
        source_type_key="BusinessProcess",
        target_type_key="Application",
    )
    await create_relation_type(
        db,
        key="relProcessToBC",
        label="Process to Capability",
        source_type_key="BusinessProcess",
        target_type_key="BusinessCapability",
    )
    await create_relation_type(
        db,
        key="relProcessDependency",
        label="Process Dependency",
        source_type_key="BusinessProcess",
        target_type_key="BusinessProcess",
    )
    await create_relation_type(
        db,
        key="relProcessToDataObj",
        label="Process to Data Object",
        source_type_key="BusinessProcess",
        target_type_key="DataObject",
    )
    await create_relation_type(
        db,
        key="relProcessToOrg",
        label="Process to Org",
        source_type_key="BusinessProcess",
        target_type_key="Organization",
    )
    await create_relation_type(
        db,
        key="relProcessToBizCtx",
        label="Process to Context",
        source_type_key="BusinessProcess",
        target_type_key="BusinessContext",
    )

    return {"admin": admin, "viewer": viewer}


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------


class TestBpmDashboard:
    async def test_empty_dashboard(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/dashboard",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_processes"] == 0
        assert data["diagram_coverage"]["percentage"] == 0

    async def test_dashboard_with_processes(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessProcess",
            name="Order",
            user_id=admin.id,
            attributes={
                "processType": "core",
                "maturity": "defined",
                "automationLevel": "manual",
                "riskLevel": "high",
            },
        )
        await create_card(
            db,
            card_type="BusinessProcess",
            name="Billing",
            user_id=admin.id,
            attributes={
                "processType": "support",
                "maturity": "initial",
                "automationLevel": "fullyAutomated",
                "riskLevel": "critical",
            },
        )
        resp = await client.get(
            "/api/v1/reports/bpm/dashboard",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_processes"] == 2
        assert data["by_process_type"]["core"] == 1
        assert data["by_process_type"]["support"] == 1
        assert data["by_risk"]["high"] == 1
        assert data["by_risk"]["critical"] == 1

    async def test_dashboard_top_risk_sorted(self, client, db, bpm_env):
        """Critical risk should appear before high risk."""
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessProcess",
            name="HighRisk",
            user_id=admin.id,
            attributes={"riskLevel": "high"},
        )
        await create_card(
            db,
            card_type="BusinessProcess",
            name="CriticalRisk",
            user_id=admin.id,
            attributes={"riskLevel": "critical"},
        )
        resp = await client.get(
            "/api/v1/reports/bpm/dashboard",
            headers=auth_headers(admin),
        )
        data = resp.json()
        risks = data["top_risk_processes"]
        assert len(risks) == 2
        assert risks[0]["risk"] == "critical"
        assert risks[1]["risk"] == "high"

    async def test_dashboard_permission_denied(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/dashboard",
            headers=auth_headers(bpm_env["viewer"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Capability-Process Matrix
# ---------------------------------------------------------------------------


class TestCapabilityProcessMatrix:
    async def test_empty_matrix(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/capability-process-matrix",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {"rows": [], "columns": [], "cells": []}

    async def test_matrix_with_relations(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        cap = await create_card(
            db, card_type="BusinessCapability", name="Billing", user_id=admin.id
        )
        await create_relation(db, type_key="relProcessToBC", source_id=proc.id, target_id=cap.id)

        resp = await client.get(
            "/api/v1/reports/bpm/capability-process-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["rows"]) == 1
        assert len(data["columns"]) == 1
        assert len(data["cells"]) == 1
        assert data["cells"][0]["process_id"] == str(proc.id)
        assert data["cells"][0]["capability_id"] == str(cap.id)


# ---------------------------------------------------------------------------
# Process-Application Matrix
# ---------------------------------------------------------------------------


class TestProcessApplicationMatrix:
    async def test_empty_matrix(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-application-matrix",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {"rows": [], "columns": [], "cells": []}

    async def test_matrix_with_relation(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        await create_relation(db, type_key="relProcessToApp", source_id=proc.id, target_id=app.id)

        resp = await client.get(
            "/api/v1/reports/bpm/process-application-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["cells"]) == 1
        assert data["cells"][0]["source"] == "relation"

    async def test_matrix_with_element_link(self, client, db, bpm_env):
        """Element-level links should also appear in the matrix."""
        from app.models.process_element import ProcessElement

        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        elem = ProcessElement(
            process_id=proc.id,
            bpmn_element_id="task_1",
            element_type="task",
            name="Use CRM",
            application_id=app.id,
            sequence_order=0,
        )
        db.add(elem)
        await db.flush()

        resp = await client.get(
            "/api/v1/reports/bpm/process-application-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["cells"]) == 1
        assert data["cells"][0]["source"] == "element"
        assert data["cells"][0]["element_name"] == "Use CRM"


# ---------------------------------------------------------------------------
# Process Dependencies
# ---------------------------------------------------------------------------


class TestProcessDependencies:
    async def test_empty_graph(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-dependencies",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {"nodes": [], "edges": []}

    async def test_graph_with_dependency(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        p1 = await create_card(db, card_type="BusinessProcess", name="Order", user_id=admin.id)
        p2 = await create_card(db, card_type="BusinessProcess", name="Shipping", user_id=admin.id)
        await create_relation(
            db,
            type_key="relProcessDependency",
            source_id=p1.id,
            target_id=p2.id,
        )

        resp = await client.get(
            "/api/v1/reports/bpm/process-dependencies",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["nodes"]) == 2
        assert len(data["edges"]) == 1
        assert data["edges"][0]["source"] == str(p1.id)
        assert data["edges"][0]["target"] == str(p2.id)


# ---------------------------------------------------------------------------
# Capability Heatmap
# ---------------------------------------------------------------------------


class TestCapabilityHeatmap:
    async def test_empty_heatmap(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["metric"] == "process_count"
        assert data["items"] == []

    async def test_process_count_metric(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        cap = await create_card(
            db, card_type="BusinessCapability", name="Billing", user_id=admin.id
        )
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        await create_relation(db, type_key="relProcessToBC", source_id=proc.id, target_id=cap.id)

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap?metric=process_count",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["metric_value"] == 1

    async def test_maturity_metric(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap",
            user_id=admin.id,
            attributes={"maturity": "optimized"},
        )

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap?metric=maturity",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["items"][0]["metric_value"] == 5  # optimized = 5

    async def test_strategic_importance_metric(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap",
            user_id=admin.id,
            attributes={"strategicImportance": "critical"},
        )

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap?metric=strategicImportance",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["items"][0]["metric_value"] == 4  # critical = 4

    async def test_unknown_metric_value_defaults_to_zero(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap",
            user_id=admin.id,
            attributes={"maturity": "nonexistent_value"},
        )

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap?metric=maturity",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["items"][0]["metric_value"] == 0

    async def test_capability_level_from_attributes(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap",
            user_id=admin.id,
            attributes={"capabilityLevel": "L3"},
        )

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["items"][0]["level"] == "L3"

    async def test_capability_level_defaults_to_l1(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap",
            user_id=admin.id,
        )

        resp = await client.get(
            "/api/v1/reports/bpm/capability-heatmap",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert data["items"][0]["level"] == "L1"


# ---------------------------------------------------------------------------
# Element-Application Map
# ---------------------------------------------------------------------------


class TestProcessOrganizationMatrix:
    async def test_empty_matrix(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-organization-matrix",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == {"rows": [], "columns": [], "cells": []}

    async def test_matrix_from_step_links(self, client, db, bpm_env):
        """Cells come from the M:N step ↔ Organization junction, grouped per
        (process, org) pair with the executed steps embedded."""
        from app.models.process_element import ProcessElement, ProcessElementOrganization

        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="O2C", user_id=admin.id)
        sales = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        finance = await create_card(db, card_type="Organization", name="Finance", user_id=admin.id)

        quote = ProcessElement(
            process_id=proc.id,
            bpmn_element_id="task_quote",
            element_type="task",
            name="Create Quote",
            lane_name="Sales",
            sequence_order=0,
        )
        invoice = ProcessElement(
            process_id=proc.id,
            bpmn_element_id="task_invoice",
            element_type="task",
            name="Send Invoice",
            sequence_order=1,
        )
        db.add_all([quote, invoice])
        await db.flush()
        db.add_all(
            [
                ProcessElementOrganization(element_id=quote.id, organization_id=sales.id),
                ProcessElementOrganization(element_id=quote.id, organization_id=finance.id),
                ProcessElementOrganization(element_id=invoice.id, organization_id=finance.id),
            ]
        )
        await db.flush()

        resp = await client.get(
            "/api/v1/reports/bpm/process-organization-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()

        assert [r["name"] for r in data["rows"]] == ["O2C"]
        assert [c["name"] for c in data["columns"]] == ["Finance", "Sales"]
        assert len(data["cells"]) == 2  # one per (process, org) pair

        by_org = {c["organization_id"]: c for c in data["cells"]}
        finance_cell = by_org[str(finance.id)]
        assert {s["element_name"] for s in finance_cell["steps"]} == {
            "Create Quote",
            "Send Invoice",
        }
        sales_cell = by_org[str(sales.id)]
        assert [s["element_name"] for s in sales_cell["steps"]] == ["Create Quote"]
        assert sales_cell["steps"][0]["lane_name"] == "Sales"

    async def test_card_relations_are_ignored(self, client, db, bpm_env):
        """Only step links feed the matrix — a relProcessToOrg card relation
        alone yields no rows (execution-only report)."""
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        await create_relation(db, type_key="relProcessToOrg", source_id=proc.id, target_id=org.id)

        resp = await client.get(
            "/api/v1/reports/bpm/process-organization-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        assert resp.json() == {"rows": [], "columns": [], "cells": []}

    async def test_permission_denied(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-organization-matrix",
            headers=auth_headers(bpm_env["viewer"]),
        )
        assert resp.status_code == 403


class TestProcessOrganizationMatrixInheritance:
    """Steps inherit the organisations of the pool or lane they sit in."""

    @pytest.fixture
    async def lanes(self, db, bpm_env):
        from app.models.process_element import ProcessElement, ProcessElementOrganization

        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="O2C", user_id=admin.id)
        sales = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        finance = await create_card(db, card_type="Organization", name="Finance", user_id=admin.id)

        def row(bid, etype, name, container, seq):
            return ProcessElement(
                process_id=proc.id,
                bpmn_element_id=bid,
                element_type=etype,
                name=name,
                lane_element_id=container,
                sequence_order=seq,
            )

        rows = {
            "pool": row("Pool", "participant", "Company", None, 10),
            "lane": row("Lane_S", "lane", "Sales lane", "Pool", 11),
            "lane_f": row("Lane_F", "lane", "Finance lane", "Pool", 12),
            "quote": row("t_quote", "task", "Create Quote", "Lane_S", 1),
            "gateway": row("gw", "exclusiveGateway", None, "Lane_S", 2),
            "blank": row("ev", "endEvent", "  ", "Lane_S", 3),
            "invoice": row("t_invoice", "task", "Send Invoice", "Lane_F", 0),
            "data": row("d", "dataObjectReference", "Order", "Lane_S", 4),
        }
        db.add_all(rows.values())
        await db.flush()
        links = [
            (rows["lane"], sales),
            (rows["pool"], finance),
            # Own link equal to an inherited one: listed once, as own.
            (rows["quote"], sales),
            # The gateway's own link is listed even unnamed.
            (rows["gateway"], finance),
        ]
        db.add_all(
            [ProcessElementOrganization(element_id=e.id, organization_id=o.id) for e, o in links]
        )
        await db.flush()
        return {"admin": admin, "proc": proc, "sales": sales, "finance": finance}

    async def _matrix(self, client, user):
        resp = await client.get(
            "/api/v1/reports/bpm/process-organization-matrix", headers=auth_headers(user)
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def test_inherited_entries_are_flagged_and_deduplicated(self, client, lanes):
        data = await self._matrix(client, lanes["admin"])
        by_org = {c["organization_id"]: c for c in data["cells"]}
        sales_steps = [
            (s["element_name"], s["inherited"], s["from_name"], s["from_type"])
            for s in by_org[str(lanes["sales"].id)]["steps"]
        ]
        # Own wins over inherited for the same step; the unnamed gateway and
        # the blank-named event inherit nothing; the data object never does.
        assert sales_steps == [("Create Quote", False, None, None)]
        finance_steps = [
            (s["element_name"], s["inherited"], s["from_name"], s["from_type"])
            for s in by_org[str(lanes["finance"].id)]["steps"]
        ]
        assert finance_steps == [
            ("Send Invoice", True, "Company", "participant"),
            (None, False, None, None),
        ]

    async def test_a_lane_is_never_a_step(self, client, lanes):
        data = await self._matrix(client, lanes["admin"])
        names = {s["element_name"] for c in data["cells"] for s in c["steps"]}
        types = {s["element_type"] for c in data["cells"] for s in c["steps"]}
        assert not names & {"Company", "Sales lane", "Finance lane", "Order"}
        assert not types & {"lane", "participant", "dataObjectReference"}

    async def test_a_lane_link_alone_makes_a_cell_for_its_named_steps(self, client, db, lanes):
        from sqlalchemy import delete

        from app.models.process_element import ProcessElement, ProcessElementOrganization

        # Drop the quote's own link: it now only inherits Sales from its lane.
        quote_id = (
            await db.execute(
                select(ProcessElement.id).where(ProcessElement.bpmn_element_id == "t_quote")
            )
        ).scalar_one()
        await db.execute(
            delete(ProcessElementOrganization).where(
                ProcessElementOrganization.element_id == quote_id
            )
        )
        await db.flush()
        data = await self._matrix(client, lanes["admin"])
        by_org = {c["organization_id"]: c for c in data["cells"]}
        assert [
            (s["element_name"], s["inherited"], s["from_name"], s["from_type"])
            for s in by_org[str(lanes["sales"].id)]["steps"]
        ] == [("Create Quote", True, "Sales lane", "lane")]
        assert [c["name"] for c in data["columns"]] == ["Finance", "Sales"]

    async def test_a_hidden_organization_is_absent(self, client, db, lanes):
        from app.services.permission_service import PermissionService

        await create_role(
            db,
            key="restricted",
            label="Restricted",
            permissions={"reports.bpm_dashboard": True, "inventory.view": True},
        )
        await create_card_type(
            db, key="Team", label="Team", role_permissions={"restricted": {"inventory.view": False}}
        )
        PermissionService.invalidate_type_permission_cache()
        from app.models.process_element import ProcessElement, ProcessElementOrganization

        team = await create_card(db, card_type="Team", name="Secret Team")
        lane_f = (
            await db.execute(
                select(ProcessElement).where(ProcessElement.bpmn_element_id == "Lane_F")
            )
        ).scalar_one()
        db.add(ProcessElementOrganization(element_id=lane_f.id, organization_id=team.id))
        await db.flush()
        reader = await create_user(db, email="restricted@test.com", role="restricted")

        admin_data = await self._matrix(client, lanes["admin"])
        assert str(team.id) in {c["organization_id"] for c in admin_data["cells"]}

        data = await self._matrix(client, reader)
        assert str(team.id) not in str(data) and "Secret Team" not in str(data)
        # The invoice's nearest linked container is its lane, whose card is
        # hidden: the reader is not shown the pool's Finance in its place.
        finance_cell = next(
            c for c in data["cells"] if c["organization_id"] == str(lanes["finance"].id)
        )
        assert "Send Invoice" not in {s["element_name"] for s in finance_cell["steps"]}


class TestElementApplicationMap:
    async def test_empty_map(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/element-application-map",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_map_with_linked_elements(self, client, db, bpm_env):
        from app.models.process_element import ProcessElement

        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        elem = ProcessElement(
            process_id=proc.id,
            bpmn_element_id="task_1",
            element_type="userTask",
            name="Update Customer",
            application_id=app.id,
            sequence_order=0,
        )
        db.add(elem)
        await db.flush()

        resp = await client.get(
            "/api/v1/reports/bpm/element-application-map",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 1
        assert data[0]["application_name"] == "CRM"
        assert len(data[0]["elements"]) == 1
        assert data[0]["elements"][0]["element_name"] == "Update Customer"
        assert data[0]["elements"][0]["process_name"] == "Flow"

    async def test_map_groups_by_application(self, client, db, bpm_env):
        """Multiple elements linked to the same app are grouped."""
        from app.models.process_element import ProcessElement

        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="ERP", user_id=admin.id)
        for i, name in enumerate(["Create Order", "Send Invoice"]):
            db.add(
                ProcessElement(
                    process_id=proc.id,
                    bpmn_element_id=f"task_{i}",
                    element_type="task",
                    name=name,
                    application_id=app.id,
                    sequence_order=i,
                )
            )
        await db.flush()

        resp = await client.get(
            "/api/v1/reports/bpm/element-application-map",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert len(data) == 1
        assert len(data[0]["elements"]) == 2


# ---------------------------------------------------------------------------
# Process Map
# ---------------------------------------------------------------------------


class TestProcessMap:
    async def test_empty_map(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {
            "items": [],
            "organizations": [],
            "business_contexts": [],
        }

    async def test_process_with_linked_app(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Order", user_id=admin.id)
        app = await create_card(
            db,
            card_type="Application",
            name="CRM",
            user_id=admin.id,
            attributes={"costTotalAnnual": 50000},
        )
        await create_relation(db, type_key="relProcessToApp", source_id=proc.id, target_id=app.id)

        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 1
        item = data["items"][0]
        assert item["app_count"] == 1
        assert item["total_cost"] == 50000
        assert len(item["apps"]) == 1
        assert item["apps"][0]["name"] == "CRM"

    async def test_process_with_org_and_context(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        ctx = await create_card(db, card_type="BusinessContext", name="CJ", user_id=admin.id)
        await create_relation(db, type_key="relProcessToOrg", source_id=proc.id, target_id=org.id)
        await create_relation(
            db,
            type_key="relProcessToBizCtx",
            source_id=proc.id,
            target_id=ctx.id,
        )

        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(admin),
        )
        data = resp.json()
        item = data["items"][0]
        assert str(org.id) in item["org_ids"]
        assert str(ctx.id) in item["ctx_ids"]
        assert len(data["organizations"]) == 1
        assert len(data["business_contexts"]) == 1

    async def test_process_with_data_object(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        dobj = await create_card(db, card_type="DataObject", name="Customer", user_id=admin.id)
        await create_relation(
            db,
            type_key="relProcessToDataObj",
            source_id=proc.id,
            target_id=dobj.id,
        )

        resp = await client.get(
            "/api/v1/reports/bpm/process-map",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert len(data["items"][0]["data_objects"]) == 1
        assert data["items"][0]["data_objects"][0]["name"] == "Customer"


# ---------------------------------------------------------------------------
# Value Stream Matrix
# ---------------------------------------------------------------------------


class TestValueStreamMatrix:
    async def test_empty_matrix(self, client, bpm_env):
        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(bpm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data == {
            "contexts": [],
            "organizations": [],
            "cells": {},
            "unassigned": [],
        }

    async def test_process_assigned_to_org_and_context(self, client, db, bpm_env):
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        ctx = await create_card(
            db,
            card_type="BusinessContext",
            name="Value Stream 1",
            user_id=admin.id,
            attributes={"subtype": "valueStream"},
        )
        # Subtype must be set on the card itself
        from sqlalchemy import update

        from app.models.card import Card

        await db.execute(update(Card).where(Card.id == ctx.id).values(subtype="valueStream"))
        await db.flush()

        await create_relation(db, type_key="relProcessToOrg", source_id=proc.id, target_id=org.id)
        await create_relation(
            db,
            type_key="relProcessToBizCtx",
            source_id=proc.id,
            target_id=ctx.id,
        )

        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["organizations"]) == 1
        assert len(data["contexts"]) == 1
        # Process should be in the cell at (org, ctx) intersection
        org_id = str(org.id)
        ctx_id = str(ctx.id)
        assert org_id in data["cells"]
        assert ctx_id in data["cells"][org_id]
        assert len(data["cells"][org_id][ctx_id]) == 1

    async def test_unassigned_process(self, client, db, bpm_env):
        """Processes without org/context relations go into unassigned."""
        admin = bpm_env["admin"]
        await create_card(db, card_type="BusinessProcess", name="Orphan", user_id=admin.id)

        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(admin),
        )
        data = resp.json()
        assert len(data["unassigned"]) == 1
        assert data["unassigned"][0]["name"] == "Orphan"

    async def test_org_only_goes_to_none_context(self, client, db, bpm_env):
        """Process with org but no context assigned to __none__."""
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        await create_relation(db, type_key="relProcessToOrg", source_id=proc.id, target_id=org.id)

        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(admin),
        )
        data = resp.json()
        org_id = str(org.id)
        assert org_id in data["cells"]
        assert "__none__" in data["cells"][org_id]

    async def test_hierarchy_propagation(self, client, db, bpm_env):
        """Child processes inherit parent cell assignment."""
        admin = bpm_env["admin"]
        parent = await create_card(db, card_type="BusinessProcess", name="Parent", user_id=admin.id)
        await create_card(
            db,
            card_type="BusinessProcess",
            name="Child",
            user_id=admin.id,
            parent_id=parent.id,
        )
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        # Only parent has the org relation — child should inherit
        await create_relation(db, type_key="relProcessToOrg", source_id=parent.id, target_id=org.id)

        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(admin),
        )
        data = resp.json()
        org_id = str(org.id)
        # Both parent and child should appear in the cell
        cell_items = data["cells"][org_id]["__none__"]
        names = {item["name"] for item in cell_items}
        assert "Parent" in names
        assert "Child" in names

    async def test_process_with_app_relation(self, client, db, bpm_env):
        """Processes in matrix should include linked apps."""
        admin = bpm_env["admin"]
        proc = await create_card(db, card_type="BusinessProcess", name="Flow", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        org = await create_card(db, card_type="Organization", name="Sales", user_id=admin.id)
        await create_relation(db, type_key="relProcessToOrg", source_id=proc.id, target_id=org.id)
        await create_relation(db, type_key="relProcessToApp", source_id=proc.id, target_id=app.id)

        resp = await client.get(
            "/api/v1/reports/bpm/value-stream-matrix",
            headers=auth_headers(admin),
        )
        data = resp.json()
        org_id = str(org.id)
        cell_items = data["cells"][org_id]["__none__"]
        assert len(cell_items[0]["apps"]) == 1
        assert cell_items[0]["apps"][0]["name"] == "CRM"


# ---------------------------------------------------------------------------
# Process map: costs
# ---------------------------------------------------------------------------


class TestProcessMapRedactsCosts:
    """The map carries each linked application's whole attribute bag and a cost
    rollup; `reports.bpm_dashboard` says nothing about money."""

    @pytest.fixture
    async def env(self, db):
        from app.core.permissions import VIEWER_PERMISSIONS
        from app.models.stakeholder import Stakeholder
        from tests.conftest import create_stakeholder_role_def

        assert VIEWER_PERMISSIONS["reports.bpm_dashboard"] is True
        assert VIEWER_PERMISSIONS["costs.view"] is False
        await create_role(db, key="admin", permissions={"*": True})
        await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)

        def schema(cost, other):
            fields = [{"key": cost, "type": "cost"}, {"key": other, "type": "text"}]
            return [{"section": "g", "fields": fields}]

        await create_card_type(
            db,
            key="BusinessProcess",
            has_hierarchy=True,
            fields_schema=schema("costRun", "maturity"),
        )
        await create_card_type(
            db, key="Application", fields_schema=schema("costTotalAnnual", "tier")
        )
        for key, source, target in (
            ("relProcessToApp", "BusinessProcess", "Application"),
            ("relAppServes", "Application", "BusinessProcess"),
        ):
            await create_relation_type(
                db,
                key=key,
                source_type_key=source,
                target_type_key=target,
                attributes_schema=[
                    {"key": "relCost", "type": "cost"},
                    {"key": "note", "type": "text"},
                ],
            )
        await create_stakeholder_role_def(
            db, key="responsible", permissions={"card.view": True, "card.view_costs": True}
        )
        users = {
            "admin": await create_user(db, email="admin@test.com", role="admin"),
            "viewer": await create_user(db, email="viewer@test.com", role="viewer"),
            "owner": await create_user(db, email="owner@test.com", role="viewer"),
        }
        proc = await create_card(
            db,
            card_type="BusinessProcess",
            name="Order",
            attributes={"costRun": 7, "maturity": "managed"},
        )
        crm = await create_card(
            db, name="CRM", attributes={"costTotalAnnual": 50000, "tier": "gold"}
        )
        erp = await create_card(
            db, name="ERP", attributes={"costTotalAnnual": 300, "tier": "silver"}
        )
        # One relation starts at the process, the other at the application: a
        # relation's costs follow the card it starts from.
        await create_relation(
            db,
            type_key="relProcessToApp",
            source_id=proc.id,
            target_id=erp.id,
            attributes={"relCost": 11, "note": "erp"},
        )
        await create_relation(
            db,
            type_key="relAppServes",
            source_id=crm.id,
            target_id=proc.id,
            attributes={"relCost": 22, "note": "crm"},
        )
        db.add(Stakeholder(card_id=crm.id, user_id=users["owner"].id, role="responsible"))
        await db.flush()
        return users

    @pytest.mark.parametrize(
        ("who", "total", "process", "crm", "erp"),
        [
            (
                "viewer",
                0,
                {"maturity": "managed"},
                ({"tier": "gold"}, {"note": "crm"}),
                ({"tier": "silver"}, {"note": "erp"}),
            ),
            (
                "owner",
                50000,
                {"maturity": "managed"},
                ({"costTotalAnnual": 50000, "tier": "gold"}, {"relCost": 22, "note": "crm"}),
                ({"tier": "silver"}, {"note": "erp"}),
            ),
            (
                "admin",
                50300,
                {"costRun": 7, "maturity": "managed"},
                ({"costTotalAnnual": 50000, "tier": "gold"}, {"relCost": 22, "note": "crm"}),
                ({"costTotalAnnual": 300, "tier": "silver"}, {"relCost": 11, "note": "erp"}),
            ),
        ],
    )
    async def test_each_reader_gets_the_costs_they_may_see(
        self, client, env, who, total, process, crm, erp
    ):
        resp = await client.get("/api/v1/reports/bpm/process-map", headers=auth_headers(env[who]))
        assert resp.status_code == 200, resp.text
        [item] = resp.json()["items"]
        assert item["attributes"] == process
        assert item["app_count"] == 2
        assert item["total_cost"] == total
        apps = {a["name"]: (a["attributes"], a["rel_attributes"]) for a in item["apps"]}
        assert apps == {"CRM": crm, "ERP": erp}
