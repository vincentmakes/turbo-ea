"""Migration 186: the ArchiMate mapping columns and the guarded backfill of
the built-in defaults.

The column shapes and the pure subtype planner are checked off the module; the
backfill itself runs against the test PostgreSQL (``backfill`` on the session's
own connection), so "only NULL rows, built-ins only, ``ext`` subtypes
untouched" is proved on real rows. The inline values are pinned to the seed's.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy import select

from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.services import archimate, seed
from tests.conftest import create_card_type, create_relation_type

_MIG_PATH = (
    Path(__file__).resolve().parents[2] / "alembic" / "versions" / "186_archimate_mapping.py"
)
_spec = importlib.util.spec_from_file_location("mig186", _MIG_PATH)
mig = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(mig)
SOURCE = _MIG_PATH.read_text()


def test_revision_chain():
    assert (mig.revision, mig.down_revision) == ("186", "185")


def test_the_migration_imports_no_app_code():
    assert "from app" not in SOURCE
    assert "import app" not in SOURCE


def test_the_columns_are_the_models(monkeypatch):
    added: dict[tuple[str, str], sa.Column] = {}
    monkeypatch.setattr(
        mig.op, "add_column", lambda table, col: added.update({(table, col.name): col})
    )
    monkeypatch.setattr(mig, "backfill", lambda conn: None)
    monkeypatch.setattr(mig.op, "get_bind", lambda: None)
    mig.upgrade()
    assert set(added) == {
        ("card_types", "archimate_element"),
        ("relation_types", "archimate_relationship"),
        ("relation_types", "archimate_inverse"),
    }
    for (table, name), col in added.items():
        model_col = (CardType if table == "card_types" else RelationType).__table__.columns[name]
        assert type(col.type) is type(model_col.type)
        assert col.nullable == model_col.nullable
        if isinstance(col.type, sa.String):
            assert col.type.length == model_col.type.length
    inverse = added[("relation_types", "archimate_inverse")]
    assert inverse.nullable is False
    assert str(inverse.server_default.arg.compile()) == "false"
    assert RelationType.__table__.columns["archimate_inverse"].server_default.arg == "false"


def test_downgrade_drops_the_three_columns(monkeypatch):
    dropped: list[tuple[str, str]] = []

    class _Conn:
        def execute(self, *a, **k):
            class _R:
                def fetchall(self):
                    return []

            return _R()

    monkeypatch.setattr(mig.op, "get_bind", lambda: _Conn())
    monkeypatch.setattr(mig.op, "drop_column", lambda table, name: dropped.append((table, name)))
    mig.downgrade()
    assert sorted(dropped) == [
        ("card_types", "archimate_element"),
        ("relation_types", "archimate_inverse"),
        ("relation_types", "archimate_relationship"),
    ]


# ── The inline values are the seed's, and in the vocabulary ──────────────


def test_inline_type_and_subtype_values_match_the_seed():
    seeded = {t["key"]: t.get("archimate_element") for t in seed.TYPES}
    assert seeded == mig.TYPE_ELEMENTS
    seeded_subs = {
        t["key"]: {
            s["key"]: s["archimate_element"]
            for s in t.get("subtypes", [])
            if "archimate_element" in s
        }
        for t in seed.TYPES
    }
    assert {k: v for k, v in seeded_subs.items() if v} == mig.SUBTYPE_ELEMENTS


def test_inline_relation_values_match_the_seed():
    seeded = {
        r["key"]: (r["archimate_relationship"], r.get("archimate_inverse", False))
        for r in seed.RELATIONS
        if r.get("archimate_relationship")
    }
    assert seeded == mig.RELATION_MAPPING
    # Every built-in relation type is mapped.
    assert {r["key"] for r in seed.RELATIONS} == set(mig.RELATION_MAPPING)
    assert mig.RELATION_MAPPING["relPlatformToObjective"] == ("influence", False)
    assert mig.RELATION_MAPPING["relProcessToObjective"] == ("influence", False)


def test_every_inline_value_is_in_the_vocabulary():
    assert set(mig.TYPE_ELEMENTS.values()) <= archimate.ARCHIMATE_ELEMENTS
    for subs in mig.SUBTYPE_ELEMENTS.values():
        assert set(subs.values()) <= archimate.ARCHIMATE_ELEMENTS
    assert {rel for rel, _ in mig.RELATION_MAPPING.values()} <= archimate.ARCHIMATE_RELATIONSHIPS


# ── The pure subtype planner ─────────────────────────────────────────────


def test_plan_fills_only_unset_unstamped_subtypes():
    subtypes = [
        {"key": "software", "label": "Software"},
        {"key": "hardware", "label": "Hardware", "archimate_element": "node"},
        {"key": "saas", "label": "SaaS", "archimate_element": None},
        {"key": "paas", "label": "PaaS", "ext": "acme"},
        {"key": "iaas", "label": "IaaS"},
        "junk",
    ]
    planned = mig.plan_subtypes("ITComponent", subtypes)
    assert planned == [
        {"key": "software", "label": "Software", "archimate_element": "system-software"},
        {"key": "hardware", "label": "Hardware", "archimate_element": "node"},
        {"key": "saas", "label": "SaaS", "archimate_element": None},
        {"key": "paas", "label": "PaaS", "ext": "acme"},
        {"key": "iaas", "label": "IaaS"},
        "junk",
    ]
    # Never mutates its input.
    assert subtypes[0] == {"key": "software", "label": "Software"}


def test_plan_returns_none_when_nothing_changes():
    assert mig.plan_subtypes("ITComponent", [{"key": "iaas", "label": "IaaS"}]) is None
    assert mig.plan_subtypes("Application", [{"key": "microservice"}]) is None
    assert mig.plan_subtypes("ITComponent", None) is None
    done = mig.plan_subtypes("Organization", [{"key": "region"}])
    assert done == [{"key": "region", "archimate_element": "location"}]
    assert mig.plan_subtypes("Organization", done) is None


def test_unplan_removes_only_the_unchanged_default():
    subtypes = [
        {"key": "software", "archimate_element": "system-software"},
        {"key": "hardware", "archimate_element": "node"},
        {"key": "saas", "archimate_element": "technology-service", "ext": "acme"},
    ]
    assert mig.unplan_subtypes("ITComponent", subtypes) == [
        {"key": "software"},
        {"key": "hardware", "archimate_element": "node"},
        {"key": "saas", "archimate_element": "technology-service", "ext": "acme"},
    ]
    assert mig.unplan_subtypes("ITComponent", [{"key": "software"}]) is None


# ── The backfill on real rows ────────────────────────────────────────────


async def _run_backfill(db):
    await db.run_sync(lambda session: mig.backfill(session.connection()))


async def test_backfill_fills_null_built_ins_and_keeps_everything_else(db):
    app = await create_card_type(db, key="Application", label="Application", built_in=True)
    org = await create_card_type(
        db, key="Organization", label="Organization", built_in=True, archimate_element="location"
    )
    itc = await create_card_type(
        db,
        key="ITComponent",
        label="IT Component",
        built_in=True,
        subtypes=[
            {"key": "software", "label": "Software"},
            {"key": "hardware", "label": "Hardware", "archimate_element": "equipment"},
            {"key": "saas", "label": "SaaS", "ext": "acme"},
            {"key": "iaas", "label": "IaaS"},
        ],
    )
    # A custom type that happens to share a built-in key's subtype names.
    custom = await create_card_type(
        db,
        key="BusinessContext",
        label="Business Context",
        built_in=False,
        subtypes=[{"key": "process", "label": "Process"}],
    )
    await create_relation_type(
        db,
        key="relAppToITC",
        source_type_key="Application",
        target_type_key="ITComponent",
        built_in=True,
    )
    await create_relation_type(
        db,
        key="relOrgToApp",
        source_type_key="Organization",
        target_type_key="Application",
        built_in=True,
        archimate_relationship="association",
    )
    await create_relation_type(
        db,
        key="relAppToBC",
        source_type_key="Application",
        target_type_key="ITComponent",
        built_in=False,
    )
    await create_relation_type(
        db,
        key="relPlatformToObjective",
        source_type_key="Application",
        target_type_key="ITComponent",
        built_in=True,
    )

    await _run_backfill(db)
    for row in (app, org, itc, custom):
        await db.refresh(row)

    assert app.archimate_element == "application-component"
    # Set by an admin before the upgrade: kept.
    assert org.archimate_element == "location"
    assert itc.archimate_element == "node"
    assert itc.subtypes == [
        {"key": "software", "label": "Software", "archimate_element": "system-software"},
        {"key": "hardware", "label": "Hardware", "archimate_element": "equipment"},
        {"key": "saas", "label": "SaaS", "ext": "acme"},
        {"key": "iaas", "label": "IaaS"},
    ]
    # Custom type: untouched at both levels.
    assert custom.archimate_element is None
    assert custom.subtypes == [{"key": "process", "label": "Process"}]

    for r in (await db.execute(select(RelationType))).scalars():
        await db.refresh(r)
    rows = {
        r.key: (r.archimate_relationship, r.archimate_inverse)
        for r in (await db.execute(select(RelationType))).scalars()
    }
    assert rows == {
        "relAppToITC": ("serving", True),
        # An admin's choice is kept, inverse flag included.
        "relOrgToApp": ("association", False),
        # Custom (not built-in) row with a built-in key: untouched.
        "relAppToBC": (None, False),
        "relPlatformToObjective": ("influence", False),
    }

    # Idempotent.
    await _run_backfill(db)
    await db.refresh(itc)
    assert itc.subtypes[0]["archimate_element"] == "system-software"


async def test_backfill_maps_auto_provisioned_lineage_relation_types(db):
    """``rel{TypeKey}Successor`` created by "Supports Lineage" is not built-in:
    a self-relation whose key ends in ``Successor`` and is still unmapped gets
    ``triggering`` + inverse, the value the app stamps on a new one."""
    await create_card_type(db, key="Organization", label="Organization", built_in=True)
    await create_card_type(db, key="Application", label="Application", built_in=True)
    await create_relation_type(
        db,
        key="relOrganizationSuccessor",
        source_type_key="Organization",
        target_type_key="Organization",
        built_in=False,
    )
    # Not a self-relation, though the key ends in Successor.
    await create_relation_type(
        db,
        key="relOrgToAppSuccessor",
        source_type_key="Organization",
        target_type_key="Application",
        built_in=False,
    )
    # A self-relation an admin already mapped to something else.
    await create_relation_type(
        db,
        key="relApplicationSuccessor",
        source_type_key="Application",
        target_type_key="Application",
        built_in=False,
        archimate_relationship="flow",
    )

    await _run_backfill(db)
    for r in (await db.execute(select(RelationType))).scalars():
        await db.refresh(r)
    rows = {
        r.key: (r.archimate_relationship, r.archimate_inverse)
        for r in (await db.execute(select(RelationType))).scalars()
    }
    assert rows == {
        "relOrganizationSuccessor": ("triggering", True),
        "relOrgToAppSuccessor": (None, False),
        "relApplicationSuccessor": ("flow", False),
    }
