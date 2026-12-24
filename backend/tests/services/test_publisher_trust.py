"""The stored list of publishers trusted in the app (no DB): records that
cannot count are dropped for good, two writers never lose a record, and a
change nobody can log is taken back."""

from __future__ import annotations

import asyncio
import base64
import logging
import threading

import pytest

from app.config import settings
from app.core import extension_trust_store as store
from app.core.extension_signing import (
    NAMED_ON_SERVER,
    BundleSigner,
    identify_bundle_signer,
    publisher_trust_sources,
)
from app.services.extensions import community_catalog as cat
from app.services.extensions import publisher_trust as pt
from tests.teax_helpers import (
    make_keypair,
    trust_community_key,
    trust_local_key,
    trust_publisher_in_app,
    trust_publisher_key,
    trust_test_key,
    use_trust_store,
)

PAYLOAD = b'{"key": "local-bob--jira"}'
VENDOR = make_keypair()[1]
KEY_REUSED = "another publisher already uses this key"


@pytest.fixture(autouse=True)
def path(monkeypatch, tmp_path, caplog):
    trust_test_key(monkeypatch, VENDOR)
    trust_community_key(monkeypatch, make_keypair()[1])
    trust_local_key(monkeypatch)
    monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", True)
    caplog.set_level(logging.WARNING, logger=pt.__name__)
    return use_trust_store(monkeypatch, tmp_path)


def signer(private) -> BundleSigner | None:
    return identify_bundle_signer(PAYLOAD, base64.b64encode(private.sign(PAYLOAD)).decode())


def messages(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.name == pt.__name__]


def entry(publisher: str, key: str) -> dict:
    return {"publisher": publisher, "publisher_key": key, "tier": "code"}


class TestPrune:
    @pytest.mark.parametrize("server_key", ["same", "different", "unusable"])
    @pytest.mark.parametrize("switched_on", [True, False])
    def test_a_record_hidden_by_a_server_entry_does_not_come_back(
        self, monkeypatch, caplog, server_key, switched_on
    ):
        bob, bob_pub = make_keypair()
        alice, alice_pub = make_keypair()
        trust_publisher_in_app("bob", bob_pub)
        trust_publisher_in_app("alice", alice_pub)
        assert signer(bob) == BundleSigner("publisher", "bob")

        listed = {"same": bob_pub, "different": make_keypair()[1], "unusable": "oops"}[server_key]
        trust_publisher_key(monkeypatch, "bob", listed)
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", switched_on)
        assert pt.prune() == [pt.DroppedRecord("bob", bob_pub, pt.SET_ON_SERVER, NAMED_ON_SERVER)]
        assert messages(caplog) == [
            "Dropped the trust in extension publisher 'bob': "
            "EXTENSION_LOCAL_PUBLIC_KEYS has an entry for this publisher"
        ]

        trust_local_key(monkeypatch)
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", True)
        assert publisher_trust_sources() == {"alice": "app"}
        assert signer(bob) is None
        assert signer(alice) == BundleSigner("publisher", "alice")

    @pytest.mark.parametrize("claimed_by", ["vendor", "community", "unnamed", "publisher"])
    @pytest.mark.parametrize("switched_on", [True, False])
    def test_a_record_whose_key_another_signer_holds(self, monkeypatch, claimed_by, switched_on):
        bob, bob_pub = make_keypair()
        trust_publisher_in_app("bob", bob_pub)
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", switched_on)
        with monkeypatch.context() as claim:
            if claimed_by == "vendor":
                trust_test_key(claim, bob_pub)
            elif claimed_by == "community":
                trust_community_key(claim, bob_pub)
            elif claimed_by == "unnamed":
                trust_local_key(claim, bob_pub)
            else:
                trust_publisher_key(claim, "alice", bob_pub)
            why = {
                "vendor": "it is a vendor key",
                "community": "it is a community key",
                "unnamed": "it is also listed as an unnamed key",
                "publisher": KEY_REUSED,
            }[claimed_by]
            assert pt.prune() == [pt.DroppedRecord("bob", bob_pub, "publisher_key_in_use", why)]
        assert store.load() == {}
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", True)
        assert signer(bob) is None

    @pytest.mark.parametrize("switched_on", [True, False])
    def test_nothing_to_drop_writes_nothing(self, monkeypatch, caplog, switched_on):
        trust_publisher_in_app("bob", make_keypair()[1])
        trust_publisher_key(monkeypatch, "alice", make_keypair()[1])
        monkeypatch.setattr(settings, "EXTENSION_IN_APP_PUBLISHER_TRUST", switched_on)
        before = store.load()
        saved = []
        monkeypatch.setattr(store, "save", saved.append)
        assert pt.prune() == []
        assert saved == []
        assert store.load() == before and set(before) == {"bob"}
        assert messages(caplog) == []

    def test_no_file_is_created(self, path):
        assert pt.prune() == []
        assert not path.exists()

    async def test_every_write_saves_the_pruned_list(self, monkeypatch, caplog):
        hidden = make_keypair()[1]
        trust_publisher_in_app("alice", hidden)
        trust_publisher_key(monkeypatch, "alice", make_keypair()[1])
        pt._add(entry("bob", make_keypair()[1]), "Ada")
        assert set(store.load()) == {"bob"}

        trust_publisher_in_app("alice", hidden)
        await pt.untrust("bob")
        assert store.load() == {}
        assert len(messages(caplog)) == 2


