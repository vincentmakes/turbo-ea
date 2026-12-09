"""Unit tests for the workspace_io bundle plumbing — no database required."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import openpyxl

from app.services.workspace_io import bundle as bundle_io
from app.services.workspace_io import entities, schema
from app.services.workspace_io import exporter as exp
from app.services.workspace_io.secrets import portable_general_settings

# ---------------------------------------------------------------------------
# Reference encoding (the round-trip risk)
# ---------------------------------------------------------------------------


def test_encode_decode_path_roundtrip_simple():
    segs = ["Europe", "Germany", "Berlin"]
    encoded = schema.encode_path(segs)
    assert schema.split_escaped_path(encoded) == segs


def test_encode_decode_path_with_slash_and_backslash_in_names():
    # Names containing the separator characters must survive intact.
    segs = ["SAP S/4HANA", "CI/CD Pipelines", "Back\\Office"]
    encoded = schema.encode_path(segs)
    # No raw " / " separators introduced by the names themselves.
    assert schema.split_escaped_path(encoded) == segs


def test_build_ref_string_matches_resolver_format():
    ref = schema.build_ref_string(["Org", "Unit"], "App/Name")
    # Parent segments + escaped name joined by the path separator.
    assert ref == "Org / Unit / App\\/Name"
    assert schema.split_escaped_path(ref) == ["Org", "Unit", "App/Name"]


def test_empty_path():
    assert schema.split_escaped_path("") == []
    assert schema.split_escaped_path("   ") == []
    assert schema.encode_path([]) == ""


# ---------------------------------------------------------------------------
# What travels: secrets, connection settings and instance state stay behind
# ---------------------------------------------------------------------------

# One instance's settings with every kind of key in them. The values are
# plain text on purpose: the ``enc:`` scrub must not be what removes them.
_INSTANCE_SETTINGS = {
    "currency": "EUR",
    "bpmEnabled": True,
    "instanceId": "TEA-AAAA-BBBB-CCCC",
    "demoSeeded": {"base": True},
    "ext.jira.projectKey": "PROJ",
    "sso": {
        "enabled": True,
        "provider": "oidc",
        "client_id": "source-client",
        "client_secret": "plain-secret",
        "issuer_url": "https://idp.source.example",
        "role_claim": "groups",
        "role_map": [{"value": "EA-Admins", "role": "admin"}],
        "extra_scopes": "groups",
    },
    "ai": {
        "enabled": True,
        "providerType": "openai",
        "providerUrl": "https://llm.source.example",
        "apiKey": "plain-key",
        "model": "gpt",
        "apiVersion": "2026-01",
        "searchProvider": "duckduckgo",
        "searchUrl": "",
        "enabledTypes": ["Application"],
        "portfolioInsightsEnabled": True,
    },
    "mcp": {"enabled": True},
    "registrationEnabled": True,
    "updateCheck": {"latestVersion": "9.9.9"},
    "extensionStoreCheck": {"knownKeys": ["a"]},
    "lastAnnouncedVersion": "2.238.0",
    "announcedFromVersion": "2.237.0",
}


def test_connection_settings_and_secrets_stay_behind():
    """#1507: the SSO block, the AI provider connection, the access switches and
    this instance's notice state are not part of what travels. The workspace's
    own preferences, the two AI preferences among them, are."""
    assert portable_general_settings(_INSTANCE_SETTINGS) == {
        "currency": "EUR",
        "bpmEnabled": True,
        "instanceId": "TEA-AAAA-BBBB-CCCC",
        "demoSeeded": {"base": True},
        "ext.jira.projectKey": "PROJ",
        "ai": {"enabledTypes": ["Application"], "portfolioInsightsEnabled": True},
    }


def test_the_instance_local_keys_are_exactly_these():
    """The whole list, so a key cannot leave it unnoticed."""
    from app.services.workspace_io.secrets import AI_PORTABLE_KEYS, INSTANCE_LOCAL_GENERAL_KEYS

    assert INSTANCE_LOCAL_GENERAL_KEYS == {
        "relationLifecycleSweptThrough",
        "calculationDailySweptThrough",
        "updateCheck",
        "extensionStoreCheck",
        "lastAnnouncedVersion",
        "announcedFromVersion",
        "sso",
        "mcp",
        "registrationEnabled",
    }
    assert AI_PORTABLE_KEYS == {"enabledTypes", "portfolioInsightsEnabled"}


def test_an_ai_block_with_only_a_connection_is_left_out():
    """No empty block: it would be written to a target that has none, and the
    preview would count a settings update where nothing changed."""
    general = {"ai": {"enabled": True, "providerUrl": "https://llm", "model": "m", "apiKey": "k"}}
    assert portable_general_settings(general) == {}
    assert portable_general_settings({"ai": {}, "currency": "EUR"}) == {"currency": "EUR"}


def test_one_ai_preference_is_enough_to_keep_the_block():
    assert portable_general_settings({"ai": {"enabled": True, "enabledTypes": []}}) == {
        "ai": {"enabledTypes": []}
    }


def test_an_ai_block_that_is_not_an_object_is_dropped():
    """A hand-edited bundle: a scalar would otherwise replace the target's
    whole AI configuration in the merge."""
    assert portable_general_settings({"ai": "off", "currency": "EUR"}) == {"currency": "EUR"}
    assert portable_general_settings({"ai": None}) == {}
    assert portable_general_settings({"ai": ["enabledTypes"]}) == {}


def test_the_ai_key_is_dropped_by_path_whatever_the_allowlist_says(monkeypatch):
    """``GENERAL_SECRET_PATHS`` is applied before the allowlist: widening the
    allowlist by mistake must not be what lets a credential out."""
    from app.services.workspace_io import secrets

    monkeypatch.setattr(secrets, "AI_PORTABLE_KEYS", secrets.AI_PORTABLE_KEYS | {"apiKey", "model"})
    assert portable_general_settings({"ai": {"apiKey": "plain", "model": "m"}}) == {
        "ai": {"model": "m"}
    }


def test_no_settings_at_all_is_an_empty_blob():
    assert portable_general_settings(None) == {}
    assert portable_general_settings({}) == {}


def test_the_relation_sweeps_day_stays_behind():
    """The relation sweep's last swept day is this instance's own state: a
    bundle exported after the source swept must not make the target skip the
    days it has not swept yet."""
    from app.services.relation_lifecycle_sweep import MARKER_KEY
    from app.services.workspace_io.secrets import INSTANCE_LOCAL_GENERAL_KEYS

    assert MARKER_KEY in INSTANCE_LOCAL_GENERAL_KEYS
    general = {MARKER_KEY: "2026-06-15", "currency": "EUR"}
    assert portable_general_settings(general) == {"currency": "EUR"}
    assert general[MARKER_KEY] == "2026-06-15"  # the input is not mutated


def test_the_nightly_calculation_runs_day_stays_behind():
    """Likewise the day of the last nightly calculation run: carried over, it
    would make the target skip tonight's run."""
    from app.services.calculation_daily_sweep import MARKER_KEY
    from app.services.workspace_io.secrets import INSTANCE_LOCAL_GENERAL_KEYS

    assert MARKER_KEY in INSTANCE_LOCAL_GENERAL_KEYS
    assert portable_general_settings({MARKER_KEY: "2026-12-01", "currency": "EUR"}) == {
        "currency": "EUR"
    }


