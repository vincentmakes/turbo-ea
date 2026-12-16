"""Exact edges of bundle verification and the community (data-only) limits:
every boundary, message and skipped row the broader bundle tests cover only
loosely."""

from __future__ import annotations

import io
import itertools
import json
import string
import zipfile
from typing import Any

import pytest

from app.config import settings
from app.core import extension_signing
from app.services.extensions import bundle as b
from app.services.extensions.bundle import BundleError
from tests.teax_helpers import (
    build_manifest,
    build_teax,
    make_keypair,
    trust_community_key,
    trust_local_key,
    trust_publisher_key,
    trust_test_key,
)

DATA_KEY = "community-alice--iso"
PLAIN = "(no control, bidi or zero-width characters)"


def locales(n: int) -> list[str]:
    pairs = itertools.product(string.ascii_lowercase, repeat=2)
    return ["".join(p) for p in itertools.islice(pairs, n)]


# ---------------------------------------------------------------------------
# Keys and origin
# ---------------------------------------------------------------------------


def test_an_empty_publisher_does_not_split():
    assert b.split_scoped_key("community---xy", "community-") is None
    assert b.split_scoped_key("community-alice--xy", "community-") == ("alice", "xy")


class TestCheckOriginMessages:
    def test_a_vendor_bundle_may_not_take_a_local_key(self):
        with pytest.raises(BundleError) as err:
            b.check_origin({"key": "local-tool"}, "vendor")
        assert str(err.value) == (
            "Bundle 'local-tool' is vendor-signed but uses the 'local-' key prefix, "
            "which is reserved for self-built extensions"
        )

    def test_a_malformed_publisher_key_is_reserved(self):
        with pytest.raises(BundleError) as err:
            b.check_origin({"key": "local-a--b--c"}, "local")
        assert str(err.value) == (
            "Bundle 'local-a--b--c' uses '--', which is reserved for "
            "local-<publisher>--<name> keys signed by that publisher's own key"
        )


# ---------------------------------------------------------------------------
# Text and translations
# ---------------------------------------------------------------------------


class TestPlainText:
    def test_exactly_the_maximum_length(self):
        assert b.is_plain_text("abcde", 5) is True
        assert b.is_plain_text("abcdef", 5) is False

    def test_a_surrogate_is_refused(self):
        assert b.is_plain_text("a\ud800b", 10) is False


class TestTranslations:
    def test_exactly_the_maximum_number_of_locales(self):
        value = {loc: "x" for loc in locales(b.COMMUNITY_MAX_TRANSLATIONS)}
        assert b._translations_problems(value, "w") == []

    def test_one_locale_too_many(self):
        value = {loc: "x" for loc in locales(b.COMMUNITY_MAX_TRANSLATIONS + 1)}
        assert b._translations_problems(value, "w") == [
            "w must be an object of at most 50 locale -> text entries"
        ]

    def test_the_text_length_follows_the_caller(self):
        assert b._translations_problems({"de": "x" * 150}, "w", 200) == []
        assert b._translations_problems({"de": "x" * 150}, "w") == [
            f"w.de must be plain single-line text of at most 80 characters {PLAIN}"
        ]


def test_is_whole_bounds():
    assert b._is_whole(0, 0, 3) is True
    assert b._is_whole(3, 0, 3) is True
    assert b._is_whole(1, 0, 3) is True
    assert b._is_whole(4, 0, 3) is False
    assert b._is_whole(True, 0, 3) is False


# ---------------------------------------------------------------------------
# Community fields, options and the metamodel block
# ---------------------------------------------------------------------------


def field(**kw: Any) -> dict[str, Any]:
    return {"key": "comm_x", "type": "text", "label": "X", **kw}


def fp(**kw: Any) -> list[str]:
    return b._community_field_problems(field(**kw), "f")


