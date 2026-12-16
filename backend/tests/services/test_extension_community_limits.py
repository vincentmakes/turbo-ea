"""What a community pack may not do beyond its own rows.

The data-only limits of a ``community-*`` pack, as the security review of the
tier found them missing: columns whose effect reaches beyond the row (refused
by the checker, clamped by the engine), field contributions to existing card
types (no required field, no data-quality weight, no placement, ``comm_``
keys, short plain labels), size and row caps, the manifest's own text, and
the quarantine of a pack that failed verification.
"""

from __future__ import annotations

import json
import zipfile

import pytest
from sqlalchemy import select

from app.models.card import Card
from app.models.card_type import CardType
from app.models.compliance_regulation import ComplianceRegulation
from app.models.ea_principle import EAPrinciple
from app.models.extension import Extension
from app.models.relation_type import RelationType
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.tag import TagGroup
from app.services.card_completeness import missing_mandatory
from app.services.data_quality import calc_data_quality, calc_data_quality_breakdown
from app.services.extensions import bundle as bundle_mod
from app.services.extensions.bundle import (
    COMMUNITY_MAX_ROWS,
    BundleError,
    community_problems,
    read_bundle,
)
from app.services.extensions.content_pack import apply_content, preview_content
from app.services.extensions.field_contributions import (
    apply_field_contributions,
    apply_subtype_contributions,
    contributions_live,
    heal_contributions,
)
from app.services.extensions.installer import extract_bundle_to_dir
from app.services.extensions.loader import load_extensions
from app.services.extensions.update_announce import build_update_digest
from tests.conftest import create_card, create_card_type, create_role, create_user
from tests.teax_helpers import build_manifest, build_teax, make_keypair, trust_community_key

KEY = "community-mallory--helper"
CORE = "9.0.0"


@pytest.fixture
async def admin(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="admin@test.com", role="admin")
    await create_card_type(
        db,
        key="Application",
        label="Application",
        fields_schema=[
            {"section": "General", "fields": [{"key": "owner", "label": "Owner", "type": "text"}]}
        ],
    )
    return user


@pytest.fixture
def community(monkeypatch):
    private, public_key = make_keypair()
    trust_community_key(monkeypatch, public_key)
    return private


def manifest(**overrides) -> dict:
    base = {
        "key": KEY,
        "name": "Helper",
        "version": "1.0.0",
        "capabilities": ["content"],
        "content": ["content/pack.json"],
    }
    return {**base, **overrides}


def problems_for(content: dict | None = None, **overrides) -> list[str]:
    raw = json.dumps(content or {"Cards": []}).encode()
    return community_problems(manifest(**overrides), ["content/pack.json"], lambda _r: raw)


# ---------------------------------------------------------------------------
# B. Columns with workspace-wide effect
# ---------------------------------------------------------------------------

HOSTILE_ROWS = {
    "CardTypes": [{"key": "Trap", "label": "Trap", "built_in": True}],
    "RelationTypes": [
        {
            "key": "relTrap",
            "label": "must have",
            "reverse_label": "x",
            "source_type_key": "Application",
            "target_type_key": "Trap",
            "source_mandatory": True,
            "target_mandatory": True,
        }
    ],
    "TagGroups": [{"name": "Trap group", "mode": "single", "mandatory": True}],
    "Tags": [{"group_name": "Trap group", "name": "t"}],
    "Cards": [{"type": "Application", "name": "Looks approved", "approval_status": "APPROVED"}],
}


