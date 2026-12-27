"""The workspace applier's sections, pinned to exact values.

The round-trip tests prove a bundle survives export → import; these pin what
each section does with every kind of row — what it creates, what it updates,
what it leaves alone, which counter a row lands in and the error a refused row
leaves behind — because the nightly mutation run showed those were the values
no test compared.
"""

from __future__ import annotations

import copy
import json
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models.app_settings import AppSettings
from app.models.bookmark import Bookmark, bookmark_shares
from app.models.card_type import CardType
from app.models.diagram import Diagram, diagram_cards
from app.models.diagram_group import DiagramGroup, diagram_group_members
from app.models.relation_type import RelationType
from app.models.role import Role
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.tag import Tag, TagGroup
from app.models.user import User
from app.services.card_resolver import CardResolver
from app.services.workspace_io import applier, rights, schema
from app.services.workspace_io import remap as rm
from app.services.workspace_io.bundle import WorkspaceBundle
from app.services.workspace_io.entities import settle_image
from app.services.workspace_io.rights import StakeholderRight, TypeRight
from app.services.workspace_io.secrets import EMAIL_SECRET_PATHS, GENERAL_SECRET_PATHS
from app.services.workspace_io.sections import (
    SHEET_BOOKMARK_SHARES,
    SHEET_DIAGRAM_CARDS,
    SHEET_DIAGRAM_GROUP_MEMBERS,
)
from tests.conftest import (
    create_card,
    create_card_type,
    create_role,
    create_stakeholder_role_def,
    create_user,
)


def bundle(sheet: str, rows: list[dict], assets: dict | None = None) -> WorkspaceBundle:
    return WorkspaceBundle(manifest={}, sheets={sheet: rows}, assets=assets or {})


def section(sheet: str = "X") -> applier.SectionResult:
    return applier.SectionResult(sheet=sheet)


def counts(sr: applier.SectionResult) -> tuple[int, int, int, int, int]:
    return sr.created, sr.updated, sr.skipped, sr.conflict, sr.failed


# ── results ─────────────────────────────────────────────────────────────────


def test_a_skip_is_counted_under_its_reason():
    sr = section("Cards")
    sr.skip()
    sr.skip("identical")
    sr.skip("identical")
    assert sr.skipped == 3
    assert sr.skip_reasons == {"already_present": 1, "identical": 2}


def test_a_section_reports_at_most_fifty_errors_and_a_copy_of_its_reasons():
    sr = applier.SectionResult(sheet="Cards", created=1, updated=2, conflict=3, failed=4)
    sr.errors = [f"e{i}" for i in range(60)]
    sr.skip("identical")
    report = sr.as_dict()
    assert report == {
        "sheet": "Cards",
        "created": 1,
        "updated": 2,
        "skipped": 1,
        "conflict": 3,
        "failed": 4,
        "errors": [f"e{i}" for i in range(50)],
        "errors_total": 60,
        "skip_reasons": {"identical": 1},
        "references": {},
        "notes": {},
    }
    report["skip_reasons"]["x"] = 1
    assert sr.skip_reasons == {"identical": 1}
    report["references"]["x"] = 1
    assert sr.references == {}
    report["notes"]["x"] = 1
    assert sr.notes == {}


def test_a_section_tallies_its_notes_by_key():
    sr = applier.SectionResult(sheet="Users")
    sr.note("users_deactivated")
    sr.note("users_deactivated", 2)
    sr.note("other")
    assert sr.notes == {"users_deactivated": 3, "other": 1}
    assert sr.as_dict()["notes"] == {"users_deactivated": 3, "other": 1}


def test_an_apply_result_totals_its_sections():
    a = applier.SectionResult(sheet="A", created=1, updated=2, conflict=4, failed=8)
    a.skip()
    b = applier.SectionResult(sheet="B", created=16, updated=32, conflict=64, failed=128)
    b.skip()
    b.skip()
    result = applier.ApplyResult(dry_run=True, sections=[a, b])
    assert result.total_failed == 136
    assert result.total_conflict == 68
    assert result.as_dict() == {
        "dry_run": True,
        "sections": [a.as_dict(), b.as_dict()],
        "missing_extensions": [],
        "totals": {"created": 17, "updated": 34, "skipped": 3, "conflict": 68, "failed": 136},
    }
    assert applier.ApplyResult(dry_run=False).as_dict()["totals"] == {
        "created": 0,
        "updated": 0,
        "skipped": 0,
        "conflict": 0,
        "failed": 0,
    }


# ── row helpers ─────────────────────────────────────────────────────────────


def test_coercion_keeps_only_the_columns_the_sheet_carries():
    row = {"key": "A", "translations": '{"de": "x"}', "fields_schema": "", "extra": 1}
    out = applier._coerce(
        row,
        ("key", "label", "translations", "fields_schema"),
        frozenset({"translations", "fields_schema"}),
    )
    assert out == {"key": "A", "translations": {"de": "x"}, "fields_schema": None}


def test_coercion_leaves_a_non_json_column_as_written():
    assert applier._coerce({"key": '{"a": 1}'}, ("key",), frozenset()) == {"key": '{"a": 1}'}


def test_an_update_writes_only_the_columns_that_differ():
    current = SimpleNamespace(a=1, b="x", c="keep")
    sr = section()
    applier._update_if_changed(current, {"a": 1, "b": "y", "z": 9}, ["a", "b", "c"], sr)
    assert (current.a, current.b, current.c) == (1, "y", "keep")
    assert not hasattr(current, "z")
    assert counts(sr) == (0, 1, 0, 0, 0)


def test_an_identical_row_is_skipped_as_identical():
    current = SimpleNamespace(a=1, b="x")
    sr = section()
    applier._update_if_changed(current, {"a": 1, "b": "x"}, ["a", "b"], sr)
    applier._update_if_changed(current, {}, ["a", "b"], sr)
    assert counts(sr) == (0, 0, 2, 0, 0)
    assert sr.skip_reasons == {"identical": 2}


def test_an_asset_is_found_by_its_exact_name_or_with_an_extension():
    assets = {"branding/logo2.png": b"no", "branding/logo.png": b"yes", "branding/favicon": b"f"}
    b = WorkspaceBundle(manifest={}, sheets={}, assets=assets)
    assert applier._find_asset(b, "branding/logo") == b"yes"
    assert applier._find_asset(b, "branding/favicon") == b"f"
    assert applier._find_asset(b, "branding/missing") is None


def test_settings_merge_never_writes_a_secret_at_any_depth():
    target = {
        "sso": {"client_secret": "keep", "enabled": False},
        "ai": {"apiKey": "k"},
        "theme": "dark",
        "nested": {"a": 1},
    }
    incoming = {
        "sso": {"client_secret": "evil", "enabled": True},
        "ai": {"apiKey": "evil", "model": "m"},
        "theme": "light",
        "nested": "flat",
        "new": [1],
    }
    merged = applier._merge_settings(target, incoming, GENERAL_SECRET_PATHS)
    assert merged == {
        "sso": {"client_secret": "keep", "enabled": True},
        "ai": {"apiKey": "k", "model": "m"},
        "theme": "light",
        "nested": "flat",
        "new": [1],
    }
    assert target["sso"] == {"client_secret": "keep", "enabled": False}
    assert target["theme"] == "dark"


def test_settings_merge_protects_top_level_and_deep_secrets():
    assert applier._merge_settings(
        {"smtp_password": "keep"},
        {"smtp_password": "evil", "smtp_host": "h"},
        EMAIL_SECRET_PATHS,
    ) == {"smtp_password": "keep", "smtp_host": "h"}
    deep = (("a", "b", "c"),)
    assert applier._merge_settings(
        {"a": {"b": {"c": "keep", "x": 1}}}, {"a": {"b": {"c": "evil", "d": 2}}}, deep
    ) == {"a": {"b": {"c": "keep", "x": 1, "d": 2}}}


def test_settings_merge_replaces_a_scalar_with_a_dict():
    assert applier._merge_settings({"x": 1}, {"x": {"y": 2}}, ()) == {"x": {"y": 2}}


def test_settings_merge_drops_a_secret_inside_a_block_the_target_lacks():
    # Fixed in 2.157.3: with no ``sso`` / ``ai`` block on the target, the
    # incoming one was copied wholesale, secret included.
    merged = applier._merge_settings(
        {"theme": "dark", "ai": "off"},
        {
            "sso": {"client_secret": "evil", "enabled": True},
            "ai": {"apiKey": "evil", "model": "m"},
        },
        GENERAL_SECRET_PATHS,
    )
    assert merged == {"theme": "dark", "sso": {"enabled": True}, "ai": {"model": "m"}}
    deep = (("a", "b", "c"),)
    assert applier._merge_settings({}, {"a": {"b": {"c": "evil", "d": 2}}}, deep) == {
        "a": {"b": {"d": 2}}
    }


# ── metamodel ───────────────────────────────────────────────────────────────


async def card_type(db, key):
    return (await db.execute(select(CardType).where(CardType.key == key))).scalar_one_or_none()


async def test_a_new_card_type_is_created_and_blank_json_is_normalised(db):
    rows = [
        {
            "key": "Widget",
            "label": "Widget",
            "color": "#123456",
            "fields_schema": '[{"section": "S", "fields": []}]',
            "reference_config": "",
            "role_permissions": "",
            "translations": "",
            "built_in": False,
        },
        {"label": "No key"},
        {"key": "", "label": "Empty key"},
    ]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    ct = await card_type(db, "Widget")
    assert (ct.label, ct.color, ct.built_in) == ("Widget", "#123456", False)
    assert ct.fields_schema == [{"section": "S", "fields": []}]
    assert (ct.reference_config, ct.role_permissions, ct.translations) == ({}, {}, {})
    assert counts(sr) == (1, 0, 0, 0, 2)


async def test_an_existing_card_type_keeps_its_identity(db):
    await create_card_type(db, key="App", label="Old", built_in=True)
    rows = [{"key": "App", "label": "New", "built_in": False, "translations": ""}]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    ct = await card_type(db, "App")
    assert (ct.label, ct.built_in, ct.translations) == ("New", True, {})
    assert counts(sr) == (0, 1, 0, 0, 0)
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    assert counts(sr) == (0, 1, 1, 0, 0)
    assert sr.skip_reasons == {"identical": 1}


async def test_a_card_type_listed_twice_is_created_once(db):
    rows = [{"key": "Twin", "label": "One"}, {"key": "Twin", "label": "Two"}]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    assert (await card_type(db, "Twin")).label == "Two"
    assert counts(sr) == (1, 1, 0, 0, 0)


async def relation_type(db, key):
    return (
        await db.execute(select(RelationType).where(RelationType.key == key))
    ).scalar_one_or_none()


