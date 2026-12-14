"""Community packs apply append-only; every other pack keeps the normal upsert."""

from __future__ import annotations

import json

import pytest
from sqlalchemy import func, select

from app.models.card import Card
from app.models.card_type import CardType
from app.models.tag import TagGroup
from app.services.extensions.content_pack import (
    AppendOnlyError,
    append_only_problems,
    apply_content,
    preview_content,
    require_append_only,
    set_content_visibility,
)
from app.services.workspace_io.applier import ApplyResult, SectionResult
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_tag_group,
    create_user,
)


class TestAppendOnlyProblems:
    def test_created_and_skipped_rows_are_fine(self):
        result = ApplyResult(
            dry_run=True, sections=[SectionResult(sheet="Cards", created=3, skipped=2)]
        )
        assert append_only_problems(result) == []
        require_append_only(result)

    def test_updates_and_conflicts_are_named_per_sheet(self):
        result = ApplyResult(
            dry_run=True,
            sections=[
                SectionResult(sheet="Cards", updated=2, errors=["Vault: description"]),
                SectionResult(sheet="Tags", conflict=1),
                SectionResult(sheet="Relations", created=1),
            ],
        )
        assert append_only_problems(result) == [
            "Cards: 2 existing row(s) would change (Vault: description)",
            "Tags: 1 conflict(s)",
        ]
        with pytest.raises(AppendOnlyError, match="never change what is already there") as err:
            require_append_only(result)
        assert "Cards: 2 existing row(s) would change" in str(err.value)

    def test_at_most_five_messages_per_sheet(self):
        errors = [f"row {i}" for i in range(8)]
        result = ApplyResult(
            dry_run=True, sections=[SectionResult("Cards", updated=8, errors=errors)]
        )
        (problem,) = append_only_problems(result)
        assert "row 4" in problem and "row 5" not in problem


@pytest.fixture
async def admin(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="admin@test.com", role="admin")
    await create_card_type(db, key="Application", label="Application")
    return user


def pack(description: str = "From the pack") -> dict:
    return {
        "TagGroups": [{"name": "ISO", "description": description, "mode": "multi"}],
        "Cards": [{"type": "Application", "name": "Vault"}],
    }


async def group(db) -> TagGroup:
    return (await db.execute(select(TagGroup).where(TagGroup.name == "ISO"))).scalar_one()


async def vault_count(db) -> int:
    return (
        await db.execute(select(func.count()).select_from(Card).where(Card.name == "Vault"))
    ).scalar_one()


class TestCommunityApply:
    async def test_new_rows_are_added(self, db, admin):
        preview = await preview_content(db, pack(), admin, append_only=True)
        assert sum(s.created for s in preview.sections) == 2
        result = await apply_content(db, pack(), admin, append_only=True)
        assert result.total_failed == 0
        assert await vault_count(db) == 1
        assert (await group(db)).description == "From the pack"

    async def test_reinstalling_the_same_pack_is_a_no_op(self, db, admin):
        await apply_content(db, pack(), admin, append_only=True)
        again = await apply_content(db, pack(), admin, append_only=True)
        assert sum(s.updated for s in again.sections) == 0
        assert sum(s.created for s in again.sections) == 0
        assert await vault_count(db) == 1

    async def test_an_existing_card_is_left_as_it_is(self, db, admin):
        await create_card(db, name="Vault", description="Written by a person")
        await apply_content(db, pack(), admin, append_only=True)
        card = (await db.execute(select(Card).where(Card.name == "Vault"))).scalar_one()
        assert card.description == "Written by a person"

    async def test_preview_refuses_a_change_to_an_existing_row(self, db, admin):
        await create_tag_group(db, name="ISO", description="Written by a person")
        with pytest.raises(AppendOnlyError, match="TagGroups: 1 existing row"):
            await preview_content(db, pack(), admin, append_only=True)
        assert (await group(db)).description == "Written by a person"

    async def test_apply_refuses_before_writing_anything(self, db, admin):
        await create_tag_group(db, name="ISO", description="Written by a person")
        await db.commit()
        with pytest.raises(AppendOnlyError):
            await apply_content(db, pack(), admin, append_only=True)
        await db.rollback()
        assert (await group(db)).description == "Written by a person"
        assert await vault_count(db) == 0

    async def test_other_packs_keep_the_normal_upsert(self, db, admin):
        await create_tag_group(db, name="ISO", description="Written by a person")
        preview = await preview_content(db, pack(), admin)
        assert sum(s.updated for s in preview.sections) == 1
        await apply_content(db, pack(), admin)
        assert (await group(db)).description == "From the pack"


class TestCommunityVisibility:
    async def test_disable_never_hides_a_type_a_community_pack_declares(self, db, tmp_path):
        await create_card_type(db, key="Control", label="Control")
        (tmp_path / "content").mkdir()
        (tmp_path / "content" / "pack.json").write_text(
            json.dumps({"CardTypes": [{"key": "Control", "label": "Control"}]})
        )
        manifest = {"key": "community-alice--iso", "content": ["content/pack.json"]}
        assert await set_content_visibility(db, tmp_path, manifest, True) == 0
        row = (await db.execute(select(CardType).where(CardType.key == "Control"))).scalar_one()
        assert row.is_hidden is False

        # The same declaration under a self-built key does hide it.
        local = {"key": "local-iso", "content": ["content/pack.json"]}
        assert await set_content_visibility(db, tmp_path, local, True) == 1
