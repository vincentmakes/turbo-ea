"""The Stakeholders filter's data on the three portfolio-style payloads: present
for a reader who may see who is assigned to the cards, absent otherwise, and
never on the type-less ("All types") roadmap."""

from __future__ import annotations

import pytest

from app.models.stakeholder import Stakeholder
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

KEYS = {"stakeholder_roles", "stakeholder_people"}
REPORT_PERMS = {
    "inventory.view": True,
    "reports.portfolio": True,
    "reports.ea_dashboard": True,
    "ppm.view": True,
}


@pytest.fixture(autouse=True)
def _fresh_caches():
    def clear():
        PermissionService.invalidate_role_cache()
        PermissionService.invalidate_srd_cache()
        PermissionService.invalidate_type_permission_cache()

    clear()
    yield
    clear()


@pytest.fixture
async def env(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="analyst", label="Analyst", permissions=dict(REPORT_PERMS))
    admin = await create_user(db, email="admin@test.com", role="admin", display_name="Admin")
    analyst = await create_user(
        db, email="analyst@test.com", role="analyst", display_name="Analyst"
    )
    anna = await create_user(db, email="anna@test.com", role="analyst", display_name="Anna")
    out = {"admin": admin, "analyst": analyst, "anna": anna, "cards": {}}
    for type_key in ("Application", "Initiative"):
        await create_card_type(db, key=type_key, label=type_key)
        await create_stakeholder_role_def(
            db, card_type_key=type_key, key="sponsor", label="Executive Sponsor"
        )
        card = await create_card(
            db, card_type=type_key, name=f"{type_key} One", lifecycle={"active": "2025-01-01"}
        )
        db.add(Stakeholder(card_id=card.id, user_id=anna.id, role="sponsor"))
        out["cards"][type_key] = card
    await db.flush()
    return out


ROUTES = [
    ("/api/v1/reports/app-portfolio", {"type": "Application"}, "Application"),
    ("/api/v1/reports/roadmap", {"type": "Application"}, "Application"),
    ("/api/v1/reports/ppm/filter-data", {}, "Initiative"),
]


@pytest.mark.parametrize(("url", "params", "type_key"), ROUTES)
async def test_an_admin_gets_who_holds_which_role(client, env, url, params, type_key):
    resp = await client.get(url, params=params, headers=auth_headers(env["admin"]))
    assert resp.status_code == 200
    body = resp.json()
    anna = str(env["anna"].id)
    assert body["stakeholder_roles"] == [
        {"key": "sponsor", "label": "Executive Sponsor", "translations": {}}
    ]
    assert body["stakeholder_people"] == [{"id": anna, "display_name": "Anna"}]
    [item] = body["items"]
    assert item["id"] == str(env["cards"][type_key].id)
    assert item["stakeholders"] == {"sponsor": [anna]}


@pytest.mark.parametrize(("url", "params", "type_key"), ROUTES)
async def test_a_role_without_stakeholders_view_gets_no_stakeholder_data(
    client, env, url, params, type_key
):
    resp = await client.get(url, params=params, headers=auth_headers(env["analyst"]))
    assert resp.status_code == 200
    body = resp.json()
    assert not KEYS & set(body)
    [item] = body["items"]
    assert item["id"] == str(env["cards"][type_key].id)
    assert "stakeholders" not in item


async def test_the_all_types_roadmap_never_carries_stakeholders(client, env):
    resp = await client.get("/api/v1/reports/roadmap", headers=auth_headers(env["admin"]))
    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == {"items"}
    assert all("stakeholders" not in item for item in body["items"])
    assert len(body["items"]) == 2


async def test_an_unknown_roadmap_type_never_carries_stakeholders(client, env):
    resp = await client.get(
        "/api/v1/reports/roadmap", params={"type": "Ghost"}, headers=auth_headers(env["admin"])
    )
    assert resp.status_code == 200
    assert resp.json() == {"items": []}


async def test_the_portfolio_still_refuses_a_reader_without_the_report(client, db, env):
    await create_role(db, key="plain", label="Plain", permissions={"inventory.view": True})
    plain = await create_user(db, email="plain@test.com", role="plain")
    resp = await client.get(
        "/api/v1/reports/app-portfolio",
        params={"type": "Application"},
        headers=auth_headers(plain),
    )
    assert resp.status_code == 403