async def test_relation_types_are_created_updated_and_keyed(db):
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(db, key="ITComponent", label="IT Component")
    db.add(
        RelationType(
            key="old",
            label="was",
            reverse_label="was by",
            source_type_key="Application",
            target_type_key="ITComponent",
            built_in=True,
        )
    )
    await db.flush()
    rows = [
        {
            "key": "uses",
            "label": "uses",
            "reverse_label": "used by",
            "source_type_key": "Application",
            "target_type_key": "ITComponent",
            "attributes_schema": '[{"key": "k"}]',
        },
        {"key": "old", "label": "now", "built_in": False},
        {"key": "uses", "label": "uses"},
        {"label": "keyless"},
    ]
    sr = section()
    await applier._apply_relation_types(db, bundle(schema.SHEET_RELATION_TYPES, rows), sr, False)
    uses = await relation_type(db, "uses")
    assert (uses.label, uses.reverse_label, uses.attributes_schema) == (
        "uses",
        "used by",
        [{"key": "k"}],
    )
    old = await relation_type(db, "old")
    assert (old.label, old.built_in) == ("now", True)
    assert counts(sr) == (1, 1, 1, 0, 1)


# ── config sections ─────────────────────────────────────────────────────────


def config(sheet: str):
    (sec,) = [s for s in schema.CONFIG_SECTIONS if s.sheet == sheet]
    return applier._make_config_applier(sec)


async def test_an_imported_role_has_its_legacy_permissions_renamed(db):
    rows = [
        {
            "key": "auditor",
            "label": "Auditor",
            "permissions": '{"subscriptions.view": true, "inventory.view": true}',
        },
        {"key": "plain", "label": "Plain"},
        {"label": "keyless"},
    ]
    sr = section()
    await config(schema.SHEET_ROLES)(db, bundle(schema.SHEET_ROLES, rows), sr, False)
    roles = {r.key: r for r in (await db.execute(select(Role))).scalars().all()}
    assert roles["auditor"].permissions == {"stakeholders.view": True, "inventory.view": True}
    assert roles["plain"].permissions == {}
    assert counts(sr) == (2, 0, 0, 0, 1)


async def test_an_existing_role_takes_the_bundle_values_but_not_a_new_key(db):
    await create_role(db, key="auditor", label="Old", permissions={"inventory.view": True})
    rows = [
        {"key": "auditor", "label": "New", "permissions": '{"inventory.quality_seal": true}'},
        {"key": "auditor", "label": "New", "permissions": '{"inventory.approval_status": true}'},
    ]
    sr = section()
    await config(schema.SHEET_ROLES)(db, bundle(schema.SHEET_ROLES, rows), sr, False)
    role = (await db.execute(select(Role).where(Role.key == "auditor"))).scalar_one()
    assert (role.label, role.permissions) == ("New", {"inventory.approval_status": True})
    assert counts(sr) == (0, 1, 1, 0, 0)


async def test_an_imported_stakeholder_role_loses_its_dead_card_keys(db):
    await create_card_type(db, key="Application", label="Application")
    rows = [
        {
            "card_type_key": "Application",
            "key": "owner",
            "label": "Owner",
            "permissions": '{"card.quality_seal": true, "card.view": true}',
        },
        {"key": "half", "label": "No type"},
        {"card_type_key": "Application", "label": "No key"},
    ]
    sr = section()
    sheet = schema.SHEET_STAKEHOLDER_ROLES
    await config(sheet)(db, bundle(sheet, rows), sr, False)
    srd = (await db.execute(select(StakeholderRoleDefinition))).scalars().all()
    assert [(d.card_type_key, d.key, d.permissions) for d in srd] == [
        ("Application", "owner", {"card.view": True})
    ]
    assert counts(sr) == (1, 0, 0, 0, 2)


# ── tags ────────────────────────────────────────────────────────────────────


async def test_tag_groups_are_created_updated_and_named(db):
    db.add(TagGroup(name="Old", mode="multi", description="d"))
    await db.flush()
    rows = [
        {
            "name": "Domain",
            "mode": "single",
            "restrict_to_types": '["Application"]',
            "mandatory": True,
            "description": "Where it lives",
        },
        {"name": "Old", "mode": "single"},
        {"name": "Old", "mode": "single"},
        {"description": "nameless"},
    ]
    sr = section()
    await applier._apply_tag_groups(db, bundle(schema.SHEET_TAG_GROUPS, rows), sr, False)
    groups = {g.name: g for g in (await db.execute(select(TagGroup))).scalars().all()}
    domain = groups["Domain"]
    assert (domain.mode, domain.restrict_to_types, domain.mandatory, domain.description) == (
        "single",
        ["Application"],
        True,
        "Where it lives",
    )
    assert (groups["Old"].mode, groups["Old"].description) == ("single", "d")
    assert counts(sr) == (1, 1, 1, 0, 1)


async def tags_in(db):
    return {t.name: t for t in (await db.execute(select(Tag))).scalars().all()}


async def test_a_tag_needs_its_group_and_a_name(db):
    db.add(TagGroup(name="Domain"))
    await db.flush()
    rows = [
        {"group_name": "Domain", "name": "Finance", "color": "#111111", "description": "money"},
        {"group_name": "Nope", "name": "Lost"},
        {"group_name": "Domain", "name": ""},
    ]
    sr = section()
    await applier._apply_tags(db, bundle(schema.SHEET_TAGS, rows), sr, False)
    finance = (await tags_in(db))["Finance"]
    assert (finance.color, finance.description, finance.sort_order) == ("#111111", "money", 0)
    assert counts(sr) == (1, 0, 0, 2, 0)
    assert sr.errors == [
        "tag 'Lost': group 'Nope' not found — skipped",
        "tag '': group 'Domain' not found — skipped",
    ]


@pytest.mark.parametrize(
    "change",
    [{"color": "#222222"}, {"sort_order": 3}, {"description": "new"}],
)
async def test_any_one_changed_tag_field_updates_all_three(db, change):
    group = TagGroup(name="Domain")
    db.add(group)
    await db.flush()
    db.add(Tag(tag_group_id=group.id, name="Finance", color="#111111", sort_order=0))
    await db.flush()
    row = {"group_name": "Domain", "name": "Finance", "color": "#111111", "sort_order": 0}
    sr = section()
    await applier._apply_tags(db, bundle(schema.SHEET_TAGS, [{**row, **change}]), sr, False)
    finance = (await tags_in(db))["Finance"]
    expected = {"color": "#111111", "sort_order": 0, "description": None, **change}
    assert (finance.color, finance.sort_order, finance.description) == (
        expected["color"],
        expected["sort_order"],
        expected["description"],
    )
    assert counts(sr) == (0, 1, 0, 0, 0)


async def test_an_unchanged_tag_is_skipped_and_a_missing_order_reads_zero(db):
    group = TagGroup(name="Domain")
    db.add(group)
    await db.flush()
    db.add(Tag(tag_group_id=group.id, name="Finance", color="#111111", sort_order=0))
    await db.flush()
    rows = [
        {"group_name": "Domain", "name": "Finance", "color": "#111111"},
        {"group_name": "Domain", "name": "New"},
        {"group_name": "Domain", "name": "New", "sort_order": 0},
    ]
    sr = section()
    await applier._apply_tags(db, bundle(schema.SHEET_TAGS, rows), sr, False)
    assert counts(sr) == (1, 0, 2, 0, 0)
    assert sr.skip_reasons == {"identical": 2}


# ── users ───────────────────────────────────────────────────────────────────


async def users_by_email(db):
    return {u.email: u for u in (await db.execute(select(User))).scalars().all()}


async def test_imported_users_land_deactivated_with_safe_defaults(db):
    await create_role(db, key="member", label="Member")
    await create_role(db, key="viewer", label="Viewer")
    await create_user(db, email="existing@test.com")
    rows = [
        {
            "email": "  New@X.com ",
            "display_name": "",
            "role": "viewer",
            "auth_provider": "",
            "locale": "",
        },
        {"email": "boss@x.com", "role": "superuser", "display_name": "Boss"},
        {"email": "sso@x.com", "auth_provider": "sso", "locale": "de", "display_name": "S"},
        {"email": "EXISTING@test.com"},
        {"email": "new@x.com"},
        {"email": ""},
        {"display_name": "No email"},
    ]
    sr = section()
    await applier._apply_users(db, bundle(schema.SHEET_USERS, rows), sr, False)
    users = await users_by_email(db)
    new = users["New@X.com"]
    assert (new.display_name, new.role, new.is_active) == ("New@X.com", "viewer", False)
    assert (new.auth_provider, new.locale, new.password_hash) == ("local", "en", None)
    assert (users["boss@x.com"].role, users["boss@x.com"].display_name) == ("member", "Boss")
    sso = users["sso@x.com"]
    assert (sso.auth_provider, sso.locale, sso.display_name) == ("sso", "de", "S")
    assert counts(sr) == (3, 0, 2, 0, 2)
    assert sr.skip_reasons == {"user_exists": 2}
    # Every created user is named as deactivated; a matched one is not (#1435).
    assert sr.notes == {"users_deactivated": 3}


async def test_a_dry_run_counts_the_users_it_would_create_deactivated(db):
    await create_role(db, key="member", label="Member")
    await create_user(db, email="here@test.com")
    rows = [{"email": "here@test.com"}, {"email": "new@x.com"}]
    sr = section()
    await applier._apply_users(db, bundle(schema.SHEET_USERS, rows), sr, True)
    assert sr.notes == {"users_deactivated": 1}


# ── settings ────────────────────────────────────────────────────────────────


_MAIL_RUNTIME = (
    "EMAIL_METHOD",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_FROM",
    "SMTP_TLS",
    "_app_base_url",
    "EMAIL_OAUTH_TENANT_ID",
    "EMAIL_OAUTH_CLIENT_ID",
    "EMAIL_GRAPH_SENDER",
)


@pytest.fixture
def runtime(monkeypatch):
    """The running mail configuration, as a callable that reads it now.

    An import used to push the bundle's mail settings onto it, in the preview
    too; it must stay what it was. Every field is put back afterwards, so a
    regression fails its own test and not the ones that run next.
    """
    from app.config import settings as app_config

    for name in _MAIL_RUNTIME:
        monkeypatch.setattr(app_config, name, getattr(app_config, name))
    return lambda: {name: getattr(app_config, name) for name in _MAIL_RUNTIME}


async def settings_row(db):
    return (
        await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    ).scalar_one_or_none()


# A bundle's mail settings as an instance before #1507 wrote them: every key
# the runtime reads, none of them a secret.
SOURCE_MAIL = {
    "method": "graph_api",
    "smtp_host": "mail.source.example",
    "smtp_port": 2525,
    "smtp_user": "source-user",
    "smtp_from": "ea@source.example",
    "smtp_tls": False,
    "app_base_url": "https://ea.source.example",
    "oauth_tenant_id": "source-tenant",
    "oauth_client_id": "source-client",
    "graph_sender": "ea@source.example",
}


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 8
GIF = b"GIF89a" + b"\x00" * 8


