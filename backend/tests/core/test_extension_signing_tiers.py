"""The publisher and community signing tiers (no DB).

``EXTENSION_LOCAL_PUBLIC_KEYS`` also takes named ``<publisher>=<key>`` entries,
and ``DEFAULT_COMMUNITY_PUBLIC_KEYS`` is a baked-in map of its own. Every key
names exactly one signer, and neither tier can ever sign a licence.
"""

from __future__ import annotations

import base64
import inspect
import json
import logging
import os
import subprocess
import sys
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from app.config import settings
from app.core import extension_signing
from app.core.extension_signing import (
    NAMED_ON_SERVER,
    PUBLISHER_PATTERN,
    BundleSigner,
    community_public_keys,
    identify_bundle_signer,
    local_public_keys,
    publisher_key_problem,
    publisher_public_keys,
    publisher_trust_sources,
    stored_record_problems,
    trusted_public_keys,
    verify_bundle_signature,
)
from app.core.extension_trust_store import TrustedPublisher
from app.services.extensions.bundle import BundleError, check_origin
from app.services.extensions.license import LicenseError, parse_and_verify
from tests.teax_helpers import make_keypair, trust_publisher_in_app, use_trust_store


def sign(private, payload: bytes) -> str:
    return base64.b64encode(private.sign(payload)).decode()


