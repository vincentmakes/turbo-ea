"""Integration tests: cost-driven reports respect costs.view."""

from __future__ import annotations

import pytest

from app.api.v1.reports import _askable_attr_filters
from app.core.permissions import MEMBER_PERMISSIONS, VIEWER_PERMISSIONS
from app.services.permission_service import PermissionService
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def report_env(db):
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="member", permissions=MEMBER_PERMISSIONS)
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    await create_card_type(
        db,
        key="Application",
        fields_schema=[
            {
                "section": "g",
                "fields": [
                    {"key": "costTotalAnnual", "type": "cost", "weight": 1},
                    {"key": "functionalFit", "type": "single_select", "weight": 0},
                    {"key": "technicalFit", "type": "single_select", "weight": 0},
                    {"key": "businessCriticality", "type": "single_select", "weight": 0},
                ],
            }
        ],
    )
    # Holds costs.view and nothing else: the shape an admin creates when they
    # want someone to see money but not the EA reports suite.
    await create_role(db, key="costs_only", permissions={"costs.view": True})
    admin = await create_user(db, email="admin@test.com", role="admin")
    member = await create_user(db, email="member@test.com", role="member")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    costs_only = await create_user(db, email="costs@test.com", role="costs_only")
    await create_card(db, card_type="Application", name="A", attributes={"costTotalAnnual": 100})
    await create_card(db, card_type="Application", name="B", attributes={"costTotalAnnual": 200})
    return {
        "admin": admin,
        "member": member,
        "viewer": viewer,
        "costs_only": costs_only,
    }


class TestCostReportEndpoint:
    async def test_member_can_see_cost_report(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/cost?type=Application",
            headers=auth_headers(report_env["member"]),
        )
        assert r.status_code == 200
        assert r.json()["total"] == 300

    async def test_viewer_blocked_on_cost_report(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/cost?type=Application",
            headers=auth_headers(report_env["viewer"]),
        )
        assert r.status_code == 403


class TestCostTreemapEndpoint:
    async def test_member_can_see_cost_treemap(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/cost-treemap?type=Application&cost_field=costTotalAnnual",
            headers=auth_headers(report_env["member"]),
        )
        assert r.status_code == 200

    async def test_viewer_blocked_on_cost_treemap(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/cost-treemap?type=Application&cost_field=costTotalAnnual",
            headers=auth_headers(report_env["viewer"]),
        )
        assert r.status_code == 403


class TestPortfolioCostAxisGate:
    async def test_viewer_blocked_when_size_field_is_cost(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/portfolio?type=Application"
            "&size_field=costTotalAnnual"
            "&x_axis=functionalFit&y_axis=technicalFit&color_field=businessCriticality",
            headers=auth_headers(report_env["viewer"]),
        )
        assert r.status_code == 403

    async def test_member_can_use_cost_size_field(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/portfolio?type=Application"
            "&size_field=costTotalAnnual"
            "&x_axis=functionalFit&y_axis=technicalFit&color_field=businessCriticality",
            headers=auth_headers(report_env["member"]),
        )
        assert r.status_code == 200


class TestCostReportNeedsOnlyCostsView:
    """`costs.view` is the whole gate for a report that is nothing but costs.

    These endpoints also required `reports.ea_dashboard`, which meant a role
    granted cost visibility saw the menu entry, opened the page and got a 403 —
    stricter than what `costs.view` ("View cost fields on cards and cost
    reports") promises the admin who ticked it.
    """

    async def test_costs_view_alone_opens_the_cost_report(self, client, db, report_env):
        r = await client.get(
            "/api/v1/reports/cost?type=Application",
            headers=auth_headers(report_env["costs_only"]),
        )
        assert r.status_code == 200
        assert r.json()["total"] == 300

    async def test_costs_view_alone_opens_the_treemap(self, client, db, report_env):
        # The treemap is the endpoint the Cost report page actually calls.
        r = await client.get(
            "/api/v1/reports/cost-treemap?type=Application&cost_field=costTotalAnnual",
            headers=auth_headers(report_env["costs_only"]),
        )
        assert r.status_code == 200

    async def test_still_closed_without_costs_view(self, client, db, report_env):
        # The loosening is confined to costs.view — it does not open the report
        # to a role that lacks it.
        for path in (
            "/api/v1/reports/cost?type=Application",
            "/api/v1/reports/cost-treemap?type=Application&cost_field=costTotalAnnual",
        ):
            r = await client.get(path, headers=auth_headers(report_env["viewer"]))
            assert r.status_code == 403, path


