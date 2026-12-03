"""Integration tests for extended /reports endpoints.

Covers: landscape, portfolio, matrix, roadmap, cost, cost-treemap,
capability-heatmap, dependencies, and data-quality.

These endpoints require a PostgreSQL test database.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.card_type import CardType
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_relation,
    create_relation_type,
    create_role,
    create_user,
)

# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

# Application fields_schema with all fields needed by portfolio tests
APP_FIELDS_SCHEMA = [
    {
        "section": "General",
        "fields": [
            {
                "key": "costTotalAnnual",
                "label": "Annual Cost",
                "type": "cost",
                "weight": 1,
            },
            {
                "key": "functionalFit",
                "label": "Functional Fit",
                "type": "single_select",
                "weight": 1,
                "options": [
                    {"key": "excellent", "label": "Excellent"},
                    {"key": "adequate", "label": "Adequate"},
                    {"key": "insufficient", "label": "Insufficient"},
                ],
            },
            {
                "key": "technicalFit",
                "label": "Technical Fit",
                "type": "single_select",
                "weight": 1,
                "options": [
                    {"key": "excellent", "label": "Excellent"},
                    {"key": "adequate", "label": "Adequate"},
                    {"key": "insufficient", "label": "Insufficient"},
                ],
            },
            {
                "key": "businessCriticality",
                "label": "Business Criticality",
                "type": "single_select",
                "weight": 1,
                "options": [
                    {"key": "mission_critical", "label": "Mission Critical"},
                    {"key": "business_critical", "label": "Business Critical"},
                    {"key": "business_operational", "label": "Business Operational"},
                    {"key": "administrative", "label": "Administrative"},
                ],
            },
        ],
    }
]


@pytest.fixture
async def env(db):
    """Prerequisite data shared by all extended report tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="noreports",
        label="No Reports",
        permissions={
            "inventory.view": True,
            "reports.ea_dashboard": False,
            "reports.portfolio": False,
        },
    )

    app_type = await create_card_type(
        db,
        key="Application",
        label="Application",
        has_hierarchy=True,
        fields_schema=APP_FIELDS_SCHEMA,
    )
    bc_type = await create_card_type(
        db,
        key="BusinessCapability",
        label="Business Capability",
        has_hierarchy=True,
    )
    itc_type = await create_card_type(
        db,
        key="ITComponent",
        label="IT Component",
    )

    await create_relation_type(
        db,
        key="app_to_bc",
        label="Application to Business Capability",
        source_type_key="Application",
        target_type_key="BusinessCapability",
        reverse_label="Business Capability to Application",
    )
    await create_relation_type(
        db,
        key="app_to_itc",
        label="Application to IT Component",
        source_type_key="Application",
        target_type_key="ITComponent",
        reverse_label="IT Component to Application",
    )
    await create_relation_type(
        db,
        key="app_to_app",
        label="Application to Application",
        source_type_key="Application",
        target_type_key="Application",
        reverse_label="Application to Application (reverse)",
    )

    admin = await create_user(db, email="admin@reports-ext.com", role="admin")
    noreports = await create_user(db, email="noreports@reports-ext.com", role="noreports")

    return {
        "admin": admin,
        "noreports": noreports,
        "app_type": app_type,
        "bc_type": bc_type,
        "itc_type": itc_type,
    }


# ---------------------------------------------------------------------------
# Landscape
# ---------------------------------------------------------------------------