class TestFieldProblems:
    def test_a_plain_field(self):
        assert fp() == []

    def test_group_and_badge_are_checked(self):
        bad = f"must be plain single-line text of at most 80 characters {PLAIN}"
        assert fp(group="a\nb") == [f"f.group {bad}"]
        assert fp(badge="a\nb") == [f"f.badge {bad}"]

    def test_help_may_be_longer_than_a_label(self):
        assert fp(help="h" * 150) == []
        assert fp(helpTranslations={"de": "h" * 150}) == []

    def test_help_and_badge_translations_are_checked(self):
        assert fp(helpTranslations={"bad!": "x"}) == [
            "f.helpTranslations: 'bad!' is not a locale code"
        ]
        assert fp(badgeTranslations={"bad!": "x"}) == [
            "f.badgeTranslations: 'bad!' is not a locale code"
        ]

    def test_column_bounds(self):
        assert fp(column=0) == []
        assert fp(column=2) == []
        assert fp(column=3) == []
        assert fp(column=4) == ["f.column must be a whole number from 0 to 3"]

    def test_readonly(self):
        assert fp(readonly=True) == []
        assert fp(readonly="yes") == ["f.readonly must be true or false"]

    def test_config(self):
        refused = [
            "f.config must be an object of at most 20 plain values (text, number, true / false)"
        ]
        assert fp(config={"a": 1, "b": None, "c": 1.5, "d": False}) == []
        assert fp(config={"a": None}) == []
        assert fp(config={"a": 1}) == []
        assert fp(config={"s": "x" * b.COMMUNITY_MAX_HELP}) == []
        assert fp(config={"s": "x" * (b.COMMUNITY_MAX_HELP + 1)}) == refused
        assert fp(config={f"k{n}": n for n in range(20)}) == []
        assert fp(config={f"k{n}": n for n in range(21)}) == refused
        assert fp(config={"k" * 64: 1}) == []
        assert fp(config={"k" * 65: 1}) == refused
        assert fp(config="x") == refused

    def test_exactly_the_maximum_number_of_options(self):
        options = [{"key": f"o{n}", "label": "L"} for n in range(b.COMMUNITY_MAX_OPTIONS)]
        assert fp(options=options) == []
        assert fp(options=[*options, {"key": "extra", "label": "L"}]) == [
            "f.options must be a list of at most 200 options"
        ]


class TestOptionProblems:
    def test_a_plain_option(self):
        assert b._option_problems({"key": "a", "label": "A"}, "o") == []

    def test_a_short_colour(self):
        assert b._option_problems({"key": "a", "label": "A", "color": "#fff"}, "o") == []

    def test_its_translations_are_checked(self):
        option = {"key": "a", "label": "A", "translations": {"bad!": "x"}}
        assert b._option_problems(option, "o") == ["o.translations: 'bad!' is not a locale code"]


def section(**kw: Any) -> dict[str, Any]:
    return {"card_type": "Application", "section": "S", "fields": [field()], **kw}


def mp(*sections: Any, subtypes: list[Any] | None = None) -> list[str]:
    block: dict[str, Any] = {"field_sections": list(sections)}
    if subtypes is not None:
        block["subtypes"] = subtypes
    return b._community_metamodel_problems(block)


WHERE = "metamodel.field_sections[0]"