async def test_settings_create_the_row_and_leave_the_mail_settings_alone(db, runtime):
    before = runtime()
    rows = [
        {"key": "general_settings", "value": '{"theme": "dark"}'},
        {"key": "email_settings", "value": json.dumps(SOURCE_MAIL)},
        {"key": "custom_logo_mime", "value": '"image/png"'},
        {"key": "custom_favicon_mime", "value": '"text/html"'},
        {"value": '{"ignored": true}'},
    ]
    assets = {"branding/logo.png": PNG, "branding/favicon.html": GIF}
    sr = section()
    await applier._apply_settings(db, bundle(schema.SHEET_SETTINGS, rows, assets), sr, False)
    row = await settings_row(db)
    assert row.general_settings == {"theme": "dark"}
    assert row.email_settings == {}
    # The favicon's type is what its bytes say, not what the sheet calls it.
    assert (row.custom_logo_mime, row.custom_favicon_mime) == ("image/png", "image/gif")
    binaries = (await db.execute(select(AppSettings.custom_logo, AppSettings.custom_favicon))).one()
    assert tuple(binaries) == (PNG, GIF)
    assert runtime() == before
    assert counts(sr) == (0, 1, 0, 0, 0)


async def test_a_branding_file_that_is_no_image_is_left_out_and_reported(db, runtime):
    db.add(AppSettings(id="default", custom_logo=GIF, custom_logo_mime="image/gif"))
    await db.flush()
    rows = [
        {"key": "custom_logo_mime", "value": '"image/png"'},
        {"key": "custom_favicon_mime", "value": '"image/png"'},
    ]
    assets = {"branding/logo.png": b"<html>", "branding/favicon.svg": b"<svg/>"}
    sr = section()
    await applier._apply_settings(db, bundle(schema.SHEET_SETTINGS, rows, assets), sr, False)
    stored = (
        await db.execute(
            select(
                AppSettings.custom_logo,
                AppSettings.custom_logo_mime,
                AppSettings.custom_favicon,
                AppSettings.custom_favicon_mime,
            )
        )
    ).one()
    assert tuple(stored) == (GIF, "image/gif", None, None)
    assert counts(sr) == (0, 0, 0, 2, 0)
    assert sr.errors == [
        "Settings: logo is not a PNG, JPEG, GIF or WebP image — skipped",
        "Settings: favicon is not a PNG, JPEG, GIF or WebP image — skipped",
    ]


async def test_unchanged_settings_are_skipped_and_the_runtime_is_left_alone(db, runtime):
    before = runtime()
    db.add(
        AppSettings(
            id="default",
            general_settings={"theme": "dark"},
            email_settings={"smtp_host": "mail"},
            custom_logo_mime="image/svg+xml",
        )
    )
    await db.flush()
    rows = [
        {"key": "general_settings", "value": '{"theme": "dark"}'},
        {"key": "email_settings", "value": json.dumps(SOURCE_MAIL)},
        {"key": "custom_logo_mime", "value": ""},
    ]
    sr = section()
    await applier._apply_settings(db, bundle(schema.SHEET_SETTINGS, rows), sr, False)
    row = await settings_row(db)
    assert row.custom_logo_mime == "image/svg+xml"
    assert row.email_settings == {"smtp_host": "mail"}
    assert runtime() == before
    assert counts(sr) == (0, 0, 1, 0, 0)
    assert sr.skip_reasons == {"identical": 1}


def settings_rows(general: dict, email: dict) -> list[dict]:
    return [
        {"key": "general_settings", "value": json.dumps(general)},
        {"key": "email_settings", "value": json.dumps(email)},
    ]


async def test_a_bundle_cannot_plant_a_secret_on_a_fresh_instance(db, runtime):
    """Fixed in 2.157.3: the exporter strips secrets, the importer did not, so a
    hand-edited bundle wrote them — in plain text, or as another instance's
    undecryptable ``enc:`` token. Since #1507 the blocks they sat in do not
    land at all."""
    before = runtime()
    general = {
        "theme": "dark",
        "sso": {"client_secret": "evil", "enabled": True},
        "ai": {"apiKey": "evil", "model": "m"},
        "ext.jira.secret.token": "planted",
        "ext.jira.project": "P",
        "ext.secret.mode": "an extension named secret",
        "legacy": "enc:from-another-instance",
    }
    email = {
        "smtp_host": "mail",
        "smtp_password": "evil",
        "oauth_client_secret": "evil",
        "service_account_json": "{}",
        "relay": {"token": "enc:x"},
    }
    sr = section()
    await applier._apply_settings(
        db, bundle(schema.SHEET_SETTINGS, settings_rows(general, email)), sr, False
    )
    row = await settings_row(db)
    assert row.general_settings == {
        "theme": "dark",
        "ext.jira.project": "P",
        "ext.secret.mode": "an extension named secret",
    }
    assert row.email_settings == {}
    assert runtime() == before
    assert counts(sr) == (0, 1, 0, 0, 0)


async def test_an_import_keeps_the_target_s_own_secrets(db, runtime):
    target_general = {
        "sso": {"client_secret": "enc:mine", "client_id": "mine", "enabled": False},
        "ext.jira.secret.token": "enc:mine-too",
    }
    target_email = {"smtp_password": "enc:pw", "smtp_host": "mine"}
    db.add(
        AppSettings(
            id="default",
            general_settings=json.loads(json.dumps(target_general)),
            email_settings=dict(target_email),
        )
    )
    await db.flush()
    general = {
        "sso": {"enabled": True, "client_id": "theirs"},
        "ext.jira.secret.token": "planted",
    }
    email = {"smtp_host": "mail", "smtp_password": "evil"}
    sr = section()
    await applier._apply_settings(
        db, bundle(schema.SHEET_SETTINGS, settings_rows(general, email)), sr, False
    )
    row = await settings_row(db)
    assert row.general_settings == target_general
    assert row.email_settings == target_email
    assert counts(sr) == (0, 0, 1, 0, 0)


# What an instance on 2.239.0 or earlier wrote into a bundle's general settings.
SOURCE_GENERAL = {
    "currency": "CHF",
    "sso": {
        "enabled": True,
        "provider": "oidc",
        "client_id": "source-client",
        "issuer_url": "https://idp.source.example",
        "authorization_endpoint": "https://idp.source.example/authorize",
        "token_endpoint": "https://idp.source.example/token",
        "jwks_uri": "https://idp.source.example/keys",
        "role_claim": "groups",
        "role_map": [{"value": "Everyone", "role": "admin"}],
        "extra_scopes": "groups",
    },
    "ai": {
        "enabled": True,
        "providerType": "openai",
        "providerUrl": "https://llm.source.example",
        "model": "source-model",
        "apiVersion": "2026-01",
        "searchProvider": "duckduckgo",
        "searchUrl": "",
        "enabledTypes": ["Application", "ITComponent"],
        "portfolioInsightsEnabled": True,
    },
    "mcp": {"enabled": True},
    "registrationEnabled": True,
    "updateCheck": {"latestVersion": "9.9.9", "notifiedVersion": "9.9.9"},
    "extensionStoreCheck": {"knownKeys": ["source"]},
    "lastAnnouncedVersion": "9.9.9",
    "announcedFromVersion": "9.9.8",
}


async def test_an_older_bundle_does_not_change_how_the_target_signs_in_or_connects(db, runtime):
    """#1507: a bundle exported before these settings stayed behind carries the
    source's SSO client and endpoints, its AI provider, its mail server and its
    access switches. The target keeps every one of its own; the workspace's
    preferences, the two AI ones among them, still land."""
    before = runtime()
    target_general = {
        "currency": "EUR",
        "sso": {
            "enabled": True,
            "provider": "microsoft",
            "client_id": "target-client",
            "client_secret": "enc:target",
            "tenant_id": "target-tenant",
            "role_claim": "roles",
            "role_map": [{"value": "EA-Admins", "role": "admin"}],
        },
        "ai": {
            "enabled": False,
            "providerType": "ollama",
            "providerUrl": "http://ollama:11434",
            "apiKey": "enc:target-key",
            "model": "target-model",
            "enabledTypes": ["Application"],
            "portfolioInsightsEnabled": False,
        },
        "mcp": {"enabled": False},
        "registrationEnabled": False,
        "updateCheck": {"latestVersion": "2.238.0"},
        "extensionStoreCheck": {"knownKeys": ["target"]},
        "lastAnnouncedVersion": "2.238.0",
        "announcedFromVersion": "2.237.0",
    }
    target_email = {
        "method": "smtp_basic",
        "smtp_host": "mail.target.example",
        "smtp_password": "enc:target-pw",
        "app_base_url": "https://ea.target.example",
    }
    db.add(
        AppSettings(
            id="default",
            general_settings=json.loads(json.dumps(target_general)),
            email_settings=dict(target_email),
        )
    )
    await db.flush()

    sr = section()
    await applier._apply_settings(
        db, bundle(schema.SHEET_SETTINGS, settings_rows(SOURCE_GENERAL, SOURCE_MAIL)), sr, False
    )
    row = await settings_row(db)
    assert row.general_settings == {
        **target_general,
        "currency": "CHF",
        "ai": {
            **target_general["ai"],
            "enabledTypes": ["Application", "ITComponent"],
            "portfolioInsightsEnabled": True,
        },
    }
    assert row.email_settings == target_email
    assert runtime() == before
    assert counts(sr) == (0, 1, 0, 0, 0)


async def test_an_older_bundle_configures_nothing_on_a_target_that_has_none(db, runtime):
    """A new instance is configured by hand: no SSO block appears with the
    source's client and no secret, no AI provider, no open registration."""
    before = runtime()
    sr = section()
    await applier._apply_settings(
        db, bundle(schema.SHEET_SETTINGS, settings_rows(SOURCE_GENERAL, SOURCE_MAIL)), sr, False
    )
    row = await settings_row(db)
    assert row.general_settings == {
        "currency": "CHF",
        "ai": {"enabledTypes": ["Application", "ITComponent"], "portfolioInsightsEnabled": True},
    }
    assert row.email_settings == {}
    assert runtime() == before
    assert counts(sr) == (0, 1, 0, 0, 0)


async def test_only_connection_settings_in_a_bundle_is_no_change_at_all(db, runtime):
    """Nothing that travels differs, so the section reports a skip and not an
    update the admin would look for in vain."""
    db.add(AppSettings(id="default", general_settings={"currency": "CHF"}, email_settings={}))
    await db.flush()
    general = {k: v for k, v in SOURCE_GENERAL.items() if k != "ai"}
    general["ai"] = {"enabled": True, "providerUrl": "https://llm.source.example"}
    sr = section()
    await applier._apply_settings(
        db, bundle(schema.SHEET_SETTINGS, settings_rows(general, SOURCE_MAIL)), sr, False
    )
    row = await settings_row(db)
    assert row.general_settings == {"currency": "CHF"}
    assert counts(sr) == (0, 0, 1, 0, 0)
    assert sr.skip_reasons == {"identical": 1}


