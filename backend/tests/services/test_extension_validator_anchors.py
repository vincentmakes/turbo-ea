"""Every extension validator refuses a trailing newline.

``re.match`` with a pattern ending in ``$`` accepts ``"value\\n"``: ``$`` also
matches just before a final newline. A key that carried one dodged the exact
revocation match and every other comparison by equality. Each pattern that
validates a key, name, publisher, version, hash or date ends in ``\\Z``; this
feeds each validator a valid value and the same value plus ``"\\n"``. No
database.
"""

from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import pytest

from app.core import extension_signing
from app.services.extensions import agent_tools, bundle
from app.services.extensions import community_catalog as cat

TEAX_PATH = Path(__file__).resolve().parents[3] / "scripts" / "extension-tools" / "teax.py"


@pytest.fixture(scope="module")
def teax():
    spec = importlib.util.spec_from_file_location("teax_cli_anchors", TEAX_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PATTERNS = [
    (lambda: bundle.KEY_PATTERN, "community-alice--iso"),
    (lambda: bundle.EXTENSION_NAME_PATTERN, "iso-controls"),
    (lambda: bundle.COMMUNITY_CONTENT_PATH, "content/pack.json"),
    (lambda: bundle._NOTIFICATION_TYPE_NAME, "digest_ready"),
    (lambda: bundle.COMMUNITY_FIELD_KEY, "comm_owner"),
    (lambda: bundle._COMMUNITY_VERSION, "1.0.0"),
    (lambda: bundle._COMMUNITY_KEY_ID, "community-1"),
    (lambda: bundle._LOCALE, "de"),
    (lambda: bundle._OPTION_KEY, "high"),
    (lambda: bundle._COLOR, "#aabbcc"),
    (lambda: bundle._SDK_VERSION, "1.23"),
    (lambda: extension_signing.PUBLISHER_PATTERN, "alice"),
    (lambda: cat._STAMP, "2026-12-01T10:00:00Z"),
    (lambda: cat._SHA256, "0" * 64),
    (lambda: agent_tools.NAME_PATTERN, "list_controls"),
]


@pytest.mark.parametrize(
    ("pattern", "valid"),
    PATTERNS,
    ids=[
        "key",
        "extension-name",
        "community-content-path",
        "notification-type",
        "community-field-key",
        "community-version",
        "community-key-id",
        "locale",
        "option-key",
        "color",
        "sdk-version",
        "publisher",
        "catalogue-stamp",
        "sha256",
        "agent-tool-name",
    ],
)
def test_core_patterns(pattern, valid):
    compiled: re.Pattern[str] = pattern()
    assert compiled.match(valid)
    assert not compiled.match(valid + "\n")


def test_agent_tool_file_extension_check():
    assert agent_tools._FILE_EXTENSION.search("/export.csv")
    assert not agent_tools._FILE_EXTENSION.search("/export.csv\n")


@pytest.mark.parametrize(
    ("check", "valid"),
    [
        (lambda v: bundle.split_scoped_key(v, "community-"), "community-alice--iso"),
        (lambda v: bundle.split_scoped_key(v, "local-"), "local-alice--iso"),
        (cat.is_version, "1.2.0"),
        (cat._is_stamp, "2026-12-01T10:00:00Z"),
    ],
    ids=["community-key", "local-key", "version", "stamp"],
)
def test_core_checks(check, valid):
    assert check(valid)
    assert not check(valid + "\n")


def test_a_catalogue_entry_with_a_newline_in_its_version_is_dropped():
    from tests.services.test_community_catalog import data_entry

    assert cat.parse_entry(data_entry()) is not None
    assert cat.parse_entry(data_entry(version="1.2.0\n")) is None
    assert cat.parse_entry(data_entry(key="community-alice--iso\n")) is None


def test_a_newline_key_never_verifies(tmp_path, monkeypatch):
    """The reviewer's proof: ``community-a--b\\n`` was accepted as a key."""
    from tests.teax_helpers import build_teax, make_keypair, trust_community_key

    private, public_key = make_keypair()
    trust_community_key(monkeypatch, public_key)
    path = tmp_path / "x.teax"
    path.write_bytes(
        build_teax(private, key="community-a--b\n", files={"content/p.json": b'{"Cards": []}'})
    )
    with pytest.raises(bundle.BundleError):
        bundle.read_bundle(path, core_version="9.0.0")


@pytest.mark.parametrize(
    ("name", "valid"),
    [
        ("KEY_PATTERN", "community-alice--iso"),
        ("EXTENSION_NAME_PATTERN", "iso-controls"),
        ("COMMUNITY_CONTENT_PATH", "content/pack.json"),
        ("_NOTIFICATION_TYPE_NAME", "digest_ready"),
        ("PUBLISHER_PATTERN", "alice"),
        ("COMMUNITY_FIELD_KEY", "comm_owner"),
        ("_COMMUNITY_VERSION", "1.0.0"),
    ],
    ids=[
        "key-pattern",
        "extension-name",
        "community-content-path",
        "notification-type",
        "publisher",
        "community-field-key",
        "community-version",
    ],
)
def test_teax_patterns(teax, name, valid):
    compiled = getattr(teax, name)
    assert compiled.match(valid)
    assert not compiled.match(valid + "\n")


def test_teax_split_scoped_key(teax):
    assert teax.split_scoped_key("community-alice--iso", "community-")
    assert teax.split_scoped_key("community-alice--iso\n", "community-") is None
