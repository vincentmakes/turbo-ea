"""The sealed file of publishers trusted in the app (no DB): it round-trips,
and anything it cannot vouch for reads as an empty list."""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import re

import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.core import extension_trust_store as store
from app.core.encryption import decrypt_value, encrypt_value
from app.core.extension_trust_store import TrustedPublisher
from tests.teax_helpers import make_keypair, use_trust_store

KEY = make_keypair()[1]
NOT_OURS = "ignored, it was not sealed by this instance (was SECRET_KEY changed?)"
STAMP = "2026-12-24T10:00:00+00:00"
BOB = TrustedPublisher(KEY, "Ada Admin", STAMP)


@pytest.fixture
def path(monkeypatch, tmp_path, caplog):
    monkeypatch.setattr(store, "_cache", None)
    monkeypatch.setattr(store, "_reported_problems", set())
    caplog.set_level(logging.WARNING, logger=store.__name__)
    return use_trust_store(monkeypatch, tmp_path)


def write(path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)


def seal(path, doc) -> None:
    write(path, store.seal(json.dumps(doc)))


def warnings(caplog, path) -> list[str]:
    prefix = f"Trusted publishers file {path}: "
    messages = [r.getMessage() for r in caplog.records]
    assert all(m.startswith(prefix) for m in messages)
    return [m.removeprefix(prefix) for m in messages]


class TestRoundTrip:
    def test_a_missing_file_is_an_empty_list_and_no_problem(self, path, caplog):
        assert store.load() == {}
        assert caplog.records == []

    def test_save_then_load(self, path, caplog):
        nameless = TrustedPublisher(make_keypair()[1], None, None)
        store.save({"bob": BOB, "carol": nameless})
        assert store.load() == {"bob": BOB, "carol": nameless}
        store.save({})
        assert store.load() == {}
        assert caplog.records == []

    def test_the_first_save_creates_every_missing_folder(self, monkeypatch, path, tmp_path):
        """A new instance may have no ``data`` folder yet."""
        nested = tmp_path / "data" / "extension_trust" / "publishers.json"
        monkeypatch.setattr(store, "TRUST_STORE_PATH", nested)
        store.save({"bob": BOB})
        assert store.load() == {"bob": BOB}

    def test_the_file_is_sealed(self, path):
        store.save({"bob": BOB})
        text = path.read_text()
        # A Fernet token (version byte 0x80), under a key derived for this file.
        assert text.startswith("gAAAA")
        label = b"turbo-ea/extension-trust-store/v1\0"
        digest = hashlib.sha256(label + settings.SECRET_KEY.encode()).digest()
        opened = Fernet(base64.urlsafe_b64encode(digest)).decrypt(text.encode())
        assert set(json.loads(opened)) == {"bob"}
        # Only token characters, so no readable record: JSON needs ``{``, ``"`` and
        # ``:``. A name as short as "bob" can occur in a random token by chance.
        assert re.fullmatch(r"[A-Za-z0-9_=-]+", text)
        assert KEY not in text and "trusted_by" not in text

    def test_the_result_is_the_callers_own(self, path):
        store.save({"bob": BOB})
        store.load().clear()
        assert store.load() == {"bob": BOB}