class TestPortfolioAndLifecycleRedactCosts:
    """`/reports/app-portfolio` and `/reports/roadmap` hand the client every
    attribute of every card (and of their relations) for client-side grouping.
    Their own permissions say nothing about money, so the cost fields follow
    the card rule: `costs.view`, or a stakeholder role that shows them."""

    @pytest.fixture
    async def env(self, db):
        from app.models.stakeholder import Stakeholder
        from tests.conftest import (
            create_relation,
            create_relation_type,
            create_stakeholder_role_def,
        )

        reports = {"reports.portfolio": True, "reports.ea_dashboard": True, "inventory.view": True}
        await create_role(db, key="admin", permissions={"*": True})
        await create_role(db, key="analyst", permissions=reports)
        await create_role(db, key="finance", permissions={**reports, "costs.view": True})
        await create_card_type(
            db,
            key="Application",
            fields_schema=[
                {
                    "section": "g",
                    "fields": [
                        {"key": "costTotalAnnual", "type": "cost", "weight": 0},
                        {"key": "tier", "type": "text", "weight": 0},
                    ],
                }
            ],
        )
        await create_card_type(db, key="ITComponent", label="IT Component")
        await create_relation_type(
            db,
            key="relAppToItc",
            label="uses",
            source_type_key="Application",
            target_type_key="ITComponent",
            attributes_schema=[
                {"key": "costShare", "label": "Share", "type": "cost"},
                {"key": "note", "label": "Note", "type": "text"},
            ],
        )
        await create_stakeholder_role_def(
            db, key="responsible", permissions={"card.view": True, "card.view_costs": True}
        )
        users = {
            "analyst": await create_user(db, email="analyst@test.com", role="analyst"),
            "owner": await create_user(db, email="owner@test.com", role="analyst"),
            "finance": await create_user(db, email="finance@test.com", role="finance"),
        }
        life = {"active": "2024-01-01"}
        a = await create_card(
            db,
            card_type="Application",
            name="A",
            attributes={"costTotalAnnual": 100, "tier": "gold"},
            lifecycle=life,
        )
        b = await create_card(
            db,
            card_type="Application",
            name="B",
            attributes={"costTotalAnnual": 200, "tier": "silver"},
            lifecycle=life,
        )
        server = await create_card(db, card_type="ITComponent", name="Server", lifecycle=life)
        for app in (a, b):
            await create_relation(
                db,
                type_key="relAppToItc",
                source_id=app.id,
                target_id=server.id,
                attributes={"costShare": 5, "note": "n"},
            )
        db.add(Stakeholder(card_id=a.id, user_id=users["owner"].id, role="responsible"))
        await db.flush()
        return {"users": users, "a": a, "b": b, "server": server}

    FULL = {"costTotalAnnual": 100, "tier": "gold"}, {"costTotalAnnual": 200, "tier": "silver"}
    BARE = {"tier": "gold"}, {"tier": "silver"}
    REL_FULL, REL_BARE = {"costShare": 5, "note": "n"}, {"note": "n"}

    async def _apps(self, client, user, url):
        resp = await client.get(url, headers=auth_headers(user))
        assert resp.status_code == 200, resp.text
        items = {i["name"]: i for i in resp.json()["items"]}
        assert set(items) == {"A", "B"}
        return items

    @pytest.mark.parametrize(
        "url",
        [
            "/api/v1/reports/app-portfolio?type=Application",
            "/api/v1/reports/roadmap?type=Application",
        ],
    )
    async def test_each_reader_gets_the_costs_they_may_see(self, client, env, url):
        expected = {
            "analyst": (self.BARE, (self.REL_BARE, self.REL_BARE)),
            "finance": (self.FULL, (self.REL_FULL, self.REL_FULL)),
            # the owner of A: A's own costs and the relation that starts at A
            "owner": ((self.FULL[0], self.BARE[1]), (self.REL_FULL, self.REL_BARE)),
        }
        for who, (cards, relations) in expected.items():
            items = await self._apps(client, env["users"][who], url)
            assert (items["A"]["attributes"], items["B"]["attributes"]) == cards, who
            got = tuple(items[n]["relations"][0]["attributes"] for n in ("A", "B"))
            assert got == relations, who

    async def test_a_relation_listed_on_its_target_follows_its_source(self, client, env):
        # The IT Component has no cost field of its own; its two incoming
        # relations belong to A and to B.
        async def shares(who):
            resp = await client.get(
                "/api/v1/reports/app-portfolio?type=ITComponent",
                headers=auth_headers(env["users"][who]),
            )
            assert resp.status_code == 200, resp.text
            [item] = resp.json()["items"]
            return {r["related_name"]: r["attributes"] for r in item["relations"]}

        assert await shares("analyst") == {"A": self.REL_BARE, "B": self.REL_BARE}
        assert await shares("owner") == {"A": self.REL_FULL, "B": self.REL_BARE}
        assert await shares("finance") == {"A": self.REL_FULL, "B": self.REL_FULL}

    @pytest.mark.parametrize(
        "url",
        [
            "/api/v1/reports/app-portfolio?type=Application",
            "/api/v1/reports/roadmap?type=Application",
        ],
    )
    async def test_a_hidden_relation_type_still_has_its_costs_removed(self, client, db, env, url):
        # A hidden relation type drops out of the payload's `relation_types`,
        # but its rows are still listed on the cards.
        from sqlalchemy import select

        from app.models.relation_type import RelationType

        rt = (
            await db.execute(select(RelationType).where(RelationType.key == "relAppToItc"))
        ).scalar_one()
        rt.is_hidden = True
        await db.flush()

        items = await self._apps(client, env["users"]["analyst"], url)
        assert items["A"]["relations"][0]["attributes"] == self.REL_BARE
        items = await self._apps(client, env["users"]["finance"], url)
        assert items["A"]["relations"][0]["attributes"] == self.REL_FULL

    async def test_the_lifecycle_report_across_all_types(self, client, env):
        async def attributes(who):
            resp = await client.get(
                "/api/v1/reports/roadmap", headers=auth_headers(env["users"][who])
            )
            assert resp.status_code == 200, resp.text
            return {i["name"]: i["attributes"] for i in resp.json()["items"]}

        assert await attributes("analyst") == {"A": self.BARE[0], "B": self.BARE[1], "Server": {}}
        assert await attributes("owner") == {"A": self.FULL[0], "B": self.BARE[1], "Server": {}}
        assert await attributes("finance") == {"A": self.FULL[0], "B": self.FULL[1], "Server": {}}


