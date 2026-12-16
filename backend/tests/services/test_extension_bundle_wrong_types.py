"""A signed manifest whose fields have the wrong JSON type is refused cleanly.

Core assumes a signing key may be hostile (the community key above all), so a
manifest that verifies is still untrusted input: every wrong-typed field must
end in a ``BundleError`` at install, and in a quarantine (status failed) at
boot that leaves the other extensions loading. The checks are shared by every
tier, so each case runs against a vendor, a publisher and a community signer.

No database.
"""

from __future__ import annotations

import base64
import json

import pytest

from app.services.extensions.bundle import (
    BundleError,
    check_community_limits,
    community_problems,
    parse_manifest_bytes,
    read_bundle,
)
from app.services.extensions.content_pack import ContentPackError, _parse_content
from app.services.extensions.installer import extract_bundle_to_dir
from app.services.extensions.loader import load_extensions
from tests.teax_helpers import (
    build_manifest,
    build_teax,
    make_keypair,
    trust_community_key,
    trust_publisher_key,
    trust_test_key,
)

CORE_VERSION = "9.0.0"
CONTENT = {"Cards": [{"type": "Application", "name": "Vault"}]}
FILES = {"content/pack.json": json.dumps(CONTENT).encode()}
KEYS = {
    "vendor": "sample-ext",
    "publisher": "local-alice--sample",
    "community": "community-alice--iso",
}


@pytest.fixture
def signers(monkeypatch):
    keys = {name: make_keypair() for name in KEYS}
    trust_test_key(monkeypatch, keys["vendor"][1])
    trust_publisher_key(monkeypatch, "alice", keys["publisher"][1])
    trust_community_key(monkeypatch, keys["community"][1])
    return {name: pair[0] for name, pair in keys.items()}


def _manifest(tier: str, **overrides) -> dict:
    manifest = build_manifest(key=KEYS[tier], files=FILES)
    if tier == "community":
        # The community allow-list: no vendor or sdk_version.
        manifest.pop("vendor")
        manifest.pop("sdk_version")
    manifest.update(overrides)
    return manifest


def _bundle(tmp_path, private, manifest=None, raw: bytes | None = None, files=None):
    files = FILES if files is None else files
    path = tmp_path / "bundle.teax"
    if raw is None:
        path.write_bytes(build_teax(private, files=files, manifest=manifest))
        return path
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", raw)
        zf.writestr("manifest.sig", base64.b64encode(private.sign(raw)).decode())
        for rel, data in files.items():
            zf.writestr(rel, data)
    path.write_bytes(buf.getvalue())
    return path


TIERS = pytest.mark.parametrize("tier", list(KEYS))

# (field, value, the refusal it must produce)
WRONG_FIELDS = [
    pytest.param("capabilities", "content", "at least one capability", id="capabilities-a-string"),
    pytest.param(
        "capabilities", {"content": True}, "at least one capability", id="capabilities-an-object"
    ),
    pytest.param(
        "capabilities",
        [["content"]],
        "`capabilities` must be a list of strings",
        id="capabilities-list-of-list",
    ),
    pytest.param(
        "capabilities",
        [{"a": 1}],
        "`capabilities` must be a list of strings",
        id="capabilities-list-of-object",
    ),
    pytest.param(
        "capabilities",
        [7],
        "`capabilities` must be a list of strings",
        id="capabilities-list-of-int",
    ),
    pytest.param("core", "2.244.0", "`core` must be an object", id="core-a-string"),
    pytest.param("core", ["2.244.0"], "`core` must be an object", id="core-a-list"),
    pytest.param("core", 7, "`core` must be an object", id="core-an-int"),
    pytest.param("core", {"min": 7}, "`core.min` must be a version", id="core-min-an-int"),
    pytest.param("core", {"min": ["0.0.1"]}, "`core.min` must be a version", id="core-min-a-list"),
    pytest.param("core", {"min": "9" * 5000}, "`core.min` must be a version", id="core-min-huge"),
    pytest.param("core", {"min": "1.²"}, "`core.min` must be a version", id="core-min-non-ascii"),
    pytest.param(
        "core",
        {"min": "0.0.1", "max_exclusive": {"a": 1}},
        "`core.max_exclusive` must be",
        id="core-max-an-object",
    ),
    pytest.param(
        "content", {"a": 1}, "`content` must be a list of file paths", id="content-an-object"
    ),
    pytest.param(
        "content",
        "content/pack.json",
        "`content` must be a list of file paths",
        id="content-a-string",
    ),
    pytest.param(
        "content",
        [["content/pack.json"]],
        "`content` must be a list of file paths",
        id="content-list-of-list",
    ),
    pytest.param(
        "content", [{"a": 1}], "`content` must be a list of file paths", id="content-list-of-object"
    ),
    pytest.param("backend", "x", "`backend` must be an object", id="backend-a-string"),
    pytest.param("frontend", ["x"], "`frontend` must be an object", id="frontend-a-list"),
    pytest.param("name", 7, "name", id="name-an-int"),
    pytest.param("version", [], "version", id="version-a-list"),
    pytest.param("key", ["x"], "key", id="key-a-list"),
    pytest.param("key", {"a": 1}, "key", id="key-an-object"),
    pytest.param("files", [], "files", id="files-a-list"),
    pytest.param("files", {"content/pack.json": 7}, "hash", id="files-hash-an-int"),
    pytest.param("grants", 7, "grants", id="grants-an-int"),
    pytest.param("grants", [[1]], "grants", id="grants-list-of-list"),
    pytest.param("notifications", "x", "notifications", id="notifications-a-string"),
    pytest.param("sdk_version", [1], "sdk_version", id="sdk-version-a-list"),
    pytest.param("logo", 7, "logo", id="logo-an-int"),
]


