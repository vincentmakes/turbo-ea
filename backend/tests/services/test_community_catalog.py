"""The community extension catalogue: index validation, annotation, revocation
and the guarded download — against a scripted server (``FakeLibrary``)."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest

from app.config import COMMUNITY_REPO_URL, DEFAULT_EXTENSION_COMMUNITY_URL
from app.services.extensions import community_catalog as cat
from tests.language_library import FakeLibrary
from tests.teax_helpers import (
    build_teax,
    make_keypair,
    trust_community_key,
    trust_publisher_key,
)

URL = DEFAULT_EXTENSION_COMMUNITY_URL
DATA_KEY = "community-alice--iso"
CODE_KEY = "local-bob--jira"
SHA = "a" * 64


def data_entry(**kw: Any) -> dict[str, Any]:
    entry = {
        "key": DATA_KEY,
        "tier": "data",
        "publisher": "alice",
        "name": "ISO 27001 controls",
        "summary": "The Annex A controls as cards.",
        "description": "Line one.\nLine two.",
        "version": "1.2.0",
        "core_min": "0.0.1",
        "capabilities": ["content"],
        "sha256": SHA,
        "size": 1000,
        "published_at": "2026-12-01T10:00:00Z",
    }
    entry.update(kw)
    return entry


def code_entry(public_b64: str, **kw: Any) -> dict[str, Any]:
    entry = data_entry(
        key=CODE_KEY,
        tier="code",
        publisher="bob",
        name="Jira sync",
        capabilities=["backend", "frontend"],
        publisher_key=public_b64,
    )
    entry.update(kw)
    return entry


def index_doc(*entries: dict[str, Any], **kw: Any) -> dict[str, Any]:
    doc: dict[str, Any] = {
        "format": cat.INDEX_FORMAT,
        "format_version": cat.INDEX_FORMAT_VERSION,
        "extensions": list(entries),
        "revoked": [],
        "revoked_publishers": [],
    }
    doc.update(kw)
    return doc


def raw_index(*entries: dict[str, Any], **kw: Any) -> bytes:
    return json.dumps(index_doc(*entries, **kw)).encode()


PUBLIC = make_keypair()[1]


# ---------------------------------------------------------------------------
# Entries
# ---------------------------------------------------------------------------


class TestParseEntry:
    def test_a_data_entry_keeps_only_known_fields(self):
        parsed = cat.parse_entry({**data_entry(), "download_url": "https://evil.example/x"})
        assert parsed is not None
        assert "download_url" not in parsed
        assert parsed["publisher_key"] is None

    def test_a_code_entry(self):
        parsed = cat.parse_entry(code_entry(PUBLIC))
        assert parsed is not None and parsed["publisher_key"] == PUBLIC

    def test_description_may_be_left_out(self):
        raw = data_entry()
        del raw["description"]
        assert cat.parse_entry(raw)["description"] == ""

    @pytest.mark.parametrize(
        "change",
        [
            {"tier": "plugin"},
            {"tier": None},
            {"publisher": "carol"},
            {"publisher": "Alice"},
            {"publisher": "-alice"},
            {"key": "community-alice--../../x"},
            {"key": "community-alice"},
            {"key": "local-alice--iso"},
            {"key": "community-alice--iso/x"},
            {"name": ""},
            {"name": " padded"},
            {"name": "x" * 101},
            {"name": "bad\x07bell"},
            {"name": "right‮to-left"},
            {"name": 7},
            {"summary": "x" * 161},
            {"summary": "two\nlines"},
            {"description": "x" * 2001},
            {"version": "1.2"},
            {"version": "1.2.0/../x"},
            {"version": "01.2.0"},
            {"version": "1.2.0-" + "a" * 40},
            {"core_min": None},
            {"capabilities": []},
            {"capabilities": "content"},
            {"capabilities": ["content", "content"]},
            {"capabilities": ["backend"]},
            {"capabilities": ["content", 3]},
            {"sha256": SHA.upper()},
            {"sha256": "ab"},
            {"size": 0},
            {"size": True},
            {"size": 1.5},
            {"size": 5 * 1024 * 1024 + 1},
            {"published_at": "2026-12-01"},
            {"publisher_key": PUBLIC},
        ],
    )
    def test_a_bad_data_entry_is_dropped(self, change):
        assert cat.parse_entry(data_entry(**change)) is None

    @pytest.mark.parametrize(
        "change",
        [
            {"publisher_key": None},
            {"publisher_key": "not-base64!"},
            {"publisher_key": "AAAA"},
            {"capabilities": ["content", "telepathy"]},
            {"key": "community-bob--jira"},
            {"size": cat.MAX_CODE_BUNDLE_BYTES + 1},
        ],
    )
    def test_a_bad_code_entry_is_dropped(self, change):
        assert cat.parse_entry(code_entry(PUBLIC, **change)) is None

    def test_a_code_bundle_is_capped_far_below_the_upload_cap(self):
        from app.services.extensions.bundle import MAX_BUNDLE_BYTES

        assert cat.MAX_CODE_BUNDLE_BYTES == 20 * 1024 * 1024 < MAX_BUNDLE_BYTES
        assert cat.parse_entry(code_entry(PUBLIC, size=20 * 1024 * 1024)) is not None
        assert cat.parse_entry(code_entry(PUBLIC, size=20 * 1024 * 1024 + 1)) is None
        assert cat.parse_entry(code_entry(PUBLIC, size=MAX_BUNDLE_BYTES)) is None

    @pytest.mark.parametrize("raw", [None, [], "x", 3])
    def test_not_an_object(self, raw):
        assert cat.parse_entry(raw) is None


class TestIndex:
    def test_a_key_listed_twice_is_dropped_altogether(self):
        index = cat.build_index(
            index_doc(data_entry(), data_entry(version="2.0.0"), code_entry(PUBLIC))
        )
        assert [e["key"] for e in index.extensions] == [CODE_KEY]

    def test_bad_revocation_rows_are_dropped(self):
        index = cat.build_index(
            index_doc(
                revoked=[
                    {
                        "key": DATA_KEY,
                        "versions": None,
                        "reason": "r",
                        "revoked_at": "2026-12-01T00:00:00Z",
                    },
                    {"key": "sample", "reason": "r", "revoked_at": "2026-12-01T00:00:00Z"},
                    {
                        "key": DATA_KEY,
                        "versions": [],
                        "reason": "r",
                        "revoked_at": "2026-12-01T00:00:00Z",
                    },
                    {
                        "key": DATA_KEY,
                        "versions": ["x"],
                        "reason": "r",
                        "revoked_at": "2026-12-01T00:00:00Z",
                    },
                    {"key": DATA_KEY, "reason": "", "revoked_at": "2026-12-01T00:00:00Z"},
                    {"key": DATA_KEY, "reason": "r", "revoked_at": "yesterday"},
                ],
                revoked_publishers=[
                    {
                        "publisher": "bob",
                        "reason": "stolen key",
                        "revoked_at": "2026-12-01T00:00:00Z",
                    },
                    {"publisher": "Bob", "reason": "r", "revoked_at": "2026-12-01T00:00:00Z"},
                ],
            )
        )
        assert len(index.revoked) == 1
        assert [r["publisher"] for r in index.revoked_publishers] == ["bob"]

    def test_parse_index_round_trip(self):
        index = cat.parse_index(raw_index(data_entry()))
        assert index.entry(DATA_KEY)["version"] == "1.2.0"
        assert index.entry("community-x--y") is None

    @pytest.mark.parametrize(
        "data",
        [
            b"\xff\xfe",
            b"{not json",
            b"[]",
            b'{"format": "turbo-ea-community-extensions-index", "format": "x"}',
            json.dumps(index_doc(format="something-else")).encode(),
            json.dumps(index_doc(format_version=2)).encode(),
            json.dumps(index_doc(format_version=True)).encode(),
            json.dumps(index_doc(extensions={})).encode(),
            json.dumps(index_doc(revoked={})).encode(),
            json.dumps(index_doc(*[data_entry()] * (cat.MAX_ENTRIES + 1))).encode(),
        ],
        ids=[
            "not-utf8",
            "not-json",
            "a-list",
            "format-twice",
            "other-format",
            "format-version-2",
            "format-version-bool",
            "extensions-an-object",
            "revoked-an-object",
            "too-many-entries",
        ],
    )
    def test_a_file_that_is_not_an_index(self, data):
        with pytest.raises(cat.CommunityError) as err:
            cat.parse_index(data)
        assert err.value.code == cat.INDEX_INVALID


class TestBundleUrl:
    def test_derived_from_the_index_url(self):
        assert (
            cat.bundle_url("https://cdn.example/a/dist/index.json", DATA_KEY, "1.2.0")
            == f"https://cdn.example/a/dist/bundles/{DATA_KEY}/{DATA_KEY}-1.2.0.teax"
        )

    def test_query_and_fragment_are_dropped(self):
        url = cat.bundle_url("https://cdn.example/index.json?x=1#y", CODE_KEY, "1.0.0")
        assert url == f"https://cdn.example/bundles/{CODE_KEY}/{CODE_KEY}-1.0.0.teax"

    @pytest.mark.parametrize(
        ("key", "version"),
        [("../etc", "1.0.0"), (DATA_KEY, "1.0.0/../../x"), ("sample", "1.0.0")],
        ids=["key-climbs-out", "version-climbs-out", "key-not-listed"],
    )
    def test_never_a_path(self, key, version):
        with pytest.raises(cat.CommunityError) as err:
            cat.bundle_url(URL, key, version)
        assert err.value.code == cat.NOT_LISTED


# ---------------------------------------------------------------------------
# Annotation and revocation
# ---------------------------------------------------------------------------


class TestAnnotate:
    def test_fingerprint(self):
        raw = bytes(range(32))
        import base64

        b64 = base64.b64encode(raw).decode()
        digest = hashlib.sha256(raw).hexdigest()
        assert cat.fingerprint(b64).replace(" ", "") == digest
        assert len(cat.fingerprint(b64).split(" ")) == 16
        assert cat.fingerprint("nope") is None

    def test_publisher_trust(self):
        entry = cat.parse_entry(code_entry(PUBLIC))
        other = make_keypair()[1]
        assert cat.publisher_trust(entry, {}) == "untrusted"
        assert cat.publisher_trust(entry, {"bob": other}) == "key_mismatch"
        assert cat.publisher_trust(entry, {"bob": PUBLIC}) == "trusted"
        assert cat.publisher_trust(cat.parse_entry(data_entry()), {"bob": PUBLIC}) is None

    def test_a_code_item(self):
        entry = cat.parse_entry(code_entry(PUBLIC))
        item = cat.annotate(
            entry, installed={CODE_KEY: "1.0.0"}, publishers={}, repo_url=COMMUNITY_REPO_URL
        )
        assert item["installed_version"] == "1.0.0"
        assert item["update_available"] is True
        assert item["compatible"] is True
        assert item["trust_line"] == f"bob={PUBLIC}"
        assert item["publisher_trust"] == "untrusted"
        assert item["source_url"] == f"{COMMUNITY_REPO_URL}/tree/main/extensions/bob/jira"
        assert item["report_url"].startswith(f"{COMMUNITY_REPO_URL}/issues/new?")
        assert "%20" in item["report_url"] and " " not in item["report_url"]

    def test_a_data_item_on_another_index(self):
        entry = cat.parse_entry(data_entry(core_min="999.0.0"))
        item = cat.annotate(entry, installed={}, publishers={}, repo_url=None)
        assert item["compatible"] is False
        assert item["publisher_key"] is None and item["trust_line"] is None
        assert item["source_url"] is None and item["report_url"] is None
        assert item["update_available"] is False

    def test_repo_url_only_for_the_default_index(self):
        assert cat.repo_url_for(URL) == COMMUNITY_REPO_URL
        assert cat.repo_url_for("https://mirror.example/index.json") is None


class TestRevocation:
    def index(self) -> cat.Index:
        stamp = "2026-12-01T00:00:00Z"
        return cat.build_index(
            index_doc(
                revoked=[
                    {"key": DATA_KEY, "versions": ["1.0.0"], "reason": "bad", "revoked_at": stamp},
                    {"key": "community-x--all", "reason": "gone", "revoked_at": stamp},
                ],
                revoked_publishers=[
                    {"publisher": "bob", "reason": "stolen key", "revoked_at": stamp}
                ],
            )
        )

    def test_version_lists_and_whole_keys(self):
        index = self.index()
        assert index.revocation(DATA_KEY, "1.0.0", None) == "bad"
        assert index.revocation(DATA_KEY, "1.1.0", None) is None
        assert index.revocation("community-x--all", "9.9.9", None) == "gone"

    def test_a_revoked_publisher_revokes_its_extensions(self, monkeypatch):
        trust_publisher_key(monkeypatch, "bob", PUBLIC)
        index = self.index()
        assert cat.revocation_for(index, CODE_KEY, "1.0.0") == "stolen key"
        assert cat.revocation_for(index, "local-jira", "1.0.0") is None
        assert cat.revocation_for(index, "sample-ext", "1.0.0") is None
        assert cat.revocation_for(None, CODE_KEY, "1.0.0") is None

    def test_listing_hides_revoked_and_untrusted_data(self, monkeypatch):
        index = cat.build_index(
            index_doc(
                data_entry(),
                data_entry(key="community-alice--soc2", version="1.0.0"),
                code_entry(PUBLIC),
                revoked=[
                    {
                        "key": "community-alice--soc2",
                        "reason": "r",
                        "revoked_at": "2026-12-01T00:00:00Z",
                    }
                ],
            )
        )

        def keys(payload):
            return [i["key"] for i in payload["items"]]

        kw = {"status": "ok", "stale": False, "fetched_at": None, "installed": {}, "publishers": {}}
        from app.core import extension_signing

        # A build with no community key (a fork that emptied the map).
        monkeypatch.setattr(extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
        payload = cat.listing(URL, index, **kw)
        assert payload["data_tier_available"] is False
        assert keys(payload) == [CODE_KEY]

        trust_community_key(monkeypatch, make_keypair()[1])
        payload = cat.listing(URL, index, **kw)
        assert payload["data_tier_available"] is True
        assert keys(payload) == [DATA_KEY, CODE_KEY]
        assert payload["repo_url"] == COMMUNITY_REPO_URL

    def test_the_shipped_build_lists_data_entries(self):
        """Core ships the community library's key, so data packs are listed."""
        index = cat.build_index(index_doc(data_entry(), code_entry(PUBLIC)))
        kw = {"status": "ok", "stale": False, "fetched_at": None, "installed": {}, "publishers": {}}
        payload = cat.listing(URL, index, **kw)
        assert payload["data_tier_available"] is True
        assert [i["key"] for i in payload["items"]] == [DATA_KEY, CODE_KEY]

    def test_disabled_listing(self):
        payload = cat.disabled_listing()
        assert payload["enabled"] is False and payload["items"] == []