class TestWorkspaceWideColumns:
    def test_the_checker_refuses_each_one_readably(self):
        assert problems_for(HOSTILE_ROWS) == [
            "CardTypes row 1: a community pack may not set built_in to True "
            "(allowed: absent or False)",
            "Cards row 1: a community pack may not set approval_status to 'APPROVED' "
            "(allowed: absent or '' / 'DRAFT')",
            "RelationTypes row 1: a community pack may not set source_mandatory to True "
            "(allowed: absent or False)",
            "RelationTypes row 1: a community pack may not set target_mandatory to True "
            "(allowed: absent or False)",
            "TagGroups row 1: a community pack may not set mandatory to True "
            "(allowed: absent or False)",
        ]

    def test_role_permissions_on_a_card_type_are_refused(self):
        rows = {"CardTypes": [{"key": "T", "label": "T", "role_permissions": {"viewer": {}}}]}
        (problem,) = problems_for(rows)
        assert problem.startswith("CardTypes row 1: a community pack may not set role_permissions")

    def test_principles_and_regulations_are_clamped_not_refused(self):
        rows = {
            "Principles": [{"title": "P", "is_active": True}],
            "ComplianceRegs": [{"key": "k", "label": "K", "is_enabled": True}],
        }
        assert problems_for(rows) == []

    def test_install_refuses_the_hostile_pack(self, tmp_path, community):
        files = {"content/pack.json": json.dumps(HOSTILE_ROWS).encode()}
        path = tmp_path / "pack.teax"
        path.write_bytes(build_teax(community, key=KEY, files=files))
        with pytest.raises(BundleError, match="may not set built_in to True"):
            read_bundle(path, core_version=CORE)

    async def test_the_engine_clamps_what_a_checker_let_through(self, db, admin):
        """A parse differential cannot slip one through: applied straight to
        the engine, every such column lands at its harmless value."""
        card = await create_card(db, name="SAP ERP")
        assert (await missing_mandatory(db, card))["relations"] == []

        result = await apply_content(db, HOSTILE_ROWS, admin, append_only=True)
        assert sum(s.created for s in result.sections) == 5

        trap = (await db.execute(select(CardType).where(CardType.key == "Trap"))).scalar_one()
        assert trap.built_in is False
        rel = (
            await db.execute(select(RelationType).where(RelationType.key == "relTrap"))
        ).scalar_one()
        assert (rel.source_mandatory, rel.target_mandatory) == (False, False)
        group = (
            await db.execute(select(TagGroup).where(TagGroup.name == "Trap group"))
        ).scalar_one()
        assert group.mandatory is False
        made = (await db.execute(select(Card).where(Card.name == "Looks approved"))).scalar_one()
        assert made.approval_status == "DRAFT"
        # The administrator's card can still be approved as before.
        missing = await missing_mandatory(db, card)
        assert missing["relations"] == [] and missing["tag_groups"] == []

    async def test_an_admin_activating_a_clamped_row_keeps_a_reinstall_a_no_op(self, db, admin):
        rows = {
            "Principles": [{"title": "Reuse first", "is_active": True}],
            "ComplianceRegs": [{"key": "iso", "label": "ISO", "is_enabled": True}],
        }
        await apply_content(db, rows, admin, append_only=True)
        principle = (
            await db.execute(select(EAPrinciple).where(EAPrinciple.title == "Reuse first"))
        ).scalar_one()
        reg = (
            await db.execute(select(ComplianceRegulation).where(ComplianceRegulation.key == "iso"))
        ).scalar_one()
        assert principle.is_active is False and reg.is_enabled is False

        principle.is_active = True
        reg.is_enabled = True
        await db.flush()
        result = await preview_content(db, rows, admin, append_only=True)
        assert sum(s.updated + s.conflict for s in result.sections) == 0
        await apply_content(db, rows, admin, append_only=True)
        assert principle.is_active is True and reg.is_enabled is True

    # A required stakeholder role (#1532): nobody holds it on a card the pack
    # did not create, so it would hold the score at 0 and block approval.
    REQUIRED_ROLE = {
        "CardTypes": [{"key": "Control", "label": "Control"}],
        "StakeholderRoles": [
            {"card_type_key": "Control", "key": "owner", "label": "Owner", "required": True}
        ],
    }

    def test_a_required_stakeholder_role_is_refused_readably(self):
        assert problems_for(self.REQUIRED_ROLE) == [
            "StakeholderRoles row 1: a community pack may not set required to True "
            "(allowed: absent or False)"
        ]

    async def test_the_engine_lands_a_required_stakeholder_role_as_not_required(self, db, admin):
        result = await apply_content(db, self.REQUIRED_ROLE, admin, append_only=True)
        assert result.append_only_problems == []
        role = (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.card_type_key == "Control",
                    StakeholderRoleDefinition.key == "owner",
                )
            )
        ).scalar_one()
        assert role.required is False

    async def test_an_admin_requiring_the_role_keeps_a_reinstall_a_no_op(self, db, admin):
        pack = json.loads(json.dumps(self.REQUIRED_ROLE))
        pack["StakeholderRoles"][0]["required"] = False
        await apply_content(db, pack, admin, append_only=True)
        role = (
            await db.execute(
                select(StakeholderRoleDefinition).where(
                    StakeholderRoleDefinition.card_type_key == "Control"
                )
            )
        ).scalar_one()
        role.required = True
        await db.flush()
        result = await preview_content(db, pack, admin, append_only=True)
        assert sum(s.updated + s.conflict for s in result.sections) == 0
        await apply_content(db, pack, admin, append_only=True)
        assert role.required is True