class TestTrustAgainstTheServerList:
    def test_a_publisher_the_server_names_with_no_usable_key(self, monkeypatch, path):
        """The record would be dropped at the next start: refused instead."""
        trust_publisher_key(monkeypatch, "bob", "oops")
        with pytest.raises(pt.TrustRefused) as refused:
            pt._add(entry("bob", make_keypair()[1]), "Ada")
        assert refused.value.code == "publisher_set_on_server"
        assert (refused.value.status, refused.value.message) == (
            409,
            "This publisher is set in EXTENSION_LOCAL_PUBLIC_KEYS on the server, so its trust "
            "can only be changed there.",
        )
        assert not path.exists()


class Pause:
    """Stops the first thread that has read the list until it is told to go on."""

    def __init__(self, monkeypatch):
        self.reached, self.go = threading.Event(), threading.Event()
        real = store.load
        first = threading.Lock()

        def load():
            records = real()
            if first.acquire(blocking=False):
                self.reached.set()
                assert self.go.wait(10)
            return records

        monkeypatch.setattr(store, "load", load)
        # Reads of the merged list would trip the pause before the write does.
        monkeypatch.setattr(pt, "trusted", lambda: [])
        monkeypatch.setattr(pt, "publisher_key_problem", lambda key: None)
        monkeypatch.setattr(pt, "publisher_trust_sources", dict)


def overlap(monkeypatch, first, second) -> None:
    """Run ``second`` while ``first`` sits between reading and saving the list."""
    pause = Pause(monkeypatch)
    one, two = threading.Thread(target=first), threading.Thread(target=second)
    one.start()
    assert pause.reached.wait(10)
    two.start()
    two.join(0.3)  # Only an unlocked writer can finish now.
    pause.go.set()
    for thread in (one, two):
        thread.join(10)
        assert not thread.is_alive()


class TestTwoWriters:
    ALICE, BOB, EVE = (make_keypair()[1] for _ in range(3))

    def test_two_added_at_once(self, monkeypatch):
        overlap(
            monkeypatch,
            lambda: pt._add(entry("alice", self.ALICE), "Ada"),
            lambda: pt._add(entry("bob", self.BOB), "Ada"),
        )
        assert set(store.load()) == {"alice", "bob"}

    def test_one_added_while_another_is_removed(self, monkeypatch):
        trust_publisher_in_app("eve", self.EVE)
        overlap(
            monkeypatch,
            lambda: pt._remove("eve"),
            lambda: pt._add(entry("bob", self.BOB), "Ada"),
        )
        assert set(store.load()) == {"bob"}

    def test_one_added_while_the_list_is_pruned(self, monkeypatch):
        trust_publisher_in_app("eve", VENDOR)
        overlap(monkeypatch, pt.prune, lambda: pt._add(entry("bob", self.BOB), "Ada"))
        assert set(store.load()) == {"bob"}

    def test_one_added_while_a_trust_is_undone(self, monkeypatch):
        added = pt._add(entry("alice", self.ALICE), "Ada")
        overlap(
            monkeypatch,
            lambda: pt.undo_trust(added),
            lambda: pt._add(entry("bob", self.BOB), "Ada"),
        )
        assert set(store.load()) == {"bob"}

    def test_one_added_while_a_removal_is_undone(self, monkeypatch):
        trust_publisher_in_app("eve", self.EVE)
        removed = pt._remove("eve")
        overlap(
            monkeypatch,
            lambda: pt.undo_untrust(removed),
            lambda: pt._add(entry("bob", self.BOB), "Ada"),
        )
        assert set(store.load()) == {"bob", "eve"}


