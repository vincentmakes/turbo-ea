"""Exact edges of the community catalogue: every boundary, message and field
the broader tests in ``test_community_catalog.py`` cover only loosely."""

from __future__ import annotations

import io
import json
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from sqlalchemy.exc import IntegrityError

from app.config import APP_VERSION, COMMUNITY_REPO_URL
from app.models.extension import Extension
from app.services import catalogue_common as cc
from app.services.extensions import community_catalog as cat
from app.services.extensions.bundle import COMMUNITY_CAPABILITIES
from tests.language_library import FakeLibrary
from tests.services.test_community_catalog import (
    CODE_KEY,
    DATA_KEY,
    PUBLIC,
    URL,
    code_entry,
    data_bundle,
    data_entry,
    index_doc,
    publish,
    raw_index,
)
from tests.teax_helpers import make_keypair, trust_community_key, trust_publisher_key

STAMP = "2026-12-01T00:00:00Z"


@pytest.fixture
def keys(monkeypatch):
    community, community_pub = make_keypair()
    bob, bob_pub = make_keypair()
    trust_community_key(monkeypatch, community_pub)
    trust_publisher_key(monkeypatch, "bob", bob_pub)
    return {"community": community, "bob": bob, "bob_pub": bob_pub}


@pytest.fixture
def server(monkeypatch, db) -> FakeLibrary:
    library = FakeLibrary().install(monkeypatch)
    library.count_sessions(monkeypatch, db)
    return library


def parsed_data_entry(**kw: Any) -> dict[str, Any]:
    entry = cat.parse_entry(data_entry(**kw))
    assert entry is not None
    return entry


# ---------------------------------------------------------------------------
# Pure validation
# ---------------------------------------------------------------------------


def test_the_error_carries_its_code_as_its_text():
    assert str(cat.CommunityError(cat.REVOKED)) == cat.REVOKED
    assert cat.CommunityError(cat.REVOKED).args == (cat.REVOKED,)


class TestIsText:
    def test_exactly_the_maximum_length(self):
        assert cat._is_text("abcde", 5) is True
        assert cat._is_text("abcdef", 5) is False

    def test_a_newline_does_not_end_the_check(self):
        assert cat._is_text("a\nb\tc", 10, multiline=True) is True
        assert cat._is_text("a\nb\u202ec", 10, multiline=True) is False
        assert cat._is_text("a\nb\x07c", 10, multiline=True) is False

    def test_a_surrogate_is_refused(self):
        assert cat._is_text("a\ud800b", 10) is False
        assert cat._is_text("a\ud800b", 10, multiline=True) is False


def test_a_version_of_exactly_the_maximum_length():
    version = "1.0.0-" + "a" * (cat.MAX_VERSION_LENGTH - 6)
    assert len(version) == cat.MAX_VERSION_LENGTH
    assert cat.is_version(version) is True
    assert cat.is_version(version + "b") is False


def test_a_public_key_with_a_stray_character_is_refused():
    assert cat.raw_public_key(PUBLIC) is not None
    assert cat.raw_public_key(PUBLIC[:10] + "!" + PUBLIC[10:]) is None


class TestParseEntryEdges:
    def test_a_publisher_that_is_not_a_string(self):
        assert cat.parse_entry(data_entry(publisher=1)) is None

    def test_every_data_capability_at_once(self):
        caps = sorted(COMMUNITY_CAPABILITIES)
        assert parsed_data_entry(capabilities=caps)["capabilities"] == caps

    def test_the_smallest_size(self):
        assert parsed_data_entry(size=1)["size"] == 1
        assert cat.parse_entry(data_entry(size=0)) is None


class TestRevocationRows:
    def test_exactly_the_maximum_number_of_versions(self):
        versions = [f"1.0.{n}" for n in range(cat.MAX_REVOKED_VERSIONS)]
        row = {"key": DATA_KEY, "versions": versions, "reason": "r", "revoked_at": STAMP}
        assert cat.parse_revocation(row)["versions"] == versions
        assert cat.parse_revocation({**row, "versions": [*versions, "9.9.9"]}) is None

    def test_a_reason_may_span_lines(self):
        reason = "Line one.\nLine two."
        row = {"key": DATA_KEY, "reason": reason, "revoked_at": STAMP}
        assert cat.parse_revocation(row)["reason"] == reason
        publisher_row = {"publisher": "alice", "reason": reason, "revoked_at": STAMP}
        assert cat.parse_publisher_revocation(publisher_row)["reason"] == reason