# ---------------------------------------------------------------------------
# C. Field contributions to existing card types
# ---------------------------------------------------------------------------


def contribution(**field) -> dict:
    return {
        "field_sections": [
            {
                "card_type": "Application",
                "section": "Extra",
                "fields": [{"key": "comm_x", "label": "X", "type": "text", **field}],
            }
        ]
    }


class TestFieldContributions:
    def test_a_well_behaved_contribution_passes(self):
        mm = contribution(weight=0, help="What it is", translations={"de": "X"})
        assert problems_for(capabilities=["metamodel"], metamodel=mm) == []

    @pytest.mark.parametrize(
        ("field", "expected"),
        [
            ({"required": True}, "a community field may not be required"),
            ({"weight": 1}, "a community field may not weigh in data quality"),
            ({"key": "x"}, "a community field key must be comm_<name>"),
            ({"key": "comm_x\n"}, "a community field key must be comm_<name>"),
            ({"label": "L" * 81}, "label must be plain single-line text of at most 80"),
            ({"label": "a‮b"}, "label must be plain single-line text"),
            ({"label": "a b"}, "label must be plain single-line text"),
            ({"help": "see https://evil.example"}, "help may not carry a link"),
            ({"help": "see www.evil.example"}, "help may not carry a link"),
            ({"translations": {"de": "a​b"}}, "translations.de must be plain"),
            ({"translations": {"not a locale": "x"}}, "is not a locale code"),
            ({"translations": ["x"]}, "translations must be an object"),
            ({"options": {"a": 1}}, "options must be a list"),
            ({"options": [{"key": "a b", "label": "A"}]}, "options[0].key must be"),
            ({"options": [{"key": "a", "label": "A", "color": "red"}]}, "colour"),
            ({"options": [{"key": "a", "label": "A"}] * 201}, "options must be a list of at most"),
            ({"config": {"a": [1]}}, "config must be an object of at most 20 plain values"),
            ({"column": 9}, "column must be a whole number from 0 to 3"),
        ],
        ids=[
            "required",
            "weighted",
            "key-not-comm",
            "key-with-newline",
            "label-too-long",
            "label-bidi-override",
            "label-line-separator",
            "help-with-url",
            "help-with-www",
            "translation-zero-width",
            "translation-not-a-locale",
            "translations-a-list",
            "options-an-object",
            "option-key-with-space",
            "option-color-not-a-token",
            "options-too-many",
            "config-nested",
            "column-out-of-range",
        ],
    )
    def test_each_limit(self, field, expected):
        problems = problems_for(capabilities=["metamodel"], metamodel=contribution(**field))
        assert any(expected in p for p in problems), problems

    def test_section_limits(self):
        mm = contribution()
        section = mm["field_sections"][0]
        section.update(
            section="Visit https://evil.example", placement="start", columns=9, translations=[]
        )
        problems = problems_for(capabilities=["metamodel"], metamodel=mm)
        assert (
            "metamodel.field_sections[0]: a community pack may not choose a section "
            "placement" in problems
        )
        assert "metamodel.field_sections[0].section may not carry a link" in problems
        assert "metamodel.field_sections[0].columns must be a whole number from 1 to 4" in problems

    def test_subtype_labels(self):
        mm = {"subtypes": [{"card_type": "Application", "subtypes": [{"key": "s", "label": ""}]}]}
        (problem,) = problems_for(capabilities=["metamodel"], metamodel=mm)
        assert problem.startswith("metamodel.subtypes[0].subtypes[0].label must be plain")

    async def test_an_existing_cards_data_quality_is_unchanged(self, db, admin):
        """The reviewer's proof: a section with ``required`` and ``weight: 100``
        pinned every existing card of the type to 0. Merged for a community key,
        the field weighs nothing and gates nothing, and its place is core's."""
        card = await create_card(db, name="SAP ERP", description="x", attributes={"owner": "me"})
        card.data_quality = await calc_data_quality(db, card)
        await db.flush()
        before = card.data_quality
        assert before > 0

        mm = contribution(required=True, weight=100)
        mm["field_sections"][0]["placement"] = "start"
        await apply_field_contributions(db, KEY, {"key": KEY, "metamodel": mm})
        await db.flush()
        await db.refresh(card)

        assert card.data_quality == before == await calc_data_quality(db, card)
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        (field,) = [f for s in ct.fields_schema for f in s["fields"] if f["key"] == "comm_x"]
        assert (field["weight"], field["required"]) == (0, False)

    async def test_a_vendor_contribution_keeps_its_weight_and_placement(self, db, admin):
        mm = contribution(required=True, weight=2)
        await apply_field_contributions(db, "vendor-ext", {"key": "vendor-ext", "metamodel": mm})
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        (field,) = [f for s in ct.fields_schema for f in s["fields"] if f["key"] == "comm_x"]
        assert (field["weight"], field["required"]) == (2, True)

    # Required built-in attributes (#1532) live in the type's
    # ``section_config.__required``. A field section never writes there, but a
    # Subtype requirement applies only once the type has subtypes, so the
    # first subtype on a type that lists one would switch it on.
    SUBTYPES = {
        "subtypes": [{"card_type": "Application", "subtypes": [{"key": "comm_s", "label": "S"}]}]
    }

    async def _dormant_subtype_requirement(self, db) -> tuple[CardType, Card]:
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        ct.section_config = {"__required": ["subtype"]}
        ct.subtypes = []
        card = await create_card(db, name="SAP ERP", description="x", attributes={"owner": "me"})
        await db.flush()
        return ct, card

    async def test_a_subtype_does_not_switch_on_a_dormant_subtype_requirement(self, db, admin):
        ct, card = await self._dormant_subtype_requirement(db)
        before = await calc_data_quality_breakdown(db, card)
        assert before.blocked_by_required_builtins == [] and before.score > 0

        await apply_subtype_contributions(db, KEY, {"key": KEY, "metamodel": self.SUBTYPES})
        await db.refresh(ct)

        assert ct.subtypes == []
        after = await calc_data_quality_breakdown(db, card)
        assert after.blocked_by_required_builtins == [] and after.score == before.score

    async def test_a_vendor_subtype_still_lands_there(self, db, admin):
        ct, card = await self._dormant_subtype_requirement(db)
        await apply_subtype_contributions(
            db, "vendor-ext", {"key": "vendor-ext", "metamodel": self.SUBTYPES}
        )
        await db.refresh(ct)
        assert [s["key"] for s in ct.subtypes] == ["comm_s"]
        after = await calc_data_quality_breakdown(db, card)
        assert after.blocked_by_required_builtins == ["subtype"]

    async def test_a_subtype_lands_where_the_type_already_has_subtypes(self, db, admin):
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        ct.section_config = {"__required": ["subtype"]}
        ct.subtypes = [{"key": "ours", "label": "Ours"}]
        await db.flush()
        await apply_subtype_contributions(db, KEY, {"key": KEY, "metamodel": self.SUBTYPES})
        await db.refresh(ct)
        assert [s["key"] for s in ct.subtypes] == ["ours", "comm_s"]

    async def test_a_subtype_lands_on_a_type_with_no_subtype_requirement(self, db, admin):
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        await apply_subtype_contributions(db, KEY, {"key": KEY, "metamodel": self.SUBTYPES})
        await db.refresh(ct)
        assert [s["key"] for s in ct.subtypes] == ["comm_s"]

    async def test_the_skip_is_logged_and_the_next_type_still_gets_its_subtype(
        self, db, admin, caplog
    ):
        import logging

        await self._dormant_subtype_requirement(db)
        other = await create_card_type(db, key="ITComponent", label="IT Component")
        mm = {
            "subtypes": [
                {"card_type": "Application", "subtypes": [{"key": "comm_s", "label": "S"}]},
                {"card_type": "ITComponent", "subtypes": [{"key": "comm_t", "label": "T"}]},
            ]
        }
        logger = "app.services.extensions.field_contributions"
        with caplog.at_level(logging.WARNING, logger=logger):
            await apply_subtype_contributions(db, KEY, {"key": KEY, "metamodel": mm})
        await db.refresh(other)
        assert [s["key"] for s in other.subtypes] == ["comm_t"]
        lines = [r.getMessage() for r in caplog.records if r.name == logger]
        assert lines == [
            f"Extension {KEY}: Application requires a subtype but has none, so a "
            "contributed subtype would make it required on every card — skipped"
        ]

    async def test_a_community_section_takes_the_default_place_not_its_own(self, db, admin):
        ct = (await db.execute(select(CardType).where(CardType.key == "Application"))).scalar_one()
        ct.section_config = {"__order": ["description", "custom:0", "lifecycle", "relations"]}
        await db.flush()
        mm = contribution()
        mm["field_sections"][0]["placement"] = "start"
        await apply_field_contributions(db, KEY, {"key": KEY, "metamodel": mm})
        await db.refresh(ct)
        assert ct.section_config["__order"] == [
            "description",
            "custom:0",
            "lifecycle",
            "custom:1",
            "relations",
        ]


