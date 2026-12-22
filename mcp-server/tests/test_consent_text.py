"""The approval page's languages: which one a browser gets, what stands in for
a missing translation, and that every language file keeps up with English."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from turbo_ea_mcp import consent_text
from turbo_ea_mcp.consent_text import LOCALES, direction, html_text, negotiate

FILES = sorted((Path(consent_text.__file__).parent / "consent_locales").glob("*.json"))
ENGLISH = json.loads(
    (Path(consent_text.__file__).parent / "consent_locales" / "en.json").read_text("utf-8")
)
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


@pytest.mark.parametrize(
    ("header", "locale"),
    [
        (None, "en"),
        ("", "en"),
        ("de", "de"),
        ("DE", "de"),
        # The primary subtag decides.
        ("de-CH", "de"),
        ("zh-Hans-CN", "zh"),
        ("pt-BR", "pt"),
        # Weights, then the header's own order.
        ("fr, de", "fr"),
        ("en;q=0.5, de;q=0.9, fr;q=0.8", "de"),
        ("de;q=1, fr", "de"),
        ("de;q=1.000, fr", "de"),
        ("fr;q=0.999,it", "it"),
        ("de ; q = 0.2 , it ; Q = 0.3", "it"),
        ("de;q=0.1, fr;q=0.", "de"),
        # Passed over: languages Turbo EA has no page in, and the refused ones.
        ("ja, sv;q=0.9, da;q=0.1", "da"),
        ("ja", "en"),
        ("*", "en"),
        ("de;q=0, fr;q=0.1", "fr"),
        ("de;q=0", "en"),
        # A longer tag that begins like one of ours is another language.
        ("den, ita;q=0.5", "en"),
        # Entries that make no sense, beside ones that do.
        ("de;q=high, fr;q=0.1", "fr"),
        ("de;q=1.5, fr;q=0.1", "fr"),
        ("de;q=-1, fr;q=0.1", "fr"),
        ("de;q=0.1234, fr;q=0.1", "fr"),
        ("de;q=nan, fr;q=0.1", "fr"),
        ("de;q, fr;q=0.1", "fr"),
        ("de;level=1, fr;q=0.1", "fr"),
        (",,;;=,-,--;q=, fr", "fr"),
        ("\x00\xff;q=\xb2", "en"),
        ("../../de", "en"),
    ],
)
def test_the_language_a_browser_gets(header, locale):
    assert negotiate(header) == locale


def test_a_long_header_is_read_in_passing():
    assert negotiate("de" + " " * 60_000 + "x;q=" + " " * 60_000 + "," * 60_000 + "it") == "it"


def test_only_arabic_reads_right_to_left():
    assert [locale for locale in LOCALES if direction(locale) == "rtl"] == ["ar"]
    assert {direction(locale) for locale in LOCALES} == {"rtl", "ltr"}


class TestFallback:
    @pytest.fixture
    def german(self, monkeypatch):
        def use(strings):
            monkeypatch.setitem(consent_text._STRINGS, "de", strings)

        return use

    def test_a_translated_string_is_used(self, german):
        german({"allow": "X"})
        assert html_text("de", "allow") == "X"

    @pytest.mark.parametrize("strings", [{}, {"cancel": "X"}, {"allow": ""}])
    def test_a_missing_one_reads_in_english(self, german, strings):
        german(strings)
        assert html_text("de", "allow") == "Allow"

    def test_the_button_is_named_as_it_is_labelled(self, german):
        german({"cancel": "<X>"})
        assert html_text("de", "advice") == (
            "If you followed a link someone sent you, or do not recognise the address, "
            "choose &lt;X&gt;."
        )

    def test_a_string_is_escaped(self, german):
        german({"allow": "<b>\"'&"})
        assert html_text("de", "allow") == "&lt;b&gt;&quot;&#x27;&amp;"

    def test_a_missing_or_broken_file_has_no_strings(self, tmp_path):
        assert consent_text._load(tmp_path / "xx.json") == {}
        broken = tmp_path / "broken.json"
        for content in (b"{", b"\xff\xfe\xfa"):
            broken.write_bytes(content)
            assert consent_text._load(broken) == {}

    def test_a_file_is_read_as_utf8(self, tmp_path):
        path = tmp_path / "xx.json"
        path.write_bytes('{"allow": "\u00e9\u4e2d"}'.encode())
        assert consent_text._load(path) == {"allow": "\u00e9\u4e2d"}


class TestTheLanguageFiles:
    def test_every_supported_language_has_one(self):
        assert {path.stem for path in FILES} == {
            *("en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar")
        }

    def test_the_supported_languages(self):
        assert LOCALES == ("en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar")

    @pytest.mark.parametrize("path", FILES, ids=lambda path: path.stem)
    def test_it_keeps_up_with_english(self, path):
        strings = json.loads(path.read_bytes())
        assert set(strings) == set(ENGLISH)
        for key, value in strings.items():
            assert isinstance(value, str) and value.strip(), key
            assert sorted(PLACEHOLDER.findall(value)) == sorted(
                PLACEHOLDER.findall(ENGLISH[key])
            ), key
            # Anything else in braces is a placeholder nothing fills in.
            assert not re.search(r"[{}]", PLACEHOLDER.sub("", value)), key

    @pytest.mark.parametrize("path", FILES, ids=lambda path: path.stem)
    def test_it_is_what_the_server_loaded(self, path):
        assert consent_text._STRINGS[path.stem] == json.loads(path.read_bytes())