class TestLandscape:
    async def test_landscape_empty(self, client, db, env):
        """Landscape returns empty groups/ungrouped with no cards."""
        resp = await client.get(
            "/api/v1/reports/landscape",
            params={"type": "Application", "group_by": "BusinessCapability"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["groups"] == []
        assert data["ungrouped"] == []

    async def test_landscape_with_data(self, client, db, env):
        """Cards are grouped by related type; ungrouped catches the rest."""
        admin = env["admin"]
        bc = await create_card(db, card_type="BusinessCapability", name="Sales", user_id=admin.id)
        app1 = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        await create_card(db, card_type="Application", name="ERP", user_id=admin.id)
        # Link only app1 to bc
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=bc.id)

        resp = await client.get(
            "/api/v1/reports/landscape",
            params={"type": "Application", "group_by": "BusinessCapability"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        # One group with one item
        assert len(data["groups"]) == 1
        assert data["groups"][0]["name"] == "Sales"
        assert len(data["groups"][0]["items"]) == 1
        assert data["groups"][0]["items"][0]["name"] == "CRM"
        # ERP is ungrouped
        assert len(data["ungrouped"]) == 1
        assert data["ungrouped"][0]["name"] == "ERP"

    async def test_landscape_reverse_relation(self, client, db, env):
        """Relation in reverse direction (target=app, source=bc) is still grouped."""
        admin = env["admin"]
        bc = await create_card(db, card_type="BusinessCapability", name="Finance", user_id=admin.id)
        app = await create_card(db, card_type="Application", name="Ledger", user_id=admin.id)
        # Reverse direction: source=bc, target=app
        await create_relation(db, type_key="app_to_bc", source_id=bc.id, target_id=app.id)

        resp = await client.get(
            "/api/v1/reports/landscape",
            params={"type": "Application", "group_by": "BusinessCapability"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["groups"]) == 1
        assert len(data["groups"][0]["items"]) == 1
        assert data["groups"][0]["items"][0]["name"] == "Ledger"

    async def test_landscape_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/landscape",
            params={"type": "Application", "group_by": "BusinessCapability"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Portfolio
# ---------------------------------------------------------------------------


class TestPortfolio:
    async def test_portfolio_empty(self, client, db, env):
        """Portfolio returns empty items list with no cards."""
        resp = await client.get(
            "/api/v1/reports/portfolio",
            params={
                "type": "Application",
                "x_axis": "functionalFit",
                "y_axis": "technicalFit",
                "size_field": "costTotalAnnual",
                "color_field": "businessCriticality",
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["x_axis"] == "functionalFit"
        assert data["y_axis"] == "technicalFit"

    async def test_portfolio_with_data(self, client, db, env):
        """Portfolio returns card attributes mapped to axes."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="CRM",
            user_id=admin.id,
            attributes={
                "functionalFit": "excellent",
                "technicalFit": "adequate",
                "costTotalAnnual": 50000,
                "businessCriticality": "mission_critical",
            },
        )
        await create_card(
            db,
            card_type="Application",
            name="ERP",
            user_id=admin.id,
            attributes={
                "functionalFit": "adequate",
                "technicalFit": "insufficient",
                "costTotalAnnual": 120000,
                "businessCriticality": "business_critical",
            },
        )

        resp = await client.get(
            "/api/v1/reports/portfolio",
            params={
                "type": "Application",
                "x_axis": "functionalFit",
                "y_axis": "technicalFit",
                "size_field": "costTotalAnnual",
                "color_field": "businessCriticality",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2
        names = {item["name"] for item in data["items"]}
        assert names == {"CRM", "ERP"}
        # Verify axis mapping
        crm = next(i for i in data["items"] if i["name"] == "CRM")
        assert crm["x"] == "excellent"
        assert crm["y"] == "adequate"
        assert crm["size"] == 50000
        assert crm["color"] == "mission_critical"

    async def test_portfolio_invalid_field_400(self, client, db, env):
        """Invalid/unknown field name returns 400."""
        resp = await client.get(
            "/api/v1/reports/portfolio",
            params={
                "type": "Application",
                "x_axis": "nonExistentField",
                "y_axis": "technicalFit",
                "size_field": "costTotalAnnual",
                "color_field": "businessCriticality",
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_portfolio_unsafe_field_format_400(self, client, db, env):
        """Field name with special characters is rejected."""
        resp = await client.get(
            "/api/v1/reports/portfolio",
            params={
                "type": "Application",
                "x_axis": "field; DROP TABLE",
                "y_axis": "technicalFit",
                "size_field": "costTotalAnnual",
                "color_field": "businessCriticality",
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_portfolio_permission_denied(self, client, db, env):
        """User without reports.portfolio gets 403."""
        resp = await client.get(
            "/api/v1/reports/portfolio",
            params={
                "type": "Application",
                "x_axis": "functionalFit",
                "y_axis": "technicalFit",
                "size_field": "costTotalAnnual",
                "color_field": "businessCriticality",
            },
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Matrix
# ---------------------------------------------------------------------------


class TestMatrix:
    async def test_matrix_empty(self, client, db, env):
        """Matrix returns empty rows/columns/intersections with no cards."""
        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "BusinessCapability"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["rows"] == []
        assert data["columns"] == []
        assert data["intersections"] == []

    async def test_matrix_with_data(self, client, db, env):
        """Matrix returns rows, columns, and intersections from relations."""
        admin = env["admin"]
        app1 = await create_card(db, card_type="Application", name="App A", user_id=admin.id)
        app2 = await create_card(db, card_type="Application", name="App B", user_id=admin.id)
        bc1 = await create_card(db, card_type="BusinessCapability", name="Cap X", user_id=admin.id)
        bc2 = await create_card(db, card_type="BusinessCapability", name="Cap Y", user_id=admin.id)
        # App A -> Cap X, App B -> Cap Y
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=bc1.id)
        await create_relation(db, type_key="app_to_bc", source_id=app2.id, target_id=bc2.id)

        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "BusinessCapability"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["rows"]) == 2
        assert len(data["columns"]) == 2
        assert len(data["intersections"]) == 2

        # Verify specific intersections
        row_names = {r["name"] for r in data["rows"]}
        col_names = {c["name"] for c in data["columns"]}
        assert row_names == {"App A", "App B"}
        assert col_names == {"Cap X", "Cap Y"}

    async def test_matrix_same_type_diagonal(self, client, db, env):
        """When row_type == col_type, self-relations appear on the diagonal."""
        admin = env["admin"]
        await create_card(db, card_type="Application", name="Solo App", user_id=admin.id)

        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "Application"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["rows"]) == 1
        assert len(data["columns"]) == 1
        # Self-relation on diagonal
        assert len(data["intersections"]) == 1
        ix = data["intersections"][0]
        assert ix["row_id"] == ix["col_id"]

    async def test_matrix_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "BusinessCapability"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403

    async def test_matrix_unknown_card_type(self, client, db, env):
        """An axis naming a card type that does not exist is a 400, not an empty grid."""
        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "NoSuchType"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400


# ---------------------------------------------------------------------------
# Matrix — relation semantics (type, direction, attributes) and filtering
# ---------------------------------------------------------------------------


@pytest.fixture
async def matrix_env(db, env):
    """Adds attributed relation types and a small App x DataObject landscape.

    The attribute keys here are deliberately arbitrary: the endpoint reads them
    out of each relation type's ``attributes_schema``, so these tests would pass
    just the same with any other admin-defined dimension.
    """
    admin = env["admin"]
    await create_card_type(db, key="DataObject", label="Data Object")

    await create_relation_type(
        db,
        key="app_to_do",
        label="uses",
        source_type_key="Application",
        target_type_key="DataObject",
        attributes_schema=[
            {"key": "flagA", "label": "Flag A", "type": "boolean"},
            {"key": "flagB", "label": "Flag B", "type": "boolean"},
            {
                "key": "usage",
                "label": "Usage",
                "type": "single_select",
                "options": [{"key": "owner", "label": "Owner"}, {"key": "user", "label": "User"}],
            },
        ],
    )
    # The reverse ordered pair is a distinct relation type — the metamodel
    # allows one per *ordered* pair, so an axis pair can involve two.
    await create_relation_type(
        db,
        key="do_to_app",
        label="feeds",
        source_type_key="DataObject",
        target_type_key="Application",
    )

    app_a = await create_card(db, card_type="Application", name="App A", user_id=admin.id)
    app_b = await create_card(db, card_type="Application", name="App B", user_id=admin.id)
    do_x = await create_card(db, card_type="DataObject", name="DO X", user_id=admin.id)
    do_y = await create_card(db, card_type="DataObject", name="DO Y", user_id=admin.id)
    return {**env, "app_a": app_a, "app_b": app_b, "do_x": do_x, "do_y": do_y}


async def _matrix(client, user, **params):
    resp = await client.get(
        "/api/v1/reports/matrix",
        params={"row_type": "Application", "col_type": "DataObject", **params},
        headers=auth_headers(user),
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


def _cell(data, row_id, col_id):
    for ix in data["intersections"]:
        if ix["row_id"] == str(row_id) and ix["col_id"] == str(col_id):
            return ix
    raise AssertionError(f"no cell for {row_id} x {col_id}")


class TestMatrixRelationSemantics:
    async def test_edge_carries_relation_type_direction_and_attributes(
        self, client, db, matrix_env
    ):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"flagA": True, "usage": "owner"},
        )

        data = await _matrix(client, e["admin"])

        assert data["relation_types"] == ["app_to_do", "do_to_app"]
        edges = _cell(data, e["app_a"].id, e["do_x"].id)["e"]
        assert len(edges) == 1
        rt_idx, orientation, attr_idx = edges[0]
        assert data["relation_types"][rt_idx] == "app_to_do"
        assert orientation == "f"  # the row card is the relation's source
        assert data["attr_sets"][attr_idx] == {"flagA": True, "usage": "owner"}

    async def test_reverse_orientation_when_row_card_is_the_target(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db, type_key="do_to_app", source_id=e["do_x"].id, target_id=e["app_a"].id
        )

        data = await _matrix(client, e["admin"])

        _, orientation, attr_idx = _cell(data, e["app_a"].id, e["do_x"].id)["e"][0]
        assert orientation == "r"
        assert data["attr_sets"][attr_idx] == {}

    async def test_counts_every_relation_between_the_same_pair(self, client, db, matrix_env):
        """Two relation types linking the same two cards are two edges, not one.

        The endpoint used to collapse intersections into a set, so a cell could
        never report more than one relation.
        """
        e = matrix_env
        await create_relation(
            db, type_key="app_to_do", source_id=e["app_a"].id, target_id=e["do_x"].id
        )
        await create_relation(
            db, type_key="do_to_app", source_id=e["do_x"].id, target_id=e["app_a"].id
        )

        data = await _matrix(client, e["admin"])

        assert len(_cell(data, e["app_a"].id, e["do_x"].id)["e"]) == 2

    async def test_attribute_sets_are_interned(self, client, db, matrix_env):
        """Repeated attribute bags are stored once and referenced by index."""
        e = matrix_env
        for target in (e["do_x"].id, e["do_y"].id):
            await create_relation(
                db,
                type_key="app_to_do",
                source_id=e["app_a"].id,
                target_id=target,
                attributes={"usage": "owner"},
            )
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_b"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "owner"},
        )

        data = await _matrix(client, e["admin"])

        # index 0 is the always-present empty bag, index 1 the shared one
        assert data["attr_sets"] == [{}, {"usage": "owner"}]
        indices = {ix["e"][0][2] for ix in data["intersections"] if ix["e"]}
        assert indices == {1}

    async def test_attributes_not_declared_in_the_schema_are_dropped(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "user", "strayKey": "leftover"},
        )

        data = await _matrix(client, e["admin"])

        attr_idx = _cell(data, e["app_a"].id, e["do_x"].id)["e"][0][2]
        assert data["attr_sets"][attr_idx] == {"usage": "user"}

    async def test_self_matrix_diagonal_carries_no_edges(self, client, db, env):
        """The diagonal of a same-type matrix is structure, not a relationship."""
        admin = env["admin"]
        solo = await create_card(db, card_type="Application", name="Solo", user_id=admin.id)

        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "Application"},
            headers=auth_headers(admin),
        )
        data = resp.json()

        assert _cell(data, solo.id, solo.id)["e"] == []


class TestMatrixFilters:
    async def test_filter_by_relation_type(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db, type_key="app_to_do", source_id=e["app_a"].id, target_id=e["do_x"].id
        )
        await create_relation(
            db, type_key="do_to_app", source_id=e["do_y"].id, target_id=e["app_b"].id
        )

        data = await _matrix(client, e["admin"], relation_types="app_to_do")

        # `relation_types` is the index space the edges refer into, not the
        # filtered set — it always lists the types declared for the pair.
        assert data["relation_types"] == ["app_to_do", "do_to_app"]
        edges = _cell(data, e["app_a"].id, e["do_x"].id)["e"]
        assert len(edges) == 1
        assert data["relation_types"][edges[0][0]] == "app_to_do"
        assert all(
            not ix["e"] for ix in data["intersections"] if ix["row_id"] == str(e["app_b"].id)
        )

    async def test_filter_by_select_value(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "owner"},
        )
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_b"].id,
            target_id=e["do_y"].id,
            attributes={"usage": "user"},
        )

        data = await _matrix(client, e["admin"], attr="app_to_do.usage:owner")

        rows_with_edges = {ix["row_id"] for ix in data["intersections"] if ix["e"]}
        assert rows_with_edges == {str(e["app_a"].id)}

    async def test_filter_by_several_values_of_one_field_ors_them(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "owner"},
        )
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_b"].id,
            target_id=e["do_y"].id,
            attributes={"usage": "user"},
        )

        resp = await client.get(
            "/api/v1/reports/matrix",
            params=[
                ("row_type", "Application"),
                ("col_type", "DataObject"),
                ("attr", "app_to_do.usage:owner"),
                ("attr", "app_to_do.usage:user"),
            ],
            headers=auth_headers(e["admin"]),
        )
        data = resp.json()

        rows_with_edges = {ix["row_id"] for ix in data["intersections"] if ix["e"]}
        assert rows_with_edges == {str(e["app_a"].id), str(e["app_b"].id)}

    async def test_filter_by_boolean_value(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"flagA": True},
        )
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_b"].id,
            target_id=e["do_x"].id,
            attributes={"flagA": False},
        )

        data = await _matrix(client, e["admin"], attr="app_to_do.flagA:true")

        rows_with_edges = {ix["row_id"] for ix in data["intersections"] if ix["e"]}
        assert rows_with_edges == {str(e["app_a"].id)}

    async def test_filter_on_unset_value(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "owner"},
        )
        await create_relation(
            db, type_key="app_to_do", source_id=e["app_b"].id, target_id=e["do_x"].id
        )
        # A key stored with a JSON null is unset too.
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_y"].id,
            attributes={"usage": None},
        )

        data = await _matrix(client, e["admin"], attr="app_to_do.usage:__empty__")

        # A pair whose only relation is filtered out carries no intersection.
        linked = {(ix["row_id"], ix["col_id"]) for ix in data["intersections"] if ix["e"]}
        assert linked == {
            (str(e["app_b"].id), str(e["do_x"].id)),
            (str(e["app_a"].id), str(e["do_y"].id)),
        }

    async def test_filter_by_number_value(self, client, db, matrix_env):
        """A number matches by value; a filter value that is no number matches
        the stored text exactly."""
        from app.models.relation_type import RelationType

        e = matrix_env
        rt = (
            await db.execute(select(RelationType).where(RelationType.key == "app_to_do"))
        ).scalar_one()
        rt.attributes_schema = [
            *rt.attributes_schema,
            {"key": "weight", "label": "Weight", "type": "number"},
        ]
        await db.flush()
        for source, target, weight in (
            ("app_a", "do_x", 2),
            ("app_b", "do_x", 3),
            ("app_a", "do_y", "heavy"),
        ):
            await create_relation(
                db,
                type_key="app_to_do",
                source_id=e[source].id,
                target_id=e[target].id,
                attributes={"weight": weight},
            )

        def linked(data):
            return {(ix["row_id"], ix["col_id"]) for ix in data["intersections"] if ix["e"]}

        two = await _matrix(client, e["admin"], attr="app_to_do.weight:2")
        assert linked(two) == {(str(e["app_a"].id), str(e["do_x"].id))}
        heavy = await _matrix(client, e["admin"], attr="app_to_do.weight:heavy")
        assert linked(heavy) == {(str(e["app_a"].id), str(e["do_y"].id))}

    async def test_filter_is_scoped_to_its_own_relation_type(self, client, db, matrix_env):
        """A filter on one relation type must not discard the other type's edges."""
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "user"},
        )
        await create_relation(
            db, type_key="do_to_app", source_id=e["do_y"].id, target_id=e["app_b"].id
        )

        data = await _matrix(client, e["admin"], attr="app_to_do.usage:owner")

        rows_with_edges = {ix["row_id"] for ix in data["intersections"] if ix["e"]}
        assert rows_with_edges == {str(e["app_b"].id)}

    async def test_filter_by_direction(self, client, db, matrix_env):
        e = matrix_env
        await create_relation(
            db, type_key="app_to_do", source_id=e["app_a"].id, target_id=e["do_x"].id
        )
        await create_relation(
            db, type_key="do_to_app", source_id=e["do_y"].id, target_id=e["app_b"].id
        )

        forward = await _matrix(client, e["admin"], direction="forward")
        reverse = await _matrix(client, e["admin"], direction="reverse")

        assert {ix["row_id"] for ix in forward["intersections"] if ix["e"]} == {str(e["app_a"].id)}
        assert {ix["row_id"] for ix in reverse["intersections"] if ix["e"]} == {str(e["app_b"].id)}

    async def test_filters_never_prune_the_card_lists(self, client, db, matrix_env):
        """Cards always ship in full — pruning them would break the parent chain.

        The client hides cards with no surviving edge; it cannot rebuild a
        hierarchy whose intermediate nodes the server dropped.
        """
        e = matrix_env
        await create_relation(
            db,
            type_key="app_to_do",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"usage": "owner"},
        )

        data = await _matrix(client, e["admin"], attr="app_to_do.usage:user")

        assert len(data["rows"]) == 2
        assert len(data["columns"]) == 2
        assert all(not ix["e"] for ix in data["intersections"])

    @pytest.mark.parametrize(
        "bad",
        [
            "no-separators",
            "app_to_do.usage",  # missing :value
            "usage:owner",  # missing relation-type prefix
            "not_a_type.usage:owner",  # relation type not on these axes
            "app_to_do.notAField:owner",  # field not declared on that type
        ],
    )
    async def test_malformed_attribute_filter_is_rejected(self, client, db, matrix_env, bad):
        """A typo must fail loudly — silently widening the result set is worse."""
        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "Application", "col_type": "DataObject", "attr": bad},
            headers=auth_headers(matrix_env["admin"]),
        )
        assert resp.status_code == 400

    async def test_relation_type_filter_naming_no_real_type_is_rejected(
        self, client, db, matrix_env
    ):
        """A key that exists nowhere is a typo; one declared elsewhere is not."""
        resp = await client.get(
            "/api/v1/reports/matrix",
            params={
                "row_type": "Application",
                "col_type": "DataObject",
                "relation_types": "not_a_real_relation_type",
            },
            headers=auth_headers(matrix_env["admin"]),
        )
        assert resp.status_code == 400

    async def test_relation_type_filter_accepts_a_type_declared_for_another_pair(
        self, client, db, matrix_env
    ):
        # `app_to_itc` is declared Application -> ITComponent, but a relation of
        # that type between an Application and a Data Object still connects the
        # two axes, so filtering on it is a legitimate question, not an error.
        e = matrix_env
        await create_relation(
            db, type_key="app_to_itc", source_id=e["app_a"].id, target_id=e["do_x"].id
        )

        data = await _matrix(client, e["admin"], relation_types="app_to_itc")

        assert sum(len(ix["e"]) for ix in data["intersections"]) == 1


class TestMatrixRelationTypeCoverage:
    """Which relations belong in the grid is decided by the cards they connect.

    Restricting to the relation types the metamodel declares for the axis pair
    silently drops relations whose type was renamed, imported, or declared for
    another pair — they connect the two cards all the same.
    """

    async def test_includes_a_relation_whose_type_is_not_declared_for_the_pair(
        self, client, db, matrix_env
    ):
        e = matrix_env
        await create_relation(
            db, type_key="app_to_itc", source_id=e["app_a"].id, target_id=e["do_x"].id
        )

        data = await _matrix(client, e["admin"])

        edges = _cell(data, e["app_a"].id, e["do_x"].id)["e"]
        assert len(edges) == 1
        assert data["relation_types"][edges[0][0]] == "app_to_itc"

    async def test_lists_declared_types_first_then_the_ones_found_in_the_data(
        self, client, db, matrix_env
    ):
        e = matrix_env
        await create_relation(
            db, type_key="app_to_itc", source_id=e["app_a"].id, target_id=e["do_x"].id
        )

        data = await _matrix(client, e["admin"])

        assert data["relation_types"][:2] == ["app_to_do", "do_to_app"]
        assert "app_to_itc" in data["relation_types"]

    async def test_includes_relations_when_the_metamodel_declares_none_for_the_pair(
        self, client, db, env
    ):
        """A pair the metamodel says nothing about still shows what is there."""
        admin = env["admin"]
        app = await create_card(db, card_type="Application", name="App", user_id=admin.id)
        itc = await create_card(db, card_type="ITComponent", name="Component", user_id=admin.id)
        # ITComponent has no declared relation type back to Application.
        await create_relation(db, type_key="app_to_itc", source_id=app.id, target_id=itc.id)

        resp = await client.get(
            "/api/v1/reports/matrix",
            params={"row_type": "ITComponent", "col_type": "Application"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()

        edges = _cell(data, itc.id, app.id)["e"]
        assert len(edges) == 1
        assert data["relation_types"][edges[0][0]] == "app_to_itc"
        # The row card is the relation's target, so the row reads as reverse.
        assert edges[0][1] == "r"

    async def test_attributes_are_read_through_the_relations_own_schema(
        self, client, db, matrix_env
    ):
        """Even for a type not declared for this pair."""
        e = matrix_env
        await create_relation_type(
            db,
            key="app_to_do_legacy",
            label="legacy",
            source_type_key="Application",
            target_type_key="ITComponent",
            attributes_schema=[{"key": "legacyFlag", "label": "Legacy", "type": "boolean"}],
        )
        await create_relation(
            db,
            type_key="app_to_do_legacy",
            source_id=e["app_a"].id,
            target_id=e["do_x"].id,
            attributes={"legacyFlag": True, "unknownKey": "x"},
        )

        data = await _matrix(client, e["admin"])

        edges = _cell(data, e["app_a"].id, e["do_x"].id)["e"]
        assert data["attr_sets"][edges[0][2]] == {"legacyFlag": True}


# ---------------------------------------------------------------------------
# Roadmap
# ---------------------------------------------------------------------------


class TestRoadmap:
    async def test_roadmap_empty(self, client, db, env):
        """Roadmap returns empty items with no cards."""
        resp = await client.get(
            "/api/v1/reports/roadmap",
            params={"type": "Application"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []

    async def test_roadmap_with_lifecycle(self, client, db, env):
        """Cards with lifecycle dates appear in roadmap."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="Legacy App",
            user_id=admin.id,
            lifecycle={
                "plan": "2020-01-01",
                "phaseIn": "2020-06-01",
                "active": "2021-01-01",
                "phaseOut": "2025-01-01",
                "endOfLife": "2026-01-01",
            },
        )
        # Card without lifecycle should not appear
        await create_card(
            db,
            card_type="Application",
            name="New App",
            user_id=admin.id,
            lifecycle={},
        )

        resp = await client.get(
            "/api/v1/reports/roadmap",
            params={"type": "Application"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["name"] == "Legacy App"
        assert data["items"][0]["lifecycle"]["active"] == "2021-01-01"

    async def test_roadmap_no_type_filter(self, client, db, env):
        """Without type filter, all types with lifecycle are returned."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="App With LC",
            user_id=admin.id,
            lifecycle={"active": "2022-01-01"},
        )
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Cap With LC",
            user_id=admin.id,
            lifecycle={"active": "2023-01-01"},
        )

        resp = await client.get(
            "/api/v1/reports/roadmap",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2
        types = {item["type"] for item in data["items"]}
        assert types == {"Application", "BusinessCapability"}

    async def test_roadmap_with_type_carries_the_filter_payload(self, client, db, env):
        """With a type, the rows carry relations and tags for the shared filters (#1305)."""
        admin = env["admin"]
        parent = await create_card(db, card_type="BusinessCapability", name="Operations")
        child = await create_card(
            db, card_type="BusinessCapability", name="Shipping", parent_id=parent.id
        )
        app = await create_card(
            db,
            card_type="Application",
            name="Dispatch",
            subtype="microservice",
            lifecycle={"phaseOut": "2027-01-01"},
            attributes={"businessCriticality": "mission_critical"},
        )
        await create_card(db, card_type="Application", name="Undated")
        await create_relation(db, type_key="app_to_bc", source_id=app.id, target_id=child.id)

        resp = await client.get(
            "/api/v1/reports/roadmap",
            params={"type": "Application"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert set(data) == {
            "items",
            "fields_schema",
            "relation_types",
            "groupable_types",
            "tag_groups",
            "stakeholder_roles",
            "stakeholder_people",
        }
        assert [i["name"] for i in data["items"]] == ["Dispatch"]
        item = data["items"][0]
        assert item["type"] == "Application"
        assert item["subtype"] == "microservice"
        assert item["attributes"] == {"businessCriticality": "mission_critical"}
        assert item["tag_ids"] == []
        assert [(r["relation_type"], r["related_id"]) for r in item["relations"]] == [
            ("app_to_bc", str(child.id))
        ]
        caps = {m["name"]: m for m in data["groupable_types"]["BusinessCapability"]}
        assert caps["Operations"]["ancestor_only"] is True
        assert caps["Shipping"]["parent_id"] == str(parent.id)
        assert data["fields_schema"] == APP_FIELDS_SCHEMA

    async def test_roadmap_without_type_keeps_the_plain_rows(self, client, db, env):
        """All types: no filter payload, rows unchanged."""
        await create_card(
            db, card_type="Application", name="Plain", lifecycle={"active": "2022-01-01"}
        )
        resp = await client.get("/api/v1/reports/roadmap", headers=auth_headers(env["admin"]))
        assert resp.status_code == 200
        data = resp.json()
        assert set(data) == {"items"}
        assert set(data["items"][0]) == {"id", "name", "type", "subtype", "lifecycle", "attributes"}

    async def test_roadmap_unknown_or_hidden_type_is_not_an_error(self, client, db, env):
        """A saved report naming a type that is gone or hidden still opens."""
        await create_card_type(db, key="Legacy", label="Legacy", is_hidden=True)
        await create_card(
            db, card_type="Legacy", name="Old Box", lifecycle={"active": "2010-01-01"}
        )
        for type_key, names in (("Ghost", []), ("Legacy", ["Old Box"])):
            resp = await client.get(
                "/api/v1/reports/roadmap",
                params={"type": type_key},
                headers=auth_headers(env["admin"]),
            )
            assert resp.status_code == 200
            data = resp.json()
            assert set(data) == {"items"}
            assert [i["name"] for i in data["items"]] == names

    async def test_roadmap_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/roadmap",
            params={"type": "Application"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


@pytest.fixture
async def dated_env(db, env):
    """Hub (Application) related to three IT Components through dated
    relations — one per window of ``tests.relation_windows`` that has dates —
    plus everything the relation sub-rows must leave out."""
    from tests.relation_windows import WINDOWS

    hub = await create_card(
        db, card_type="Application", name="Hub", lifecycle={"active": "2020-01-01"}
    )
    # Named so a case-sensitive sort would order them differently.
    names = {"current": "beta Current", "ended": "Alpha Ended", "planned": "Charlie Planned"}
    itcs = {}
    for window, name in names.items():
        itcs[window] = await create_card(db, card_type="ITComponent", name=name)
        await create_relation(
            db,
            type_key="app_to_itc",
            source_id=hub.id,
            target_id=itcs[window].id,
            lifecycle=WINDOWS[window],
            # A relation attribute may be a cost: it must never travel here.
            attributes={"costTotalAnnual": 98765},
        )
    # Undated: always in effect, but nothing to draw.
    undated = await create_card(db, card_type="ITComponent", name="Undated Server")
    await create_relation(db, type_key="app_to_itc", source_id=hub.id, target_id=undated.id)
    # A self-referencing type: the row belongs to both of its cards.
    peer = await create_card(db, card_type="Application", name="Peer")
    await create_relation(
        db,
        type_key="app_to_app",
        source_id=hub.id,
        target_id=peer.id,
        lifecycle=WINDOWS["current"],
    )
    # Archived far end, hidden relation type, hidden card type: all dropped.
    archived = await create_card(
        db, card_type="ITComponent", name="Archived Server", status="ARCHIVED"
    )
    await create_relation(
        db,
        type_key="app_to_itc",
        source_id=hub.id,
        target_id=archived.id,
        lifecycle=WINDOWS["current"],
    )
    await create_relation_type(
        db,
        key="app_to_bc_hidden",
        label="retired link",
        source_type_key="Application",
        target_type_key="BusinessCapability",
        is_hidden=True,
    )
    cap = await create_card(db, card_type="BusinessCapability", name="Hidden Link Cap")
    await create_relation(
        db,
        type_key="app_to_bc_hidden",
        source_id=hub.id,
        target_id=cap.id,
        lifecycle=WINDOWS["current"],
    )
    await create_card_type(db, key="Legacy", label="Legacy", is_hidden=True)
    await create_relation_type(
        db,
        key="app_to_legacy",
        label="ran on",
        source_type_key="Application",
        target_type_key="Legacy",
    )
    box = await create_card(db, card_type="Legacy", name="Legacy Box")
    await create_relation(
        db,
        type_key="app_to_legacy",
        source_id=hub.id,
        target_id=box.id,
        lifecycle=WINDOWS["current"],
    )
    return {**env, "hub": hub, "itcs": itcs, "undated": undated, "peer": peer}


def _hub_entries(dated_env) -> list[dict]:
    """Hub's relation sub-rows, as the report must receive them."""
    from tests.relation_windows import WINDOWS

    itcs = dated_env["itcs"]

    def entry(window: str) -> dict:
        return {
            "relation_type": "app_to_itc",
            "direction": "outgoing",
            "related_id": str(itcs[window].id),
            "related_name": itcs[window].name,
            "related_type": "ITComponent",
            "lifecycle": WINDOWS[window],
        }

    peer = {
        "relation_type": "app_to_app",
        "direction": "outgoing",
        "related_id": str(dated_env["peer"].id),
        "related_name": "Peer",
        "related_type": "Application",
        "lifecycle": WINDOWS["current"],
    }
    # By the other card's name, case-insensitively.
    return [entry("ended"), entry("current"), entry("planned"), peer]


async def _roadmap(client, user, **params):
    resp = await client.get("/api/v1/reports/roadmap", params=params, headers=auth_headers(user))
    assert resp.status_code == 200
    return resp


def _by_name(data) -> dict[str, dict]:
    return {i["name"]: i for i in data["items"]}


class TestRoadmapRelationLifecycles:
    """``relation_lifecycles``: the Lifecycle report's relation sub-rows."""

    async def test_typed_lists_every_dated_relation_on_its_cards(self, client, db, dated_env):
        from tests.relation_windows import WINDOWS

        data = (await _roadmap(client, dated_env["admin"], type="Application")).json()
        items = _by_name(data)
        assert set(items) == {"Hub", "Peer"}
        assert items["Hub"]["relation_lifecycles"] == _hub_entries(dated_env)
        # The other end of the self-pair sees the same row as incoming.
        assert items["Peer"]["relation_lifecycles"] == [
            {
                "relation_type": "app_to_app",
                "direction": "incoming",
                "related_id": str(dated_env["hub"].id),
                "related_name": "Hub",
                "related_type": "Application",
                "lifecycle": WINDOWS["current"],
            }
        ]
        # Peer has no dates of its own and is listed for its relation alone.
        assert items["Peer"]["lifecycle"] == {}

    async def test_filters_keep_reading_relations_in_effect_today(self, client, db, dated_env):
        data = (await _roadmap(client, dated_env["admin"], type="Application")).json()
        hub = _by_name(data)["Hub"]
        assert sorted((r["relation_type"], r["related_name"]) for r in hub["relations"]) == sorted(
            [
                ("app_to_itc", "beta Current"),
                ("app_to_itc", "Undated Server"),
                ("app_to_app", "Peer"),
                # The filter payload's own rules are unchanged by the sub-rows.
                ("app_to_bc_hidden", "Hidden Link Cap"),
                ("app_to_legacy", "Legacy Box"),
            ]
        )
        assert all("lifecycle" not in r for r in hub["relations"])

    async def test_typed_on_the_target_type_lists_undated_cards_by_their_relation(
        self, client, db, dated_env
    ):
        data = (await _roadmap(client, dated_env["admin"], type="ITComponent")).json()
        items = _by_name(data)
        # The undated server has only an undated relation: nothing to draw.
        assert set(items) == {"Alpha Ended", "beta Current", "Charlie Planned"}
        hub = dated_env["hub"]
        for name, item in items.items():
            assert item["lifecycle"] == {}
            assert item["relation_lifecycles"] == [
                {
                    "relation_type": "app_to_itc",
                    "direction": "incoming",
                    "related_id": str(hub.id),
                    "related_name": "Hub",
                    "related_type": "Application",
                    "lifecycle": next(
                        e["lifecycle"] for e in _hub_entries(dated_env) if e["related_name"] == name
                    ),
                }
            ]

    async def test_all_types_lists_both_ends(self, client, db, dated_env):
        data = (await _roadmap(client, dated_env["admin"])).json()
        items = _by_name(data)
        assert set(items) == {"Hub", "Peer", "Alpha Ended", "beta Current", "Charlie Planned"}
        assert items["Hub"]["relation_lifecycles"] == _hub_entries(dated_env)
        assert items["Peer"]["relation_lifecycles"][0]["direction"] == "incoming"
        assert items["beta Current"]["relation_lifecycles"][0]["related_name"] == "Hub"
        assert set(items["Hub"]) == {
            "id",
            "name",
            "type",
            "subtype",
            "lifecycle",
            "attributes",
            "relation_lifecycles",
        }

    async def test_a_card_without_dated_relations_carries_no_key(self, client, db, dated_env):
        await create_card(
            db, card_type="Application", name="Plain", lifecycle={"active": "2022-01-01"}
        )
        for params in ({}, {"type": "Application"}):
            items = _by_name((await _roadmap(client, dated_env["admin"], **params)).json())
            assert "relation_lifecycles" not in items["Plain"]

    async def test_no_relation_attribute_travels(self, client, db, dated_env):
        for params in ({}, {"type": "Application"}, {"type": "ITComponent"}):
            data = (await _roadmap(client, dated_env["admin"], **params)).json()
            for item in data["items"]:
                for entry in item.get("relation_lifecycles", []):
                    assert "attributes" not in entry
            assert "98765" not in json.dumps([i.get("relation_lifecycles") for i in data["items"]])

    async def test_dropped_rows_never_appear(self, client, db, dated_env):
        for params in ({}, {"type": "Application"}):
            data = (await _roadmap(client, dated_env["admin"], **params)).json()
            rows = json.dumps([i.get("relation_lifecycles") for i in data["items"]])
            # Archived far end, hidden relation type, hidden card type.
            for name in ("Archived Server", "Hidden Link Cap", "Legacy Box"):
                assert name not in rows
            assert "Archived Server" not in json.dumps(data)
            hub = _by_name(data)["Hub"]
            assert {e["relation_type"] for e in hub["relation_lifecycles"]} == {
                "app_to_itc",
                "app_to_app",
            }
        # Asked for the hidden type itself, its card is listed without them.
        data = (await _roadmap(client, dated_env["admin"], type="Legacy")).json()
        assert data == {"items": []}

    async def test_permission_denied(self, client, db, dated_env):
        resp = await client.get(
            "/api/v1/reports/roadmap", headers=auth_headers(dated_env["noreports"])
        )
        assert resp.status_code == 403

    async def test_an_archived_source_drops_the_relation_from_both_ends(
        self, client, db, dated_env
    ):
        """The archived card is the SOURCE here: the existing fixture only
        archives a target, so this is the source end's ACTIVE condition."""
        from tests.relation_windows import WINDOWS

        retired = await create_card(
            db,
            card_type="Application",
            name="Retired Sender",
            status="ARCHIVED",
            lifecycle={"active": "2015-01-01"},
        )
        box = await create_card(db, card_type="ITComponent", name="Orphan Box")
        await create_relation(
            db,
            type_key="app_to_itc",
            source_id=retired.id,
            target_id=box.id,
            lifecycle=WINDOWS["current"],
        )
        for params in ({}, {"type": "ITComponent"}, {"type": "Application"}):
            data = (await _roadmap(client, dated_env["admin"], **params)).json()
            # Neither card is listed (the target has no other dates), and no
            # card's dated relations name either of them.
            assert {"Retired Sender", "Orphan Box"}.isdisjoint(_by_name(data))
            rows = json.dumps([i.get("relation_lifecycles") for i in data["items"]])
            assert "Retired Sender" not in rows
            assert "Orphan Box" not in rows

    async def test_a_source_of_a_hidden_card_type_drops_the_relation(self, client, db, dated_env):
        """The hidden card type is the SOURCE type here (the fixture hides a
        target type only)."""
        from tests.relation_windows import WINDOWS

        await create_card_type(db, key="Ghost", label="Ghost", is_hidden=True)
        await create_relation_type(
            db,
            key="ghost_to_itc",
            label="haunts",
            source_type_key="Ghost",
            target_type_key="ITComponent",
        )
        ghost = await create_card(db, card_type="Ghost", name="Ghost Sender")
        box = await create_card(db, card_type="ITComponent", name="Haunted Box")
        await create_relation(
            db,
            type_key="ghost_to_itc",
            source_id=ghost.id,
            target_id=box.id,
            lifecycle=WINDOWS["current"],
        )
        for params in ({}, {"type": "ITComponent"}):
            data = (await _roadmap(client, dated_env["admin"], **params)).json()
            assert {"Ghost Sender", "Haunted Box"}.isdisjoint(_by_name(data))
            rows = json.dumps([i.get("relation_lifecycles") for i in data["items"]])
            assert "Ghost Sender" not in rows
            assert "Haunted Box" not in rows

    async def test_a_reports_only_role_reads_both_ends_in_module_mode(self, client, db, dated_env):
        """No ``inventory.view`` and no View cell: module mode reads the whole
        landscape, inventory mode would read nothing — so each end of the
        relation must be scoped in module mode for the rows to appear."""
        from tests.relation_windows import WINDOWS

        await create_role(
            db,
            key="reports_only",
            label="Reports only",
            permissions={"reports.ea_dashboard": True},
        )
        reader = await create_user(db, email="reportsonly@reports-ext.com", role="reports_only")
        itcs = dated_env["itcs"]
        for params in ({}, {"type": "Application"}):
            items = _by_name((await _roadmap(client, reader, **params)).json())
            # Hub is the SOURCE of its dated relations: they need the target
            # (the IT Components) read in module mode.
            assert items["Hub"]["relation_lifecycles"] == _hub_entries(dated_env)
        items = _by_name((await _roadmap(client, reader, type="ITComponent")).json())
        # Each IT Component is the TARGET: its row needs the source (Hub) read
        # in module mode.
        assert set(items) == {card.name for card in itcs.values()}
        assert items["beta Current"]["relation_lifecycles"][0]["related_name"] == "Hub"
        assert items["beta Current"]["relation_lifecycles"][0]["lifecycle"] == WINDOWS["current"]

    async def test_a_peer_the_reader_may_not_see_never_leaks(self, client, db, dated_env):
        from app.services.permission_service import PermissionService

        await create_role(
            db,
            key="no_itc",
            label="No IT Components",
            permissions={"reports.ea_dashboard": True, "inventory.view": True},
        )
        reader = await create_user(db, email="noitc@reports-ext.com", role="no_itc")
        ct = (await db.execute(select(CardType).where(CardType.key == "ITComponent"))).scalar_one()
        ct.role_permissions = {"no_itc": {"inventory.view": False}}
        await db.flush()
        PermissionService.invalidate_type_permission_cache()
        itcs = dated_env["itcs"]
        try:
            for params in ({}, {"type": "Application"}):
                admin_text = (await _roadmap(client, dated_env["admin"], **params)).text
                text = (await _roadmap(client, reader, **params)).text
                for card in itcs.values():
                    # The control: an unrestricted reader does see them.
                    assert card.name in admin_text
                    assert str(card.id) in admin_text
                    assert card.name not in text
                    assert str(card.id) not in text
                hub = _by_name(json.loads(text))["Hub"]
                assert hub["relation_lifecycles"] == [_hub_entries(dated_env)[-1]]
            # The restricted cards' own rows are gone too.
            items = _by_name((await _roadmap(client, reader)).json())
            assert set(items) == {"Hub", "Peer"}
        finally:
            PermissionService.invalidate_type_permission_cache()


# ---------------------------------------------------------------------------
# Cost
# ---------------------------------------------------------------------------


class TestCost:
    async def test_cost_empty(self, client, db, env):
        """Cost report returns empty items and zero total with no cards."""
        resp = await client.get(
            "/api/v1/reports/cost",
            params={"type": "Application"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["total"] == 0

    async def test_cost_with_data(self, client, db, env):
        """Cost report aggregates cost fields and sorts descending."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="Expensive App",
            user_id=admin.id,
            attributes={"costTotalAnnual": 200000},
        )
        await create_card(
            db,
            card_type="Application",
            name="Cheap App",
            user_id=admin.id,
            attributes={"costTotalAnnual": 5000},
        )
        # Card with no cost should not appear
        await create_card(
            db,
            card_type="Application",
            name="Free App",
            user_id=admin.id,
            attributes={},
        )

        resp = await client.get(
            "/api/v1/reports/cost",
            params={"type": "Application"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2
        assert data["total"] == 205000
        # Sorted descending by cost
        assert data["items"][0]["name"] == "Expensive App"
        assert data["items"][0]["cost"] == 200000
        assert data["items"][1]["name"] == "Cheap App"
        assert data["items"][1]["cost"] == 5000

    async def test_cost_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/cost",
            params={"type": "Application"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Cost Treemap
# ---------------------------------------------------------------------------


class TestCostTreemap:
    async def test_cost_treemap_empty(self, client, db, env):
        """Cost treemap returns empty items and zero total with no cards."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={"type": "Application", "cost_field": "costTotalAnnual"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["total"] == 0
        assert data["groups"] is None

    async def test_cost_treemap_with_data(self, client, db, env):
        """Cost treemap returns items sorted by cost descending."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="Big App",
            user_id=admin.id,
            attributes={"costTotalAnnual": 100000},
        )
        await create_card(
            db,
            card_type="Application",
            name="Small App",
            user_id=admin.id,
            attributes={"costTotalAnnual": 15000},
        )

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={"type": "Application", "cost_field": "costTotalAnnual"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2
        assert data["total"] == 115000
        assert data["items"][0]["name"] == "Big App"
        assert data["items"][0]["cost"] == 100000

    async def test_cost_treemap_with_group_by(self, client, db, env):
        """Cost treemap with group_by adds group labels to items."""
        admin = env["admin"]
        bc = await create_card(
            db, card_type="BusinessCapability", name="Marketing", user_id=admin.id
        )
        app1 = await create_card(
            db,
            card_type="Application",
            name="Ad Platform",
            user_id=admin.id,
            attributes={"costTotalAnnual": 75000},
        )
        await create_card(
            db,
            card_type="Application",
            name="Standalone",
            user_id=admin.id,
            attributes={"costTotalAnnual": 20000},
        )
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=bc.id)

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Application",
                "cost_field": "costTotalAnnual",
                "group_by": "BusinessCapability",
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2
        assert data["groups"] is not None
        assert len(data["groups"]) == 2  # Marketing + Ungrouped

        # Verify group assignment
        ad_item = next(i for i in data["items"] if i["name"] == "Ad Platform")
        standalone_item = next(i for i in data["items"] if i["name"] == "Standalone")
        assert ad_item["group"] == "Marketing"
        assert standalone_item["group"] == "Ungrouped"
        assert ad_item["groups"] == ["Marketing"]
        assert standalone_item["groups"] == []

    async def test_cost_treemap_invalid_cost_field_400(self, client, db, env):
        """Invalid cost_field format returns 400."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={"type": "Application", "cost_field": "cost;DROP TABLE"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_cost_treemap_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={"type": "Application", "cost_field": "costTotalAnnual"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403

    async def test_cost_treemap_aggregate_from_related_type(self, client, db, env):
        """Aggregation rolls up costs from related cards (Provider via Application)."""
        admin = env["admin"]
        await create_card_type(
            db,
            key="Provider",
            label="Provider",
            fields_schema=[],
        )
        await create_relation_type(
            db,
            key="provider_to_app",
            label="Provider offers Application",
            source_type_key="Provider",
            target_type_key="Application",
        )
        provider_a = await create_card(db, card_type="Provider", name="Vendor A", user_id=admin.id)
        provider_b = await create_card(db, card_type="Provider", name="Vendor B", user_id=admin.id)
        # Vendor C offers no apps; should not appear in items.
        await create_card(db, card_type="Provider", name="Vendor C", user_id=admin.id)
        app1 = await create_card(
            db,
            card_type="Application",
            name="App 1",
            user_id=admin.id,
            attributes={"costTotalAnnual": 50000},
        )
        app2 = await create_card(
            db,
            card_type="Application",
            name="App 2",
            user_id=admin.id,
            attributes={"costTotalAnnual": 30000},
        )
        app3 = await create_card(
            db,
            card_type="Application",
            name="App 3",
            user_id=admin.id,
            attributes={"costTotalAnnual": 10000},
        )
        # Vendor A → App1, App2 (=80000); Vendor B → App3 (=10000); Vendor C → none.
        await create_relation(
            db, type_key="provider_to_app", source_id=provider_a.id, target_id=app1.id
        )
        # Reverse direction must also be picked up.
        await create_relation(
            db, type_key="provider_to_app", source_id=app2.id, target_id=provider_a.id
        )
        await create_relation(
            db, type_key="provider_to_app", source_id=provider_b.id, target_id=app3.id
        )

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Provider",
                "aggregate": ["Application:costTotalAnnual"],
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        names = [i["name"] for i in data["items"]]
        assert names == ["Vendor A", "Vendor B"]  # sorted desc, Vendor C excluded
        assert data["items"][0]["cost"] == 80000
        assert data["items"][1]["cost"] == 10000
        assert data["total"] == 90000

    async def test_cost_treemap_aggregate_dedupes_parallel_relations(self, client, db, env):
        """Two relations between the same pair must not double-count the related cost."""
        admin = env["admin"]
        await create_card_type(db, key="Provider", label="Provider", fields_schema=[])
        await create_relation_type(
            db,
            key="provider_to_app",
            label="Provider offers Application",
            source_type_key="Provider",
            target_type_key="Application",
        )
        provider = await create_card(db, card_type="Provider", name="V", user_id=admin.id)
        app = await create_card(
            db,
            card_type="Application",
            name="A",
            user_id=admin.id,
            attributes={"costTotalAnnual": 12345},
        )
        await create_relation(
            db, type_key="provider_to_app", source_id=provider.id, target_id=app.id
        )
        await create_relation(
            db, type_key="provider_to_app", source_id=app.id, target_id=provider.id
        )

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Provider",
                "aggregate": ["Application:costTotalAnnual"],
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["cost"] == 12345

    async def test_cost_treemap_aggregate_multi_type_sums_cleanly(self, client, db, env):
        """Aggregating across two related types sums per-type roll-ups without overlap."""
        admin = env["admin"]
        await create_card_type(db, key="Provider", label="Provider", fields_schema=[])
        # Reuse the env's ITComponent type but give it a cost field.
        itc = (
            (await db.execute(select(CardType).where(CardType.key == "ITComponent")))
            .scalars()
            .first()
        )
        itc.fields_schema = [
            {
                "section": "General",
                "fields": [
                    {
                        "key": "costTotalAnnual",
                        "label": "Annual Cost",
                        "type": "cost",
                        "weight": 1,
                    }
                ],
            }
        ]
        await db.flush()
        await create_relation_type(
            db,
            key="provider_to_app",
            label="Provider offers Application",
            source_type_key="Provider",
            target_type_key="Application",
        )
        await create_relation_type(
            db,
            key="provider_to_itc",
            label="Provider offers IT Component",
            source_type_key="Provider",
            target_type_key="ITComponent",
        )
        microsoft = await create_card(db, card_type="Provider", name="Microsoft", user_id=admin.id)
        teams = await create_card(
            db,
            card_type="Application",
            name="Teams",
            user_id=admin.id,
            attributes={"costTotalAnnual": 60000},
        )
        azure = await create_card(
            db,
            card_type="ITComponent",
            name="Azure",
            user_id=admin.id,
            attributes={"costTotalAnnual": 200000},
        )
        await create_relation(
            db, type_key="provider_to_app", source_id=microsoft.id, target_id=teams.id
        )
        await create_relation(
            db, type_key="provider_to_itc", source_id=microsoft.id, target_id=azure.id
        )

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Provider",
                "aggregate": [
                    "Application:costTotalAnnual",
                    "ITComponent:costTotalAnnual",
                ],
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["name"] == "Microsoft"
        assert data["items"][0]["cost"] == 260000

    async def test_cost_treemap_aggregate_duplicate_pair_400(self, client, db, env):
        """Repeating the same (type, field) pair must be rejected."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Application",
                "aggregate": [
                    "Application:costTotalAnnual",
                    "Application:costTotalAnnual",
                ],
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_cost_treemap_aggregate_invalid_field_400(self, client, db, env):
        """Aggregating a non-cost field returns 400."""
        admin = env["admin"]
        await create_card_type(db, key="Provider", label="Provider", fields_schema=[])
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Provider",
                "aggregate": ["Application:functionalFit"],  # not a cost field
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 400

    async def test_cost_treemap_aggregate_unknown_type_400(self, client, db, env):
        """Aggregating from an unknown type returns 400."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Application",
                "aggregate": ["DoesNotExist:costTotalAnnual"],
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_cost_treemap_aggregate_malformed_spec_400(self, client, db, env):
        """Malformed aggregate spec (no colon) returns 400."""
        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "Application",
                "aggregate": ["bogus"],
            },
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_cost_treemap_parent_card_id_filters_to_related(self, client, db, env):
        """parent_card_id restricts the result to cards related to that parent.

        Powers the treemap drill-down: clicking a parent rectangle (e.g. an
        Application) re-queries with ``type=ITComponent`` and the parent's id
        to reveal the components contributing to that parent's roll-up.
        """
        admin = env["admin"]
        # ITComponent + app_to_itc relation already exist in the env fixture.
        parent = await create_card(db, card_type="Application", name="ERP", user_id=admin.id)
        other_parent = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        comp1 = await create_card(
            db,
            card_type="ITComponent",
            name="DB",
            user_id=admin.id,
            attributes={"costTotalAnnual": 5000},
        )
        comp2 = await create_card(
            db,
            card_type="ITComponent",
            name="Web",
            user_id=admin.id,
            attributes={"costTotalAnnual": 3000},
        )
        # comp3 belongs to the other parent — must be excluded.
        comp3 = await create_card(
            db,
            card_type="ITComponent",
            name="Cache",
            user_id=admin.id,
            attributes={"costTotalAnnual": 9999},
        )
        await create_relation(db, type_key="app_to_itc", source_id=parent.id, target_id=comp1.id)
        # Reverse direction must also be picked up.
        await create_relation(db, type_key="app_to_itc", source_id=comp2.id, target_id=parent.id)
        await create_relation(
            db, type_key="app_to_itc", source_id=other_parent.id, target_id=comp3.id
        )

        resp = await client.get(
            "/api/v1/reports/cost-treemap",
            params={
                "type": "ITComponent",
                "cost_field": "costTotalAnnual",
                "parent_card_id": str(parent.id),
            },
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        names = sorted(i["name"] for i in data["items"])
        assert names == ["DB", "Web"]
        assert data["total"] == 8000


# ---------------------------------------------------------------------------
# Capability Heatmap
# ---------------------------------------------------------------------------


class TestCapabilityHeatmap:
    async def test_capability_heatmap_empty(self, client, db, env):
        """Capability heatmap returns empty items with no capabilities."""
        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "app_count"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["items"] == []
        assert data["metric"] == "app_count"

    async def test_capability_heatmap_with_data(self, client, db, env):
        """Capabilities with linked apps show correct app_count."""
        admin = env["admin"]
        bc1 = await create_card(db, card_type="BusinessCapability", name="Sales", user_id=admin.id)
        bc2 = await create_card(db, card_type="BusinessCapability", name="HR", user_id=admin.id)
        app1 = await create_card(
            db,
            card_type="Application",
            name="CRM",
            user_id=admin.id,
            attributes={"costTotalAnnual": 50000},
        )
        app2 = await create_card(
            db,
            card_type="Application",
            name="ATS",
            user_id=admin.id,
            attributes={"costTotalAnnual": 30000},
        )
        # CRM -> Sales, ATS -> HR
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=bc1.id)
        await create_relation(db, type_key="app_to_bc", source_id=app2.id, target_id=bc2.id)

        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "app_count"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2

        sales = next(i for i in data["items"] if i["name"] == "Sales")
        hr = next(i for i in data["items"] if i["name"] == "HR")
        assert sales["app_count"] == 1
        assert hr["app_count"] == 1
        # total_cost should reflect linked app costs
        assert sales["total_cost"] == 50000
        assert hr["total_cost"] == 30000

    async def test_capability_heatmap_hierarchy(self, client, db, env):
        """Parent capabilities include parent_id field."""
        admin = env["admin"]
        parent = await create_card(
            db, card_type="BusinessCapability", name="Enterprise", user_id=admin.id
        )
        await create_card(
            db,
            card_type="BusinessCapability",
            name="Operations",
            user_id=admin.id,
            parent_id=parent.id,
        )

        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "app_count"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["items"]) == 2

        child_item = next(i for i in data["items"] if i["name"] == "Operations")
        parent_item = next(i for i in data["items"] if i["name"] == "Enterprise")
        assert child_item["parent_id"] == str(parent.id)
        assert parent_item["parent_id"] is None

    async def test_capability_heatmap_invalid_metric_400(self, client, db, env):
        """Invalid metric value returns 400."""
        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "invalid_metric"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_capability_heatmap_total_cost_metric(self, client, db, env):
        """total_cost metric is accepted (whitelisted)."""
        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "total_cost"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["metric"] == "total_cost"

    async def test_capability_heatmap_risk_count_metric(self, client, db, env):
        """risk_count metric is accepted (whitelisted)."""
        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "risk_count"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        assert resp.json()["metric"] == "risk_count"

    async def test_capability_heatmap_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "app_count"},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Dependencies
# ---------------------------------------------------------------------------


class TestDependencies:
    async def test_dependencies_empty(self, client, db, env):
        """Dependencies returns empty nodes/edges with no cards."""
        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["nodes"] == []
        assert data["edges"] == []

    async def test_dependencies_node_carries_subtype(self, client, db, env):
        """The Layered Dependency View renders a subtype row and carries it into
        a generated DrawIO diagram, so the node payload has to serialise it."""
        admin = env["admin"]
        app1 = await create_card(
            db,
            card_type="Application",
            name="App A",
            subtype="microservice",
            user_id=admin.id,
        )
        app2 = await create_card(db, card_type="Application", name="App B", user_id=admin.id)
        await create_relation(db, type_key="app_to_app", source_id=app1.id, target_id=app2.id)

        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        by_name = {n["name"]: n for n in resp.json()["nodes"]}
        assert by_name["App A"]["subtype"] == "microservice"
        # A card with no subtype still reports the key, as null.
        assert by_name["App B"]["subtype"] is None

    async def test_dependencies_node_carries_alias(self, client, db, env):
        """The Layered Dependency View offers the card's alias as an "Alias"
        row under its name (#1211), so the node payload has to carry it."""
        admin = env["admin"]
        app1 = await create_card(
            db,
            card_type="Application",
            name="App A",
            alias="CRM-v2",
            user_id=admin.id,
        )
        app2 = await create_card(db, card_type="Application", name="App B", user_id=admin.id)
        await create_relation(db, type_key="app_to_app", source_id=app1.id, target_id=app2.id)

        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        by_name = {n["name"]: n for n in resp.json()["nodes"]}
        assert by_name["App A"]["alias"] == "CRM-v2"
        # A card with no alias still reports the key, as null.
        assert by_name["App B"]["alias"] is None

    async def test_dependencies_with_data(self, client, db, env):
        """Dependencies returns nodes and edges from relations."""
        admin = env["admin"]
        app1 = await create_card(db, card_type="Application", name="App A", user_id=admin.id)
        app2 = await create_card(db, card_type="Application", name="App B", user_id=admin.id)
        app3 = await create_card(db, card_type="Application", name="App C", user_id=admin.id)
        await create_relation(db, type_key="app_to_app", source_id=app1.id, target_id=app2.id)
        await create_relation(db, type_key="app_to_app", source_id=app2.id, target_id=app3.id)

        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["nodes"]) == 3
        assert len(data["edges"]) == 2

        node_names = {n["name"] for n in data["nodes"]}
        assert node_names == {"App A", "App B", "App C"}

        # Edges should have label and type from relation type
        for edge in data["edges"]:
            assert "source" in edge
            assert "target" in edge
            assert "type" in edge
            assert "label" in edge

    async def test_dependencies_nodes_carry_lifecycle(self, client, db, env):
        """Each node exposes its raw lifecycle dict.

        The Dependencies report's time-travel slider filters the graph entirely
        client-side off this field, so dropping it from the payload would
        silently break the feature rather than fail a route test.
        """
        admin = env["admin"]
        lifecycle = {"active": "2020-01-01", "endOfLife": "2030-01-01"}
        await create_card(
            db,
            card_type="Application",
            name="Dated App",
            user_id=admin.id,
            lifecycle=lifecycle,
        )

        resp = await client.get(
            "/api/v1/reports/dependencies",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        node = next(n for n in resp.json()["nodes"] if n["name"] == "Dated App")
        assert node["lifecycle"] == lifecycle

    async def test_dependencies_with_center_id_bfs(self, client, db, env):
        """BFS from center_id limits nodes to given depth."""
        admin = env["admin"]
        # Create a chain: A -> B -> C -> D
        app_a = await create_card(db, card_type="Application", name="Center", user_id=admin.id)
        app_b = await create_card(db, card_type="Application", name="Depth 1", user_id=admin.id)
        app_c = await create_card(db, card_type="Application", name="Depth 2", user_id=admin.id)
        app_d = await create_card(db, card_type="Application", name="Depth 3", user_id=admin.id)
        await create_relation(db, type_key="app_to_app", source_id=app_a.id, target_id=app_b.id)
        await create_relation(db, type_key="app_to_app", source_id=app_b.id, target_id=app_c.id)
        await create_relation(db, type_key="app_to_app", source_id=app_c.id, target_id=app_d.id)

        # BFS depth=1 from Center: should get Center + Depth 1
        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"center_id": str(app_a.id), "depth": 1},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        node_names = {n["name"] for n in data["nodes"]}
        assert "Center" in node_names
        assert "Depth 1" in node_names
        assert "Depth 3" not in node_names

        # BFS depth=2 from Center: should get Center + Depth 1 + Depth 2
        resp2 = await client.get(
            "/api/v1/reports/dependencies",
            params={"center_id": str(app_a.id), "depth": 2},
            headers=auth_headers(admin),
        )
        assert resp2.status_code == 200
        data2 = resp2.json()
        node_names2 = {n["name"] for n in data2["nodes"]}
        assert "Center" in node_names2
        assert "Depth 1" in node_names2
        assert "Depth 2" in node_names2
        assert "Depth 3" not in node_names2

    async def test_dependencies_type_filter(self, client, db, env):
        """Type filter limits nodes to the specified card type."""
        admin = env["admin"]
        app = await create_card(db, card_type="Application", name="My App", user_id=admin.id)
        itc = await create_card(db, card_type="ITComponent", name="My Server", user_id=admin.id)
        await create_relation(db, type_key="app_to_itc", source_id=app.id, target_id=itc.id)

        # Filter to Application only
        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"type": "Application", "depth": 2},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        node_types = {n["type"] for n in data["nodes"]}
        assert node_types == {"Application"}

    async def test_dependencies_ancestor_path(self, client, db, env):
        """Nodes include ancestor path for hierarchical cards."""
        admin = env["admin"]
        parent = await create_card(db, card_type="Application", name="Parent App", user_id=admin.id)
        await create_card(
            db,
            card_type="Application",
            name="Child App",
            user_id=admin.id,
            parent_id=parent.id,
        )

        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        child_node = next(n for n in data["nodes"] if n["name"] == "Child App")
        assert child_node["path"] == ["Parent App"]
        assert child_node["parent_id"] == str(parent.id)

    async def test_dependencies_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/dependencies",
            params={"depth": 2},
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------
# Data Quality
# ---------------------------------------------------------------------------


class TestDataQuality:
    async def test_data_quality_empty(self, client, db, env):
        """Data quality returns zero summary with no cards."""
        resp = await client.get(
            "/api/v1/reports/data-quality",
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["overall_data_quality"] == 0
        assert data["total_items"] == 0
        assert data["with_lifecycle"] == 0
        assert data["orphaned"] == 0
        assert data["stale"] == 0
        assert data["by_type"] == []
        assert data["worst_items"] == []

    async def test_data_quality_with_data(self, client, db, env):
        """Data quality correctly categorizes cards into buckets."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="Complete App",
            user_id=admin.id,
            data_quality=90.0,
            lifecycle={"active": "2023-01-01"},
        )
        await create_card(
            db,
            card_type="Application",
            name="Partial App",
            user_id=admin.id,
            data_quality=55.0,
        )
        await create_card(
            db,
            card_type="Application",
            name="Minimal App",
            user_id=admin.id,
            data_quality=10.0,
        )

        resp = await client.get(
            "/api/v1/reports/data-quality",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_items"] == 3
        assert data["with_lifecycle"] == 1
        # All are orphaned (no relations)
        assert data["orphaned"] == 3

        # By type breakdown
        assert len(data["by_type"]) == 1
        app_stats = data["by_type"][0]
        assert app_stats["type"] == "Application"
        assert app_stats["total"] == 3
        assert app_stats["complete"] == 1  # >= 80
        assert app_stats["partial"] == 1  # >= 40 and < 80
        assert app_stats["minimal"] == 1  # < 40

        # Worst items
        assert len(data["worst_items"]) == 3
        # Sorted by data_quality ascending
        assert data["worst_items"][0]["name"] == "Minimal App"

    async def test_data_quality_orphaned_vs_connected(self, client, db, env):
        """Cards with relations are not counted as orphaned."""
        admin = env["admin"]
        app1 = await create_card(db, card_type="Application", name="Connected", user_id=admin.id)
        await create_card(db, card_type="Application", name="Orphan", user_id=admin.id)
        bc = await create_card(db, card_type="BusinessCapability", name="Cap", user_id=admin.id)
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=bc.id)

        resp = await client.get(
            "/api/v1/reports/data-quality",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_items"] == 3  # 2 apps + 1 bc
        # app1 and bc are connected; app2 is orphaned
        assert data["orphaned"] == 1

    async def test_data_quality_overall_average(self, client, db, env):
        """Overall data quality is the average of all scores."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="Application",
            name="App 100",
            user_id=admin.id,
            data_quality=100.0,
        )
        await create_card(
            db,
            card_type="Application",
            name="App 0",
            user_id=admin.id,
            data_quality=0.0,
        )

        resp = await client.get(
            "/api/v1/reports/data-quality",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["overall_data_quality"] == 50.0

    async def test_data_quality_reports_eol_coverage_per_type(self, client, db, env):
        """The EOL coverage chart splits by where the information came from,
        and counts the same cards the EOL report does (#1065)."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="ITComponent",
            name="Linked",
            attributes={"eol_product": "nginx", "eol_cycle": "1.25"},
            user_id=admin.id,
        )
        await create_card(
            db,
            card_type="ITComponent",
            name="ManualDate",
            lifecycle={"endOfLife": "2027-01-01"},
            user_id=admin.id,
        )
        await create_card(db, card_type="ITComponent", name="Bare", user_id=admin.id)
        await create_card(db, card_type="BusinessCapability", name="Cap", user_id=admin.id)

        resp = await client.get("/api/v1/reports/data-quality", headers=auth_headers(admin))
        assert resp.status_code == 200
        data = resp.json()
        itc = next(r for r in data["eol_coverage"] if r["type"] == "ITComponent")
        assert itc == {
            "type": "ITComponent",
            "linked": 1,
            "manual": 1,
            "missing": 1,
            "total": 3,
        }
        # Only the EOL-capable types are counted — a Business Capability has
        # no end of life to record.
        assert {r["type"] for r in data["eol_coverage"]} <= {"Application", "ITComponent"}

    async def test_data_quality_permission_denied(self, client, db, env):
        """User without reports.ea_dashboard gets 403."""
        resp = await client.get(
            "/api/v1/reports/data-quality",
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


# ---------------------------------------------------------------------------


class TestDataQualityCards:
    """`/reports/data-quality/cards` — the slice behind a dashboard bar segment."""

    async def _names(self, client, admin, **params):
        resp = await client.get(
            "/api/v1/reports/data-quality/cards",
            params=params,
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        return data, [item["name"] for item in data["items"]]

    async def test_band_boundaries_match_the_dashboard(self, client, db, env):
        """80 is complete, 40 is partial, 39.9 is minimal — same cuts as the
        dashboard counts, so the panel lists exactly what the segment counted."""
        admin = env["admin"]
        for name, score in [
            ("Exactly80", 80.0),
            ("Just79", 79.9),
            ("Exactly40", 40.0),
            ("Just39", 39.9),
        ]:
            await create_card(
                db, card_type="Application", name=name, user_id=admin.id, data_quality=score
            )

        _, complete = await self._names(client, admin, band="complete")
        assert complete == ["Exactly80"]
        _, partial = await self._names(client, admin, band="partial")
        assert sorted(partial) == ["Exactly40", "Just79"]
        _, minimal = await self._names(client, admin, band="minimal")
        assert minimal == ["Just39"]

    async def test_unscored_card_counts_as_minimal(self, client, db, env):
        """A card whose score was never computed defaults to 0 and lands in the
        red segment — matching what the dashboard counted for it."""
        admin = env["admin"]
        await create_card(db, card_type="Application", name="NeverScored", user_id=admin.id)

        data, names = await self._names(client, admin, band="minimal")
        assert names == ["NeverScored"]
        assert data["items"][0]["data_quality"] == 0

    async def test_type_filter(self, client, db, env):
        admin = env["admin"]
        await create_card(db, card_type="Application", name="AnApp", user_id=admin.id)
        await create_card(db, card_type="BusinessCapability", name="ACap", user_id=admin.id)

        _, names = await self._names(client, admin, type="Application")
        assert names == ["AnApp"]

    async def test_archived_cards_excluded(self, client, db, env):
        """Same ACTIVE-only population as the dashboard."""
        admin = env["admin"]
        await create_card(db, card_type="Application", name="Live", user_id=admin.id)
        await create_card(
            db, card_type="Application", name="Gone", user_id=admin.id, status="ARCHIVED"
        )

        data, names = await self._names(client, admin)
        assert names == ["Live"]
        assert data["total"] == 1

    async def test_scope_orphaned(self, client, db, env):
        admin = env["admin"]
        app1 = await create_card(db, card_type="Application", name="Connected", user_id=admin.id)
        await create_card(db, card_type="Application", name="Orphan", user_id=admin.id)
        cap = await create_card(db, card_type="BusinessCapability", name="Cap", user_id=admin.id)
        await create_relation(db, type_key="app_to_bc", source_id=app1.id, target_id=cap.id)

        _, names = await self._names(client, admin, scope="orphaned")
        assert names == ["Orphan"]

    async def test_scope_stale(self, client, db, env):
        admin = env["admin"]
        old = await create_card(db, card_type="Application", name="Dusty", user_id=admin.id)
        old.updated_at = datetime.now(timezone.utc) - timedelta(days=120)
        await create_card(db, card_type="Application", name="Fresh", user_id=admin.id)
        await db.flush()

        _, names = await self._names(client, admin, scope="stale")
        assert names == ["Dusty"]

    # ── EOL coverage segments ────────────────────────────────────────────
    # The chart counts these three buckets in Python over loaded cards; the
    # panel queries one of them in SQL. Both definitions live in `card_flags`,
    # and `test_eol_buckets_match_the_dashboard_counts` below is what stops
    # them drifting apart.

    @pytest.fixture
    async def eol_landscape(self, db, env):
        """One IT Component per coverage state, plus a card type that has none."""
        admin = env["admin"]
        await create_card(
            db,
            card_type="ITComponent",
            name="Linked",
            attributes={"eol_product": "nginx", "eol_cycle": "1.25"},
            user_id=admin.id,
        )
        await create_card(
            db,
            card_type="ITComponent",
            name="ManualDate",
            lifecycle={"endOfLife": "2027-01-01"},
            user_id=admin.id,
        )
        await create_card(db, card_type="ITComponent", name="Bare", user_id=admin.id)
        await create_card(db, card_type="BusinessCapability", name="Cap", user_id=admin.id)
        await db.flush()
        return env

    async def test_scope_eol_linked(self, client, db, eol_landscape):
        _, names = await self._names(
            client, eol_landscape["admin"], type="ITComponent", scope="eol_linked"
        )
        assert names == ["Linked"]

    async def test_scope_eol_manual(self, client, db, eol_landscape):
        _, names = await self._names(
            client, eol_landscape["admin"], type="ITComponent", scope="eol_manual"
        )
        assert names == ["ManualDate"]

    async def test_scope_eol_missing(self, client, db, eol_landscape):
        _, names = await self._names(
            client, eol_landscape["admin"], type="ITComponent", scope="eol_missing"
        )
        assert names == ["Bare"]

    async def test_half_a_link_reads_as_missing(self, client, db, eol_landscape):
        """A product with no cycle resolves to nothing upstream, so it is not
        linked. This is also the row a naive `NOT (product AND cycle)` would
        drop: `attributes->'eol_cycle'` is SQL NULL, and NOT NULL is NULL."""
        await create_card(
            db,
            card_type="ITComponent",
            name="HalfLinked",
            attributes={"eol_product": "nginx"},
            user_id=eol_landscape["admin"].id,
        )
        await db.flush()

        _, names = await self._names(
            client, eol_landscape["admin"], type="ITComponent", scope="eol_missing"
        )
        assert sorted(names) == ["Bare", "HalfLinked"]

    async def test_eol_scopes_ignore_types_that_carry_no_eol(self, client, db, eol_landscape):
        """Without a `type`, the scopes still cover only the EOL-capable types."""
        for bucket in ("linked", "manual", "missing"):
            _, names = await self._names(client, eol_landscape["admin"], scope=f"eol_{bucket}")
            assert "Cap" not in names

    async def test_eol_buckets_match_the_dashboard_counts(self, client, db, eol_landscape):
        """The panel's total must equal the bar the user clicked — the whole
        premise of the drill-down, and the one thing two implementations of
        "covered" could break."""
        admin = eol_landscape["admin"]
        resp = await client.get("/api/v1/reports/data-quality", headers=auth_headers(admin))
        assert resp.status_code == 200
        row = next(r for r in resp.json()["eol_coverage"] if r["type"] == "ITComponent")

        for bucket in ("linked", "manual", "missing"):
            data, _ = await self._names(client, admin, type="ITComponent", scope=f"eol_{bucket}")
            assert data["total"] == row[bucket], bucket

    async def test_unknown_scope_rejected(self, client, db, env):
        resp = await client.get(
            "/api/v1/reports/data-quality/cards",
            params={"scope": "eol_bogus"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_limit_truncates_items_but_not_total(self, client, db, env):
        """`total` drives the panel's "showing N of M" — it must not be capped."""
        admin = env["admin"]
        for i in range(5):
            await create_card(
                db,
                card_type="Application",
                name=f"App {i}",
                user_id=admin.id,
                data_quality=float(i),
            )

        data, names = await self._names(client, admin, limit=2)
        assert data["total"] == 5
        assert len(data["items"]) == 2
        # Worst first, so the panel opens on the cards that need work.
        assert names == ["App 0", "App 1"]

    async def test_unknown_band_rejected(self, client, db, env):
        resp = await client.get(
            "/api/v1/reports/data-quality/cards",
            params={"band": "excellent"},
            headers=auth_headers(env["admin"]),
        )
        assert resp.status_code == 400

    async def test_permission_denied(self, client, db, env):
        resp = await client.get(
            "/api/v1/reports/data-quality/cards",
            headers=auth_headers(env["noreports"]),
        )
        assert resp.status_code == 403


class TestCapabilityHeatmapSelfReferencing:
    async def test_app_to_app_relation_lands_on_both_apps_per_side(self, client, db, env):
        """An application-to-application relation used to be dropped entirely.

        Both ends were excluded from `related_map` as applications, so the
        filter maps never saw the row. Each application now carries it under a
        per-side key so the report can offer the two verbs as separate facets.
        """
        admin = env["admin"]
        bc = await create_card(db, card_type="BusinessCapability", name="Sales", user_id=admin.id)
        crm = await create_card(db, card_type="Application", name="CRM", user_id=admin.id)
        erp = await create_card(db, card_type="Application", name="ERP", user_id=admin.id)
        await create_relation(db, type_key="app_to_bc", source_id=crm.id, target_id=bc.id)
        await create_relation(db, type_key="app_to_bc", source_id=erp.id, target_id=bc.id)
        await create_relation(db, type_key="app_to_app", source_id=crm.id, target_id=erp.id)

        resp = await client.get(
            "/api/v1/reports/capability-heatmap",
            params={"metric": "app_count"},
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        (sales,) = resp.json()["items"]
        by_name = {a["name"]: a for a in sales["apps"]}
        assert by_name["CRM"]["related_by_rel_type"]["app_to_app__out"] == [str(erp.id)]
        assert "app_to_app__in" not in by_name["CRM"]["related_by_rel_type"]
        assert by_name["ERP"]["related_by_rel_type"]["app_to_app__in"] == [str(crm.id)]
        # The card-type union still lists the peer once, either way round.
        assert by_name["CRM"]["related_by_type"]["Application"] == [str(erp.id)]
