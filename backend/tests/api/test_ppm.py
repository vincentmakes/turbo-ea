"""Integration tests for the PPM module (status reports, costs, budgets,
risks, tasks, task comments, WBS, and completion).

Tests cover CRUD operations, permission checks, business logic (risk_score
auto-calculation, cost sync, cycle detection, completion averaging), and
edge cases (404s, empty states).
"""

from __future__ import annotations

import uuid

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from tests.conftest import (
    auth_headers,
    create_budget_line,
    create_card,
    create_card_type,
    create_role,
    create_user,
)

BASE = "/api/v1/ppm"


@pytest.fixture
async def ppm_env(db):
    """Prerequisite data for PPM tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="viewer", label="Viewer", permissions={**VIEWER_PERMISSIONS})
    await create_card_type(db, key="Initiative", label="Initiative")
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    card = await create_card(db, card_type="Initiative", name="Test Project", user_id=admin.id)
    return {"admin": admin, "viewer": viewer, "initiative": card, "db": db}


# ── Status Reports ────────────────────────────────────────────────


class TestStatusReports:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/reports",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_report(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "report_date": "2026-03-01",
            "schedule_health": "onTrack",
            "cost_health": "atRisk",
            "scope_health": "offTrack",
            "summary": "Week 1 summary",
            "accomplishments": "Kicked off",
            "next_steps": "Start sprint 2",
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/reports",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["initiative_id"] == init_id
        assert data["report_date"] == "2026-03-01"
        assert data["schedule_health"] == "onTrack"
        assert data["cost_health"] == "atRisk"
        assert data["scope_health"] == "offTrack"
        assert data["summary"] == "Week 1 summary"
        assert data["reporter"]["display_name"] == "Test User"

    async def test_update_report(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/reports",
            json={"report_date": "2026-03-01"},
            headers=auth_headers(ppm_env["admin"]),
        )
        report_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/reports/{report_id}",
            json={"summary": "Updated summary", "schedule_health": "atRisk"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["summary"] == "Updated summary"
        assert resp.json()["schedule_health"] == "atRisk"

    async def test_delete_report(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/reports",
            json={"report_date": "2026-03-01"},
            headers=auth_headers(ppm_env["admin"]),
        )
        report_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/reports/{report_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

        # Verify deleted
        list_resp = await client.get(
            f"{BASE}/initiatives/{init_id}/reports",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert len(list_resp.json()) == 0

    async def test_viewer_can_list_reports(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/reports",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_viewer_cannot_create_report(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/reports",
            json={"report_date": "2026-03-01"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_404_for_bad_initiative(self, client, ppm_env):
        bad_id = str(uuid.uuid4())
        resp = await client.get(
            f"{BASE}/initiatives/{bad_id}/reports",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404

    async def test_update_nonexistent_report(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/reports/{uuid.uuid4()}",
            json={"summary": "nope"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404

    async def test_delete_nonexistent_report(self, client, ppm_env):
        resp = await client.delete(
            f"{BASE}/reports/{uuid.uuid4()}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Cost Lines ────────────────────────────────────────────────────


class TestCostLines:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/costs",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_cost_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "description": "Contractor fees",
            "category": "opex",
            "planned": 10000,
            "actual": 8000,
            "date": "2026-03-15",
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["description"] == "Contractor fees"
        assert data["category"] == "opex"
        assert data["planned"] == 10000
        assert data["actual"] == 8000
        assert data["date"] == "2026-03-15"

    async def test_update_cost_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={"description": "HW", "category": "capex", "actual": 500},
            headers=auth_headers(ppm_env["admin"]),
        )
        cost_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/costs/{cost_id}",
            json={"actual": 750},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["actual"] == 750

    async def test_delete_cost_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={"description": "Temp", "category": "opex"},
            headers=auth_headers(ppm_env["admin"]),
        )
        cost_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/costs/{cost_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_cost_sync_updates_initiative(self, client, ppm_env):
        """Creating cost lines should update the initiative card attributes."""
        init_id = str(ppm_env["initiative"].id)
        await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={
                "description": "Line A",
                "category": "capex",
                "actual": 1000,
            },
            headers=auth_headers(ppm_env["admin"]),
        )
        await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={
                "description": "Line B",
                "category": "opex",
                "actual": 2000,
            },
            headers=auth_headers(ppm_env["admin"]),
        )

        # Fetch the card to check synced attributes
        card_resp = await client.get(
            f"/api/v1/cards/{init_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert card_resp.status_code == 200
        attrs = card_resp.json()["attributes"]
        assert attrs.get("costActual") == 3000

    async def test_404_for_nonexistent_cost(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/costs/{uuid.uuid4()}",
            json={"actual": 1},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Budget Lines ──────────────────────────────────────────────────


class TestBudgetLines:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/budgets",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_budget_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "fiscal_year": 2026,
            "category": "capex",
            "amount": 50000,
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["fiscal_year"] == 2026
        assert data["category"] == "capex"
        assert data["amount"] == 50000

    async def test_update_budget_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "opex", "amount": 10000},
            headers=auth_headers(ppm_env["admin"]),
        )
        budget_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/budgets/{budget_id}",
            json={"amount": 15000},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["amount"] == 15000

    async def test_delete_budget_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 5000},
            headers=auth_headers(ppm_env["admin"]),
        )
        budget_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/budgets/{budget_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_budget_sync_updates_initiative(self, client, ppm_env):
        """Creating budget lines should update the initiative costBudget."""
        init_id = str(ppm_env["initiative"].id)
        await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 20000},
            headers=auth_headers(ppm_env["admin"]),
        )
        await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "opex", "amount": 5000},
            headers=auth_headers(ppm_env["admin"]),
        )

        card_resp = await client.get(
            f"/api/v1/cards/{init_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert card_resp.status_code == 200
        attrs = card_resp.json()["attributes"]
        assert attrs.get("costBudget") == 25000

    async def test_create_with_description(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={
                "fiscal_year": 2026,
                "category": "capex",
                "amount": 1000,
                "description": "SAP licences",
            },
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["description"] == "SAP licences"

    async def test_description_defaults_to_none(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "opex", "amount": 1000},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["description"] is None

    async def test_blank_description_is_stored_as_none(self, client, ppm_env):
        """The API, not only the dialog, turns a blank into "no description"."""
        init_id = str(ppm_env["initiative"].id)
        headers = auth_headers(ppm_env["admin"])
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 1, "description": "  SAP  "},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["description"] == "SAP"
        line_id = resp.json()["id"]
        resp = await client.patch(
            f"{BASE}/budgets/{line_id}", json={"description": "   "}, headers=headers
        )
        assert resp.status_code == 200
        assert resp.json()["description"] is None

    async def test_patch_sets_keeps_and_clears_description(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 1000},
            headers=auth_headers(ppm_env["admin"]),
        )
        budget_id = create_resp.json()["id"]
        url = f"{BASE}/budgets/{budget_id}"
        headers = auth_headers(ppm_env["admin"])

        resp = await client.patch(url, json={"description": "Hardware"}, headers=headers)
        assert resp.status_code == 200
        assert resp.json()["description"] == "Hardware"

        # A patch that does not carry the description leaves it alone.
        resp = await client.patch(url, json={"amount": 2000}, headers=headers)
        assert resp.status_code == 200
        assert resp.json()["amount"] == 2000
        assert resp.json()["description"] == "Hardware"

        resp = await client.patch(url, json={"description": None}, headers=headers)
        assert resp.status_code == 200
        assert resp.json()["description"] is None

    async def test_list_returns_description(self, client, db, ppm_env):
        init = ppm_env["initiative"]
        await create_budget_line(
            db, initiative_id=init.id, fiscal_year=2026, amount=10, description="Partner"
        )
        resp = await client.get(
            f"{BASE}/initiatives/{init.id}/budgets",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert [b["description"] for b in resp.json()] == ["Partner"]

    async def test_several_lines_on_one_fiscal_year_and_category(self, client, ppm_env):
        """Several lines may share FY + category; none is merged or refused.

        Guards against a future uniqueness check: both are stored, listed in
        creation order and summed into the initiative's costBudget.
        """
        init_id = str(ppm_env["initiative"].id)
        headers = auth_headers(ppm_env["admin"])
        bodies = [
            {"fiscal_year": 2026, "category": "capex", "amount": 450, "description": "Licences"},
            {"fiscal_year": 2026, "category": "capex", "amount": 250, "description": "Partner"},
        ]
        ids = []
        for body in bodies:
            resp = await client.post(
                f"{BASE}/initiatives/{init_id}/budgets", json=body, headers=headers
            )
            assert resp.status_code == 200
            ids.append(resp.json()["id"])
        assert ids[0] != ids[1]

        resp = await client.get(f"{BASE}/initiatives/{init_id}/budgets", headers=headers)
        assert resp.status_code == 200
        listed = resp.json()
        assert sorted(b["id"] for b in listed) == sorted(ids)
        assert sorted(b["description"] for b in listed) == ["Licences", "Partner"]
        # Every request in a test shares one transaction, so both rows carry the
        # same created_at here: two reloads must agree on the order regardless.
        # (The id tie-break itself cannot be told apart from row order on two
        # equal rows; the explicit ordering test below covers the other keys.)
        again = await client.get(f"{BASE}/initiatives/{init_id}/budgets", headers=headers)
        assert [b["id"] for b in again.json()] == [b["id"] for b in listed]

        card_resp = await client.get(f"/api/v1/cards/{init_id}", headers=headers)
        assert card_resp.json()["attributes"].get("costBudget") == 700

    async def test_lines_sharing_a_pair_are_listed_oldest_first(self, client, db, ppm_env):
        """fiscal_year, then category, then created_at order the list, before the id.

        Every other key is stamped so that it disagrees with the one under test:
        the later fiscal year and the opex line are the OLDEST rows, so only the
        fiscal_year / category keys can put them after the two capex lines, and
        the older capex line has the larger id, so only created_at can put it
        first.
        """
        from datetime import datetime, timezone

        init = ppm_env["initiative"]
        a = await create_budget_line(db, initiative_id=init.id, fiscal_year=2026, amount=1)
        b = await create_budget_line(db, initiative_id=init.id, fiscal_year=2026, amount=2)
        opex = await create_budget_line(
            db, initiative_id=init.id, fiscal_year=2026, category="opex", amount=4
        )
        later = await create_budget_line(db, initiative_id=init.id, fiscal_year=2027, amount=3)
        older, newer = (a, b) if a.id > b.id else (b, a)
        older.description, older.created_at = "Older", datetime(2026, 1, 1, tzinfo=timezone.utc)
        newer.description, newer.created_at = "Newer", datetime(2026, 2, 1, tzinfo=timezone.utc)
        opex.description, opex.created_at = "Opex", datetime(2025, 6, 1, tzinfo=timezone.utc)
        later.description, later.created_at = "Next year", datetime(2025, 1, 1, tzinfo=timezone.utc)
        await db.flush()

        resp = await client.get(
            f"{BASE}/initiatives/{init.id}/budgets",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert [line["description"] for line in resp.json()] == [
            "Older",
            "Newer",
            "Opex",
            "Next year",
        ]

    async def test_404_for_nonexistent_budget(self, client, ppm_env):
        resp = await client.delete(
            f"{BASE}/budgets/{uuid.uuid4()}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Has Costs ─────────────────────────────────────────────────────


class TestHasCosts:
    async def test_returns_false_when_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/has-costs",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["has_budget_lines"] is False
        assert data["has_cost_lines"] is False

    async def test_returns_true_after_cost_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={"description": "Licence", "category": "opex", "actual": 100},
            headers=auth_headers(ppm_env["admin"]),
        )
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/has-costs",
            headers=auth_headers(ppm_env["admin"]),
        )
        data = resp.json()
        assert data["has_cost_lines"] is True
        assert data["has_budget_lines"] is False

    async def test_returns_true_after_budget_line(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 1000},
            headers=auth_headers(ppm_env["admin"]),
        )
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/has-costs",
            headers=auth_headers(ppm_env["admin"]),
        )
        data = resp.json()
        assert data["has_budget_lines"] is True
        assert data["has_cost_lines"] is False

    async def test_404_for_bad_initiative(self, client, ppm_env):
        resp = await client.get(
            f"{BASE}/initiatives/{uuid.uuid4()}/has-costs",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Risks ─────────────────────────────────────────────────────────


class TestRisks:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/risks",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_risk(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "title": "Key person dependency",
            "description": "Single point of failure",
            "probability": 4,
            "impact": 5,
            "mitigation": "Cross-train team members",
            "status": "open",
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "Key person dependency"
        assert data["probability"] == 4
        assert data["impact"] == 5
        assert data["risk_score"] == 20  # 4 * 5
        assert data["status"] == "open"

    async def test_risk_score_auto_calculation(self, client, ppm_env):
        """risk_score should be probability * impact on create."""
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Budget risk", "probability": 2, "impact": 3},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.json()["risk_score"] == 6

    async def test_risk_score_recalculated_on_update(self, client, ppm_env):
        """Updating probability or impact should recompute risk_score."""
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Scope creep", "probability": 3, "impact": 3},
            headers=auth_headers(ppm_env["admin"]),
        )
        risk_id = create_resp.json()["id"]
        assert create_resp.json()["risk_score"] == 9

        resp = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"probability": 5},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["risk_score"] == 15  # 5 * 3

    async def test_update_risk(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Risk A"},
            headers=auth_headers(ppm_env["admin"]),
        )
        risk_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"status": "mitigated", "mitigation": "Resolved"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "mitigated"

    async def test_delete_risk(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Temporary risk"},
            headers=auth_headers(ppm_env["admin"]),
        )
        risk_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/risks/{risk_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_risk_with_owner(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        owner_id = str(ppm_env["admin"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Owned risk", "owner_id": owner_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["owner_id"] == owner_id
        assert data["owner_name"] == "Test User"

    async def test_404_for_nonexistent_risk(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/risks/{uuid.uuid4()}",
            json={"title": "nope"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Tasks ─────────────────────────────────────────────────────────


class TestTasks:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/tasks",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_task(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "title": "Design review",
            "description": "Review architecture docs",
            "status": "todo",
            "priority": "high",
            "due_date": "2026-04-01",
            "tags": ["architecture"],
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "Design review"
        assert data["status"] == "todo"
        assert data["priority"] == "high"
        assert data["due_date"] == "2026-04-01"
        assert data["tags"] == ["architecture"]
        assert data["comment_count"] == 0

    async def test_update_task_status(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Implement feature"},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"status": "in_progress"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "in_progress"

    async def test_delete_task(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Temp task"},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/tasks/{task_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_task_with_assignee(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        assignee_id = str(ppm_env["admin"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Assigned task", "assignee_id": assignee_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["assignee_id"] == assignee_id
        assert data["assignee_name"] == "Test User"

    async def test_404_for_nonexistent_task(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/tasks/{uuid.uuid4()}",
            json={"title": "nope"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Task Comments ─────────────────────────────────────────────────


class TestTaskComments:
    async def _create_task(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Comment test task"},
            headers=auth_headers(ppm_env["admin"]),
        )
        return resp.json()["id"]

    async def test_list_empty(self, client, ppm_env):
        task_id = await self._create_task(client, ppm_env)
        resp = await client.get(
            f"{BASE}/tasks/{task_id}/comments",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_comment(self, client, ppm_env):
        task_id = await self._create_task(client, ppm_env)
        resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Looks good!"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["content"] == "Looks good!"
        assert data["user_id"] == str(ppm_env["admin"].id)
        assert data["user_display_name"] == "Test User"

    async def test_update_own_comment(self, client, db, ppm_env):
        """A member who authored a comment can update it."""
        await create_role(
            db,
            key="member",
            label="Member",
            permissions={"ppm.view": True, "ppm.manage": True},
        )
        member = await create_user(db, email="member@test.com", role="member")
        task_id = await self._create_task(client, ppm_env)

        create_resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Original"},
            headers=auth_headers(member),
        )
        comment_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/task-comments/{comment_id}",
            json={"content": "Edited"},
            headers=auth_headers(member),
        )
        assert resp.status_code == 200
        assert resp.json()["content"] == "Edited"

    async def test_admin_can_edit_others_comment(self, client, db, ppm_env):
        """Admin (ppm.manage) can edit any comment."""
        await create_role(
            db,
            key="member",
            label="Member",
            permissions={"ppm.view": True, "ppm.manage": True},
        )
        member = await create_user(db, email="member@test.com", role="member")
        task_id = await self._create_task(client, ppm_env)

        create_resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Member comment"},
            headers=auth_headers(member),
        )
        comment_id = create_resp.json()["id"]

        # Admin edits member's comment
        resp = await client.patch(
            f"{BASE}/task-comments/{comment_id}",
            json={"content": "Admin-edited"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["content"] == "Admin-edited"

    async def test_viewer_cannot_edit_others_comment(self, client, ppm_env):
        """Viewer (no ppm.manage) cannot edit another user's comment."""
        task_id = await self._create_task(client, ppm_env)

        create_resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Admin comment"},
            headers=auth_headers(ppm_env["admin"]),
        )
        comment_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/task-comments/{comment_id}",
            json={"content": "Hacked"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_delete_own_comment(self, client, ppm_env):
        task_id = await self._create_task(client, ppm_env)
        create_resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Delete me"},
            headers=auth_headers(ppm_env["admin"]),
        )
        comment_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/task-comments/{comment_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_viewer_cannot_delete_others_comment(self, client, ppm_env):
        task_id = await self._create_task(client, ppm_env)
        create_resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "Protected"},
            headers=auth_headers(ppm_env["admin"]),
        )
        comment_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/task-comments/{comment_id}",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_comment_on_nonexistent_task(self, client, ppm_env):
        resp = await client.post(
            f"{BASE}/tasks/{uuid.uuid4()}/comments",
            json={"content": "orphan"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404

    async def test_404_for_nonexistent_comment(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/task-comments/{uuid.uuid4()}",
            json={"content": "nope"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404

    async def test_task_comment_count(self, client, ppm_env):
        """The task's comment_count should reflect the number of comments."""
        init_id = str(ppm_env["initiative"].id)
        task_id = await self._create_task(client, ppm_env)

        for i in range(3):
            await client.post(
                f"{BASE}/tasks/{task_id}/comments",
                json={"content": f"Comment {i}"},
                headers=auth_headers(ppm_env["admin"]),
            )

        # Get the task list and check comment_count
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/tasks",
            headers=auth_headers(ppm_env["admin"]),
        )
        tasks = resp.json()
        task = next(t for t in tasks if t["id"] == task_id)
        assert task["comment_count"] == 3


# ── WBS (Work Breakdown Structure) ────────────────────────────────


class TestWbs:
    async def test_list_empty(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/wbs",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_create_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        payload = {
            "title": "Phase 1 - Discovery",
            "description": "Initial research",
            "start_date": "2026-03-01",
            "end_date": "2026-04-30",
            "sort_order": 1,
            "is_milestone": False,
            "completion": 25.0,
        }
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json=payload,
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "Phase 1 - Discovery"
        assert data["completion"] == 25.0
        assert data["parent_id"] is None
        assert data["task_count"] == 0
        assert data["progress"] == 0

    async def test_create_child_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        parent_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Phase 1"},
            headers=auth_headers(ppm_env["admin"]),
        )
        parent_id = parent_resp.json()["id"]

        child_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Phase 1.1", "parent_id": parent_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert child_resp.status_code == 200
        assert child_resp.json()["parent_id"] == parent_id

    async def test_update_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Phase 1"},
            headers=auth_headers(ppm_env["admin"]),
        )
        wbs_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/wbs/{wbs_id}",
            json={"title": "Phase 1 (Updated)", "completion": 50.0},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["title"] == "Phase 1 (Updated)"
        assert resp.json()["completion"] == 50.0

    async def test_delete_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Temp"},
            headers=auth_headers(ppm_env["admin"]),
        )
        wbs_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/wbs/{wbs_id}",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 204

    async def test_cycle_detection_self_parent(self, client, ppm_env):
        """A WBS item cannot be its own parent."""
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Cycle test"},
            headers=auth_headers(ppm_env["admin"]),
        )
        wbs_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/wbs/{wbs_id}",
            json={"parent_id": wbs_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert "own parent" in resp.json()["detail"].lower()

    async def test_cycle_detection_indirect(self, client, ppm_env):
        """Detect an indirect cycle (A -> B -> C, then C -> A)."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])

        a_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "A"},
            headers=hdrs,
        )
        a_id = a_resp.json()["id"]

        b_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "B", "parent_id": a_id},
            headers=hdrs,
        )
        b_id = b_resp.json()["id"]

        c_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "C", "parent_id": b_id},
            headers=hdrs,
        )
        c_id = c_resp.json()["id"]

        # Try to set A's parent to C — creates a cycle
        resp = await client.patch(
            f"{BASE}/wbs/{a_id}",
            json={"parent_id": c_id},
            headers=hdrs,
        )
        assert resp.status_code == 400
        assert "circular" in resp.json()["detail"].lower()

    async def test_parent_must_be_in_same_initiative(self, client, db, ppm_env):
        """Parent WBS must belong to the same initiative."""
        admin = ppm_env["admin"]
        other_card = await create_card(
            db,
            card_type="Initiative",
            name="Other Project",
            user_id=admin.id,
        )
        init_id = str(ppm_env["initiative"].id)
        other_id = str(other_card.id)
        hdrs = auth_headers(admin)

        # Create WBS in other initiative
        other_wbs_resp = await client.post(
            f"{BASE}/initiatives/{other_id}/wbs",
            json={"title": "Other WBS"},
            headers=hdrs,
        )
        other_wbs_id = other_wbs_resp.json()["id"]

        # Try to create WBS in first initiative with parent from other
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Cross-init child", "parent_id": other_wbs_id},
            headers=hdrs,
        )
        assert resp.status_code == 400
        assert "not found" in resp.json()["detail"].lower()

    async def test_404_for_nonexistent_wbs(self, client, ppm_env):
        resp = await client.patch(
            f"{BASE}/wbs/{uuid.uuid4()}",
            json={"title": "nope"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404

    async def test_wbs_with_assignee(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        assignee_id = str(ppm_env["admin"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Assigned WBS", "assignee_id": assignee_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["assignee_id"] == assignee_id
        assert data["assignee_name"] == "Test User"

    async def test_wbs_milestone(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Go-Live", "is_milestone": True},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["is_milestone"] is True


# ── WBS date rollup from tasks ────────────────────────────────────


class TestWbsDateRollup:
    """A WBS work package's start_date / end_date must widen to encompass
    all tasks underneath. Widen-only — never narrow a manually-set range —
    and the rule is a no-op for WBS items that have no tasks."""

    async def _create_wbs(self, client, hdrs, init_id, **kwargs):
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json=kwargs,
            headers=hdrs,
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def _create_task(self, client, hdrs, init_id, **kwargs):
        body = {"title": "T"}
        body.update(kwargs)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json=body,
            headers=hdrs,
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def _get_wbs(self, client, hdrs, init_id, wbs_id):
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/wbs",
            headers=hdrs,
        )
        assert resp.status_code == 200
        return next(w for w in resp.json() if w["id"] == wbs_id)

    async def test_create_task_outside_wbs_range_widens_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="WP",
            start_date="2026-03-10",
            end_date="2026-03-20",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-05",
            due_date="2026-03-25",
        )
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["start_date"] == "2026-03-05"
        assert updated["end_date"] == "2026-03-25"

    async def test_patch_task_due_extends_wbs_end(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        task = await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-12",
            due_date="2026-03-15",
        )
        # WBS now matches the task (Mar 12 – Mar 15).
        resp = await client.patch(
            f"{BASE}/tasks/{task['id']}",
            json={"due_date": "2026-03-30"},
            headers=hdrs,
        )
        assert resp.status_code == 200
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["start_date"] == "2026-03-12"
        assert updated["end_date"] == "2026-03-30"

    async def test_patch_task_start_extends_wbs_start(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        task = await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-12",
            due_date="2026-03-15",
        )
        resp = await client.patch(
            f"{BASE}/tasks/{task['id']}",
            json={"start_date": "2026-03-01"},
            headers=hdrs,
        )
        assert resp.status_code == 200
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["start_date"] == "2026-03-01"
        assert updated["end_date"] == "2026-03-15"

    async def test_task_move_inside_shrinks_wbs(self, client, ppm_env):
        """Moving a task to a tighter range shrinks the WBS to the new bounds."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        task = await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-05",
            due_date="2026-03-25",
        )
        # WBS is now exactly the task's range.
        widened = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert widened["start_date"] == "2026-03-05"
        assert widened["end_date"] == "2026-03-25"
        # Move the task inward — WBS shrinks to match.
        resp = await client.patch(
            f"{BASE}/tasks/{task['id']}",
            json={"start_date": "2026-03-13", "due_date": "2026-03-17"},
            headers=hdrs,
        )
        assert resp.status_code == 200
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["start_date"] == "2026-03-13"
        assert updated["end_date"] == "2026-03-17"

    async def test_patch_unrelated_field_is_noop(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="WP",
            start_date="2026-03-10",
            end_date="2026-03-20",
        )
        task = await self._create_task(client, hdrs, init_id, wbs_id=wbs["id"], title="Original")
        resp = await client.patch(
            f"{BASE}/tasks/{task['id']}",
            json={"title": "Renamed"},
            headers=hdrs,
        )
        assert resp.status_code == 200
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["start_date"] == "2026-03-10"
        assert updated["end_date"] == "2026-03-20"

    async def test_empty_wbs_keeps_user_dates(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        empty_wbs = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="Empty WP",
            start_date="2026-03-10",
            end_date="2026-03-20",
        )
        other_wbs = await self._create_wbs(client, hdrs, init_id, title="Other WP")
        # Add a task on the OTHER wbs with extreme dates — must not affect the empty one.
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=other_wbs["id"],
            start_date="2026-01-01",
            due_date="2026-12-31",
        )
        empty_after = await self._get_wbs(client, hdrs, init_id, empty_wbs["id"])
        assert empty_after["start_date"] == "2026-03-10"
        assert empty_after["end_date"] == "2026-03-20"

    async def test_delete_only_task_keeps_last_dates(self, client, ppm_env):
        """Deleting the *only* task on a WBS leaves the WBS dates as they
        last were — the rule is ignored when there are no tasks."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        task = await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-05",
            due_date="2026-03-25",
        )
        # WBS now matches the task's range.
        widened = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert widened["start_date"] == "2026-03-05"
        assert widened["end_date"] == "2026-03-25"
        # Delete the only task — WBS keeps its last computed dates.
        resp = await client.delete(
            f"{BASE}/tasks/{task['id']}",
            headers=hdrs,
        )
        assert resp.status_code == 204
        after_delete = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert after_delete["start_date"] == "2026-03-05"
        assert after_delete["end_date"] == "2026-03-25"

    async def test_delete_outer_task_shrinks_wbs(self, client, ppm_env):
        """When one of several tasks is deleted, the WBS shrinks to the
        bounds of the remaining tasks."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        outer = await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-05",
            due_date="2026-03-25",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            start_date="2026-03-10",
            due_date="2026-03-20",
        )
        before = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert before["start_date"] == "2026-03-05"
        assert before["end_date"] == "2026-03-25"
        resp = await client.delete(
            f"{BASE}/tasks/{outer['id']}",
            headers=hdrs,
        )
        assert resp.status_code == 204
        after = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert after["start_date"] == "2026-03-10"
        assert after["end_date"] == "2026-03-20"

    async def test_cascades_up_parent_chain(self, client, ppm_env):
        """Adding a task on a leaf WBS widens its parent and grandparent."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        grandparent = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="GP",
            start_date="2026-03-10",
            end_date="2026-03-20",
        )
        parent = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="P",
            parent_id=grandparent["id"],
            start_date="2026-03-12",
            end_date="2026-03-18",
        )
        leaf = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="L",
            parent_id=parent["id"],
            start_date="2026-03-13",
            end_date="2026-03-15",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=leaf["id"],
            start_date="2026-03-01",
            due_date="2026-03-31",
        )
        leaf_after = await self._get_wbs(client, hdrs, init_id, leaf["id"])
        parent_after = await self._get_wbs(client, hdrs, init_id, parent["id"])
        gp_after = await self._get_wbs(client, hdrs, init_id, grandparent["id"])
        assert leaf_after["start_date"] == "2026-03-01"
        assert leaf_after["end_date"] == "2026-03-31"
        assert parent_after["start_date"] == "2026-03-01"
        assert parent_after["end_date"] == "2026-03-31"
        assert gp_after["start_date"] == "2026-03-01"
        assert gp_after["end_date"] == "2026-03-31"

    async def test_parent_shrinks_to_children_bounds(self, client, ppm_env):
        """Parent with a manually wider range than its child's task collapses
        to the child's task bounds, since the rule is bidirectional."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        parent = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="P",
            start_date="2026-01-01",
            end_date="2026-12-31",
        )
        child = await self._create_wbs(
            client,
            hdrs,
            init_id,
            title="C",
            parent_id=parent["id"],
            start_date="2026-06-01",
            end_date="2026-06-30",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=child["id"],
            start_date="2026-06-10",
            due_date="2026-06-20",
        )
        # Child shrinks to its task bounds; parent shrinks to its child's bounds.
        child_after = await self._get_wbs(client, hdrs, init_id, child["id"])
        parent_after = await self._get_wbs(client, hdrs, init_id, parent["id"])
        assert child_after["start_date"] == "2026-06-10"
        assert child_after["end_date"] == "2026-06-20"
        assert parent_after["start_date"] == "2026-06-10"
        assert parent_after["end_date"] == "2026-06-20"


