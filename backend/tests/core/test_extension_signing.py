"""Unit tests for Extension Store signature primitives (no DB)."""

from __future__ import annotations

import base64
import json
import logging

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.config import settings
from app.core import extension_signing
from app.core.extension_signing import (
    local_public_keys,
    trusted_public_keys,
    vendor_public_key,
    verify_bundle_signature,
    verify_bytes,
    verify_with_trusted,
)
from app.services.extensions.license import LicenseError, parse_and_verify


def make_keypair() -> tuple[Ed25519PrivateKey, str]:
    private = Ed25519PrivateKey.generate()
    public_b64 = base64.b64encode(
        private.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
    ).decode()
    return private, public_b64


def sign(private: Ed25519PrivateKey, payload: bytes) -> str:
    return base64.b64encode(private.sign(payload)).decode()


class TestVerifyBytes:
    def test_valid_signature_verifies(self):
        private, public_b64 = make_keypair()
        payload = b'{"key": "sample-ext", "version": "1.0.0"}'
        assert verify_bytes(payload, sign(private, payload), public_b64) is True

    def test_tampered_payload_rejected(self):
        private, public_b64 = make_keypair()
        payload = b'{"key": "sample-ext"}'
        signature = sign(private, payload)
        assert verify_bytes(b'{"key": "evil-ext"}', signature, public_b64) is False

    def test_wrong_key_rejected(self):
        private, _ = make_keypair()
        _, other_public_b64 = make_keypair()
        payload = b"payload"
        assert verify_bytes(payload, sign(private, payload), other_public_b64) is False

    def test_garbage_inputs_fail_closed(self):
        _, public_b64 = make_keypair()
        assert verify_bytes(b"payload", "not-base64!!!", public_b64) is False
        assert verify_bytes(b"payload", "", public_b64) is False
        assert verify_bytes(b"payload", base64.b64encode(b"short").decode(), public_b64) is False
        assert verify_bytes(b"payload", "AAAA", "definitely-not-a-key") is False

    def test_empty_public_key_fails_closed(self):
        private, _ = make_keypair()
        payload = b"payload"
        assert verify_bytes(payload, sign(private, payload), "") is False


class TestVendorPublicKey:
    """Trust is the baked-in ``DEFAULT_VENDOR_PUBLIC_KEYS`` map."""

    def test_trust_is_the_baked_map(self, monkeypatch):
        _, baked = make_keypair()
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": baked})
        assert trusted_public_keys() == {"vendor-1": baked}
        assert vendor_public_key() == baked

    def test_environment_does_not_change_trust(self, monkeypatch):
        """Neither ENVIRONMENT nor the operator's local keys reach the vendor map.

        ``trusted_public_keys()`` is what licence verification reads, so a key
        an operator registers for self-built bundles must never appear in it.
        """
        _, baked = make_keypair()
        _, local = make_keypair()
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": baked})
        for env in ("development", "production", "staging"):
            for local_keys in ("", local, f"{local},{local}"):
                monkeypatch.setattr(settings, "ENVIRONMENT", env)
                monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", local_keys)
                assert trusted_public_keys() == {"vendor-1": baked}
                assert vendor_public_key() == baked
        # The local key is live in its own tier all along — it is only absent here.
        assert local_public_keys() == {"local-1": local}

    def test_empty_baked_map_trusts_nothing(self, monkeypatch):
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {})
        assert trusted_public_keys() == {}
        assert vendor_public_key() == ""


class TestVerifyWithTrusted:
    def test_selects_key_by_key_id(self):
        vendor_priv, vendor_pub = make_keypair()
        store_priv, store_pub = make_keypair()
        trusted = {"vendor-1": vendor_pub, "store-1": store_pub}
        payload = b"license payload"
        assert verify_with_trusted(payload, sign(store_priv, payload), "store-1", trusted)
        assert verify_with_trusted(payload, sign(vendor_priv, payload), "vendor-1", trusted)

    def test_try_all_fallback_for_unknown_or_missing_key_id(self):
        store_priv, store_pub = make_keypair()
        _, vendor_pub = make_keypair()
        trusted = {"vendor-1": vendor_pub, "store-1": store_pub}
        payload = b"payload"
        signature = sign(store_priv, payload)
        # No key_id (legacy envelope) and a wrong key_id both still verify.
        assert verify_with_trusted(payload, signature, None, trusted)
        assert verify_with_trusted(payload, signature, "rotated-away", trusted)

    def test_untrusted_signer_rejected(self):
        attacker_priv, _ = make_keypair()
        _, vendor_pub = make_keypair()
        payload = b"payload"
        assert not verify_with_trusted(
            payload, sign(attacker_priv, payload), "vendor-1", {"vendor-1": vendor_pub}
        )

    def test_empty_trusted_set_fails_closed(self):
        priv, _ = make_keypair()
        assert not verify_with_trusted(b"p", sign(priv, b"p"), "vendor-1", {})