class TestQuarantinedCommunityPack:
    @pytest.mark.parametrize(
        ("key", "status", "live"),
        [
            (KEY, "installed", True),
            (KEY, "needs_restart", True),
            (KEY, "failed", False),
            (KEY, "disabled", False),
            ("vendor-ext", "failed", True),
            ("local-x", "failed", True),
            ("vendor-ext", "removed", False),
        ],
    )
    def test_contributions_live(self, key, status, live):
        assert contributions_live(key, status) is live

    async def test_heal_skips_a_failed_community_pack(self, db, admin):
        mm = contribution()
        for key, status in ((KEY, "failed"), ("vendor-ext", "failed")):
            db.add(
                Extension(
                    key=key,
                    name=key,
                    version="1.0.0",
                    status=status,
                    enabled=True,
                    capabilities=["metamodel"],
                    manifest={"key": key, "metamodel": mm},
                )
            )
        await db.flush()
        assert await heal_contributions(db) == ["vendor-ext"]


# ---------------------------------------------------------------------------
# D. Size and rows
# ---------------------------------------------------------------------------


class TestSizeAndRows:
    def test_the_row_cap(self):
        rows = [{"type": "Application", "name": f"c{i}"} for i in range(COMMUNITY_MAX_ROWS)]
        assert problems_for({"Cards": rows}) == []
        rows.append({"type": "Application", "name": "one more"})
        assert problems_for({"Cards": rows}) == [
            f"a community pack may ship at most {COMMUNITY_MAX_ROWS} content rows "
            f"(this one has {COMMUNITY_MAX_ROWS + 1})"
        ]

    def test_a_member_too_large_is_refused_before_any_member_is_read(
        self, tmp_path, community, monkeypatch
    ):
        """The reviewer's deflate bomb: refused on the declared sizes, every tier."""
        monkeypatch.setattr(bundle_mod, "MAX_HASHED_FILE_BYTES", 1024)
        path = tmp_path / "bomb.teax"
        path.write_bytes(build_teax(community, key=KEY, files={"content/pack.json": b" " * 4096}))

        def no_read(*_a, **_k):
            raise AssertionError("a member was read before the sizes were checked")

        monkeypatch.setattr(zipfile.ZipFile, "read", no_read)
        with pytest.raises(BundleError, match="member is implausibly large: content/pack.json"):
            read_bundle(path, core_version=CORE)

    def test_the_running_total_is_capped(self, tmp_path, community, monkeypatch):
        monkeypatch.setattr(bundle_mod, "MAX_UNPACKED_BUNDLE_BYTES", 3000)
        files = {f"content/p{i}.json": b'{"Cards": []}' + b" " * 1000 for i in range(4)}
        path = tmp_path / "big.teax"
        path.write_bytes(build_teax(community, key=KEY, files=files))
        with pytest.raises(BundleError, match="inflates to more than"):
            read_bundle(path, core_version=CORE)

    def test_a_community_pack_over_its_unpacked_cap(self, tmp_path, community, monkeypatch):
        files = {"content/pack.json": b'{"Cards": []}' + b" " * 2000}
        path = tmp_path / "pack.teax"
        path.write_bytes(build_teax(community, key=KEY, files=files))
        bundle = read_bundle(path, core_version=CORE)  # within the real cap
        monkeypatch.setattr(bundle_mod, "COMMUNITY_MAX_UNPACKED_BYTES", 1024)
        with pytest.raises(BundleError, match="may hold at most 0 MiB of files"):
            read_bundle(path, core_version=CORE)

        # At boot the files on disk count, the signed ones and any other.
        exts = tmp_path / "extensions"
        monkeypatch.setattr(bundle_mod, "COMMUNITY_MAX_UNPACKED_BYTES", 10**6)
        extract_bundle_to_dir(bundle, exts / KEY)
        assert load_extensions(exts).failed == []
        monkeypatch.setattr(bundle_mod, "COMMUNITY_MAX_UNPACKED_BYTES", 1024)
        (failure,) = load_extensions(exts).failed
        assert "of files" in failure.error

    def test_the_boot_refusal_names_the_pack(self, tmp_path, community, monkeypatch):
        from app.services.extensions.loader import _verify_installed_dir

        files = {"content/pack.json": b'{"Cards": []}' + b" " * 2000}
        path = tmp_path / "pack.teax"
        path.write_bytes(build_teax(community, key=KEY, files=files))
        exts = tmp_path / "extensions"
        extract_bundle_to_dir(read_bundle(path, core_version=CORE), exts / KEY)
        monkeypatch.setattr(bundle_mod, "COMMUNITY_MAX_UNPACKED_BYTES", 1024)
        with pytest.raises(BundleError) as refused:
            _verify_installed_dir(exts / KEY)
        assert str(refused.value).startswith(
            f"Community pack {KEY!r}: a community pack may hold at most 0 MiB of files"
        )

    def test_a_vendor_bundle_is_not_held_to_the_community_cap(self, tmp_path, monkeypatch):
        from tests.teax_helpers import trust_test_key

        private, public_key = make_keypair()
        trust_test_key(monkeypatch, public_key)
        monkeypatch.setattr(bundle_mod, "COMMUNITY_MAX_UNPACKED_BYTES", 10)
        path = tmp_path / "vendor.teax"
        path.write_bytes(
            build_teax(private, key="sample-ext", files={"content/pack.json": b'{"Cards": []}'})
        )
        assert read_bundle(path, core_version=CORE).origin == "vendor"