class TestReportsUnderAViewDeny:
    """A View deny on a card type takes `costs.view` away for that type. The
    Landscape and Capability reports read their cost flag for the type they
    show, so a card of a denied type the reader still opens through a
    stakeholder role comes without its costs — and without them summed."""

    @pytest.fixture
    async def env(self, db):
        from sqlalchemy import select

        from app.models.card_type import CardType
        from app.models.stakeholder import Stakeholder
        from app.services.permission_service import PermissionService
        from tests.conftest import (
            create_relation,
            create_relation_type,
            create_stakeholder_role_def,
        )

        PermissionService.invalidate_type_permission_cache()
        await create_role(db, key="admin", permissions={"*": True})
        await create_role(
            db,
            key="finance",
            permissions={"reports.ea_dashboard": True, "inventory.view": True, "costs.view": True},
        )
        await create_card_type(
            db,
            key="Application",
            fields_schema=[
                {
                    "section": "g",
                    "fields": [
                        {"key": "costTotalAnnual", "type": "cost", "weight": 0},
                        {"key": "tier", "type": "text", "weight": 0},
                    ],
                }
            ],
        )
        await create_card_type(db, key="BusinessCapability", label="Business Capability")
        await create_relation_type(
            db,
            key="relAppToBC",
            label="supports",
            source_type_key="Application",
            target_type_key="BusinessCapability",
        )
        await create_stakeholder_role_def(db, key="watcher", permissions={"card.view": True})
        finance = await create_user(db, email="finance@test.com", role="finance")
        app = await create_card(
            db,
            card_type="Application",
            name="Billing",
            attributes={"costTotalAnnual": 100, "tier": "gold"},
        )
        cap = await create_card(db, card_type="BusinessCapability", name="Finance")
        await create_relation(db, type_key="relAppToBC", source_id=app.id, target_id=cap.id)
        db.add(Stakeholder(card_id=app.id, user_id=finance.id, role="watcher"))
        await db.flush()

        async def deny() -> None:
            ct = (
                await db.execute(select(CardType).where(CardType.key == "Application"))
            ).scalar_one()
            ct.role_permissions = {"finance": {"inventory.view": False}}
            await db.flush()
            PermissionService.invalidate_type_permission_cache()

        yield {"finance": finance, "deny": deny}
        PermissionService.invalidate_type_permission_cache()

    async def _landscape(self, client, user):
        resp = await client.get(
            "/api/v1/reports/landscape?type=Application&group_by=BusinessCapability",
            headers=auth_headers(user),
        )
        assert resp.status_code == 200, resp.text
        [group] = resp.json()["groups"]
        [item] = group["items"]
        return item["attributes"]

    async def _heatmap(self, client, user):
        resp = await client.get(
            "/api/v1/reports/capability-heatmap?metric=app_count", headers=auth_headers(user)
        )
        assert resp.status_code == 200, resp.text
        [item] = resp.json()["items"]
        [app] = item["apps"]
        return item["total_cost"], app["attributes"]

    async def test_without_a_deny_the_reports_carry_the_costs(self, client, env):
        full = {"costTotalAnnual": 100, "tier": "gold"}
        assert await self._landscape(client, env["finance"]) == full
        assert await self._heatmap(client, env["finance"]) == (100.0, full)

    async def test_a_view_deny_on_the_type_takes_the_costs_out_of_both(self, client, env):
        await env["deny"]()
        assert await self._landscape(client, env["finance"]) == {"tier": "gold"}
        assert await self._heatmap(client, env["finance"]) == (0.0, {"tier": "gold"})