def test_a_calculations_switches_are_carried():
    """Both per-calculation switches are configuration and travel with it;
    the run state stays behind."""
    from app.services.workspace_io import schema

    section = next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CALCULATIONS)
    assert "blanks_as_zero" in section.columns
    assert "recalculate_daily" in section.columns
    assert not {"last_run_at", "last_error", "created_by"} & set(section.columns)


def test_an_encrypted_value_anywhere_is_scrubbed():
    general = {"nested": {"weird_secret": "enc:LEAK", "ok": "plain"}}
    assert portable_general_settings(general) == {"nested": {"ok": "plain"}}


def test_extension_secrets_are_dropped_by_key():
    """``ctx.set_secret`` stores under ``ext.<key>.secret.<name>``. The key is
    what marks it, so an empty or plain-text value goes too — not only one the
    ``enc:`` scrub would catch."""
    general = {
        "ext.jira.secret.token": "",
        "ext.jira.secret.oauth.refresh": "plain",
        "ext.jira.secret": "a setting named secret",
        "ext.jira.secretive.x": 1,
        "ext.secret.mode": "an extension named secret",
        "ext.jira.project": "P",
        "extra.jira.secret.x": 2,
    }
    assert portable_general_settings(general) == {
        "ext.jira.secret": "a setting named secret",
        "ext.jira.secretive.x": 1,
        "ext.secret.mode": "an extension named secret",
        "ext.jira.project": "P",
        "extra.jira.secret.x": 2,
    }


