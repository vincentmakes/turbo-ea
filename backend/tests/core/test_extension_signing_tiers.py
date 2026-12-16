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

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from app.config import settings
from app.core import extension_signing
from app.core.extension_signing import (
    PUBLISHER_PATTERN,
    BundleSigner,
    community_public_keys,
    identify_bundle_signer,
    local_public_keys,
    publisher_public_keys,
    trusted_public_keys,
    verify_bundle_signature,
)
from app.services.extensions.bundle import BundleError, check_origin
from app.services.extensions.license import LicenseError, parse_and_verify
from tests.teax_helpers import make_keypair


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