class TestUndo:
    def test_a_trust_that_changed_nothing_has_nothing_to_undo(self):
        bob = make_keypair()[1]
        trust_publisher_in_app("bob", bob)
        again = pt._add(entry("bob", bob), "Ada")
        assert again.created is False
        pt.undo_trust(again)
        assert set(store.load()) == {"bob"}

    def test_a_newer_record_is_left_alone(self):
        added = pt._add(entry("bob", make_keypair()[1]), "Ada")
        newer = make_keypair()[1]
        trust_publisher_in_app("bob", newer)
        pt.undo_trust(added)
        assert store.load()["bob"].key == newer

    def test_undoing_a_trust_already_removed(self):
        added = pt._add(entry("bob", make_keypair()[1]), "Ada")
        store.save({})
        pt.undo_trust(added)
        assert store.load() == {}

    def test_a_removed_record_comes_back_as_it_was_unless_there_is_a_new_one(self):
        trust_publisher_in_app("bob", make_keypair()[1], trusted_by="Bo", trusted_at="then")
        before = store.load()
        removed = pt._remove("bob")
        assert store.load() == {}
        pt.undo_untrust(removed)
        assert store.load() == before

        newer = make_keypair()[1]
        trust_publisher_in_app("bob", newer)
        pt.undo_untrust(removed)
        assert store.load()["bob"].key == newer


class TestCancelledRequest:
    """The thread that writes cannot be cancelled; what it did is taken back."""

    async def cancel_during_write(self, monkeypatch, start) -> None:
        writing, go = threading.Event(), threading.Event()
        real = store.save
        saves = []

        def save(records):
            saves.append(set(records))
            if len(saves) == 1:
                writing.set()
                assert go.wait(10)
            real(records)

        monkeypatch.setattr(store, "save", save)
        request = asyncio.create_task(start())
        assert await asyncio.to_thread(writing.wait, 10)
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
        go.set()
        for _ in range(500):
            if len(saves) == 2:
                break
            await asyncio.sleep(0.01)
        assert len(saves) == 2

    async def test_a_trust_is_undone(self, monkeypatch):
        key = make_keypair()[1]

        async def fresh_entry(url, name):
            return entry("bob", key)

        monkeypatch.setattr(cat, "fresh_entry", fresh_entry)
        await self.cancel_during_write(
            monkeypatch, lambda: pt.trust("u", "k", cat.fingerprint(key), trusted_by="Ada")
        )
        assert store.load() == {}

    async def test_a_removal_is_undone(self, monkeypatch):
        trust_publisher_in_app("bob", make_keypair()[1])
        before = store.load()
        await self.cancel_during_write(monkeypatch, lambda: pt.untrust("bob"))
        assert store.load() == before

    async def test_a_refusal_after_the_cancellation_undoes_nothing(self, monkeypatch, caplog):
        started, go, undone = threading.Event(), threading.Event(), []

        def change():
            started.set()
            assert go.wait(10)
            raise pt.TrustRefused(pt.NOT_TRUSTED)

        request = asyncio.create_task(pt._change(change, undone.append))
        assert await asyncio.to_thread(started.wait, 10)
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
        go.set()
        with caplog.at_level(logging.ERROR, logger="asyncio"):
            await asyncio.sleep(0.1)
        assert undone == []
        assert [r for r in caplog.records if r.name == "asyncio"] == []