def test_the_input_is_not_mutated():
    import copy

    general = copy.deepcopy(_INSTANCE_SETTINGS)
    portable_general_settings(general)
    assert general == _INSTANCE_SETTINGS


# ---------------------------------------------------------------------------
# Cell (de)serialisation + zip pack/unpack
# ---------------------------------------------------------------------------


def test_cell_json_roundtrip():
    value = {"b": 2, "a": [1, 2, 3], "n": None}
    cell = bundle_io.to_cell(value, is_json=True)
    assert isinstance(cell, str)
    assert bundle_io.from_cell(cell, is_json=True) == value


def test_cell_scalar_passthrough():
    assert bundle_io.to_cell(True, is_json=False) is True
    assert bundle_io.to_cell(None, is_json=False) is None
    assert bundle_io.from_cell("hi", is_json=False) == "hi"


def test_pack_unpack_roundtrip():
    wb = openpyxl.Workbook(write_only=True)
    bundle_io.write_sheet(wb, "Demo", ["a", "b"], [{"a": 1, "b": "x"}, {"a": 2, "b": "y"}])
    import io

    buf = io.BytesIO()
    wb.save(buf)
    raw = bundle_io.pack({"format_version": "1"}, buf.getvalue(), {"branding/logo.png": b"PNG"})
    manifest, workbook_bytes, assets = bundle_io.unpack(raw)
    assert manifest["format_version"] == "1"
    assert assets["branding/logo.png"] == b"PNG"
    sheets = bundle_io.read_workbook(workbook_bytes)
    assert sheets["Demo"] == [{"a": 1, "b": "x"}, {"a": 2, "b": "y"}]


def test_unpack_rejects_non_zip():
    import pytest

    from app.services.workspace_io.bundle import BundleFormatError

    with pytest.raises(BundleFormatError):
        bundle_io.unpack(b"not a zip")


def test_oversized_cell_survives_via_overflow_asset():
    """A cell beyond Excel's 32,767-char limit is offloaded to an asset and
    restored verbatim on parse (openpyxl would otherwise truncate it)."""
    import io
    import json

    big = json.dumps({"blob": "y" * 50000})
    assert len(big) > 32767

    wb = openpyxl.Workbook(write_only=True)
    assets: dict[str, bytes] = {}
    bundle_io.write_sheet(wb, "Big", ["v"], [{"v": big}], assets)
    assert any(k.startswith("overflow/") for k in assets)

    buf = io.BytesIO()
    wb.save(buf)
    raw = bundle_io.pack({"format_version": "1"}, buf.getvalue(), assets)

    parsed = bundle_io.parse_bundle(raw)
    restored = parsed.rows("Big")[0]["v"]
    assert restored == big  # full value, not truncated
    assert json.loads(restored)["blob"] == "y" * 50000


def test_merge_settings_never_writes_incoming_secrets():
    """A hand-edited/malicious bundle carrying a secret must not land it —
    neither overwriting the target's value nor creating one the target lacked
    (it would be stored unencrypted)."""
    from app.services.workspace_io.applier import _merge_settings
    from app.services.workspace_io.secrets import EMAIL_SECRET_PATHS

    target = {"smtp_host": "old-host", "smtp_password": "enc:KEEP"}
    incoming = {
        "smtp_host": "new-host",
        "method": "graph_api",
        "smtp_password": "plaintext-attack",
        "oauth_client_secret": "plaintext-attack",
        "service_account_json": '{"private_key": "attack"}',
    }
    merged = _merge_settings(target, incoming, EMAIL_SECRET_PATHS)
    assert merged["smtp_host"] == "new-host"
    assert merged["method"] == "graph_api"
    assert merged["smtp_password"] == "enc:KEEP"  # target's own value preserved
    assert "oauth_client_secret" not in merged  # never created from a bundle
    assert "service_account_json" not in merged