class TestArtifactRoleSeparation:
    """The license-signing key (store-1) must never validate a bundle."""

    def test_store_key_cannot_sign_bundles(self):
        store_priv, store_pub = make_keypair()
        vendor_priv, vendor_pub = make_keypair()
        trusted = {"vendor-1": vendor_pub, "store-1": store_pub}
        payload = b"malicious bundle manifest"
        sig = sign(store_priv, payload)
        # As a license, the store key is accepted...
        assert verify_with_trusted(payload, sig, "store-1", trusted, artifact="license")
        # ...but a bundle signed with it is refused even though the key is trusted.
        assert not verify_with_trusted(payload, sig, "store-1", trusted, artifact="bundle")
        # try-all fallback (no key_id) must not sneak the store key past either.
        assert not verify_with_trusted(payload, sig, None, trusted, artifact="bundle")
        # The vendor key still signs bundles.
        vsig = sign(vendor_priv, payload)
        assert verify_with_trusted(payload, vsig, "vendor-1", trusted, artifact="bundle")

    def test_unknown_key_id_is_permissive(self):
        """Custom / dev key sets (no role entry) may sign any artifact."""
        priv, pub = make_keypair()
        payload = b"payload"
        sig = sign(priv, payload)
        assert verify_with_trusted(payload, sig, "test", {"test": pub}, artifact="bundle")
        assert verify_with_trusted(payload, sig, "test", {"test": pub}, artifact="license")


class TestLocalPublicKeys:
    """``EXTENSION_LOCAL_PUBLIC_KEYS`` parsing: what is kept, what is dropped."""

    @pytest.fixture(autouse=True)
    def _fresh(self, monkeypatch):
        _, self.vendor = make_keypair()
        monkeypatch.setattr(
            extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": self.vendor}
        )
        monkeypatch.setattr(extension_signing, "_reported_local_key_problems", set())
        self.monkeypatch = monkeypatch

    def _set(self, value: str) -> None:
        self.monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", value)

    def test_empty_setting_has_no_keys(self):
        for value in ("", "  ", ",, ,"):
            self._set(value)
            assert local_public_keys() == {}

    def test_single_valid_key(self):
        _, key = make_keypair()
        self._set(key)
        assert local_public_keys() == {"local-1": key}

    def test_comma_and_whitespace_separation_with_positional_ids(self):
        keys = [make_keypair()[1] for _ in range(4)]
        self._set(f" {keys[0]},{keys[1]}\n{keys[2]} ,\t {keys[3]} ")
        assert local_public_keys() == {
            "local-1": keys[0],
            "local-2": keys[1],
            "local-3": keys[2],
            "local-4": keys[3],
        }

    def test_malformed_entries_are_dropped_and_ids_stay_dense(self, caplog):
        _, good = make_keypair()
        short = base64.b64encode(b"x" * 31).decode()
        long = base64.b64encode(b"x" * 33).decode()
        self._set(f"not-base64!!!,{short},{long},{good}")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert local_public_keys() == {"local-1": good}
        assert len(caplog.records) == 3
        assert all("not base64 of a 32-byte" in r.getMessage() for r in caplog.records)

    def test_a_vendor_key_is_refused(self, caplog):
        _, good = make_keypair()
        self._set(f"{self.vendor},{good}")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            assert local_public_keys() == {"local-1": good}
        assert ["it is a vendor key" in r.getMessage() for r in caplog.records] == [True]

    def test_a_vendor_key_spelled_differently_is_still_refused(self):
        """Compared as key bytes, not as text: base64 has several spellings of one key.

        The last character before the padding carries two unused bits, so
        flipping them changes the text and not the 32 decoded bytes.
        """
        alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
        last = alphabet.index(self.vendor[42])
        respelled = self.vendor[:42] + alphabet[last ^ 1] + self.vendor[43:]
        assert respelled != self.vendor
        assert base64.b64decode(respelled) == base64.b64decode(self.vendor)
        self._set(respelled)
        assert local_public_keys() == {}

    def test_a_repeated_key_is_kept_once(self):
        _, key = make_keypair()
        _, other = make_keypair()
        self._set(f"{key},{key},{other}")
        assert local_public_keys() == {"local-1": key, "local-2": other}

    def test_a_bad_entry_is_logged_once_not_on_every_call(self, caplog):
        self._set("garbage")
        with caplog.at_level(logging.WARNING, logger="app.core.extension_signing"):
            for _ in range(3):
                assert local_public_keys() == {}
        assert len(caplog.records) == 1

    def test_setting_is_read_on_every_call(self):
        _, key = make_keypair()
        self._set(key)
        assert local_public_keys() == {"local-1": key}
        self._set("")
        assert local_public_keys() == {}


