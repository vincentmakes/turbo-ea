"""A project's budget and cost lines follow the cost rule of its card: they are
for a reader with ``costs.view``, or with a stakeholder role on that initiative
granting ``card.view_costs``. ``ppm.view`` alone shows the plan, not the money."""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import select

from app.api.v1.ppm import _withhold_rollup_costs
from app.api.v1.ppm_reports import _shown_totals
from app.core.permissions import BPM_ADMIN_PERMISSIONS, MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.models.card_type import CardType
from app.models.ppm_cost_line import PpmBudgetLine, PpmCostLine
from app.models.stakeholder import Stakeholder
from app.schemas.ppm import PpmRollupOut
from app.services.card_read_scope import CardReadScope
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_budget_line,
    create_card,
    create_card_type,
    create_cost_line,
    create_role,
    create_stakeholder_role_def,
    create_user,
)

PPM = "/api/v1/ppm"
BOARD = "/api/v1/reports/ppm"
QUARTET = ("capex_planned", "capex_actual", "opex_planned", "opex_actual")
NO_MONEY = dict.fromkeys(QUARTET)


@pytest.fixture
async def env(db):
    """``Program`` without lines of its own over ``Mine`` and ``Other``, which
    have some. Every reader but the admin has the default Viewer role plus
    ``ppm.manage``; ``owner`` holds a cost-showing role on ``Mine``, ``sponsor``
    on all three, ``lead`` on ``Program`` alone."""
    assert VIEWER_PERMISSIONS["ppm.view"] is True
    assert VIEWER_PERMISSIONS["costs.view"] is False
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(db, key="planner", permissions={**VIEWER_PERMISSIONS, "ppm.manage": True})
    await create_card_type(db, key="Initiative", label="Initiative", has_hierarchy=True)
    await create_stakeholder_role_def(
        db,
        card_type_key="Initiative",
        key="responsible",
        permissions={"card.view": True, "card.view_costs": True},
    )
    users = {"admin": await create_user(db, email="admin@test.com", role="admin")}
    users["viewer"] = await create_user(db, email="viewer@test.com", role="viewer")
    for who in ("owner", "sponsor", "lead"):
        users[who] = await create_user(db, email=f"{who}@test.com", role="planner")

    program = await create_card(db, card_type="Initiative", name="Program")
    cards = {"program": program}
    for key, budget, actual in (("mine", 100, 40), ("other", 1000, 400)):
        cards[key] = await create_card(
            db,
            card_type="Initiative",
            name=key.capitalize(),
            parent_id=program.id,
            attributes={
                "costBudget": budget,
                "costActual": actual,
                "startDate": "2026-01-01",
                "endDate": "2026-12-31",
            },
        )
        cards[f"{key}_budget"] = await create_budget_line(
            db, initiative_id=cards[key].id, fiscal_year=2026, amount=budget
        )
        cards[f"{key}_cost"] = await create_cost_line(
            db, initiative_id=cards[key].id, actual=actual, date=date(2026, 3, 1)
        )
    for who, held in (
        ("owner", ("mine",)),
        ("sponsor", ("program", "mine", "other")),
        ("lead", ("program",)),
    ):
        for key in held:
            db.add(Stakeholder(card_id=cards[key].id, user_id=users[who].id, role="responsible"))
    await db.flush()
    return {**users, **cards}


async def _get(client, env, who, path):
    resp = await client.get(path, headers=auth_headers(env[who]))
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _deny_view(db, role: str) -> None:
    ct = (await db.execute(select(CardType).where(CardType.key == "Initiative"))).scalar_one()
    ct.role_permissions = {role: {"inventory.view": False}}
    await db.flush()
    PermissionService.invalidate_type_permission_cache()


def test_the_default_roles_that_manage_projects_also_see_costs():
    """The write routes ask for both, which changes nothing for these."""
    for permissions in (BPM_ADMIN_PERMISSIONS, MEMBER_PERMISSIONS):
        assert (permissions["ppm.manage"], permissions["costs.view"]) == (True, True)