# ---------------------------------------------------------------------------
# Importing from a path: the assets tree stays on disk until it is asked for
# ---------------------------------------------------------------------------


def _demo_bundle_bytes(assets: dict[str, bytes] | None = None) -> bytes:
    import io

    wb = openpyxl.Workbook(write_only=True)
    bundle_io.write_sheet(wb, "Demo", ["a"], [{"a": 1}])
    buf = io.BytesIO()
    wb.save(buf)
    return bundle_io.pack(
        {"format_version": "1"}, buf.getvalue(), assets or {"branding/logo.png": b"PNG"}
    )


def test_parse_bundle_from_a_path_reads_assets_lazily(tmp_path):
    """An import parses from disk, so the applier can pull one asset at a time.

    A workspace's assets are its attachments, diagrams and branding — most of a
    large bundle. Inflating them all at parse time is what made a big import a
    memory problem.
    """
    path = tmp_path / "bundle.zip"
    path.write_bytes(_demo_bundle_bytes({"branding/logo.png": b"PNG", "files/a.bin": b"DATA"}))

    with bundle_io.parse_bundle(path) as parsed:
        assert isinstance(parsed.assets, bundle_io.ZipAssetStore)
        assert parsed.rows("Demo") == [{"a": 1}]
        assert "files/a.bin" in parsed.assets
        assert "files/missing.bin" not in parsed.assets
        assert parsed.assets.get("files/a.bin") == b"DATA"
        assert parsed.assets.get("files/missing.bin") is None
        assert parsed.assets.keys() == ["branding/logo.png", "files/a.bin"]

    # Past the context manager the zip is closed; asking for more is a bug in
    # the caller, and says so rather than returning a silent None.
    import pytest

    with pytest.raises(RuntimeError, match="closed"):
        parsed.assets.get("files/a.bin")


def test_parse_bundle_still_accepts_bytes(tmp_path):
    """Content packs and the tests build bundles in memory; that must keep working."""
    parsed = bundle_io.parse_bundle(_demo_bundle_bytes())
    assert parsed.rows("Demo") == [{"a": 1}]
    assert parsed.assets.get("branding/logo.png") == b"PNG"
    parsed.close()  # closes the in-memory zip; nothing on disk


def test_a_plain_dict_satisfies_the_asset_store_contract():
    # This is what lets build_content_bundle keep passing a dict.
    bundle = bundle_io.WorkspaceBundle(manifest={}, sheets={}, assets={"x": b"y"})
    assert bundle.assets.get("x") == b"y"
    assert "x" in bundle.assets
    assert list(bundle.assets.keys()) == ["x"]
    bundle.close()


def test_an_overflow_cell_is_restored_when_parsing_from_a_path(tmp_path):
    import io
    import json

    big = json.dumps({"blob": "z" * 50000})
    wb = openpyxl.Workbook(write_only=True)
    assets: dict[str, bytes] = {}
    bundle_io.write_sheet(wb, "Big", ["v"], [{"v": big}], assets)
    buf = io.BytesIO()
    wb.save(buf)
    path = tmp_path / "overflow.zip"
    path.write_bytes(bundle_io.pack({"format_version": "1"}, buf.getvalue(), assets))

    with bundle_io.parse_bundle(path) as parsed:
        assert parsed.rows("Big")[0]["v"] == big


def test_a_member_declaring_an_implausible_size_is_refused(tmp_path, monkeypatch):
    """The central directory is checked before a single member is read."""
    import pytest

    from app.services.workspace_io.bundle import BundleFormatError

    # Above the manifest and workbook, below the asset — so it is the asset
    # that trips, which is what the cap is for.
    monkeypatch.setattr(bundle_io, "MAX_ASSET_BYTES", 100_000)
    path = tmp_path / "big-member.zip"
    path.write_bytes(_demo_bundle_bytes({"files/big.bin": b"x" * 200_000}))

    with pytest.raises(BundleFormatError, match="files/big.bin"):
        bundle_io.parse_bundle(path)