class TestIndexLimits:
    def test_build_index_reads_only_the_first_entries(self, monkeypatch):
        monkeypatch.setattr(cat, "MAX_ENTRIES", 1)
        doc = index_doc(data_entry(), data_entry(key="community-alice--two"))
        assert [e["key"] for e in cat.build_index(doc).extensions] == [DATA_KEY]

    def test_build_index_reads_only_the_first_revocations(self, monkeypatch):
        monkeypatch.setattr(cat, "MAX_REVOCATIONS", 1)
        doc = index_doc(
            revoked=[
                {"key": DATA_KEY, "reason": "a", "revoked_at": STAMP},
                {"key": "community-alice--two", "reason": "b", "revoked_at": STAMP},
            ],
            revoked_publishers=[
                {"publisher": "alice", "reason": "a", "revoked_at": STAMP},
                {"publisher": "carol", "reason": "b", "revoked_at": STAMP},
            ],
        )
        index = cat.build_index(doc)
        assert [r["key"] for r in index.revoked] == [DATA_KEY]
        assert [r["publisher"] for r in index.revoked_publishers] == ["alice"]

    def test_exactly_the_maximum_number_of_entries(self, monkeypatch):
        monkeypatch.setattr(cat, "MAX_ENTRIES", 1)
        assert [e["key"] for e in cat.parse_index(raw_index(data_entry())).extensions] == [DATA_KEY]
        with pytest.raises(cat.CommunityError) as err:
            cat.parse_index(raw_index(data_entry(), data_entry(key="community-alice--two")))
        assert err.value.code == cat.INDEX_INVALID

    def test_exactly_the_maximum_number_of_revocations(self, monkeypatch):
        monkeypatch.setattr(cat, "MAX_REVOCATIONS", 1)
        row = {"key": DATA_KEY, "reason": "a", "revoked_at": STAMP}
        assert len(cat.parse_index(raw_index(revoked=[row])).revoked) == 1

    def test_the_publisher_revocations_must_be_a_list(self):
        with pytest.raises(cat.CommunityError) as err:
            cat.parse_index(raw_index(revoked_publishers="alice"))
        assert err.value.code == cat.INDEX_INVALID

    def test_both_revocation_lists_may_be_absent(self):
        doc = index_doc(data_entry())
        del doc["revoked"], doc["revoked_publishers"]
        index = cat.parse_index(json.dumps(doc).encode())
        assert index.revoked == [] and index.revoked_publishers == []


def test_an_entry_needing_exactly_this_version_is_compatible():
    assert cat._compatible(APP_VERSION) is True


# ---------------------------------------------------------------------------
# Annotation and listing
# ---------------------------------------------------------------------------


def annotated(entry: dict[str, Any], repo: str | None = COMMUNITY_REPO_URL) -> dict[str, Any]:
    return cat.annotate(entry, installed={}, publishers={}, repo_url=repo)