class TestVerifyBundleSignature:
    """Which tier signed a bundle manifest — vendor first, then local, else None."""

    def test_vendor_local_and_none(self, monkeypatch):
        vendor_priv, vendor_pub = make_keypair()
        local_priv, local_pub = make_keypair()
        stranger_priv, _ = make_keypair()
        monkeypatch.setattr(
            extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": vendor_pub}
        )
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", local_pub)
        payload = b'{"key": "x"}'
        assert verify_bundle_signature(payload, sign(vendor_priv, payload)) == "vendor"
        assert verify_bundle_signature(payload, sign(local_priv, payload)) == "local"
        assert verify_bundle_signature(payload, sign(stranger_priv, payload)) is None
        assert verify_bundle_signature(payload, "not a signature") is None
        # Tampered bytes fail for both tiers.
        assert verify_bundle_signature(b"other", sign(local_priv, payload)) is None
        assert verify_bundle_signature(b"other", sign(vendor_priv, payload)) is None

    def test_second_local_key_also_verifies(self, monkeypatch):
        _, first = make_keypair()
        second_priv, second = make_keypair()
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", f"{first},{second}")
        payload = b"manifest"
        assert verify_bundle_signature(payload, sign(second_priv, payload)) == "local"

    def test_local_key_unregistered_is_refused(self, monkeypatch):
        local_priv, _ = make_keypair()
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        payload = b"manifest"
        assert verify_bundle_signature(payload, sign(local_priv, payload)) is None

    def test_license_only_vendor_key_is_neither_tier(self, monkeypatch):
        """store-1 cannot sign bundles, and an operator cannot re-list it as local."""
        store_priv, store_pub = make_keypair()
        _, vendor_pub = make_keypair()
        monkeypatch.setattr(
            extension_signing,
            "DEFAULT_VENDOR_PUBLIC_KEYS",
            {"vendor-1": vendor_pub, "store-1": store_pub},
        )
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", store_pub)
        payload = b"manifest"
        assert verify_bundle_signature(payload, sign(store_priv, payload)) is None

    def test_no_keys_at_all_fails_closed(self, monkeypatch):
        priv, _ = make_keypair()
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {})
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        assert verify_bundle_signature(b"p", sign(priv, b"p")) is None


def _license_text(private: Ed25519PrivateKey, key_id: str | None) -> str:
    payload = json.dumps(
        {
            "licensee": "ACME",
            "issued_at": "2026-07-01T00:00:00Z",
            "entitlements": [{"extension_key": "local-hello", "expires_at": None}],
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


class TestLocalKeyCannotSignLicences:
    @pytest.mark.parametrize("key_id", [None, "local-1", "vendor-1", "test"])
    def test_licence_signed_with_a_local_key_is_refused(self, monkeypatch, key_id):
        _, vendor_pub = make_keypair()
        local_priv, local_pub = make_keypair()
        monkeypatch.setattr(
            extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": vendor_pub}
        )
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", local_pub)
        with pytest.raises(LicenseError, match="signature verification failed"):
            parse_and_verify(_license_text(local_priv, key_id))

    def test_same_licence_verifies_once_its_key_is_a_vendor_key(self, monkeypatch):
        """Control: the refusal above is about the tier, not a malformed licence."""
        priv, pub = make_keypair()
        monkeypatch.setattr(extension_signing, "DEFAULT_VENDOR_PUBLIC_KEYS", {"vendor-1": pub})
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        assert parse_and_verify(_license_text(priv, "vendor-1")).licensee == "ACME"