class TestMetamodelProblems:
    def test_a_plain_section(self):
        assert mp(section()) == []

    def test_a_section_after_one_that_is_not_an_object_is_checked(self):
        assert mp("x", section(section="a\nb")) == [
            "metamodel.field_sections[1].section must be plain single-line text of at most "
            f"80 characters {PLAIN}"
        ]

    def test_a_subtype_contribution_after_one_that_is_not_an_object_is_checked(self):
        assert mp(subtypes=["x", {"subtypes": [{"key": "a b", "label": "A"}]}]) == [
            "metamodel.subtypes[1].subtypes[0].key must be 1-64 letters, digits, '_', '.' or '-'"
        ]

    def test_columns_bounds(self):
        assert mp(section(columns=1)) == []
        assert mp(section(columns=2)) == []
        assert mp(section(columns=4)) == []
        assert mp(section(columns=5)) == [f"{WHERE}.columns must be a whole number from 1 to 4"]

    def test_group_translations(self):
        refused = [f"{WHERE}.groupTranslations must be an object of at most 20 groups"]
        assert mp(section(groupTranslations={"G": {"de": "Gruppe"}})) == []
        assert mp(section(groupTranslations={"G": {"bad!": "x"}})) == [
            f"{WHERE}.groupTranslations.G: 'bad!' is not a locale code"
        ]
        assert mp(section(groupTranslations="x")) == refused
        twenty = {f"G{n}": {"de": "x"} for n in range(20)}
        assert mp(section(groupTranslations=twenty)) == []
        assert mp(section(groupTranslations={**twenty, "G20": {"de": "x"}})) == refused

    def test_exactly_the_maximum_number_of_fields(self):
        fields = [field(key=f"comm_f{n}") for n in range(b.COMMUNITY_MAX_FIELDS)]
        assert mp(section(fields=fields)) == []
        assert mp(section(fields=[*fields, field(key="comm_extra")])) == [
            f"{WHERE}.fields may hold at most 100 fields"
        ]

    def test_a_field_that_is_not_an_object(self):
        assert mp(section(fields=["x"])) == [
            f"{WHERE}.fields[0]: a community pack may only use built-in field types, not None"
        ]

    def test_exactly_the_maximum_number_of_subtypes(self):
        rows = [{"key": f"s{n}", "label": "S"} for n in range(b.COMMUNITY_MAX_SUBTYPES)]
        assert mp(subtypes=[{"subtypes": rows}]) == []
        assert mp(subtypes=[{"subtypes": [*rows, {"key": "extra", "label": "S"}]}]) == [
            "metamodel.subtypes[0].subtypes may hold at most 50 subtypes"
        ]


def test_https_url():
    assert b._https_url("https://a.example/x") is True
    assert b._https_url("https://a.example/\u200b") is False
    assert b._https_url("https://a.example/" + "a" * (500 - 18)) is True
    assert b._https_url("https://a.example/" + "a" * (501 - 18)) is False
    assert b._https_url("https://a.example/ x") is False


class TestManifestProblems:
    def test_license_and_changelog_are_plain_text(self):
        manifest = {"key": DATA_KEY, "name": "N", "version": "1.0.0"}
        assert b._community_manifest_problems(manifest) == []
        assert b._community_manifest_problems({**manifest, "license": "a\nb"}) == [
            f"license must be plain single-line text of at most 100 characters {PLAIN}"
        ]
        assert b._community_manifest_problems({**manifest, "changelog": "a\nb"}) == [
            f"changelog must be plain single-line text of at most 200 characters {PLAIN}"
        ]

    def test_the_upper_core_bound_is_checked(self):
        manifest = {"key": DATA_KEY, "name": "N", "version": "1.0.0"}
        assert b._community_manifest_problems({**manifest, "core": {"max_exclusive": "x"}}) == [
            "core.max_exclusive must be MAJOR.MINOR.PATCH, for example 2.244.0"
        ]


def test_community_size_bound():
    assert b.community_size_problem(b.COMMUNITY_MAX_UNPACKED_BYTES) is None
    over = b.COMMUNITY_MAX_UNPACKED_BYTES + 1
    assert b.community_size_problem(over) == (
        f"a community pack may hold at most 8 MiB of files (this one has {over} bytes)"
    )


# ---------------------------------------------------------------------------
# Content rows and links
# ---------------------------------------------------------------------------


def test_a_refused_value_after_a_row_that_is_not_an_object():
    assert b._community_row_problems({"CardTypes": ["x", {"built_in": True}]}) == [
        "CardTypes row 2: a community pack may not set built_in to True (allowed: absent or False)"
    ]