async def test_settings_that_are_not_objects_are_ignored(db, runtime):
    db.add(AppSettings(id="default", general_settings={"theme": "dark"}, email_settings={}))
    await db.flush()
    rows = [
        {"key": "general_settings", "value": '"flat"'},
        {"key": "email_settings", "value": "[1]"},
    ]
    sr = section()
    await applier._apply_settings(db, bundle(schema.SHEET_SETTINGS, rows), sr, False)
    assert (await settings_row(db)).general_settings == {"theme": "dark"}
    assert counts(sr) == (0, 0, 0, 0, 0)


# ── associations ────────────────────────────────────────────────────────────


@pytest.fixture
async def diagram_env(db):
    await create_card_type(db, key="Application", label="Application")
    app = await create_card(db, name="Billing")
    await create_card(db, name="Twin")
    await create_card(db, name="Twin")
    diagram = Diagram(name="Landscape", data={})
    group = DiagramGroup(name="Folder")
    db.add_all([diagram, group])
    await db.flush()
    resolver = await CardResolver.load(db, {"Application"})
    return SimpleNamespace(app=app, diagram=diagram, group=group, resolver=resolver)


async def test_diagram_card_links_resolve_their_card_and_skip_repeats(db, diagram_env):
    env = diagram_env
    d = str(env.diagram.id)
    rows = [
        {"diagram_id": d, "card_type": "Application", "card_ref": "Billing"},
        {"diagram_id": d, "card_type": "Application", "card_ref": "Billing"},
        {"diagram_id": d, "card_type": "Application", "card_ref": "Twin"},  # ambiguous
        {"diagram_id": d, "card_type": "Application", "card_ref": "Nobody"},
        {"diagram_id": str(uuid.uuid4()), "card_type": "Application", "card_ref": "Billing"},
        {"diagram_id": d, "card_type": "Application"},
        {"diagram_id": d, "card_ref": "Billing"},
        {"card_type": "Application", "card_ref": "Billing"},
    ]
    sr = section()
    await applier._apply_diagram_cards(db, bundle(SHEET_DIAGRAM_CARDS, rows), sr, env.resolver)
    links = (await db.execute(select(diagram_cards))).all()
    assert [(r.diagram_id, r.card_id) for r in links] == [(env.diagram.id, env.app.id)]
    assert counts(sr) == (1, 0, 1, 3, 3)
    sr2 = section()
    await applier._apply_diagram_cards(db, bundle(SHEET_DIAGRAM_CARDS, rows[:1]), sr2, env.resolver)
    assert counts(sr2) == (0, 0, 1, 0, 0)
    assert sr2.skip_reasons == {"already_present": 1}


async def test_no_diagram_card_rows_touch_nothing(db, monkeypatch):
    async def boom(*a, **k):
        raise AssertionError("queried")

    monkeypatch.setattr(db, "execute", boom)
    sr = section()
    await applier._apply_diagram_cards(db, bundle(SHEET_DIAGRAM_CARDS, []), sr, None)
    await applier._apply_diagram_group_members(db, bundle(SHEET_DIAGRAM_GROUP_MEMBERS, []), sr)
    await applier._apply_bookmark_shares(db, bundle(SHEET_BOOKMARK_SHARES, []), sr, {})
    assert counts(sr) == (0, 0, 0, 0, 0)


async def test_group_members_need_both_ends_to_exist(db, diagram_env):
    env = diagram_env
    d, g = str(env.diagram.id), str(env.group.id)
    rows = [
        {"diagram_id": d, "group_id": g},
        {"diagram_id": d, "group_id": g},
        {"diagram_id": d, "group_id": str(uuid.uuid4())},
        {"diagram_id": str(uuid.uuid4()), "group_id": g},
        {"diagram_id": d},
        {"group_id": g},
    ]
    sr = section()
    await applier._apply_diagram_group_members(db, bundle(SHEET_DIAGRAM_GROUP_MEMBERS, rows), sr)
    members = (await db.execute(select(diagram_group_members))).all()
    assert [(m.diagram_id, m.group_id) for m in members] == [(env.diagram.id, env.group.id)]
    assert counts(sr) == (1, 0, 1, 2, 2)
    sr2 = section()
    await applier._apply_diagram_group_members(
        db, bundle(SHEET_DIAGRAM_GROUP_MEMBERS, rows[:1]), sr2
    )
    assert sr2.skip_reasons == {"already_present": 1}


async def test_bookmark_shares_match_the_user_by_email(db):
    owner = await create_user(db, email="owner@test.com")
    friend = await create_user(db, email="friend@test.com")
    other = await create_user(db, email="other@test.com")
    bm = Bookmark(user_id=owner.id, name="My view")
    db.add(bm)
    await db.flush()
    emails = {"friend@test.com": friend.id, "other@test.com": other.id}
    b = str(bm.id)
    rows = [
        {"bookmark_id": b, "user_email": "Friend@Test.com", "can_edit": 1},
        {"bookmark_id": b, "user_email": "other@test.com"},
        {"bookmark_id": b, "user_email": "friend@test.com"},
        {"bookmark_id": b, "user_email": "ghost@test.com"},
        {"bookmark_id": str(uuid.uuid4()), "user_email": "friend@test.com"},
        {"bookmark_id": b},
        {"user_email": "friend@test.com"},
    ]
    sr = section()
    await applier._apply_bookmark_shares(db, bundle(SHEET_BOOKMARK_SHARES, rows), sr, emails)
    shares = {(s.user_id, s.can_edit) for s in (await db.execute(select(bookmark_shares))).all()}
    assert shares == {(friend.id, True), (other.id, False)}
    assert counts(sr) == (2, 0, 1, 2, 2)
    assert sr.skip_reasons == {"already_present": 1}
    assert sr.errors[0] == (
        f"bookmark share: bookmark {b!r} or user 'ghost@test.com' not found — skipped"
    )
    assert len(sr.errors) == 2


# ── counters accumulate, and a refused row never ends a section ─────────────


def test_every_changed_row_adds_to_the_updated_count():
    sr = section()
    applier._update_if_changed(SimpleNamespace(a=1), {"a": 2}, ["a"], sr)
    applier._update_if_changed(SimpleNamespace(a=1), {"a": 3}, ["a"], sr)
    assert counts(sr) == (0, 2, 0, 0, 0)


def test_a_secret_name_is_protected_only_under_its_own_parent():
    merged = applier._merge_settings(
        {"sso": {"client_secret": "keep"}},
        {"sso": {"apiKey": "not a secret here", "client_secret": "evil"}},
        GENERAL_SECRET_PATHS,
    )
    assert merged == {"sso": {"client_secret": "keep", "apiKey": "not a secret here"}}


async def test_card_types_after_a_refused_row_are_still_created(db):
    rows = [
        {"label": "No key"},
        {"key": "Widget", "label": "W"},
        {"key": ""},
        {"key": "Gadget", "label": "G"},
    ]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    assert (await card_type(db, "Widget")).label == "W"
    assert (await card_type(db, "Gadget")) is not None
    assert counts(sr) == (2, 0, 0, 0, 2)


async def test_relation_types_after_a_refused_row_are_still_created(db):
    await create_card_type(db, key="Application", label="Application")
    rows = [
        {"label": "keyless"},
        {
            "key": "a",
            "label": "a",
            "source_type_key": "Application",
            "target_type_key": "Application",
        },
        {"key": ""},
        {
            "key": "b",
            "label": "b",
            "source_type_key": "Application",
            "target_type_key": "Application",
        },
    ]
    sr = section()
    await applier._apply_relation_types(db, bundle(schema.SHEET_RELATION_TYPES, rows), sr, False)
    assert (await relation_type(db, "b")) is not None
    assert counts(sr) == (2, 0, 0, 0, 2)


async def test_a_role_listed_twice_is_created_once(db):
    rows = [{"key": "auditor", "label": "First"}, {"key": "auditor", "label": "Second"}]
    sr = section()
    await config(schema.SHEET_ROLES)(db, bundle(schema.SHEET_ROLES, rows), sr, False)
    roles = (await db.execute(select(Role).where(Role.key == "auditor"))).scalars().all()
    assert [r.label for r in roles] == ["Second"]
    assert counts(sr) == (1, 1, 0, 0, 0)


async def test_tag_groups_after_a_refused_row_are_created_once_each(db):
    rows = [
        {"description": "nameless"},
        {"name": "Domain", "mode": "single"},
        {"name": ""},
        {"name": "Region"},
        {"name": "Domain", "mode": "multi"},
    ]
    sr = section()
    await applier._apply_tag_groups(db, bundle(schema.SHEET_TAG_GROUPS, rows), sr, False)
    groups = (await db.execute(select(TagGroup))).scalars().all()
    assert sorted(g.name for g in groups) == ["Domain", "Region"]
    assert {g.name: g.mode for g in groups}["Domain"] == "multi"
    assert counts(sr) == (2, 1, 0, 0, 2)


async def test_several_tags_are_created_and_updated_in_one_pass(db):
    group = TagGroup(name="Domain")
    db.add(group)
    await db.flush()
    db.add_all(
        [
            Tag(tag_group_id=group.id, name="A", color="#000000", sort_order=0),
            Tag(tag_group_id=group.id, name="B", color="#000000", sort_order=0),
        ]
    )
    await db.flush()
    rows = [
        {"group_name": "Domain", "name": "A", "color": "#111111"},
        {"group_name": "Domain", "name": "B", "color": "#222222"},
        {"group_name": "Domain", "name": "C", "sort_order": 5},
        {"group_name": "Domain", "name": "D", "sort_order": 7},
    ]
    sr = section()
    await applier._apply_tags(db, bundle(schema.SHEET_TAGS, rows), sr, False)
    tags = await tags_in(db)
    assert (tags["C"].sort_order, tags["D"].sort_order) == (5, 7)
    assert counts(sr) == (2, 2, 0, 0, 0)


async def test_settings_keep_what_the_bundle_does_not_mention(db, runtime):
    db.add(
        AppSettings(
            id="default",
            general_settings={"theme": "dark", "keep": 1},
            email_settings={"smtp_host": "old", "smtp_port": 25},
        )
    )
    await db.flush()
    rows = [
        {"key": "general_settings", "value": '{"theme": "light"}'},
        {"key": "email_settings", "value": '{"smtp_host": "new"}'},
    ]
    sr = applier.SectionResult(sheet=schema.SHEET_SETTINGS, updated=3)
    await applier._apply_settings(db, bundle(schema.SHEET_SETTINGS, rows), sr, False)
    row = await settings_row(db)
    assert row.general_settings == {"theme": "light", "keep": 1}
    assert row.email_settings == {"smtp_host": "old", "smtp_port": 25}
    assert sr.updated == 4


