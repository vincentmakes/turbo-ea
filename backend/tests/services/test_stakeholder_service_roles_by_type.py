"""``roles_by_type``: every visible card type's stakeholder roles in one read,
each list exactly what ``roles_for_type`` gives for that type (discussion 1481,
the inventory's stakeholder columns and filter across card types)."""

from __future__ import annotations

from app.services.stakeholder_service import roles_by_type, roles_for_type
from tests.conftest import create_card_type, create_stakeholder_role_def


async def _seed(db):
    # Definition rows (one archived, out of key order to pin sort_order).
    await create_card_type(db, key="WithDefs", label="With defs")
    await create_stakeholder_role_def(
        db, card_type_key="WithDefs", key="steward", label="Steward", sort_order=1, required=True
    )
    await create_stakeholder_role_def(
        db,
        card_type_key="WithDefs",
        key="architect",
        label="Architect",
        sort_order=0,
        counts_for_quality=False,
        translations={"de": {"label": "Architekt"}},
    )
    await create_stakeholder_role_def(
        db, card_type_key="WithDefs", key="gone", label="Gone", sort_order=2, is_archived=True
    )
    # Legacy JSONB only.
    await create_card_type(
        db,
        key="Legacy",
        label="Legacy",
        stakeholder_roles=[{"key": "owner", "label": "Owner"}, {"key": "observer", "label": "Obs"}],
    )
    # Neither: the two defaults.
    await create_card_type(db, key="Bare", label="Bare")
    # Only archived definitions: falls back like a type with none.
    await create_card_type(db, key="AllArchived", label="All archived")
    await create_stakeholder_role_def(
        db, card_type_key="AllArchived", key="old", label="Old", is_archived=True
    )
    # Hidden types are absent.
    await create_card_type(db, key="Hidden", label="Hidden", is_hidden=True)
    await create_stakeholder_role_def(db, card_type_key="Hidden", key="secret", label="Secret")


async def test_each_type_matches_roles_for_type(db):
    await _seed(db)
    by_type = await roles_by_type(db)
    for key in ("WithDefs", "Legacy", "Bare", "AllArchived"):
        assert by_type[key] == await roles_for_type(db, key), key


async def test_the_three_sources_and_archived_rows(db):
    await _seed(db)
    by_type = await roles_by_type(db)
    assert [r["key"] for r in by_type["WithDefs"]] == ["architect", "steward"]
    assert by_type["WithDefs"][0]["counts_for_quality"] is False
    assert by_type["WithDefs"][0]["translations"] == {"de": {"label": "Architekt"}}
    assert [r["required"] for r in by_type["WithDefs"]] == [False, True]
    # A role with no definition row is never required.
    assert by_type["Legacy"] == [
        {"key": "owner", "label": "Owner", "counts_for_quality": True, "required": False},
        {"key": "observer", "label": "Obs", "counts_for_quality": False, "required": False},
    ]
    assert {r["required"] for r in by_type["Bare"] + by_type["AllArchived"]} == {False}
    assert [r["key"] for r in by_type["Bare"]] == ["responsible", "observer"]
    assert [r["key"] for r in by_type["AllArchived"]] == ["responsible", "observer"]


async def test_hidden_types_are_absent(db):
    await _seed(db)
    assert "Hidden" not in await roles_by_type(db)


async def _type_with_order(db, key: str, sort_order: int):
    # ``create_card_type`` does not take a sort order; set it on the row.
    ct = await create_card_type(db, key=key, label=key)
    ct.sort_order = sort_order
    await db.flush()


async def test_follows_the_metamodel_type_order(db):
    # Sort order first, against key order.
    await _type_with_order(db, "AlphaLast", 902)
    await _type_with_order(db, "ZuluFirst", 901)
    keys = [k for k in await roles_by_type(db) if k in ("AlphaLast", "ZuluFirst")]
    assert keys == ["ZuluFirst", "AlphaLast"]


async def test_equal_role_sort_orders_break_ties_by_key_in_both_readers(db):
    # Two sort orders shared by many roles, created in reverse key order: only
    # the ``key`` tie-break gives a stable order, the same in both readers.
    # (Enough rows that the database's sort is not a stable insertion sort.)
    await create_card_type(db, key="Tied", label="Tied")
    keys = [f"role{i:02d}" for i in range(16)]
    for i, key in reversed(list(enumerate(keys))):
        await create_stakeholder_role_def(
            db, card_type_key="Tied", key=key, label=key, sort_order=i % 2
        )
    expected = sorted(keys, key=lambda k: (int(k[-2:]) % 2, k))
    assert [r["key"] for r in await roles_for_type(db, "Tied")] == expected
    assert [r["key"] for r in (await roles_by_type(db))["Tied"]] == expected


async def test_equal_type_sort_orders_break_ties_by_key(db):
    keys = [f"Tied{i:02d}" for i in range(16)]
    for i, key in reversed(list(enumerate(keys))):
        await _type_with_order(db, key, 900 + i % 2)
    got = [k for k in await roles_by_type(db) if k in keys]
    assert got == sorted(keys, key=lambda k: (int(k[-2:]) % 2, k))


async def test_a_legacy_entry_keeps_its_own_counts_for_quality_flag(db):
    """The seed's default (Observer does not count) fills in only a missing
    flag: a legacy entry that carries one keeps it, either way round."""
    await create_card_type(
        db,
        key="Flagged",
        label="Flagged",
        stakeholder_roles=[
            {"key": "owner", "label": "Owner", "counts_for_quality": False, "required": True},
            {"key": "observer", "label": "Obs", "counts_for_quality": True},
        ],
    )
    # ...while ``required`` is never taken from a legacy entry: a requirement
    # lives on a definition row alone.
    expected = [
        {"key": "owner", "label": "Owner", "counts_for_quality": False, "required": False},
        {"key": "observer", "label": "Obs", "counts_for_quality": True, "required": False},
    ]
    assert (await roles_by_type(db))["Flagged"] == expected
    assert await roles_for_type(db, "Flagged") == expected
