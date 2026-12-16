"""The operator and community key parsers, pinned to exact values.

``test_extension_signing.py`` and ``test_extension_signing_tiers.py`` prove
which keys verify what. These pin what the parsers log for each dropped entry
(the exact line, naming the entry), that a dropped entry never stops the
entries after it, and that "strict base64" is strict — the values the mutation
run showed no test compared.
"""

from __future__ import annotations

import base64
import logging

import pytest

from app.config import settings
from app.core import extension_signing
from tests.teax_helpers import make_keypair

LOGGER = "app.core.extension_signing"


def _line(why: str, entry: str) -> str:
    return f"Ignoring an EXTENSION_LOCAL_PUBLIC_KEYS entry ({why}): {entry[:12]}…"


@pytest.fixture
def keys(monkeypatch):
    """One vendor key, one community key, no operator entries, a fresh log-once set."""
    _, vendor = make_keypair()
    _, community = make_keypair()
    monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": vendor})
    monkeypatch.setattr(
        extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {"community-1": community}
    )
    monkeypatch.setattr(extension_signing, "_reported_local_key_problems", set())
    monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")

    def operator(*entries: str) -> None:
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", " ".join(entries))

    return vendor, community, operator


def _warnings(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.name == LOGGER]


class TestReportOnce:
    def test_the_line_names_the_reason_and_the_start_of_the_entry(self, keys, caplog):
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            extension_signing._report_local_key_problem("0123456789abcdefXYZ", "a reason")
            extension_signing._report_local_key_problem("0123456789abcdefXYZ", "a reason")
        assert _warnings(caplog) == [_line("a reason", "0123456789abcdefXYZ")]
        assert _warnings(caplog) == [
            "Ignoring an EXTENSION_LOCAL_PUBLIC_KEYS entry (a reason): 0123456789ab…"
        ]

    def test_no_setting_logs_nothing(self, keys, caplog):
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            assert extension_signing.local_public_keys() == {}
            assert extension_signing.publisher_public_keys() == {}
        assert _warnings(caplog) == []
        assert extension_signing._operator_entries() == []


class TestStrictBase64:
    def test_a_key_with_a_character_outside_the_alphabet_is_refused(self):
        _, public = make_keypair()
        assert extension_signing._raw_public_key(public) == base64.b64decode(public)
        # A lenient decoder discards the stray characters and finds 32 bytes.
        assert len(base64.b64decode("!" + public + "!")) == 32
        assert extension_signing._raw_public_key("!" + public + "!") is None


class TestCommunityKeys:
    def test_a_bad_value_or_a_vendor_key_is_left_out_and_the_rest_kept(self, keys, monkeypatch):
        vendor, community, _ = keys
        _, second = make_keypair()
        monkeypatch.setattr(
            extension_signing,
            "DEFAULT_COMMUNITY_PUBLIC_KEYS",
            {
                "community-bad": "not-a-key",
                "community-vendor": vendor,
                "community-1": community,
                "community-2": second,
            },
        )
        assert extension_signing.community_public_keys() == {
            "community-1": community,
            "community-2": second,
        }


class TestUnnamedKeys:
    def test_each_dropped_entry_is_named_and_the_later_ones_kept(self, keys, caplog):
        vendor, community, operator = keys
        _, first = make_keypair()
        _, last = make_keypair()
        operator("not-a-key", vendor, first, community, first, last)
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            accepted = extension_signing.local_public_keys()
        assert accepted == {"local-1": first, "local-2": last}
        assert _warnings(caplog) == [
            _line("not base64 of a 32-byte Ed25519 public key", "not-a-key"),
            _line("it is a vendor key", vendor),
            _line("it is a community key", community),
        ]

    def test_a_community_key_does_not_stop_the_next_entry(self, keys):
        _, community, operator = keys
        _, mine = make_keypair()
        operator(community, mine)
        assert extension_signing.local_public_keys() == {"local-1": mine}


class TestNamedKeys:
    def test_each_dropped_entry_is_named_and_the_later_ones_kept(self, keys, caplog):
        vendor, community, operator = keys
        _, unnamed = make_keypair()
        _, alice = make_keypair()
        _, alice_again = make_keypair()
        _, frank = make_keypair()
        entries = [
            unnamed,
            "alice=not-a-key",
            f"alice={alice}",
            f"alice={alice_again}",
            f"bob={vendor}",
            f"carol={community}",
            f"dave={unnamed}",
            f"erin={alice}",
            f"frank={frank}",
        ]
        operator(*entries)
        with caplog.at_level(logging.WARNING, logger=LOGGER):
            named = extension_signing.publisher_public_keys()
        assert named == {"alice": alice, "frank": frank}
        assert _warnings(caplog) == [
            _line("not base64 of a 32-byte Ed25519 public key", "alice=not-a-key"),
            _line("publisher 'alice' is listed twice", f"alice={alice_again}"),
            _line("it is a vendor key", f"bob={vendor}"),
            _line("it is a community key", f"carol={community}"),
            _line("it is also listed as an unnamed key", f"dave={unnamed}"),
            _line("another publisher already uses this key", f"erin={alice}"),
        ]

    @pytest.mark.parametrize(
        "dropped",
        ["bad", "twice", "vendor", "community", "unnamed", "reused"],
        ids=["bad", "twice", "vendor", "community", "unnamed", "reused"],
    )
    def test_one_dropped_entry_never_stops_the_next(self, keys, dropped):
        vendor, community, operator = keys
        _, unnamed = make_keypair()
        _, alice = make_keypair()
        _, zed = make_keypair()
        first = {
            "bad": ["alice=not-a-key"],
            "twice": [f"alice={alice}", f"alice={unnamed}"],
            "vendor": [f"bob={vendor}"],
            "community": [f"bob={community}"],
            "unnamed": [unnamed, f"bob={unnamed}"],
            "reused": [f"alice={alice}", f"bob={alice}"],
        }[dropped]
        operator(*first, f"zed={zed}")
        assert extension_signing.publisher_public_keys()["zed"] == zed