@pytest.fixture
async def graph_env(db):
    """The default Viewer, an owner (a Viewer whose stakeholder role on ``A``
    shows its costs) and an admin, over ``A`` and ``B`` -> ``Server``."""
    from app.models.stakeholder import Stakeholder
    from tests.conftest import create_relation, create_relation_type, create_stakeholder_role_def

    assert VIEWER_PERMISSIONS["reports.ea_dashboard"] is True
    assert VIEWER_PERMISSIONS["costs.view"] is False
    await create_role(db, key="admin", permissions={"*": True})
    await create_role(db, key="viewer", permissions=VIEWER_PERMISSIONS)
    await create_role(
        db, key="architect", permissions={**VIEWER_PERMISSIONS, "turbolens.manage": True}
    )
    await create_card_type(
        db,
        key="Application",
        fields_schema=[
            {
                "section": "g",
                "fields": [
                    {"key": "costTotalAnnual", "type": "cost", "weight": 0},
                    {"key": "tier", "type": "text", "weight": 0},
                ],
            }
        ],
    )
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(
        db,
        key="relAppToITC",
        source_type_key="Application",
        target_type_key="ITComponent",
        attributes_schema=[
            {"key": "costShare", "label": "Share", "type": "cost"},
            {"key": "note", "label": "Note", "type": "text"},
        ],
    )
    await create_stakeholder_role_def(
        db, key="responsible", permissions={"card.view": True, "card.view_costs": True}
    )
    users = {
        "admin": await create_user(db, email="admin@test.com", role="admin"),
        "viewer": await create_user(db, email="viewer@test.com", role="viewer"),
        "owner": await create_user(db, email="owner@test.com", role="viewer"),
        "architect": await create_user(db, email="architect@test.com", role="architect"),
        "lead": await create_user(db, email="lead@test.com", role="architect"),
    }
    cards = {
        "A": await create_card(
            db,
            card_type="Application",
            name="A",
            attributes={"costTotalAnnual": 4242, "tier": "gold"},
        ),
        "B": await create_card(
            db,
            card_type="Application",
            name="B",
            attributes={"costTotalAnnual": 99, "tier": "silver"},
        ),
        "Server": await create_card(db, card_type="ITComponent", name="Server"),
    }
    for name, attributes in (("A", {"costShare": 777, "note": "a"}), ("B", {"note": "b"})):
        await create_relation(
            db,
            type_key="relAppToITC",
            source_id=cards[name].id,
            target_id=cards["Server"].id,
            attributes=attributes,
        )
    for who in ("owner", "lead"):
        db.add(Stakeholder(card_id=cards["A"].id, user_id=users[who].id, role="responsible"))
    await db.flush()
    return {"users": users, "cards": cards}


