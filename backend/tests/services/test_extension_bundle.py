"""Unit tests for signed ``.teax`` bundle verification + extraction (no DB)."""

from __future__ import annotations

import io
import json

import pytest

from app.services.extensions.bundle import (
    LOCAL_KEY_PREFIX,
    BundleError,
    check_origin,
    is_local_key,
    read_bundle,
    read_bundle_fileobj,
)
from app.services.extensions.installer import extract_bundle_to_dir
from tests.teax_helpers import (
    build_manifest,
    build_teax,
    build_wheel,
    make_keypair,
    trust_local_key,
    trust_test_key,
)

CORE_VERSION = "1.69.0"

CONTENT = json.dumps({"CardTypes": [{"key": "EsgMetric", "label": "ESG Metric"}]}).encode()


@pytest.fixture
def keypair(monkeypatch):
    """Trusted keypair: the test key replaces the baked-in trust map."""
    private, public_b64 = make_keypair()
    trust_test_key(monkeypatch, public_b64)
    return private


def write_bundle(tmp_path, raw: bytes):
    path = tmp_path / "bundle.teax"
    path.write_bytes(raw)
    return path


class TestReadBundle:
    def test_valid_bundle_verifies(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT})
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.key == "sample-ext"
        assert bundle.version == "1.0.0"
        assert bundle.capabilities == ["content"]
        assert bundle.manifest["content"] == ["content/pack.json"]

    def test_unsigned_bundle_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, omit_signature=True)
        with pytest.raises(BundleError, match="unsigned"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_foreign_key_rejected(self, tmp_path, monkeypatch):
        """A bundle signed by someone else's key never installs."""
        attacker_private, _ = make_keypair()
        _, trusted_public = make_keypair()
        trust_test_key(monkeypatch, trusted_public)
        raw = build_teax(attacker_private, files={"content/pack.json": CONTENT})
        with pytest.raises(BundleError, match="signature verification failed"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_tampered_manifest_rejected(self, tmp_path, keypair):
        raw = build_teax(
            keypair, files={"content/pack.json": CONTENT}, tamper_manifest_after_signing=True
        )
        with pytest.raises(BundleError, match="signature verification failed"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_tampered_file_rejected(self, tmp_path, keypair):
        manifest = build_manifest(files={"content/pack.json": CONTENT})
        raw = build_teax(
            keypair,
            manifest=manifest,
            files={"content/pack.json": b'{"CardTypes": []}'},  # differs from hashed bytes
        )
        with pytest.raises(BundleError, match="hash mismatch"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_stowaway_file_rejected(self, tmp_path, keypair):
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT},
            extra_zip_files={"lib/backdoor.py": b"print('hi')"},
        )
        with pytest.raises(BundleError, match="not covered by the signed manifest"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_missing_listed_file_rejected(self, tmp_path, keypair):
        manifest = build_manifest(files={"content/pack.json": CONTENT, "content/more.json": b"{}"})
        raw = build_teax(keypair, manifest=manifest, files={"content/pack.json": CONTENT})
        with pytest.raises(BundleError, match="missing files"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_zip_slip_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"../evil.json": CONTENT}, content=["../evil.json"])
        with pytest.raises(BundleError, match="unsafe path"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_wrong_schema_rejected(self, tmp_path, keypair):
        manifest = build_manifest(files={"content/pack.json": CONTENT})
        manifest["schema"] = "turboea-extension/999"
        raw = build_teax(keypair, manifest=manifest, files={"content/pack.json": CONTENT})
        with pytest.raises(BundleError, match="schema"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    @pytest.mark.parametrize("bad_key", ["UPPER", "a", "spaces in key", "under_score", ""])
    def test_invalid_extension_key_rejected(self, tmp_path, keypair, bad_key):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, key=bad_key)
        with pytest.raises(BundleError, match="key"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_core_min_too_high_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, core_min="99.0.0")
        with pytest.raises(BundleError, match=">= 99.0.0"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_core_max_exclusive_rejected(self, tmp_path, keypair):
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT},
            core_min="1.0.0",
            core_max_exclusive="1.50.0",
        )
        with pytest.raises(BundleError, match="< 1.50.0"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_compatible_range_accepted(self, tmp_path, keypair):
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT},
            core_min="1.0.0",
            core_max_exclusive="2.0.0",
        )
        assert read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION).key

    def test_unknown_capability_rejected(self, tmp_path, keypair):
        raw = build_teax(
            keypair, files={"content/pack.json": CONTENT}, capabilities=["content", "kernel"]
        )
        with pytest.raises(BundleError, match="unknown capabilities"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_content_capability_without_files_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, capabilities=["content"], content=[])
        with pytest.raises(BundleError, match="no content files"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_backend_capability_without_entrypoint_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, capabilities=["backend"])
        with pytest.raises(BundleError, match="entrypoint"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_empty_vendor_map_rejects_everything(self, tmp_path, monkeypatch):
        """A build with empty baked trust maps refuses all bundles."""
        private, _ = make_keypair()
        monkeypatch.setattr("app.core.extension_signing.DEFAULT_VENDOR_PUBLIC_KEYS", {})
        # The community map ships a key; "no keys at all" empties it too.
        monkeypatch.setattr("app.core.extension_signing.DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
        raw = build_teax(private, files={"content/pack.json": CONTENT})
        with pytest.raises(BundleError, match="no extension vendor key"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_not_a_zip_rejected(self, tmp_path, keypair):
        with pytest.raises(BundleError, match="bad zip"):
            read_bundle(write_bundle(tmp_path, b"definitely not a zip"), core_version=CORE_VERSION)

    def test_free_flag_exposed(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, free=True)
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.free is True

    def test_absent_free_flag_defaults_false(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT})
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.free is False

    def test_non_bool_free_flag_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, free="yes")
        with pytest.raises(BundleError, match="free"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    # -- logo ---------------------------------------------------------------

    def test_logo_exposed(self, tmp_path, keypair):
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT, "logo.png": b"\x89PNG\r\n\x1a\n" + b"x" * 32},
            logo="logo.png",
        )
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.logo == "logo.png"

    def test_absent_logo_is_none(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT})
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.logo is None

    def test_logo_not_in_the_signed_files_map_is_rejected(self, tmp_path, keypair):
        """The whole security story: the logo is served unauthenticated, so it
        has to be covered by manifest.sig and the per-boot on-disk re-hash."""
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, logo="logo.png")
        with pytest.raises(BundleError, match="not covered by the signed files map"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_traversing_logo_path_is_rejected(self, tmp_path, keypair):
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT},
            logo="../../etc/passwd.png",
        )
        with pytest.raises(BundleError, match="relative path inside the bundle"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_logo_with_a_non_image_suffix_is_rejected(self, tmp_path, keypair):
        """A manifest must not be able to nominate a wheel or the manifest
        itself as its "logo" and so make it readable through the asset route."""
        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT, "secrets.json": b"{}"},
            logo="secrets.json",
        )
        with pytest.raises(BundleError, match="ending in one of"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_oversized_logo_is_rejected(self, tmp_path, keypair):
        from app.services.extensions.bundle import MAX_LOGO_BYTES

        raw = build_teax(
            keypair,
            files={"content/pack.json": CONTENT, "logo.png": b"x" * (MAX_LOGO_BYTES + 1)},
            logo="logo.png",
        )
        with pytest.raises(BundleError, match="larger than"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_non_string_logo_is_rejected(self, tmp_path, keypair):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, logo=42)
        with pytest.raises(BundleError, match="relative path inside the bundle"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)


class TestExtractBundle:
    def test_extracts_files_and_wheel(self, tmp_path, keypair):
        wheel = build_wheel("turbo_ext_sample", "VALUE = 42\n")
        raw = build_teax(
            keypair,
            files={
                "content/pack.json": CONTENT,
                "wheels/turbo_ext_sample-1.0.0-py3-none-any.whl": wheel,
            },
            capabilities=["content", "backend"],
            backend={
                "entrypoint": "turbo_ext_sample:extension",
                "wheels": ["wheels/turbo_ext_sample-1.0.0-py3-none-any.whl"],
            },
        )
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        target = tmp_path / "extracted"
        extract_bundle_to_dir(bundle, target)
        assert (target / "manifest.json").is_file()
        assert (target / "manifest.sig").is_file()
        assert (target / "content/pack.json").read_bytes() == CONTENT
        assert (target / "lib/turbo_ext_sample/__init__.py").read_text() == "VALUE = 42\n"

    def test_non_pure_wheel_rejected(self, tmp_path, keypair):
        wheel = build_wheel("turbo_ext_sample", "VALUE = 1\n")
        raw = build_teax(
            keypair,
            files={"wheels/turbo_ext_sample-1.0.0-cp312-manylinux_x86_64.whl": wheel},
            capabilities=["backend"],
            backend={
                "entrypoint": "turbo_ext_sample:extension",
                "wheels": ["wheels/turbo_ext_sample-1.0.0-cp312-manylinux_x86_64.whl"],
            },
        )
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        with pytest.raises(BundleError, match="py3-none-any"):
            extract_bundle_to_dir(bundle, tmp_path / "extracted")


class TestGrantsValidation:
    """SDK 1.2 — ``grants`` and ``sdk_version`` are validated at verify time
    so a typo'd scope in a signed manifest fails loudly instead of sitting
    silently inert until a bridge call 403s."""

    def _bundle(self, keypair, tmp_path, **manifest_kwargs):
        raw = build_teax(keypair, files={"content/pack.json": CONTENT}, **manifest_kwargs)
        return write_bundle(tmp_path, raw)

    def test_known_grants_pass(self, tmp_path, keypair):
        path = self._bundle(
            keypair,
            tmp_path,
            grants=["core.todos.read", "core.todos.write", "core.events.todo"],
        )
        bundle = read_bundle(path, core_version=CORE_VERSION)
        assert bundle.manifest["grants"] == [
            "core.todos.read",
            "core.todos.write",
            "core.events.todo",
        ]

    def test_metamodel_grants_still_pass(self, tmp_path, keypair):
        path = self._bundle(keypair, tmp_path, grants=["metamodel.field_help"])
        assert read_bundle(path, core_version=CORE_VERSION).manifest["grants"] == [
            "metamodel.field_help"
        ]

    def test_unknown_grant_is_rejected(self, tmp_path, keypair):
        # core.cards.delete stays the canonical rejected grant — the data
        # bridge deliberately exposes no hard delete.
        path = self._bundle(keypair, tmp_path, grants=["core.cards.delete"])
        with pytest.raises(BundleError, match="unknown grants"):
            read_bundle(path, core_version=CORE_VERSION)

    def test_card_grants_pass(self, tmp_path, keypair):
        path = self._bundle(
            keypair,
            tmp_path,
            grants=["core.cards.read", "core.cards.write", "core.events.card"],
        )
        assert read_bundle(path, core_version=CORE_VERSION).manifest["grants"] == [
            "core.cards.read",
            "core.cards.write",
            "core.events.card",
        ]

    def test_non_list_grants_rejected(self, tmp_path, keypair):
        path = self._bundle(keypair, tmp_path, grants="core.todos.read")
        with pytest.raises(BundleError, match="list of strings"):
            read_bundle(path, core_version=CORE_VERSION)

    def test_absent_grants_pass(self, tmp_path, keypair):
        # build_manifest never sets grants — absence must verify fine.
        raw = build_teax(keypair, files={"content/pack.json": CONTENT})
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert "grants" not in bundle.manifest

    def test_malformed_sdk_version_rejected(self, tmp_path, keypair):
        path = self._bundle(keypair, tmp_path, sdk_version="latest")
        with pytest.raises(BundleError, match="sdk_version"):
            read_bundle(path, core_version=CORE_VERSION)


class TestNotificationTypesBlock:
    """SDK 1.11: a manifest may declare notification types of its own."""

    def _raw(self, keypair, **extra):
        return build_teax(
            keypair,
            files={"content/pack.json": CONTENT},
            manifest=build_manifest(files={"content/pack.json": CONTENT}, **extra),
        )

    def test_declared_types_verify(self, tmp_path, keypair):
        raw = self._raw(
            keypair,
            grants=["core.notifications.send"],
            notifications={"types": [{"key": "ext.sample-ext.notice", "label": "Notices"}]},
        )
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.manifest["notifications"]["types"][0]["key"] == "ext.sample-ext.notice"

    def test_block_without_the_send_grant_is_rejected(self, tmp_path, keypair):
        raw = self._raw(
            keypair,
            notifications={"types": [{"key": "ext.sample-ext.notice", "label": "Notices"}]},
        )
        with pytest.raises(BundleError, match="core.notifications.send"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_type_outside_the_namespace_is_rejected(self, tmp_path, keypair):
        raw = self._raw(
            keypair,
            grants=["core.notifications.send"],
            notifications={"types": [{"key": "ext.other.notice", "label": "Notices"}]},
        )
        with pytest.raises(BundleError, match="ext.sample-ext."):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)


class TestOrigin:
    """A local key signs ``local-*`` bundles only; a vendor key never signs one."""

    @pytest.fixture
    def keys(self, monkeypatch):
        vendor_priv, vendor_pub = make_keypair()
        local_priv, local_pub = make_keypair()
        trust_test_key(monkeypatch, vendor_pub)
        trust_local_key(monkeypatch, local_pub)
        return vendor_priv, local_priv

    def test_prefix_constant(self):
        assert LOCAL_KEY_PREFIX == "local-"
        assert is_local_key("local-hello")
        assert not is_local_key("hello-local")
        assert not is_local_key("localhello")
        assert not is_local_key(None)

    def test_local_signed_local_key_is_accepted_as_local(self, tmp_path, keys):
        _, local_priv = keys
        raw = build_teax(local_priv, files={"content/pack.json": CONTENT}, key="local-pack")
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.key == "local-pack"
        assert bundle.origin == "local"

    def test_vendor_signed_bundle_reports_vendor(self, tmp_path, keys):
        vendor_priv, _ = keys
        raw = build_teax(vendor_priv, files={"content/pack.json": CONTENT})
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert bundle.origin == "vendor"

    def test_local_signed_non_local_key_is_refused(self, tmp_path, keys):
        """An operator key can never produce (or update) a store extension."""
        _, local_priv = keys
        raw = build_teax(local_priv, files={"content/pack.json": CONTENT}, key="sample-ext")
        with pytest.raises(BundleError, match="must start with 'local-'"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        with pytest.raises(BundleError, match="must start with 'local-'"):
            read_bundle_fileobj(io.BytesIO(raw), core_version=CORE_VERSION)

    def test_vendor_signed_local_key_is_refused(self, tmp_path, keys):
        vendor_priv, _ = keys
        raw = build_teax(vendor_priv, files={"content/pack.json": CONTENT}, key="local-pack")
        with pytest.raises(BundleError, match="reserved for self-built"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    def test_local_bundle_may_declare_every_grant(self, tmp_path, keys):
        from app.services.extensions.bundle import VALID_GRANTS

        _, local_priv = keys
        raw = build_teax(
            local_priv,
            files={"content/pack.json": CONTENT},
            key="local-pack",
            grants=sorted(VALID_GRANTS),
            sdk_version="1.23",
        )
        bundle = read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert set(bundle.manifest["grants"]) == set(VALID_GRANTS)

    def test_unregistered_local_key_error_names_the_setting(self, tmp_path, monkeypatch):
        _, vendor_pub = make_keypair()
        stranger, _ = make_keypair()
        trust_test_key(monkeypatch, vendor_pub)
        trust_local_key(monkeypatch)  # nothing registered
        raw = build_teax(stranger, files={"content/pack.json": CONTENT}, key="local-pack")
        with pytest.raises(BundleError, match="EXTENSION_LOCAL_PUBLIC_KEYS") as err:
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)
        assert "signature verification failed" in str(err.value)
        assert "local-" in str(err.value)

    def test_only_local_keys_configured_still_verifies(self, tmp_path, monkeypatch):
        """An emptied vendor map does not switch the local tier off."""
        local_priv, local_pub = make_keypair()
        monkeypatch.setattr("app.core.extension_signing.DEFAULT_VENDOR_PUBLIC_KEYS", {})
        trust_local_key(monkeypatch, local_pub)
        raw = build_teax(local_priv, files={"content/pack.json": CONTENT}, key="local-pack")
        assert read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION).origin == "local"

    def test_no_keys_at_all_is_refused_up_front(self, tmp_path, monkeypatch):
        priv, _ = make_keypair()
        monkeypatch.setattr("app.core.extension_signing.DEFAULT_VENDOR_PUBLIC_KEYS", {})
        monkeypatch.setattr("app.core.extension_signing.DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
        trust_local_key(monkeypatch)
        raw = build_teax(priv, files={"content/pack.json": CONTENT}, key="local-pack")
        with pytest.raises(BundleError, match="no extension vendor key configured"):
            read_bundle(write_bundle(tmp_path, raw), core_version=CORE_VERSION)

    @pytest.mark.parametrize(
        ("key", "origin", "ok"),
        [
            ("local-a", "local", True),
            ("vendor-a", "vendor", True),
            ("vendor-a", "local", False),
            ("local-a", "vendor", False),
        ],
    )
    def test_check_origin_both_ways(self, key, origin, ok):
        if ok:
            check_origin({"key": key}, origin)
        else:
            with pytest.raises(BundleError):
                check_origin({"key": key}, origin)