@TIERS
@pytest.mark.parametrize(("field", "value", "message"), WRONG_FIELDS)
def test_a_wrong_typed_field_is_a_bundle_error(tmp_path, signers, tier, field, value, message):
    manifest = _manifest(tier, **{field: value})
    path = _bundle(tmp_path, signers[tier], manifest)
    with pytest.raises(BundleError) as caught:
        read_bundle(path, core_version=CORE_VERSION)
    assert message in str(caught.value)


METAMODEL = [
    pytest.param("x", id="block-is-a-string"),
    pytest.param({"field_sections": {"a": 1}}, id="field-sections-an-object"),
    pytest.param({"field_sections": "x"}, id="field-sections-a-string"),
    pytest.param({"field_sections": ["x"]}, id="section-a-string"),
    pytest.param(
        {"field_sections": [{"card_type": "Application", "section": "S", "fields": {"a": 1}}]},
        id="fields-an-object",
    ),
    pytest.param(
        {
            "field_sections": [
                {"card_type": "Application", "section": "S", "fields": [{"type": ["text"]}]}
            ]
        },
        id="field-type-a-list",
    ),
    pytest.param({"subtypes": "x"}, id="subtypes-a-string"),
    pytest.param({"subtypes": [{"card_type": [], "subtypes": [7]}]}, id="subtype-rows-wrong"),
]


@TIERS
@pytest.mark.parametrize("block", METAMODEL)
def test_a_wrong_shaped_metamodel_block_is_a_bundle_error(tmp_path, signers, tier, block):
    manifest = _manifest(
        tier, capabilities=["content", "metamodel"], content=list(FILES), metamodel=block
    )
    with pytest.raises(BundleError):
        read_bundle(_bundle(tmp_path, signers[tier], manifest), core_version=CORE_VERSION)


RAW_MANIFESTS = [
    pytest.param(b"[1, 2]", "must be a JSON object", id="a-list"),
    pytest.param(b'"x"', "must be a JSON object", id="a-string"),
    pytest.param(b"[" * 100_000 + b"]" * 100_000, "not valid JSON", id="nested-too-deep"),
    pytest.param(b'{"a": ' + b"9" * 5000 + b"}", "not valid JSON", id="huge-integer"),
    pytest.param(b"\xff\xfe", "not valid JSON", id="not-utf8"),
]


@TIERS
@pytest.mark.parametrize(("raw", "message"), RAW_MANIFESTS)
def test_a_signed_manifest_that_is_not_an_object_is_a_bundle_error(
    tmp_path, signers, tier, raw, message
):
    with pytest.raises(BundleError, match=message):
        read_bundle(_bundle(tmp_path, signers[tier], raw=raw), core_version=CORE_VERSION)


@pytest.mark.parametrize(("raw", "message"), RAW_MANIFESTS)
def test_parse_manifest_bytes(raw, message):
    with pytest.raises(BundleError, match=message):
        parse_manifest_bytes(raw)


# Content shapes the community link checks read past. Each case names the
# problem the link checks report, or None when the shape is not theirs to
# judge: the content-pack parser refuses a sheet that is not a list of row
# objects at preview (ContentPackError), for every tier.
WRONG_CONTENT = [
    pytest.param({"Cards": {"type": "Application"}}, None, id="sheet-is-an-object"),
    pytest.param({"Cards": ["Application"]}, None, id="row-is-a-string"),
    pytest.param({"Cards": [{"type": ["Application"], "name": "A"}]}, None, id="card-type-a-list"),
    pytest.param(
        {"Cards": [{"type": ["Application"], "name": "A", "parent_path": "P"}]},
        "Cards row 1: the parent card 'P' (['Application']) is not a card this pack ships",
        id="card-type-a-list-under-a-parent",
    ),
    pytest.param(
        {
            "Cards": [{"type": "Application", "name": "A"}],
            "CardTags": [{"card_type": "Application", "card_ref": "A", "group_name": ["G"]}],
        },
        "CardTags row 1: the tag group ['G'] is not a tag group this pack ships",
        id="card-tag-group-a-list",
    ),
    pytest.param(
        {"TagGroups": [{"name": ["G"]}], "Tags": [{"group_name": ["G"], "name": "t"}]},
        "Tags row 1: the tag group ['G'] is not a tag group this pack ships",
        id="tag-group-name-a-list",
    ),
    pytest.param(
        {"TagGroups": [{"name": {"a": 1}}], "Tags": [{"group_name": {"a": 1}}]},
        "Tags row 1: the tag group {'a': 1} is not a tag group this pack ships",
        id="tag-group-name-an-object",
    ),
    pytest.param(
        {"Relations": [{"type": "r", "source_type": [1], "source_ref": {}, "target_type": None}]},
        "Relations row 1: the source card '' ([1]) is not a card this pack ships",
        id="relation-ends-not-strings",
    ),
    pytest.param([1, 2], "content/pack.json must be an object", id="file-is-a-list"),
]


