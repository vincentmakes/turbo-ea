"""Database-backed integration tests for the workspace export/import round-trip.

Requires the project conftest + a live test Postgres (auto-provisioned by
``./scripts/test.sh``). Covers the high-risk paths: hierarchy + relation
reference fidelity on import, idempotent re-import, and secret exclusion.
"""

from __future__ import annotations

import io

import pytest
from sqlalchemy import delete, select

from app.core.encryption import encrypt_value
from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_type import CardType
from app.models.comment import Comment
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.risk import Risk, RiskCard
from app.services.workspace_io import (
    apply_bundle,
    build_bundle,
    diff_bundle,
    parse_bundle,
    schema,
)
from app.services.workspace_io import bundle as bundle_io
from app.services.workspace_io import exporter as exp
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_user,
)

pytestmark = pytest.mark.asyncio


def _make_bundle(sheets: dict[str, tuple[tuple[str, ...], frozenset[str], list[dict]]]) -> bytes:
    """Build a bundle zip from raw section records (mirrors the exporter)."""
    import openpyxl

    wb = openpyxl.Workbook(write_only=True)
    for sheet, (columns, json_cols, records) in sheets.items():
        rows = [
            {c: bundle_io.to_cell(rec.get(c), is_json=c in json_cols) for c in columns}
            for rec in records
        ]
        bundle_io.write_sheet(wb, sheet, list(columns), rows)
    buf = io.BytesIO()
    wb.save(buf)
    return bundle_io.pack(
        {"format_version": schema.FORMAT_VERSION, "app_version": "test", "sections": {}},
        buf.getvalue(),
        {},
    )


async def test_import_creates_hierarchy_and_relation(db):
    """The create path: a card type, a parent→child hierarchy, and a relation
    between two cards all land correctly from a hand-built bundle."""
    user = await create_user(db, email="importer@test.com", role="admin")

    card_types = [
        {c: None for c in exp.CARD_TYPE_COLUMNS}
        | {
            "key": "Widget",
            "label": "Widget",
            "icon": "widgets",
            "color": "#123456",
            "has_hierarchy": True,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
        }
    ]
    relation_types = [
        {c: None for c in exp.RELATION_TYPE_COLUMNS}
        | {
            "key": "widget_link",
            "label": "links to",
            "reverse_label": "linked from",
            "source_type_key": "Widget",
            "target_type_key": "Widget",
            "cardinality": "n:m",
            "attributes_schema": [],
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
            "source_visible": True,
            "source_mandatory": False,
            "target_visible": True,
            "target_mandatory": False,
        }
    ]
    cards = [
        {
            "type": "Widget",
            "name": "Parent",
            "parent_path": "",
            "subtype": None,
            "description": "the parent",
            "external_id": "ext-parent",
            "alias": None,
            "approval_status": "DRAFT",
            "status": "ACTIVE",
            "lifecycle": {},
            "attributes": {},
        },
        {
            "type": "Widget",
            "name": "Child",
            "parent_path": "Parent",
            "subtype": None,
            "description": "the child",
            "external_id": "ext-child",
            "alias": None,
            "approval_status": "DRAFT",
            "status": "ACTIVE",
            "lifecycle": {},
            "attributes": {},
        },
    ]
    relations = [
        {
            "type": "widget_link",
            "source_type": "Widget",
            "source_ref": "Parent",
            "target_type": "Widget",
            "target_ref": "Parent / Child",
            "description": "p->c",
            "attributes": {},
        }
    ]

    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, card_types),
            schema.SHEET_RELATION_TYPES: (
                exp.RELATION_TYPE_COLUMNS,
                exp.RELATION_TYPE_JSON,
                relation_types,
            ),
            schema.SHEET_CARDS: (exp.CARD_COLUMNS, exp.CARD_JSON, cards),
            schema.SHEET_RELATIONS: (exp.RELATION_COLUMNS, exp.RELATION_JSON, relations),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert result.total_conflict == 0, result.as_dict()

    parent = (
        await db.execute(select(Card).where(Card.name == "Parent", Card.type == "Widget"))
    ).scalar_one()
    child = (
        await db.execute(select(Card).where(Card.name == "Child", Card.type == "Widget"))
    ).scalar_one()
    assert child.parent_id == parent.id  # hierarchy preserved by parent_path

    rel = (await db.execute(select(Relation).where(Relation.type == "widget_link"))).scalar_one()
    assert rel.source_id == parent.id and rel.target_id == child.id


