"""The append-only rule inside the workspace applier, pinned to exact values.

``test_extension_community_append_only_resolved.py`` proves a community pack
cannot attach to an administrator's rows. These pin what each applier section
reports when it refuses a row (the exact problem line, for every end it
checks), that one refused row never stops the rows after it, which columns a
created or matched row is held to, and what the run hands to the event bus —
the values the mutation run showed no test compared.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.models.card import Card
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.role import Role
from app.models.tag import CardTag, TagGroup
from app.services.event_bus import event_bus
from app.services.workspace_io import append_only as ao
from app.services.workspace_io import applier, apply_selected, schema
from app.services.workspace_io.bundle import WorkspaceBundle
from tests.conftest import (
    create_card,
    create_card_type,
    create_relation_type,
    create_role,
    create_tag,
    create_tag_group,
    create_user,
)


@pytest.fixture
async def admin(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="admin@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    await create_relation_type(db, key="relAppToITC", label="uses")
    return user


def _bundle(sheets: dict[str, list[dict]]) -> WorkspaceBundle:
    return WorkspaceBundle(manifest={"format_version": "1"}, sheets=sheets)


def _section(sheet: str) -> applier.SectionResult:
    return applier.SectionResult(sheet=sheet)


def _no_check(_result: applier.ApplyResult) -> None:
    """A check that refuses nothing, so a test can read what the run reported."""


def _relation_row(source_ref: str, target_ref: str) -> dict:
    return {
        "type": "relAppToITC",
        "source_type": "Application",
        "source_ref": source_ref,
        "target_type": "ITComponent",
        "target_ref": target_ref,
    }


# ── what a pending card event hands to the event bus ────────────────────────


class TestPendingCardEvent:
    async def test_publish_passes_every_value_through(self, monkeypatch):
        calls: list[tuple[tuple, dict]] = []

        async def spy(*args, **kwargs):
            calls.append((args, kwargs))

        monkeypatch.setattr(event_bus, "publish", spy)
        card_id, user_id = uuid.uuid4(), uuid.uuid4()
        data = {"id": str(card_id), "type": "Application", "name": "Mine"}
        session = object()
        event = applier.PendingCardEvent(
            event_type="card.created", data=data, card_id=card_id, user_id=user_id
        )

        await event.publish(session)

        assert calls == [
            (
                ("card.created", data),
                {"db": session, "card_id": card_id, "user_id": user_id},
            )
        ]
        assert calls[0][1]["db"] is session

    async def test_the_run_publishes_with_its_own_session(self, db, admin, monkeypatch):
        calls: list[dict] = []

        async def spy(*args, **kwargs):
            calls.append({"event_type": args[0], "data": args[1], **kwargs})

        monkeypatch.setattr(event_bus, "publish", spy)
        result = await apply_selected(
            db,
            _bundle({schema.SHEET_CARDS: [{"type": "Application", "name": "Mine"}]}),
            admin,
            sheets={schema.SHEET_CARDS},
            dry_run=False,
        )

        assert result.sections[0].created == 1
        card = (await db.execute(select(Card).where(Card.name == "Mine"))).scalar_one()
        created = [c for c in calls if c["event_type"] == "card.created"]
        assert len(created) == 1
        assert created[0]["db"] is db
        assert created[0]["card_id"] == card.id
        assert created[0]["user_id"] == admin.id
        assert created[0]["data"] == {"id": str(card.id), "type": "Application", "name": "Mine"}


# ── the result ──────────────────────────────────────────────────────────────


class TestApplyResultProblems:
    def test_reports_the_first_fifty_problems_under_their_key(self):
        result = applier.ApplyResult(dry_run=True)
        result.append_only_problems = [f"p{i}" for i in range(60)]
        report = result.as_dict()
        assert report["append_only_problems"] == [f"p{i}" for i in range(50)]
        # A copy: the report cannot change the result it was read from.
        report["append_only_problems"].append("extra")
        assert len(result.append_only_problems) == 60

    def test_a_run_without_problems_carries_no_key(self):
        assert "append_only_problems" not in applier.ApplyResult(dry_run=True).as_dict()


class TestAppendOnlyNeedsACheck:
    async def test_the_refusal_says_why(self, db, admin):
        with pytest.raises(ValueError) as refused:
            await apply_selected(
                db, _bundle({}), admin, sheets=set(), dry_run=True, append_only=True
            )
        assert str(refused.value) == "an append-only run needs a check that refuses its problems"


# ── one id map for the whole run ────────────────────────────────────────────


class TestOneIdMap:
    async def test_a_relation_reaches_a_card_created_this_run_by_its_source_id(self, db, admin):
        app_src, itc_src = str(uuid.uuid4()), str(uuid.uuid4())
        bundle = _bundle(
            {
                schema.SHEET_CARDS: [
                    {"type": "Application", "name": "Billing", "source_id": app_src},
                    {"type": "ITComponent", "name": "Postgres", "source_id": itc_src},
                ],
                # The refs no longer match any name: only the ids the Cards
                # pass recorded can resolve the two ends.
                schema.SHEET_RELATIONS: [
                    {
                        **_relation_row("Old billing name", "Old postgres name"),
                        "source_card_id": app_src,
                        "target_card_id": itc_src,
                    }
                ],
            }
        )
        result = await apply_selected(
            db,
            bundle,
            admin,
            sheets={schema.SHEET_CARDS, schema.SHEET_RELATIONS},
            dry_run=False,
        )
        by_sheet = {s.sheet: s for s in result.sections}
        assert by_sheet[schema.SHEET_CARDS].created == 2
        assert by_sheet[schema.SHEET_RELATIONS].created == 1
        assert by_sheet[schema.SHEET_RELATIONS].conflict == 0
        rel = (await db.execute(select(Relation))).scalar_one()
        billing = (await db.execute(select(Card).where(Card.name == "Billing"))).scalar_one()
        assert rel.source_id == billing.id


# ── categories ──────────────────────────────────────────────────────────────


class TestCategoriesUnderAppendOnly:
    async def test_a_category_is_created_inside_an_append_only_run(self, db, admin):
        sr = _section(schema.SHEET_CARD_TYPE_CATEGORIES)
        bundle = _bundle(
            {
                schema.SHEET_CARD_TYPE_CATEGORIES: [
                    {"key": "Controls", "label": "Controls", "built_in": True}
                ]
            }
        )
        with ao.append_only_run(True):
            await applier._apply_card_type_categories(db, bundle, sr, True)
        assert sr.created == 1
        assert sr.failed == 0


# ── relation types ──────────────────────────────────────────────────────────


class TestRelationTypesUnderAppendOnly:
    ROW = {
        "key": "relControlToApp",
        "label": "guards",
        "source_type_key": "Application",
        "target_type_key": "ITComponent",
        "built_in": True,
        "source_mandatory": True,
        "target_mandatory": True,
    }

    async def test_a_created_relation_type_is_never_built_in_or_mandatory(self, db, admin):
        sr = _section(schema.SHEET_RELATION_TYPES)
        with ao.append_only_run(True):
            await applier._apply_relation_types(
                db, _bundle({schema.SHEET_RELATION_TYPES: [dict(self.ROW)]}), sr, True
            )
        assert sr.created == 1
        rt = (
            await db.execute(select(RelationType).where(RelationType.key == "relControlToApp"))
        ).scalar_one()
        # The model's own default for built_in is True: only the clamp keeps
        # a pack's relation type deletable.
        assert rt.built_in is False
        assert rt.source_mandatory is False
        assert rt.target_mandatory is False

    async def test_a_matched_relation_type_ignores_the_clamped_columns(self, db, admin):
        rt = await create_relation_type(db, key="relControlToApp", label="guards", built_in=True)
        rt.source_mandatory = True
        rt.target_mandatory = True
        await db.flush()
        sr = _section(schema.SHEET_RELATION_TYPES)
        row = {k: v for k, v in self.ROW.items() if k not in ("source_type_key", "target_type_key")}
        row.update(source_type_key="Application", target_type_key="ITComponent")
        with ao.append_only_run(True):
            await applier._apply_relation_types(
                db, _bundle({schema.SHEET_RELATION_TYPES: [row]}), sr, True
            )
        assert (sr.created, sr.updated, sr.skipped) == (0, 0, 1)
        assert sr.skip_reasons == {"identical": 1}
        rt = (
            await db.execute(select(RelationType).where(RelationType.key == "relControlToApp"))
        ).scalar_one()
        assert rt.source_mandatory is True


# ── config sections ─────────────────────────────────────────────────────────


def _config_section(sheet: str) -> schema.ConfigSection:
    return next(s for s in schema.CONFIG_SECTIONS if s.sheet == sheet)


class TestConfigSectionsUnderAppendOnly:
    async def test_a_section_with_no_references_creates_its_rows(self, db, admin):
        # Roles name nothing a ledger holds; under a ledger the applier still
        # creates the row instead of failing on a missing reference table.
        assert schema.SHEET_ROLES not in ao.CONFIG_REFERENCES
        sr = _section(schema.SHEET_ROLES)
        bundle = _bundle(
            {schema.SHEET_ROLES: [{"key": "auditor", "label": "Auditor", "permissions": {}}]}
        )
        with ao.append_only_run(True) as ledger:
            await applier._make_config_applier(_config_section(schema.SHEET_ROLES))(
                db, bundle, sr, True
            )
        assert sr.created == 1
        assert ledger.problems == []
        assert (
            await db.execute(select(Role).where(Role.key == "auditor"))
        ).scalar_one_or_none() is not None

    async def test_every_refused_row_is_reported_not_only_the_first(self, db, admin):
        sr = _section(schema.SHEET_STAKEHOLDER_ROLES)
        bundle = _bundle(
            {
                schema.SHEET_STAKEHOLDER_ROLES: [
                    {"card_type_key": "Application", "key": "owner", "label": "Owner"},
                    {"card_type_key": "ITComponent", "key": "steward", "label": "Steward"},
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            await applier._make_config_applier(_config_section(schema.SHEET_STAKEHOLDER_ROLES))(
                db, bundle, sr, True
            )
        assert sr.created == 0
        assert ledger.problems == [
            "StakeholderRoles row 1: would attach to the existing card type 'Application', "
            "which this pack did not create",
            "StakeholderRoles row 2: would attach to the existing card type 'ITComponent', "
            "which this pack did not create",
        ]


# ── tag groups and tags ─────────────────────────────────────────────────────


class TestTagsUnderAppendOnly:
    async def test_a_matched_tag_group_ignores_its_mandatory_flag(self, db, admin):
        await create_tag_group(db, name="ISO", mode="multi", mandatory=True)
        sr = _section(schema.SHEET_TAG_GROUPS)
        bundle = _bundle(
            {schema.SHEET_TAG_GROUPS: [{"name": "ISO", "mode": "multi", "mandatory": True}]}
        )
        with ao.append_only_run(True):
            await applier._apply_tag_groups(db, bundle, sr, True)
        assert (sr.created, sr.updated, sr.skipped) == (0, 0, 1)
        assert sr.skip_reasons == {"identical": 1}
        group = (await db.execute(select(TagGroup).where(TagGroup.name == "ISO"))).scalar_one()
        assert group.mandatory is True

    async def test_a_created_tag_group_is_never_mandatory(self, db, admin):
        sr = _section(schema.SHEET_TAG_GROUPS)
        bundle = _bundle(
            {schema.SHEET_TAG_GROUPS: [{"name": "NIST", "mode": "multi", "mandatory": True}]}
        )
        with ao.append_only_run(True) as ledger:
            await applier._apply_tag_groups(db, bundle, sr, True)
        group = (await db.execute(select(TagGroup).where(TagGroup.name == "NIST"))).scalar_one()
        assert group.mandatory is False
        assert ledger.created(ao.TAG_GROUP, group.id)

    async def test_every_tag_on_an_existing_group_is_reported(self, db, admin):
        await create_tag_group(db, name="ISO", mode="multi")
        await create_tag_group(db, name="NIST", mode="multi")
        sr = _section(schema.SHEET_TAGS)
        bundle = _bundle(
            {
                schema.SHEET_TAGS: [
                    {"group_name": "ISO", "name": "A.5"},
                    {"group_name": "NIST", "name": "AC-1"},
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            await applier._apply_tags(db, bundle, sr, True)
        assert sr.created == 0
        assert ledger.problems == [
            "Tags row 1: would attach to the existing tag group 'ISO', "
            "which this pack did not create",
            "Tags row 2: would attach to the existing tag group 'NIST', "
            "which this pack did not create",
        ]


# ── cards ───────────────────────────────────────────────────────────────────


class TestCardsUnderAppendOnly:
    async def test_every_parent_the_pack_did_not_create_is_named(self, db, admin):
        await create_card(db, name="SAP ERP")
        await db.flush()
        sr = _section(schema.SHEET_CARDS)
        bundle = _bundle(
            {
                schema.SHEET_CARDS: [
                    {"type": "Application", "name": "Planted", "parent_path": "SAP ERP"},
                    {"type": "Application", "name": "Other planted", "parent_path": "SAP ERP"},
                    {"type": "ITComponent", "name": "Mine", "parent_path": "Box"},
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            await applier._make_cards_applier(admin)(db, bundle, sr, True)
        assert ledger.problems == [
            "Cards row 1: would attach to the existing card 'SAP ERP' as its parent, "
            "which this pack did not create",
            "Cards row 2: would attach to the existing card 'SAP ERP' as its parent, "
            "which this pack did not create",
            "Cards row 3: would attach to the existing card 'Box' as its parent, "
            "which this pack did not create",
        ]
        assert sr.created == 0


# ── card tags ───────────────────────────────────────────────────────────────


class TestCardTagsUnderAppendOnly:
    async def _setup(self, db):
        mine = await create_card(db, name="Mine")
        also_mine = await create_card(db, name="Also mine")
        group = await create_tag_group(db, name="Classification", mode="multi")
        public = await create_tag(db, group=group, name="Public")
        await db.flush()
        return mine, also_mine, public

    async def test_an_existing_tag_on_the_packs_own_card_is_refused(self, db, admin):
        mine, _also_mine, _public = await self._setup(db)
        sr = _section(schema.SHEET_CARD_TAGS)
        bundle = _bundle(
            {
                schema.SHEET_CARD_TAGS: [
                    {
                        "card_type": "Application",
                        "card_ref": "Mine",
                        "group_name": "Classification",
                        "tag_name": "Public",
                    }
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            ledger.record(ao.CARD, mine.id)
            await applier._apply_card_tags(db, bundle, sr, True)
        assert ledger.problems == [
            "CardTags row 1: would attach to the existing tag 'Public', "
            "which this pack did not create"
        ]
        assert sr.created == 0
        links = (await db.execute(select(CardTag).where(CardTag.card_id == mine.id))).all()
        assert links == []

    async def test_every_refused_link_is_reported(self, db, admin):
        mine, also_mine, _public = await self._setup(db)
        sr = _section(schema.SHEET_CARD_TAGS)
        row = {"card_type": "Application", "group_name": "Classification", "tag_name": "Public"}
        bundle = _bundle(
            {
                schema.SHEET_CARD_TAGS: [
                    {**row, "card_ref": "Mine"},
                    {**row, "card_ref": "Also mine"},
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            ledger.record(ao.CARD, mine.id)
            ledger.record(ao.CARD, also_mine.id)
            await applier._apply_card_tags(db, bundle, sr, True)
        assert [p.split(":")[0] for p in ledger.problems] == ["CardTags row 1", "CardTags row 2"]
        assert sr.created == 0


# ── relations ───────────────────────────────────────────────────────────────


class TestRelationsUnderAppendOnly:
    async def test_an_existing_target_is_named_and_refused(self, db, admin):
        mine = await create_card(db, name="Mine")
        await create_card(db, card_type="ITComponent", name="Oracle DB")
        await db.flush()
        sr = _section(schema.SHEET_RELATIONS)
        bundle = _bundle({schema.SHEET_RELATIONS: [_relation_row("Mine", "Oracle DB")]})
        with ao.append_only_run(True) as ledger:
            ledger.record(ao.CARD, mine.id)
            await applier._apply_relations(db, bundle, sr, True)
        assert ledger.problems == [
            "Relations row 1: would attach to the existing card 'Oracle DB', "
            "which this pack did not create"
        ]
        assert sr.created == 0
        assert (await db.execute(select(Relation))).scalars().all() == []

    async def test_every_refused_relation_is_reported(self, db, admin):
        mine = await create_card(db, name="Mine")
        await create_card(db, card_type="ITComponent", name="Oracle DB")
        await create_card(db, card_type="ITComponent", name="Redis")
        await db.flush()
        sr = _section(schema.SHEET_RELATIONS)
        bundle = _bundle(
            {
                schema.SHEET_RELATIONS: [
                    _relation_row("Mine", "Oracle DB"),
                    _relation_row("Mine", "Redis"),
                ]
            }
        )
        with ao.append_only_run(True) as ledger:
            ledger.record(ao.CARD, mine.id)
            await applier._apply_relations(db, bundle, sr, True)
        assert ledger.problems == [
            "Relations row 1: would attach to the existing card 'Oracle DB', "
            "which this pack did not create",
            "Relations row 2: would attach to the existing card 'Redis', "
            "which this pack did not create",
        ]
        assert sr.created == 0


# ── the ledger and the clamp themselves ─────────────────────────────────────


class TestLedger:
    def test_require_answers_whether_the_run_created_it(self):
        ledger = ao.AppendOnlyLedger()
        ledger.record(ao.CARD, "made-here")
        assert ledger.require(ao.CARD, "made-here", row="Cards row 1", label="Mine") is True
        assert ledger.require(ao.CARD, "theirs", row="Cards row 2", label="Theirs") is False
        assert ledger.problems == [
            "Cards row 2: would attach to the existing card 'Theirs', "
            "which this pack did not create"
        ]

    def test_clamp_leaves_a_sheet_without_clamped_columns_alone(self):
        data = {"name": "Calc", "formula": "1"}
        with ao.append_only_run(True):
            ao.clamp(schema.SHEET_CALCULATIONS, data, created=True)
            ao.clamp(schema.SHEET_CALCULATIONS, data, created=False)
        assert data == {"name": "Calc", "formula": "1"}