def _community_files(payload) -> dict[str, bytes]:
    return {"content/pack.json": json.dumps(payload).encode()}


@pytest.mark.parametrize(("payload", "problem"), WRONG_CONTENT)
def test_community_problems_on_wrong_shaped_content(payload, problem):
    raw = _community_files(payload)["content/pack.json"]
    manifest = {
        "key": KEYS["community"],
        "name": "ISO",
        "version": "1.0.0",
        "capabilities": ["content"],
        "content": list(FILES),
    }
    problems = community_problems(manifest, ["content/pack.json"], lambda _r: raw)
    if problem is None:
        assert problems == []
    else:
        assert any(p.startswith(problem) for p in problems), problems
        with pytest.raises(BundleError, match="community"):
            check_community_limits(manifest, ["content/pack.json"], lambda _r: raw)


@pytest.mark.parametrize(("payload", "problem"), WRONG_CONTENT)
def test_wrong_shaped_community_content_at_install(tmp_path, signers, payload, problem):
    files = _community_files(payload)
    manifest = build_manifest(key=KEYS["community"], files=files)
    manifest.pop("vendor")
    manifest.pop("sdk_version")
    path = _bundle(tmp_path, signers["community"], manifest, files=files)
    if problem is None:
        assert read_bundle(path, core_version=CORE_VERSION).key == KEYS["community"]
    else:
        with pytest.raises(BundleError, match="community"):
            read_bundle(path, core_version=CORE_VERSION)


@pytest.mark.parametrize(
    "payload",
    [{"Cards": {"type": "Application"}}, {"Cards": ["Application"]}],
    ids=["sheet-is-an-object", "row-is-a-string"],
)
def test_the_content_parser_refuses_a_sheet_that_is_not_rows(payload):
    raw = json.dumps(payload).encode()
    with pytest.raises(ContentPackError, match="must be a list of row objects"):
        _parse_content({"content": ["content/pack.json"]}, lambda _r: raw)


def test_the_content_parser_refuses_content_nested_too_deep():
    raw = b"[" * 100_000 + b"]" * 100_000
    with pytest.raises(ContentPackError, match="is not valid JSON"):
        _parse_content({"content": ["content/pack.json"]}, lambda _r: raw)


def test_a_wrong_typed_installed_manifest_is_quarantined_and_the_rest_load(tmp_path, signers):
    root = tmp_path / "extensions"
    good = read_bundle(
        _bundle(tmp_path, signers["community"], _manifest("community")),
        core_version=CORE_VERSION,
    )
    extract_bundle_to_dir(good, root / good.key)

    # A manifest that verifies against the community key but carries a string
    # `core`, dropped on the volume as an installed extension.
    bad_key = "community-alice--broken"
    raw = json.dumps(_manifest("community", key=bad_key, core="2.244.0")).encode()
    bad_dir = root / bad_key
    bad_dir.mkdir(parents=True)
    (bad_dir / "manifest.json").write_bytes(raw)
    (bad_dir / "manifest.sig").write_text(
        base64.b64encode(signers["community"].sign(raw)).decode(), encoding="ascii"
    )
    (bad_dir / "content").mkdir()
    (bad_dir / "content" / "pack.json").write_bytes(FILES["content/pack.json"])

    report = load_extensions(root)

    assert [e.key for e in report.loaded] == [good.key]
    assert [f.key for f in report.failed] == [bad_key]
    assert "`core` must be an object" in report.failed[0].error


def test_an_installed_manifest_nested_too_deep_is_quarantined(tmp_path, signers):
    root = tmp_path / "extensions"
    ext_dir = root / "community-alice--deep"
    ext_dir.mkdir(parents=True)
    raw = b"[" * 100_000 + b"]" * 100_000
    (ext_dir / "manifest.json").write_bytes(raw)
    (ext_dir / "manifest.sig").write_text(
        base64.b64encode(signers["community"].sign(raw)).decode(), encoding="ascii"
    )
    report = load_extensions(root)
    assert report.loaded == []
    assert "not valid JSON" in report.failed[0].error