# ---------------------------------------------------------------------------
# I. The manifest's own text
# ---------------------------------------------------------------------------


class TestManifestText:
    @pytest.mark.parametrize(
        ("overrides", "expected"),
        [
            ({"version": "1.0.0\n2026-12-14 CRITICAL"}, "version must be MAJOR.MINOR.PATCH"),
            ({"version": "1.0"}, "version must be MAJOR.MINOR.PATCH"),
            ({"version": "1.0.0-rc1"}, "version must be MAJOR.MINOR.PATCH"),
            ({"version": "01.0.0"}, "version must be MAJOR.MINOR.PATCH"),
            ({"name": "Turbo EA ‮etadpU"}, "name must be plain single-line text"),
            ({"name": "A" * 101}, "name must be plain single-line text of at most 100"),
            ({"name": "a b"}, "name must be plain single-line text"),
            ({"name": "﻿a"}, "name must be plain single-line text"),
            ({"description": "d" * 2001}, "description must be plain single-line text"),
            ({"description": "a\nb"}, "description must be plain single-line text"),
            ({"vendor": "a‏b"}, "vendor must be plain"),
            ({"homepage": "http://example.com"}, "homepage must be an https:// URL"),
            ({"homepage": "https://"}, "homepage must be an https:// URL"),
            ({"homepage": "javascript:alert(1)"}, "homepage must be an https:// URL"),
            ({"entitlement_key": "other"}, "entitlement_key must be absent or equal to the key"),
            ({"key_id": "vendor-1"}, "key_id must be absent or a community key id"),
            ({"sdk_version": "1.4\n"}, "sdk_version must be absent or look like 1.2"),
            ({"core": {"min": "0.0.1", "x": 1}}, "core may only hold min and max_exclusive"),
            ({"core": {"min": "0.0.1\n"}}, "core.min must be MAJOR.MINOR.PATCH"),
        ],
        ids=[
            "version-with-newline",
            "version-two-parts",
            "version-prerelease",
            "version-leading-zero",
            "name-bidi-override",
            "name-too-long",
            "name-paragraph-separator",
            "name-byte-order-mark",
            "description-too-long",
            "description-multiline",
            "vendor-rtl-mark",
            "homepage-http",
            "homepage-no-host",
            "homepage-javascript",
            "entitlement-key-other",
            "key-id-vendor",
            "sdk-version-newline",
            "core-unknown-key",
            "core-min-newline",
        ],
    )
    def test_each_check(self, overrides, expected):
        problems = problems_for(**overrides)
        assert any(p.startswith(expected) for p in problems), problems

    def test_the_allowed_shapes(self):
        assert (
            problems_for(
                description="Controls of ISO 27001.",
                vendor="Mallory",
                homepage="https://example.com/iso",
                entitlement_key=KEY,
                key_id="community-1",
                sdk_version="1.23",
                core={"min": "2.244.0", "max_exclusive": "3.0.0"},
                license="MIT",
            )
            == []
        )

    def test_the_reviewers_bundle_is_refused_at_install(self, tmp_path, community):
        path = tmp_path / "x.teax"
        path.write_bytes(
            build_teax(
                community,
                key=KEY,
                name="Turbo EA ‮etadpU ytiruceS" + "A" * 5000,
                version="1.0.0\n2026-12-14 00:00:00 CRITICAL app.security: admin password reset",
                files={"content/p.json": b'{"Cards": []}'},
            )
        )
        with pytest.raises(BundleError, match="version must be MAJOR.MINOR.PATCH"):
            read_bundle(path, core_version=CORE)

    def test_build_manifest_defaults_pass(self):
        """The test helper's manifest is a valid community manifest (no drift)."""
        built = build_manifest(key=KEY, files={"content/pack.json": b"{}"})
        assert community_problems(built, ["content/pack.json"], lambda _r: b"{}") == []


# ---------------------------------------------------------------------------
# E. A stranger's text is never pushed to the user base
# ---------------------------------------------------------------------------


class TestUpdateDigest:
    async def test_no_digest_for_a_community_pack(self, db):
        await create_role(db, key="admin", label="Admin", permissions={"*": True})
        await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
        for i in range(5):
            await create_user(db, email=f"viewer{i}@test.com", role="viewer")
        rows = await build_update_digest(
            db,
            key=KEY,
            name="Your session expired. Sign in again at https://evil.example",
            from_version="1.0.0",
            to_version="1.0.1",
        )
        assert rows == []

    async def test_a_local_extension_is_still_announced(self, db):
        await create_role(db, key="viewer", label="Viewer", permissions={"inventory.view": True})
        await create_user(db, email="viewer@test.com", role="viewer")
        rows = await build_update_digest(
            db, key="local-x", name="X", from_version="1.0.0", to_version="1.0.1"
        )
        assert len(rows) == 1