# ── Completion ────────────────────────────────────────────────────


class TestCompletion:
    async def test_zero_with_no_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/completion",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json() == {"completion": 0, "wbs_count": 0}

    async def test_averages_root_wbs_completions(self, client, ppm_env):
        """Completion is the average of root-level WBS completions."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])

        await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Phase 1", "completion": 80},
            headers=hdrs,
        )
        await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Phase 2", "completion": 40},
            headers=hdrs,
        )

        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/completion",
            headers=hdrs,
        )
        assert resp.status_code == 200
        assert resp.json()["completion"] == 60.0  # (80 + 40) / 2
        # The tab tells "no work packages" from a 0% by the count.
        assert resp.json()["wbs_count"] == 2

    async def test_only_root_items_count(self, client, ppm_env):
        """Child WBS items should not directly affect the completion calc."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])

        parent_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Root", "completion": 50},
            headers=hdrs,
        )
        parent_id = parent_resp.json()["id"]

        # Child with 100% should not skew the result
        await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={
                "title": "Child",
                "parent_id": parent_id,
                "completion": 100,
            },
            headers=hdrs,
        )

        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/completion",
            headers=hdrs,
        )
        # Only the root item (50%) is averaged
        assert resp.json()["completion"] == 50.0

    async def test_404_for_bad_initiative(self, client, ppm_env):
        resp = await client.get(
            f"{BASE}/initiatives/{uuid.uuid4()}/completion",
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 404


# ── Duration-weighted completion rollup ───────────────────────────


class TestCompletionDurationWeighting:
    """Tasks contribute to their WBS's completion proportionally to their
    duration in days, not as a flat 1/N fraction. A 5-day task counts
    5x as much as a 1-day task; tasks with no dates default to 1 day."""

    async def _create_wbs(self, client, hdrs, init_id, **kwargs):
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json=kwargs,
            headers=hdrs,
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def _create_task(self, client, hdrs, init_id, **kwargs):
        body = {"title": "T"}
        body.update(kwargs)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json=body,
            headers=hdrs,
        )
        assert resp.status_code == 200, resp.text
        return resp.json()

    async def _get_wbs(self, client, hdrs, init_id, wbs_id):
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/wbs",
            headers=hdrs,
        )
        return next(w for w in resp.json() if w["id"] == wbs_id)

    async def test_short_done_long_open_yields_low_completion(self, client, ppm_env):
        """1 day done out of 5 total days = 20%, not 50% (which a count-
        based ratio of 1-of-2 tasks would have produced)."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="done",
            start_date="2026-03-01",
            due_date="2026-03-01",  # 1 day inclusive
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="todo",
            start_date="2026-03-02",
            due_date="2026-03-05",  # 4 days inclusive
        )
        # PATCH a task so the rollup runs (creation already triggers it,
        # but we re-trigger to make the assertion explicit).
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        # 1 done day / (1 + 4) total days = 20%
        assert updated["completion"] == 20.0

    async def test_long_done_short_open_yields_high_completion(self, client, ppm_env):
        """4 days done out of 5 total = 80% even though only 1-of-2 tasks
        is done, because the long task carries more weight."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="done",
            start_date="2026-03-01",
            due_date="2026-03-04",  # 4 days
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="todo",
            start_date="2026-03-05",
            due_date="2026-03-05",  # 1 day
        )
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["completion"] == 80.0

    async def test_dateless_tasks_each_weight_one_day(self, client, ppm_env):
        """Tasks with no dates default to 1 day each, so a WBS with all
        date-less tasks behaves like the old count-based ratio."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        # 1 done, 3 not done — no dates anywhere.
        await self._create_task(client, hdrs, init_id, wbs_id=wbs["id"], status="done")
        for _ in range(3):
            await self._create_task(client, hdrs, init_id, wbs_id=wbs["id"], status="todo")
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        # 1 day done / 4 total days = 25%
        assert updated["completion"] == 25.0

    async def test_parent_aggregates_subtree_durations(self, client, ppm_env):
        """A parent WBS's completion is the duration-weighted aggregate of
        its whole subtree, not a flat average of its children. A child
        with a single short done task and a child with one long open task
        produce a low parent completion, not 50%."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        parent = await self._create_wbs(client, hdrs, init_id, title="Parent")
        a = await self._create_wbs(client, hdrs, init_id, title="A", parent_id=parent["id"])
        b = await self._create_wbs(client, hdrs, init_id, title="B", parent_id=parent["id"])
        # A: 1-day done task
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=a["id"],
            status="done",
            start_date="2026-03-01",
            due_date="2026-03-01",
        )
        # B: 9-day open task
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=b["id"],
            status="todo",
            start_date="2026-03-02",
            due_date="2026-03-10",
        )
        a_after = await self._get_wbs(client, hdrs, init_id, a["id"])
        b_after = await self._get_wbs(client, hdrs, init_id, b["id"])
        parent_after = await self._get_wbs(client, hdrs, init_id, parent["id"])
        assert a_after["completion"] == 100.0
        assert b_after["completion"] == 0.0
        # Subtree: 1 day done / 10 total days = 10% (NOT (100 + 0)/2 = 50%)
        assert parent_after["completion"] == 10.0

    async def test_in_progress_task_contributes_50_percent(self, client, ppm_env):
        """An `in_progress` task counts at 50% credit, mirroring the
        frontend's task-bar fill. Previously these contributed 0%, which
        produced a WBS at 0% even when work had visibly started."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        # 1 in-progress 4-day task + 1 todo 1-day task
        # → (4 × 0.5 + 1 × 0) / 5 = 40%
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="in_progress",
            start_date="2026-03-01",
            due_date="2026-03-04",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="todo",
            start_date="2026-03-05",
            due_date="2026-03-05",
        )
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["completion"] == 40.0

    async def test_all_in_progress_yields_50_percent(self, client, ppm_env):
        """The previously-broken case: a WBS whose tasks are all
        in_progress used to report 0%; with the fix it reports 50%."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        for _ in range(3):
            await self._create_task(
                client,
                hdrs,
                init_id,
                wbs_id=wbs["id"],
                status="in_progress",
            )
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["completion"] == 50.0

    async def test_mixed_status_durations_aggregate(self, client, ppm_env):
        """Done + in_progress + todo with varying durations: the WBS reports
        the duration-weighted average where done=1.0, in_progress=0.5,
        todo=0.0."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        wbs = await self._create_wbs(client, hdrs, init_id, title="WP")
        # done 2-day + in_progress 4-day + todo 4-day
        # numerator   = 2 × 1.0 + 4 × 0.5 + 4 × 0.0 = 4.0
        # denominator = 2 + 4 + 4 = 10
        # → 40%
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="done",
            start_date="2026-03-01",
            due_date="2026-03-02",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="in_progress",
            start_date="2026-03-03",
            due_date="2026-03-06",
        )
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=wbs["id"],
            status="todo",
            start_date="2026-03-07",
            due_date="2026-03-10",
        )
        updated = await self._get_wbs(client, hdrs, init_id, wbs["id"])
        assert updated["completion"] == 40.0

    async def test_subtree_with_no_tasks_preserves_manual_completion(self, client, ppm_env):
        """A WBS whose entire subtree has no tasks keeps whatever
        completion the user manually set."""
        init_id = str(ppm_env["initiative"].id)
        hdrs = auth_headers(ppm_env["admin"])
        empty = await self._create_wbs(client, hdrs, init_id, title="Empty", completion=42)
        # Trigger a rollup via a task on a *different* WBS.
        other = await self._create_wbs(client, hdrs, init_id, title="Other")
        await self._create_task(
            client,
            hdrs,
            init_id,
            wbs_id=other["id"],
            status="done",
            start_date="2026-03-01",
            due_date="2026-03-01",
        )
        empty_after = await self._get_wbs(client, hdrs, init_id, empty["id"])
        assert empty_after["completion"] == 42


# ── Permissions ───────────────────────────────────────────────────


class TestPermissions:
    """Viewer has ppm.view=True but ppm.manage=False.
    All mutating endpoints should return 403 for viewers.
    """

    async def test_viewer_cannot_create_cost(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={"description": "X", "category": "opex"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_create_budget(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/budgets",
            json={"fiscal_year": 2026, "category": "capex", "amount": 1},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_create_risk(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "X"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_create_task(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "X"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_create_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "X"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_create_task_comment(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        # Create a task as admin first
        task_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Task for viewer test"},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = task_resp.json()["id"]

        resp = await client.post(
            f"{BASE}/tasks/{task_id}/comments",
            json={"content": "blocked"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_list_costs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/costs",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_list_budgets(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/budgets",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_can_list_risks(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/risks",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_viewer_can_list_tasks(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/tasks",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_viewer_can_list_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/wbs",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_viewer_can_get_completion(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/completion",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_viewer_can_get_has_costs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/has-costs",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 200

    async def test_unauthenticated_rejected(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/reports",
        )
        assert resp.status_code in (401, 403)

    async def test_viewer_cannot_delete_cost(self, client, ppm_env):
        """Viewer cannot delete even if they somehow know the cost ID."""
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/costs",
            json={"description": "Admin cost", "category": "opex"},
            headers=auth_headers(ppm_env["admin"]),
        )
        cost_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/costs/{cost_id}",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_update_risk(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Admin risk"},
            headers=auth_headers(ppm_env["admin"]),
        )
        risk_id = create_resp.json()["id"]

        resp = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"status": "closed"},
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403

    async def test_viewer_cannot_delete_wbs(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        create_resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Admin WBS"},
            headers=auth_headers(ppm_env["admin"]),
        )
        wbs_id = create_resp.json()["id"]

        resp = await client.delete(
            f"{BASE}/wbs/{wbs_id}",
            headers=auth_headers(ppm_env["viewer"]),
        )
        assert resp.status_code == 403


# ── Referenced rows must exist where the route points ─────────────


class TestTaskWorkPackageScope:
    """A task's ``wbs_id`` must be a work package of the task's own initiative.

    Before 2.222.0 only the Gantt move checked it; the task routes stored a
    work package of another initiative, so the task rolled up into a project
    it is not part of.
    """

    async def _other_initiative_wbs(self, client, ppm_env) -> str:
        other = await create_card(
            ppm_env["db"],
            card_type="Initiative",
            name="Other Project",
            user_id=ppm_env["admin"].id,
        )
        resp = await client.post(
            f"{BASE}/initiatives/{other.id}/wbs",
            json={"title": "Foreign package"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        return resp.json()["id"]

    async def _own_wbs(self, client, ppm_env, **body) -> str:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Own package", **body},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        return resp.json()["id"]

    async def _tasks(self, client, ppm_env) -> list[dict]:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/tasks",
            headers=auth_headers(ppm_env["admin"]),
        )
        return resp.json()

    async def test_create_refuses_another_initiatives_work_package(self, client, ppm_env):
        foreign = await self._other_initiative_wbs(client, ppm_env)
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Stray", "wbs_id": foreign},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Work package not found in this initiative"
        assert await self._tasks(client, ppm_env) == []

    async def test_create_refuses_unknown_work_package(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Stray", "wbs_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Work package not found in this initiative"
        assert await self._tasks(client, ppm_env) == []

    async def test_create_refuses_malformed_work_package_id(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Stray", "wbs_id": "not-a-uuid"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Work package not found in this initiative"

    async def test_create_accepts_own_work_package_and_none(self, client, ppm_env):
        own = await self._own_wbs(client, ppm_env)
        init_id = str(ppm_env["initiative"].id)
        inside = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Inside", "wbs_id": own},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert inside.status_code == 200
        assert inside.json()["wbs_id"] == own
        loose = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Loose", "wbs_id": None},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert loose.status_code == 200
        assert loose.json()["wbs_id"] is None

    async def test_create_still_accepts_a_milestone(self, client, ppm_env):
        # The milestone refusal belongs to the Gantt move alone; the task
        # dialog's behaviour is unchanged.
        milestone = await self._own_wbs(client, ppm_env, is_milestone=True)
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "At the milestone", "wbs_id": milestone},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["wbs_id"] == milestone

    async def test_patch_refuses_another_initiatives_work_package(self, client, ppm_env):
        own = await self._own_wbs(client, ppm_env)
        foreign = await self._other_initiative_wbs(client, ppm_env)
        init_id = str(ppm_env["initiative"].id)
        created = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Settled", "wbs_id": own},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = created.json()["id"]
        resp = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"title": "Renamed", "wbs_id": foreign},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Work package not found in this initiative"
        [task] = await self._tasks(client, ppm_env)
        assert task["wbs_id"] == own
        assert task["title"] == "Settled"

    async def test_patch_refuses_unknown_work_package(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        created = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Loose"},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = created.json()["id"]
        resp = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"wbs_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Work package not found in this initiative"
        [task] = await self._tasks(client, ppm_env)
        assert task["wbs_id"] is None

    async def test_patch_moves_within_the_initiative_and_out(self, client, ppm_env):
        first = await self._own_wbs(client, ppm_env)
        second = await self._own_wbs(client, ppm_env)
        init_id = str(ppm_env["initiative"].id)
        created = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Mover", "wbs_id": first},
            headers=auth_headers(ppm_env["admin"]),
        )
        task_id = created.json()["id"]
        moved = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"wbs_id": second},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert moved.status_code == 200
        assert moved.json()["wbs_id"] == second
        # Re-sending the current work package (the dialog always sends it)
        # is still accepted.
        same = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"title": "Mover 2", "wbs_id": second},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert same.status_code == 200
        assert same.json()["wbs_id"] == second
        cleared = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"wbs_id": None},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert cleared.status_code == 200
        assert cleared.json()["wbs_id"] is None


class TestWorkPackageEmptyParent:
    """An empty-string ``parent_id`` is a 400, not a 500: the routes guarded
    on truthiness, so ``""`` skipped the check and reached the UUID column.
    ``null`` still means "no parent" / "move to the root"."""

    async def _wbs_list(self, client, ppm_env) -> list[dict]:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/wbs", headers=auth_headers(ppm_env["admin"])
        )
        return resp.json()

    async def test_create_refuses_an_empty_parent(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Orphan", "parent_id": ""},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Parent WBS item not found in this initiative"
        assert await self._wbs_list(client, ppm_env) == []

    async def test_create_accepts_a_null_parent(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Root", "parent_id": None},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["parent_id"] is None

    async def test_patch_refuses_an_empty_parent_and_null_moves_to_the_root(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        headers = auth_headers(ppm_env["admin"])
        parent = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs", json={"title": "Parent"}, headers=headers
        )
        parent_id = parent.json()["id"]
        child = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Child", "parent_id": parent_id},
            headers=headers,
        )
        child_id = child.json()["id"]
        refused = await client.patch(
            f"{BASE}/wbs/{child_id}", json={"title": "Renamed", "parent_id": ""}, headers=headers
        )
        assert refused.status_code == 400
        assert refused.json()["detail"] == "Parent WBS item not found in this initiative"
        stored = {w["id"]: w for w in await self._wbs_list(client, ppm_env)}
        assert stored[child_id]["parent_id"] == parent_id
        assert stored[child_id]["title"] == "Child"
        moved = await client.patch(
            f"{BASE}/wbs/{child_id}", json={"parent_id": None}, headers=headers
        )
        assert moved.status_code == 200
        assert moved.json()["parent_id"] is None


class TestUnknownPersonReferences:
    """An assignee or risk owner that names no user is refused with 400, not
    a database error."""

    async def _task_id(self, client, ppm_env) -> str:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Someone's task"},
            headers=auth_headers(ppm_env["admin"]),
        )
        return resp.json()["id"]

    async def _wbs_id(self, client, ppm_env) -> str:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Someone's package"},
            headers=auth_headers(ppm_env["admin"]),
        )
        return resp.json()["id"]

    async def _risk_id(self, client, ppm_env) -> str:
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Someone's risk"},
            headers=auth_headers(ppm_env["admin"]),
        )
        return resp.json()["id"]

    async def test_task_create_unknown_assignee(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Orphan", "assignee_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Assignee not found"

    async def test_task_patch_unknown_assignee(self, client, ppm_env):
        task_id = await self._task_id(client, ppm_env)
        resp = await client.patch(
            f"{BASE}/tasks/{task_id}",
            json={"assignee_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Assignee not found"

    async def test_wbs_create_unknown_assignee(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/wbs",
            json={"title": "Orphan", "assignee_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Assignee not found"

    async def test_wbs_patch_unknown_assignee(self, client, ppm_env):
        wbs_id = await self._wbs_id(client, ppm_env)
        resp = await client.patch(
            f"{BASE}/wbs/{wbs_id}",
            json={"assignee_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Assignee not found"

    async def test_risk_create_unknown_owner(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Orphan", "owner_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Risk owner not found"

    async def test_risk_patch_unknown_owner(self, client, ppm_env):
        risk_id = await self._risk_id(client, ppm_env)
        resp = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"owner_id": str(uuid.uuid4())},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert resp.status_code == 400
        assert resp.json()["detail"] == "Risk owner not found"

    async def test_malformed_ids_are_refused_the_same_way(self, client, ppm_env):
        init_id = str(ppm_env["initiative"].id)
        task = await client.post(
            f"{BASE}/initiatives/{init_id}/tasks",
            json={"title": "Orphan", "assignee_id": "nobody"},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert (task.status_code, task.json()["detail"]) == (400, "Assignee not found")
        risk = await client.post(
            f"{BASE}/initiatives/{init_id}/risks",
            json={"title": "Orphan", "owner_id": ""},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert (risk.status_code, risk.json()["detail"]) == (400, "Risk owner not found")

    async def test_known_people_and_clearing_still_work(self, client, ppm_env):
        admin_id = str(ppm_env["admin"].id)
        wbs_id = await self._wbs_id(client, ppm_env)
        assigned = await client.patch(
            f"{BASE}/wbs/{wbs_id}",
            json={"assignee_id": admin_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert assigned.status_code == 200
        assert assigned.json()["assignee_id"] == admin_id
        risk_id = await self._risk_id(client, ppm_env)
        owned = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"owner_id": admin_id},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert owned.status_code == 200
        assert owned.json()["owner_id"] == admin_id
        cleared = await client.patch(
            f"{BASE}/risks/{risk_id}",
            json={"owner_id": None},
            headers=auth_headers(ppm_env["admin"]),
        )
        assert cleared.status_code == 200
        assert cleared.json()["owner_id"] is None


# ── External reference (discussion 1525) ──────────────────────────


JIRA = "https://jira.example.com/browse/PROJ-123"


@pytest.mark.parametrize("kind", ["tasks", "wbs"])
class TestExternalReference:
    """An optional link to the item in another tool, on work packages and tasks:
    http(s) only, a display name only with a URL, a PATCH judged on the row's
    resulting state."""

    async def _create(self, client, ppm_env, kind, user="admin", **fields):
        init_id = str(ppm_env["initiative"].id)
        return await client.post(
            f"{BASE}/initiatives/{init_id}/{kind}",
            json={"title": "Item", **fields},
            headers=auth_headers(ppm_env[user]),
        )

    async def _patch(self, client, ppm_env, kind, row_id, user="admin", **fields):
        return await client.patch(
            f"{BASE}/{kind}/{row_id}", json=fields, headers=auth_headers(ppm_env[user])
        )

    async def _listed(self, client, ppm_env, kind, row_id):
        init_id = str(ppm_env["initiative"].id)
        resp = await client.get(
            f"{BASE}/initiatives/{init_id}/{kind}", headers=auth_headers(ppm_env["viewer"])
        )
        assert resp.status_code == 200
        (row,) = [r for r in resp.json() if r["id"] == row_id]
        return row["external_url"], row["external_ref"]

    async def test_create_with_url_and_name_is_listed(self, client, ppm_env, kind):
        resp = await self._create(
            client, ppm_env, kind, external_url=f"  {JIRA} ", external_ref=" PROJ-123 "
        )
        assert resp.status_code == 200
        body = resp.json()
        assert (body["external_url"], body["external_ref"]) == (JIRA, "PROJ-123")
        assert await self._listed(client, ppm_env, kind, body["id"]) == (JIRA, "PROJ-123")

    async def test_create_with_url_only(self, client, ppm_env, kind):
        resp = await self._create(client, ppm_env, kind, external_url="HTTP://Example.com/x")
        assert resp.status_code == 200
        # The scheme is accepted in any case and the value kept as typed.
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (
            "HTTP://Example.com/x",
            None,
        )

    async def test_create_without_a_reference(self, client, ppm_env, kind):
        resp = await self._create(client, ppm_env, kind)
        assert resp.status_code == 200
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (None, None)

    async def test_blank_values_are_stored_as_null(self, client, ppm_env, kind):
        resp = await self._create(client, ppm_env, kind, external_url="   ", external_ref="")
        assert resp.status_code == 200
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (None, None)

    @pytest.mark.parametrize(
        "url",
        [
            "javascript:alert(1)",
            "mailto:x@y.z",
            "ftp://x",
            "//host/path",
            "/relative/path",
            "jira.example.com/browse/X",
            "https://",
            "https:///path",
            "https://exa mple.com",
            "https://example.com/" + "a" * 2029,
        ],
    )
    async def test_a_bad_url_is_refused_on_create_and_update(self, client, ppm_env, kind, url):
        assert (await self._create(client, ppm_env, kind, external_url=url)).status_code == 422
        row_id = (await self._create(client, ppm_env, kind)).json()["id"]
        assert (
            await self._patch(client, ppm_env, kind, row_id, external_url=url)
        ).status_code == 422

    async def test_a_url_of_2048_characters_is_accepted(self, client, ppm_env, kind):
        url = "https://example.com/" + "a" * 2028
        assert len(url) == 2048
        resp = await self._create(client, ppm_env, kind, external_url=url)
        assert resp.status_code == 200
        assert resp.json()["external_url"] == url

    async def test_display_name_length(self, client, ppm_env, kind):
        too_long = await self._create(
            client, ppm_env, kind, external_url=JIRA, external_ref="x" * 201
        )
        assert too_long.status_code == 422
        just_fits = await self._create(
            client, ppm_env, kind, external_url=JIRA, external_ref="x" * 200
        )
        assert just_fits.status_code == 200
        assert just_fits.json()["external_ref"] == "x" * 200

    async def test_display_name_without_url_is_refused_on_create(self, client, ppm_env, kind):
        resp = await self._create(client, ppm_env, kind, external_ref="PROJ-1")
        assert resp.status_code == 422
        assert "display name needs an external URL" in resp.text

    async def test_update_sets_changes_and_clears(self, client, ppm_env, kind):
        row_id = (await self._create(client, ppm_env, kind)).json()["id"]
        set_ = await self._patch(
            client, ppm_env, kind, row_id, external_url=JIRA, external_ref="PROJ-123"
        )
        assert set_.status_code == 200
        assert (set_.json()["external_url"], set_.json()["external_ref"]) == (JIRA, "PROJ-123")

        changed = await self._patch(
            client,
            ppm_env,
            kind,
            row_id,
            external_url="https://dev.azure.com/org/_workitems/edit/7",
            external_ref="AB#7",
        )
        assert changed.status_code == 200
        assert await self._listed(client, ppm_env, kind, row_id) == (
            "https://dev.azure.com/org/_workitems/edit/7",
            "AB#7",
        )

        name_cleared = await self._patch(client, ppm_env, kind, row_id, external_ref="")
        assert name_cleared.status_code == 200
        assert await self._listed(client, ppm_env, kind, row_id) == (
            "https://dev.azure.com/org/_workitems/edit/7",
            None,
        )

        cleared = await self._patch(
            client, ppm_env, kind, row_id, external_url=None, external_ref=None
        )
        assert cleared.status_code == 200
        assert await self._listed(client, ppm_env, kind, row_id) == (None, None)

    async def test_an_empty_url_clears_it(self, client, ppm_env, kind):
        row_id = (await self._create(client, ppm_env, kind, external_url=JIRA)).json()["id"]
        resp = await self._patch(client, ppm_env, kind, row_id, external_url="")
        assert resp.status_code == 200
        assert resp.json()["external_url"] is None

    async def test_an_update_without_the_fields_keeps_them(self, client, ppm_env, kind):
        row_id = (
            await self._create(client, ppm_env, kind, external_url=JIRA, external_ref="PROJ-123")
        ).json()["id"]
        resp = await self._patch(client, ppm_env, kind, row_id, title="Renamed")
        assert resp.status_code == 200
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (JIRA, "PROJ-123")

    async def test_a_name_alone_on_a_row_with_a_url_is_fine(self, client, ppm_env, kind):
        row_id = (await self._create(client, ppm_env, kind, external_url=JIRA)).json()["id"]
        resp = await self._patch(client, ppm_env, kind, row_id, external_ref="PROJ-123")
        assert resp.status_code == 200
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (JIRA, "PROJ-123")

    async def test_a_name_alone_on_a_row_without_a_url_is_refused(self, client, ppm_env, kind):
        row_id = (await self._create(client, ppm_env, kind)).json()["id"]
        resp = await self._patch(client, ppm_env, kind, row_id, external_ref="PROJ-123")
        assert resp.status_code == 422
        assert resp.json()["detail"] == "A display name needs an external URL"
        assert await self._listed(client, ppm_env, kind, row_id) == (None, None)

    async def test_clearing_the_url_clears_the_name_kept_on_the_row(self, client, ppm_env, kind):
        row_id = (
            await self._create(client, ppm_env, kind, external_url=JIRA, external_ref="PROJ-123")
        ).json()["id"]
        resp = await self._patch(client, ppm_env, kind, row_id, external_url=None)
        assert resp.status_code == 200
        assert (resp.json()["external_url"], resp.json()["external_ref"]) == (None, None)
        assert await self._listed(client, ppm_env, kind, row_id) == (None, None)

    async def test_clearing_the_url_while_sending_a_name_is_refused(self, client, ppm_env, kind):
        row_id = (
            await self._create(client, ppm_env, kind, external_url=JIRA, external_ref="PROJ-123")
        ).json()["id"]
        resp = await self._patch(
            client, ppm_env, kind, row_id, external_url="", external_ref="PROJ-9"
        )
        assert resp.status_code == 422
        assert await self._listed(client, ppm_env, kind, row_id) == (JIRA, "PROJ-123")

    async def test_viewer_cannot_set_a_reference(self, client, ppm_env, kind):
        refused = await self._create(client, ppm_env, kind, user="viewer", external_url=JIRA)
        assert refused.status_code == 403
        row_id = (await self._create(client, ppm_env, kind)).json()["id"]
        patched = await self._patch(client, ppm_env, kind, row_id, user="viewer", external_url=JIRA)
        assert patched.status_code == 403
        assert await self._listed(client, ppm_env, kind, row_id) == (None, None)
