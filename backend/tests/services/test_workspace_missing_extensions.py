"""A workspace import names the extensions it uses that are not installed here.

A workspace bundle carries what an extension added to the metamodel (its
stamped sections, fields and subtypes), the values and the calculations, but
never the install itself. The import therefore lists, in both the preview and
the applied result, every stamped extension with no live install on the target
(#1515: an extension that looked installed on cards was offered as Install in
the Store, because the instance had been moved with Workspace Transfer).
"""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from app.models.extension import Extension
from app.services.extensions import content_pack
from app.services.extensions.contribution_guard import stamps_in
from app.services.workspace_io import applier, schema
from app.services.workspace_io.bundle import WorkspaceBundle
from tests.conftest import create_card_type, create_user


def bundle(card_type_rows: list[dict]) -> WorkspaceBundle:
    return WorkspaceBundle(manifest={}, sheets={schema.SHEET_CARD_TYPES: card_type_rows}, assets={})


def type_row(key: str, *, sections: list | None = None, subtypes: list | None = None) -> dict:
    """A CardTypes row as the workbook carries it: JSON columns as text."""
    return {
        "key": key,
        "label": key,
        "fields_schema": json.dumps(sections or []),
        "subtypes": json.dumps(subtypes or []),
    }


# One stamp of each kind, each naming a different extension.
SECTION_STAMP = {"section": "ESG", "ext": "esg-pack", "fields": [{"key": "co2", "type": "number"}]}
FIELD_STAMP = {
    "section": "Main",
    "fields": [
        {"key": "website", "type": "url"},
        {"key": "dora_tier", "type": "text", "ext": "dora"},
    ],
}
SUBTYPE_STAMP = {"key": "Robot", "label": "Robot", "ext": "rpa"}


@pytest.fixture
async def env(db, monkeypatch):
    async def no_finalize(db):
        return None

    monkeypatch.setattr(applier, "_finalize_cards", no_finalize)
    await create_card_type(db, key="Application", label="Application")
    user = await create_user(db, email="importer@test.com")
    return SimpleNamespace(user=user)


async def add_extension(db, key: str, status: str) -> None:
    db.add(
        Extension(
            key=key,
            name=key,
            version="1.0.0",
            manifest={"key": key},
            capabilities=[],
            status=status,
            enabled=status != "disabled",
        )
    )
    await db.flush()


# ── the stamp walk ──────────────────────────────────────────────────────────


def test_stamps_are_read_from_sections_fields_and_subtypes():
    assert stamps_in([SECTION_STAMP, FIELD_STAMP], [SUBTYPE_STAMP, {"key": "Plain"}]) == {
        "esg-pack",
        "dora",
        "rpa",
    }


@pytest.mark.parametrize(
    ("fields_schema", "subtypes"),
    [
        (None, None),
        ("not a list", {"key": "x", "ext": "nope"}),
        ([{"section": "Main", "fields": "no"}, "junk", {"ext": ""}], ["junk", {"ext": 7}]),
        ([{"section": "Main", "fields": [{"key": "a"}]}], [{"key": "b"}]),
    ],
)
def test_nothing_stamped_or_nothing_shaped_names_no_extension(fields_schema, subtypes):
    assert stamps_in(fields_schema, subtypes) == set()


# ── preview and apply ───────────────────────────────────────────────────────


@pytest.mark.parametrize("run", [applier.diff_bundle, applier.apply_bundle])
async def test_uninstalled_stamped_extensions_are_listed_sorted_and_once(db, env, run):
    rows = [
        type_row("Application", sections=[FIELD_STAMP], subtypes=[SUBTYPE_STAMP]),
        # The same extension on a second type is still listed once.
        type_row("EsgMetric", sections=[SECTION_STAMP, FIELD_STAMP]),
    ]
    result = await run(db, bundle(rows), env.user)

    assert result.missing_extensions == ["dora", "esg-pack", "rpa"]
    assert result.as_dict()["missing_extensions"] == ["dora", "esg-pack", "rpa"]
    assert result.dry_run is (run is applier.diff_bundle)


@pytest.mark.parametrize("run", [applier.diff_bundle, applier.apply_bundle])
@pytest.mark.parametrize("status", ["installed", "disabled", "needs_restart", "failed"])
async def test_an_extension_installed_here_in_any_live_status_is_not_listed(db, env, run, status):
    await add_extension(db, "esg-pack", status)
    rows = [
        type_row("EsgMetric", sections=[SECTION_STAMP]),
        type_row("Application", subtypes=[SUBTYPE_STAMP]),
    ]

    result = await run(db, bundle(rows), env.user)

    assert result.missing_extensions == ["rpa"]


@pytest.mark.parametrize("run", [applier.diff_bundle, applier.apply_bundle])
async def test_an_installed_extension_the_bundle_does_not_use_changes_nothing(db, env, run):
    """Only the bundle's own stamps are reported: an extension installed here
    that the workspace does not use is neither listed nor hides a missing one."""
    await add_extension(db, "unrelated", "installed")
    rows = [type_row("EsgMetric", sections=[SECTION_STAMP])]

    result = await run(db, bundle(rows), env.user)

    assert result.missing_extensions == ["esg-pack"]


@pytest.mark.parametrize("run", [applier.diff_bundle, applier.apply_bundle])
async def test_a_removed_install_counts_as_not_installed(db, env, run):
    await add_extension(db, "esg-pack", "removed")

    result = await run(db, bundle([type_row("EsgMetric", sections=[SECTION_STAMP])]), env.user)

    assert result.missing_extensions == ["esg-pack"]


@pytest.mark.parametrize("run", [applier.diff_bundle, applier.apply_bundle])
async def test_a_bundle_without_stamps_lists_nothing(db, env, run):
    await add_extension(db, "esg-pack", "removed")
    rows = [type_row("Application", sections=[{"section": "Main", "fields": [{"key": "a"}]}])]

    result = await run(db, bundle(rows), env.user)

    assert result.missing_extensions == []
    assert result.as_dict()["missing_extensions"] == []


async def test_a_bundle_without_card_types_lists_nothing(db, env):
    result = await applier.diff_bundle(db, WorkspaceBundle(manifest={}, sheets={}), env.user)
    assert result.missing_extensions == []


async def test_a_card_type_cell_that_does_not_parse_is_left_to_the_card_types_pass(db, env):
    broken = {"key": "Broken", "fields_schema": "{not json"}
    good = type_row("EsgMetric", sections=[SECTION_STAMP])

    assert await applier.missing_extensions(db, bundle([broken, good])) == ["esg-pack"]
    # The import itself still fails on the broken row, as before.
    with pytest.raises(ValueError):
        await applier.diff_bundle(db, bundle([broken, good]), env.user)


# ── content packs are not a workspace import ───────────────────────────────


async def test_a_content_pack_never_reports_its_stamps(db, env):
    """A pack's stamps name the extension being installed; the Extension Store
    path (``apply_selected``) must not warn about them."""
    sheets = {
        schema.SHEET_CARD_TYPES: [
            {
                "key": "EsgMetric",
                "label": "ESG Metric",
                "category": "Business Architecture",
                "fields_schema": [SECTION_STAMP],
                "subtypes": [SUBTYPE_STAMP],
            }
        ]
    }

    preview = await content_pack.preview_content(db, sheets, env.user)
    applied = await content_pack.apply_content(db, sheets, env.user)

    for result in (preview, applied):
        assert result.missing_extensions == []
        assert result.as_dict()["missing_extensions"] == []
    assert applied.total_failed == 0