# ---------------------------------------------------------------------------
# Bundle checks
# ---------------------------------------------------------------------------


@pytest.fixture
def keys(monkeypatch):
    community, community_pub = make_keypair()
    bob, bob_pub = make_keypair()
    trust_community_key(monkeypatch, community_pub)
    trust_publisher_key(monkeypatch, "bob", bob_pub)
    return {"community": community, "bob": bob, "bob_pub": bob_pub}


def data_bundle(private, key: str = DATA_KEY) -> bytes:
    files = {"content/pack.json": json.dumps({"Cards": []}).encode()}
    return build_teax(private, files=files, key=key, version="1.2.0")


class TestBundleRefusal:
    def test_a_matching_data_bundle(self, keys):
        assert cat.bundle_refusal(data_entry(), data_bundle(keys["community"])) is None

    def test_a_matching_code_bundle(self, keys):
        raw = data_bundle(keys["bob"], key=CODE_KEY)
        assert cat.bundle_refusal(code_entry(keys["bob_pub"]), raw) is None

    def test_another_key(self, keys):
        raw = data_bundle(keys["community"], key="community-alice--other")
        assert cat.bundle_refusal(data_entry(), raw) == cat.BUNDLE_KEY_MISMATCH

    def test_a_data_entry_signed_by_a_publisher(self, keys):
        assert (
            cat.bundle_refusal(data_entry(), data_bundle(keys["bob"])) == cat.BUNDLE_TIER_MISMATCH
        )

    def test_a_code_entry_signed_by_the_community_key(self, keys):
        raw = data_bundle(keys["community"], key=CODE_KEY)
        assert cat.bundle_refusal(code_entry(keys["bob_pub"]), raw) == cat.BUNDLE_TIER_MISMATCH

    def test_a_code_entry_of_another_publisher(self, keys, monkeypatch):
        carol, carol_pub = make_keypair()
        from app.config import settings

        monkeypatch.setattr(
            settings, "EXTENSION_LOCAL_PUBLIC_KEYS", f"bob={keys['bob_pub']},carol={carol_pub}"
        )
        raw = data_bundle(carol, key=CODE_KEY)
        assert cat.bundle_refusal(code_entry(keys["bob_pub"]), raw) == cat.BUNDLE_TIER_MISMATCH

    @pytest.mark.parametrize(
        "raw", [b"not a zip", b"PK\x03\x04broken"], ids=["not-a-zip", "broken-zip-header"]
    )
    def test_unreadable_bytes(self, keys, raw):
        assert cat.bundle_refusal(data_entry(), raw) == cat.BUNDLE_TIER_MISMATCH


