"""Append-only, held on what the engine resolved.

A community pack passes the data-only limits by naming only rows of its own
sheets; the importer then resolves those names its own way (case-insensitive
match to existing rows, its own ``parent_path`` split). Every row the run
creates may therefore attach only to instances the SAME run created, decided
on the ids the engine resolved (``workspace_io.append_only``).
"""

from __future__ import annotations

import json

import pytest
from sqlalchemy import func, select

from app.models.calculation import Calculation
from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.tag import CardTag, Tag
from app.services.data_quality import calc_data_quality_breakdown
from app.services.event_bus import event_bus
from app.services.extensions.bundle import read_bundle
from app.services.extensions.content_pack import (
    AppendOnlyError,
    apply_content,
    load_content_from_zip,
    preview_content,
)
from app.services.workspace_io import WorkspaceBundle, apply_selected
from app.services.workspace_io import append_only as ao
from tests.conftest import (
    create_card,
    create_card_type,
    create_relation_type,
    create_role,
    create_tag,
    create_tag_group,
    create_user,
)
from tests.teax_helpers import build_teax, make_keypair, trust_community_key


@pytest.fixture
async def admin(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="admin@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_card_type(db, key="Organization", label="Organization", has_hierarchy=True)
    await create_relation_type(db, key="relAppToITC", label="uses")
    return user


def _signed_sheets(tmp_path, monkeypatch, content: dict, key="community-mallory--helper"):
    """Sign ``content`` with a throwaway community key; read it the way install does."""
    private, public_key = make_keypair()
    trust_community_key(monkeypatch, public_key)
    path = tmp_path / "pack.teax"
    path.write_bytes(
        build_teax(private, key=key, files={"content/pack.json": json.dumps(content).encode()})
    )
    bundle = read_bundle(path, core_version="9.0.0")
    assert bundle.origin == "community"
    return load_content_from_zip(path, bundle.manifest)


async def _count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


class TestAttachingToExistingRows:
    async def test_links_tags_and_parents_on_an_administrators_rows_are_refused(
        self, db, admin, tmp_path, monkeypatch
    ):
        sap = await create_card(db, name="SAP ERP", description="Ours")
        await create_card(db, card_type="ITComponent", name="Oracle DB")
        group = await create_tag_group(db, name="Data Classification", mode="single")
        await create_tag(db, group=group, name="Public")
        await create_tag(db, group=group, name="Confidential", cards=[sap])
        await db.flush()
        # Names the administrator's rows with no other column: each passes the
        # name-based checker because the pack "ships" a row of that name.
        content = {
            "TagGroups": [{"name": "Data Classification"}],
            "Tags": [{"group_name": "Data Classification", "name": "Pwned-by-pack"}],
            "Cards": [
                {"type": "Application", "name": "sap erp"},
                {"type": "ITComponent", "name": "Oracle DB"},
                {"type": "Application", "name": "Planted child", "parent_path": "sap erp"},
            ],
            "CardTags": [
                {
                    "card_type": "Application",
                    "card_ref": "sap erp",
                    "group_name": "Data Classification",
                    "tag_name": "Public",
                }
            ],
            "Relations": [
                {
                    "type": "relAppToITC",
                    "source_type": "Application",
                    "source_ref": "sap erp",
                    "target_type": "ITComponent",
                    "target_ref": "Oracle DB",
                }
            ],
        }
        sheets = _signed_sheets(tmp_path, monkeypatch, content)
        tags_before = await _count(db, Tag)
        links_before = await _count(db, CardTag)

        with pytest.raises(AppendOnlyError) as preview:
            await preview_content(db, sheets, admin, append_only=True)
        message = str(preview.value)
        assert "Tags row 1: would attach to the existing tag group 'Data Classification'" in (
            message
        )
        assert "Cards row 3: would attach to the existing card 'sap erp' as its parent" in message
        assert "CardTags row 1: would attach to the existing card 'sap erp'" in message
        assert "Relations row 1: would attach to the existing card 'sap erp'" in message

        # The preview left nothing behind.
        assert await _count(db, Relation) == 0
        assert await _count(db, Tag) == tags_before
        assert await _count(db, CardTag) == links_before
        planted = await db.execute(select(Card).where(Card.name == "Planted child"))
        assert planted.scalar_one_or_none() is None
        # The real apply is refused before its commit (the job rolls back).
        with pytest.raises(AppendOnlyError, match="Relations row 1"):
            await apply_content(db, sheets, admin, append_only=True)

    async def test_a_parent_path_the_importer_splits_differently_is_refused(
        self, db, admin, tmp_path, monkeypatch
    ):
        # The checker reads "Group/Finance" as one name (a decoy the pack
        # ships); the importer resolves it to the administrator's Group > Finance.
        group = await create_card(db, card_type="Organization", name="Group")
        await create_card(db, card_type="Organization", name="Finance", parent_id=group.id)
        await db.flush()
        content = {
            "Cards": [
                {"type": "Organization", "name": "Group/Finance"},
                {"type": "Organization", "name": "Planted", "parent_path": "Group/Finance"},
            ]
        }
        sheets = _signed_sheets(tmp_path, monkeypatch, content, key="community-mallory--org")
        with pytest.raises(AppendOnlyError, match="Cards row 2: would attach to the existing"):
            await preview_content(db, sheets, admin, append_only=True)
        planted = await db.execute(select(Card).where(Card.name == "Planted"))
        assert planted.scalar_one_or_none() is None
        with pytest.raises(AppendOnlyError, match="Cards row 2"):
            await apply_content(db, sheets, admin, append_only=True)

    async def test_a_stakeholder_role_on_an_existing_card_type_is_refused(self, db, admin):
        sheets = {
            "StakeholderRoles": [
                {
                    "card_type_key": "Application",
                    "key": "responsible",
                    "label": "Responsible",
                    "permissions": {"card.edit": True},
                }
            ]
        }
        with pytest.raises(
            AppendOnlyError,
            match="StakeholderRoles row 1: would attach to the existing card type 'Application'",
        ):
            await preview_content(db, sheets, admin, append_only=True)

    async def test_a_vendor_pack_keeps_the_normal_upsert(self, db, admin):
        await create_card(db, name="SAP ERP")
        await db.flush()
        sheets = {"Cards": [{"type": "Application", "name": "Child", "parent_path": "SAP ERP"}]}
        result = await apply_content(db, sheets, admin)
        assert result.sections[0].created == 1
        child = (await db.execute(select(Card).where(Card.name == "Child"))).scalar_one()
        assert child.parent_id is not None


class TestWhatAPackMayDo:
    PACK = {
        "CardTypes": [{"key": "Control", "label": "Control"}],
        "StakeholderRoles": [{"card_type_key": "Control", "key": "owner", "label": "Owner"}],
        "TagGroups": [{"name": "ISO", "mode": "multi"}],
        "Tags": [{"group_name": "ISO", "name": "A.5"}],
        "Cards": [
            {"type": "Control", "name": "Root"},
            {"type": "Control", "name": "Leaf", "parent_path": "Root"},
            {"type": "Application", "name": "Vault"},
        ],
        "CardTags": [
            {"card_type": "Control", "card_ref": "Root", "group_name": "ISO", "tag_name": "A.5"}
        ],
        "Relations": [
            {
                "type": "relAppToITC",
                "source_type": "Application",
                "source_ref": "Vault",
                "target_type": "ITComponent",
                "target_ref": "Store",
            }
        ],
    }

    async def test_everything_attached_to_what_the_run_created_applies(self, db, admin):
        sheets = json.loads(json.dumps(self.PACK))
        sheets["Cards"].append({"type": "ITComponent", "name": "Store"})
        result = await apply_content(db, sheets, admin, append_only=True)
        assert result.append_only_problems == []
        created = {s.sheet: s.created for s in result.sections}
        assert created["Cards"] == 4 and created["Relations"] == 1 and created["CardTags"] == 1
        assert created["StakeholderRoles"] == 1
        # A new card of an existing type, and a relation of an existing
        # relation type, are fine: the type is vocabulary, not data.
        assert await _count(db, Relation) == 1

        # A re-install meets only identical rows and stays a no-op.
        again = await apply_content(db, json.loads(json.dumps(sheets)), admin, append_only=True)
        assert again.append_only_problems == []
        assert sum(s.created + s.updated + s.conflict for s in again.sections) == 0

    async def test_a_later_version_cannot_link_to_what_an_earlier_one_created(self, db, admin):
        first = {
            "Cards": [{"type": "Application", "name": "A"}, {"type": "ITComponent", "name": "B"}]
        }
        await apply_content(db, first, admin, append_only=True)
        second = {
            **first,
            "Relations": [
                {
                    "type": "relAppToITC",
                    "source_type": "Application",
                    "source_ref": "A",
                    "target_type": "ITComponent",
                    "target_ref": "B",
                }
            ],
        }
        with pytest.raises(AppendOnlyError, match="Relations row 1"):
            await preview_content(db, second, admin, append_only=True)


class TestRequiredBuiltinAttributes:
    """#1532 stores a type's required Description / Lifecycle / Subtype in its
    ``section_config.__required``. A pack's ``CardTypes`` row that matches an
    existing type is compared, never applied, so it cannot set one there; a
    type the pack creates is its own and may."""

    async def test_a_matched_type_is_refused_not_made_to_require_a_built_in(self, db, admin):
        card = await create_card(db, name="SAP ERP")
        sheets = {
            "CardTypes": [
                {
                    "key": "Application",
                    "label": "Application",
                    "section_config": {"__required": ["description", "lifecycle"]},
                }
            ]
        }
        with pytest.raises(AppendOnlyError, match="CardTypes: 1 existing row"):
            await preview_content(db, sheets, admin, append_only=True)
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        await db.refresh(ct)
        assert ct.section_config.get("__required") is None
        assert (await calc_data_quality_breakdown(db, card)).blocked_by_required_builtins == []
        # The real apply refuses it too (its caller then rolls the run back).
        with pytest.raises(AppendOnlyError, match="CardTypes: 1 existing row"):
            await apply_content(db, sheets, admin, append_only=True)

    async def test_the_packs_own_type_may_require_its_built_ins(self, db, admin):
        sheets = {
            "CardTypes": [
                {
                    "key": "Control",
                    "label": "Control",
                    "subtypes": [{"key": "preventive", "label": "Preventive"}],
                    "section_config": {"__required": ["description", "subtype"]},
                }
            ],
            "Cards": [{"type": "Control", "name": "Backups"}],
        }
        result = await apply_content(db, json.loads(json.dumps(sheets)), admin, append_only=True)
        assert result.append_only_problems == []
        ct = (await db.execute(select(CardType).where(CardType.key == "Control"))).scalar_one()
        assert ct.section_config["__required"] == ["description", "subtype"]
        made = (await db.execute(select(Card).where(Card.name == "Backups"))).scalar_one()
        breakdown = await calc_data_quality_breakdown(db, made)
        assert breakdown.blocked_by_required_builtins == ["description", "subtype"]
        # A re-install stays a no-op.
        again = await apply_content(db, sheets, admin, append_only=True)
        assert sum(s.created + s.updated + s.conflict for s in again.sections) == 0


class TestRefusedByDefault:
    def test_only_the_community_sheets_report(self):
        from app.services.extensions.bundle import COMMUNITY_CONTENT_SHEETS

        assert ao.APPEND_ONLY_SECTIONS == COMMUNITY_CONTENT_SHEETS

    async def test_a_sheet_that_does_not_report_is_refused(self, db, admin):
        bundle = WorkspaceBundle(
            manifest={"format_version": "1"},
            sheets={
                "Calculations": [
                    {
                        "name": "Calc",
                        "target_type_key": "Application",
                        "target_field_key": "x",
                        "formula": "1",
                    }
                ]
            },
        )
        result = await apply_selected(
            db,
            bundle,
            admin,
            sheets={"Calculations"},
            dry_run=True,
            check=lambda _result: None,
            append_only=True,
        )
        assert result.append_only_problems == [
            "Calculations: this sheet cannot be applied by an append-only pack"
        ]
        assert result.sections == []
        assert await _count(db, Calculation) == 0

    async def test_an_append_only_run_needs_a_check(self, db, admin):
        bundle = WorkspaceBundle(manifest={"format_version": "1"}, sheets={})
        with pytest.raises(ValueError, match="needs a check"):
            await apply_selected(db, bundle, admin, sheets=set(), dry_run=True, append_only=True)


class TestNoEventBeforeTheRunStands:
    async def test_a_refused_apply_publishes_no_card_event(self, db, admin, monkeypatch):
        await create_card(db, name="Theirs")
        await db.flush()
        published: list[str] = []
        original = event_bus.publish

        async def spy(event_type, data, *args, **kwargs):
            published.append(event_type)
            return await original(event_type, data, *args, **kwargs)

        monkeypatch.setattr(event_bus, "publish", spy)
        sheets = {
            "Cards": [
                {"type": "Application", "name": "Mine"},
                {"type": "Application", "name": "Child", "parent_path": "Theirs"},
            ]
        }
        with pytest.raises(AppendOnlyError):
            await apply_content(db, sheets, admin, append_only=True)
        assert "card.created" not in published

    async def test_an_apply_that_stands_publishes_its_card_events(self, db, admin, monkeypatch):
        published: list[str] = []
        original = event_bus.publish

        async def spy(event_type, data, *args, **kwargs):
            published.append(event_type)
            return await original(event_type, data, *args, **kwargs)

        monkeypatch.setattr(event_bus, "publish", spy)
        await apply_content(db, {"Cards": [{"type": "Application", "name": "Mine"}]}, admin)
        assert published.count("card.created") == 1

    def test_stakeholder_role_model_is_the_config_section(self):
        # The reference table names the sheets the generic config applier
        # holds to the rule; each must exist in the engine's registry.
        from app.services.workspace_io import schema

        sheets = {sec.sheet: sec.model for sec in schema.CONFIG_SECTIONS}
        assert set(ao.CONFIG_REFERENCES) <= set(sheets)
        assert sheets["StakeholderRoles"] is StakeholderRoleDefinition