def test_a_bundle_whose_members_sum_too_high_is_refused(tmp_path, monkeypatch):
    import pytest

    from app.services.workspace_io.bundle import BundleFormatError

    monkeypatch.setattr(bundle_io, "MAX_BUNDLE_UNCOMPRESSED_BYTES", 500_000)
    path = tmp_path / "bomb.zip"
    path.write_bytes(_demo_bundle_bytes({f"files/{i}.bin": b"x" * 100_000 for i in range(8)}))

    with pytest.raises(BundleFormatError, match="refused"):
        bundle_io.parse_bundle(path)


def test_a_corrupt_file_on_disk_is_reported_as_a_bad_bundle(tmp_path):
    import pytest

    from app.services.workspace_io.bundle import BundleFormatError

    path = tmp_path / "junk.zip"
    path.write_bytes(b"not a zip at all")
    with pytest.raises(BundleFormatError, match="not a valid .zip"):
        bundle_io.parse_bundle(path)


# ---------------------------------------------------------------------------
# Card rows and their ancestor walk
# ---------------------------------------------------------------------------


def _card(name, parent=None, **fields):
    return SimpleNamespace(
        id=uuid.uuid4(),
        name=name,
        parent_id=parent.id if parent is not None else None,
        **fields,
    )


def test_ancestor_names_run_root_first():
    root = _card("Europe")
    mid = _card("Germany", root)
    leaf = _card("Berlin", mid)
    by_id = {c.id: c for c in (root, mid, leaf)}
    assert schema.ancestor_names(leaf, by_id) == ["Europe", "Germany"]
    assert schema.ancestor_names(root, by_id) == []


def test_ancestor_names_stop_at_an_ancestor_not_exported():
    archived = _card("Archived root")
    mid = _card("Kept", archived)
    leaf = _card("Leaf", mid)
    assert schema.ancestor_names(leaf, {c.id: c for c in (mid, leaf)}) == ["Kept"]


def test_ancestor_names_stop_at_a_cycle():
    a = _card("A")
    b = _card("B", a)
    a.parent_id = b.id
    leaf = _card("Leaf", b)
    assert schema.ancestor_names(leaf, {c.id: c for c in (a, b, leaf)}) == ["A", "B"]


def test_ancestor_names_stop_at_the_depth_limit():
    chain = [_card("L0")]
    for i in range(1, schema.MAX_PATH_DEPTH + 3):
        chain.append(_card(f"L{i}", chain[-1]))
    by_id = {c.id: c for c in chain}
    names = schema.ancestor_names(chain[-1], by_id)
    assert len(names) == schema.MAX_PATH_DEPTH
    assert names[-1] == chain[-2].name  # the nearest ancestors are the ones kept


def test_card_ref_escapes_every_segment():
    parent = _card("SAP S/4HANA")
    leaf = _card("Back\\Office", parent)
    assert entities.build_card_ref(leaf, {parent.id: parent, leaf.id: leaf}) == (
        "SAP S\\/4HANA / Back\\\\Office"
    )


def test_card_record_carries_every_card_column():
    parent = _card("Sales/EMEA")
    card = _card(
        "Billing",
        parent,
        type="Application",
        parent_label="Region",
        subtype="businessApplication",
        description="Bills customers",
        external_id="ext-7",
        reference="APP-0042",
        alias="BIL",
        approval_status="APPROVED",
        status="ACTIVE",
        lifecycle={"active": "2024-01-01"},
        attributes={"criticality": "high"},
        created_via="mcp",
    )
    record = exp._card_record(card, {parent.id: parent, card.id: card})
    assert record == {
        "type": "Application",
        "name": "Billing",
        "parent_path": "Sales\\/EMEA",
        "parent_label": "Region",
        "subtype": "businessApplication",
        "description": "Bills customers",
        "external_id": "ext-7",
        "reference": "APP-0042",
        "alias": "BIL",
        "approval_status": "APPROVED",
        "status": "ACTIVE",
        "lifecycle": {"active": "2024-01-01"},
        "attributes": {"criticality": "high"},
        "created_via": "mcp",
        "source_id": str(card.id),
    }
    assert set(record) == set(exp.CARD_SHEET_COLUMNS)
    assert set(exp.CARD_SHEET_COLUMNS) == {*exp.CARD_COLUMNS, "source_id"}