class TestAnnotate:
    def test_a_data_entry_links_to_its_own_folder(self):
        item = annotated(parsed_data_entry())
        assert item["source_url"] == f"{COMMUNITY_REPO_URL}/tree/main/extensions/alice/iso"
        assert item["description"] == "Line one.\nLine two."
        assert item["publisher_key"] is None
        assert item["publisher_key_fingerprint"] is None

    def test_a_key_that_does_not_split_links_to_the_publisher_folder(self):
        item = annotated({**parsed_data_entry(), "key": "unscoped"})
        assert item["source_url"] == f"{COMMUNITY_REPO_URL}/tree/main/extensions/alice/"

    def test_the_report_title_quotes_a_slash(self):
        item = annotated({**parsed_data_entry(), "key": "a/b"})
        assert item["report_url"] == (
            f"{COMMUNITY_REPO_URL}/issues/new?template=report.yml&title=Report%3A%20a%2Fb%201.2.0"
        )

    def test_a_code_entry_shows_its_key_and_fingerprint(self):
        entry = cat.parse_entry(code_entry(PUBLIC))
        item = annotated(entry)
        assert item["publisher_key"] == PUBLIC
        assert item["publisher_key_fingerprint"] == cat.fingerprint(PUBLIC)
        assert item["publisher_key_fingerprint"] is not None

    def test_a_data_entry_never_shows_a_key_it_carries(self):
        item = annotated({**parsed_data_entry(), "publisher_key": PUBLIC})
        assert item["publisher_key"] is None
        assert item["publisher_key_fingerprint"] is None
        assert item["trust_line"] is None

    @pytest.mark.parametrize("source", ["server", "app"])
    def test_a_code_entry_says_where_its_publisher_was_trusted(self, source):
        item = cat.annotate(
            cat.parse_entry(code_entry(PUBLIC)),
            installed={},
            publishers={"bob": PUBLIC},
            repo_url=None,
            sources={"bob": source},
        )
        assert item["publisher_trust"] == "trusted"
        assert item["publisher_trust_source"] == source

    def test_a_mismatched_key_still_names_its_source(self):
        item = cat.annotate(
            cat.parse_entry(code_entry(PUBLIC)),
            installed={},
            publishers={"bob": make_keypair()[1]},
            repo_url=None,
            sources={"bob": "app"},
        )
        assert item["publisher_trust"] == "key_mismatch"
        assert item["publisher_trust_source"] == "app"

    def test_no_source_without_trust_or_on_a_data_entry(self):
        assert annotated(cat.parse_entry(code_entry(PUBLIC)))["publisher_trust_source"] is None
        data = cat.annotate(
            parsed_data_entry(),
            installed={},
            publishers={"alice": PUBLIC},
            repo_url=None,
            sources={"alice": "server"},
        )
        assert data["publisher_trust_source"] is None


class TestListing:
    def items(self, monkeypatch, **index_kw: Any) -> list[str]:
        trust_community_key(monkeypatch, make_keypair()[1])
        other = data_entry(key="community-carol--other", publisher="carol")
        index = cat.build_index(index_doc(data_entry(), other, **index_kw))
        payload = cat.listing(
            URL,
            index,
            status="ok",
            stale=False,
            fetched_at=None,
            installed={},
            publishers={},
        )
        return [i["key"] for i in payload["items"]]

    def test_a_revoked_version_is_left_out(self, monkeypatch):
        row = {"key": DATA_KEY, "versions": ["1.2.0"], "reason": "r", "revoked_at": STAMP}
        assert self.items(monkeypatch, revoked=[row]) == ["community-carol--other"]

    def test_a_revoked_publisher_is_left_out(self, monkeypatch):
        row = {"publisher": "alice", "reason": "r", "revoked_at": STAMP}
        assert self.items(monkeypatch, revoked_publishers=[row]) == ["community-carol--other"]

    def test_the_items_link_to_the_repository(self, monkeypatch):
        trust_community_key(monkeypatch, make_keypair()[1])
        index = cat.build_index(index_doc(data_entry()))
        payload = cat.listing(
            URL, index, status="ok", stale=False, fetched_at=None, installed={}, publishers={}
        )
        (item,) = payload["items"]
        assert item["source_url"].startswith(f"{COMMUNITY_REPO_URL}/tree/main/")


def test_the_disabled_listing_is_exactly_empty():
    assert cat.disabled_listing() == {
        "enabled": False,
        "status": "ok",
        "stale": False,
        "fetched_at": None,
        "repo_url": None,
        "data_tier_available": False,
        "in_app_trust": False,
        "items": [],
    }


# ---------------------------------------------------------------------------
# The cache
# ---------------------------------------------------------------------------


async def test_a_cache_stamp_that_is_not_text_is_dropped(db):
    payload = {"data": {"url": URL, **cat.Index().as_dict()}, "fetched_at": 5}
    await cc.set_cached_remote(db, {cat.CACHE_KEY: payload})
    await db.flush()
    cached = await cat.read_cached(db, URL)
    assert cached is not None and cached.fetched_at is None


def test_a_cache_exactly_as_old_as_its_lifetime_is_stale(monkeypatch):
    now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)

    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return now

    monkeypatch.setattr(cat, "datetime", Frozen)
    at_limit = cat.Cached(cat.Index(), (now - cat.CACHE_TTL).isoformat())
    just_inside = cat.Cached(cat.Index(), (now - cat.CACHE_TTL + timedelta(seconds=1)).isoformat())
    assert cat._is_fresh(at_limit) is False
    assert cat._is_fresh(just_inside) is True