async def test_export_roundtrip_is_idempotent(db):
    """Export a seeded workspace, re-import it, and confirm no new cards or
    relations are created (upsert-by-key = all skip)."""
    user = await create_user(db, email="rt@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    parent = await create_card(db, card_type="Application", name="Root App", user_id=user.id)
    await create_card(
        db, card_type="Application", name="Leaf App", parent_id=parent.id, user_id=user.id
    )

    raw = await build_bundle(db)
    bundle = parse_bundle(raw)

    # Dry-run preview writes nothing and reports zero creates for cards.
    cards_before = (await db.execute(select(Card))).scalars().all()
    preview = await diff_bundle(db, bundle, user)
    cards_after_preview = (await db.execute(select(Card))).scalars().all()
    assert len(cards_before) == len(cards_after_preview)
    cards_section = next(s for s in preview.sections if s.sheet == schema.SHEET_CARDS)
    assert cards_section.created == 0  # both already exist → skipped

    # Real apply is a no-op for cards too.
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    cards_section = next(s for s in result.sections if s.sheet == schema.SHEET_CARDS)
    assert cards_section.created == 0
    assert len(cards_before) == len((await db.execute(select(Card))).scalars().all())

    # Re-importing an unchanged export into the same instance is a true no-op:
    # nothing is created and nothing is reported as updated (config/metamodel
    # sections skip identical rows instead of blindly re-writing them).
    totals = result.as_dict()["totals"]
    assert totals["created"] == 0, result.as_dict()
    assert totals["updated"] == 0, result.as_dict()

    # Every skip carries a reason so the preview can explain itself: cards are
    # "already_present", the existing user is "user_exists", and unchanged
    # metamodel rows are "identical".
    sections = {s["sheet"]: s for s in result.as_dict()["sections"]}
    assert sections[schema.SHEET_CARDS]["skip_reasons"] == {"already_present": 2}
    assert sections[schema.SHEET_USERS]["skip_reasons"] == {"user_exists": 1}
    ct_reasons = sections[schema.SHEET_CARD_TYPES]["skip_reasons"]
    assert ct_reasons.get("identical", 0) >= 1
    for s in result.as_dict()["sections"]:
        assert s["skipped"] == sum(s["skip_reasons"].values()), s

    # The manifest has always carried the source app version — assert it stays.
    assert bundle.manifest.get("app_version")


async def test_export_excludes_secrets(db):
    """Encrypted secrets must never appear anywhere in the exported bundle, and
    since #1507 neither do the settings they belong to."""
    row = AppSettings(
        id="default",
        general_settings={
            "currency": "EUR",
            "sso": {
                "enabled": True,
                "client_id": "pub",
                "issuer_url": "https://idp.source.example",
                "client_secret": encrypt_value("TOPSECRET"),
            },
            "ai": {
                "enabled": True,
                "model": "gpt",
                "providerUrl": "https://llm.source.example",
                "apiKey": encrypt_value("APIKEY123"),
                "enabledTypes": ["Application"],
            },
            "mcp": {"enabled": True},
            "registrationEnabled": True,
        },
        email_settings={
            "smtp_host": "mail.source.example",
            "app_base_url": "https://ea.source.example",
            "smtp_password": encrypt_value("MAILPW"),
        },
    )
    db.add(row)
    await db.flush()

    raw = await build_bundle(db)

    # The bundle is a (compressed) zip, so scan the *decompressed* parsed
    # content, not the raw bytes.
    import json

    bundle = parse_bundle(raw)
    haystack = json.dumps(bundle.manifest) + json.dumps(bundle.sheets, default=str)

    # Neither the secret keys nor any encrypted (`enc:`) token appear anywhere.
    assert "client_secret" not in haystack
    assert "apiKey" not in haystack
    assert "smtp_password" not in haystack
    assert "enc:" not in haystack
    # Nor does anything that says how the source signs in, reaches its AI
    # provider or sends mail.
    assert "source.example" not in haystack

    # The Settings sheet holds the general settings that travel and the two
    # branding MIME types: no row for the mail settings.
    settings_rows = {r["key"]: r["value"] for r in bundle.rows(schema.SHEET_SETTINGS)}
    assert set(settings_rows) == {"general_settings", "custom_logo_mime", "custom_favicon_mime"}
    assert json.loads(settings_rows["general_settings"]) == {
        "currency": "EUR",
        "ai": {"enabledTypes": ["Application"]},
    }


async def test_the_relation_sweep_marker_is_instance_local(db):
    """The sweep's last swept day is neither exported nor applied: a bundle
    exported after the source swept must not make the target skip the days it
    has not swept yet, and the target keeps its own marker."""
    import json

    from app.services.relation_lifecycle_sweep import MARKER_KEY

    user = await create_user(db, email="marker@test.com", role="admin")
    db.add(
        AppSettings(
            id="default",
            general_settings={"currency": "EUR", MARKER_KEY: "2026-06-15"},
            email_settings={},
        )
    )
    await db.flush()

    bundle = parse_bundle(await build_bundle(db))
    settings_rows = {r["key"]: r for r in bundle.rows(schema.SHEET_SETTINGS)}
    exported = json.loads(settings_rows["general_settings"]["value"])
    assert exported["currency"] == "EUR"
    assert MARKER_KEY not in exported

    # A hand-edited bundle carrying a later marker changes nothing on the
    # target, whose own marker (an earlier day it still has to sweep from) stays.
    settings_rows["general_settings"]["value"] = json.dumps(
        {"currency": "CHF", MARKER_KEY: "2026-12-31"}
    )
    row = (await db.execute(select(AppSettings).where(AppSettings.id == "default"))).scalar_one()
    row.general_settings = {"currency": "EUR", MARKER_KEY: "2026-06-01"}
    await db.flush()
    result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    await db.refresh(row)
    assert row.general_settings == {"currency": "CHF", MARKER_KEY: "2026-06-01"}


async def test_the_sso_configuration_stays_on_its_instance(db):
    """#1507: no part of ``sso.*`` travels, the directory role map included. It
    names the source directory's groups, and an import skips the checks the
    settings route runs on it, so a target keeps the one it was given there."""
    import json

    user = await create_user(db, email="rolemap@test.com", role="admin")
    source = {
        "enabled": True,
        "provider": "okta",
        "client_id": "source-client",
        "domain": "source.okta.example",
        "role_claim": "groups",
        "role_map": [{"value": "Everyone", "role": "admin"}],
        "extra_scopes": "groups offline_access",
    }
    db.add(
        AppSettings(
            id="default",
            general_settings={"currency": "CHF", "sso": source},
            email_settings={"smtp_host": "mail.source.example"},
        )
    )
    await db.flush()

    bundle = parse_bundle(await build_bundle(db))
    settings_rows = {r["key"]: r for r in bundle.rows(schema.SHEET_SETTINGS)}
    assert json.loads(settings_rows["general_settings"]["value"]) == {"currency": "CHF"}
    assert "email_settings" not in settings_rows

    # The same database now plays the target, with a configuration of its own.
    target = {
        "enabled": False,
        "provider": "microsoft",
        "client_id": "target-client",
        "client_secret": "enc:target",
        "tenant_id": "target-tenant",
        "role_claim": "roles",
        "role_map": [{"value": "EA-Admins", "role": "admin"}],
    }
    row = (await db.execute(select(AppSettings).where(AppSettings.id == "default"))).scalar_one()
    row.general_settings = {"currency": "EUR", "sso": dict(target)}
    row.email_settings = {"smtp_host": "mail.target.example"}
    await db.flush()

    preview = await diff_bundle(db, bundle, user)
    assert preview.total_failed == 0, preview.as_dict()
    await db.refresh(row)
    assert row.general_settings == {"currency": "EUR", "sso": target}  # a preview writes nothing

    result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    await db.refresh(row)
    assert row.general_settings == {"currency": "CHF", "sso": target}
    assert row.email_settings == {"smtp_host": "mail.target.example"}


async def test_previewing_an_older_bundle_leaves_the_running_mail_settings_alone(db, monkeypatch):
    """A bundle from before #1507 carries an ``email_settings`` row. Applying
    it pushed the source's mail server and public address onto the running
    configuration, during the preview too, where no rollback took it back."""
    import json

    from app.config import settings as app_config

    user = await create_user(db, email="mail-preview@test.com", role="admin")
    monkeypatch.setattr(app_config, "SMTP_HOST", "mail.target.example")
    monkeypatch.setattr(app_config, "_app_base_url", "https://ea.target.example")
    target_email = {"smtp_host": "mail.target.example", "app_base_url": "https://ea.target.example"}
    db.add(AppSettings(id="default", general_settings={}, email_settings=dict(target_email)))
    await db.flush()

    source_email = {"smtp_host": "mail.source.example", "app_base_url": "https://ea.source.example"}
    raw = _make_bundle(
        {
            schema.SHEET_SETTINGS: (
                ("key", "value"),
                frozenset(),
                [
                    {"key": "general_settings", "value": json.dumps({"currency": "CHF"})},
                    {"key": "email_settings", "value": json.dumps(source_email)},
                ],
            )
        }
    )
    with parse_bundle(raw) as bundle:
        await diff_bundle(db, bundle, user)
        assert (app_config.SMTP_HOST, app_config._app_base_url) == (
            "mail.target.example",
            "https://ea.target.example",
        )
        result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    assert (app_config.SMTP_HOST, app_config._app_base_url) == (
        "mail.target.example",
        "https://ea.target.example",
    )
    row = (await db.execute(select(AppSettings).where(AppSettings.id == "default"))).scalar_one()
    await db.refresh(row)
    assert row.email_settings == target_email
    assert row.general_settings == {"currency": "CHF"}


async def test_module_entities_roundtrip_and_recreate(db):
    """Generic entity sections: a comment, a risk, and a risk-card link export
    and re-import with preserved UUIDs, user remap (by email), and card-FK
    resolution."""
    user = await create_user(db, email="owner@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    card = await create_card(db, card_type="Application", name="App One", user_id=user.id)

    comment = Comment(card_id=card.id, user_id=user.id, content="hello")
    risk = Risk(reference="R-000001", title="Test risk", status="identified")
    db.add_all([comment, risk])
    await db.flush()
    db.add(RiskCard(risk_id=risk.id, card_id=card.id))
    risk.owner_id = user.id
    await db.flush()
    risk_id = risk.id

    raw = await build_bundle(db)

    # Re-importing onto the same data is a no-op for these entities (PKs exist).
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    risks_section = next(s for s in result.sections if s.sheet == "Risks")
    assert risks_section.created == 0 and risks_section.skipped == 1

    # Delete the module rows, then re-apply: they come back with the same ids,
    # the owner remapped by email and the card-link re-resolved by ref.
    await db.execute(delete(RiskCard))
    await db.execute(delete(Risk).where(Risk.id == risk_id))
    await db.execute(delete(Comment).where(Comment.id == comment.id))
    await db.flush()

    result2 = await apply_bundle(db, parse_bundle(raw), user)
    assert result2.total_failed == 0, result2.as_dict()

    restored = (await db.execute(select(Risk).where(Risk.id == risk_id))).scalar_one()
    assert restored.reference == "R-000001"
    assert restored.owner_id == user.id  # remapped by email
    link = (await db.execute(select(RiskCard).where(RiskCard.risk_id == risk_id))).scalar_one()
    assert link.card_id == card.id  # card FK resolved by ref
    assert (
        await db.execute(select(Comment).where(Comment.id == comment.id))
    ).scalar_one().content == "hello"


async def test_process_element_organizations_roundtrip(db):
    """The M:N step ↔ Organization junction exports and re-imports with the
    element FK preserved verbatim and the organization card FK resolved by ref."""
    from app.models.process_element import ProcessElement, ProcessElementOrganization

    user = await create_user(db, email="bpm-owner@test.com", role="admin")
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    await create_card_type(db, key="Organization", label="Organization")
    process = await create_card(db, card_type="BusinessProcess", name="O2C", user_id=user.id)
    org_a = await create_card(db, card_type="Organization", name="Sales", user_id=user.id)
    org_b = await create_card(db, card_type="Organization", name="Finance", user_id=user.id)
    callee = await create_card(db, card_type="BusinessProcess", name="Quote", user_id=user.id)

    elem = ProcessElement(
        process_id=process.id,
        bpmn_element_id="task_1",
        element_type="callActivity",
        name="Create Quote",
        lane_name="Sales",
        sequence_order=0,
        called_element=str(callee.id),
        business_process_id=callee.id,
    )
    db.add(elem)
    await db.flush()
    elem_id = elem.id
    db.add(ProcessElementOrganization(element_id=elem_id, organization_id=org_a.id))
    db.add(ProcessElementOrganization(element_id=elem_id, organization_id=org_b.id))
    await db.flush()

    raw = await build_bundle(db)

    # Delete the module rows, then re-apply: same ids, card FKs re-resolved.
    await db.execute(
        delete(ProcessElementOrganization).where(ProcessElementOrganization.element_id == elem_id)
    )
    await db.execute(delete(ProcessElement).where(ProcessElement.id == elem_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (
        await db.execute(
            select(ProcessElementOrganization.organization_id).where(
                ProcessElementOrganization.element_id == elem_id
            )
        )
    ).all()
    assert {row[0] for row in restored} == {org_a.id, org_b.id}
    # The call activity's process link is a card FK, remapped by reference.
    restored_elem = (
        await db.execute(select(ProcessElement).where(ProcessElement.id == elem_id))
    ).scalar_one()
    assert restored_elem.business_process_id == callee.id
    # Same instance, so the callee kept its id; the copy following a callee to
    # a new id on another instance is pinned in test_workspace_io_id_remap.py.
    assert restored_elem.called_element == str(callee.id)


async def test_a_lane_row_its_organizations_and_lane_element_id_roundtrip(db):
    """A pool/lane row (element_type ``lane``), its Organization junction row and
    a step's ``lane_element_id`` — a plain column, transferred by introspection —
    survive an export and re-import."""
    from app.models.process_element import ProcessElement, ProcessElementOrganization

    user = await create_user(db, email="lane-owner@test.com", role="admin")
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    await create_card_type(db, key="Organization", label="Organization")
    process = await create_card(db, card_type="BusinessProcess", name="O2C", user_id=user.id)
    org = await create_card(db, card_type="Organization", name="Sales", user_id=user.id)

    lane = ProcessElement(
        process_id=process.id,
        bpmn_element_id="Lane_Sales",
        element_type="lane",
        name="Sales",
        lane_element_id="Pool_1",
        sequence_order=5,
    )
    step = ProcessElement(
        process_id=process.id,
        bpmn_element_id="task_1",
        element_type="task",
        name="Quote",
        lane_name="Sales",
        lane_element_id="Lane_Sales",
        sequence_order=0,
    )
    db.add_all([lane, step])
    await db.flush()
    lane_id, step_id = lane.id, step.id
    db.add(ProcessElementOrganization(element_id=lane_id, organization_id=org.id))
    await db.flush()

    raw = await build_bundle(db)

    await db.execute(
        delete(ProcessElementOrganization).where(ProcessElementOrganization.element_id == lane_id)
    )
    await db.execute(delete(ProcessElement).where(ProcessElement.id.in_([lane_id, step_id])))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    rows = {
        row.id: row
        for row in (
            await db.execute(
                select(ProcessElement).where(ProcessElement.id.in_([lane_id, step_id]))
            )
        ).scalars()
    }
    assert rows[lane_id].element_type == "lane"
    assert rows[lane_id].lane_element_id == "Pool_1"
    assert rows[step_id].lane_element_id == "Lane_Sales"
    junction = (
        await db.execute(
            select(ProcessElementOrganization.organization_id).where(
                ProcessElementOrganization.element_id == lane_id
            )
        )
    ).all()
    assert [row[0] for row in junction] == [org.id]


async def test_large_json_blob_survives_export_import(db):
    """A card whose attributes exceed Excel's 32k cell limit round-trips intact
    (regression for the 'Unterminated string' import error)."""
    user = await create_user(db, email="big@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    big_attrs = {"notes": "z" * 40000, "k": list(range(50))}
    await create_card(
        db, card_type="Application", name="Big App", attributes=big_attrs, user_id=user.id
    )

    raw = await build_bundle(db)
    # The oversized cell must have been offloaded, not truncated.
    _, _, assets = bundle_io.unpack(raw)
    assert any(k.startswith("overflow/") for k in assets)

    bundle = parse_bundle(raw)
    card_rows = {r["name"]: r for r in bundle.rows(schema.SHEET_CARDS)}
    import json

    assert json.loads(card_rows["Big App"]["attributes"])["notes"] == "z" * 40000

    # Delete and re-import: the attributes come back whole.
    await db.execute(delete(Card).where(Card.name == "Big App"))
    await db.flush()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    restored = (await db.execute(select(Card).where(Card.name == "Big App"))).scalar_one()
    assert restored.attributes["notes"] == "z" * 40000


async def test_diagram_with_card_link_roundtrips(db):
    """A DrawIO diagram (XML extracted to a .drawio asset) and its card link
    survive export → delete → re-import (regression for the diagram-cards
    UUID bug).

    The cards stay in place here, so their ids never change: this pins the
    junction and the asset round-trip only. The ids *inside* the XML following
    the cards to new primary keys (#1246) is
    ``test_workspace_io_id_remap.py``."""
    from app.models.diagram import Diagram, diagram_cards

    user = await create_user(db, email="dia@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    card = await create_card(db, card_type="Application", name="Linked App", user_id=user.id)
    diagram = Diagram(
        name="My Diagram",
        data={"xml": "<mxGraphModel>hi</mxGraphModel>", "thumbnail": "data:image/png;base64,AA"},
        created_by=user.id,
    )
    db.add(diagram)
    await db.flush()
    diag_id = diagram.id
    await db.execute(diagram_cards.insert().values(diagram_id=diag_id, card_id=card.id))
    await db.flush()

    raw = await build_bundle(db)
    # The DrawIO XML is offloaded as a real .drawio asset.
    _, _, assets = bundle_io.unpack(raw)
    assert any(p.endswith(".drawio") for p in assets)

    await db.execute(delete(diagram_cards))
    await db.execute(delete(Diagram).where(Diagram.id == diag_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(Diagram).where(Diagram.id == diag_id))).scalar_one()
    assert restored.data["xml"] == "<mxGraphModel>hi</mxGraphModel>"
    assert restored.data["thumbnail"] == "data:image/png;base64,AA"  # meta preserved
    links = (await db.execute(select(diagram_cards))).all()
    assert any(row.diagram_id == diag_id and row.card_id == card.id for row in links)


async def test_card_logo_roundtrips(db):
    """A card's custom logo — bytes and all — plus the per-type switch that
    governs it survive export → delete → re-import."""
    from app.models.card_logo import CardLogo
    from app.models.card_type import CardType

    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    user = await create_user(db, email="logo@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application", allow_card_logo=True)
    card = await create_card(db, card_type="Application", name="Kafka", user_id=user.id)
    db.add(
        CardLogo(
            card_id=card.id,
            mime_type="image/png",
            size=len(png),
            data=png,
            created_by=user.id,
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    # The image is offloaded to the assets folder, not inlined in a cell.
    _, _, assets = bundle_io.unpack(raw)
    assert any(p.startswith("CardLogos/") for p in assets)

    await db.execute(delete(CardLogo))
    ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
    ct.allow_card_logo = False
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    # `data` is deferred on the model, so ask for the columns explicitly —
    # the same way the serving endpoint does.
    restored = (
        await db.execute(
            select(CardLogo.data, CardLogo.mime_type).where(CardLogo.card_id == card.id)
        )
    ).one()
    assert restored.data == png
    assert restored.mime_type == "image/png"

    await db.refresh(ct)
    assert ct.allow_card_logo is True, "the per-type switch must transfer too"


async def test_diagram_groups_and_favorites_roundtrip(db):
    """Diagram groups, their membership, and per-user favorites survive
    export → delete → re-import."""
    from app.models.diagram import Diagram
    from app.models.diagram_favorite import DiagramFavorite
    from app.models.diagram_group import DiagramGroup, diagram_group_members

    user = await create_user(db, email="grp@test.com", role="admin")
    diagram = Diagram(name="Grouped Diagram", data={"xml": "<x/>"}, created_by=user.id)
    group = DiagramGroup(name="Domain A", color="#60a5fa", sort_order=0, created_by=user.id)
    db.add_all([diagram, group])
    await db.flush()
    diag_id, group_id = diagram.id, group.id
    await db.execute(diagram_group_members.insert().values(diagram_id=diag_id, group_id=group_id))
    db.add(DiagramFavorite(user_id=user.id, diagram_id=diag_id))
    await db.flush()

    raw = await build_bundle(db)

    await db.execute(delete(diagram_group_members))
    await db.execute(delete(DiagramFavorite))
    await db.execute(delete(DiagramGroup).where(DiagramGroup.id == group_id))
    await db.execute(delete(Diagram).where(Diagram.id == diag_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored_group = (
        await db.execute(select(DiagramGroup).where(DiagramGroup.id == group_id))
    ).scalar_one()
    assert restored_group.name == "Domain A"
    assert restored_group.color == "#60a5fa"

    members = (await db.execute(select(diagram_group_members))).all()
    assert any(m.diagram_id == diag_id and m.group_id == group_id for m in members)

    favs = (await db.execute(select(DiagramFavorite))).scalars().all()
    assert any(f.user_id == user.id and f.diagram_id == diag_id for f in favs)


async def test_bookmark_column_state_roundtrips(db):
    """A saved view's AG Grid column layout (order/width/pinning) survives an
    export → delete → import round-trip via the generic entity engine."""
    from app.models.bookmark import Bookmark

    user = await create_user(db, email="bm-ws@test.com", role="admin")
    column_state = [
        {"colId": "core_name", "width": 240, "pinned": "left"},
        {"colId": "core_type", "width": 140},
        {"colId": "attr_costTotalAnnual", "width": 160, "hide": True},
    ]
    bm = Bookmark(
        user_id=user.id,
        name="Layout View",
        card_type="Application",
        filters={"types": ["Application"]},
        columns=["core_name", "core_type"],
        column_state=column_state,
    )
    db.add(bm)
    await db.flush()
    bm_id = bm.id

    raw = await build_bundle(db)

    await db.execute(delete(Bookmark).where(Bookmark.id == bm_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(Bookmark).where(Bookmark.id == bm_id))).scalar_one()
    assert restored.column_state == column_state
    assert restored.columns == ["core_name", "core_type"]


async def test_bookmark_query_and_provenance_roundtrip(db):
    """A query view's card query (keys only) and its provenance pair survive
    an export → delete → import round-trip by introspection, verbatim."""
    from app.models.bookmark import Bookmark

    user = await create_user(db, email="bm-q@test.com", role="admin")
    query = {
        "type": "Organization",
        "related": [
            {
                "relation": "relOrgToApp",
                "type": "Application",
                "where": {"lifecycle_phase": ["active"]},
            }
        ],
    }
    bm = Bookmark(
        user_id=user.id,
        name="Query View",
        card_type="Organization",
        filters={"types": ["Organization"]},
        query=query,
        created_via="mcp",
        updated_via="mcp",
    )
    db.add(bm)
    await db.flush()
    bm_id = bm.id

    raw = await build_bundle(db)

    await db.execute(delete(Bookmark).where(Bookmark.id == bm_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(Bookmark).where(Bookmark.id == bm_id))).scalar_one()
    assert restored.query == query
    assert restored.created_via == "mcp"


async def test_bookmark_query_tags_follow_the_tag_and_an_unknown_one_is_dropped(db):
    """A query view naming a tag lands on the tag's *new* id after the tag is
    re-created on import; a tag id the bundle does not carry is dropped (it
    would refuse the view on open), and a ``where`` left empty goes with it."""
    from app.models.bookmark import Bookmark
    from app.models.tag import Tag, TagGroup

    user = await create_user(db, email="bm-qt@test.com", role="admin")
    group = TagGroup(name="Hosting QT", mode="multi")
    db.add(group)
    await db.flush()
    tag = Tag(tag_group_id=group.id, name="Cloud QT")
    db.add(tag)
    await db.flush()
    unknown = "12345678-1234-4234-8234-123456789abc"
    bm = Bookmark(
        user_id=user.id,
        name="Tagged Query View",
        card_type="Organization",
        filters={"types": ["Organization"]},
        query={
            "type": "Organization",
            "related": [
                {
                    "relation": "relOrgToApp",
                    "type": "Application",
                    "where": {"tags": [str(tag.id), unknown], "lifecycle_phase": ["active"]},
                    "related": [
                        {
                            "relation": "relAppToITC",
                            "type": "ITComponent",
                            "where": {"tags": [unknown]},
                        }
                    ],
                }
            ],
        },
    )
    db.add(bm)
    await db.flush()
    bm_id, old_tag_id = bm.id, tag.id

    raw = await build_bundle(db)

    await db.execute(delete(Bookmark).where(Bookmark.id == bm_id))
    await db.execute(delete(TagGroup).where(TagGroup.id == group.id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    new_tag = (await db.execute(select(Tag).where(Tag.name == "Cloud QT"))).scalar_one()
    assert new_tag.id != old_tag_id
    restored = (await db.execute(select(Bookmark).where(Bookmark.id == bm_id))).scalar_one()
    assert restored.query == {
        "type": "Organization",
        "related": [
            {
                "relation": "relOrgToApp",
                "type": "Application",
                "where": {"tags": [str(new_tag.id)], "lifecycle_phase": ["active"]},
                "related": [{"relation": "relAppToITC", "type": "ITComponent"}],
            }
        ],
    }


async def test_bookmark_query_cards_follow_the_card_and_an_unknown_one_is_dropped(db):
    """A query view picking a card lands on the card's *new* id after the card
    is re-created on import; a card id the bundle does not carry is dropped,
    and ``include_descendants`` goes with a ``cards`` list left empty."""
    from app.models.bookmark import Bookmark

    user = await create_user(db, email="bm-qc@test.com", role="admin")
    await create_card_type(db, key="Organization", label="Organization")
    await create_card_type(db, key="Application", label="Application")
    org = await create_card(db, card_type="Organization", name="Picked Org QC", user_id=user.id)
    app = await create_card(db, card_type="Application", name="Picked App QC", user_id=user.id)
    unknown = "12345678-1234-4234-8234-123456789abd"
    bm = Bookmark(
        user_id=user.id,
        name="Picked Query View",
        card_type="Organization",
        filters={"types": ["Organization"]},
        query={
            "type": "Organization",
            "where": {"cards": [str(org.id)], "include_descendants": True},
            "related": [
                {
                    "relation": "relOrgToApp",
                    "type": "Application",
                    "where": {"cards": [unknown], "include_descendants": True},
                },
                {
                    "relation": "relOrgToApp",
                    "type": "Application",
                    "where": {"cards": [unknown, str(app.id)]},
                },
            ],
        },
    )
    db.add(bm)
    await db.flush()
    bm_id, old_ids = bm.id, {org.id, app.id}

    raw = await build_bundle(db)

    await db.execute(delete(Bookmark).where(Bookmark.id == bm_id))
    await db.execute(delete(Card).where(Card.id.in_(old_ids)))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    new_org = (await db.execute(select(Card).where(Card.name == "Picked Org QC"))).scalar_one()
    new_app = (await db.execute(select(Card).where(Card.name == "Picked App QC"))).scalar_one()
    assert {new_org.id, new_app.id}.isdisjoint(old_ids)
    restored = (await db.execute(select(Bookmark).where(Bookmark.id == bm_id))).scalar_one()
    assert restored.query == {
        "type": "Organization",
        "where": {"cards": [str(new_org.id)], "include_descendants": True},
        "related": [
            {"relation": "relOrgToApp", "type": "Application"},
            {
                "relation": "relOrgToApp",
                "type": "Application",
                "where": {"cards": [str(new_app.id)]},
            },
        ],
    }


async def test_a_stacked_bookmark_query_follows_the_cards_on_every_line(db):
    """An ``any_of`` view over two card types round-trips with the picks of
    every line on the cards' *new* ids, an unknown pick dropped and its
    negated hop removed, every line kept."""
    from app.models.bookmark import Bookmark

    user = await create_user(db, email="bm-qs@test.com", role="admin")
    await create_card_type(db, key="Organization", label="Organization")
    await create_card_type(db, key="Application", label="Application")
    org = await create_card(db, card_type="Organization", name="Stack Org QS", user_id=user.id)
    app = await create_card(db, card_type="Application", name="Stack App QS", user_id=user.id)
    unknown = "12345678-1234-4234-8234-123456789abe"
    bm = Bookmark(
        user_id=user.id,
        name="Stacked Query View",
        card_type=None,
        filters={"types": ["Application", "Organization"]},
        query={
            "any_of": [
                {
                    "all_of": [
                        {"type": "Application", "where": {"cards": [str(app.id)]}},
                        {
                            "type": "Application",
                            "related": [
                                {
                                    "relation": "relOrgToApp",
                                    "type": "Organization",
                                    "where": {"cards": [unknown]},
                                    "negate": True,
                                }
                            ],
                        },
                    ]
                },
                {"type": "Organization", "where": {"cards": [str(org.id), unknown]}},
            ]
        },
    )
    db.add(bm)
    await db.flush()
    bm_id, old_ids = bm.id, {org.id, app.id}

    raw = await build_bundle(db)

    await db.execute(delete(Bookmark).where(Bookmark.id == bm_id))
    await db.execute(delete(Card).where(Card.id.in_(old_ids)))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    new_org = (await db.execute(select(Card).where(Card.name == "Stack Org QS"))).scalar_one()
    new_app = (await db.execute(select(Card).where(Card.name == "Stack App QS"))).scalar_one()
    assert {new_org.id, new_app.id}.isdisjoint(old_ids)
    restored = (await db.execute(select(Bookmark).where(Bookmark.id == bm_id))).scalar_one()
    assert restored.card_type is None
    assert restored.filters == {"types": ["Application", "Organization"]}
    assert restored.query == {
        "any_of": [
            {
                "all_of": [
                    {"type": "Application", "where": {"cards": [str(new_app.id)]}},
                    {"type": "Application"},
                ]
            },
            {"type": "Organization", "where": {"cards": [str(new_org.id)]}},
        ]
    }


async def test_resource_types_roundtrip(db):
    """A custom link type / file category survives an export → delete →
    import round-trip, keyed by (kind, key)."""
    from app.models.resource_type import ResourceType

    user = await create_user(db, email="rt-ws@test.com", role="admin")
    db.add(
        ResourceType(
            kind="link_type",
            key="runbook",
            label="Runbook",
            icon="menu_book",
            is_enabled=True,
            built_in=False,
            sort_order=150,
            translations={"fr": "Runbook"},
        )
    )
    db.add(
        ResourceType(
            kind="file_category",
            key="invoices",
            label="Invoices",
            icon=None,
            is_enabled=False,
            built_in=False,
            sort_order=200,
            translations={},
        )
    )
    await db.flush()

    raw = await build_bundle(db)

    await db.execute(delete(ResourceType).where(ResourceType.built_in.is_(False)))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    rows = {(r.kind, r.key): r for r in (await db.execute(select(ResourceType))).scalars().all()}
    assert ("link_type", "runbook") in rows
    assert rows[("link_type", "runbook")].icon == "menu_book"
    assert rows[("link_type", "runbook")].translations.get("fr") == "Runbook"
    assert ("file_category", "invoices") in rows
    assert rows[("file_category", "invoices")].is_enabled is False


async def test_data_quality_recomputed_after_import(db):
    """Imported cards run calculations and are scored AFTER their relations
    land — a relation-dependent formula must see the imported relations (not
    an empty landscape), and a card whose mandatory relation is satisfied by
    the bundle must not be penalised for being scored mid-import (discussion
    #667: dashboard completion drift)."""
    user = await create_user(db, email="dq@test.com", role="admin")

    card_types = [
        {c: None for c in exp.CARD_TYPE_COLUMNS}
        | {
            "key": "Widget",
            "label": "Widget",
            "icon": "widgets",
            "color": "#123456",
            "has_hierarchy": False,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [
                {
                    "section": "Main",
                    "fields": [
                        {"key": "linkCount", "label": "Links", "type": "number", "weight": 1}
                    ],
                }
            ],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
        }
    ]
    calculations = [
        {
            "name": "link count",
            "description": None,
            "target_type_key": "Widget",
            "target_field_key": "linkCount",
            "formula": "relation_count.widget_link",
            "is_active": True,
            "execution_order": 0,
        }
    ]
    relation_types = [
        {c: None for c in exp.RELATION_TYPE_COLUMNS}
        | {
            "key": "widget_link",
            "label": "links to",
            "reverse_label": "linked from",
            "source_type_key": "Widget",
            "target_type_key": "Widget",
            "cardinality": "n:m",
            "attributes_schema": [],
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
            "source_visible": True,
            "source_mandatory": True,  # every Widget needs an outgoing link
            "target_visible": True,
            "target_mandatory": False,
        }
    ]

    def _card(name: str) -> dict:
        return {
            "type": "Widget",
            "name": name,
            "parent_path": "",
            "subtype": None,
            "description": f"{name} description",
            "external_id": None,
            "alias": None,
            "approval_status": "DRAFT",
            "status": "ACTIVE",
            "lifecycle": {"active": "2026-01-01"},
            "attributes": {},
        }

    relations = [
        {
            "type": "widget_link",
            "source_type": "Widget",
            "source_ref": "Alpha",
            "target_type": "Widget",
            "target_ref": "Beta",
            "description": None,
            "attributes": {},
        }
    ]
    calc_section = next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CALCULATIONS)
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, card_types),
            schema.SHEET_RELATION_TYPES: (
                exp.RELATION_TYPE_COLUMNS,
                exp.RELATION_TYPE_JSON,
                relation_types,
            ),
            schema.SHEET_CALCULATIONS: (
                calc_section.columns,
                calc_section.json_columns,
                calculations,
            ),
            schema.SHEET_CARDS: (exp.CARD_COLUMNS, exp.CARD_JSON, [_card("Alpha"), _card("Beta")]),
            schema.SHEET_RELATIONS: (exp.RELATION_COLUMNS, exp.RELATION_JSON, relations),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert result.total_conflict == 0, result.as_dict()

    alpha = (await db.execute(select(Card).where(Card.name == "Alpha"))).scalar_one()
    beta = (await db.execute(select(Card).where(Card.name == "Beta"))).scalar_one()

    # The relation-dependent calculation ran AFTER the relation landed —
    # running it during the cards pass would have written 0 for both cards.
    assert alpha.attributes.get("linkCount") == 1
    assert beta.attributes.get("linkCount") == 1

    # Alpha: linkCount field + description + lifecycle + satisfied mandatory
    # relation = 4/4. Scoring during the cards pass would yield 50.0.
    assert alpha.data_quality == 100.0
    # Beta has no outgoing widget_link, so its relations bucket stays open.
    assert beta.data_quality == 75.0

    # The stored score matches a fresh recompute — no drift left behind.
    from app.services.data_quality import calc_data_quality

    assert alpha.data_quality == await calc_data_quality(db, alpha)
    assert beta.data_quality == await calc_data_quality(db, beta)


async def test_compliance_findings_roundtrip(db):
    """Compliance findings + the analysis runs they reference transfer;
    unreferenced (vendor/duplicate/architect) runs stay instance-local."""
    from app.models.turbolens import TurboLensAnalysisRun, TurboLensComplianceFinding

    user = await create_user(db, email="grc@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    card = await create_card(db, card_type="Application", name="Regulated App", user_id=user.id)

    run = TurboLensAnalysisRun(
        analysis_type="compliance", status="completed", results={"n": 1}, created_by=user.id
    )
    vendor_run = TurboLensAnalysisRun(analysis_type="vendor", status="completed", results={})
    db.add_all([run, vendor_run])
    await db.flush()
    finding = TurboLensComplianceFinding(
        run_id=run.id,
        last_seen_run_id=run.id,
        regulation="gdpr",
        regulation_article="Art. 32",
        card_id=card.id,
        requirement="Security of processing",
        status="gap",
        severity="high",
        gap_description="No encryption at rest",
        finding_key="k1",
        decision="accepted",
        reviewed_by=user.id,
    )
    db.add(finding)
    await db.flush()
    run_id, finding_id = run.id, finding.id

    raw = await build_bundle(db)
    bundle = parse_bundle(raw)

    # Only the run referenced by a finding is exported.
    run_rows = bundle.rows("TurbolensAnalysisRuns")
    assert [r["id"] for r in run_rows] == [str(run_id)]
    finding_rows = bundle.rows("ComplianceFindings")
    assert len(finding_rows) == 1
    assert finding_rows[0]["card_id__ref"] == "Regulated App"
    assert finding_rows[0]["reviewed_by__email"] == "grc@test.com"

    # Delete, re-import, and verify a faithful restore.
    await db.execute(
        delete(TurboLensComplianceFinding).where(TurboLensComplianceFinding.id == finding_id)
    )
    await db.execute(delete(TurboLensAnalysisRun).where(TurboLensAnalysisRun.id == run_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert result.total_conflict == 0, result.as_dict()

    restored = (
        await db.execute(
            select(TurboLensComplianceFinding).where(TurboLensComplianceFinding.id == finding_id)
        )
    ).scalar_one()
    assert restored.run_id == run_id  # intra-module FK preserved verbatim
    assert restored.card_id == card.id  # card FK resolved by ref
    assert restored.reviewed_by == user.id  # user FK remapped by email
    assert restored.decision == "accepted"
    assert restored.severity == "high"
    restored_run = (
        await db.execute(select(TurboLensAnalysisRun).where(TurboLensAnalysisRun.id == run_id))
    ).scalar_one()
    assert restored_run.results == {"n": 1}

    # Idempotent re-apply.
    result2 = await apply_bundle(db, parse_bundle(raw), user)
    findings_section = next(s for s in result2.sections if s.sheet == "ComplianceFindings")
    assert findings_section.created == 0 and findings_section.skipped == 1


async def test_unresolved_required_user_fk_is_conflict(db):
    """A row whose NOT-NULL user FK can't be matched by email is reported as a
    conflict and skipped — it must not abort the whole import with an
    IntegrityError at flush time."""
    from app.models.bookmark import Bookmark
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    user = await create_user(db, email="importer2@test.com", role="admin")
    bm_section = next(s for s in ENTITY_SECTIONS if s.sheet == "Bookmarks")
    row = {c: None for c in bm_section.header()} | {
        "id": "8a1c2f34-0000-4000-8000-000000000001",
        "name": "Ghost View",
        "visibility": "private",
        "is_default": False,
        "odata_enabled": False,
        "user_id__email": "ghost@nowhere.example",  # no Users sheet → unresolvable
    }
    raw = _make_bundle(
        {"Bookmarks": (tuple(bm_section.header()), frozenset(), [row])},
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    bm = next(s for s in result.sections if s.sheet == "Bookmarks")
    assert bm.conflict == 1 and bm.created == 0
    assert any("ghost@nowhere.example" in e for e in bm.errors)
    assert (await db.execute(select(Bookmark).where(Bookmark.name == "Ghost View"))).first() is None


async def test_process_flow_withdrawal_roundtrips(db):
    """A withdrawn process flow keeps its withdrawal metadata across a transfer.

    ``withdrawn_by`` is an instance-local user UUID, so it has to be declared in
    the section's ``user_fk_columns`` and travel as an email — otherwise the
    withdrawal loses its attribution on the target instance and the audit trail
    silently becomes anonymous. The three scalar columns come along via
    introspection.
    """
    from datetime import datetime, timezone

    from app.models.process_flow_version import ProcessFlowVersion
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    section = next(s for s in ENTITY_SECTIONS if s.sheet == "ProcessFlowVersions")
    assert "withdrawn_by" in section.user_fk_columns

    user = await create_user(db, email="quality@test.com", role="admin")
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    process = await create_card(
        db, card_type="BusinessProcess", name="Withdrawn Process", user_id=user.id
    )
    now = datetime.now(timezone.utc)
    db.add(
        ProcessFlowVersion(
            process_id=process.id,
            status="withdrawn",
            revision=3,
            bpmn_xml="<bpmn>x</bpmn>",
            approved_by=user.id,
            approved_at=now,
            withdrawn_by=user.id,
            withdrawn_at=now,
            withdrawal_reason="Approved by mistake, wrong revision",
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    await db.execute(delete(ProcessFlowVersion))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(ProcessFlowVersion))).scalars().all()
    assert len(restored) == 1
    v = restored[0]
    assert v.status == "withdrawn"
    assert v.withdrawal_reason == "Approved by mistake, wrong revision"
    assert v.withdrawn_by == user.id
    assert v.withdrawn_at is not None
    # The original approval survives the transfer intact.
    assert v.approved_by == user.id


async def test_bookmark_shares_roundtrip(db):
    """A saved view shared with another user keeps its share (and can_edit
    flag) across export → delete → re-import; re-apply skips."""
    from app.models.bookmark import Bookmark, bookmark_shares
    from app.services.workspace_io.sections import SHEET_BOOKMARK_SHARES

    owner = await create_user(db, email="owner-bm@test.com", role="admin")
    peer = await create_user(db, email="peer-bm@test.com", role="member")
    bm = Bookmark(user_id=owner.id, name="Shared View", visibility="private")
    db.add(bm)
    await db.flush()
    await db.execute(
        bookmark_shares.insert().values(bookmark_id=bm.id, user_id=peer.id, can_edit=True)
    )
    await db.flush()

    raw = await build_bundle(db)
    bundle = parse_bundle(raw)
    share_rows = bundle.rows(SHEET_BOOKMARK_SHARES)
    assert share_rows == [
        {"bookmark_id": str(bm.id), "user_email": "peer-bm@test.com", "can_edit": True}
    ]

    await db.execute(delete(bookmark_shares))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), owner)
    assert result.total_failed == 0, result.as_dict()
    restored = (await db.execute(select(bookmark_shares))).all()
    assert [(r.bookmark_id, r.user_id, r.can_edit) for r in restored] == [(bm.id, peer.id, True)]

    result2 = await apply_bundle(db, parse_bundle(raw), owner)
    shares_section = next(s for s in result2.sections if s.sheet == SHEET_BOOKMARK_SHARES)
    assert shares_section.created == 0 and shares_section.skipped == 1
    assert shares_section.skip_reasons == {"already_present": 1}


async def test_transfer_out_exposes_source_app_version():
    """The import API surfaces the bundle's source app version for the
    advisory version check in the preview UI."""
    from app.api.v1.workspace import _to_out
    from app.models.workspace_transfer import WorkspaceTransfer

    t = WorkspaceTransfer(
        filename="x.zip", status="previewed", source_app_version="1.62.3", format_version="1"
    )
    out = _to_out(t)
    assert out.source_app_version == "1.62.3"


async def test_import_cannot_reintroduce_legacy_permission_keys(db):
    """A bundle exported from a pre-024 instance must not re-poison a repaired one.

    The generic config applier writes ``permissions`` straight onto the model,
    bypassing the Pydantic validators that forgive these keys — so without the
    normaliser an old bundle would put ``card.quality_seal`` back and break the
    target's stakeholder-role editor again, with a key its admin cannot see.

    The stale key is seeded **before** the export so the bundle itself carries
    it, and the row is deleted before the import so the applier has to take its
    create path: asserting on a row the bundle merely failed to change would
    pass without the normaliser doing anything at all.
    """
    from app.models.card_type import CardType
    from app.models.stakeholder_role_definition import StakeholderRoleDefinition

    await create_role(db, key="admin", permissions={"*": True})
    user = await create_user(db, email="legacy-perms-ws@test.com", role="admin")
    db.add(
        CardType(
            key="Application",
            label="Application",
            icon="apps",
            color="#0f7eb5",
            fields_schema=[],
        )
    )
    await db.flush()
    db.add(
        StakeholderRoleDefinition(
            card_type_key="Application",
            key="responsible",
            label="Responsible",
            color="#ff0000",
            permissions={"card.view": True, "card.quality_seal": True},
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    # Prove the bundle really carries the stale key, so the assertions below
    # test the normaliser rather than an export that quietly dropped it.
    exported = parse_bundle(raw).rows(schema.SHEET_STAKEHOLDER_ROLES)
    assert any("card.quality_seal" in str(r.get("permissions", "")) for r in exported)

    await db.execute(
        delete(StakeholderRoleDefinition).where(StakeholderRoleDefinition.key == "responsible")
    )
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    stored = (
        await db.execute(
            select(StakeholderRoleDefinition.permissions).where(
                StakeholderRoleDefinition.card_type_key == "Application",
                StakeholderRoleDefinition.key == "responsible",
            )
        )
    ).scalar_one()
    assert "card.quality_seal" not in stored
    assert stored == {"card.view": True}


async def _reimported_role_permissions(db, roles: dict, *, app_version, wipe=True) -> dict:
    """Export ``roles`` (key -> permissions), stamp the bundle as written by
    ``app_version`` (``None`` leaves the manifest without one) and import it
    back; returns each role's stored permissions."""
    from app.models.card_type import CardType
    from app.models.stakeholder_role_definition import StakeholderRoleDefinition

    await create_role(db, key="admin", permissions={"*": True})
    user = await create_user(db, email="view-costs-ws@test.com", role="admin")
    db.add(
        CardType(
            key="Application", label="Application", icon="apps", color="#0f7eb5", fields_schema=[]
        )
    )
    await db.flush()
    for key, permissions in roles.items():
        db.add(
            StakeholderRoleDefinition(
                card_type_key="Application", key=key, label=key.title(), permissions=permissions
            )
        )
    await db.flush()

    bundle = parse_bundle(await build_bundle(db))
    if app_version is None:
        bundle.manifest.pop("app_version", None)
    else:
        bundle.manifest["app_version"] = app_version

    if wipe:
        await db.execute(delete(StakeholderRoleDefinition))
    else:
        # The applier's update path: the rows stay, carrying something else.
        for srd in (await db.execute(select(StakeholderRoleDefinition))).scalars().all():
            srd.permissions = {"card.edit": True}
    await db.flush()

    result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    rows = await db.execute(
        select(
            StakeholderRoleDefinition.key, StakeholderRoleDefinition.permissions
        ).execution_options(populate_existing=True)
    )
    return {key: permissions for key, permissions in rows.all()}


_PRE_COSTS_ROLES = {
    "responsible": {"card.view": True, "card.edit": True},
    "observer": {"card.view": True},
    "auditor": {},
}


@pytest.mark.parametrize("wipe", [True, False])
async def test_an_older_bundle_keeps_the_cost_access_its_roles_had(db, wipe):
    """Before 2.206.0 every stakeholder role showed its card's costs (#1412).

    A bundle exported then carries no ``card.view_costs`` — the key did not
    exist — so importing it verbatim would take cost access away from every
    owner. The importer fills the key the way migration 175 did on an upgraded
    install: on for every role, off for Observer.
    """
    stored = await _reimported_role_permissions(
        db, _PRE_COSTS_ROLES, app_version="2.205.3", wipe=wipe
    )
    assert stored == {
        "responsible": {"card.view": True, "card.edit": True, "card.view_costs": True},
        "observer": {"card.view": True, "card.view_costs": False},
        "auditor": {"card.view_costs": True},
    }


@pytest.mark.parametrize(
    "app_version",
    ["2.206.0", "2.206.1", "3.0.0", "10.0.0", "0.0.0-dev", "2.205.3-dev", "test", "", None],
)
async def test_a_bundle_that_is_not_older_is_taken_at_its_word(db, app_version):
    # A role created since the key exists has no entry until an admin ticks
    # it, and that means "no costs". Only a bundle that says it is older gets
    # the fill — never one from this release on, nor one that names no version
    # (a content pack, a hand-built bundle).
    stored = await _reimported_role_permissions(db, _PRE_COSTS_ROLES, app_version=app_version)
    assert stored == _PRE_COSTS_ROLES


@pytest.mark.parametrize("app_version", ["2.205.99", "2.9.0", "1.999.999", "0.6.0"])
async def test_every_release_before_the_key_counts_as_older(db, app_version):
    # Compared as numbers: "2.9.0" and "1.999.999" are older than 2.206.0.
    stored = await _reimported_role_permissions(
        db, {"responsible": {"card.view": True}}, app_version=app_version
    )
    assert stored == {"responsible": {"card.view": True, "card.view_costs": True}}


async def test_an_older_bundle_never_overrides_a_stated_choice(db):
    stored = await _reimported_role_permissions(
        db,
        {"responsible": {"card.view_costs": False}, "observer": {"card.view_costs": True}},
        app_version="2.205.3",
    )
    assert stored == {
        "responsible": {"card.view_costs": False},
        "observer": {"card.view_costs": True},
    }


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2.205.3", (2, 205, 3)),
        ("2.206.0", (2, 206, 0)),
        ("10.20.30", (10, 20, 30)),
        ("2.206.0-rc1", None),
        ("0.0.0-dev", None),
        ("2.205.3 ", None),
        ("2.205.3.1", None),
        ("test", None),
        ("2.206", None),
        ("v2.206.0", None),
        ("", None),
        (None, None),
    ],
)
async def test_bundle_app_version(raw, expected):
    manifest = {"format_version": "1"}
    if raw is not None:
        manifest["app_version"] = raw
    assert bundle_io.WorkspaceBundle(manifest=manifest, sheets={}).app_version == expected


async def test_the_release_that_added_the_key_is_the_one_the_importer_compares_to():
    """``VIEW_COSTS_SINCE`` is a copy of the release that shipped
    ``card.view_costs``. If that release is renumbered (another change takes
    the version first), a bundle from the release in between would be read as
    "not older" and its owner roles would lose cost access on import with every
    other test still green — so the constant is pinned to the changelog."""
    from pathlib import Path

    from app.services.workspace_io.applier import VIEW_COSTS_SINCE

    changelog = (Path(__file__).resolve().parents[3] / "CHANGELOG.md").read_text()
    heading = "## [{}.{}.{}]".format(*VIEW_COSTS_SINCE)
    assert changelog.count(heading) == 1, f"no changelog entry for {heading}"
    section = changelog.split(heading, 1)[1].split("\n## [", 1)[0]
    assert "card.view_costs" in section


async def test_a_bundle_without_a_manifest_version_has_none():
    assert bundle_io.WorkspaceBundle(manifest={}, sheets={}).app_version is None


async def test_import_renames_legacy_app_permission_keys(db):
    """A bundle from a pre-033 instance must not reintroduce the old app names.

    This is the path no migration is watching: the config applier writes
    ``roles.permissions`` straight onto the model, bypassing the RoleCreate /
    RoleUpdate validators, so an old bundle would put ``subscriptions.view``
    back into a repaired database and break its roles admin.

    Renamed, not dropped — the opposite of the card-level keys — because each
    one still maps to a live permission, so discarding it would silently revoke
    access the role actually had. Note the seeded value is ``False``: that is
    what proves the value is carried across rather than the key merely being
    re-added as a grant.
    """
    from app.models.role import Role

    await create_role(db, key="admin", permissions={"*": True})
    user = await create_user(db, email="legacy-app-perms-ws@test.com", role="admin")
    db.add(
        Role(
            key="auditor",
            label="Auditor",
            permissions={"inventory.view": True, "subscriptions.view": False},
            is_system=False,
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    exported = parse_bundle(raw).rows(schema.SHEET_ROLES)
    assert any("subscriptions.view" in str(r.get("permissions", "")) for r in exported)

    await db.execute(delete(Role).where(Role.key == "auditor"))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    stored = (await db.execute(select(Role.permissions).where(Role.key == "auditor"))).scalar_one()
    assert "subscriptions.view" not in stored
    assert stored == {"inventory.view": True, "stakeholders.view": False}


async def test_import_accepts_multiple_relation_types_per_pair(db):
    """A bundle may carry several relation types on one ordered card-type pair.

    The applier used to re-enforce a one-type-per-pair rule and skip the extra
    rows as conflicts, so a workspace that legitimately modelled "owns" and
    "uses" separately lost one of them on every transfer.
    """
    user = await create_user(db, email="wsmulti@test.com", role="admin")

    card_types = [
        {c: None for c in exp.CARD_TYPE_COLUMNS}
        | {
            "key": "Widget",
            "label": "Widget",
            "icon": "category",
            "color": "#123456",
            "category": "Application & Data",
            "has_hierarchy": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
        }
    ]

    def _rel_type(key: str, label: str, reverse: str) -> dict:
        return {c: None for c in exp.RELATION_TYPE_COLUMNS} | {
            "key": key,
            "label": label,
            "reverse_label": reverse,
            "source_type_key": "Widget",
            "target_type_key": "Widget",
            "cardinality": "n:m",
            "attributes_schema": [],
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
            "source_visible": True,
            "source_mandatory": False,
            "target_visible": True,
            "target_mandatory": False,
        }

    relation_types = [
        _rel_type("widget_uses", "uses", "is used by"),
        _rel_type("widget_owns", "owns", "is owned by"),
    ]

    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, card_types),
            schema.SHEET_RELATION_TYPES: (
                exp.RELATION_TYPE_COLUMNS,
                exp.RELATION_TYPE_JSON,
                relation_types,
            ),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert result.total_conflict == 0, result.as_dict()

    stored = set(
        (
            await db.execute(
                select(RelationType.key).where(
                    RelationType.source_type_key == "Widget",
                    RelationType.target_type_key == "Widget",
                )
            )
        )
        .scalars()
        .all()
    )
    assert {"widget_uses", "widget_owns"} <= stored


async def test_card_type_role_permissions_roundtrip(db):
    """Per-card-type RBAC overrides must survive export → import.

    They are part of the metamodel, so cloning an instance has to carry them —
    otherwise the target comes up with the restriction silently lifted.
    """
    await create_role(db, key="admin", permissions={"*": True})
    user = await create_user(db, email="rp@test.com", role="admin")
    await create_role(db, key="member", label="Member", permissions={"inventory.create": True})
    ct = await create_card_type(db, key="Application", label="Application")
    ct.role_permissions = {"member": {"inventory.create": False}}
    await db.flush()

    raw = await build_bundle(db)

    # Wipe the map, then re-import: the bundle must put it back.
    ct.role_permissions = {}
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (
        await db.execute(select(CardType).where(CardType.key == "Application"))
    ).scalar_one()
    assert restored.role_permissions == {"member": {"inventory.create": False}}


async def test_card_type_required_builtins_roundtrip(db):
    """The mandatory built-in attributes (#1527) live under the reserved
    ``section_config.__required`` key and must survive export → import, next
    to the layout keys around them."""
    user = await create_user(db, email="rb@test.com", role="admin")
    ct = await create_card_type(db, key="Application", label="Application")
    config = {
        "__required": ["description", "subtype"],
        "__dataQuality": {"stakeholders": 0},
        "lifecycle": {"hidden": True},
    }
    ct.section_config = config
    await db.flush()

    raw = await build_bundle(db)

    ct.section_config = {}
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (
        await db.execute(select(CardType).where(CardType.key == "Application"))
    ).scalar_one()
    assert restored.section_config == config


async def test_a_stakeholder_roles_required_flag_roundtrips(db):
    """A required stakeholder role (#1527) stays required after export →
    import, an unrequired one stays unrequired, and an older bundle without
    the column leaves the stored flag alone."""
    from app.models.stakeholder_role_definition import StakeholderRoleDefinition
    from tests.conftest import create_stakeholder_role_def

    user = await create_user(db, email="rr@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    await create_stakeholder_role_def(db, key="sponsor", label="Sponsor", required=True)
    await create_stakeholder_role_def(db, key="owner", label="Owner")

    raw = await build_bundle(db)

    async def flags() -> dict[str, bool]:
        rows = await db.execute(
            select(StakeholderRoleDefinition.key, StakeholderRoleDefinition.required).where(
                StakeholderRoleDefinition.card_type_key == "Application"
            )
        )
        return dict(rows.all())

    for srd in (await db.execute(select(StakeholderRoleDefinition))).scalars().all():
        srd.required = srd.key == "owner"
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert await flags() == {"sponsor": True, "owner": False}

    # A bundle from before the column: nothing to say about it.
    bundle = parse_bundle(raw)
    for row in bundle.rows("StakeholderRoles"):
        row.pop("required", None)
    for srd in (await db.execute(select(StakeholderRoleDefinition))).scalars().all():
        srd.required = srd.key == "owner"
    await db.flush()
    result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()
    assert await flags() == {"sponsor": False, "owner": True}


async def test_hierarchy_link_labels_roundtrip(db):
    """The vocabulary AND each card's chosen label must survive a clone (#1100).

    Both live in **bespoke** sections, which the generic introspection engine
    does not cover — the column lists in `exporter.py` are the whole
    obligation, and nothing in CI catches an omission but this test.
    """
    user = await create_user(db, email="hl@test.com", role="admin")
    vocab = [{"key": "commercial", "label": "Commercial", "color": "#2889ff"}]
    ct = await create_card_type(db, key="Organization", label="Organization", has_hierarchy=True)
    ct.hierarchy_labels = vocab
    parent = await create_card(db, card_type="Organization", name="Company A")
    await db.flush()
    child = await create_card(
        db,
        card_type="Organization",
        name="Company B",
        parent_id=parent.id,
        parent_label="commercial",
    )
    await db.flush()

    raw = await build_bundle(db)

    # Wipe both, then re-import: the bundle must put them back. The card is
    # DELETED rather than blanked — the cards section is create-only (it skips
    # a row it can already resolve), so a surviving row would be skipped and
    # the assertion would prove nothing about what the bundle carried.
    ct.hierarchy_labels = []
    await db.execute(delete(Card).where(Card.id == child.id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored_type = (
        await db.execute(select(CardType).where(CardType.key == "Organization"))
    ).scalar_one()
    assert restored_type.hierarchy_labels == vocab

    restored_child = (await db.execute(select(Card).where(Card.name == "Company B"))).scalar_one()
    assert restored_child.parent_label == "commercial"


async def test_card_type_bundle_without_the_column_keeps_the_default(db):
    """A bundle written before the column existed must not blank it.

    `role_permissions` is NOT NULL, so an older export (which carries no such
    column) has to leave the target's value alone rather than write NULL.
    """
    user = await create_user(db, email="old@test.com", role="admin")
    legacy_columns = tuple(c for c in exp.CARD_TYPE_COLUMNS if c != "role_permissions")
    card_types = [
        {c: None for c in legacy_columns}
        | {
            "key": "Widget",
            "label": "Widget",
            "icon": "widgets",
            "color": "#123456",
            "has_hierarchy": False,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
        }
    ]
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                legacy_columns,
                exp.CARD_TYPE_JSON,
                card_types,
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    created = (await db.execute(select(CardType).where(CardType.key == "Widget"))).scalar_one()
    assert created.role_permissions == {}


async def test_process_message_flows_roundtrip(db):
    """A message flow keeps its own id on import; the process and Interface
    card FKs are re-resolved by card ref."""
    from app.models.process_message_flow import ProcessMessageFlow

    user = await create_user(db, email="bpm-flows@test.com", role="admin")
    await create_card_type(db, key="BusinessProcess", label="Business Process")
    await create_card_type(db, key="Interface", label="Interface")
    process = await create_card(db, card_type="BusinessProcess", name="O2C", user_id=user.id)
    iface = await create_card(db, card_type="Interface", name="Order API", user_id=user.id)

    flow = ProcessMessageFlow(
        process_id=process.id,
        bpmn_element_id="MessageFlow_1",
        name="Order",
        source_ref="Task_Send",
        target_ref="Participant_Supplier",
        source_name="Send order",
        target_name="Supplier",
        sequence_order=0,
        interface_id=iface.id,
    )
    db.add(flow)
    await db.flush()
    flow_id = flow.id

    raw = await build_bundle(db)

    await db.execute(delete(ProcessMessageFlow).where(ProcessMessageFlow.id == flow_id))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (
        await db.execute(select(ProcessMessageFlow).where(ProcessMessageFlow.id == flow_id))
    ).scalar_one()
    assert restored.process_id == process.id
    assert restored.interface_id == iface.id
    assert restored.target_name == "Supplier"


async def test_a_file_attachment_transfers_when_the_bundle_is_read_from_disk(db, tmp_path):
    """The lazy asset store has to work through the real entity engine.

    An import parses the bundle from its path and reads each asset only when
    the applier reaches its row, so this is the path a real import takes —
    ``parse_bundle(bytes)`` would not prove it.
    """
    from app.models.file_attachment import FileAttachment

    user = await create_user(db, email="lazy@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    card = await create_card(db, card_type="Application", name="Payroll", user_id=user.id)

    blob = b"%PDF-1.7\n" + b"contract bytes" * 500
    db.add(
        FileAttachment(
            card_id=card.id,
            name="contract.pdf",
            mime_type="application/pdf",
            size=len(blob),
            data=blob,
            created_by=user.id,
        )
    )
    await db.flush()

    raw = await build_bundle(db)

    # Wipe the attachment so the import has something to create.
    await db.execute(delete(FileAttachment))
    await db.flush()
    assert (await db.execute(select(FileAttachment))).scalars().all() == []

    path = tmp_path / "workspace.zip"
    path.write_bytes(raw)
    with parse_bundle(path) as bundle:
        assert isinstance(bundle.assets, bundle_io.ZipAssetStore)
        result = await apply_bundle(db, bundle, user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(FileAttachment))).scalars().all()
    assert len(restored) == 1
    assert restored[0].name == "contract.pdf"
    assert restored[0].data == blob  # byte-identical through the lazy store


async def test_import_stores_a_backwards_relation_in_its_type_direction(db):
    """A bundle exported from an instance that still held a relation stored the
    other way round (#1140) lands in the relation type's direction, with its
    attributes unchanged — and a correct row for the same pair is not doubled."""
    user = await create_user(db, email="importer@test.com", role="admin")

    def _card_type(key: str) -> dict:
        return {c: None for c in exp.CARD_TYPE_COLUMNS} | {
            "key": key,
            "label": key,
            "icon": "widgets",
            "color": "#123456",
            "has_hierarchy": False,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
        }

    def _card(card_type: str, name: str) -> dict:
        return {
            "type": card_type,
            "name": name,
            "parent_path": "",
            "subtype": None,
            "description": None,
            "external_id": f"ext-{name}",
            "alias": None,
            "approval_status": "DRAFT",
            "status": "ACTIVE",
            "lifecycle": {},
            "attributes": {},
        }

    def _relation(src: tuple[str, str], tgt: tuple[str, str]) -> dict:
        return {
            "type": "gadget_feeds_port",
            "source_type": src[0],
            "source_ref": src[1],
            "target_type": tgt[0],
            "target_ref": tgt[1],
            "description": None,
            "attributes": {"flowDirection": "forward"},
        }

    relation_types = [
        {c: None for c in exp.RELATION_TYPE_COLUMNS}
        | {
            "key": "gadget_feeds_port",
            "label": "feeds",
            "reverse_label": "is fed by",
            "source_type_key": "Gadget",
            "target_type_key": "Port",
            "cardinality": "n:m",
            "attributes_schema": [],
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
            "source_visible": True,
            "source_mandatory": False,
            "target_visible": True,
            "target_mandatory": False,
        }
    ]
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                exp.CARD_TYPE_COLUMNS,
                exp.CARD_TYPE_JSON,
                [_card_type("Gadget"), _card_type("Port")],
            ),
            schema.SHEET_RELATION_TYPES: (
                exp.RELATION_TYPE_COLUMNS,
                exp.RELATION_TYPE_JSON,
                relation_types,
            ),
            schema.SHEET_CARDS: (
                exp.CARD_COLUMNS,
                exp.CARD_JSON,
                [_card("Gadget", "G1"), _card("Port", "P1")],
            ),
            schema.SHEET_RELATIONS: (
                exp.RELATION_COLUMNS,
                exp.RELATION_JSON,
                # Backwards first, then the same relation the right way round.
                [
                    _relation(("Port", "P1"), ("Gadget", "G1")),
                    _relation(("Gadget", "G1"), ("Port", "P1")),
                ],
            ),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    gadget = (await db.execute(select(Card).where(Card.name == "G1"))).scalar_one()
    port = (await db.execute(select(Card).where(Card.name == "P1"))).scalar_one()
    rels = (
        (await db.execute(select(Relation).where(Relation.type == "gadget_feeds_port")))
        .scalars()
        .all()
    )
    assert [(r.source_id, r.target_id) for r in rels] == [(gadget.id, port.id)]
    assert rels[0].attributes == {"flowDirection": "forward"}


async def test_card_reference_survives_export_and_reimport(db):
    """``reference`` was in ``CARD_COLUMNS`` and read by the applier, but the
    exporter never wrote it: a moved or restored card lost its human-readable
    id. Every card column now comes off the card."""
    user = await create_user(db, email="ref@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    await create_card(
        db,
        card_type="Application",
        name="Billing",
        user_id=user.id,
        attributes={"criticality": "high"},
    )
    card = (await db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
    card.reference = "APP-0042"
    card.alias = "BIL"
    card.external_id = "ext-7"
    # The channel that created it (migration 157) travels too: the applier
    # builds the row from explicit kwargs, so the column constant alone would
    # export it and drop it on import.
    card.created_via = "mcp"
    await db.flush()

    raw = await build_bundle(db)
    row = next(r for r in parse_bundle(raw).rows(schema.SHEET_CARDS) if r["name"] == "Billing")
    assert (row["reference"], row["alias"], row["external_id"]) == ("APP-0042", "BIL", "ext-7")
    assert row["created_via"] == "mcp"

    await db.execute(delete(Card).where(Card.name == "Billing"))
    await db.flush()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    restored = (await db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
    assert (restored.reference, restored.alias, restored.external_id) == (
        "APP-0042",
        "BIL",
        "ext-7",
    )
    # ``created_via`` is the exported channel; ``updated_via`` is not exported
    # and is stamped by the import itself — outside any request, ``system``.
    assert (restored.created_via, restored.updated_via) == ("mcp", "system")


async def _billing_bundle_then_a_clash(db, reference_config):
    """A bundle holding Billing as ``APP-0042``, imported after another card has
    taken that reference: what the applier does with the clash depends on the
    type's reference config."""
    user = await create_user(db, email="clash@test.com", role="admin")
    ct = await create_card_type(db, key="Application", label="Application")
    ct.reference_config = reference_config
    await create_card(db, card_type="Application", name="Billing", user_id=user.id)
    billing = (await db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
    billing.reference = "APP-0042"
    await db.flush()
    raw = await build_bundle(db)

    await db.execute(delete(Card).where(Card.name == "Billing"))
    await create_card(db, card_type="Application", name="Other", user_id=user.id)
    other = (await db.execute(select(Card).where(Card.name == "Other"))).scalar_one()
    other.reference = "APP-0042"
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    restored = (await db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
    await db.refresh(other)
    assert other.reference == "APP-0042"
    return restored


async def test_a_taken_reference_is_renumbered_from_the_type_series(db):
    """Importing ``APP-0042`` where another card already holds it: an ``auto``
    type gives the imported card the next number of its series, and the card
    that held the reference keeps it."""
    restored = await _billing_bundle_then_a_clash(
        db, {"mode": "auto", "prefix": "APP-", "start": 1, "padding": 4}
    )
    assert restored.reference == "APP-0043"


async def test_a_taken_reference_is_dropped_when_the_type_numbers_nothing(db):
    """The same clash on a type whose references are off: the imported card
    lands without one rather than failing the import."""
    restored = await _billing_bundle_then_a_clash(db, {"mode": "off"})
    assert restored.reference is None


async def test_card_tags_and_relations_carry_full_card_paths(db):
    """The CardTags and Relations rows name each card by its full path, and
    an import into a landscape that lost them puts both back on the right
    cards. Re-importing into the same instance skips every row, so only a
    removal in between proves the refs resolve."""
    from app.models.tag import CardTag, Tag, TagGroup
    from tests.conftest import create_relation_type

    user = await create_user(db, email="paths@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application", has_hierarchy=True)
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(db, key="app_to_itc")
    parent = await create_card(db, card_type="Application", name="Sales/EMEA", user_id=user.id)
    child = await create_card(
        db, card_type="Application", name="CRM", parent_id=parent.id, user_id=user.id
    )
    # Another card with the same name elsewhere: only the path tells them apart.
    await create_card(db, card_type="Application", name="CRM", user_id=user.id)
    db_card = await create_card(db, card_type="ITComponent", name="Postgres", user_id=user.id)
    group = TagGroup(name="Scope")
    db.add(group)
    await db.flush()
    tag = Tag(tag_group_id=group.id, name="In scope")
    db.add(tag)
    await db.flush()
    db.add(CardTag(card_id=child.id, tag_id=tag.id))
    db.add(Relation(type="app_to_itc", source_id=child.id, target_id=db_card.id, attributes={}))
    await db.flush()

    raw = await build_bundle(db)
    bundle = parse_bundle(raw)
    (tag_row,) = bundle.rows(schema.SHEET_CARD_TAGS)
    assert (tag_row["card_type"], tag_row["card_ref"]) == ("Application", "Sales\\/EMEA / CRM")
    assert (tag_row["group_name"], tag_row["tag_name"]) == ("Scope", "In scope")
    (rel_row,) = bundle.rows(schema.SHEET_RELATIONS)
    assert (rel_row["source_type"], rel_row["source_ref"]) == ("Application", "Sales\\/EMEA / CRM")
    assert (rel_row["target_type"], rel_row["target_ref"]) == ("ITComponent", "Postgres")

    await db.execute(delete(CardTag))
    await db.execute(delete(Relation))
    await db.flush()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    tagged = (await db.execute(select(CardTag.card_id))).scalars().all()
    assert tagged == [child.id]
    (rel,) = (await db.execute(select(Relation))).scalars().all()
    assert (rel.source_id, rel.target_id) == (child.id, db_card.id)


async def test_card_type_categories_roundtrip(db):
    """A custom category and a built-in type moved into it survive an export
    → delete → import round trip; a re-import of the same bundle is all-skip."""
    from app.models.card_type_category import CardTypeCategory
    from app.services.card_type_categories import seed_default_categories

    user = await create_user(db, email="cat-ws@test.com", role="admin")
    await seed_default_categories(db)
    db.add(
        CardTypeCategory(
            key="Security",
            label="Security Layer",
            color="#123456",
            sort_order=7,
            built_in=False,
            translations={"fr": "Sécurité"},
        )
    )
    await create_card_type(db, key="Application", built_in=True, category="Security")
    await db.flush()

    raw = await build_bundle(db)
    bundle = parse_bundle(raw)
    assert bundle.rows(schema.SHEET_CARD_TYPE_CATEGORIES)

    await db.execute(delete(CardTypeCategory).where(CardTypeCategory.built_in.is_(False)))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    rows = {c.key: c for c in (await db.execute(select(CardTypeCategory))).scalars().all()}
    restored = rows["Security"]
    assert (restored.label, restored.color, restored.sort_order) == ("Security Layer", "#123456", 7)
    assert restored.translations == {"fr": "Sécurité"}
    assert restored.built_in is False
    app = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
    assert app.category == "Security"

    again = await apply_bundle(db, parse_bundle(raw), user)
    section = next(s for s in again.sections if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    assert (section.created, section.updated) == (0, 0)
    assert section.skipped == 5
    assert section.skip_reasons == {"identical": 5}


async def test_dashboards_roundtrip(db):
    """Dashboards travel as config: a custom one deleted on the target comes
    back whole — roles, JSON widgets, hidden flag — a built-in one an admin
    edited is restored to the bundle's layout, and a re-import is all-skip."""
    from app.models.dashboard import Dashboard
    from app.services.dashboard_service import seed_dashboards

    user = await create_user(db, email="dash-ws@test.com", role="admin")
    await seed_dashboards(db)
    widgets = [
        {
            "id": "kpi-apps",
            "type": "kpi",
            "title": "Apps",
            "config": {"query": {"card_type": "Application"}, "good_direction": "up"},
            "layout": {"x": 0, "y": 0, "w": 3, "h": 2},
        }
    ]
    db.add(
        Dashboard(
            key="sales-a1b2c3",
            name="Sales",
            description="Pipeline",
            icon="trending_up",
            is_hidden=True,
            sort_order=4,
            allowed_roles=["viewer", "member"],
            widgets=widgets,
            translations={},
        )
    )
    await db.flush()
    overview = (await db.execute(select(Dashboard).where(Dashboard.key == "overview"))).scalar_one()
    seeded_overview = list(overview.widgets)

    raw = await build_bundle(db)
    assert {r["key"] for r in parse_bundle(raw).rows(schema.SHEET_DASHBOARDS)} == {
        "overview",
        "workspace",
        "admin",
        "sales-a1b2c3",
    }

    await db.execute(delete(Dashboard).where(Dashboard.key == "sales-a1b2c3"))
    overview.widgets = []
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    section = next(s for s in result.sections if s.sheet == schema.SHEET_DASHBOARDS)
    assert (section.created, section.updated) == (1, 1)
    rows = {d.key: d for d in (await db.execute(select(Dashboard))).scalars().all()}
    sales = rows["sales-a1b2c3"]
    assert (sales.name, sales.description, sales.icon) == ("Sales", "Pipeline", "trending_up")
    assert (sales.is_hidden, sales.sort_order, sales.built_in) == (True, 4, False)
    assert sales.allowed_roles == ["viewer", "member"]
    assert sales.widgets == widgets
    await db.refresh(rows["overview"])
    assert rows["overview"].widgets == seeded_overview
    assert rows["overview"].built_in is True

    again = await apply_bundle(db, parse_bundle(raw), user)
    section = next(s for s in again.sections if s.sheet == schema.SHEET_DASHBOARDS)
    assert (section.created, section.updated) == (0, 0)
    assert section.skip_reasons == {"identical": 4}


async def test_card_type_bundle_without_categories_sheet_adopts_the_category(db):
    """A bundle exported before the registry carries no CardTypeCategories
    sheet; the category its card types name is adopted as a custom row."""
    from app.models.card_type_category import CardTypeCategory

    user = await create_user(db, email="old-cat@test.com", role="admin")
    card_types = [
        {c: None for c in exp.CARD_TYPE_COLUMNS}
        | {
            "key": "Widget",
            "label": "Widget",
            "icon": "widgets",
            "color": "#123456",
            "category": "Legacy Layer",
            "has_hierarchy": False,
            "has_successors": False,
            "subtypes": [],
            "fields_schema": [],
            "stakeholder_roles": [],
            "section_config": {},
            "built_in": False,
            "is_hidden": False,
            "sort_order": 0,
            "translations": {},
            "reference_config": {},
            "role_permissions": {},
        }
    ]
    raw = _make_bundle(
        {schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, card_types)}
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    adopted = (
        await db.execute(select(CardTypeCategory).where(CardTypeCategory.key == "Legacy Layer"))
    ).scalar_one()
    assert adopted.label == "Legacy Layer"
    assert adopted.built_in is False
    assert adopted.color == "#999999"


async def test_a_bundle_cannot_repaint_a_built_in_category(db):
    """The four default layers' label, colour and translations are locked on
    every instance: a bundle carrying a recoloured, renamed default leaves them
    alone (``built_in_locked`` when nothing else moved), but a new place in
    the layer order is applied and counted as an update. A bundle row claiming
    ``built_in`` for a new key lands as a custom row."""
    from app.models.card_type_category import CardTypeCategory
    from app.services.card_type_categories import seed_default_categories

    user = await create_user(db, email="lock-cat@test.com", role="admin")
    await seed_default_categories(db)
    await db.flush()
    sec = next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    rows = [
        # Locked columns only — its sort_order (2) is the target's.
        {
            "key": "Application & Data",
            "label": "Apps",
            "color": "#000000",
            "sort_order": 2,
            "built_in": False,
            "translations": {"fr": "Applis"},
        },
        # A locked repaint plus a move: only the move lands.
        {
            "key": "Technical Architecture",
            "label": "Tech",
            "color": "#222222",
            "sort_order": 9,
            "built_in": False,
            "translations": {},
        },
        {
            "key": "Smuggled",
            "label": "Smuggled",
            "color": "#111111",
            "sort_order": 8,
            "built_in": True,
            "translations": {},
        },
    ]
    raw = _make_bundle({schema.SHEET_CARD_TYPE_CATEGORIES: (sec.columns, sec.json_columns, rows)})
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    section = next(s for s in result.sections if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    assert section.skip_reasons == {"built_in_locked": 1}
    assert (section.created, section.updated) == (1, 1)

    by_key = {c.key: c for c in (await db.execute(select(CardTypeCategory))).scalars().all()}
    app_data = by_key["Application & Data"]
    assert (app_data.label, app_data.color, app_data.sort_order, app_data.built_in) == (
        "Application & Data",
        "#0f7eb5",
        2,
        True,
    )
    assert app_data.translations["fr"] == "Application et données"
    tech = by_key["Technical Architecture"]
    assert (tech.label, tech.sort_order, tech.built_in) == ("Technical Architecture", 9, True)
    assert tech.color != "#222222"
    assert by_key["Smuggled"].built_in is False
    assert by_key["Smuggled"].sort_order == 8


async def test_a_custom_layer_between_two_defaults_survives_import(db):
    """An admin who placed a custom layer between two defaults gets that order
    back on a target whose defaults are still in seed order — the built-ins'
    ``sort_order`` is transferred even though their other columns are locked."""
    from app.models.card_type_category import CardTypeCategory
    from app.services.card_type_categories import seed_default_categories

    user = await create_user(db, email="order-cat@test.com", role="admin")
    await seed_default_categories(db)
    await db.flush()
    by_key = {c.key: c for c in (await db.execute(select(CardTypeCategory))).scalars().all()}
    db.add(
        CardTypeCategory(
            key="Security",
            label="Security",
            color="#123456",
            sort_order=2,
            built_in=False,
            translations={},
        )
    )
    by_key["Application & Data"].sort_order = 3
    by_key["Technical Architecture"].sort_order = 4
    await db.flush()
    wanted = [
        "Strategy & Transformation",
        "Business Architecture",
        "Security",
        "Application & Data",
        "Technical Architecture",
    ]

    raw = await build_bundle(db)

    # The target: the custom layer gone, the defaults back in seed order.
    await db.execute(delete(CardTypeCategory).where(CardTypeCategory.built_in.is_(False)))
    for index, key in enumerate(wanted[:2] + wanted[3:]):
        by_key[key].sort_order = index
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    section = next(s for s in result.sections if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    assert (section.created, section.updated) == (1, 2)
    assert "built_in_locked" not in section.skip_reasons
    ordered = (
        (await db.execute(select(CardTypeCategory.key).order_by(CardTypeCategory.sort_order)))
        .scalars()
        .all()
    )
    assert ordered == wanted

    again = await apply_bundle(db, parse_bundle(raw), user)
    section = next(s for s in again.sections if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    assert (section.created, section.updated) == (0, 0)
    assert section.skip_reasons == {"identical": 5}


# ── The category applier, row by row ────────────────────────────────────────
#
# ``_apply_card_type_categories`` is a bespoke applier (it runs before the card
# types and keeps a built-in row's lock), so every branch of it answers to the
# applier module's own mutation floor: an unusable row, a row carrying only its
# key, a key named twice, a cleared translations cell, and a bundle claiming
# ``built_in`` on a custom row the target already has.


def _category_bundle(columns: tuple[str, ...], rows: list[dict]) -> bytes:
    sec = next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    return _make_bundle({schema.SHEET_CARD_TYPE_CATEGORIES: (columns, sec.json_columns, rows)})


def _category_section(result):
    return next(s for s in result.sections if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)


async def _categories_by_key(db):
    from app.models.card_type_category import CardTypeCategory

    return {c.key: c for c in (await db.execute(select(CardTypeCategory))).scalars().all()}


async def test_category_rows_without_a_key_fail_without_stopping_the_sheet(db):
    """A row with no key (an empty cell or whitespace) is counted ``failed``,
    one per row, and the rows after it are still applied."""
    user = await create_user(db, email="cat-nokey@test.com", role="admin")
    columns = ("key", "label", "color", "sort_order")
    rows = [
        {"key": None, "label": "Nameless", "color": "#123456", "sort_order": 1},
        {"key": "   ", "label": "Blank", "color": "#123456", "sort_order": 2},
        {"key": "Security", "label": "Security", "color": "#abcdef", "sort_order": 3},
    ]
    result = await apply_bundle(db, parse_bundle(_category_bundle(columns, rows)), user)
    section = _category_section(result)
    assert (section.failed, section.created, section.updated) == (2, 1, 0)
    by_key = await _categories_by_key(db)
    assert "Security" in by_key
    assert not any(k.strip() == "" for k in by_key)


async def test_a_category_row_carrying_only_its_key_takes_the_defaults(db):
    """A hand-authored pack may list the key alone: the label is the key, the
    colour the registry's default, the place in the order the next free one,
    the translations empty, and the row is custom."""
    from app.services.card_type_categories import DEFAULT_COLOR, next_sort_order

    user = await create_user(db, email="cat-keyonly@test.com", role="admin")
    await seed_default_categories_for_test(db)
    expected_order = await next_sort_order(db)
    assert expected_order > 0
    result = await apply_bundle(
        db, parse_bundle(_category_bundle(("key",), [{"key": "Security"}])), user
    )
    assert result.total_failed == 0, result.as_dict()
    assert _category_section(result).created == 1
    row = (await _categories_by_key(db))["Security"]
    assert (row.label, row.color, row.sort_order, row.built_in, row.translations) == (
        "Security",
        DEFAULT_COLOR,
        expected_order,
        False,
        {},
    )


async def test_a_category_key_named_twice_in_one_bundle_is_created_once_then_updated(db):
    """The second row for a key the sheet already created updates that row
    instead of inserting a duplicate, and two distinct new keys count as two
    creations."""
    user = await create_user(db, email="cat-twice@test.com", role="admin")
    columns = ("key", "label", "color", "sort_order", "built_in", "translations")
    rows = [
        {"key": "Security", "label": "Security", "color": "#111111", "sort_order": 50},
        {"key": "Security", "label": "Security", "color": "#222222", "sort_order": 50},
        {"key": "Operations", "label": "Operations", "color": "#333333", "sort_order": 51},
    ]
    result = await apply_bundle(db, parse_bundle(_category_bundle(columns, rows)), user)
    assert result.total_failed == 0, result.as_dict()
    section = _category_section(result)
    assert (section.created, section.updated) == (2, 1)
    by_key = await _categories_by_key(db)
    assert by_key["Security"].color == "#222222"
    assert set(by_key) >= {"Security", "Operations"}


async def test_an_empty_translations_cell_clears_a_custom_categorys_translations(db):
    """An export can blank a field: an empty ``translations`` cell on a custom
    row the target holds lands as an empty map, never as NULL."""
    from app.models.card_type_category import CardTypeCategory

    user = await create_user(db, email="cat-trans@test.com", role="admin")
    db.add(
        CardTypeCategory(
            key="Security",
            label="Security",
            color="#111111",
            sort_order=50,
            built_in=False,
            translations={"fr": "Sécurité"},
        )
    )
    await db.flush()
    columns = ("key", "label", "color", "sort_order", "translations")
    rows = [
        {"key": "Security", "label": "Security", "color": "#111111", "sort_order": 50},
    ]
    result = await apply_bundle(db, parse_bundle(_category_bundle(columns, rows)), user)
    assert result.total_failed == 0, result.as_dict()
    assert _category_section(result).updated == 1
    assert (await _categories_by_key(db))["Security"].translations == {}


async def test_a_bundle_cannot_promote_a_custom_category_to_built_in(db):
    """``built_in`` is the target's verdict: a bundle claiming it on a custom
    row the target already has changes nothing (the row is identical), and the
    rows after it are still applied."""
    from app.models.card_type_category import CardTypeCategory

    user = await create_user(db, email="cat-promote@test.com", role="admin")
    db.add(
        CardTypeCategory(
            key="Security", label="Security", color="#111111", sort_order=50, built_in=False
        )
    )
    await db.flush()
    columns = ("key", "label", "color", "sort_order", "built_in", "translations")
    rows = [
        {
            "key": "Security",
            "label": "Security",
            "color": "#111111",
            "sort_order": 50,
            "built_in": True,
            "translations": {},
        },
        {
            "key": "Operations",
            "label": "Operations",
            "color": "#333333",
            "sort_order": 51,
            "built_in": False,
            "translations": {},
        },
    ]
    result = await apply_bundle(db, parse_bundle(_category_bundle(columns, rows)), user)
    assert result.total_failed == 0, result.as_dict()
    section = _category_section(result)
    assert (section.created, section.updated) == (1, 0)
    assert section.skip_reasons == {"identical": 1}
    by_key = await _categories_by_key(db)
    assert by_key["Security"].built_in is False
    assert by_key["Operations"].built_in is False


async def seed_default_categories_for_test(db):
    from app.services.card_type_categories import seed_default_categories

    await seed_default_categories(db)
    await db.flush()


async def test_custom_eol_products_round_trip(db):
    """Custom EOL products and their cycles travel by natural key: a product
    by its slug, a cycle by (slug, cycle). ``eol`` / ``support`` keep their
    exact JSON value — a date string, ``true`` or ``false`` — and a version
    string like "1.10" is not read back as a number."""
    from app.models.eol_custom_cycle import EolCustomCycle
    from app.models.eol_custom_product import EolCustomProduct

    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="eol-ws@test.com", role="admin")
    db.add(
        EolCustomProduct(
            key="acme-erp",
            title="Acme ERP",
            description="In-house ERP",
            link="https://acme.example/erp",
            eol_category="server-app",
            release_policy_note="Two years per release.",
            created_by=user.id,
        )
    )
    await db.flush()
    db.add_all(
        [
            EolCustomCycle(
                product_key="acme-erp",
                cycle="1.10",
                release_date="2020-01-01",
                support=True,
                eol="2024-06-30",
                latest="1.10.4",
            ),
            EolCustomCycle(product_key="acme-erp", cycle="2", eol=False, support=None),
        ]
    )
    await db.flush()

    raw = await build_bundle(db)
    cycle_rows = parse_bundle(raw).rows(schema.SHEET_EOL_CUSTOM_CYCLES)
    assert {r["cycle"] for r in cycle_rows} == {"1.10", "2"}

    await db.execute(delete(EolCustomCycle))
    await db.execute(delete(EolCustomProduct))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    product = (await db.execute(select(EolCustomProduct))).scalar_one()
    assert (product.key, product.title, product.link) == (
        "acme-erp",
        "Acme ERP",
        "https://acme.example/erp",
    )
    assert (product.eol_category, product.release_policy_note) == (
        "server-app",
        "Two years per release.",
    )
    cycles = {c.cycle: c for c in (await db.execute(select(EolCustomCycle))).scalars().all()}
    assert set(cycles) == {"1.10", "2"}
    old = cycles["1.10"]
    assert (old.release_date, old.support, old.eol, old.latest) == (
        "2020-01-01",
        True,
        "2024-06-30",
        "1.10.4",
    )
    assert (cycles["2"].eol, cycles["2"].support) == (False, None)

    again = await apply_bundle(db, parse_bundle(raw), user)
    for sheet in (schema.SHEET_EOL_CUSTOM_PRODUCTS, schema.SHEET_EOL_CUSTOM_CYCLES):
        section = next(s for s in again.sections if s.sheet == sheet)
        assert (section.created, section.updated) == (0, 0), sheet


async def test_principles_roundtrip_and_are_numbered_by_the_target(db):
    """Principles travel by title; each instance numbers its own (``P-NNN``).

    The source's reference is not carried (it could collide with a number the
    target already uses), so a re-created principle takes the target's next
    reference and a matched one keeps the reference it already had.
    """
    from app.models.ea_principle import EAPrinciple

    user = await create_user(db, email="pr-ws@test.com", role="admin")
    db.add_all(
        [
            EAPrinciple(title="Reuse first", reference_number="P-001", sort_order=10),
            EAPrinciple(
                title="Cloud first",
                reference_number="P-002",
                sort_order=20,
                rationale="Elastic",
            ),
        ]
    )
    await db.flush()

    raw = await build_bundle(db)
    principles_sheet = parse_bundle(raw).rows(schema.SHEET_PRINCIPLES)
    assert all("reference_number" not in row for row in principles_sheet)

    # "Reuse first" stays (matched by title); "Cloud first" is re-created after
    # a target-side principle took the next number.
    await db.execute(delete(EAPrinciple).where(EAPrinciple.title == "Cloud first"))
    db.add(EAPrinciple(title="Target only", reference_number="P-007", sort_order=5))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    rows = {p.title: p for p in (await db.execute(select(EAPrinciple))).scalars().all()}
    assert rows["Reuse first"].reference_number == "P-001"
    assert rows["Target only"].reference_number == "P-007"
    assert rows["Cloud first"].reference_number == "P-008"
    assert rows["Cloud first"].rationale == "Elastic"


async def _seed_decision_register(db):
    """Two decisions: ADR-902 replaces ADR-901 (with a note), names a user and a
    free-text person, and shares one file's bytes with ADR-901."""
    from datetime import date, datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.architecture_decision_file import (
        ArchitectureDecisionFile,
        ArchitectureDecisionFileContent,
    )
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.models.architecture_decision_person import ArchitectureDecisionPerson

    admin = await create_user(db, email="adr-admin@test.com", role="admin")
    maker = await create_user(db, email="adr-maker@test.com", role="admin")
    old = ArchitectureDecision(
        reference_number="ADR-901", title="Use one broker", status="signed", created_by=admin.id
    )
    new = ArchitectureDecision(
        reference_number="ADR-902",
        title="Use two brokers",
        status="signed",
        created_by=admin.id,
        decided_on=date(2026, 3, 2),
        effective_from=date(2026, 4, 1),
        valid_until=date(2027, 3, 31),
        change_summary="Split the broker",
        recorded_by=maker.id,
        recorded_at=datetime(2026, 3, 3, 9, 30, tzinfo=timezone.utc),
    )
    blob = b"%PDF-1.7\n" + b"minutes" * 300
    content = ArchitectureDecisionFileContent(size=len(blob), data=blob)
    db.add_all([old, new, content])
    await db.flush()
    db.add_all(
        [
            ArchitectureDecisionLink(
                source_id=new.id, target_id=old.id, kind="replaces", note="§3 only"
            ),
            ArchitectureDecisionPerson(
                architecture_decision_id=new.id,
                part="decision_maker",
                user_id=maker.id,
                name="Uma Maker",
                position=0,
            ),
            ArchitectureDecisionPerson(
                architecture_decision_id=new.id,
                part="participant",
                user_id=None,
                name="External Auditor",
                position=1,
            ),
            ArchitectureDecisionFile(
                architecture_decision_id=old.id,
                content_id=content.id,
                name="minutes.pdf",
                mime_type="application/pdf",
                size=len(blob),
            ),
            ArchitectureDecisionFile(
                architecture_decision_id=new.id,
                content_id=content.id,
                name="minutes (copy).pdf",
                mime_type="application/pdf",
                size=len(blob),
                created_by=maker.id,
            ),
        ]
    )
    await db.flush()
    return admin, maker, old, new, content, blob


ADR_SHEETS = ("Adrs", "AdrLinks", "AdrPeople", "AdrFileContents", "AdrFiles")


def _adr_counts(result) -> dict[str, tuple[int, int, int, int]]:
    by_sheet = {s.sheet: s for s in result.sections}
    return {
        sheet: (
            by_sheet[sheet].created,
            by_sheet[sheet].skipped,
            by_sheet[sheet].conflict,
            by_sheet[sheet].failed,
        )
        for sheet in ADR_SHEETS
    }


async def test_decision_register_roundtrips_and_reimports_as_all_skip(db, tmp_path):
    """Links (with their note), people (a user and a free-text name), dates,
    the recorder and a file whose bytes two decisions share survive export →
    delete → re-import from disk; importing the same bundle again changes
    nothing."""
    from datetime import date, datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.architecture_decision_file import (
        ArchitectureDecisionFile,
        ArchitectureDecisionFileContent,
    )
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.models.architecture_decision_person import ArchitectureDecisionPerson

    admin, maker, old, new, content, blob = await _seed_decision_register(db)
    old_id, new_id, content_id = old.id, new.id, content.id

    raw = await build_bundle(db)
    # One asset for the shared bytes, not one per file row.
    _, _, assets = bundle_io.unpack(raw)
    assert sorted(p for p in assets if p.startswith("AdrFileContents/")) == [
        f"AdrFileContents/{content_id}__data.bin"
    ]
    assert assets[f"AdrFileContents/{content_id}__data.bin"] == blob
    # User FKs travel as e-mail addresses, never as this instance's user ids.
    exported = {r["reference_number"]: r for r in parse_bundle(raw).rows("Adrs")}
    assert "recorded_by" not in exported["ADR-902"]
    assert exported["ADR-902"]["recorded_by__email"] == "adr-maker@test.com"
    assert exported["ADR-901"].get("recorded_by__email") is None
    people_rows = parse_bundle(raw).rows("AdrPeople")
    assert sorted((r["name"], r.get("user_id__email")) for r in people_rows) == [
        ("External Auditor", None),
        ("Uma Maker", "adr-maker@test.com"),
    ]
    assert all("user_id" not in r for r in people_rows)

    # Same instance: every row already exists, so it is all-skip.
    same = await apply_bundle(db, parse_bundle(raw), admin)
    assert same.total_failed == 0, same.as_dict()
    assert _adr_counts(same) == {
        "Adrs": (0, 2, 0, 0),
        "AdrLinks": (0, 1, 0, 0),
        "AdrPeople": (0, 2, 0, 0),
        "AdrFileContents": (0, 1, 0, 0),
        "AdrFiles": (0, 2, 0, 0),
    }

    # Wipe the register; the decisions cascade to links, people and files,
    # and the content goes once nothing points at it.
    await db.execute(delete(ArchitectureDecision))
    await db.execute(delete(ArchitectureDecisionFileContent))
    await db.flush()
    db.expunge_all()

    path = tmp_path / "workspace.zip"
    path.write_bytes(raw)
    with parse_bundle(path) as bundle:
        result = await apply_bundle(db, bundle, admin)
    assert result.total_failed == 0, result.as_dict()
    assert _adr_counts(result) == {
        "Adrs": (2, 0, 0, 0),
        "AdrLinks": (1, 0, 0, 0),
        "AdrPeople": (2, 0, 0, 0),
        "AdrFileContents": (1, 0, 0, 0),
        "AdrFiles": (2, 0, 0, 0),
    }

    restored = (
        await db.execute(select(ArchitectureDecision).where(ArchitectureDecision.id == new_id))
    ).scalar_one()
    assert restored.reference_number == "ADR-902"
    assert restored.decided_on == date(2026, 3, 2)
    assert restored.effective_from == date(2026, 4, 1)
    assert restored.valid_until == date(2027, 3, 31)
    assert restored.change_summary == "Split the broker"
    assert restored.recorded_by == maker.id  # remapped by email
    assert restored.recorded_at == datetime(2026, 3, 3, 9, 30, tzinfo=timezone.utc)
    assert restored.created_by == admin.id

    links = (await db.execute(select(ArchitectureDecisionLink))).scalars().all()
    assert [(lk.source_id, lk.target_id, lk.kind, lk.note) for lk in links] == [
        (new_id, old_id, "replaces", "§3 only")
    ]

    people = (
        (
            await db.execute(
                select(ArchitectureDecisionPerson).order_by(ArchitectureDecisionPerson.position)
            )
        )
        .scalars()
        .all()
    )
    assert [
        (p.architecture_decision_id, p.part, p.user_id, p.name, p.position) for p in people
    ] == [
        (new_id, "decision_maker", maker.id, "Uma Maker", 0),
        (new_id, "participant", None, "External Auditor", 1),
    ]

    contents = (
        await db.execute(
            select(
                ArchitectureDecisionFileContent.id,
                ArchitectureDecisionFileContent.size,
                ArchitectureDecisionFileContent.data,
            )
        )
    ).all()
    assert [(c.id, c.size, c.data) for c in contents] == [(content_id, len(blob), blob)]

    files = (
        (await db.execute(select(ArchitectureDecisionFile).order_by(ArchitectureDecisionFile.name)))
        .scalars()
        .all()
    )
    assert [
        (f.architecture_decision_id, f.content_id, f.name, f.mime_type, f.size, f.created_by)
        for f in files
    ] == [
        (new_id, content_id, "minutes (copy).pdf", "application/pdf", len(blob), maker.id),
        (old_id, content_id, "minutes.pdf", "application/pdf", len(blob), None),
    ]

    # And once more: the re-imported register is left exactly as it is.
    again = await apply_bundle(db, parse_bundle(raw), admin)
    assert again.total_failed == 0, again.as_dict()
    assert _adr_counts(again) == {
        "Adrs": (0, 2, 0, 0),
        "AdrLinks": (0, 1, 0, 0),
        "AdrPeople": (0, 2, 0, 0),
        "AdrFileContents": (0, 1, 0, 0),
        "AdrFiles": (0, 2, 0, 0),
    }


async def test_decision_diagram_links_roundtrip_and_reimport_as_all_skip(db):
    """A decision's diagram links travel as ``AdrDiagrams`` rows naming both
    ends by their preserved ids; after wiping decisions and diagrams the import
    restores them, and importing the same bundle again changes nothing."""
    from app.models.architecture_decision import ArchitectureDecision
    from app.models.architecture_decision_diagram import ArchitectureDecisionDiagram
    from app.models.diagram import Diagram
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    sheets = [s.sheet for s in ENTITY_SECTIONS]
    assert sheets.index("Diagrams") < sheets.index("Adrs") < sheets.index("AdrDiagrams")
    assert sheets.index("AdrDiagrams") == sheets.index("AdrFiles") + 1

    admin = await create_user(db, email="adr-dia@test.com", role="admin")
    one = Diagram(name="Context view", data={"xml": "<x/>"}, created_by=admin.id)
    two = Diagram(name="Deployment view", data={"xml": "<y/>"}, created_by=admin.id)
    first = ArchitectureDecision(reference_number="ADR-951", title="First", created_by=admin.id)
    second = ArchitectureDecision(reference_number="ADR-952", title="Second")
    db.add_all([one, two, first, second])
    await db.flush()
    db.add_all(
        [
            ArchitectureDecisionDiagram(architecture_decision_id=first.id, diagram_id=one.id),
            ArchitectureDecisionDiagram(architecture_decision_id=first.id, diagram_id=two.id),
            ArchitectureDecisionDiagram(architecture_decision_id=second.id, diagram_id=two.id),
        ]
    )
    await db.flush()
    expected = sorted(
        [(first.id, one.id), (first.id, two.id), (second.id, two.id)], key=lambda p: str(p)
    )

    async def _pairs():
        rows = (
            await db.execute(
                select(
                    ArchitectureDecisionDiagram.architecture_decision_id,
                    ArchitectureDecisionDiagram.diagram_id,
                )
            )
        ).all()
        return sorted([(r[0], r[1]) for r in rows], key=lambda p: str(p))

    def _counts(result) -> tuple[int, int, int, int]:
        sr = next(s for s in result.sections if s.sheet == "AdrDiagrams")
        return (sr.created, sr.skipped, sr.conflict, sr.failed)

    raw = await build_bundle(db)
    exported = parse_bundle(raw).rows("AdrDiagrams")
    assert sorted((r["architecture_decision_id"], r["diagram_id"]) for r in exported) == sorted(
        (str(a), str(d)) for a, d in expected
    )

    same = await apply_bundle(db, parse_bundle(raw), admin)
    assert same.total_failed == 0, same.as_dict()
    assert _counts(same) == (0, 3, 0, 0)

    await db.execute(delete(ArchitectureDecision))
    await db.execute(delete(Diagram))
    await db.flush()
    db.expunge_all()
    assert await _pairs() == []

    result = await apply_bundle(db, parse_bundle(raw), admin)
    assert result.total_failed == 0, result.as_dict()
    assert _counts(result) == (3, 0, 0, 0)
    assert await _pairs() == expected

    again = await apply_bundle(db, parse_bundle(raw), admin)
    assert again.total_failed == 0, again.as_dict()
    assert _counts(again) == (0, 3, 0, 0)
    assert await _pairs() == expected


async def test_document_pictures_roundtrip_and_the_text_still_finds_them(db, tmp_path):
    """The pictures in a decision's and a SoAW's text travel as assets with
    their kind, type, size, hash, uploader (by e-mail) and ``used_at``. The
    text is copied verbatim: picture ids are preserved like every module PK,
    so each ``src`` resolves to the imported row of its own kind. A picture
    a document holds is not purged afterwards as never used; one no save
    ever stored still is."""
    from datetime import datetime, timedelta, timezone
    from hashlib import sha256

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.document_image import DocumentImage
    from app.models.soaw import SoAW
    from app.services import document_image_service as images
    from app.services.document_image_markup import image_ids_of, serialise, src_for
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    admin = await create_user(db, email="pic-admin@test.com", role="admin")
    author = await create_user(db, email="pic-author@test.com", role="member")
    png = b"\x89PNG\r\n\x1a\n" + b"adr-picture" * 40
    jpeg = b"\xff\xd8\xff\xe0" + b"soaw-picture" * 30
    gif = b"GIF89a" + b"never-saved" * 5
    adr_pic = await images.store(db, "adr", png, mime_type="image/png", created_by=author.id)
    soaw_pic = await images.store(db, "soaw", jpeg, mime_type="image/jpeg", created_by=None)
    unused = await images.store(db, "adr", gif, mime_type="image/gif", created_by=admin.id)
    used_at = datetime(2026, 11, 1, 8, 15, tzinfo=timezone.utc)
    assert await images.mark_used(db, [adr_pic.id, soaw_pic.id], now=used_at) == 2
    adr_id, soaw_pic_id, unused_id = adr_pic.id, soaw_pic.id, unused.id

    adr_img = serialise(
        {"src": src_for("adr", str(adr_id)), "alt": "Context", "width": "320"}
        | {"data-align": "center"}
    )
    soaw_img = serialise({"src": src_for("soaw", str(soaw_pic_id)), "data-align": "right"})
    context = f"<p>Before</p>{adr_img}<p>After</p>"
    section_html = f"<p>Scope</p>{soaw_img}"
    decision = ArchitectureDecision(
        reference_number="ADR-960",
        title="Pictured",
        status="draft",
        context=context,
        created_by=admin.id,
    )
    soaw = SoAW(
        name="Pictured plan",
        sections={"1.1": {"content": section_html, "hidden": False}},
        signatories=[],
        created_by=admin.id,
    )
    db.add_all([decision, soaw])
    await db.flush()
    decision_id, soaw_id = decision.id, soaw.id

    # The pictures are applied before the documents that show them.
    order = [s.sheet for s in ENTITY_SECTIONS]
    assert order.index("DocumentImages") < order.index("Adrs") < order.index("Soaws")

    raw = await build_bundle(db)
    _, _, assets = bundle_io.unpack(raw)
    assert sorted(p for p in assets if p.startswith("DocumentImages/")) == sorted(
        f"DocumentImages/{pid}__data.bin" for pid in (adr_id, soaw_pic_id, unused_id)
    )
    assert assets[f"DocumentImages/{adr_id}__data.bin"] == png
    assert assets[f"DocumentImages/{soaw_pic_id}__data.bin"] == jpeg
    exported = {r["id"]: r for r in parse_bundle(raw).rows("DocumentImages")}
    assert "created_by" not in exported[str(adr_id)]
    assert "data" not in exported[str(adr_id)]
    assert exported[str(adr_id)]["created_by__email"] == "pic-author@test.com"
    assert exported[str(soaw_pic_id)].get("created_by__email") is None

    # Same instance: all-skip.
    same = await apply_bundle(db, parse_bundle(raw), admin)
    assert same.total_failed == 0, same.as_dict()
    section = next(s for s in same.sections if s.sheet == "DocumentImages")
    assert (section.created, section.skipped, section.conflict, section.failed) == (0, 3, 0, 0)

    await db.execute(delete(ArchitectureDecision))
    await db.execute(delete(SoAW))
    await db.execute(delete(DocumentImage))
    await db.flush()
    db.expunge_all()

    path = tmp_path / "workspace.zip"
    path.write_bytes(raw)
    with parse_bundle(path) as bundle:
        result = await apply_bundle(db, bundle, admin)
    assert result.total_failed == 0, result.as_dict()
    section = next(s for s in result.sections if s.sheet == "DocumentImages")
    assert (section.created, section.skipped, section.conflict, section.failed) == (3, 0, 0, 0)

    rows = (
        await db.execute(
            select(
                DocumentImage.id,
                DocumentImage.kind,
                DocumentImage.mime_type,
                DocumentImage.size,
                DocumentImage.sha256,
                DocumentImage.data,
                DocumentImage.created_by,
                DocumentImage.used_at,
            )
        )
    ).all()
    assert sorted((tuple(r) for r in rows), key=lambda r: r[2]) == [
        (unused_id, "adr", "image/gif", len(gif), sha256(gif).hexdigest(), gif, admin.id, None),
        (
            soaw_pic_id,
            "soaw",
            "image/jpeg",
            len(jpeg),
            sha256(jpeg).hexdigest(),
            jpeg,
            None,
            used_at,
        ),
        (adr_id, "adr", "image/png", len(png), sha256(png).hexdigest(), png, author.id, used_at),
    ]

    # The text came across byte for byte, and each src finds its picture.
    restored = (
        await db.execute(select(ArchitectureDecision).where(ArchitectureDecision.id == decision_id))
    ).scalar_one()
    assert restored.context == context
    assert image_ids_of(restored.context) == {str(adr_id)}
    found = await images.load(db, "adr", adr_id)
    assert found is not None and found.data == png
    restored_soaw = (await db.execute(select(SoAW).where(SoAW.id == soaw_id))).scalar_one()
    assert restored_soaw.sections["1.1"]["content"] == section_html
    assert image_ids_of(restored_soaw.sections["1.1"]["content"]) == {str(soaw_pic_id)}
    found = await images.load(db, "soaw", soaw_pic_id)
    assert found is not None and found.data == jpeg

    # A picture a document holds survives the unused-picture purge; the one
    # no save ever stored does not.
    later = datetime.now(timezone.utc) + timedelta(days=30)
    assert await images.purge_unused_once(db, now=later) == 1
    left = set((await db.execute(select(DocumentImage.id))).scalars().all())
    assert left == {adr_id, soaw_pic_id}


async def test_a_decision_person_whose_user_has_no_match_keeps_the_stored_name(db):
    """A bundle naming a person by a user the target does not have (and no
    Users sheet to create one) lands the person with the stored name and no
    user, rather than skipping the row."""
    from app.models.architecture_decision_person import ArchitectureDecisionPerson
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="adr-importer@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    adr_id = "8a1c2f34-0000-4000-8000-0000000000a1"
    person_id = "8a1c2f34-0000-4000-8000-0000000000b1"
    adr_row = {c: None for c in sections["Adrs"].header()} | {
        "id": adr_id,
        "reference_number": "ADR-950",
        "title": "Ghost-made decision",
        "status": "draft",
        "revision_number": 1,
        "attributes": "{}",
        "created_by__email": "ghost@nowhere.example",
        "recorded_by__email": "ghost@nowhere.example",
    }
    person_row = {c: None for c in sections["AdrPeople"].header()} | {
        "id": person_id,
        "architecture_decision_id": adr_id,
        "part": "decision_maker",
        "name": "Gil Ghost",
        "position": 0,
        "user_id__email": "ghost@nowhere.example",
    }
    raw = _make_bundle(
        {
            "Adrs": (tuple(sections["Adrs"].header()), frozenset(), [adr_row]),
            "AdrPeople": (tuple(sections["AdrPeople"].header()), frozenset(), [person_row]),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), importer)
    assert result.total_failed == 0, result.as_dict()
    people = next(s for s in result.sections if s.sheet == "AdrPeople")
    assert (people.created, people.conflict) == (1, 0)

    person = (await db.execute(select(ArchitectureDecisionPerson))).scalar_one()
    assert str(person.id) == person_id
    assert str(person.architecture_decision_id) == adr_id
    assert person.user_id is None
    assert person.name == "Gil Ghost"
    assert person.part == "decision_maker"


async def test_a_revision_chain_sharing_one_reference_roundtrips(db):
    """Revision 1 (signed) and revision 2 (a draft pointing back at it) carry
    one reference; both survive export → wipe → import, and a second import
    is all-skip."""
    from datetime import datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision

    admin = await create_user(db, email="chain-admin@test.com", role="admin")
    rev1 = ArchitectureDecision(
        reference_number="ADR-930",
        title="Broker",
        status="signed",
        signed_at=datetime(2026, 2, 1, 10, tzinfo=timezone.utc),
        created_by=admin.id,
    )
    db.add(rev1)
    await db.flush()
    rev2 = ArchitectureDecision(
        reference_number="ADR-930",
        title="Broker",
        status="draft",
        revision_number=2,
        parent_id=rev1.id,
        change_summary="Second broker",
        created_by=admin.id,
    )
    db.add(rev2)
    await db.flush()
    rev1_id, rev2_id = rev1.id, rev2.id

    raw = await build_bundle(db)
    exported = parse_bundle(raw).rows("Adrs")
    assert sorted((r["reference_number"], r["revision_number"]) for r in exported) == [
        ("ADR-930", 1),
        ("ADR-930", 2),
    ]
    assert "related_decisions" not in exported[0]

    await db.execute(delete(ArchitectureDecision))
    await db.flush()
    db.expunge_all()

    result = await apply_bundle(db, parse_bundle(raw), admin)
    assert result.total_failed == 0, result.as_dict()
    adrs = next(s for s in result.sections if s.sheet == "Adrs")
    assert (adrs.created, adrs.skipped, adrs.conflict) == (2, 0, 0)
    rows = (
        (
            await db.execute(
                select(ArchitectureDecision).order_by(ArchitectureDecision.revision_number)
            )
        )
        .scalars()
        .all()
    )
    assert [
        (r.id, r.reference_number, r.revision_number, r.status, r.parent_id, r.change_summary)
        for r in rows
    ] == [
        (rev1_id, "ADR-930", 1, "signed", None, None),
        (rev2_id, "ADR-930", 2, "draft", rev1_id, "Second broker"),
    ]

    again = await apply_bundle(db, parse_bundle(raw), admin)
    adrs = next(s for s in again.sections if s.sheet == "Adrs")
    assert (adrs.created, adrs.skipped) == (0, 2)


def _legacy_adr_bundle(sections, rows):
    """A bundle as an instance before the decision register exported it: the
    Adrs sheet still carries ``related_decisions`` and none of the new columns."""
    header = tuple(
        c
        for c in sections["Adrs"].header()
        if c
        not in {
            "decided_on",
            "effective_from",
            "valid_until",
            "change_summary",
            "recorded_by__email",
            "recorded_at",
        }
    ) + ("related_decisions",)
    return _make_bundle({"Adrs": (header, frozenset({"related_decisions"}), rows)})


async def test_an_older_bundle_turns_related_decisions_into_links_and_dates(db):
    """A pre-register bundle: each ``related_decisions`` entry naming a decision
    of the bundle becomes a ``relates`` link (dict, dangling and self entries
    dropped), a signed decision takes its dates from ``signed_at``, the dry run
    counts what the apply does, and a re-import changes nothing."""
    from datetime import date

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="legacy-importer@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    a_id = "8a1c2f34-0000-4000-8000-0000000000c1"
    b_id = "8a1c2f34-0000-4000-8000-0000000000c2"
    c_id = "8a1c2f34-0000-4000-8000-0000000000c3"

    def row(adr_id, ref, status, related, signed_at=None):
        return {
            "id": adr_id,
            "reference_number": ref,
            "title": f"Legacy {ref}",
            "status": status,
            "revision_number": 1,
            "attributes": {},
            "signatories": [],
            "signed_at": signed_at,
            "related_decisions": related,
        }

    raw = _legacy_adr_bundle(
        sections,
        [
            row(
                a_id,
                "ADR-801",
                "signed",
                ["adr-802", c_id, "ADR-801", {"type": "assessment", "id": b_id}, "ADR-999"],
                signed_at="2026-03-04T23:30:00+00:00",
            ),
            row(b_id, "ADR-802", "draft", [a_id]),
            row(c_id, "ADR-803", "draft", None),
        ],
    )

    preview = await diff_bundle(db, parse_bundle(raw), importer)
    links_preview = next(s for s in preview.sections if s.sheet == "AdrLinks")
    assert (links_preview.created, links_preview.skipped) == (3, 0)
    assert (await db.execute(select(ArchitectureDecision))).scalars().all() == []

    result = await apply_bundle(db, parse_bundle(raw), importer)
    assert result.total_failed == 0, result.as_dict()
    adrs = next(s for s in result.sections if s.sheet == "Adrs")
    links_sr = next(s for s in result.sections if s.sheet == "AdrLinks")
    assert (adrs.created, links_sr.created) == (3, links_preview.created)

    links = (
        await db.execute(
            select(
                ArchitectureDecisionLink.source_id,
                ArchitectureDecisionLink.target_id,
                ArchitectureDecisionLink.kind,
            )
        )
    ).all()
    assert sorted((str(s), str(t), k) for s, t, k in links) == sorted(
        [
            (a_id, b_id, "relates"),
            (a_id, c_id, "relates"),
            (b_id, a_id, "relates"),
        ]
    )
    by_ref = {
        r.reference_number: r
        for r in (await db.execute(select(ArchitectureDecision))).scalars().all()
    }
    signed = by_ref["ADR-801"]
    assert (signed.decided_on, signed.effective_from) == (date(2026, 3, 4), date(2026, 3, 4))
    assert (by_ref["ADR-802"].decided_on, by_ref["ADR-802"].effective_from) == (None, None)

    again = await apply_bundle(db, parse_bundle(raw), importer)
    links_sr = next(s for s in again.sections if s.sheet == "AdrLinks")
    adrs = next(s for s in again.sections if s.sheet == "Adrs")
    assert (adrs.created, adrs.skipped, links_sr.created) == (0, 3, 0)
    assert len((await db.execute(select(ArchitectureDecisionLink))).all()) == 3


async def test_an_older_bundle_keeps_dates_already_set_and_links_only_what_it_created(db):
    """A decision already on the target is not given links by an older bundle,
    and a signed decision's own dates are kept."""
    from datetime import date, datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="legacy-importer2@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    existing = ArchitectureDecision(reference_number="ADR-811", title="Here already")
    db.add(existing)
    await db.flush()
    new_id = "8a1c2f34-0000-4000-8000-0000000000d2"
    header_row = {c: None for c in sections["Adrs"].header()}
    rows = [
        header_row
        | {
            "id": str(existing.id),
            "reference_number": "ADR-811",
            "title": "Here already",
            "status": "draft",
            "revision_number": 1,
            "attributes": {},
            "related_decisions": ["ADR-812"],
        },
        header_row
        | {
            "id": new_id,
            "reference_number": "ADR-812",
            "title": "Arrives",
            "status": "signed",
            "revision_number": 1,
            "attributes": {},
            "signed_at": "2026-05-06T08:00:00+00:00",
            "decided_on": "2026-01-01",
            "related_decisions": "not json",
        },
    ]
    header = tuple(sections["Adrs"].header()) + ("related_decisions",)
    raw = _make_bundle({"Adrs": (header, frozenset({"related_decisions", "attributes"}), rows)})

    result = await apply_bundle(db, parse_bundle(raw), importer)

    assert result.total_failed == 0, result.as_dict()
    assert (await db.execute(select(ArchitectureDecisionLink))).all() == []
    arrived = (
        await db.execute(
            select(ArchitectureDecision).where(ArchitectureDecision.reference_number == "ADR-812")
        )
    ).scalar_one()
    assert (arrived.decided_on, arrived.effective_from) == (date(2026, 1, 1), date(2026, 5, 6))
    assert arrived.signed_at == datetime(2026, 5, 6, 8, tzinfo=timezone.utc)


def _legacy_adr_row(sections, adr_id, ref, status, related, signed_at=None):
    """One ``Adrs`` row of an older bundle (every current column blank)."""
    return {c: None for c in sections["Adrs"].header()} | {
        "id": adr_id,
        "reference_number": ref,
        "title": f"Legacy {ref}",
        "status": status,
        "revision_number": 1,
        "attributes": {},
        "signatories": [],
        "signed_at": signed_at,
        "related_decisions": related,
    }


async def test_a_selective_apply_of_an_older_adrs_sheet_files_its_links_on_a_new_section(db):
    """Applying only the ``Adrs`` sheet of an older bundle still turns
    ``related_decisions`` into links, and counts them on an ``AdrLinks``
    section the run adds, since no ``AdrLinks`` section ran."""
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.services.workspace_io.applier import apply_selected
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="legacy-selective@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    a_id = "8a1c2f34-0000-4000-8000-0000000000e1"
    b_id = "8a1c2f34-0000-4000-8000-0000000000e2"
    raw = _legacy_adr_bundle(
        sections,
        [
            _legacy_adr_row(sections, a_id, "ADR-821", "draft", ["ADR-822"]),
            _legacy_adr_row(sections, b_id, "ADR-822", "draft", None),
        ],
    )

    result = await apply_selected(db, parse_bundle(raw), importer, sheets={"Adrs"}, dry_run=False)

    assert result.total_failed == 0, result.as_dict()
    assert [s.sheet for s in result.sections] == ["Adrs", "AdrLinks"]
    assert result.sections[1].created == 1
    links = (
        await db.execute(
            select(
                ArchitectureDecisionLink.source_id,
                ArchitectureDecisionLink.target_id,
                ArchitectureDecisionLink.kind,
            )
        )
    ).all()
    assert [(str(s), str(t), k) for s, t, k in links] == [(a_id, b_id, "relates")]


async def test_an_older_bundle_does_not_relink_a_pair_its_links_sheet_already_created(db):
    """A bundle carrying both an ``AdrLinks`` sheet and ``related_decisions``:
    a pair the sheet already linked keeps the sheet's link and kind, and the
    legacy column adds only the pair the sheet did not."""
    from app.models.architecture_decision_link import ArchitectureDecisionLink
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="legacy-both@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    a_id = "8a1c2f34-0000-4000-8000-0000000000f1"
    b_id = "8a1c2f34-0000-4000-8000-0000000000f2"
    c_id = "8a1c2f34-0000-4000-8000-0000000000f3"
    adr_header = tuple(sections["Adrs"].header()) + ("related_decisions",)
    link_header = tuple(sections["AdrLinks"].header())
    link_row = {c: None for c in link_header} | {
        "id": "8a1c2f34-0000-4000-8000-0000000000f9",
        "source_id": a_id,
        "target_id": b_id,
        "kind": "amends",
    }
    raw = _make_bundle(
        {
            "Adrs": (
                adr_header,
                frozenset({"related_decisions", "attributes", "signatories"}),
                [
                    _legacy_adr_row(sections, a_id, "ADR-831", "draft", ["ADR-832", "ADR-833"]),
                    _legacy_adr_row(sections, b_id, "ADR-832", "draft", None),
                    _legacy_adr_row(sections, c_id, "ADR-833", "draft", None),
                ],
            ),
            "AdrLinks": (link_header, frozenset(), [link_row]),
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), importer)

    assert result.total_failed == 0, result.as_dict()
    links_sr = next(s for s in result.sections if s.sheet == "AdrLinks")
    assert links_sr.created == 2
    links = (
        await db.execute(
            select(
                ArchitectureDecisionLink.source_id,
                ArchitectureDecisionLink.target_id,
                ArchitectureDecisionLink.kind,
            )
        )
    ).all()
    assert sorted((str(s), str(t), k) for s, t, k in links) == [
        (a_id, b_id, "amends"),
        (a_id, c_id, "relates"),
    ]


async def test_an_older_bundle_dates_only_the_signed_decisions_it_created_in_utc(db):
    """Only a decision the import created, signed, with a ``signed_at`` takes
    its dates, and the date is the UTC one whatever the server's zone: a
    decision already here, a draft with a ``signed_at`` and a signed one
    without it keep their empty dates."""
    import os
    import time
    from datetime import date, datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    importer = await create_user(db, email="legacy-dates@test.com", role="admin")
    sections = {s.sheet: s for s in ENTITY_SECTIONS}
    here = ArchitectureDecision(
        reference_number="ADR-840",
        title="Signed here",
        status="signed",
        signed_at=datetime(2026, 2, 2, 9, tzinfo=timezone.utc),
    )
    db.add(here)
    await db.flush()
    raw = _legacy_adr_bundle(
        sections,
        [
            _legacy_adr_row(
                sections,
                "8a1c2f34-0000-4000-8000-0000000000a1",
                "ADR-841",
                "signed",
                None,
                signed_at="2026-03-04T23:30:00+00:00",
            ),
            _legacy_adr_row(
                sections,
                "8a1c2f34-0000-4000-8000-0000000000a2",
                "ADR-842",
                "draft",
                None,
                signed_at="2026-03-04T10:00:00+00:00",
            ),
            _legacy_adr_row(
                sections, "8a1c2f34-0000-4000-8000-0000000000a3", "ADR-843", "signed", None
            ),
        ],
    )

    saved_tz = os.environ.get("TZ")
    os.environ["TZ"] = "Asia/Tokyo"
    time.tzset()
    try:
        result = await apply_bundle(db, parse_bundle(raw), importer)
    finally:
        if saved_tz is None:
            os.environ.pop("TZ", None)
        else:
            os.environ["TZ"] = saved_tz
        time.tzset()

    assert result.total_failed == 0, result.as_dict()
    by_ref = {
        r.reference_number: (r.decided_on, r.effective_from)
        for r in (await db.execute(select(ArchitectureDecision))).scalars().all()
    }
    assert by_ref == {
        "ADR-840": (None, None),
        "ADR-841": (date(2026, 3, 4), date(2026, 3, 4)),
        "ADR-842": (None, None),
        "ADR-843": (None, None),
    }


async def test_custom_languages_roundtrip(db):
    """A custom language and its strings survive export → delete → import:
    the two blobs travel as JSON assets (they are far over a cell's 32 767
    characters), the transient AI-job state does not travel, and a second
    import of the same bundle changes nothing."""
    import json

    from app.models.custom_locale import CustomLocale, CustomLocaleString

    user = await create_user(db, email="lang-ws@test.com", role="admin")
    loc = CustomLocale(
        code="he",
        name="עברית",
        english_name="Hebrew",
        rtl=True,
        enabled=True,
        translate_job={"status": "running", "total": 3},
        source="community",
        source_sha256="ab" * 32,
        source_commit="cd" * 20,
    )
    db.add(loc)
    await db.flush()
    strings = {f"k{i}": "שָׁלוֹם " * 20 for i in range(400)}
    meta = {k: {"h": "0123456789ab", "o": "ai"} for k in strings}
    db.add(CustomLocaleString(locale_id=loc.id, namespace="common", strings=strings, meta=meta))
    await db.flush()
    assert len(json.dumps(strings, ensure_ascii=False)) > 32767

    raw = await build_bundle(db)
    _, _, assets = bundle_io.unpack(raw)
    assert any(k.startswith("CustomLocaleStrings/") for k in assets)
    rows = parse_bundle(raw).rows("CustomLocales")
    assert [r["code"] for r in rows] == ["he"]
    assert "translate_job" not in rows[0]

    await db.execute(delete(CustomLocaleString))
    await db.execute(delete(CustomLocale))
    await db.flush()
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    restored = (await db.execute(select(CustomLocale))).scalar_one()
    await db.refresh(restored)
    assert (restored.id, restored.code, restored.name, restored.rtl, restored.enabled) == (
        loc.id,
        "he",
        "עברית",
        True,
        True,
    )
    assert restored.translate_job is None
    # Where it came from travels: the target can tell an update from it.
    assert (restored.source, restored.source_sha256, restored.source_commit) == (
        "community",
        "ab" * 32,
        "cd" * 20,
    )
    row = (await db.execute(select(CustomLocaleString))).scalar_one()
    await db.refresh(row)
    assert (row.namespace, row.locale_id) == ("common", loc.id)
    assert row.strings == strings
    assert row.meta == meta

    again = await apply_bundle(db, parse_bundle(raw), user)
    by_sheet = {s.sheet: s for s in again.sections}
    assert by_sheet["CustomLocales"].created == 0
    assert by_sheet["CustomLocaleStrings"].created == 0
    assert by_sheet["CustomLocaleStrings"].skipped == 1


async def test_a_custom_language_the_target_already_has_is_matched_by_code(db):
    """Two instances that each created ``nl``: the import keeps the target's
    language, adds the namespaces it lacks, skips the ones it has, and a
    second import changes nothing — no IntegrityError for the whole bundle."""
    from app.models.custom_locale import CustomLocale, CustomLocaleString

    user = await create_user(db, email="lang-match@test.com", role="admin")
    source = CustomLocale(code="nl", name="Nederlands", english_name="Dutch", enabled=True)
    db.add(source)
    await db.flush()
    db.add_all(
        [
            CustomLocaleString(
                locale_id=source.id, namespace="common", strings={"a": "bron"}, meta={}
            ),
            CustomLocaleString(locale_id=source.id, namespace="nav", strings={"b": "nav"}, meta={}),
        ]
    )
    await db.flush()
    raw = await build_bundle(db)

    await db.execute(delete(CustomLocaleString))
    await db.execute(delete(CustomLocale))
    await db.flush()
    target = CustomLocale(code="nl", name="Vlaams", english_name="Flemish")
    db.add(target)
    await db.flush()
    db.add(
        CustomLocaleString(locale_id=target.id, namespace="common", strings={"a": "doel"}, meta={})
    )
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0 and result.total_conflict == 0, result.as_dict()
    by_sheet = {s.sheet: s for s in result.sections}
    assert (by_sheet["CustomLocales"].created, by_sheet["CustomLocales"].skipped) == (0, 1)
    assert (by_sheet["CustomLocaleStrings"].created, by_sheet["CustomLocaleStrings"].skipped) == (
        1,
        1,
    )
    locales = (await db.execute(select(CustomLocale))).scalars().all()
    assert [(loc.id, loc.name) for loc in locales] == [(target.id, "Vlaams")]
    rows = {
        r.namespace: r
        for r in (
            await db.execute(select(CustomLocaleString).execution_options(populate_existing=True))
        ).scalars()
    }
    assert {ns: (r.locale_id, r.strings) for ns, r in rows.items()} == {
        "common": (target.id, {"a": "doel"}),
        "nav": (target.id, {"b": "nav"}),
    }

    again = await apply_bundle(db, parse_bundle(raw), user)
    by_sheet = {s.sheet: s for s in again.sections}
    assert by_sheet["CustomLocaleStrings"].created == 0
    assert by_sheet["CustomLocaleStrings"].skipped == 2


async def test_a_bundle_cannot_create_a_built_in_code(db):
    """A hand-edited bundle that names a language ``de`` is refused, with its
    strings — it would otherwise overwrite the German text of every label."""
    from app.models.custom_locale import CustomLocale, CustomLocaleString

    user = await create_user(db, email="lang-de@test.com", role="admin")
    loc = CustomLocale(code="nl", name="Nederlands", english_name="Dutch")
    db.add(loc)
    await db.flush()
    db.add(CustomLocaleString(locale_id=loc.id, namespace="common", strings={"a": "x"}, meta={}))
    await db.flush()
    raw = await build_bundle(db)
    await db.execute(delete(CustomLocaleString))
    await db.execute(delete(CustomLocale))
    await db.flush()

    bundle = parse_bundle(raw)
    for row in bundle.rows("CustomLocales"):
        row["code"] = "de"
    result = await apply_bundle(db, bundle, user)
    by_sheet = {s.sheet: s for s in result.sections}
    assert by_sheet["CustomLocales"].conflict == 1
    assert "built_in_code" in by_sheet["CustomLocales"].errors[0]
    assert by_sheet["CustomLocaleStrings"].conflict == 1
    assert "refused" in by_sheet["CustomLocaleStrings"].errors[0]
    assert (await db.execute(select(CustomLocale))).first() is None
    assert (await db.execute(select(CustomLocaleString))).first() is None


def test_rewrite_parents_without_a_matched_parent_changes_nothing():
    from app.services.workspace_io.entities import _rewrite_parents
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    section = next(s for s in ENTITY_SECTIONS if s.sheet == "CustomLocaleStrings")
    kwargs = {"locale_id": "a", "namespace": "common"}
    assert _rewrite_parents(section, kwargs, {}) is None
    assert kwargs == {"locale_id": "a", "namespace": "common"}
    assert _rewrite_parents(section, kwargs, {"CustomLocales": {"a": "b"}}) is None
    assert kwargs["locale_id"] == "b"
    assert "refused" in _rewrite_parents(section, kwargs, {"CustomLocales": {"b": None}})


async def test_refused_and_duplicate_language_rows_are_each_handled(db):
    """Two refused rows count two conflicts and do not stop a valid one after
    them; two bundle rows for one (language, namespace) land once; two new
    namespaces of one language both land."""
    import uuid as uuid_mod

    from app.models.custom_locale import CustomLocale, CustomLocaleString

    user = await create_user(db, email="lang-many@test.com", role="admin")
    keep = CustomLocale(code="nl", name="Nederlands", english_name="Dutch")
    db.add(keep)
    await db.flush()
    db.add(CustomLocaleString(locale_id=keep.id, namespace="common", strings={"a": "x"}, meta={}))
    await db.flush()
    raw = await build_bundle(db)
    await db.execute(delete(CustomLocaleString))
    await db.execute(delete(CustomLocale))
    await db.flush()

    bundle = parse_bundle(raw)
    (good,) = bundle.rows("CustomLocales")
    bad_de = {**good, "id": str(uuid_mod.uuid4()), "code": "de"}
    bad_fr = {**good, "id": str(uuid_mod.uuid4()), "code": "fr"}
    bundle.sheets["CustomLocales"] = [bad_de, bad_fr, good]
    (row,) = bundle.rows("CustomLocaleStrings")
    twin = {**row, "id": str(uuid_mod.uuid4())}
    nav = {**row, "id": str(uuid_mod.uuid4()), "namespace": "nav"}
    grc = {**row, "id": str(uuid_mod.uuid4()), "namespace": "grc"}
    bundle.sheets["CustomLocaleStrings"] = [row, twin, nav, grc]

    result = await apply_bundle(db, bundle, user)
    by_sheet = {s.sheet: s for s in result.sections}
    assert by_sheet["CustomLocales"].conflict == 2
    assert by_sheet["CustomLocales"].created == 1
    assert by_sheet["CustomLocaleStrings"].created == 3
    assert by_sheet["CustomLocaleStrings"].skipped == 1
    namespaces = sorted(
        r.namespace for r in (await db.execute(select(CustomLocaleString))).scalars()
    )
    assert namespaces == ["common", "grc", "nav"]


async def test_relation_lifecycle_and_its_type_switch_round_trip(db):
    """A relation's own dates and its type's lifecycle switch are exported and
    land on the rows the import creates."""
    user = await create_user(db, email="lc@test.com", role="admin")
    await create_card_type(db, key="Organization", label="Organization")
    await create_card_type(db, key="Application", label="Application")
    db.add(
        RelationType(
            key="orgRunsApp",
            label="runs",
            source_type_key="Organization",
            target_type_key="Application",
            built_in=False,
            lifecycle_enabled=True,
        )
    )
    org = await create_card(db, card_type="Organization", name="Org DE", user_id=user.id)
    app = await create_card(db, card_type="Application", name="ERP", user_id=user.id)
    db.add(
        Relation(
            type="orgRunsApp",
            source_id=org.id,
            target_id=app.id,
            lifecycle={"active": "2027-01-01", "endOfLife": "2031-12-31"},
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    exported = parse_bundle(raw)
    [rel_row] = [r for r in exported.rows(schema.SHEET_RELATIONS) if r["type"] == "orgRunsApp"]
    assert "lifecycle" in rel_row
    [rt_row] = [r for r in exported.rows(schema.SHEET_RELATION_TYPES) if r["key"] == "orgRunsApp"]
    assert rt_row["lifecycle_enabled"] is True

    # Remove both, so the import has to create them.
    await db.execute(delete(Relation).where(Relation.type == "orgRunsApp"))
    await db.execute(delete(RelationType).where(RelationType.key == "orgRunsApp"))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    rt = (
        await db.execute(select(RelationType).where(RelationType.key == "orgRunsApp"))
    ).scalar_one()
    assert rt.lifecycle_enabled is True
    rel = (await db.execute(select(Relation).where(Relation.type == "orgRunsApp"))).scalar_one()
    assert rel.lifecycle == {"active": "2027-01-01", "endOfLife": "2031-12-31"}

    # A second import changes nothing: the relation is already present.
    again = await apply_bundle(db, parse_bundle(raw), user)
    rel_section = next(s for s in again.sections if s.sheet == schema.SHEET_RELATIONS)
    assert rel_section.created == 0


async def test_a_bundle_without_relation_dates_imports_them_empty(db):
    """A bundle written before relations carried dates (no ``lifecycle``
    value, an empty ``lifecycle_enabled`` cell) lands always in effect with
    the switch off — never a NULL in either NOT NULL column."""
    user = await create_user(db, email="old@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    await create_card(db, card_type="Widget", name="A", user_id=user.id)
    await create_card(db, card_type="Widget", name="B", user_id=user.id)
    # Already here with the switch on: an empty cell must leave it on, not
    # write NULL over it.
    db.add(
        RelationType(
            key="widget_tracked",
            label="tracks",
            source_type_key="Widget",
            target_type_key="Widget",
            built_in=False,
            lifecycle_enabled=True,
        )
    )
    await db.flush()
    legacy_type = {c: None for c in exp.RELATION_TYPE_COLUMNS} | {
        "source_type_key": "Widget",
        "target_type_key": "Widget",
        "cardinality": "n:m",
        "attributes_schema": [],
        "built_in": False,
        "is_hidden": False,
        "sort_order": 0,
        "translations": {},
        "source_visible": True,
        "source_mandatory": False,
        "target_visible": True,
        "target_mandatory": False,
    }
    relation_types = [
        legacy_type | {"key": "widget_tracked", "label": "tracks"},
        legacy_type | {"key": "widget_old", "label": "links"},
    ]
    legacy_columns = tuple(c for c in exp.RELATION_COLUMNS if c != "lifecycle")
    relations = [
        {
            "type": "widget_old",
            "source_type": "Widget",
            "source_ref": "A",
            "target_type": "Widget",
            "target_ref": "B",
            "description": None,
            "attributes": {},
        }
    ]
    raw = _make_bundle(
        {
            schema.SHEET_RELATION_TYPES: (
                # The switch's column first: an empty cell at the END of a row
                # is not read back at all (the row is shorter), so only here is
                # it read as a present, empty value — the case the applier must
                # not write as NULL.
                (
                    "lifecycle_enabled",
                    *(c for c in exp.RELATION_TYPE_COLUMNS if c != "lifecycle_enabled"),
                ),
                exp.RELATION_TYPE_JSON,
                relation_types,
            ),
            schema.SHEET_RELATIONS: (legacy_columns, exp.RELATION_JSON, relations),
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert result.total_conflict == 0, result.as_dict()
    rt = (
        await db.execute(select(RelationType).where(RelationType.key == "widget_old"))
    ).scalar_one()
    assert rt.lifecycle_enabled is False
    tracked = (
        await db.execute(select(RelationType).where(RelationType.key == "widget_tracked"))
    ).scalar_one()
    assert tracked.lifecycle_enabled is True
    rel = (await db.execute(select(Relation).where(Relation.type == "widget_old"))).scalar_one()
    await db.refresh(rel)
    assert rel.lifecycle == {}


async def test_bundle_relation_dates_are_validated_like_every_relation_write(db):
    """A hand-edited bundle or a content pack goes through the same validator
    as the API: an unpadded date is stored zero-padded (so the Python and SQL
    "in effect" twins agree), and a value that is not a lifecycle object is
    dropped — the relation still lands, always in effect, and the row is named
    in the section's errors."""
    user = await create_user(db, email="lcv@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    for name in ("A", "B", "C"):
        await create_card(db, card_type="Widget", name=name, user_id=user.id)
    db.add(
        RelationType(
            key="widget_dated",
            label="links",
            source_type_key="Widget",
            target_type_key="Widget",
            built_in=False,
        )
    )
    await db.flush()

    def rel(source, target, lifecycle):
        return {
            "type": "widget_dated",
            "source_type": "Widget",
            "source_ref": source,
            "target_type": "Widget",
            "target_ref": target,
            "description": None,
            "attributes": {},
            "lifecycle": lifecycle,
        }

    relations = [
        rel("A", "B", {"active": "2027-1-5", "endOfLife": None}),
        rel("B", "A", "next year"),
        rel("A", "C", {"golive": "2027-01-01"}),
        rel("C", "A", ["2027-01-01"]),
    ]
    raw = _make_bundle(
        {schema.SHEET_RELATIONS: (exp.RELATION_COLUMNS, exp.RELATION_JSON, relations)}
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    section = next(s for s in result.sections if s.sheet == schema.SHEET_RELATIONS)
    assert section.created == 4, result.as_dict()
    assert section.failed == 0
    assert len(section.errors) == 3, section.errors
    assert all("lifecycle dropped" in e for e in section.errors)
    assert any("'B' -> 'A'" in e for e in section.errors)
    # Each error names the row by its type and both ends, then says why.
    assert (
        "relation 'widget_dated' ('B' -> 'A'): lifecycle dropped — "
        "lifecycle must be an object of phase → date"
    ) in section.errors

    cards = {c.name: c.id for c in (await db.execute(select(Card))).scalars()}
    stored = {
        (r.source_id, r.target_id): r.lifecycle
        for r in (
            await db.execute(select(Relation).where(Relation.type == "widget_dated"))
        ).scalars()
    }
    assert stored == {
        (cards["A"], cards["B"]): {"active": "2027-01-05"},
        (cards["B"], cards["A"]): {},
        (cards["A"], cards["C"]): {},
        (cards["C"], cards["A"]): {},
    }


async def test_empty_text_in_a_not_null_column_survives_export_and_import(db):
    """#1435: a cost line saved without a description failed the whole import.

    The workbook reads an empty string back as an empty cell, so a NOT NULL
    text column holding ``""`` reached the insert as NULL. Every entity section
    now reads that cell back as ``""``, not only the two discussion sections.
    """
    from app.models.ppm_cost_line import PpmCostLine
    from app.models.todo import Todo

    user = await create_user(db, email="ppm@test.com", role="admin")
    await create_card_type(db, key="Initiative", label="Initiative")
    initiative = await create_card(db, card_type="Initiative", name="Move", user_id=user.id)
    line = PpmCostLine(
        initiative_id=initiative.id, description="", category="capex", planned=0, actual=20000
    )
    todo = Todo(card_id=initiative.id, description="", created_by=user.id)
    db.add_all([line, todo])
    await db.flush()
    line_id, todo_id = line.id, todo.id

    raw = await build_bundle(db)
    await db.execute(delete(PpmCostLine))
    await db.execute(delete(Todo))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    db.expire_all()
    restored_line = (
        await db.execute(select(PpmCostLine).where(PpmCostLine.id == line_id))
    ).scalar_one()
    assert restored_line.description == ""
    assert restored_line.actual == 20000
    restored_todo = (await db.execute(select(Todo).where(Todo.id == todo_id))).scalar_one()
    assert restored_todo.description == ""

    # Re-importing the same bundle stays a no-op.
    await db.refresh(user)  # expired above; the import reads the importer's role
    again = await apply_bundle(db, parse_bundle(raw), user)
    assert again.total_failed == 0, again.as_dict()
    for sheet in ("PpmCostLines", "Todos"):
        section = next(s for s in again.sections if s.sheet == sheet)
        assert (section.created, section.updated, section.skipped) == (0, 0, 1), sheet


async def test_an_entity_sheet_without_a_not_null_column_takes_its_default(db):
    """A bundle written before a column existed carries no cell for it: the
    column takes its default, not ``""`` and not NULL."""
    from app.models.todo import Todo

    user = await create_user(db, email="legacy@test.com", role="admin")
    todo_id = "7a0c1f7e-2b7e-4d55-9a61-0d3f6f1c2a11"
    columns = ("id", "description", "is_system")
    raw = _make_bundle(
        {
            "Todos": (
                columns,
                frozenset(),
                [{"id": todo_id, "description": "Call the vendor", "is_system": False}],
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    created = (await db.execute(select(Todo).where(Todo.description == "Call the vendor"))).one()
    assert created[0].status == "open"


async def test_review_outcomes_roundtrip_with_their_user_by_email(db, tmp_path):
    """A decision's and a SoAW's review outcome survive export → delete →
    re-import; ``outcome_by`` travels as an e-mail address, never as this
    instance's user id, and a deleted user's name snapshot stays."""
    from datetime import datetime, timezone

    from app.models.architecture_decision import ArchitectureDecision
    from app.models.soaw import SoAW

    admin = await create_user(db, email="outcome-admin@test.com", role="admin")
    signer = await create_user(db, email="outcome-signer@test.com", role="admin")
    at = datetime(2026, 11, 20, 9, 30, tzinfo=timezone.utc)
    rejected = ArchitectureDecision(
        reference_number="ADR-971",
        title="Rejected one",
        status="draft",
        created_by=admin.id,
        outcome="rejected",
        outcome_at=at,
        outcome_by=signer.id,
        outcome_by_name="Sig (then)",
        outcome_note="Too costly",
    )
    orphaned = ArchitectureDecision(
        reference_number="ADR-972",
        title="Withdrawn by someone gone",
        status="draft",
        created_by=admin.id,
        outcome="withdrawn",
        outcome_at=at,
        outcome_by=None,
        outcome_by_name="Former colleague",
    )
    soaw = SoAW(
        name="Sent back plan",
        sections={},
        signatories=[],
        created_by=admin.id,
        outcome="changes_requested",
        outcome_at=at,
        outcome_by=signer.id,
        outcome_by_name="Sig (then)",
        outcome_note="Scope?",
    )
    db.add_all([rejected, orphaned, soaw])
    await db.flush()
    rejected_id, orphaned_id, soaw_id = rejected.id, orphaned.id, soaw.id

    raw = await build_bundle(db)
    adrs = {r["reference_number"]: r for r in parse_bundle(raw).rows("Adrs")}
    assert "outcome_by" not in adrs["ADR-971"]
    assert adrs["ADR-971"]["outcome_by__email"] == "outcome-signer@test.com"
    assert adrs["ADR-972"].get("outcome_by__email") is None
    (soaw_row,) = [r for r in parse_bundle(raw).rows("Soaws") if r["name"] == "Sent back plan"]
    assert soaw_row["outcome_by__email"] == "outcome-signer@test.com"

    await db.execute(delete(ArchitectureDecision))
    await db.execute(delete(SoAW))
    await db.flush()
    db.expunge_all()

    path = tmp_path / "workspace.zip"
    path.write_bytes(raw)
    with parse_bundle(path) as bundle:
        result = await apply_bundle(db, bundle, admin)
    assert result.total_failed == 0, result.as_dict()

    got = await db.get(ArchitectureDecision, rejected_id)
    assert (got.outcome, got.outcome_at, got.outcome_by) == ("rejected", at, signer.id)
    assert (got.outcome_by_name, got.outcome_note) == ("Sig (then)", "Too costly")
    gone = await db.get(ArchitectureDecision, orphaned_id)
    assert (gone.outcome, gone.outcome_by, gone.outcome_by_name, gone.outcome_note) == (
        "withdrawn",
        None,
        "Former colleague",
        None,
    )
    restored = await db.get(SoAW, soaw_id)
    assert (restored.outcome, restored.outcome_by, restored.outcome_note) == (
        "changes_requested",
        signer.id,
        "Scope?",
    )

    # Same instance again: all-skip.
    again = await apply_bundle(db, parse_bundle(raw), admin)
    assert again.total_failed == 0, again.as_dict()
    sections = {s.sheet: s for s in again.sections}
    assert (sections["Adrs"].created, sections["Soaws"].created) == (0, 0)


# ── a calculation's switches ─────────────────────────────────────────────────


def _calc_section():
    return next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CALCULATIONS)


def _calc_row(**overrides) -> dict:
    return {
        "name": "days left",
        "description": None,
        "target_type_key": "Widget",
        "target_field_key": "daysLeft",
        "formula": "DAYS_BETWEEN(TODAY(), data.endDate)",
        "is_active": True,
        "execution_order": 0,
    } | overrides


async def _calculation(db, name="days left"):
    from app.models.calculation import Calculation

    return (
        await db.execute(
            select(Calculation)
            .where(Calculation.name == name)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


def _calc_bundle(rows: list[dict], columns: tuple[str, ...] | None = None) -> bytes:
    section = _calc_section()
    return _make_bundle(
        {schema.SHEET_CALCULATIONS: (columns or section.columns, section.json_columns, rows)}
    )


async def test_a_calculations_switches_survive_a_round_trip(db):
    """ "Treat blank numbers as zero" was never carried (the column list
    predated it), so an imported roll-up failed on the target; the nightly
    switch travels the same way."""
    from app.models.calculation import Calculation

    user = await create_user(db, email="calc-switches@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    for name, on in (("days left", True), ("plain", False)):
        db.add(
            Calculation(
                name=name,
                target_type_key="Widget",
                target_field_key=name.replace(" ", ""),
                formula="1",
                is_active=True,
                blanks_as_zero=on,
                recalculate_daily=on,
            )
        )
    await db.flush()

    raw = await build_bundle(db)
    await db.execute(delete(Calculation))
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()

    switches = {
        c.name: (c.blanks_as_zero, c.recalculate_daily)
        for c in (await db.execute(select(Calculation))).scalars()
    }
    assert switches == {"days left": (True, True), "plain": (False, False)}
    # Re-importing the same bundle changes nothing.
    again = await apply_bundle(db, parse_bundle(raw), user)
    calcs = next(s for s in again.sections if s.sheet == schema.SHEET_CALCULATIONS)
    assert (calcs.created, calcs.updated, calcs.skipped) == (0, 0, 2)


async def test_an_empty_switch_cell_creates_the_calculation_switched_off(db):
    """A hand-written content pack lists the column and leaves the cell empty:
    the calculation is created with the column's default, not refused."""
    user = await create_user(db, email="calc-blank-create@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    raw = _calc_bundle([_calc_row(blanks_as_zero=None, recalculate_daily=True)])
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    calc = await _calculation(db)
    assert (calc.blanks_as_zero, calc.recalculate_daily) == (False, True)


async def test_an_empty_switch_cell_keeps_what_the_calculation_has(db):
    """… and on an existing calculation an empty cell is no statement at all:
    it cannot clear a NOT NULL column, so the switches stay as they are."""
    from app.models.calculation import Calculation

    user = await create_user(db, email="calc-blank-update@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    db.add(
        Calculation(
            **_calc_row(description="old"),
            blanks_as_zero=True,
            recalculate_daily=True,
        )
    )
    await db.flush()

    # The empty cell must not be the row's last: the workbook reader drops
    # trailing empty cells, which would make this "a column the sheet does
    # not carry" — a different rule, tested below.
    raw = _calc_bundle([_calc_row(blanks_as_zero=None, recalculate_daily=True, description="old")])
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    calcs = next(s for s in result.sections if s.sheet == schema.SHEET_CALCULATIONS)
    assert (calcs.updated, calcs.skipped) == (0, 1)
    calc = await _calculation(db)
    assert (calc.blanks_as_zero, calc.recalculate_daily) == (True, True)


async def test_an_empty_cell_still_clears_a_column_that_may_be_empty(db):
    """The rule is about NOT NULL columns only: an export keeps its ability
    to blank a description."""
    from app.models.calculation import Calculation

    user = await create_user(db, email="calc-blank-clear@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    db.add(Calculation(**_calc_row(description="old"), recalculate_daily=True))
    await db.flush()

    raw = _calc_bundle([_calc_row(description=None, recalculate_daily=False)])
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    calc = await _calculation(db)
    assert calc.description is None
    assert calc.recalculate_daily is False  # a value in the cell is still written


async def test_a_bundle_older_than_the_switches_leaves_them_alone(db):
    from app.models.calculation import Calculation

    user = await create_user(db, email="calc-old-bundle@test.com", role="admin")
    await create_card_type(db, key="Widget", label="Widget")
    db.add(Calculation(**_calc_row(), blanks_as_zero=True, recalculate_daily=True))
    await db.flush()

    old_columns = tuple(
        c for c in _calc_section().columns if c not in ("blanks_as_zero", "recalculate_daily")
    )
    result = await apply_bundle(db, parse_bundle(_calc_bundle([_calc_row()], old_columns)), user)
    assert result.total_failed == 0, result.as_dict()
    calc = await _calculation(db)
    assert (calc.blanks_as_zero, calc.recalculate_daily) == (True, True)


async def test_archimate_mapping_round_trips(db):
    """A card type's element, a subtype's own element and a relation type's
    relationship + inverse flag are exported and land on the rows the import
    creates."""
    user = await create_user(db, email="am@test.com", role="admin")
    await create_card_type(
        db,
        key="Gadget",
        label="Gadget",
        archimate_element="node",
        subtypes=[
            {"key": "box", "label": "Box", "archimate_element": "device"},
            {"key": "plain", "label": "Plain"},
        ],
    )
    db.add(
        RelationType(
            key="gadgetFeeds",
            label="feeds",
            source_type_key="Gadget",
            target_type_key="Gadget",
            built_in=False,
            archimate_relationship="serving",
            archimate_inverse=True,
        )
    )
    await db.flush()

    raw = await build_bundle(db)
    exported = parse_bundle(raw)
    [ct_row] = [r for r in exported.rows(schema.SHEET_CARD_TYPES) if r["key"] == "Gadget"]
    assert ct_row["archimate_element"] == "node"
    [rt_row] = [r for r in exported.rows(schema.SHEET_RELATION_TYPES) if r["key"] == "gadgetFeeds"]
    assert rt_row["archimate_relationship"] == "serving"
    assert rt_row["archimate_inverse"] is True

    await db.execute(delete(RelationType).where(RelationType.key == "gadgetFeeds"))
    await db.execute(delete(CardType).where(CardType.key == "Gadget"))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    assert ct.archimate_element == "node"
    subs = {s["key"]: s for s in ct.subtypes}
    assert subs["box"]["archimate_element"] == "device"
    assert "archimate_element" not in subs["plain"]
    rt = (
        await db.execute(select(RelationType).where(RelationType.key == "gadgetFeeds"))
    ).scalar_one()
    assert (rt.archimate_relationship, rt.archimate_inverse) == ("serving", True)


async def test_a_bundle_without_archimate_columns_leaves_the_targets_mapping(db):
    """A bundle older than the mapping carries none of the three columns (and
    an empty ``archimate_inverse`` cell in a hand-built sheet): the target's
    values stay as they are, and a type new to the target lands unmapped."""
    user = await create_user(db, email="amold@test.com", role="admin")
    await create_card_type(db, key="Gadget", label="Gadget", archimate_element="node")
    db.add(
        RelationType(
            key="gadgetFeeds",
            label="feeds",
            source_type_key="Gadget",
            target_type_key="Gadget",
            built_in=False,
            archimate_relationship="serving",
            archimate_inverse=True,
        )
    )
    await db.flush()

    legacy_ct_columns = tuple(c for c in exp.CARD_TYPE_COLUMNS if c != "archimate_element")
    legacy_rt_columns = tuple(
        c for c in exp.RELATION_TYPE_COLUMNS if c not in ("archimate_relationship",)
    )
    card_type = {c: None for c in legacy_ct_columns} | {
        "key": "Gadget",
        "label": "Gadget renamed",
        "icon": "widgets",
        "color": "#123456",
        "has_hierarchy": False,
        "has_successors": False,
        "allow_card_logo": False,
        "subtypes": [],
        "hierarchy_labels": [],
        "fields_schema": [],
        "stakeholder_roles": [],
        "section_config": {},
        "reference_config": {},
        "role_permissions": {},
        "built_in": False,
        "is_hidden": False,
        "sort_order": 0,
        "translations": {},
    }
    new_type = card_type | {"key": "Fresh", "label": "Fresh"}
    rel_type = {
        "key": "gadgetFeeds",
        "label": "feeds",
        "reverse_label": None,
        "description": None,
        "source_type_key": "Gadget",
        "target_type_key": "Gadget",
        "cardinality": "n:m",
        "attributes_schema": [],
        "built_in": False,
        "is_hidden": False,
        "sort_order": 0,
        "translations": {},
        "source_visible": True,
        "source_mandatory": False,
        "target_visible": True,
        "target_mandatory": False,
        "lifecycle_enabled": False,
        "archimate_inverse": None,
    }
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (legacy_ct_columns, exp.CARD_TYPE_JSON, [card_type, new_type]),
            schema.SHEET_RELATION_TYPES: (
                # The empty inverse cell first, so it is read back as present.
                (
                    "archimate_inverse",
                    *(c for c in legacy_rt_columns if c != "archimate_inverse"),
                ),
                exp.RELATION_TYPE_JSON,
                [rel_type],
            ),
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(ct)
    assert ct.label == "Gadget renamed"
    assert ct.archimate_element == "node"
    fresh = (await db.execute(select(CardType).where(CardType.key == "Fresh"))).scalar_one()
    assert fresh.archimate_element is None
    rt = (
        await db.execute(select(RelationType).where(RelationType.key == "gadgetFeeds"))
    ).scalar_one()
    await db.refresh(rt)
    assert (rt.archimate_relationship, rt.archimate_inverse) == ("serving", True)


async def _gadget_with_subtype_elements(db):
    await create_card_type(
        db,
        key="Gadget",
        label="Gadget",
        archimate_element="node",
        subtypes=[
            {"key": "box", "label": "Box", "archimate_element": "device"},
            {"key": "plain", "label": "Plain"},
        ],
    )
    await db.flush()


def _decoded(row: dict, json_cols: frozenset[str]) -> dict:
    return {c: bundle_io.from_cell(v, is_json=c in json_cols) for c, v in row.items()}


async def _exported_gadget_row(db) -> dict:
    [row] = [
        r
        for r in parse_bundle(await build_bundle(db)).rows(schema.SHEET_CARD_TYPES)
        if r["key"] == "Gadget"
    ]
    return _decoded(row, exp.CARD_TYPE_JSON)


async def test_a_bundle_older_than_the_mapping_keeps_the_targets_subtype_elements(db):
    """A bundle without the ``archimate_element`` column carries subtypes
    without the prop: the target's subtype elements survive the whole-list
    replace, and the otherwise identical row is a skip, not an update."""
    user = await create_user(db, email="amsub@test.com", role="admin")
    await _gadget_with_subtype_elements(db)
    row = await _exported_gadget_row(db)
    legacy_columns = tuple(c for c in exp.CARD_TYPE_COLUMNS if c != "archimate_element")
    row = {k: v for k, v in row.items() if k != "archimate_element"} | {
        "subtypes": [
            {k: v for k, v in st.items() if k != "archimate_element"} for st in row["subtypes"]
        ]
    }
    raw = _make_bundle({schema.SHEET_CARD_TYPES: (legacy_columns, exp.CARD_TYPE_JSON, [row])})

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    sections = {s["sheet"]: s for s in result.as_dict()["sections"]}
    assert sections[schema.SHEET_CARD_TYPES]["updated"] == 0, result.as_dict()
    assert sections[schema.SHEET_CARD_TYPES]["skip_reasons"] == {"identical": 1}
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(ct)
    subs = {s["key"]: s for s in ct.subtypes}
    assert subs["box"]["archimate_element"] == "device"
    assert "archimate_element" not in subs["plain"]


async def test_a_bundle_older_than_the_mapping_keeps_a_subtype_element_it_carries(db):
    """Without the type-level column, a subtype that carries its own element
    keeps the bundle's value: the stored one fills only a subtype without it."""
    user = await create_user(db, email="amsubown@test.com", role="admin")
    await _gadget_with_subtype_elements(db)
    row = await _exported_gadget_row(db)
    legacy_columns = tuple(c for c in exp.CARD_TYPE_COLUMNS if c != "archimate_element")
    row = {k: v for k, v in row.items() if k != "archimate_element"} | {
        "subtypes": [
            {k: v for k, v in st.items() if k != "archimate_element"}
            | ({"archimate_element": "system-software"} if st["key"] == "box" else {})
            for st in row["subtypes"]
        ]
    }
    raw = _make_bundle({schema.SHEET_CARD_TYPES: (legacy_columns, exp.CARD_TYPE_JSON, [row])})

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(ct)
    subs = {s["key"]: s for s in ct.subtypes}
    assert subs["box"]["archimate_element"] == "system-software"
    assert "archimate_element" not in subs["plain"]


async def test_a_current_bundle_without_a_subtype_element_clears_it(db):
    """A bundle that carries the column is the authority: a subtype without the
    prop there inherits the type's element, so the stored one is dropped."""
    user = await create_user(db, email="amsubnew@test.com", role="admin")
    await _gadget_with_subtype_elements(db)
    row = await _exported_gadget_row(db)
    row = row | {
        "subtypes": [
            {k: v for k, v in st.items() if k != "archimate_element"} for st in row["subtypes"]
        ]
    }
    raw = _make_bundle(
        {schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, [row])}
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(ct)
    assert ct.archimate_element == "node"
    subs = {s["key"]: s for s in ct.subtypes}
    assert "archimate_element" not in subs["box"]


async def test_an_unknown_archimate_element_is_ignored_with_an_error_line(db):
    """A hand-built sheet with an element id outside the vocabulary (here also
    too long for the column) does not fail the import: the stored element is
    left alone and the row says why."""
    user = await create_user(db, email="ambad@test.com", role="admin")
    await _gadget_with_subtype_elements(db)
    bad = "not-an-archimate-element-" + "x" * 60
    row = await _exported_gadget_row(db) | {"archimate_element": bad, "label": "Gadget 2"}
    raw = _make_bundle(
        {schema.SHEET_CARD_TYPES: (exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON, [row])}
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    sections = {s["sheet"]: s for s in result.as_dict()["sections"]}
    errors = sections[schema.SHEET_CARD_TYPES]["errors"]
    assert any("'Gadget'" in e and bad in e for e in errors), errors
    ct = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(ct)
    assert ct.label == "Gadget 2"
    assert ct.archimate_element == "node"
    # The bundle carries the column, so its subtypes are applied as written.
    assert ct.subtypes[0]["archimate_element"] == "device"


async def test_an_unknown_archimate_relationship_is_ignored_with_an_error_line(db):
    user = await create_user(db, email="ambadrel@test.com", role="admin")
    await create_card_type(db, key="Gadget", label="Gadget")
    db.add(
        RelationType(
            key="gadgetFeeds",
            label="feeds",
            source_type_key="Gadget",
            target_type_key="Gadget",
            built_in=False,
            archimate_relationship="serving",
            archimate_inverse=True,
        )
    )
    await db.flush()
    [row] = [
        r
        for r in parse_bundle(await build_bundle(db)).rows(schema.SHEET_RELATION_TYPES)
        if r["key"] == "gadgetFeeds"
    ]
    row = _decoded(row, exp.RELATION_TYPE_JSON)
    bad = "not-a-relationship-" + "x" * 40
    row = row | {"archimate_relationship": bad, "label": "feeds into"}
    raw = _make_bundle(
        {
            schema.SHEET_RELATION_TYPES: (
                exp.RELATION_TYPE_COLUMNS,
                exp.RELATION_TYPE_JSON,
                [row],
            )
        }
    )

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    sections = {s["sheet"]: s for s in result.as_dict()["sections"]}
    errors = sections[schema.SHEET_RELATION_TYPES]["errors"]
    assert any("'gadgetFeeds'" in e and bad in e for e in errors), errors
    rt = (
        await db.execute(select(RelationType).where(RelationType.key == "gadgetFeeds"))
    ).scalar_one()
    await db.refresh(rt)
    assert rt.label == "feeds into"
    assert (rt.archimate_relationship, rt.archimate_inverse) == ("serving", True)


# ---------------------------------------------------------------------------
# Approval requirements per card type (#1494)
# ---------------------------------------------------------------------------


def _policy_type_row(columns, **overrides):
    return {c: None for c in columns} | {
        "key": "Widget",
        "label": "Widget",
        "icon": "widgets",
        "color": "#123456",
        "has_hierarchy": False,
        "has_successors": False,
        "allow_card_logo": False,
        "subtypes": [],
        "hierarchy_labels": [],
        "fields_schema": [],
        "stakeholder_roles": [],
        "section_config": {},
        "built_in": False,
        "is_hidden": False,
        "sort_order": 0,
        "translations": {},
        **overrides,
    }


def _card_type_errors(result) -> list[str]:
    [section] = [s for s in result.sections if s.sheet == schema.SHEET_CARD_TYPES]
    return section.errors


async def test_the_approval_policy_roundtrips(db):
    """Export → change on the target → re-import restores both columns; a
    second import of the same bundle is all-skip."""
    user = await create_user(db, email="policy@test.com", role="admin")
    await create_card_type(
        db,
        key="Application",
        label="Application",
        approval_requires_fields=True,
        approval_min_data_quality=70,
    )
    raw = await build_bundle(db)

    ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
    ct.approval_requires_fields = False
    ct.approval_min_data_quality = None
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert _card_type_errors(result) == []
    await db.refresh(ct)
    assert ct.approval_requires_fields is True
    assert ct.approval_min_data_quality == 70

    again = await apply_bundle(db, parse_bundle(raw), user)
    [section] = [s for s in again.sections if s.sheet == schema.SHEET_CARD_TYPES]
    assert section.updated == 0 and section.created == 0


async def test_a_bundle_without_the_policy_columns_keeps_the_target_s(db):
    """An export from before #1494 says nothing about approval: a new type is
    off, an existing type keeps its policy."""
    user = await create_user(db, email="legacy-policy@test.com", role="admin")
    await create_card_type(
        db,
        key="Gadget",
        label="Gadget",
        approval_requires_fields=True,
        approval_min_data_quality=55,
    )
    legacy = tuple(
        c
        for c in exp.CARD_TYPE_COLUMNS
        if c not in ("approval_requires_fields", "approval_min_data_quality")
    )
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                legacy,
                exp.CARD_TYPE_JSON,
                [_policy_type_row(legacy), _policy_type_row(legacy, key="Gadget", label="G")],
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    widget = (await db.execute(select(CardType).where(CardType.key == "Widget"))).scalar_one()
    assert widget.approval_requires_fields is False
    assert widget.approval_min_data_quality is None
    gadget = (await db.execute(select(CardType).where(CardType.key == "Gadget"))).scalar_one()
    await db.refresh(gadget)
    assert gadget.label == "G"
    assert gadget.approval_requires_fields is True
    assert gadget.approval_min_data_quality == 55


async def test_blank_policy_cells_never_write_null_into_the_switch(db):
    user = await create_user(db, email="blank-policy@test.com", role="admin")
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                exp.CARD_TYPE_COLUMNS,
                exp.CARD_TYPE_JSON,
                [_policy_type_row(exp.CARD_TYPE_COLUMNS)],
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert _card_type_errors(result) == []
    widget = (await db.execute(select(CardType).where(CardType.key == "Widget"))).scalar_one()
    assert widget.approval_requires_fields is False
    assert widget.approval_min_data_quality is None


async def test_spreadsheet_spellings_of_the_policy_are_read(db):
    user = await create_user(db, email="spelled-policy@test.com", role="admin")
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                exp.CARD_TYPE_COLUMNS,
                exp.CARD_TYPE_JSON,
                [
                    _policy_type_row(
                        exp.CARD_TYPE_COLUMNS,
                        approval_requires_fields="TRUE",
                        approval_min_data_quality=80.0,
                    )
                ],
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    widget = (await db.execute(select(CardType).where(CardType.key == "Widget"))).scalar_one()
    assert widget.approval_requires_fields is True
    assert widget.approval_min_data_quality == 80


async def test_an_invalid_policy_value_is_dropped_with_a_report_line(db):
    user = await create_user(db, email="bad-policy@test.com", role="admin")
    await create_card_type(
        db,
        key="Widget",
        label="Widget",
        approval_requires_fields=True,
        approval_min_data_quality=60,
    )
    raw = _make_bundle(
        {
            schema.SHEET_CARD_TYPES: (
                exp.CARD_TYPE_COLUMNS,
                exp.CARD_TYPE_JSON,
                [
                    _policy_type_row(
                        exp.CARD_TYPE_COLUMNS,
                        approval_requires_fields="perhaps",
                        approval_min_data_quality=250,
                    )
                ],
            )
        }
    )
    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    assert _card_type_errors(result) == [
        "card type 'Widget': approval_requires_fields 'perhaps' is not a boolean; ignored",
        "card type 'Widget': approval_min_data_quality 250 is not a whole number "
        "from 1 to 100; ignored",
    ]
    widget = (await db.execute(select(CardType).where(CardType.key == "Widget"))).scalar_one()
    await db.refresh(widget)
    assert widget.approval_requires_fields is True
    assert widget.approval_min_data_quality == 60


async def test_a_work_items_external_reference_survives_export_and_import(db):
    """Discussion 1525: ``external_url`` / ``external_ref`` on a work package and
    a task are plain columns of covered entity sections, so they travel by
    introspection."""
    from app.models.ppm_task import PpmTask
    from app.models.ppm_wbs import PpmWbs

    user = await create_user(db, email="ppm-ref@test.com", role="admin")
    await create_card_type(db, key="Initiative", label="Initiative")
    initiative = await create_card(db, card_type="Initiative", name="Move", user_id=user.id)
    wbs = PpmWbs(
        initiative_id=initiative.id,
        title="Build",
        external_url="https://jira.example.com/browse/ERP-1",
        external_ref="ERP-1",
    )
    db.add(wbs)
    await db.flush()
    task = PpmTask(
        initiative_id=initiative.id,
        title="Configure",
        wbs_id=wbs.id,
        external_url="https://planner.example.com/task/9",
        external_ref=None,
    )
    db.add(task)
    await db.flush()
    wbs_id, task_id = wbs.id, task.id

    raw = await build_bundle(db)
    await db.execute(delete(PpmTask))
    await db.execute(delete(PpmWbs))
    await db.flush()

    result = await apply_bundle(db, parse_bundle(raw), user)
    assert result.total_failed == 0, result.as_dict()
    db.expire_all()
    restored_wbs = (await db.execute(select(PpmWbs).where(PpmWbs.id == wbs_id))).scalar_one()
    assert (restored_wbs.external_url, restored_wbs.external_ref) == (
        "https://jira.example.com/browse/ERP-1",
        "ERP-1",
    )
    restored_task = (await db.execute(select(PpmTask).where(PpmTask.id == task_id))).scalar_one()
    assert (restored_task.external_url, restored_task.external_ref) == (
        "https://planner.example.com/task/9",
        None,
    )

    await db.refresh(user)  # expired above; the import reads the importer's role
    again = await apply_bundle(db, parse_bundle(raw), user)
    assert again.total_failed == 0, again.as_dict()
    for sheet in ("PpmWbs", "PpmTasks"):
        section = next(s for s in again.sections if s.sheet == sheet)
        assert (section.created, section.updated, section.skipped) == (0, 0, 1), sheet