@pytest.fixture
def env(monkeypatch):
    """A vendor key, no community key, no operator entries; returns a setter."""
    vendor_priv, vendor_pub = make_keypair()
    monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": vendor_pub})
    monkeypatch.setattr(extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
    monkeypatch.setattr(extension_signing, "_reported_local_key_problems", set())
    monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")

    class Env:
        vendor = (vendor_priv, vendor_pub)

        @staticmethod
        def operator(value: str) -> None:
            monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", value)

        @staticmethod
        def community(value: str) -> None:
            monkeypatch.setattr(
                extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {"community-1": value}
            )

    return Env


#: The community library's public key, as shipped. A change to it is a
#: deliberate change of who signs community data packs, so it is pinned here.
SHIPPED_COMMUNITY_KEY = "Bcq+2PkXxH1BFvKm7C5TdSNZ1WwnWxuabn0slA/xZQo="


class TestTheShippedCommunityKey:
    """What the baked-in map holds, read without any monkeypatching."""

    def test_exactly_one_key_named_community_1(self):
        assert extension_signing.DEFAULT_COMMUNITY_PUBLIC_KEYS == {
            "community-1": SHIPPED_COMMUNITY_KEY
        }

    def test_it_is_a_32_byte_ed25519_public_key(self):
        raw = base64.b64decode(SHIPPED_COMMUNITY_KEY, validate=True)
        assert len(raw) == 32
        assert isinstance(Ed25519PublicKey.from_public_bytes(raw), Ed25519PublicKey)

    def test_it_is_a_usable_community_key(self):
        assert community_public_keys() == {"community-1": SHIPPED_COMMUNITY_KEY}

    def test_it_is_no_vendor_key_and_never_trusted_for_licences(self):
        assert SHIPPED_COMMUNITY_KEY not in extension_signing.DEFAULT_VENDOR_PUBLIC_KEYS.values()
        assert SHIPPED_COMMUNITY_KEY not in trusted_public_keys().values()

    @pytest.mark.parametrize("key_id", [None, "community-1", "vendor-1"])
    def test_it_cannot_verify_a_licence(self, key_id):
        """No private half is at hand, so a licence signed by anyone else and
        presented under the community key id is refused, and the trust map a
        licence is checked against never holds the community key."""
        stranger, _ = make_keypair()
        with pytest.raises(LicenseError, match="signature verification failed"):
            parse_and_verify(_licence(stranger, key_id))

    @pytest.mark.parametrize(
        "key", ["vendor-ext", "local-tool", "local-alice--tool", "community-a"]
    )
    def test_what_it_signs_must_be_a_community_pack(self, key):
        with pytest.raises(BundleError):
            check_origin({"key": key}, "community")

    def test_control_a_community_pack_passes_the_origin_check(self):
        check_origin({"key": "community-alice--iso"}, "community")


@pytest.mark.source_scan
class TestCommunityKeysAreACodeConstant:
    def test_ships_the_community_library_key(self):
        source = inspect.getsource(extension_signing)
        assert source.count("DEFAULT_COMMUNITY_PUBLIC_KEYS: dict[str, str] = {") == 1
        assert source.count(f'"community-1": "{SHIPPED_COMMUNITY_KEY}"') == 1

    def test_never_read_from_the_environment(self):
        source = inspect.getsource(extension_signing)
        assert 'COMMUNITY_PUBLIC_KEYS"' not in source
        assert "getenv" not in source and "environ" not in source

    def test_community_keys_are_never_trusted_for_licences(self, env):
        _, pub = make_keypair()
        env.community(pub)
        assert community_public_keys() == {"community-1": pub}
        assert pub not in trusted_public_keys().values()

    def test_a_community_key_that_is_a_vendor_key_is_ignored(self, env):
        env.community(env.vendor[1])
        assert community_public_keys() == {}

    def test_an_unusable_community_key_is_ignored(self, env):
        env.community("not-a-key")
        assert community_public_keys() == {}


class TestPublisherPattern:
    @pytest.mark.parametrize(
        "name",
        ["alice", "a", "a-b", "a1-b2-c3", "x" * 39],
        ids=["word", "one-letter", "hyphenated", "three-parts", "longest"],
    )
    def test_valid(self, name):
        assert PUBLISHER_PATTERN.match(name)

    @pytest.mark.parametrize(
        "name",
        ["", "-a", "a-", "a--b", "Alice", "a_b", "x" * 40, "a.b"],
        ids=[
            "empty",
            "leading-hyphen",
            "trailing-hyphen",
            "double-hyphen",
            "upper-case",
            "underscore",
            "too-long",
            "dot",
        ],
    )
    def test_invalid(self, name):
        assert not PUBLISHER_PATTERN.match(name)


class TestPublisherPublicKeys:
    def test_named_entries_are_publishers_not_unnamed_keys(self, env):
        _, alice = make_keypair()
        _, plain = make_keypair()
        env.operator(f"alice={alice},{plain}")
        assert publisher_public_keys() == {"alice": alice}
        assert local_public_keys() == {"local-1": plain}

    def test_an_unnamed_key_never_parses_as_named(self, env):
        _, key = make_keypair()
        assert key.endswith("=")
        env.operator(key)
        assert publisher_public_keys() == {}
        assert local_public_keys() == {"local-1": key}

    def test_a_name_outside_the_pattern_is_not_a_publisher(self, env, caplog):
        _, key = make_keypair()
        env.operator(f"Bad_Name={key}")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert publisher_public_keys() == {}
            assert local_public_keys() == {}
        assert any("not base64" in r.getMessage() for r in caplog.records)

    def test_bad_key_is_dropped(self, env, caplog):
        env.operator("alice=short")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert publisher_public_keys() == {}
        assert ["not base64" in r.getMessage() for r in caplog.records] == [True]

    def test_publisher_listed_twice_keeps_the_first(self, env, caplog):
        _, first = make_keypair()
        _, second = make_keypair()
        env.operator(f"alice={first} alice={second}")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert publisher_public_keys() == {"alice": first}
        assert ["listed twice" in r.getMessage() for r in caplog.records] == [True]

    @pytest.mark.parametrize(
        "clash",
        ["vendor", "community", "unnamed", "other publisher"],
        ids=["vendor", "community", "unnamed", "other-publisher"],
    )
    def test_a_key_held_by_another_signer_is_dropped(self, env, clash, caplog):
        _, key = make_keypair()
        entries = [f"alice={key}"]
        expected_message = {
            "vendor": "vendor key",
            "community": "community key",
            "unnamed": "unnamed key",
            "other publisher": "another publisher",
        }[clash]
        if clash == "vendor":
            entries = [f"alice={env.vendor[1]}"]
        elif clash == "community":
            env.community(key)
        elif clash == "unnamed":
            entries.insert(0, key)
        else:
            entries.insert(0, f"bob={key}")
        env.operator(",".join(entries))
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            keys = publisher_public_keys()
        assert "alice" not in keys
        assert any(expected_message in r.getMessage() for r in caplog.records)

    def test_an_unnamed_community_key_is_dropped(self, env, caplog):
        _, key = make_keypair()
        env.community(key)
        env.operator(key)
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert local_public_keys() == {}
        assert ["community key" in r.getMessage() for r in caplog.records] == [True]


class TestIdentifyBundleSigner:
    PAYLOAD = b'{"key": "x"}'

    def test_each_tier_names_its_signer(self, env):
        community_priv, community_pub = make_keypair()
        local_priv, local_pub = make_keypair()
        alice_priv, alice_pub = make_keypair()
        bob_priv, bob_pub = make_keypair()
        stranger, _ = make_keypair()
        env.community(community_pub)
        env.operator(f"{local_pub},alice={alice_pub},bob={bob_pub}")
        p = self.PAYLOAD
        assert identify_bundle_signer(p, sign(env.vendor[0], p)) == BundleSigner("vendor")
        assert identify_bundle_signer(p, sign(community_priv, p)) == BundleSigner("community")
        assert identify_bundle_signer(p, sign(local_priv, p)) == BundleSigner("local")
        assert identify_bundle_signer(p, sign(alice_priv, p)) == BundleSigner("publisher", "alice")
        assert identify_bundle_signer(p, sign(bob_priv, p)) == BundleSigner("publisher", "bob")
        assert identify_bundle_signer(p, sign(stranger, p)) is None
        assert identify_bundle_signer(b"tampered", sign(alice_priv, p)) is None
        # The tier-only view stays backward compatible.
        assert verify_bundle_signature(p, sign(alice_priv, p)) == "publisher"
        assert verify_bundle_signature(p, sign(community_priv, p)) == "community"

    def test_no_community_key_means_no_community_signer(self, env):
        priv, _ = make_keypair()
        assert identify_bundle_signer(self.PAYLOAD, sign(priv, self.PAYLOAD)) is None


def _licence(private, key_id: str | None) -> str:
    payload = json.dumps(
        {
            "licensee": "ACME",
            "issued_at": "2026-07-01T00:00:00Z",
            "entitlements": [{"extension_key": "community-a--b", "expires_at": None}],
        }
    ).encode()
    envelope = {
        "schema": "turboea-license/1",
        "payload": base64.b64encode(payload).decode(),
        "signature": sign(private, payload),
    }
    if key_id:
        envelope["key_id"] = key_id
    return json.dumps(envelope)


class TestNeitherTierCanSignALicence:
    @pytest.mark.parametrize("key_id", [None, "community-1", "vendor-1"])
    def test_community_key(self, env, key_id):
        priv, pub = make_keypair()
        env.community(pub)
        with pytest.raises(LicenseError, match="signature verification failed"):
            parse_and_verify(_licence(priv, key_id))

    @pytest.mark.parametrize("key_id", [None, "alice", "vendor-1"])
    def test_publisher_key(self, env, key_id):
        priv, pub = make_keypair()
        env.operator(f"alice={pub}")
        with pytest.raises(LicenseError, match="signature verification failed"):
            parse_and_verify(_licence(priv, key_id))

    def test_control_the_vendor_key_does(self, env):
        assert parse_and_verify(_licence(env.vendor[0], "vendor-1")).licensee == "ACME"


BACKEND = Path(__file__).resolve().parents[2]
SIGNING_LOG = "app.core.extension_signing"


class TestPublishersTrustedInTheApp:
    """The sealed in-app list is a second source of publisher keys, held to the
    same rules as a named server entry."""

    PAYLOAD = b'{"key": "x"}'

    @pytest.fixture(autouse=True)
    def _store(self, env, monkeypatch, tmp_path):
        use_trust_store(monkeypatch, tmp_path)
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", True)

    @pytest.mark.parametrize(
        ("value", "expected"),
        [(None, True), ("true", True), ("YES", True), ("1", True), ("false", False), ("", False)],
        ids=["unset", "true", "upper-case-yes", "one", "false", "empty"],
    )
    def test_the_setting_is_on_unless_switched_off(self, value, expected):
        """Read in a fresh interpreter: ``Settings`` reads the environment on import."""
        name = "EXTENSION_IN_APP_PUBLISHER_TRUST"
        environ = {k: v for k, v in os.environ.items() if k != name}
        if value is not None:
            environ[name] = value
        code = f"from app.config import settings; print(settings.{name})"
        out = subprocess.run(
            [sys.executable, "-c", code],
            env=environ,
            cwd=BACKEND,
            capture_output=True,
            text=True,
            check=True,
        )
        assert out.stdout.strip() == str(expected)

    def test_both_sources_are_merged(self, env):
        _, alice = make_keypair()
        _, bob = make_keypair()
        env.operator(f"alice={alice}")
        trust_publisher_in_app("bob", bob)
        assert publisher_public_keys() == {"alice": alice, "bob": bob}
        assert publisher_trust_sources() == {"alice": "server", "bob": "app"}

    def test_it_verifies_its_own_publishers_bundles_only(self):
        priv, pub = make_keypair()
        trust_publisher_in_app("bob", pub)
        signer = identify_bundle_signer(self.PAYLOAD, sign(priv, self.PAYLOAD))
        assert signer == BundleSigner("publisher", "bob")
        check_origin({"key": "local-bob--jira"}, signer.tier, signer.publisher)
        for key in ("local-alice--jira", "local-tool", "community-bob--jira", "store-ext"):
            with pytest.raises(BundleError):
                check_origin({"key": key}, signer.tier, signer.publisher)

    def test_the_server_entry_wins_without_a_warning(self, env, caplog):
        _, server = make_keypair()
        app_priv, app = make_keypair()
        env.operator(f"bob={server}")
        trust_publisher_in_app("bob", app)
        with caplog.at_level(logging.WARNING, logger=SIGNING_LOG):
            assert publisher_public_keys() == {"bob": server}
            assert publisher_trust_sources() == {"bob": "server"}
        assert caplog.records == []
        assert identify_bundle_signer(self.PAYLOAD, sign(app_priv, self.PAYLOAD)) is None

    @pytest.mark.parametrize("clash", ["vendor", "community", "unnamed", "server", "app"])
    def test_a_key_held_by_another_signer_is_dropped(self, env, clash, caplog):
        _, key = make_keypair()
        why = {
            "vendor": "it is a vendor key",
            "community": "it is a community key",
            "unnamed": "it is also listed as an unnamed key",
            "server": "another publisher already uses this key",
            "app": "another publisher already uses this key",
        }[clash]
        expected = {}
        if clash == "vendor":
            key = env.vendor[1]
        elif clash == "community":
            env.community(key)
        elif clash == "unnamed":
            env.operator(key)
        elif clash == "server":
            env.operator(f"alice={key}")
            expected = {"alice": "server"}
        else:
            trust_publisher_in_app("alice", key)
            expected = {"alice": "app"}
        trust_publisher_in_app("bob", key)
        # A dropped record does not stop the ones after it.
        trust_publisher_in_app("carol", make_keypair()[1])
        with caplog.at_level(logging.WARNING, logger=SIGNING_LOG):
            assert publisher_trust_sources() == {**expected, "carol": "app"}
            publisher_trust_sources()
        assert [r.getMessage() for r in caplog.records] == [
            f"Ignoring the key trusted in the app for publisher 'bob' ({why})"
        ]

    def test_each_unusable_record_is_logged_once(self, env, caplog):
        """One warning per publisher and key: a second bad record, or another
        bad key for the same publisher, is a problem of its own."""
        _, unnamed = make_keypair()
        env.operator(unnamed)
        bob = "Ignoring the key trusted in the app for publisher 'bob' "
        dan = "Ignoring the key trusted in the app for publisher 'dan' "
        trust_publisher_in_app("bob", env.vendor[1])
        trust_publisher_in_app("dan", env.vendor[1])
        with caplog.at_level(logging.WARNING, logger=SIGNING_LOG):
            for _ in range(2):
                assert publisher_trust_sources() == {}
            assert caplog.messages == [bob + "(it is a vendor key)", dan + "(it is a vendor key)"]

            caplog.clear()
            trust_publisher_in_app("bob", unnamed)
            for _ in range(2):
                assert publisher_trust_sources() == {}
        assert caplog.messages == [bob + "(it is also listed as an unnamed key)"]

    @pytest.mark.parametrize("value", ["not-a-key", None], ids=["no-key", "a-vendor-key"])
    def test_an_unusable_server_entry_still_wins(self, env, caplog, value):
        """The server names the publisher: a key trusted in the app must not
        stand in for one the operator mistyped or replaced."""
        env.operator(f"bob={value or env.vendor[1]}")
        trust_publisher_in_app("bob", make_keypair()[1])
        with caplog.at_level(logging.WARNING, logger=SIGNING_LOG):
            assert publisher_trust_sources() == {}
        (record,) = caplog.records
        assert record.getMessage().startswith("Ignoring an EXTENSION_LOCAL_PUBLIC_KEYS entry (")

    @pytest.mark.parametrize("switched_on", [True, False])
    def test_stored_record_problems(self, env, monkeypatch, switched_on):
        """The same rule for the records of a list, with the setting on or off."""
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", switched_on)
        keys = {name: make_keypair()[1] for name in ("unnamed", "alice", "community", "fine")}
        env.operator(f"{keys['unnamed']},alice={keys['alice']},zed=nonsense")
        env.community(keys["community"])
        records = {
            "alice": keys["fine"],  # named on the server; its own key claims nothing
            "zed": keys["fine"],
            "a1": env.vendor[1],
            "a2": keys["community"],
            "a3": keys["unnamed"],
            "a4": keys["alice"],
            "a5": keys["fine"],
            "a6": keys["fine"],
        }
        assert stored_record_problems(
            {name: TrustedPublisher(key, None, None) for name, key in records.items()}
        ) == {
            "alice": NAMED_ON_SERVER,
            "zed": NAMED_ON_SERVER,
            "a1": "it is a vendor key",
            "a2": "it is a community key",
            "a3": "it is also listed as an unnamed key",
            "a4": "another publisher already uses this key",
            "a6": "another publisher already uses this key",
        }

    def test_switched_off_the_records_are_ignored_and_kept(self, monkeypatch):
        priv, pub = make_keypair()
        trust_publisher_in_app("bob", pub)
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", False)
        assert publisher_public_keys() == {}
        assert publisher_trust_sources() == {}
        assert identify_bundle_signer(self.PAYLOAD, sign(priv, self.PAYLOAD)) is None
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", True)
        assert publisher_public_keys() == {"bob": pub}

    def test_never_an_unnamed_or_licence_key(self):
        priv, pub = make_keypair()
        trust_publisher_in_app("bob", pub)
        assert pub not in trusted_public_keys().values()
        assert local_public_keys() == {}
        for key_id in (None, "bob", "vendor-1"):
            with pytest.raises(LicenseError, match="signature verification failed"):
                parse_and_verify(_licence(priv, key_id))

    def test_publisher_key_problem(self, env):
        _, unnamed = make_keypair()
        _, alice = make_keypair()
        _, bob = make_keypair()
        _, community = make_keypair()
        env.operator(f"{unnamed},alice={alice}")
        env.community(community)
        trust_publisher_in_app("bob", bob)
        assert publisher_key_problem(env.vendor[1]) == "it is a vendor key"
        assert publisher_key_problem(community) == "it is a community key"
        assert publisher_key_problem(unnamed) == "it is also listed as an unnamed key"
        assert publisher_key_problem(alice) == "another publisher already uses this key"
        assert publisher_key_problem(bob) == "another publisher already uses this key"
        assert publisher_key_problem("short") == "not base64 of a 32-byte Ed25519 public key"
        assert publisher_key_problem(make_keypair()[1]) is None