class TestLines:
    @pytest.mark.parametrize("kind", ["costs", "budgets"])
    async def test_the_lines_are_refused_without_cost_access(self, client, env, kind):
        async def status(who, card):
            url = f"{PPM}/initiatives/{env[card].id}/{kind}"
            resp = await client.get(url, headers=auth_headers(env[who]))
            return resp.status_code, len(resp.json()) if resp.status_code == 200 else resp.json()

        refused = (403, {"detail": "Insufficient permissions"})
        assert await status("viewer", "mine") == refused
        assert await status("owner", "mine") == (200, 1)
        assert await status("owner", "other") == refused
        assert await status("admin", "other") == (200, 1)

    async def test_the_rest_of_the_plan_stays_readable(self, client, env):
        for part in ("reports", "risks", "tasks", "wbs", "completion", "dependencies"):
            await _get(client, env, "viewer", f"{PPM}/initiatives/{env['mine'].id}/{part}")

    async def test_whether_there_are_lines_is_answered_as_no(self, client, env):
        async def flags(who, card):
            body = await _get(client, env, who, f"{PPM}/initiatives/{env[card].id}/has-costs")
            return body["has_budget_lines"], body["has_cost_lines"]

        assert await flags("viewer", "mine") == (False, False)
        assert await flags("owner", "mine") == (True, True)
        assert await flags("owner", "other") == (False, False)
        assert await flags("admin", "other") == (True, True)

    @pytest.mark.parametrize(
        ("kind", "body", "field"),
        [
            ("costs", {"description": "x", "category": "capex", "actual": 5}, "actual"),
            ("budgets", {"fiscal_year": 2027, "category": "capex", "amount": 5}, "amount"),
        ],
    )
    async def test_writing_a_line_needs_cost_access_too(self, db, client, env, kind, body, field):
        """``owner`` may manage projects, and see the costs of ``Mine`` only."""
        headers = auth_headers(env["owner"])
        model = PpmCostLine if kind == "costs" else PpmBudgetLine
        line = env["other_cost" if kind == "costs" else "other_budget"]
        own = env["mine_cost" if kind == "costs" else "mine_budget"]
        before = getattr(line, field)

        async def write(card, target):
            create = await client.post(
                f"{PPM}/initiatives/{env[card].id}/{kind}", json=body, headers=headers
            )
            patch = await client.patch(
                f"{PPM}/{kind}/{target.id}", json={field: 77}, headers=headers
            )
            delete = await client.delete(f"{PPM}/{kind}/{target.id}", headers=headers)
            return create.status_code, patch.status_code, delete.status_code

        async def lines(card):
            rows = await db.execute(
                select(getattr(model, field)).where(model.initiative_id == env[card].id)
            )
            return [float(v) for v in rows.scalars()]

        assert await write("other", line) == (403, 403, 403)
        assert await lines("other") == [float(before)]
        assert await write("mine", own) == (200, 200, 204)
        assert await lines("mine") == [5.0]


class TestRollup:
    async def _rollup(self, client, env, who, card="program"):
        return await _get(client, env, who, f"{PPM}/initiatives/{env[card].id}/rollup")

    @pytest.mark.parametrize("who", ["viewer", "lead", "owner"])
    async def test_one_initiative_beneath_out_of_sight_withholds_the_sums(self, client, env, who):
        assert await self._rollup(client, env, who) == {
            "descendant_count": 2,
            **NO_MONEY,
            "total_planned": None,
            "total_actual": None,
            "start_date": "2026-01-01",
            "end_date": "2026-12-31",
            "has_budget_lines": False,
            "has_cost_lines": False,
            "by_year": [],
        }

    @pytest.mark.parametrize("who", ["sponsor", "admin"])
    async def test_a_reader_who_may_see_them_all_gets_the_sums(self, client, env, who):
        body = await self._rollup(client, env, who)
        assert (body["descendant_count"], body["capex_planned"], body["capex_actual"]) == (
            2,
            1100,
            440,
        )
        assert [y["year"] for y in body["by_year"]] == [2026]

    async def test_the_own_lines_are_told_with_the_own_costs(self, db, client, env):
        """``lead`` may see the costs of the program, not of what is beneath."""
        await create_budget_line(db, initiative_id=env["program"].id, amount=1)
        await create_cost_line(db, initiative_id=env["program"].id, actual=1)

        async def own(who):
            body = await self._rollup(client, env, who)
            return body["has_budget_lines"], body["has_cost_lines"], body["capex_planned"]

        assert await own("viewer") == (False, False, None)
        assert await own("lead") == (True, True, None)
        assert await own("sponsor") == (True, True, 1100)

    @pytest.mark.parametrize(
        ("card_type", "status"), [("Initiative", "ARCHIVED"), ("Application", "ACTIVE")]
    )
    async def test_a_card_the_sums_leave_out_withholds_nothing(
        self, db, client, env, card_type, status
    ):
        await create_card(
            db, card_type=card_type, name="Extra", parent_id=env["program"].id, status=status
        )
        assert (await self._rollup(client, env, "sponsor"))["capex_planned"] == 1100

    async def test_a_hidden_initiative_beneath_withholds_nothing(self, db, client, env):
        await create_card(db, card_type="Initiative", name="Hidden", parent_id=env["program"].id)
        assert (await self._rollup(client, env, "sponsor"))["capex_planned"] is None
        await _deny_view(db, "planner")
        assert (await self._rollup(client, env, "sponsor"))["capex_planned"] == 1100

    async def test_an_initiative_elsewhere_withholds_nothing(self, db, client, env):
        await create_card(db, card_type="Initiative", name="Elsewhere")
        assert (await self._rollup(client, env, "sponsor"))["capex_planned"] == 1100

    async def test_a_reader_without_inventory_view_is_asked_for_every_cost_beneath(
        self, db, client, env
    ):
        """``ppm.view`` alone reads the initiatives beneath, so their costs
        count towards what the reader must be allowed to see."""
        await create_role(db, key="board", permissions={"ppm.view": True})
        reader = await create_user(db, email="board@test.com", role="board")
        db.add(
            Stakeholder(card_id=env["program"].id, user_id=reader.id, role="responsible"),
        )
        await db.flush()
        body = await self._rollup(client, {**env, "board": reader}, "board")
        assert body["descendant_count"] == 2
        assert {name: body[name] for name in QUARTET} == NO_MONEY

    async def test_the_role_is_read_when_it_is_not_cached(self, db, env):
        rollup = PpmRollupOut(descendant_count=2, capex_planned=1100)
        PermissionService.invalidate_role_cache()
        shown = await _withhold_rollup_costs(
            db, env["admin"], env["program"], CardReadScope.everything(), rollup
        )
        assert shown is rollup