async def _get(client, env, who, url, **params):
    resp = await client.get(url, params=params, headers=auth_headers(env["users"][who]))
    assert resp.status_code == 200, resp.text
    return resp.json()


A_FULL, A_BARE = {"costTotalAnnual": 4242, "tier": "gold"}, {"tier": "gold"}
B_FULL, B_BARE = {"costTotalAnnual": 99, "tier": "silver"}, {"tier": "silver"}


class TestDependenciesRedactCosts:
    """`/reports/dependencies` hands out whole attribute bags, of the cards
    and of the relations; its permission says nothing about money."""

    @pytest.mark.parametrize(
        ("who", "a", "b", "edge_a"),
        [
            ("viewer", A_BARE, B_BARE, {"note": "a"}),
            ("owner", A_FULL, B_BARE, {"costShare": 777, "note": "a"}),
            ("admin", A_FULL, B_FULL, {"costShare": 777, "note": "a"}),
        ],
    )
    async def test_each_reader_gets_the_costs_they_may_see(
        self, client, graph_env, who, a, b, edge_a
    ):
        body = await _get(client, graph_env, who, "/api/v1/reports/dependencies")
        nodes = {n["name"]: n["attributes"] for n in body["nodes"]}
        assert nodes == {"A": a, "B": b, "Server": {}}
        source = {str(graph_env["cards"][n].id): n for n in ("A", "B")}
        edges = {source[e["source"]]: e["attributes"] for e in body["edges"]}
        assert edges == {"A": edge_a, "B": {"note": "b"}}

    @pytest.mark.parametrize(
        ("who", "a"), [("architect", A_BARE), ("lead", A_FULL), ("admin", A_FULL)]
    )
    async def test_the_objective_graph_follows_the_same_rule(self, client, graph_env, who, a):
        body = await _get(
            client,
            graph_env,
            who,
            "/api/v1/turbolens/architect/objective-dependencies",
            objective_ids=str(graph_env["cards"]["A"].id),
        )
        nodes = {n["name"]: n["attributes"] for n in body["nodes"]}
        assert nodes == {"A": a, "Server": {}}