def test_card_record_writes_empty_dicts_for_missing_json():
    card = _card(
        "Bare",
        type="Application",
        parent_label=None,
        subtype=None,
        description=None,
        external_id=None,
        reference=None,
        alias=None,
        approval_status="DRAFT",
        status="ACTIVE",
        lifecycle=None,
        attributes=None,
        created_via=None,
    )
    record = exp._card_record(card, {card.id: card})
    assert (record["parent_path"], record["lifecycle"], record["attributes"]) == ("", {}, {})


def test_a_card_matches_its_source_id_only_within_its_own_type():
    from app.services.workspace_io import applier

    cid = "aaaaaaaa-0000-0000-0000-000000000001"
    here = {cid: "Application"}
    assert applier._card_by_source_id(here, "Application", cid.upper()) == cid
    assert applier._card_by_source_id(here, "Organization", cid) is None
    assert applier._card_by_source_id(here, "Application", None) is None
    assert applier._card_by_source_id(here, "Application", "not-an-id") is None
    assert applier._card_by_source_id({}, "Application", cid) is None


# ---------------------------------------------------------------------------
# The discussion and timeline sections: carried dates, kept empty text
# ---------------------------------------------------------------------------


def _entity_section(sheet: str):
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    return next(s for s in ENTITY_SECTIONS if s.sheet == sheet)


def test_only_the_discussion_and_the_timeline_carry_a_timestamp():
    from app.services.workspace_io.sections import ENTITY_SECTIONS

    carried = {s.sheet: s.carry_timestamps for s in ENTITY_SECTIONS if s.carry_timestamps}
    assert carried == {
        "DocumentComments": ("created_at",),
        "DocumentHistory": ("created_at",),
    }
    comments = _entity_section("DocumentComments")
    assert "created_at" in comments.value_columns()
    assert "updated_at" not in comments.value_columns()
    assert "created_at" in _entity_section("DocumentHistory").value_columns()
    assert "created_at" not in _entity_section("Adrs").value_columns()


def test_empty_text_is_kept_for_every_not_null_text_column_of_every_section():
    """#1435: an empty NOT NULL text cell reads back as ``""`` in every
    section, so a new section cannot reintroduce the NULL insert."""
    import sqlalchemy as sa

    from app.services.workspace_io.sections import ENTITY_SECTIONS

    for section in ENTITY_SECTIONS:
        values = set(section.value_columns())
        expected = {
            c.name
            for c in section.model.__table__.columns
            if c.name in values and not c.nullable and isinstance(c.type, sa.String)
        }
        assert section.empty_text_columns() == frozenset(expected), section.sheet

    by_sheet = {s.sheet: s.empty_text_columns() for s in ENTITY_SECTIONS}
    assert "description" in by_sheet["PpmCostLines"]
    assert "description" in by_sheet["Todos"]
    assert {"author_name", "body", "kind"} <= by_sheet["DocumentComments"]
    # Nullable text and non-text columns are never coerced.
    assert "date" not in by_sheet["PpmCostLines"]
    assert "link" not in by_sheet["Todos"]


def test_import_value_reads_an_empty_cell_as_empty_text_only_where_kept():
    from app.models.document_comment import DocumentComment

    kept = frozenset({"body"})
    assert entities.import_value(DocumentComment, "body", None, kept) == ""
    assert entities.import_value(DocumentComment, "body", "", kept) == ""
    assert entities.import_value(DocumentComment, "body", "<p>x</p>", kept) == "<p>x</p>"
    assert entities.import_value(DocumentComment, "section", None, kept) is None
    assert entities.import_value(DocumentComment, "body", None, frozenset()) is None
    assert entities.import_value(
        DocumentComment, "created_at", "2026-03-02T09:00:00+00:00", kept
    ) == datetime(2026, 3, 2, 9, 0, tzinfo=timezone.utc)