class TestBoard:
    async def _rows(self, client, env, who):
        items = await _get(client, env, who, f"{BOARD}/gantt")
        return {i["name"]: i for i in items}

    @staticmethod
    def _money(row):
        return {name: row[name] for name in ("cost_budget", "cost_actual", *QUARTET)}

    async def test_each_row_carries_the_costs_its_reader_may_see(self, client, env):
        mine = {
            "cost_budget": 100,
            "cost_actual": 40,
            "capex_planned": 100,
            "capex_actual": 40,
            "opex_planned": 0,
            "opex_actual": 0,
        }
        other = {**mine, "cost_budget": 1000, "cost_actual": 400}
        other |= {"capex_planned": 1000, "capex_actual": 400}
        none = dict.fromkeys(mine)
        for who, expected in (
            ("viewer", (none, none)),
            ("owner", (mine, none)),
            ("sponsor", (mine, other)),
            ("admin", (mine, other)),
        ):
            rows = await self._rows(client, env, who)
            assert (self._money(rows["Mine"]), self._money(rows["Other"])) == expected, who
            # Everything else on the row stays.
            assert rows["Mine"]["start_date"] == "2026-01-01"
            assert rows["Mine"]["parent_id"] == str(env["program"].id)

    async def test_a_roll_up_needs_every_row_it_adds_up(self, client, env):
        for who, expected in (
            ("viewer", NO_MONEY),
            ("owner", NO_MONEY),
            ("lead", NO_MONEY),
            ("sponsor", (1100, 440)),
            ("admin", (1100, 440)),
        ):
            rollup = (await self._rows(client, env, who))["Program"]["rollup"]
            assert rollup["descendant_count"] == 2
            if expected is NO_MONEY:
                assert {name: rollup[name] for name in QUARTET} == NO_MONEY, who
            else:
                assert (rollup["capex_planned"], rollup["capex_actual"]) == expected, who

    async def test_a_row_out_of_sight_closes_every_roll_up_above_it(self, db, client, env):
        """The initiative at fault is two levels down, not a direct child."""
        await create_card(db, card_type="Initiative", name="Deep", parent_id=env["mine"].id)
        rows = await self._rows(client, env, "sponsor")
        assert rows["Program"]["rollup"]["capex_planned"] is None
        assert self._money(rows["Mine"])["capex_planned"] == 100

    async def test_the_portfolio_totals(self, client, env):
        for who, expected in (
            ("viewer", (None, None)),
            ("owner", (100, 40)),
            ("sponsor", (1100, 440)),
            ("admin", (1100, 440)),
        ):
            body = await _get(client, env, who, f"{BOARD}/dashboard")
            assert (body["total_budget"], body["total_actual"]) == expected, who
            assert body["total_initiatives"] == 3

    async def test_the_totals_read_the_role_when_it_is_not_cached(self, db, env):
        ids = [env["mine"].id, env["other"].id]
        for who, expected in (
            ("admin", (1100, 440)),
            ("owner", (100, 40)),
            ("viewer", (None,) * 2),
        ):
            PermissionService.invalidate_role_cache()
            assert await _shown_totals(db, env[who], ids) == expected, who

    async def test_an_empty_board_has_zero_totals_for_whoever_sees_costs(self, db, client, env):
        for key in ("program", "mine", "other"):
            env[key].status = "ARCHIVED"
        await db.flush()
        admin = await _get(client, env, "admin", f"{BOARD}/dashboard")
        assert (admin["total_budget"], admin["total_actual"]) == (0, 0)
        viewer = await _get(client, env, "viewer", f"{BOARD}/dashboard")
        assert (viewer["total_budget"], viewer["total_actual"]) == (None, None)
