"""`teax lint` on manifest fields of the wrong JSON type.

The community repository runs `teax lint` on `extension.json` files anyone can
open a pull request with, so every JSON value in every manifest field must come
back as a problem line, never as an exception."""

from __future__ import annotations

import base64
import contextlib
import importlib.util
import io
import json
import zipfile
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

TEAX_PATH = Path(__file__).resolve().parents[3] / "scripts" / "extension-tools" / "teax.py"


@pytest.fixture(scope="module")
def teax():
    spec = importlib.util.spec_from_file_location("teax_cli_types", TEAX_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


VENDOR = {
    "key": "sample-ext",
    "name": "Sample",
    "version": "1.0.0",
    "capabilities": ["content", "metamodel", "backend", "frontend"],
    "core": {"min": "0.0.1"},
}
COMMUNITY = {
    "key": "community-alice--iso",
    "name": "ISO controls",
    "version": "1.0.0",
    "capabilities": ["content", "metamodel"],
    "core": {"min": "0.0.1"},
    "content": ["content/pack.json"],
}

# Every JSON shape a field can take, each with a short, stable test id.
VALUES = [
    pytest.param(0, id="int-zero"),
    pytest.param(1.5, id="float"),
    pytest.param(True, id="bool-true"),
    pytest.param("2.244.0", id="str-version"),
    pytest.param("", id="str-empty"),
    pytest.param([], id="list-empty"),
    pytest.param([1], id="list-of-int"),
    pytest.param([None], id="list-of-null"),
    pytest.param([[]], id="list-of-list"),
    pytest.param([{}], id="list-of-object"),
    pytest.param({}, id="object-empty"),
    pytest.param({"a": 1}, id="object-of-int"),
    pytest.param({"a": [1]}, id="object-of-list"),
]

# The field's expected problem line, for the values of the wrong type.
TYPED_FIELDS = {
    "name": (str, "manifest field `name` must be a string"),
    "version": (str, "manifest field `version` must be a string"),
    "capabilities": (list, "manifest field `capabilities` must be a list of strings"),
    "core": (dict, "manifest field `core` must be an object"),
    "content": (list, "manifest field `content` must be a list of file paths"),
    "backend": (dict, "manifest field `backend` must be an object"),
    "frontend": (dict, "manifest field `frontend` must be an object"),
    "metamodel": (dict, "manifest field `metamodel` must be an object"),
    "files": (dict, "manifest field `files` must be an object"),
}
OTHER_FIELDS = [
    "key",
    "logo",
    "permissions",
    "grants",
    "notifications",
    "free",
    "sdk_version",
    "schema",
    "entitlement_key",
    "key_id",
    "description",
]


def _write(tmp_path: Path, manifest, sheets=None) -> Path:
    (tmp_path / "extension.json").write_text(json.dumps(manifest), encoding="utf-8")
    (tmp_path / "content").mkdir()
    (tmp_path / "content" / "pack.json").write_text(
        json.dumps({"Cards": []} if sheets is None else sheets), encoding="utf-8"
    )
    return tmp_path


def _lint(teax, src: Path) -> list[str]:
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        _, _, problems, _ = teax._lint_source(src)
    return problems


def _wrong(kind: type, value) -> bool:
    if not isinstance(value, kind):
        return True
    return isinstance(value, list) and not all(isinstance(v, str) for v in value)


@pytest.mark.parametrize("base", [VENDOR, COMMUNITY], ids=["vendor", "community"])
@pytest.mark.parametrize("field", sorted(TYPED_FIELDS))
@pytest.mark.parametrize("value", VALUES)
def test_a_wrong_typed_field_is_a_problem_line(teax, tmp_path, base, field, value):
    kind, message = TYPED_FIELDS[field]
    problems = _lint(teax, _write(tmp_path, {**base, field: value}))
    if _wrong(kind, value):
        assert message in problems
    else:
        assert message not in problems


@pytest.mark.parametrize("base", [VENDOR, COMMUNITY], ids=["vendor", "community"])
@pytest.mark.parametrize("field", OTHER_FIELDS)
@pytest.mark.parametrize("value", VALUES)
def test_no_json_value_in_any_other_field_raises(teax, tmp_path, base, field, value):
    _lint(teax, _write(tmp_path, {**base, field: value}))


NESTED = [
    ("core", "min", "manifest field `core.min` must be a string"),
    ("core", "max_exclusive", "manifest field `core.max_exclusive` must be a string"),
    ("backend", "entrypoint", "manifest field `backend.entrypoint` must be a string"),
    ("backend", "wheels", "manifest field `backend.wheels` must be a list of file paths"),
    ("frontend", "entry", "manifest field `frontend.entry` must be a string"),
    ("metamodel", "field_sections", "manifest field `metamodel.field_sections` must be a list"),
    ("metamodel", "subtypes", "manifest field `metamodel.subtypes` must be a list"),
]
NESTED_CASES = [
    pytest.param(block, field, message, value, id=f"{block}.{field}-{shape}")
    for block, field, message in NESTED
    for shape, value in (
        ("int", 7),
        ("object", {"a": 1}),
        *([("list-of-list", [[1]])] if field in ("min", "wheels") else []),
    )
]


@pytest.mark.parametrize(("block", "field", "message", "value"), NESTED_CASES)
def test_a_wrong_typed_nested_field_is_a_problem_line(teax, tmp_path, block, field, message, value):
    problems = _lint(teax, _write(tmp_path, {**VENDOR, block: {field: value}}))
    assert message in problems


def test_core_as_a_string_is_reported_once(teax, tmp_path):
    """The finding: `"core": "2.244.0"` raised AttributeError."""
    problems = _lint(teax, _write(tmp_path, {**VENDOR, "core": "2.244.0"}))
    assert "manifest field `core` must be an object" in problems
    assert not any("core.min" in p for p in problems)


@pytest.mark.parametrize("value", [[1, 2], "x", 3, None], ids=["list", "str", "int", "null"])
def test_a_manifest_that_is_not_an_object_is_a_problem(teax, tmp_path, value):
    problems = _lint(teax, _write(tmp_path, value))
    assert "extension.json must be a JSON object" in problems


def test_unreadable_json_fails_cleanly(teax, tmp_path):
    (tmp_path / "extension.json").write_text("[" * 100_000, encoding="utf-8")
    with pytest.raises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
        teax._lint_source(tmp_path)


def test_permissions_of_the_wrong_type_are_a_problem(teax, tmp_path):
    problems = _lint(teax, _write(tmp_path, {**VENDOR, "permissions": "ext.sample-ext.view"}))
    assert "manifest field `permissions` must be an object" in problems


def test_notifications_with_non_list_grants_do_not_raise(teax, tmp_path):
    manifest = {**VENDOR, "grants": 7, "notifications": {"types": [{"key": "x"}]}}
    problems = _lint(teax, _write(tmp_path, manifest))
    assert "grants must be a list of strings" in problems


def test_valid_input_has_no_type_problems(teax, tmp_path):
    problems = _lint(teax, _write(tmp_path, {**COMMUNITY, "permissions": {}}))
    assert not any(p.startswith("manifest field") for p in problems)


@pytest.mark.parametrize(
    "metamodel",
    [
        {"field_sections": [{"card_type": "A", "section": "S", "fields": {"a": 1}}]},
        {"field_sections": [{"card_type": "A", "section": "S", "fields": [{"type": ["x"]}]}]},
        {"field_sections": [{"card_type": [], "section": {}, "placement": 7, "fields": [7]}]},
        {"field_sections": ["x"], "subtypes": [{"card_type": "A", "subtypes": "x"}]},
        {"subtypes": [{"card_type": {}, "subtypes": [[], 1]}]},
    ],
)
@pytest.mark.parametrize("base", [VENDOR, COMMUNITY], ids=["vendor", "community"])
def test_wrong_shaped_metamodel_entries_are_problems(teax, tmp_path, base, metamodel):
    problems = _lint(teax, _write(tmp_path, {**base, "metamodel": metamodel}))
    assert any(p.startswith("metamodel.") for p in problems)


@pytest.mark.parametrize(
    "sheets",
    [
        {"Cards": {"type": "Application"}},
        {"Cards": ["Application"]},
        {"Cards": [{"type": ["Application"], "name": "A"}]},
        {"TagGroups": [{"name": ["G"]}], "Tags": [{"group_name": ["G"]}]},
        {"CardTags": [{"card_type": [], "card_ref": {}, "group_name": {"a": 1}}]},
        [1, 2],
        "x",
    ],
    ids=[
        "cards-an-object",
        "card-row-a-string",
        "card-type-a-list",
        "tag-names-lists",
        "card-tag-refs-wrong",
        "content-a-list",
        "content-a-string",
    ],
)
def test_community_problems_on_wrong_shaped_content_do_not_raise(teax, tmp_path, sheets):
    src = _write(tmp_path, COMMUNITY, sheets)
    assert isinstance(teax.community_problems(src, COMMUNITY), list)
    _lint(teax, src)


def test_community_problems_on_a_non_object_manifest(teax, tmp_path):
    assert teax.community_problems(tmp_path, ["x"]) == ["extension.json must be a JSON object"]


def test_sdk_import_problems_report_unparsable_files(teax, tmp_path):
    backend = tmp_path / "backend"
    backend.mkdir()
    (backend / "deep.py").write_text("x = " + "(" * 5000 + "1" + ")" * 5000, encoding="utf-8")
    (backend / "nul.py").write_bytes(b"import app.x\x00\n")
    (backend / "bytes.py").write_bytes(b"\xff\xfe")
    problems = teax.sdk_import_problems(tmp_path)
    assert sorted(p.split(":")[0] for p in problems) == [
        "backend/bytes.py",
        "backend/deep.py",
        "backend/nul.py",
    ]
    assert all("cannot be parsed" in p for p in problems)


def _signed_zip(path: Path, manifest_bytes: bytes) -> str:
    private = Ed25519PrivateKey.generate()
    public = base64.b64encode(
        private.public_key().public_bytes(
            encoding=serialization.Encoding.Raw, format=serialization.PublicFormat.Raw
        )
    ).decode()
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("manifest.json", manifest_bytes)
        zf.writestr("manifest.sig", base64.b64encode(private.sign(manifest_bytes)).decode())
    return public


class _Args:
    def __init__(self, bundle, pubkey):
        self.bundle = str(bundle)
        self.pubkey = pubkey


def test_verify_prints_a_core_that_is_not_an_object(teax, tmp_path):
    bundle = tmp_path / "b.teax"
    manifest = {"schema": teax.TEAX_SCHEMA, "key": "k", "core": "2.244.0", "files": {}}
    public = _signed_zip(bundle, json.dumps(manifest).encode())
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        assert teax.cmd_verify(_Args(bundle, public)) == 0
    assert "core compat >= None" in out.getvalue()


@pytest.mark.parametrize(
    "manifest_bytes",
    [
        b"[1]",
        b"[" * 100_000,
        b"\xff",
        json.dumps({"schema": "teax/1", "files": [1]}).encode(),
    ],
    ids=["list", "deep", "bad-utf8", "files-is-a-list"],
)
def test_verify_fails_cleanly_on_a_bad_signed_manifest(teax, tmp_path, manifest_bytes):
    if b"teax/1" in manifest_bytes:
        manifest_bytes = manifest_bytes.replace(b"teax/1", teax.TEAX_SCHEMA.encode())
    bundle = tmp_path / "b.teax"
    public = _signed_zip(bundle, manifest_bytes)
    with pytest.raises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
        teax.cmd_verify(_Args(bundle, public))