class TestLinkProblems:
    def test_a_nameless_card_is_referenced_by_an_empty_ref(self):
        sheets = {
            "Cards": [{"type": "Application"}],
            "Relations": [
                {
                    "source_type": "Application",
                    "source_ref": "",
                    "target_type": "Application",
                    "target_ref": "",
                }
            ],
        }
        assert b._community_link_problems(sheets) == []

    def test_a_typeless_card_is_referenced_by_an_empty_type(self):
        sheets = {
            "Cards": [{"name": "A"}],
            "TagGroups": [{"name": "G"}],
            "CardTags": [{"card_ref": "A", "group_name": "G"}],
        }
        assert b._community_link_problems(sheets) == []

    def test_a_typeless_child_finds_its_typeless_parent(self):
        sheets = {"Cards": [{"name": "P"}, {"name": "C", "parent_path": "P"}]}
        assert b._community_link_problems(sheets) == []

    def test_rows_after_one_that_is_not_an_object_are_checked(self):
        sheets = {
            "Cards": ["x", {"type": "T", "name": "C", "parent_path": "Gone"}],
            "Relations": [
                "x",
                {"source_type": "T", "source_ref": "C", "target_type": "T", "target_ref": "Z"},
            ],
            "TagGroups": [{"name": "G"}],
            "CardTags": ["x", {"card_type": "T", "card_ref": "Z", "group_name": "G"}],
        }
        assert b._community_link_problems(sheets) == [
            "Cards row 2: the parent card 'Gone' (T) is not a card this pack ships",
            "Relations row 2: the source card 'C' (T) is not a card this pack ships",
            "Relations row 2: the target card 'Z' (T) is not a card this pack ships",
            "CardTags row 2: the card 'Z' (T) is not a card this pack ships",
        ]


# ---------------------------------------------------------------------------
# Content files
# ---------------------------------------------------------------------------


def community_manifest(content: list[str]) -> dict[str, Any]:
    return {
        "key": DATA_KEY,
        "name": "N",
        "version": "1.0.0",
        "capabilities": ["content"],
        "content": content,
    }


def problems_for(files: dict[str, bytes], content: list[str]) -> list[str]:
    members = ["manifest.json", "manifest.sig", *files]
    return b.community_problems(community_manifest(content), members, files.__getitem__)


BAD_SHEET = json.dumps({"Bad": []}).encode()
BAD_SHEET_PROBLEM = "content/b.json: sheet 'Bad' is not allowed in a community pack"


class TestContentFiles:
    def test_a_listed_file_that_is_not_shipped_is_not_read(self):
        assert problems_for({}, ["content/a.json"]) == []

    def test_files_after_a_missing_one_are_read(self):
        assert problems_for(
            {"content/b.json": BAD_SHEET}, ["content/a.json", "content/b.json"]
        ) == [BAD_SHEET_PROBLEM]

    def test_files_after_an_unreadable_one_are_read(self):
        files = {"content/a.json": b"{nope", "content/b.json": BAD_SHEET}
        assert problems_for(files, list(files)) == [
            "content/a.json is not a readable JSON file",
            BAD_SHEET_PROBLEM,
        ]

    def test_files_after_one_that_is_not_an_object_are_read(self):
        files = {"content/a.json": b"[]", "content/b.json": BAD_SHEET}
        assert problems_for(files, list(files)) == [
            "content/a.json must be an object of sheet -> rows",
            BAD_SHEET_PROBLEM,
        ]


class TestCheckCommunityLimitsMessage:
    def refusal(self, n: int) -> str:
        sheets = {f"S{i}": [] for i in range(n)}
        files = {"content/a.json": json.dumps(sheets).encode()}
        with pytest.raises(BundleError) as err:
            b.check_community_limits(
                community_manifest(["content/a.json"]),
                ["manifest.json", "manifest.sig", *files],
                files.__getitem__,
            )
        return str(err.value)

    @staticmethod
    def sheet(i: int) -> str:
        return f"content/a.json: sheet 'S{i}' is not allowed in a community pack"

    def test_two_problems(self):
        assert self.refusal(2) == (
            f"Community pack {DATA_KEY!r} is outside the data-only limits: "
            f"{self.sheet(0)}; {self.sheet(1)}"
        )

    def test_exactly_the_problems_shown(self):
        shown = "; ".join(self.sheet(i) for i in range(5))
        assert self.refusal(5) == (
            f"Community pack {DATA_KEY!r} is outside the data-only limits: {shown}"
        )

    def test_one_more_than_shown(self):
        shown = "; ".join(self.sheet(i) for i in range(5))
        assert self.refusal(6) == (
            f"Community pack {DATA_KEY!r} is outside the data-only limits: {shown} (and 1 more)"
        )