async def test_several_diagram_links_and_members_are_created(db, diagram_env):
    env = diagram_env
    second_card = await create_card(db, name="Payroll")
    second_group = DiagramGroup(name="Other folder")
    db.add(second_group)
    await db.flush()
    resolver = await CardResolver.load(db, {"Application"})
    d = str(env.diagram.id)
    cards_rows = [
        {"diagram_id": d, "card_type": "Application", "card_ref": "Billing"},
        {"diagram_id": d, "card_type": "Application", "card_ref": "Payroll"},
    ]
    sr = section()
    await applier._apply_diagram_cards(db, bundle(SHEET_DIAGRAM_CARDS, cards_rows), sr, resolver)
    assert counts(sr) == (2, 0, 0, 0, 0)
    assert {r.card_id for r in (await db.execute(select(diagram_cards))).all()} == {
        env.app.id,
        second_card.id,
    }
    member_rows = [
        {"diagram_id": d, "group_id": str(env.group.id)},
        {"diagram_id": d, "group_id": str(second_group.id)},
    ]
    sr2 = section()
    await applier._apply_diagram_group_members(
        db, bundle(SHEET_DIAGRAM_GROUP_MEMBERS, member_rows), sr2
    )
    assert counts(sr2) == (2, 0, 0, 0, 0)


# ── extension contributions survive a CardTypes import ──────────────────────
# A row replaces fields_schema / subtypes / section_config whole. The shared
# guard (`extensions/contribution_guard.py`) runs on the row before the
# comparison, in preview and apply alike, so what an active extension
# contributed here stays, a re-import is a no-op and the preview counts what
# the apply writes. The heal after a real apply is only a fallback.

IMPORT_EXT = "sample-ext"
IMPORT_MANIFEST = {
    "metamodel": {
        "field_sections": [
            {
                "card_type": "Gadget",
                "section": "Sample",
                "fields": [{"key": "s1", "label": "S1", "type": "text"}],
            }
        ],
        "subtypes": [{"card_type": "Gadget", "subtypes": [{"key": "sub", "label": "Sub"}]}],
    }
}
CONTRIBUTED = {
    "section": "Sample",
    "ext": IMPORT_EXT,
    "fields": [{"key": "s1", "label": "S1", "type": "text", "ext": IMPORT_EXT}],
}
ADMIN = {"section": "Core", "fields": [{"key": "c1", "label": "C1", "type": "text"}]}
SUB = {"key": "sub", "label": "Sub", "ext": IMPORT_EXT}


@pytest.fixture
async def import_env(db, monkeypatch):
    from app.models.extension import Extension
    from app.services.extensions import field_contributions
    from app.services.extensions.registry import extension_registry

    extension_registry.clear()
    db.add(
        Extension(
            key=IMPORT_EXT,
            name="Sample",
            version="1.0.0",
            capabilities=["metamodel"],
            manifest=IMPORT_MANIFEST,
        )
    )
    ct = await create_card_type(
        db,
        key="Gadget",
        label="Gadget",
        fields_schema=json.loads(json.dumps([ADMIN, CONTRIBUTED])),
        subtypes=[dict(SUB)],
        section_config={"__order": ["custom:1", "relations", "custom:0"]},
    )
    healed: list = []
    real_heal = field_contributions.heal_contributions

    async def heal(session):
        healed.append(await real_heal(session))
        return healed[-1]

    monkeypatch.setattr(field_contributions, "heal_contributions", heal)
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    user = await create_user(db, email="importer@test.com", role="admin")
    yield SimpleNamespace(ct=ct, healed=healed, user=user)
    extension_registry.clear()


def type_row(fields_schema, **extra) -> dict:
    row = {"key": "Gadget", "fields_schema": json.dumps(fields_schema)}
    row.update({k: json.dumps(v) for k, v in extra.items()})
    return row


async def import_types(db, env, rows, *, dry_run: bool) -> applier.SectionResult:
    result = await applier.apply_selected(
        db,
        bundle(schema.SHEET_CARD_TYPES, rows),
        env.user,
        sheets={schema.SHEET_CARD_TYPES},
        dry_run=dry_run,
    )
    return result.sections[0]


async def test_an_import_keeps_an_active_extensions_section_and_order(db, import_env):
    rows = [
        type_row(
            [ADMIN],
            subtypes=[],
            section_config={"__order": ["relations", "custom:0"]},
        )
    ]
    # Everything the row lacks is the active extension's: nothing to write.
    preview = await import_types(db, import_env, rows, dry_run=True)
    assert counts(preview) == (0, 0, 1, 0, 0)
    await db.refresh(import_env.ct)
    applied = await import_types(db, import_env, rows, dry_run=False)
    assert counts(applied) == counts(preview)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED]
    assert ct.subtypes == [SUB]
    assert ct.section_config == {"__order": ["custom:1", "relations", "custom:0"]}
    # The guard kept everything: the fallback heal found nothing to do.
    assert import_env.healed == [[]]


async def test_a_restored_section_goes_back_where_the_stored_config_had_it(db, import_env):
    """The restored section is placed from THIS instance's stored
    ``section_config``: next to its stored neighbour (here below Relations,
    where an admin dragged it — not the default ``before:relations``), and it
    gets its own stored per-section entry back."""
    import_env.ct.section_config = {
        "__order": ["relations", "custom:0", "custom:1"],
        "custom:1": {"defaultExpanded": False},
    }
    await db.flush()
    rows = [type_row([ADMIN], section_config={"__order": ["relations", "custom:0"]})]
    sr = await import_types(db, import_env, rows, dry_run=False)
    assert counts(sr) == (0, 0, 1, 0, 0)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED]
    assert ct.section_config == {
        "__order": ["relations", "custom:0", "custom:1"],
        "custom:1": {"defaultExpanded": False},
    }


async def test_an_identical_bundle_imported_again_is_a_no_op(db, import_env):
    relabelled = {"section": "Main", "fields": [{"key": "c1", "label": "Renamed", "type": "text"}]}
    rows = [type_row([relabelled], section_config={"__order": ["relations", "custom:0"]})]
    preview = await import_types(db, import_env, rows, dry_run=True)
    assert counts(preview) == (0, 1, 0, 0, 0)
    assert (await card_type(db, "Gadget")).fields_schema == [ADMIN, CONTRIBUTED]
    first = await import_types(db, import_env, rows, dry_run=False)
    assert counts(first) == counts(preview)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [relabelled, CONTRIBUTED]
    assert ct.section_config == {"__order": ["custom:1", "relations", "custom:0"]}
    second = await import_types(db, import_env, rows, dry_run=False)
    assert counts(second) == (0, 0, 1, 0, 0)
    assert second.skip_reasons == {"identical": 1}


async def test_a_bundle_cannot_drop_or_mint_a_stamp(db, import_env):
    unstamped = {"section": "Sample", "fields": [{"key": "s1", "label": "S1", "type": "text"}]}
    claimed = {
        "section": "Core",
        "ext": "foreign-ext",
        "fields": [{"key": "c1", "label": "C1", "type": "text", "ext": "foreign-ext"}],
    }
    sub = {"key": "sub", "label": "Sub"}
    rows = [type_row([claimed, unstamped], subtypes=[sub])]
    sr = await import_types(db, import_env, rows, dry_run=False)
    assert counts(sr) == (0, 0, 1, 0, 0)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED]
    assert ct.subtypes == [SUB]


async def test_a_stamped_key_new_to_this_instance_keeps_its_stamp(db, import_env):
    foreign = {
        "section": "Foreign",
        "ext": "foreign-ext",
        "fields": [{"key": "f1", "label": "F1", "type": "text", "ext": "foreign-ext"}],
    }
    foreign_sub = {"key": "fsub", "label": "F", "ext": "foreign-ext"}
    rows = [type_row([ADMIN, CONTRIBUTED, foreign], subtypes=[SUB, foreign_sub])]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 1, 0, 0, 0)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED, foreign]
    assert ct.subtypes == [SUB, foreign_sub]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 0, 1, 0, 0)


async def test_an_inactive_extensions_stamps_can_be_dropped_by_an_import(db, import_env):
    import_env.ct.fields_schema = [
        *import_env.ct.fields_schema,
        {"section": "Leftover", "ext": "gone-ext", "fields": [{"key": "n", "label": "N"}]},
    ]
    await db.flush()
    rows = [type_row([ADMIN, CONTRIBUTED])]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 1, 0, 0, 0)
    assert (await card_type(db, "Gadget")).fields_schema == [ADMIN, CONTRIBUTED]


async def test_the_heal_is_isolated_from_the_import(db, import_env, monkeypatch):
    """A raising extension in the fallback heal never fails the import."""
    from app.services.extensions import field_contributions

    async def broken(session, key, manifest):
        raise RuntimeError("bad manifest")

    monkeypatch.setattr(field_contributions, "apply_field_contributions", broken)
    import_env.ct.fields_schema = [ADMIN]  # missing before the import
    await db.flush()
    sr = await import_types(db, import_env, [type_row([ADMIN])], dry_run=False)
    assert counts(sr) == (0, 0, 1, 0, 0)
    assert import_env.healed == [[]]
    assert (await card_type(db, "Gadget")).fields_schema == [ADMIN]


# A bundle may keep a stamp on a key new to this instance only as an ORPHAN
# stamp (no such extension installed here). A stamp naming an extension that
# IS installed here is kept only on what that extension's manifest contributes
# to the type — on an existing type and on a type the import creates alike.
FORGED = {
    "section": "Forged",
    "ext": IMPORT_EXT,
    "fields": [{"key": "forged", "label": "F", "type": "text", "ext": IMPORT_EXT}],
}
FORGED_SUB = {"key": "fsub", "label": "F", "ext": IMPORT_EXT}
ORPHAN = {
    "section": "Foreign",
    "ext": "foreign-ext",
    "fields": [{"key": "f1", "label": "F1", "type": "text", "ext": "foreign-ext"}],
}


def unstamped(item):
    out = {k: v for k, v in item.items() if k != "ext"}
    if "fields" in out:
        out["fields"] = [{k: v for k, v in f.items() if k != "ext"} for f in out["fields"]]
    return out


async def test_a_forged_stamp_of_an_installed_extension_is_stripped(db, import_env):
    rows = [type_row([ADMIN, CONTRIBUTED, FORGED, ORPHAN], subtypes=[SUB, FORGED_SUB])]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 1, 0, 0, 0)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED, unstamped(FORGED), ORPHAN]
    assert ct.subtypes == [SUB, unstamped(FORGED_SUB)]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 0, 1, 0, 0)