# ---------------------------------------------------------------------------
# Against a server
# ---------------------------------------------------------------------------


def bundle_at(key: str, version: str) -> str:
    return cat.bundle_url(URL, key, version)


@pytest.fixture
def server(monkeypatch, db) -> FakeLibrary:
    library = FakeLibrary().install(monkeypatch)
    library.count_sessions(monkeypatch, db)
    return library


def publish(server: FakeLibrary, raw: bytes, entry: dict[str, Any], **index_kw: Any):
    entry = {**entry, "sha256": hashlib.sha256(raw).hexdigest(), "size": len(raw)}
    server.serve(bundle_at(entry["key"], entry["version"]), raw)
    server.serve(URL, raw_index(entry, **index_kw))
    return entry


class TestCatalogue:
    async def test_disabled(self, server):
        payload = await cat.catalogue("", refresh=False)
        assert payload["enabled"] is False
        assert server.requested == []

    async def test_fetches_caches_and_serves_the_cache(self, server, keys, db):
        publish(server, data_bundle(keys["community"]), data_entry())
        payload = await cat.catalogue(URL, refresh=False)
        assert payload["status"] == "ok" and payload["stale"] is False
        assert [i["key"] for i in payload["items"]] == [DATA_KEY]
        assert payload["fetched_at"] is not None
        assert server.open_at_request == [0]

        again = await cat.catalogue(URL, refresh=False)
        assert again["items"] == payload["items"]
        assert len(server.requested) == 1
        await cat.catalogue(URL, refresh=True)
        assert len(server.requested) == 2

        cached = await cat.revocations(db, URL)
        assert cached.entry(DATA_KEY) is not None
        assert await cat.revocations(db, "https://other.example/index.json") is None
        assert await cat.revocations(db, "") is None

    async def test_an_old_cache_is_fetched_again(self, server, keys, db, monkeypatch):
        publish(server, data_bundle(keys["community"]), data_entry())
        await cat.catalogue(URL, refresh=False)
        monkeypatch.setattr(cat, "CACHE_TTL", timedelta(seconds=-1))
        await cat.catalogue(URL, refresh=False)
        assert len(server.requested) == 2

    async def test_unreachable_serves_the_last_good_copy(self, server, keys):
        publish(server, data_bundle(keys["community"]), data_entry())
        await cat.catalogue(URL, refresh=False)
        server.routes[URL] = (500, b"", {})
        payload = await cat.catalogue(URL, refresh=True)
        assert payload["status"] == "unreachable" and payload["stale"] is True
        assert [i["key"] for i in payload["items"]] == [DATA_KEY]

    async def test_unreachable_without_a_cache(self, server):
        payload = await cat.catalogue(URL, refresh=False)
        assert payload["status"] == "unreachable" and payload["stale"] is False
        assert payload["items"] == []

    async def test_an_invalid_index(self, server):
        server.serve(URL, b"<html>")
        payload = await cat.catalogue(URL, refresh=False)
        assert payload["status"] == "invalid"

    async def test_an_index_over_the_cap(self, server, monkeypatch):
        monkeypatch.setattr(cat, "MAX_INDEX_BYTES", 10)
        server.serve(URL, raw_index(data_entry()))
        payload = await cat.catalogue(URL, refresh=False)
        assert payload["status"] == "invalid"

    async def test_installed_versions_are_shown(self, server, keys, db):
        from app.models.extension import Extension

        db.add(
            Extension(
                key=DATA_KEY,
                name="ISO",
                version="1.0.0",
                status="installed",
                enabled=True,
                capabilities=["content"],
                manifest={},
            )
        )
        await db.flush()
        publish(server, data_bundle(keys["community"]), data_entry())
        payload = await cat.catalogue(URL, refresh=False)
        (item,) = payload["items"]
        assert item["installed_version"] == "1.0.0" and item["update_available"] is True