class TestFailsClosed:
    def test_a_file_with_no_seal(self, path, caplog):
        """A plain file dropped on the volume must not add a key."""
        write(path, json.dumps({"bob": {"key": KEY, "trusted_by": "x", "trusted_at": STAMP}}))
        assert store.load() == {}
        assert warnings(caplog, path) == [NOT_OURS]

    @pytest.mark.parametrize("prefix", ["enc:", ""], ids=["as-stored", "bare-token"])
    def test_a_secret_encrypted_elsewhere_in_the_app(self, path, caplog, prefix):
        """Whoever can store a secret can have any text encrypted with
        ``encrypt_value``: that must not make it a trust file."""
        doc = json.dumps({"bob": {"key": KEY, "trusted_by": "x", "trusted_at": STAMP}})
        write(path, prefix + encrypt_value(doc).removeprefix("enc:"))
        assert store.load() == {}
        assert store.load() == {}
        assert warnings(caplog, path) == [NOT_OURS]

    def test_the_seal_opens_only_what_it_sealed(self):
        assert store.unseal(store.seal("é")) == "é".encode()
        assert store.unseal("é") is None
        assert decrypt_value("enc:" + store.seal("x")) == ""

    @pytest.mark.parametrize("content", ["", "garbage", "é"])
    def test_garbage(self, path, content):
        write(path, content)
        assert store.load() == {}

    def test_a_tampered_file(self, path, caplog):
        store.save({"bob": BOB})
        text = path.read_text()
        write(path, text[:40] + ("A" if text[40] != "A" else "B") + text[41:])
        assert store.load() == {}
        assert warnings(caplog, path) == [NOT_OURS]

    def test_another_secret_key(self, path, monkeypatch, caplog):
        store.save({"bob": BOB})
        monkeypatch.setattr(settings, "SECRET_KEY", "another-secret-key-of-the-instance")
        assert store.load() == {}
        assert warnings(caplog, path) == [NOT_OURS]

    def test_sealed_but_not_json(self, path, caplog):
        write(path, store.seal("{nope"))
        assert store.load() == {}
        assert warnings(caplog, path) == ["ignored, it is not valid JSON"]

    @pytest.mark.parametrize("doc", [[], "bob", 3, None])
    def test_sealed_but_not_an_object(self, path, caplog, doc):
        seal(path, doc)
        assert store.load() == {}
        assert warnings(caplog, path) == ["ignored, it is not a list of publishers"]

    @pytest.mark.parametrize(
        ("publisher", "record"),
        [
            ("Bad_Name", {"key": KEY}),
            ("a--b", {"key": KEY}),
            ("alice", KEY),
            ("alice", {}),
            ("alice", {"key": 7}),
            ("alice", {"key": "AAAA"}),
            ("alice", {"key": "*" * 44}),
            ("alice", {"key": KEY + "\n"}),
        ],
        ids=[
            "bad-name",
            "double-hyphen",
            "not-an-object",
            "no-key",
            "key-not-text",
            "short-key",
            "not-base64",
            "newline-in-key",
        ],
    )
    def test_a_bad_record_is_dropped_and_the_rest_kept(self, path, caplog, publisher, record):
        good = {"key": KEY, "trusted_by": "Ada Admin", "trusted_at": STAMP}
        seal(path, {publisher: record, "bob": good})
        assert store.load() == {"bob": BOB}
        assert warnings(caplog, path) == [f"ignored the unusable record of publisher {publisher!r}"]

    def test_a_snapshot_that_is_not_text_is_left_empty(self, path):
        seal(path, {"bob": {"key": KEY, "trusted_by": 1, "trusted_at": ["x"]}})
        assert store.load() == {"bob": TrustedPublisher(KEY, None, None)}

    def test_a_file_that_cannot_be_read(self, path, caplog):
        path.mkdir(parents=True)
        assert store.load() == {}
        assert warnings(caplog, path) == ["ignored, it cannot be read (IsADirectoryError)"]

    def test_a_problem_is_logged_once(self, path, caplog):
        write(path, "garbage")
        store.load()
        write(path, "other garbage")
        store.load()
        assert len(caplog.records) == 1


class TestCache:
    def test_an_unchanged_file_is_parsed_once(self, path, monkeypatch):
        store.save({"bob": BOB})
        parsed = []
        real = store._parse
        monkeypatch.setattr(store, "_parse", lambda text: parsed.append(1) or real(text))
        assert store.load() == store.load() == {"bob": BOB}
        assert parsed == [1]

    def test_the_cache_follows_the_file(self, path):
        store.save({"bob": BOB})
        assert store.load() == {"bob": BOB}
        store.save({"eve": BOB})  # the same length
        assert store.load() == {"eve": BOB}
        path.unlink()
        assert store.load() == {}

    def test_another_threads_older_cache_does_not_change_the_answer(self, path, monkeypatch):
        """A reader may put an older list in the cache while a writer loads: the
        writer would save that list, and lose what was stored since."""
        store.save({})

        class Stamp:
            def __ne__(self, other):
                store._cache = (("older", 0, 0, 0), {})
                return False

        monkeypatch.setattr(store, "_cache", (Stamp(), {"bob": BOB}))
        assert store.load() == {"bob": BOB}


class TestAtomicSave:
    def test_a_failed_save_keeps_the_old_list_and_leaves_no_file(self, path, monkeypatch):
        store.save({"bob": BOB})

        def broken(*args):
            raise OSError("disk full")

        monkeypatch.setattr(os, "replace", broken)
        with pytest.raises(OSError, match="disk full"):
            store.save({})
        assert store.load() == {"bob": BOB}
        assert [p.name for p in path.parent.iterdir()] == ["publishers.json"]

    def test_a_failed_save_says_why_even_when_its_temporary_file_is_gone(self, path, monkeypatch):
        """Cleaning up must not hide the error an administrator has to act on."""
        store.save({"bob": BOB})

        def broken(src, dst):
            os.unlink(src)
            raise OSError("volume went away")

        monkeypatch.setattr(os, "replace", broken)
        with pytest.raises(OSError, match="volume went away"):
            store.save({})
        assert store.load() == {"bob": BOB}

    def test_the_new_file_is_complete_before_it_replaces_the_old(self, path, monkeypatch):
        real, seen = os.replace, []

        def spy(src, dst):
            seen.append(
                (os.path.dirname(src), os.path.basename(src), dst, store._parse(_read(src)))
            )
            real(src, dst)

        monkeypatch.setattr(os, "replace", spy)
        store.save({"bob": BOB})
        ((folder, name, target, records),) = seen
        assert folder == str(path.parent) and target == path
        assert name.startswith(".publishers.json.")
        assert records == {"bob": BOB}


def _read(name) -> str:
    with open(name) as fh:
        return fh.read()