class TestMatrixRedactsCosts:
    URL = "/api/v1/reports/matrix"

    async def _cells(self, client, env, who, *attr, row="Application", col="ITComponent"):
        """The grid as ``{application name: relation attributes}``."""
        body = await _get(client, env, who, self.URL, row_type=row, col_type=col, attr=list(attr))
        names = {str(env["cards"][n].id): n for n in ("A", "B")}
        side = "row_id" if row == "Application" else "col_id"
        return {
            names[cell[side]]: body["attr_sets"][cell["e"][0][2]] for cell in body["intersections"]
        }, body["attr_sets"]

    @pytest.mark.parametrize(
        "axes", [("Application", "ITComponent"), ("ITComponent", "Application")]
    )
    async def test_each_reader_gets_the_costs_they_may_see(self, client, graph_env, axes):
        full = {"costShare": 777, "note": "a"}
        for who, a in (("viewer", {"note": "a"}), ("owner", full), ("admin", full)):
            cells, sets = await self._cells(client, graph_env, who, row=axes[0], col=axes[1])
            assert cells == {"A": a, "B": {"note": "b"}}, who
            # the interned bags hold nothing the cells do not use
            assert sorted(s.get("note", "") for s in sets) == ["", "a", "b"], who
            assert [s for s in sets if "costShare" in s] == [a][: "costShare" in a], who

    async def test_a_cost_filter_narrows_nothing_without_costs_view(self, client, graph_env):
        empty = "relAppToITC.costShare:__empty__"
        for who in ("viewer", "owner"):
            plain = await _get(client, graph_env, who, self.URL, col_type="ITComponent")
            asked = await _get(client, graph_env, who, self.URL, col_type="ITComponent", attr=empty)
            assert asked == plain, who
            assert len(asked["intersections"]) == 2
        # B's relation is the one without a share
        assert set((await self._cells(client, graph_env, "admin", empty))[0]) == {"B"}

    async def test_the_role_is_read_when_it_is_not_cached(self, db, graph_env):
        share, note = ("relAppToITC", "costShare"), ("relAppToITC", "note")
        filters = {share: ("cost", {"777"}), note: ("text", {"a"})}
        axes = {"Application", "ITComponent"}
        for who, expected in (("admin", filters), ("viewer", {note: ("text", {"a"})})):
            PermissionService.invalidate_role_cache()
            asked = await _askable_attr_filters(db, graph_env["users"][who], filters, axes)
            assert asked == expected, who

    async def test_the_other_filters_still_narrow(self, client, graph_env):
        cells, _ = await self._cells(
            client,
            graph_env,
            "viewer",
            "relAppToITC.costShare:__empty__",
            "relAppToITC.note:a",
        )
        assert set(cells) == {"A"}


class TestHeatmapCapabilityCosts:
    """The capability heatmap carries each capability's own attributes beside
    those of its applications."""

    @pytest.mark.parametrize(
        ("who", "held", "other"),
        [("viewer", False, False), ("owner", True, False), ("admin", True, True)],
    )
    async def test_the_capability_itself(self, client, db, who, held, other):
        from app.core.permissions import VIEWER_PERMISSIONS
        from app.models.stakeholder import Stakeholder
        from tests.conftest import create_stakeholder_role_def

        role = "admin" if who == "admin" else "viewer"
        permissions = {"*": True} if who == "admin" else VIEWER_PERMISSIONS
        await create_role(db, key=role, permissions=permissions)
        fields = [{"key": "costRun", "type": "cost"}, {"key": "tier", "type": "text"}]
        await create_card_type(
            db, key="BusinessCapability", fields_schema=[{"section": "g", "fields": fields}]
        )
        await create_stakeholder_role_def(
            db,
            card_type_key="BusinessCapability",
            key="responsible",
            permissions={"card.view": True, "card.view_costs": True},
        )
        user = await create_user(db, email="reader@test.com", role=role)
        full, bare = {"costRun": 7, "tier": "gold"}, {"tier": "gold"}
        mine = await create_card(db, card_type="BusinessCapability", name="Mine", attributes=full)
        await create_card(db, card_type="BusinessCapability", name="Other", attributes=full)
        if who == "owner":
            db.add(Stakeholder(card_id=mine.id, user_id=user.id, role="responsible"))
            await db.flush()

        resp = await client.get(
            "/api/v1/reports/capability-heatmap?metric=app_count", headers=auth_headers(user)
        )
        assert resp.status_code == 200, resp.text
        assert {i["name"]: i["attributes"] for i in resp.json()["items"]} == {
            "Mine": full if held else bare,
            "Other": full if other else bare,
        }