# ---------------------------------------------------------------------------
# Manifest shape
# ---------------------------------------------------------------------------


class TestFieldTypeMessages:
    def refused(self, **manifest: Any) -> str:
        with pytest.raises(BundleError) as err:
            b._check_field_types(manifest)
        return str(err.value)

    def test_content(self):
        assert self.refused(content=[1]) == (
            "Bundle manifest field `content` must be a list of file paths"
        )

    def test_backend_entrypoint(self):
        assert self.refused(backend={"entrypoint": 1}) == (
            "Bundle manifest field `backend.entrypoint` must be a string"
        )

    def test_backend_wheels(self):
        message = "Bundle manifest field `backend.wheels` must be a list of file paths"
        assert self.refused(backend={"wheels": [1]}) == message
        assert self.refused(backend={"wheels": "abc"}) == message

    def test_frontend_entry(self):
        assert self.refused(frontend={"entry": 1}) == (
            "Bundle manifest field `frontend.entry` must be a string"
        )

    def test_well_typed_fields_pass(self):
        b._check_field_types(
            {"backend": {"entrypoint": "x", "wheels": ["w.whl"]}, "frontend": {"entry": "e.js"}}
        )


def test_a_manifest_version_of_exactly_64_characters():
    assert b._manifest_version("1." + "0" * 62, "core.min") == (1, 0)
    with pytest.raises(BundleError):
        b._manifest_version("1." + "0" * 63, "core.min")


class TestValidateManifest:
    FILES = {"content/a.json": b"{}"}

    def test_capabilities_must_be_strings(self):
        with pytest.raises(BundleError) as err:
            b._validate_manifest(build_manifest(capabilities=[1]), "1.0.0")
        assert str(err.value) == "Bundle manifest field `capabilities` must be a list of strings"

    def test_running_exactly_the_minimum(self):
        b._validate_manifest(build_manifest(files=self.FILES, core_min="1.2.3"), "1.2.3")

    def test_running_exactly_the_exclusive_maximum(self):
        manifest = build_manifest(files=self.FILES, core_max_exclusive="1.2.3")
        b._validate_manifest(manifest, "1.2.2")
        with pytest.raises(BundleError) as err:
            b._validate_manifest(manifest, "1.2.3")
        assert str(err.value) == "Extension supports Turbo EA < 1.2.3 (this instance runs 1.2.3)"


def test_field_sections_must_be_a_list():
    manifest = {
        "metamodel": {
            "field_sections": "x",
            "subtypes": [{"card_type": "Application", "subtypes": [{"key": "a", "label": "A"}]}],
        }
    }
    with pytest.raises(BundleError) as err:
        b._validate_metamodel_block(manifest, "sample-ext")
    assert str(err.value) == "metamodel.field_sections must be a list"


def test_parse_manifest_bytes_messages():
    with pytest.raises(BundleError) as err:
        b.parse_manifest_bytes(b"{nope")
    assert str(err.value) == "Bundle manifest is not valid JSON"
    with pytest.raises(BundleError) as err:
        b.parse_manifest_bytes(b"[]")
    assert str(err.value) == "Bundle manifest must be a JSON object"


# ---------------------------------------------------------------------------
# The zip
# ---------------------------------------------------------------------------


def sizes(raw: bytes) -> list[int]:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        return [info.file_size for info in zf.infolist()]


def verify(raw: bytes) -> dict[str, Any]:
    return b.read_bundle_fileobj(io.BytesIO(raw), core_version="1.0.0")


@pytest.fixture
def vendor(monkeypatch):
    private, public = make_keypair()
    trust_test_key(monkeypatch, public)
    return private