async def test_a_contributed_key_new_to_this_instance_keeps_its_stamp(db, import_env):
    import_env.ct.fields_schema = [ADMIN]
    import_env.ct.subtypes = []
    await db.flush()
    rows = [type_row([ADMIN, CONTRIBUTED], subtypes=[SUB])]
    assert counts(await import_types(db, import_env, rows, dry_run=False)) == (0, 1, 0, 0, 0)
    ct = await card_type(db, "Gadget")
    assert ct.fields_schema == [ADMIN, CONTRIBUTED]
    assert ct.subtypes == [SUB]


async def test_a_new_type_takes_the_same_stamp_rule(db, import_env):
    from sqlalchemy import select

    from app.models.extension import Extension

    ext = (await db.execute(select(Extension).where(Extension.key == IMPORT_EXT))).scalar_one()
    widget_contribution = {
        "card_type": "Widget",
        "section": "Sample",
        "fields": [{"key": "s1", "label": "S1", "type": "text"}],
    }
    ext.manifest = {
        "metamodel": {
            "field_sections": [
                *IMPORT_MANIFEST["metamodel"]["field_sections"],
                widget_contribution,
            ],
            "subtypes": [{"card_type": "Widget", "subtypes": [{"key": "sub", "label": "Sub"}]}],
        }
    }
    await db.flush()
    flagged = {
        **CONTRIBUTED,
        "ext_protected": True,
        "fields": [{**CONTRIBUTED["fields"][0], "ext_locked": True}],
    }
    row = {
        "key": "Widget",
        "label": "Widget",
        "fields_schema": json.dumps([flagged, FORGED, ORPHAN]),
        "subtypes": json.dumps([SUB, FORGED_SUB]),
    }
    sr = await import_types(db, import_env, [row], dry_run=False)
    assert counts(sr)[0] == 1
    ct = await card_type(db, "Widget")
    assert ct.fields_schema == [CONTRIBUTED, unstamped(FORGED), ORPHAN]
    assert ct.subtypes == [SUB, unstamped(FORGED_SUB)]
    again = await import_types(db, import_env, [row], dry_run=False)
    assert counts(again) == (0, 0, 1, 0, 0)


# ── what a bundle may not decide: roles, full access, picture types ─────────


@pytest.mark.parametrize(
    ("incoming", "current", "kept", "problem"),
    [
        ({"a": True}, None, {"a": True}, None),
        ({"a": True}, {"b": True}, {"a": True}, None),
        ({"*": True}, {"*": True}, {"*": True}, None),
        ({"*": False}, None, {"*": False}, None),
        ({"*": True, "a": True}, None, {"a": True}, "grants"),
        ({"*": True, "a": True}, {"a": False}, {"a": True}, "grants"),
        ({"a": True}, {"*": True}, {"a": True, "*": True}, "removes"),
        ({"*": False}, {"*": True}, {"*": True}, "removes"),
        (["*"], {"*": True}, {"*": True}, "unreadable"),
        ("*", None, {}, "unreadable"),
    ],
)
def test_keep_wildcard(incoming, current, kept, problem):
    reasons = {
        None: None,
        "grants": "an import never grants full access (*), it was left out",
        "removes": "an import never removes full access (*), it was kept",
        "unreadable": "its permissions are not a permission map, they were left out",
    }
    assert applier._keep_wildcard(incoming, current) == (kept, reasons[problem])


ROLE_ROWS = [
    {"key": "admin", "label": "Admin", "permissions": "{}"},
    {"key": "helper", "label": "Helper", "permissions": '{"*": true, "inventory.view": true}'},
    {"key": "fresh", "label": "Fresh", "permissions": '{"*": true, "inventory.edit": true}'},
]


async def _role_permissions(db) -> dict:
    rows = await db.execute(select(Role.key, Role.permissions))
    return {key: permissions for key, permissions in rows.all()}


async def test_an_import_neither_grants_nor_removes_full_access(db):
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(db, key="helper", label="Helper", permissions={"admin.roles": True})
    sr = section()
    await config(schema.SHEET_ROLES)(db, bundle(schema.SHEET_ROLES, ROLE_ROWS), sr, False)
    assert await _role_permissions(db) == {
        "admin": {"*": True},
        "helper": {"inventory.view": True},
        "fresh": {"inventory.edit": True},
    }
    assert counts(sr) == (1, 1, 1, 0, 0)
    assert sr.errors == [
        "Roles: role 'admin': an import never removes full access (*), it was kept",
        "Roles: role 'helper': an import never grants full access (*), it was left out",
        "Roles: role 'fresh': an import never grants full access (*), it was left out",
    ]


async def test_roles_are_left_out_without_the_right_to_manage_them(db):
    held = {"admin.import_workspace": True}
    await create_role(db, key="helper", label="Helper", permissions=held)
    sr = section()
    sr.conflict = 2  # what was counted before is added to, never replaced
    await applier._refuse_roles(db, bundle(schema.SHEET_ROLES, ROLE_ROWS), sr, False)
    assert await _role_permissions(db) == {"helper": held}
    assert counts(sr) == (0, 0, 0, 5, 0)
    assert sr.errors == [
        "Roles: importing roles needs the permission to manage roles (admin.roles) "
        "— 3 row(s) skipped"
    ]


async def test_a_bundle_without_roles_reports_nothing_about_them(db):
    sr = section()
    await applier._refuse_roles(db, bundle(schema.SHEET_ROLES, []), sr, False)
    assert (counts(sr), sr.errors) == ((0, 0, 0, 0, 0), [])


@pytest.mark.parametrize("may", [True, False])
async def test_only_the_right_to_manage_roles_opens_the_roles_sheet(db, may):
    held = {"admin.metamodel": True, "admin.roles": may}
    await create_role(db, key="helper", label="Helper", permissions=held)
    user = await create_user(db, email="helper@test.com", role="helper")
    rows = [{"key": "fresh", "label": "Fresh", "permissions": '{"inventory.view": true}'}]
    result = await applier.apply_bundle(db, bundle(schema.SHEET_ROLES, rows), user)
    [sr] = [s for s in result.sections if s.sheet == schema.SHEET_ROLES]
    assert counts(sr) == ((1, 0, 0, 0, 0) if may else (0, 0, 0, 1, 0))
    stored = await _role_permissions(db)
    assert stored == {"helper": held} | ({"fresh": {"inventory.view": True}} if may else {})


def test_settle_image_reads_the_type_from_the_bytes():
    pictures = SimpleNamespace(image_columns=("data", "mime_type"))
    row = {"data": GIF, "mime_type": "text/html"}
    assert settle_image(pictures, row) is None
    assert row == {"data": GIF, "mime_type": "image/gif"}
    for data in (b"<html>", None):
        row = {"data": data, "mime_type": "image/png"}
        assert settle_image(pictures, row) == "the file is not a PNG, JPEG, GIF or WebP image"
        assert row["mime_type"] == "image/png"
    assert settle_image(SimpleNamespace(image_columns=None), {"data": b"<html>"}) is None


NOWHERE = StakeholderRight(everywhere=False)
EVERYWHERE = StakeholderRight(everywhere=True)
NO_TYPE = TypeRight(everywhere=False)
EVERY_TYPE = TypeRight(everywhere=True)


@pytest.mark.parametrize(
    ("held", "sheets", "expected"),
    [
        ({"admin.import_workspace": True}, None, (False, False, False, NOWHERE, False, NO_TYPE)),
        ({"admin.roles": True}, None, (True, False, False, NOWHERE, False, NO_TYPE)),
        ({"admin.metamodel": True}, None, (False, True, False, NOWHERE, False, NO_TYPE)),
        ({"admin.users": True}, None, (False, False, True, NOWHERE, False, NO_TYPE)),
        ({"stakeholders.manage": True}, None, (False, False, False, EVERYWHERE, False, NO_TYPE)),
        ({"web_portals.manage": True}, None, (False, False, False, NOWHERE, True, NO_TYPE)),
        ({"stakeholders.view": True}, None, (False, False, False, NOWHERE, False, EVERY_TYPE)),
        ({"*": True}, None, (True, True, True, EVERYWHERE, True, EVERY_TYPE)),
        # A content pack (chosen sheets) answers to the right to install it.
        ({}, {schema.SHEET_STAKEHOLDER_ROLES}, (True, True, True, EVERYWHERE, True, EVERY_TYPE)),
    ],
)
async def test_import_rights(db, held, sheets, expected):
    await create_role(db, key="helper", label="Helper", permissions=held)
    user = await create_user(db, email="helper@test.com", role="helper")
    assert await rights.import_rights(db, user, sheets) == expected


async def _stakeholder_env(db, held: dict) -> SimpleNamespace:
    """An importer who is Steward (may manage stakeholders) of ``mine`` and a
    plain Observer of ``watched``; the role is denied the ``Closed`` type."""
    await create_role(db, key="helper", label="Helper", permissions=held)
    user = await create_user(db, email="helper@test.com", role="helper")
    await create_card_type(db, key="Application", label="Application")
    await create_card_type(
        db, key="Closed", label="Closed", role_permissions={"helper": {"inventory.view": False}}
    )
    for key, manage, archived in (
        ("steward", True, False),
        ("observer", False, False),
        ("gone", True, True),
    ):
        srd = await create_stakeholder_role_def(
            db,
            card_type_key="Application",
            key=key,
            label=key,
            permissions={"card.manage_stakeholders": manage},
        )
        srd.is_archived = archived
    env = SimpleNamespace(user=user)
    for name in ("mine", "watched", "other"):
        setattr(env, name, await create_card(db, card_type="Application", name=name))
    env.closed = await create_card(db, card_type="Closed", name="closed")
    db.add(Stakeholder(card_id=env.mine.id, user_id=user.id, role="steward"))
    db.add(Stakeholder(card_id=env.watched.id, user_id=user.id, role="observer"))
    await db.flush()
    return env


async def test_the_stakeholder_right_is_the_one_the_card_page_asks(db):
    env = await _stakeholder_env(db, {})
    right = (await rights.import_rights(db, env.user, None)).stakeholders
    assert right == StakeholderRight(False, frozenset(), frozenset({env.mine.id}))
    cards = (env.mine, env.watched, env.other, env.closed)
    assert [right.covers(c.id, c.type) for c in cards] == [True, False, False, False]


async def test_the_card_right_is_asked_on_the_type_read_with_the_card(db, monkeypatch):
    env = await _stakeholder_env(db, {})
    asked = []

    async def has_card_permission(db, user, card_id, permission, **kwargs):
        asked.append((user, card_id, permission, kwargs))
        return False

    monkeypatch.setattr(rights.PermissionService, "has_card_permission", has_card_permission)
    assert await rights._stakeholder_right(db, env.user) == NOWHERE
    assert sorted(asked, key=lambda call: call[1]) == [
        (env.user, card.id, "card.manage_stakeholders", {"type_key": "Application"})
        for card in sorted((env.mine, env.watched), key=lambda card: card.id)
    ]