class TestDownload:
    async def refused(self, key: str = DATA_KEY, url: str = URL) -> str:
        with pytest.raises(cat.CommunityError) as err:
            await cat.download(url, key)
        return err.value.code

    async def test_a_data_pack(self, server, keys, db):
        raw = data_bundle(keys["community"])
        publish(server, raw, data_entry())
        got = await cat.download(URL, DATA_KEY)
        assert got.data == raw
        assert got.filename == f"{DATA_KEY}-1.2.0.teax"
        assert server.requested == [URL, bundle_at(DATA_KEY, "1.2.0")]
        assert server.open_at_request == [0, 0]
        # The fresh index was cached on the way.
        assert (await cat.revocations(db, URL)).entry(DATA_KEY) is not None

    async def test_a_code_extension(self, server, keys):
        raw = data_bundle(keys["bob"], key=CODE_KEY)
        publish(server, raw, code_entry(keys["bob_pub"]))
        assert (await cat.download(URL, CODE_KEY)).data == raw

    async def test_disabled(self, server):
        assert await self.refused(url="") == cat.DISABLED
        assert server.requested == []

    async def test_index_unreachable(self, server):
        assert await self.refused() == cat.UNREACHABLE

    async def test_an_invalid_index_is_unreachable(self, server):
        server.serve(URL, b"nope")
        assert await self.refused() == cat.UNREACHABLE

    async def test_not_listed(self, server, keys):
        publish(server, data_bundle(keys["community"]), data_entry())
        assert await self.refused("community-alice--other") == cat.NOT_LISTED

    async def test_revoked_version(self, server, keys):
        stamp = "2026-12-01T00:00:00Z"
        publish(
            server,
            data_bundle(keys["community"]),
            data_entry(),
            revoked=[{"key": DATA_KEY, "versions": ["1.2.0"], "reason": "r", "revoked_at": stamp}],
        )
        assert await self.refused() == cat.REVOKED
        assert len(server.requested) == 1

    async def test_revoked_and_withdrawn(self, server):
        stamp = "2026-12-01T00:00:00Z"
        server.serve(
            URL, raw_index(revoked=[{"key": DATA_KEY, "reason": "r", "revoked_at": stamp}])
        )
        assert await self.refused() == cat.REVOKED

    async def test_no_community_key(self, server, keys, monkeypatch):
        publish(server, data_bundle(keys["community"]), data_entry())
        from app.core import extension_signing

        monkeypatch.setattr(extension_signing, "DEFAULT_COMMUNITY_PUBLIC_KEYS", {})
        assert await self.refused() == cat.DATA_TIER_UNAVAILABLE
        assert len(server.requested) == 1  # the index only, never the bundle

    async def test_untrusted_publisher(self, server, keys, monkeypatch):
        from app.config import settings

        publish(server, data_bundle(keys["bob"], key=CODE_KEY), code_entry(keys["bob_pub"]))
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        assert await self.refused(CODE_KEY) == cat.PUBLISHER_NOT_TRUSTED

    async def test_publisher_key_mismatch(self, server, keys):
        other = make_keypair()[1]
        publish(server, data_bundle(keys["bob"], key=CODE_KEY), code_entry(other))
        assert await self.refused(CODE_KEY) == cat.PUBLISHER_KEY_MISMATCH

    async def test_incompatible(self, server, keys):
        publish(server, data_bundle(keys["community"]), data_entry(core_min="999.0.0"))
        assert await self.refused() == cat.INCOMPATIBLE

    async def test_bundle_unreachable(self, server, keys):
        entry = publish(server, data_bundle(keys["community"]), data_entry())
        del server.routes[bundle_at(DATA_KEY, entry["version"])]
        assert await self.refused() == cat.BUNDLE_UNREACHABLE

    async def test_bundle_larger_than_listed(self, server, keys):
        raw = data_bundle(keys["community"])
        publish(server, raw, data_entry())
        server.serve(bundle_at(DATA_KEY, "1.2.0"), raw + b"x")
        assert await self.refused() == cat.BUNDLE_TOO_LARGE

    async def test_bundle_shorter_than_listed(self, server, keys):
        raw = data_bundle(keys["community"])
        publish(server, raw, data_entry())
        server.serve(bundle_at(DATA_KEY, "1.2.0"), raw[:-1])
        assert await self.refused() == cat.BUNDLE_CHECKSUM

    async def test_checksum_mismatch(self, server, keys):
        raw = data_bundle(keys["community"])
        entry = {**data_entry(), "sha256": "0" * 64, "size": len(raw)}
        server.serve(bundle_at(DATA_KEY, "1.2.0"), raw)
        server.serve(URL, raw_index(entry))
        assert await self.refused() == cat.BUNDLE_CHECKSUM

    async def test_bundle_for_another_key(self, server, keys):
        raw = data_bundle(keys["community"], key="community-alice--other")
        publish(server, raw, data_entry())
        assert await self.refused() == cat.BUNDLE_KEY_MISMATCH

    async def test_bundle_signed_by_the_wrong_tier(self, server, keys):
        publish(server, data_bundle(keys["bob"]), data_entry())
        assert await self.refused() == cat.BUNDLE_TIER_MISMATCH