async def test_a_lost_cache_race_stamps_nothing(server, monkeypatch):
    async def collide(*_args: Any, **_kwargs: Any) -> str:
        raise IntegrityError("INSERT", {}, Exception("duplicate"))

    monkeypatch.setattr(cat, "write_cached", collide)
    assert await cat._store(URL, cat.Index()) is None


async def test_a_removed_extension_is_not_installed(db):
    for key, status in ((DATA_KEY, "removed"), ("community-alice--two", "installed")):
        db.add(
            Extension(
                key=key,
                name="ISO",
                version="1.0.0",
                status=status,
                enabled=True,
                capabilities=["content"],
                manifest={},
            )
        )
    await db.flush()
    assert await cat.installed_versions(db) == {"community-alice--two": "1.0.0"}


class TestCatalogueFromTheCache:
    async def test_a_fresh_cache_keeps_its_stamp_and_repository(self, server, keys):
        publish(server, data_bundle(keys["community"]), data_entry())
        first = await cat.catalogue(URL, refresh=False)
        again = await cat.catalogue(URL, refresh=False)
        assert len(server.requested) == 1
        assert again["fetched_at"] == first["fetched_at"]
        assert again["fetched_at"] is not None
        assert first["repo_url"] == COMMUNITY_REPO_URL


# ---------------------------------------------------------------------------
# Bundle checks and the download
# ---------------------------------------------------------------------------


def rewritten(raw: bytes, **replace: bytes) -> bytes:
    """``raw`` with the named members (``manifest_sig=...``) replaced."""
    names = {k.replace("_", "."): v for k, v in replace.items()}
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(raw)) as src, zipfile.ZipFile(out, "w") as dst:
        for info in src.infolist():
            dst.writestr(info.filename, names.get(info.filename, src.read(info.filename)))
    return out.getvalue()


def member_size(raw: bytes, name: str) -> int:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        return zf.getinfo(name).file_size


class TestBundleRefusalEdges:
    def test_a_manifest_of_exactly_the_cap(self, keys, monkeypatch):
        raw = data_bundle(keys["community"])
        monkeypatch.setattr(cat, "MAX_INDEX_BYTES", member_size(raw, "manifest.json"))
        assert cat.bundle_refusal(data_entry(), raw) is None
        monkeypatch.setattr(cat, "MAX_INDEX_BYTES", member_size(raw, "manifest.json") - 1)
        assert cat.bundle_refusal(data_entry(), raw) == cat.BUNDLE_TIER_MISMATCH

    def test_a_signature_of_exactly_the_cap(self, keys, monkeypatch):
        raw = data_bundle(keys["community"])
        monkeypatch.setattr(cat, "_MAX_SIGNATURE_BYTES", member_size(raw, "manifest.sig"))
        assert cat.bundle_refusal(data_entry(), raw) is None

    def test_a_signature_byte_outside_ascii_is_read_not_raised(self, keys):
        raw = data_bundle(keys["community"], key="community-alice--other")
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            sig = zf.read("manifest.sig")
        bad = rewritten(raw, manifest_sig=b"\xff" + sig)
        # The key is compared before the signature is read for its signer.
        assert cat.bundle_refusal(data_entry(), bad) == cat.BUNDLE_KEY_MISMATCH


class TestDownloadRevocation:
    async def refused(self, key: str) -> str:
        with pytest.raises(cat.CommunityError) as err:
            await cat.download(URL, key)
        return err.value.code

    async def test_an_unlisted_pack_of_a_revoked_publisher(self, server, keys):
        row = {"publisher": "alice", "reason": "r", "revoked_at": STAMP}
        server.serve(URL, raw_index(revoked_publishers=[row]))
        assert await self.refused("community-alice--gone") == cat.REVOKED
        assert await self.refused("community-carol--gone") == cat.NOT_LISTED

    async def test_a_listed_pack_of_a_revoked_publisher(self, server, keys):
        row = {"publisher": "alice", "reason": "r", "revoked_at": STAMP}
        publish(server, data_bundle(keys["community"]), data_entry(), revoked_publishers=[row])
        assert await self.refused(DATA_KEY) == cat.REVOKED
        assert len(server.requested) == 1


def test_a_code_entry_key_is_kept(keys):
    """The code tier is matched on its own prefix (a sanity anchor for the
    data-tier annotate test above)."""
    entry = cat.parse_entry(code_entry(keys["bob_pub"]))
    assert annotated(entry)["source_url"].endswith("/bob/jira")
    assert entry["key"] == CODE_KEY