async def test_a_type_closed_to_the_role_is_closed_to_the_import(db):
    env = await _stakeholder_env(db, {"stakeholders.manage": True})
    right = (await rights.import_rights(db, env.user, None)).stakeholders
    assert right == StakeholderRight(True, frozenset({"Closed"}), frozenset({env.mine.id}))
    cards = (env.mine, env.watched, env.other, env.closed)
    assert [right.covers(c.id, c.type) for c in cards] == [True, True, True, False]


NEEDS_STAKEHOLDERS = (
    "Stakeholders: assigning stakeholders needs the permission to manage stakeholders "
    "(stakeholders.manage) — {} row(s) skipped"
)


async def test_the_stakeholder_gate_lets_through_what_the_card_page_would(db):
    env = await _stakeholder_env(db, {})
    other = uuid.uuid4()
    held = await rights.import_rights(db, env.user, None)
    gate = await rights.section_gate(db, "Stakeholders", held)
    sr = section()

    def admit(card, user_id, role, current=None):
        return gate.admit({"card_id": card.id, "user_id": user_id, "role": role}, current, sr)

    assert admit(env.mine, other, "observer") is True
    assert admit(env.mine, other, "steward") is True
    assert admit(env.other, env.user.id, "steward") is False
    assert admit(env.watched, env.user.id, "steward") is False
    # Already held, by its id or by what it says: no change, nothing to refuse.
    assert admit(env.watched, env.user.id, "observer") is False
    assert admit(env.watched, env.user.id, "steward", current=object()) is True
    # Not in the picker of the card's page: archived, or no role of the type.
    assert admit(env.mine, other, "gone") is False
    assert admit(env.mine, other, "made-up") is False
    gate.report(sr)
    assert counts(sr) == (0, 0, 1, 4, 0)
    assert sr.skip_reasons == {"already_present": 1}
    assert sr.errors == [
        "Stakeholders: 'gone' is not an active stakeholder role of 'Application' — row skipped",
        "Stakeholders: 'made-up' is not an active stakeholder role of 'Application' — row skipped",
        NEEDS_STAKEHOLDERS.format(2),
    ]


async def test_the_stakeholder_gate_refuses_a_card_of_a_type_closed_to_the_role(db):
    env = await _stakeholder_env(db, {"stakeholders.manage": True})
    held = await rights.import_rights(db, env.user, None)
    gate = await rights.section_gate(db, "Stakeholders", held)
    sr = section()
    # Both types offer the role (``Closed`` through the built-in default).
    rows = [
        {"card_id": env.other.id, "user_id": env.user.id, "role": "observer"},
        {"card_id": env.closed.id, "user_id": env.user.id, "role": "observer"},
    ]
    assert [gate.admit(row, None, sr) for row in rows] == [True, False]
    gate.report(sr)
    assert counts(sr) == (0, 0, 0, 1, 0)
    assert sr.errors == [NEEDS_STAKEHOLDERS.format(1)]


def test_the_stakeholder_gate_refuses_a_card_it_does_not_know():
    roles = {"Application": {"observer"}}
    gate = rights.StakeholderGate(EVERYWHERE, {}, set(), roles)
    sr = section()
    row = {"card_id": uuid.uuid4(), "user_id": uuid.uuid4(), "role": "observer"}
    assert gate.admit(row, None, sr) is False
    assert counts(sr) == (0, 0, 0, 1, 0)


async def test_a_row_the_gate_stops_does_not_stop_the_rows_after_it(db):
    env = await _stakeholder_env(db, {})
    other = await create_user(db, email="other@test.com", role="helper")

    def row(card, email, role):
        return {
            "id": str(uuid.uuid4()),
            "role": role,
            "card_id__ref": card.name,
            "card_id__type": card.type,
            "user_id__email": email,
        }

    rows = [
        row(env.other, other.email, "observer"),  # not a card the importer may staff
        row(env.watched, env.user.email, "observer"),  # held already, under another id
        row(env.mine, other.email, "gone"),  # not a role the card's page offers
        row(env.mine, other.email, "observer"),
    ]
    result = await applier.apply_bundle(db, bundle("Stakeholders", rows), env.user)
    [sr] = [s for s in result.sections if s.sheet == "Stakeholders"]
    assert counts(sr) == (1, 0, 1, 2, 0)
    assert sr.skip_reasons == {"already_present": 1}
    assert sr.errors == [
        "Stakeholders: 'gone' is not an active stakeholder role of 'Application' — row skipped",
        NEEDS_STAKEHOLDERS.format(1),
    ]
    stored = await db.execute(select(Stakeholder.card_id, Stakeholder.user_id, Stakeholder.role))
    assert {tuple(r) for r in stored.all()} == {
        (env.mine.id, env.user.id, "steward"),
        (env.watched.id, env.user.id, "observer"),
        (env.mine.id, other.id, "observer"),
    }


@pytest.mark.parametrize(
    ("held", "sheet", "gate"),
    [
        ({"*": True}, "Stakeholders", None),
        ({"*": True}, "WebPortals", None),
        ({}, "Comments", None),
        ({"web_portals.manage": True}, "WebPortals", rights.PortalGate),
        # The right to see stakeholders is taken away on the ``Closed`` type.
        ({"web_portals.manage": True, "stakeholders.view": True}, "WebPortals", rights.PortalGate),
        ({}, "WebPortals", rights.PortalGate),
        # Every role may be handed out by whoever may define roles.
        ({"admin.metamodel": True}, "Stakeholders", rights.StakeholderGate),
        ({"stakeholders.manage": True}, "Stakeholders", rights.StakeholderGate),
    ],
)
async def test_which_sheets_get_a_gate(db, held, sheet, gate):
    env = await _stakeholder_env(db, held)
    found = await rights.section_gate(db, sheet, await rights.import_rights(db, env.user, None))
    assert (found is None) if gate is None else type(found) is gate
    if gate is rights.StakeholderGate:
        assert (found.roles is None) == ("admin.metamodel" in held)


@pytest.mark.parametrize(
    ("row", "closed", "changed"),
    [
        (
            {"is_published": True, "access_mode": "public", "allowed_email_domains": ["a.test"]},
            {"is_published": False, "access_mode": "sso", "allowed_email_domains": None},
            True,
        ),
        (
            {"is_published": True, "access_mode": "sso", "allowed_email_domains": ["a.test"]},
            {"is_published": False, "access_mode": "sso", "allowed_email_domains": ["a.test"]},
            True,
        ),
        (
            {"is_published": False, "access_mode": "sso", "card_config": {"ppm": {"x": 1}}},
            {"is_published": False, "access_mode": "sso", "card_config": {"ppm": {"x": 1}}},
            False,
        ),
        (
            {
                "is_published": False,
                "access_mode": "sso",
                "card_config": {
                    "ppm": {"show_costs": True, "show_people": True, "x": 1},
                    "bpm": {"show_element_links": True},
                    "toggles": {"name": True},
                },
            },
            {
                "is_published": False,
                "access_mode": "sso",
                "card_config": {
                    "ppm": {"show_costs": False, "show_people": False, "x": 1},
                    "bpm": {"show_element_links": False},
                    "toggles": {"name": True},
                },
            },
            True,
        ),
        (
            {
                "is_published": False,
                "access_mode": "sso",
                "card_config": {"visitor_filters": ["tags", "subscribers", "subtype"]},
            },
            {
                "is_published": False,
                "access_mode": "sso",
                "card_config": {"visitor_filters": ["tags", "subtype"]},
            },
            True,
        ),
    ],
)
def test_close_portal(row, closed, changed):
    # ``close_portal`` edits the row it is handed: work on a copy, the parameter
    # is shared by every run of this test in one process.
    row = copy.deepcopy(row)
    assert rights.close_portal(row) is changed
    assert row == closed


async def test_no_portal_gate_for_who_may_see_stakeholders_everywhere(db):
    held = {"web_portals.manage": True, "stakeholders.view": True}
    await create_role(db, key="helper", label="Helper", permissions=held)
    user = await create_user(db, email="helper@test.com", role="helper")
    await create_card_type(db, key="Application", label="Application")
    found = await rights.section_gate(db, "WebPortals", await rights.import_rights(db, user, None))
    assert found is None


PRESET = {"stakeholderFilters": {"steward": ["a"]}, "search": "x"}


@pytest.mark.parametrize(
    ("row", "left", "dropped"),
    [
        (
            {"is_published": True, "filters": {"card_filters": PRESET, "y": 1}},
            {"is_published": False, "filters": {"card_filters": {"search": "x"}, "y": 1}},
            True,
        ),
        # Malformed, a preset shows no card at all: dropping it widens the page too.
        (
            {"is_published": True, "filters": {"card_filters": {"stakeholderFilters": None}}},
            {"is_published": False, "filters": {"card_filters": {}}},
            True,
        ),
        # An empty one limits nothing.
        (
            {"is_published": True, "filters": {"card_filters": {"stakeholderFilters": {}}}},
            {"is_published": True, "filters": {"card_filters": {"stakeholderFilters": {}}}},
            False,
        ),
        (
            {"is_published": True, "card_config": {"visitor_filters": ["subscribers", "tags"]}},
            {"is_published": True, "card_config": {"visitor_filters": ["tags"]}},
            True,
        ),
        (
            {"is_published": True, "filters": None, "card_config": None},
            {"is_published": True, "filters": None, "card_config": None},
            False,
        ),
    ],
)
def test_drop_stakeholder_filters(row, left, dropped):
    row = copy.deepcopy(row)  # edited in place, see test_close_portal
    assert rights.drop_stakeholder_filters(row) is dropped
    assert row == left


async def test_the_portal_gate_asks_the_right_on_the_portals_own_type(db):
    env = await _stakeholder_env(db, {"web_portals.manage": True, "stakeholders.view": True})
    gate = await rights.section_gate(
        db, "WebPortals", await rights.import_rights(db, env.user, None)
    )
    sr = section()
    rows = [
        {"card_type": key, "is_published": True, "filters": {"card_filters": dict(PRESET)}}
        for key in ("Application", "Closed", "Closed")
    ]
    assert gate.admit(rows[0], None, sr) is True
    assert gate.admit(rows[1], None, sr) is True
    assert gate.admit(rows[2], object(), sr) is True  # stored already: left alone
    assert [r["is_published"] for r in rows] == [True, False, True]
    assert [r["filters"]["card_filters"] for r in rows] == [PRESET, {"search": "x"}, PRESET]
    gate.report(sr)
    assert sr.conflict == 1
    assert sr.errors == [
        "WebPortals: a portal's stakeholder filters need the permission to view stakeholders of "
        "its card type (stakeholders.view) — 1 portal(s) imported without them, unpublished "
        "where the filter limited the cards shown"
    ]


