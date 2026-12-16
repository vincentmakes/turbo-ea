"""The store-install refusals for self-built keys and mismatched bundles (no DB)."""

from __future__ import annotations

import io
import json
import struct
import warnings
import zipfile
import zlib

import pytest

from app.api.v1.extensions import store_bundle_key_refusal, store_install_key_refusal
from app.services.extensions.bundle import BundleError, read_bundle_fileobj
from tests.teax_helpers import build_teax, make_keypair, trust_test_key


def _zip(**members: bytes) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in members.items():
            zf.writestr(name.replace("__", "."), data)
    return buf.getvalue()


class TestStoreInstallKeyRefusal:
    def test_local_key_is_refused(self):
        refusal = store_install_key_refusal("local-hello")
        assert refusal is not None
        assert "'local-'" in refusal and "Installed tab" in refusal

    def test_store_keys_pass(self):
        for key in ("sample-ext", "hello-local", "localhello", "local"):
            assert store_install_key_refusal(key) is None


class TestStoreBundleKeyRefusal:
    def test_matching_bundle_passes(self):
        private, _ = make_keypair()
        assert store_bundle_key_refusal("sample-ext", build_teax(private)) is None

    def test_different_key_is_refused_and_named(self):
        private, _ = make_keypair()
        refusal = store_bundle_key_refusal("sample-ext", build_teax(private, key="other-ext"))
        assert refusal is not None
        assert "'sample-ext'" in refusal and "'other-ext'" in refusal

    def test_a_local_bundle_behind_a_store_key_is_refused(self):
        private, _ = make_keypair()
        assert store_bundle_key_refusal("sample-ext", build_teax(private, key="local-x"))

    def test_manifest_without_a_key_is_refused(self):
        raw = _zip(manifest__json=json.dumps({"name": "x"}).encode())
        assert "None" in store_bundle_key_refusal("sample-ext", raw)

    def test_non_object_manifest_is_refused(self):
        raw = _zip(manifest__json=b'["sample-ext"]')
        assert store_bundle_key_refusal("sample-ext", raw) is not None

    def test_unreadable_bundles_are_left_to_the_verify_job(self):
        assert store_bundle_key_refusal("sample-ext", b"not a zip") is None
        assert store_bundle_key_refusal("sample-ext", _zip(other__txt=b"x")) is None
        assert store_bundle_key_refusal("sample-ext", _zip(manifest__json=b"{not json")) is None
        assert store_bundle_key_refusal("sample-ext", _zip(manifest__json=b"\xff\xfe")) is None

    def test_an_oversized_manifest_is_not_read(self, monkeypatch):
        from app.api.v1 import extensions as ext_api

        private, _ = make_keypair()
        raw = build_teax(private, key="other-ext")
        size = zipfile.ZipFile(io.BytesIO(raw)).getinfo("manifest.json").file_size
        monkeypatch.setattr(ext_api, "MAX_HASHED_FILE_BYTES", size - 1)
        assert store_bundle_key_refusal("sample-ext", raw) is None
        monkeypatch.setattr(ext_api, "MAX_HASHED_FILE_BYTES", size)
        assert store_bundle_key_refusal("sample-ext", raw) is not None


def _single_member_zip(data: bytes, method: int = zipfile.ZIP_STORED) -> bytearray:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", method) as zf:
        zf.writestr("manifest.json", data)
    return bytearray(buf.getvalue())


def _patch_header_field(raw: bytearray, local_offset: int, central_offset: int, value: int):
    """Set one 2-byte field in both the local header and the central directory."""
    struct.pack_into("<H", raw, local_offset, value)
    struct.pack_into("<H", raw, raw.rfind(b"PK\x01\x02") + central_offset, value)


def _read_directly(raw: bytes) -> object:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        return json.loads(zf.read("manifest.json"))


class TestUnreadableManifestsNeverRaise:
    """Untrusted, unverified bytes: every read or parse failure is left to the verify job.

    Each case first proves the bytes really fail that way when read directly,
    so the guard is what turns it into ``None``.
    """

    def test_deeply_nested_json(self):
        raw = bytes(_single_member_zip(b"[" * 200_000 + b"]" * 200_000))
        with pytest.raises(RecursionError):
            _read_directly(raw)
        assert store_bundle_key_refusal("sample-ext", raw) is None

    def test_corrupt_compressed_data(self):
        raw = _single_member_zip(
            json.dumps({"key": "other-ext", "pad": "a" * 200}).encode(), zipfile.ZIP_DEFLATED
        )
        name_len, extra_len = struct.unpack_from("<HH", raw, 26)
        start = 30 + name_len + extra_len
        raw[start : start + 5] = b"\xff" * 5
        with pytest.raises(zlib.error):
            _read_directly(bytes(raw))
        assert store_bundle_key_refusal("sample-ext", bytes(raw)) is None

    def test_unsupported_compression_method(self):
        raw = _single_member_zip(json.dumps({"key": "other-ext"}).encode())
        _patch_header_field(raw, 8, 10, 99)  # compression method
        with pytest.raises(NotImplementedError):
            _read_directly(bytes(raw))
        assert store_bundle_key_refusal("sample-ext", bytes(raw)) is None

    def test_encrypted_member(self):
        raw = _single_member_zip(json.dumps({"key": "other-ext"}).encode())
        _patch_header_field(raw, 6, 8, 0x1)  # general-purpose flag: encrypted
        with pytest.raises(RuntimeError, match="encrypted"):
            _read_directly(bytes(raw))
        assert store_bundle_key_refusal("sample-ext", bytes(raw)) is None

    def test_truncated_bundle(self):
        raw = build_teax(make_keypair()[0], key="other-ext")
        assert store_bundle_key_refusal("sample-ext", raw[: len(raw) // 2]) is None


class TestDuplicateManifestMembers:
    def test_a_second_manifest_cannot_pass_the_check_and_then_verify(self, monkeypatch):
        """The check reads the last ``manifest.json``; verification refuses duplicates.

        So a bundle that smuggles a second manifest past the store check (the
        last one names the requested key) can never install as the other key.
        """
        private, public_b64 = make_keypair()
        trust_test_key(monkeypatch, public_b64)
        signed = zipfile.ZipFile(io.BytesIO(build_teax(private, key="sample-ext")))
        buf = io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)  # zipfile: "Duplicate name"
            with zipfile.ZipFile(buf, "w") as zf:
                zf.writestr("manifest.json", json.dumps({"key": "other-ext"}))
                for name in signed.namelist():
                    zf.writestr(name, signed.read(name))
        raw = buf.getvalue()
        assert [n for n in zipfile.ZipFile(io.BytesIO(raw)).namelist()].count("manifest.json") == 2

        # Half one: the store check reads the last member and lets it through.
        assert store_bundle_key_refusal("sample-ext", raw) is None
        # ...and would have refused the first one's key.
        assert store_bundle_key_refusal("other-ext", raw) is not None
        # Half two: the verify job refuses the bundle outright.
        with pytest.raises(BundleError, match="duplicate entry names"):
            read_bundle_fileobj(io.BytesIO(raw))