class TestCommunityError:
    def test_message_and_detail(self):
        assert cat.CommunityError(cat.REVOKED).message == cat.MESSAGES[cat.REVOKED]
        assert cat.CommunityError(cat.REVOKED, "Reason: x").message.endswith(" Reason: x")
        assert "refused" in cat.CommunityError("unknown").message

    def test_every_refusal_has_a_status_and_a_message(self):
        assert set(cat.STATUS) == set(cat.MESSAGES)


def test_fresh_cache_window():
    now = datetime.now(timezone.utc)
    assert cat._is_fresh(cat.Cached(cat.Index(), now.isoformat()))
    assert not cat._is_fresh(cat.Cached(cat.Index(), (now - timedelta(hours=1)).isoformat()))
    assert not cat._is_fresh(cat.Cached(cat.Index(), "garbage"))
    assert not cat._is_fresh(cat.Cached(cat.Index(), None))
    assert not cat._is_fresh(None)


async def test_a_hostile_redirect_with_a_malformed_port_is_unreachable(monkeypatch):
    """The security review's proof: a Location whose port httpx cannot parse
    raised ``httpx.InvalidURL``, which is not an ``HTTPError`` and escaped
    every except clause (a 500 on the catalogue route)."""
    import httpx

    from app.services import language_catalogue as lc

    def redirect(_request):
        return httpx.Response(
            302, headers={"location": "https://catalogue.example:x9/dist/index.json"}
        )

    monkeypatch.setattr(
        lc,
        "_client",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(redirect), follow_redirects=False),
    )
    with pytest.raises(cat.CommunityError) as err:
        await cat.fetch_index(URL)
    assert err.value.code == cat.UNREACHABLE