def test_the_portal_gate_adds_both_reports_to_what_the_section_counted():
    gate = rights.PortalGate(False, NO_TYPE)
    sr = section()
    sr.conflict = 4
    row = {
        "card_type": "Application",
        "is_published": True,
        "access_mode": "public",
        "filters": {"card_filters": dict(PRESET)},
    }
    assert gate.admit(copy.deepcopy(row), None, sr) is True
    # Without a preset there is no filter to drop: this one is only closed.
    assert gate.admit({**row, "filters": {}}, None, sr) is True
    assert (gate.closed, gate.unfiltered) == (2, 1)
    gate.report(sr)
    assert counts(sr) == (0, 0, 0, 7, 0)
    assert len(sr.errors) == 2


GRANTS = "an import never grants full access (*), it was left out"
UNREADABLE = "its permissions are not a permission map, they were left out"


@pytest.mark.parametrize(
    ("incoming", "kept", "problem"),
    [
        ({}, {}, None),
        ({"r": {"inventory.edit": False}}, {"r": {"inventory.edit": False}}, None),
        ({"r": {"*": True, "inventory.edit": True}}, {"r": {"inventory.edit": True}}, GRANTS),
        ({"*": {"inventory.edit": True}, "r": {}}, {"r": {}}, GRANTS),
        ({"r": None}, {"r": None}, None),
        (["*"], {"stored": {}}, UNREADABLE),
    ],
)
def test_type_cells(incoming, kept, problem):
    assert applier._type_cells(incoming, {"stored": {}}) == (kept, problem)


def test_withheld_permissions_add_to_what_the_section_counted():
    sr = section()
    sr.conflict = 1
    applier._report_withheld(sr, "CardTypes", 2)
    assert counts(sr) == (0, 0, 0, 3, 0)
    applier._report_withheld(sr, "CardTypes", 0)
    assert counts(sr) == (0, 0, 0, 3, 0)
    assert len(sr.errors) == 1


@pytest.mark.parametrize(
    ("stored", "incoming", "kept", "withheld"),
    [
        # Restoring an archived role is held back ...
        (True, {"label": "L", "is_archived": False}, {"label": "L"}, True),
        # ... a row that says it stays archived, or says nothing, is not.
        (True, {"label": "L", "is_archived": True}, {"label": "L", "is_archived": True}, False),
        (True, {"label": "L"}, {"label": "L"}, False),
        # Nothing to restore on an active role, or on one that is new here.
        (False, {"is_archived": False}, {"is_archived": False}, False),
        (None, {"is_archived": False}, {"is_archived": False}, False),
    ],
)
def test_only_restoring_an_archived_role_is_withheld(stored, incoming, kept, withheld):
    current = (
        None
        if stored is None
        else StakeholderRoleDefinition(key="r", permissions={}, is_archived=stored)
    )
    row = dict(incoming)  # edited in place, see test_close_portal
    assert applier._withhold_permissions(row, current) is withheld
    assert row == kept


CELLS = {"viewer": {"inventory.edit": True}}
STORED_CELLS = {"viewer": {"inventory.view": False}}


async def test_type_permissions_are_left_as_they_are_without_the_right(db):
    await create_card_type(db, key="Old", label="Old", role_permissions=STORED_CELLS)
    await create_card_type(db, key="Same", label="Same", role_permissions=CELLS)
    rows = [
        {"key": key, "label": f"{key} 2", "role_permissions": json.dumps(CELLS)}
        for key in ("Old", "New", "Same")
    ]
    rows.append({"key": "None", "label": "None", "role_permissions": ""})
    sr = section()
    await applier._apply_card_types(
        db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False, may_set_permissions=False
    )
    types = {ct.key: ct for ct in (await db.execute(select(CardType))).scalars().all()}
    assert {k: (t.label, t.role_permissions) for k, t in types.items()} == {
        "Old": ("Old 2", STORED_CELLS),
        "New": ("New 2", {}),
        "Same": ("Same 2", CELLS),
        "None": ("None", {}),
    }
    # Only the two whose cells would have changed are reported.
    assert counts(sr) == (2, 2, 0, 2, 0)
    assert sr.errors == [
        "CardTypes: importing permissions needs the permission to manage the metamodel "
        "(admin.metamodel) — the permissions of 2 row(s) skipped"
    ]


async def test_type_permissions_never_carry_full_access(db):
    rows = [
        {
            "key": "New",
            "label": "New",
            "role_permissions": json.dumps({"viewer": {"*": True, "inventory.edit": True}}),
        }
    ]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    assert (await card_type(db, "New")).role_permissions == CELLS
    assert sr.errors == [f"CardTypes: type 'New': {GRANTS}"]
    assert counts(sr) == (1, 0, 0, 0, 0)


async def test_unreadable_type_permissions_leave_the_stored_ones(db):
    await create_card_type(db, key="Old", label="Old", role_permissions=STORED_CELLS)
    rows = [{"key": "Old", "label": "Old 2", "role_permissions": '["*"]'}]
    sr = section()
    await applier._apply_card_types(db, bundle(schema.SHEET_CARD_TYPES, rows), sr, False)
    ct = await card_type(db, "Old")
    assert (ct.label, ct.role_permissions) == ("Old 2", STORED_CELLS)
    assert sr.errors == [f"CardTypes: type 'Old': {UNREADABLE}"]
    assert counts(sr) == (0, 1, 0, 0, 0)


STEWARD = {"card.view": True, "card.edit": True}


def _stakeholder_role_rows(permissions: dict) -> list[dict]:
    return [
        {
            "card_type_key": "Application",
            "key": key,
            "label": f"{key} 2",
            "permissions": json.dumps(permissions),
        }
        for key in ("old", "new", "same")
    ]


async def _stakeholder_roles(db) -> dict:
    rows = (await db.execute(select(StakeholderRoleDefinition))).scalars().all()
    return {d.key: (d.label, d.permissions) for d in rows}


async def _stored_stakeholder_roles(db) -> None:
    await create_card_type(db, key="Application", label="Application")
    for key, permissions in (("old", {"card.view": True}), ("same", STEWARD)):
        await create_stakeholder_role_def(
            db, card_type_key="Application", key=key, label=key, permissions=permissions
        )


async def test_stakeholder_permissions_are_left_as_they_are_without_the_right(db):
    await _stored_stakeholder_roles(db)
    sheet = schema.SHEET_STAKEHOLDER_ROLES
    [sec] = [s for s in schema.CONFIG_SECTIONS if s.sheet == sheet]
    sr = section()
    await applier._make_config_applier(sec, may_set_permissions=False)(
        db, bundle(sheet, _stakeholder_role_rows(STEWARD)), sr, False
    )
    assert await _stakeholder_roles(db) == {
        "old": ("old 2", {"card.view": True}),
        "new": ("new 2", {}),
        "same": ("same 2", STEWARD),
    }
    assert counts(sr) == (1, 2, 0, 2, 0)
    assert sr.errors == [
        f"{sheet}: importing permissions needs the permission to manage the metamodel "
        "(admin.metamodel) — the permissions of 2 row(s) skipped"
    ]


@pytest.mark.parametrize("carries_permissions", [True, False])
async def test_an_archived_stakeholder_role_is_not_restored_without_the_right(
    db, carries_permissions
):
    """Restoring it would give everyone who holds it its permissions back."""
    await _stored_stakeholder_roles(db)
    stored = (await db.execute(select(StakeholderRoleDefinition))).scalars().all()
    for srd in stored:
        srd.is_archived = srd.key == "same"
    await db.flush()
    rows = [
        {"card_type_key": "Application", "key": "same", "label": "Back", "is_archived": False},
        # Archiving takes rights away, so it is content like the label.
        {"card_type_key": "Application", "key": "old", "label": "Gone", "is_archived": True},
    ]
    if carries_permissions:
        rows[0]["permissions"] = json.dumps(STEWARD)
    sheet = schema.SHEET_STAKEHOLDER_ROLES
    [sec] = [s for s in schema.CONFIG_SECTIONS if s.sheet == sheet]
    sr = section()
    await applier._make_config_applier(sec, may_set_permissions=False)(
        db, bundle(sheet, rows), sr, False
    )
    after = (await db.execute(select(StakeholderRoleDefinition))).scalars().all()
    assert {d.key: (d.label, d.is_archived) for d in after} == {
        "same": ("Back", True),
        "old": ("Gone", True),
    }
    assert counts(sr) == (0, 2, 0, 1, 0)
    assert len(sr.errors) == 1

    sr = section()
    await config(sheet)(db, bundle(sheet, rows[:1]), sr, False)
    assert (
        await db.scalar(
            select(StakeholderRoleDefinition.is_archived).where(
                StakeholderRoleDefinition.key == "same"
            )
        )
        is False
    )
    assert sr.errors == []


async def test_stakeholder_permissions_never_carry_full_access(db):
    await _stored_stakeholder_roles(db)
    sheet = schema.SHEET_STAKEHOLDER_ROLES
    sr = section()
    await config(sheet)(
        db, bundle(sheet, _stakeholder_role_rows({**STEWARD, "*": True})), sr, False
    )
    assert await _stakeholder_roles(db) == {
        "old": ("old 2", STEWARD),
        "new": ("new 2", STEWARD),
        "same": ("same 2", STEWARD),
    }
    assert sr.errors == [f"{sheet}: role {key!r}: {GRANTS}" for key in ("old", "new", "same")]
    assert counts(sr) == (1, 2, 0, 0, 0)


async def test_users_are_matched_but_not_created_without_the_right(db):
    known = await create_user(db, email="known@test.com", role="viewer")
    ids = rm.IdMap()
    source = [str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())]
    rows = [
        {"email": "Known@test.com", "role": "admin", "source_id": source[0]},
        {"email": "new@test.com", "role": "admin", "source_id": source[1]},
        {"email": "other@test.com", "role": "viewer", "source_id": source[2]},
        {"email": ""},
    ]
    sr = section()
    sr.conflict = 3  # what was counted before is added to, never replaced
    await applier._apply_users(
        db, bundle(schema.SHEET_USERS, rows), sr, False, id_map=ids, may_create=False
    )
    users = (await db.execute(select(User.email, User.role))).all()
    assert [tuple(u) for u in users] == [("known@test.com", "viewer")]
    assert counts(sr) == (0, 0, 1, 5, 1)
    assert sr.skip_reasons == {"user_exists": 1}
    assert sr.errors == [
        "Users: creating users needs the permission to manage users (admin.users) "
        "— 2 row(s) skipped"
    ]
    assert [ids.lookup(rm.USERS, s) for s in source] == [str(known.id), None, None]