SAMPLE_FILES = {"content/a.json": b'{"Cards": []}', "content/b.json": b"x" * 300}


class TestSizeCaps:
    def test_the_manifest_is_what_is_returned(self, vendor):
        manifest = verify(build_teax(vendor, files=SAMPLE_FILES))
        assert manifest["key"] == "sample-ext"
        assert manifest["schema"] == "turboea-extension/1"

    def test_a_member_of_exactly_the_cap(self, vendor, monkeypatch):
        raw = build_teax(vendor, files=SAMPLE_FILES)
        monkeypatch.setattr(b, "MAX_HASHED_FILE_BYTES", max(sizes(raw)))
        assert verify(raw)["key"] == "sample-ext"

    def test_a_bundle_of_exactly_the_cap(self, vendor, monkeypatch):
        raw = build_teax(vendor, files=SAMPLE_FILES)
        monkeypatch.setattr(b, "MAX_UNPACKED_BUNDLE_BYTES", sum(sizes(raw)))
        assert verify(raw)["key"] == "sample-ext"
        monkeypatch.setattr(b, "MAX_UNPACKED_BUNDLE_BYTES", sum(sizes(raw)) - 1)
        with pytest.raises(BundleError, match="^Bundle inflates to more than 0 MiB$"):
            verify(raw)

    def test_the_cap_is_named_in_whole_mebibytes(self, vendor, monkeypatch):
        monkeypatch.setattr(b, "MAX_UNPACKED_BUNDLE_BYTES", 3 * 1024 * 1024)
        raw = build_teax(vendor, files={"content/a.json": b"0" * (3 * 1024 * 1024 + 1)})
        with pytest.raises(BundleError) as err:
            verify(raw)
        assert str(err.value) == "Bundle inflates to more than 3 MiB"


class TestAnyOneKeySuffices:
    """Each signer class alone lets a bundle be verified."""

    @pytest.fixture(autouse=True)
    def no_keys(self, monkeypatch):
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {})
        monkeypatch.setattr(extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")

    def test_no_key_at_all(self):
        private, _ = make_keypair()
        with pytest.raises(BundleError, match="no extension vendor key configured"):
            verify(build_teax(private, files=SAMPLE_FILES))

    def test_a_vendor_key_alone(self, monkeypatch):
        private, public = make_keypair()
        trust_test_key(monkeypatch, public)
        assert verify(build_teax(private, files=SAMPLE_FILES))["key"] == "sample-ext"

    def test_an_unnamed_operator_key_alone(self, monkeypatch):
        private, public = make_keypair()
        trust_local_key(monkeypatch, public)
        raw = build_teax(private, files=SAMPLE_FILES, key="local-tool")
        assert verify(raw)["key"] == "local-tool"

    def test_a_publisher_key_alone(self, monkeypatch):
        private, public = make_keypair()
        trust_publisher_key(monkeypatch, "bob", public)
        raw = build_teax(private, files=SAMPLE_FILES, key="local-bob--tool")
        assert verify(raw)["key"] == "local-bob--tool"

    def test_a_community_key_alone(self, monkeypatch):
        private, public = make_keypair()
        trust_community_key(monkeypatch, public)
        files = {"content/a.json": b'{"Cards": []}'}
        raw = build_teax(private, files=files, key=DATA_KEY, version="1.2.0")
        assert verify(raw)["key"] == DATA_KEY


def test_an_oversized_community_pack_is_named(monkeypatch):
    private, public = make_keypair()
    trust_community_key(monkeypatch, public)
    monkeypatch.setattr(b, "COMMUNITY_MAX_UNPACKED_BYTES", 10)
    raw = build_teax(private, files={"content/a.json": b'{"Cards": []}'}, key=DATA_KEY)
    with pytest.raises(BundleError) as err:
        verify(raw)
    assert str(err.value) == (
        f"Community pack {DATA_KEY!r}: a community pack may hold at most 0 MiB of files "
        f"(this one has {sum(sizes(raw))} bytes)"
    )
