"""The community extension catalogue: read its index, annotate it, install from it.

The community repository (``EXTENSION_COMMUNITY_URL``, by default the
``index.json`` on the ``dist`` branch of
``vincentmakes/turbo-ea-community-extensions``) publishes extensions written
by the community and **not built or reviewed by the project**. Two tiers:

* ``data`` — ``community-<publisher>--<name>``, content and metamodel only,
  signed by the repository's pipeline with the baked-in community key
  (``extension_signing.DEFAULT_COMMUNITY_PUBLIC_KEYS``); held to the data-only
  limits by ``bundle.community_problems`` at install and at every boot, and
  applied append-only.
* ``code`` — ``local-<publisher>--<name>``, signed by its author; installs
  only once the publisher's key is trusted: listed as ``<publisher>=<key>`` in
  ``EXTENSION_LOCAL_PUBLIC_KEYS``, or trusted on the Extensions page
  (``publisher_trust``).

Everything read from the network here is untrusted, and the rules are the
community language library's (``language_catalogue``), whose download helper
(:func:`language_catalogue.fetch_limited`) this module reuses: https only, no
redirect to another host or port, a timeout per operation and in total, no
compressed body, a size cap counted while the bytes stream.

* The index is validated field by field (:func:`parse_entry`): a bad entry is
  dropped, a key listed twice is dropped altogether, and a file that is not an
  index is an error the UI shows beside the last good copy.
* Nothing in the index steers a download: a bundle's URL is derived from the
  configured index URL and the entry's checked key and version
  (:func:`bundle_url`), and the bytes must match the entry's ``sha256`` and
  ``size``.
* The last good index is cached in its own ``catalogue_cache`` row. Revocation
  questions (the Installed tab, a manual upload, the daily check) read that
  cache and never the network.
* No database session is held across a download: the orchestrators open short
  sessions of their own around the network calls.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import hashlib
import io
import json
import logging
import re
import unicodedata
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlsplit, urlunsplit

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import (
    APP_VERSION,
    COMMUNITY_REPO_URL,
    DEFAULT_EXTENSION_COMMUNITY_URL,
    settings,
)
from app.core.extension_signing import (
    PUBLISHER_PATTERN,
    community_public_keys,
    identify_bundle_signer,
    publisher_public_keys,
    trusted_publishers,
)
from app.models.extension import Extension
from app.services import catalogue_common as cc
from app.services import language_catalogue as lc
from app.services import language_pack as lp
from app.services.extensions.bundle import (
    COMMUNITY_CAPABILITIES,
    COMMUNITY_KEY_PREFIX,
    HIDDEN_CHARACTERS,
    LOCAL_KEY_PREFIX,
    MANIFEST_NAME,
    SIGNATURE_NAME,
    VALID_CAPABILITIES,
    key_origin,
    split_scoped_key,
)
from app.services.extensions.store_catalog import parsed_version, store_update_available

logger = logging.getLogger(__name__)

CACHE_KEY = "community_extensions"
INDEX_FORMAT = "turbo-ea-community-extensions-index"
INDEX_FORMAT_VERSION = 1

MAX_INDEX_BYTES = 2 * 1024 * 1024
MAX_ENTRIES = 2000
MAX_REVOCATIONS = 2000
MAX_DATA_BUNDLE_BYTES = 5 * 1024 * 1024
#: A code entry's bundle, downloaded on the say-so of a catalogue entry. Far
#: below the manual-upload cap (``bundle.MAX_BUNDLE_BYTES``): an index entry
#: must not be able to make an instance pull hundreds of megabytes.
MAX_CODE_BUNDLE_BYTES = 20 * 1024 * 1024
MAX_NAME_LENGTH = 100
MAX_SUMMARY_LENGTH = 160
MAX_DESCRIPTION_LENGTH = 2000
MAX_REASON_LENGTH = 300
MAX_VERSION_LENGTH = 32
MAX_REVOKED_VERSIONS = 100
#: The catalogue route downloads the index again once the cached copy is older
#: than this (or when asked to refresh); in between it serves the cache.
CACHE_TTL = timedelta(minutes=10)

TIER_DATA = "data"
TIER_CODE = "code"

# Refusal codes: machine-readable, returned beside the plain-English ``message``
# (:data:`MESSAGES`) that the frontend shows as is.
DISABLED = "community_disabled"
NOT_LISTED = "not_in_catalogue"
REVOKED = "revoked"
INCOMPATIBLE = "incompatible_core"
PUBLISHER_NOT_TRUSTED = "publisher_not_trusted"
PUBLISHER_KEY_MISMATCH = "publisher_key_mismatch"
DATA_TIER_UNAVAILABLE = "data_tier_unavailable"
UNREACHABLE = "catalogue_unreachable"
BUNDLE_UNREACHABLE = "bundle_unreachable"
BUNDLE_TOO_LARGE = "bundle_too_large"
BUNDLE_CHECKSUM = "bundle_checksum_mismatch"
BUNDLE_KEY_MISMATCH = "bundle_key_mismatch"
BUNDLE_TIER_MISMATCH = "bundle_tier_mismatch"
# Index-level failures, reported as the catalogue's ``status``.
INDEX_TOO_LARGE = "catalogue_too_large"
INDEX_INVALID = "catalogue_invalid"

#: The HTTP status a route answers each refusal with.
STATUS = {
    DISABLED: 404,
    NOT_LISTED: 404,
    REVOKED: 409,
    INCOMPATIBLE: 409,
    PUBLISHER_NOT_TRUSTED: 409,
    PUBLISHER_KEY_MISMATCH: 409,
    DATA_TIER_UNAVAILABLE: 409,
    UNREACHABLE: 502,
    BUNDLE_UNREACHABLE: 502,
    BUNDLE_TOO_LARGE: 502,
    BUNDLE_CHECKSUM: 502,
    BUNDLE_KEY_MISMATCH: 502,
    BUNDLE_TIER_MISMATCH: 502,
}

#: What each refusal says, in plain English (the API's ``message``).
MESSAGES = {
    DISABLED: "The community extension catalogue is switched off on this instance.",
    NOT_LISTED: "The community catalogue does not list this extension.",
    REVOKED: "This extension has been revoked by the community catalogue.",
    INCOMPATIBLE: "This extension needs a newer version of Turbo EA.",
    PUBLISHER_NOT_TRUSTED: (
        "The publisher of this extension is not trusted here yet: trust it from the "
        "Community section of the Store tab, or add its key to "
        "EXTENSION_LOCAL_PUBLIC_KEYS and restart the backend."
    ),
    PUBLISHER_KEY_MISMATCH: (
        "The key this instance trusts for the publisher differs from the key in the "
        "community catalogue."
    ),
    DATA_TIER_UNAVAILABLE: (
        "This version of Turbo EA has no community signing key, so community data packs "
        "cannot be installed."
    ),
    UNREACHABLE: "The community catalogue could not be reached.",
    BUNDLE_UNREACHABLE: "The extension bundle could not be downloaded.",
    BUNDLE_TOO_LARGE: "The extension bundle is larger than the catalogue says it is.",
    BUNDLE_CHECKSUM: "The downloaded bundle does not match the checksum in the catalogue.",
    BUNDLE_KEY_MISMATCH: "The downloaded bundle is for a different extension.",
    BUNDLE_TIER_MISMATCH: (
        "The downloaded bundle is not signed the way the community catalogue says it is."
    ),
}

_VERSION = re.compile(
    r"^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})"
    r"(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?\Z"
)
_STAMP = re.compile(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\Z")
_SHA256 = re.compile(r"^[0-9a-f]{64}\Z")
#: Characters no catalogue text may hold besides control characters: the
#: one set ``bundle.HIDDEN_CHARACTERS`` (line / paragraph separators, the
#: zero-width and directional marks, bidi embeddings, overrides and isolates,
#: the byte-order mark).
_HIDDEN = HIDDEN_CHARACTERS


class CommunityError(Exception):
    """A refusal with a code from this module (see :data:`STATUS`)."""

    def __init__(self, code: str, detail: str | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.detail = detail

    @property
    def status(self) -> int:
        """The HTTP status a route answers with."""
        return STATUS.get(self.code, 502)

    @property
    def message(self) -> str:
        base = MESSAGES.get(self.code, "The community catalogue refused the request.")
        return f"{base} {self.detail}" if self.detail else base


# ---------------------------------------------------------------------------
# Validation of the index (pure)
# ---------------------------------------------------------------------------


def _is_text(value: Any, max_length: int, *, multiline: bool = False) -> bool:
    """A non-empty, trimmed string of at most ``max_length`` characters with no
    control or bidi-override character (a newline or tab only when
    ``multiline``)."""
    if not isinstance(value, str) or not value.strip() or len(value) > max_length:
        return False
    if value != value.strip():
        return False
    for ch in value:
        if multiline and ch in "\n\t":
            continue
        if unicodedata.category(ch) in ("Cc", "Cs") or ch in _HIDDEN:
            return False
    return True


def is_version(value: Any) -> bool:
    return (
        isinstance(value, str) and len(value) <= MAX_VERSION_LENGTH and bool(_VERSION.match(value))
    )


def _is_stamp(value: Any) -> bool:
    return isinstance(value, str) and bool(_STAMP.match(value))


def raw_public_key(value: Any) -> bytes | None:
    """The 32 bytes of a strict-base64 Ed25519 public key, else ``None``."""
    if not isinstance(value, str):
        return None
    try:
        raw = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        return None
    return raw if len(raw) == 32 else None


def parse_entry(raw: Any) -> dict[str, Any] | None:
    """One extension of the index, or ``None`` when anything about it is off.

    Only the fields the app uses are kept, each checked for type, pattern and
    length, and the key, tier and publisher must agree.
    """
    if not isinstance(raw, Mapping):
        return None
    key, tier, publisher = raw.get("key"), raw.get("tier"), raw.get("publisher")
    if tier not in (TIER_DATA, TIER_CODE):
        return None
    if not isinstance(publisher, str) or not PUBLISHER_PATTERN.match(publisher):
        return None
    prefix = COMMUNITY_KEY_PREFIX if tier == TIER_DATA else LOCAL_KEY_PREFIX
    scoped = split_scoped_key(key, prefix)
    if scoped is None or scoped[0] != publisher:
        return None
    if not _is_text(raw.get("name"), MAX_NAME_LENGTH):
        return None
    if not _is_text(raw.get("summary"), MAX_SUMMARY_LENGTH):
        return None
    description = raw.get("description", "")
    if description != "" and not _is_text(description, MAX_DESCRIPTION_LENGTH, multiline=True):
        return None
    version, core_min = raw.get("version"), raw.get("core_min")
    if not is_version(version) or not is_version(core_min):
        return None
    capabilities = raw.get("capabilities")
    if (
        not isinstance(capabilities, list)
        or not capabilities
        or not all(isinstance(c, str) for c in capabilities)
        or len(set(capabilities)) != len(capabilities)
    ):
        return None
    allowed = COMMUNITY_CAPABILITIES if tier == TIER_DATA else VALID_CAPABILITIES
    if not set(capabilities) <= allowed:
        return None
    sha256, size = raw.get("sha256"), raw.get("size")
    if not isinstance(sha256, str) or not _SHA256.match(sha256):
        return None
    cap = MAX_DATA_BUNDLE_BYTES if tier == TIER_DATA else MAX_CODE_BUNDLE_BYTES
    if type(size) is not int or not 0 < size <= cap:
        return None
    if not _is_stamp(raw.get("published_at")):
        return None
    publisher_key = raw.get("publisher_key")
    if tier == TIER_DATA and publisher_key is not None:
        return None
    if tier == TIER_CODE and raw_public_key(publisher_key) is None:
        return None
    return {
        "key": key,
        "tier": tier,
        "publisher": publisher,
        "name": raw["name"],
        "summary": raw["summary"],
        "description": description,
        "version": version,
        "core_min": core_min,
        "capabilities": list(capabilities),
        "sha256": sha256,
        "size": size,
        "published_at": raw["published_at"],
        "publisher_key": publisher_key,
    }


def _is_revocable_key(key: Any) -> bool:
    return split_scoped_key(key, COMMUNITY_KEY_PREFIX) is not None or (
        split_scoped_key(key, LOCAL_KEY_PREFIX) is not None
    )


def parse_revocation(raw: Any) -> dict[str, Any] | None:
    """One ``revoked`` row: ``{key, versions, reason, revoked_at}``, or ``None``."""
    if not isinstance(raw, Mapping) or not _is_revocable_key(raw.get("key")):
        return None
    versions = raw.get("versions")
    if versions is not None and (
        not isinstance(versions, list)
        or not versions
        or len(versions) > MAX_REVOKED_VERSIONS
        or not all(is_version(v) for v in versions)
    ):
        return None
    if not _is_text(raw.get("reason"), MAX_REASON_LENGTH, multiline=True):
        return None
    if not _is_stamp(raw.get("revoked_at")):
        return None
    return {
        "key": raw["key"],
        "versions": list(versions) if versions is not None else None,
        "reason": raw["reason"],
        "revoked_at": raw["revoked_at"],
    }


def parse_publisher_revocation(raw: Any) -> dict[str, Any] | None:
    """One ``revoked_publishers`` row: ``{publisher, reason, revoked_at}``, or ``None``."""
    if not isinstance(raw, Mapping):
        return None
    publisher = raw.get("publisher")
    if not isinstance(publisher, str) or not PUBLISHER_PATTERN.match(publisher):
        return None
    if not _is_text(raw.get("reason"), MAX_REASON_LENGTH, multiline=True):
        return None
    if not _is_stamp(raw.get("revoked_at")):
        return None
    return {"publisher": publisher, "reason": raw["reason"], "revoked_at": raw["revoked_at"]}


@dataclass
class Index:
    """A validated index: the extensions and both revocation lists."""

    extensions: list[dict[str, Any]] = field(default_factory=list)
    revoked: list[dict[str, Any]] = field(default_factory=list)
    revoked_publishers: list[dict[str, Any]] = field(default_factory=list)

    def entry(self, key: str) -> dict[str, Any] | None:
        return next((e for e in self.extensions if e["key"] == key), None)

    def revocation(self, key: str, version: str | None, publisher: str | None) -> str | None:
        """The reason ``key`` (at ``version``) is revoked, else ``None``.

        A row with ``versions: null`` revokes every version; a revoked
        publisher revokes everything it published.
        """
        for row in self.revoked:
            if row["key"] == key and (row["versions"] is None or version in row["versions"]):
                return str(row["reason"])
        if publisher is not None:
            for row in self.revoked_publishers:
                if row["publisher"] == publisher:
                    return str(row["reason"])
        return None

    def as_dict(self) -> dict[str, Any]:
        return {
            "extensions": self.extensions,
            "revoked": self.revoked,
            "revoked_publishers": self.revoked_publishers,
        }


def _validated_list(raw: Any, parse: Any, limit: int) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    return [row for row in (parse(r) for r in raw[:limit]) if row is not None]


def build_index(doc: Mapping[str, Any]) -> Index:
    """Validate every row of a decoded index document; a key listed twice is dropped."""
    entries = _validated_list(doc.get("extensions"), parse_entry, MAX_ENTRIES)
    counts: dict[str, int] = {}
    for e in entries:
        counts[e["key"]] = counts.get(e["key"], 0) + 1
    return Index(
        extensions=[e for e in entries if counts[e["key"]] == 1],
        revoked=_validated_list(doc.get("revoked"), parse_revocation, MAX_REVOCATIONS),
        revoked_publishers=_validated_list(
            doc.get("revoked_publishers"), parse_publisher_revocation, MAX_REVOCATIONS
        ),
    )


def parse_index(data: bytes) -> Index:
    """The index in ``data``. A file that is not one (bad UTF-8 or JSON, a
    duplicate JSON key, the wrong format or version, too many entries) is
    :data:`INDEX_INVALID`; bad rows are dropped."""
    try:
        doc = lp.parse_pack(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError, RecursionError) as exc:
        raise CommunityError(INDEX_INVALID) from exc
    if not isinstance(doc, dict) or doc.get("format") != INDEX_FORMAT:
        raise CommunityError(INDEX_INVALID)
    version = doc.get("format_version")
    if type(version) is not int or version != INDEX_FORMAT_VERSION:
        raise CommunityError(INDEX_INVALID)
    extensions = doc.get("extensions")
    if not isinstance(extensions, list) or len(extensions) > MAX_ENTRIES:
        raise CommunityError(INDEX_INVALID)
    for name in ("revoked", "revoked_publishers"):
        rows = doc.get(name, [])
        if not isinstance(rows, list) or len(rows) > MAX_REVOCATIONS:
            raise CommunityError(INDEX_INVALID)
    return build_index(doc)


def bundle_url(index_url: str, key: str, version: str) -> str:
    """Where the bundle of ``key`` at ``version`` is, derived from the index URL.

    ``…/<dir>/index.json`` → ``…/<dir>/bundles/<key>/<key>-<version>.teax``.
    The key and version are checked first, so they can only be what their
    patterns allow — never a path.
    """
    if not _is_revocable_key(key) or not is_version(version):
        raise CommunityError(NOT_LISTED)
    parts = urlsplit(index_url)
    segments = parts.path.split("/")
    path = "/".join([*segments[:-1], "bundles", key, f"{key}-{version}.teax"])
    return urlunsplit(("https", parts.netloc, path, "", ""))


# ---------------------------------------------------------------------------
# Annotation (pure)
# ---------------------------------------------------------------------------


def fingerprint(public_key: str) -> str | None:
    """SHA-256 of the raw key bytes, lower-case hex in groups of four."""
    raw = raw_public_key(public_key)
    if raw is None:
        return None
    digest = hashlib.sha256(raw).hexdigest()
    return " ".join(digest[i : i + 4] for i in range(0, len(digest), 4))


def publisher_trust(entry: Mapping[str, Any], publishers: Mapping[str, str]) -> str | None:
    """``trusted`` / ``untrusted`` / ``key_mismatch`` for a code entry; ``None`` for data."""
    if entry["tier"] != TIER_CODE:
        return None
    configured = publishers.get(entry["publisher"])
    if configured is None:
        return "untrusted"
    if raw_public_key(configured) != raw_public_key(entry["publisher_key"]):
        return "key_mismatch"
    return "trusted"


def repo_url_for(index_url: str) -> str | None:
    """The repository's web address, known only when the default index is used."""
    return COMMUNITY_REPO_URL if index_url == DEFAULT_EXTENSION_COMMUNITY_URL else None


def _compatible(core_min: str) -> bool:
    running, needed = parsed_version(APP_VERSION), parsed_version(core_min)
    return running is not None and needed is not None and running >= needed


def annotate(
    entry: Mapping[str, Any],
    *,
    installed: Mapping[str, str],
    publishers: Mapping[str, str],
    repo_url: str | None,
    sources: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """One catalogue item as ``GET /admin/extensions/community/catalog`` serves it.

    ``publishers`` are the trusted keys by publisher and ``sources`` where each
    was trusted (``server`` / ``app``).
    """
    installed_version = installed.get(entry["key"])
    code = entry["tier"] == TIER_CODE
    key_name = split_scoped_key(
        entry["key"], COMMUNITY_KEY_PREFIX if not code else LOCAL_KEY_PREFIX
    )
    name_part = key_name[1] if key_name else ""
    source_url = report_url = None
    if repo_url:
        source_url = f"{repo_url}/tree/main/extensions/{entry['publisher']}/{name_part}"
        title = quote(f"Report: {entry['key']} {entry['version']}", safe="")
        report_url = f"{repo_url}/issues/new?template=report.yml&title={title}"
    return {
        "key": entry["key"],
        "tier": entry["tier"],
        "publisher": entry["publisher"],
        "name": entry["name"],
        "summary": entry["summary"],
        "description": entry["description"],
        "version": entry["version"],
        "core_min": entry["core_min"],
        "capabilities": list(entry["capabilities"]),
        "size": entry["size"],
        "published_at": entry["published_at"],
        "installed_version": installed_version,
        "update_available": store_update_available(entry["version"], installed_version),
        "compatible": _compatible(entry["core_min"]),
        "publisher_trust": publisher_trust(entry, publishers),
        "publisher_trust_source": (sources or {}).get(entry["publisher"]) if code else None,
        "publisher_key": entry["publisher_key"] if code else None,
        "publisher_key_fingerprint": fingerprint(entry["publisher_key"]) if code else None,
        "trust_line": f"{entry['publisher']}={entry['publisher_key']}" if code else None,
        "source_url": source_url,
        "report_url": report_url,
    }


def listing(
    url: str,
    index: Index | None,
    *,
    status: str,
    stale: bool,
    fetched_at: str | None,
    installed: Mapping[str, str],
    publishers: Mapping[str, str],
    sources: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """The catalogue payload. Revoked entries are left out, and so are data
    entries while this build has no community key."""
    data_tier = bool(community_public_keys())
    repo = repo_url_for(url)
    items = []
    shown = index or Index()
    for entry in shown.extensions:
        if entry["tier"] == TIER_DATA and not data_tier:
            continue
        if shown.revocation(entry["key"], entry["version"], entry["publisher"]) is not None:
            continue
        items.append(
            annotate(
                entry,
                installed=installed,
                publishers=publishers,
                repo_url=repo,
                sources=sources,
            )
        )
    return {
        "enabled": True,
        "status": status,
        "stale": stale,
        "fetched_at": fetched_at,
        "repo_url": repo,
        "data_tier_available": data_tier,
        "in_app_trust": settings.EXTENSION_IN_APP_PUBLISHER_TRUST,
        "items": items,
    }


def disabled_listing() -> dict[str, Any]:
    return {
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


@dataclass
class Cached:
    index: Index
    fetched_at: str | None


async def read_cached(db: AsyncSession, url: str) -> Cached | None:
    """The cached index for ``url`` (a cache of another URL does not count),
    with every row validated again on the way out."""
    payload = await cc.get_cached_remote(db, CACHE_KEY)
    data = payload.get("data") if payload else None
    if not isinstance(data, Mapping) or data.get("url") != url:
        return None
    fetched = payload.get("fetched_at") if payload else None
    return Cached(index=build_index(data), fetched_at=fetched if isinstance(fetched, str) else None)


async def write_cached(db: AsyncSession, url: str, index: Index) -> str:
    """Cache the index in its own ``catalogue_cache`` row; returns the stamp."""
    stamp = datetime.now(timezone.utc).isoformat()
    payload = {"data": {"url": url, **index.as_dict()}, "fetched_at": stamp}
    await cc.set_cached_remote(db, {CACHE_KEY: payload})
    return stamp


def _is_fresh(cached: Cached | None) -> bool:
    if cached is None or cached.fetched_at is None:
        return False
    try:
        stamp = datetime.fromisoformat(cached.fetched_at)
    except ValueError:
        return False
    return datetime.now(timezone.utc) - stamp < CACHE_TTL


async def revocations(db: AsyncSession, url: str | None) -> Index | None:
    """The cached index for revocation lookups — never the network."""
    if not url:
        return None
    cached = await read_cached(db, url)
    return cached.index if cached else None


def revocation_for(index: Index | None, key: str, version: str | None) -> str | None:
    """Why an installed (or uploaded) ``key`` is revoked, else ``None``.

    Only community packs and publisher-signed extensions can be revoked by the
    community catalogue; a vendor or plain ``local-*`` key never is.
    """
    if index is None:
        return None
    origin, publisher = key_origin(key)
    if origin not in ("community", "publisher"):
        return None
    return index.revocation(key, version, publisher)


# ---------------------------------------------------------------------------
# Network orchestration (no session held across a download)
# ---------------------------------------------------------------------------


async def fetch_index(url: str) -> Index:
    """Download and validate the index (no session open)."""
    try:
        data = await lc.fetch_limited(
            url, MAX_INDEX_BYTES, unreachable=UNREACHABLE, too_large=INDEX_TOO_LARGE
        )
    except lc.CatalogueError as exc:
        raise CommunityError(exc.code) from exc
    return parse_index(data)


async def _store(url: str, index: Index) -> str | None:
    from app.database import async_session

    async with async_session() as db:
        try:
            stamp = await write_cached(db, url, index)
            await db.commit()
        except IntegrityError:
            # A concurrent first read cached it in the meantime.
            await db.rollback()
            stamp = None
    return stamp


async def refresh_cache(url: str) -> Index:
    """Download the index and cache it; raises :class:`CommunityError`."""
    index = await fetch_index(url)
    await _store(url, index)
    return index


async def installed_versions(db: AsyncSession) -> dict[str, str]:
    """Installed key -> version, for the rows that stand for the catalogue
    entry of the same key.

    The key shape is the origin (``bundle.key_origin``), and install and every
    boot hold a row's signer to it (``check_origin``); a row whose signer does
    not match — an operator's unnamed-key ``local-foo--tool`` once the shape
    became reserved for publisher ``foo``, or anything else quarantined — is
    ``failed``. Such a row is not reported as the entry installed, so the
    catalogue never offers it an "update" from a different signer.
    """
    rows = (
        await db.execute(select(Extension).where(Extension.status.not_in(("removed", "failed"))))
    ).scalars()
    return {row.key: row.version for row in rows}


async def catalogue(url: str, *, refresh: bool) -> dict[str, Any]:
    """The catalogue payload. The index is downloaded when ``refresh`` is asked,
    nothing is cached yet or the cached copy is older than :data:`CACHE_TTL`; a
    failed download serves the last good copy with ``stale`` set."""
    from app.database import async_session

    if not url:
        return disabled_listing()
    async with async_session() as db:
        cached = await read_cached(db, url)
    status, stale = "ok", False
    index = cached.index if cached else None
    fetched_at = cached.fetched_at if cached else None
    if refresh or not _is_fresh(cached):
        try:
            index = await fetch_index(url)
        except CommunityError as exc:
            status = "invalid" if exc.code in (INDEX_INVALID, INDEX_TOO_LARGE) else "unreachable"
            stale = cached is not None
        else:
            fetched_at = await _store(url, index) or fetched_at
    async with async_session() as db:
        installed = await installed_versions(db)
    trusted = trusted_publishers()
    return listing(
        url,
        index,
        status=status,
        stale=stale,
        fetched_at=fetched_at,
        installed=installed,
        publishers={name: entry.key for name, entry in trusted.items()},
        sources={name: entry.source for name, entry in trusted.items()},
    )


def check_installable(entry: Mapping[str, Any], publishers: Mapping[str, str]) -> None:
    """Refuse an entry this instance cannot install (before any download)."""
    if entry["tier"] == TIER_DATA and not community_public_keys():
        raise CommunityError(DATA_TIER_UNAVAILABLE)
    trust = publisher_trust(entry, publishers)
    if trust == "untrusted":
        raise CommunityError(PUBLISHER_NOT_TRUSTED)
    if trust == "key_mismatch":
        raise CommunityError(PUBLISHER_KEY_MISMATCH)
    if not _compatible(entry["core_min"]):
        raise CommunityError(INCOMPATIBLE)


#: A base64 Ed25519 signature is 88 characters; anything near this is junk.
_MAX_SIGNATURE_BYTES = 4096


def bundle_refusal(entry: Mapping[str, Any], raw: bytes) -> str | None:
    """Why downloaded bundle bytes are not what ``entry`` describes, else ``None``.

    Reads ``manifest.json`` and ``manifest.sig`` and identifies the signer —
    the background job still verifies everything else. The manifest's key must
    be the entry's (:data:`BUNDLE_KEY_MISMATCH`), and the bundle must verify
    as the entry's tier and publisher: the community key for a data entry, the
    publisher's own key for a code entry (:data:`BUNDLE_TIER_MISMATCH`). A
    bundle whose manifest cannot be read is a tier mismatch: it cannot be
    shown to be what the entry says.
    """
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            if (
                zf.getinfo(MANIFEST_NAME).file_size > MAX_INDEX_BYTES
                or zf.getinfo(SIGNATURE_NAME).file_size > _MAX_SIGNATURE_BYTES
            ):
                return BUNDLE_TIER_MISMATCH
            manifest_bytes = zf.read(MANIFEST_NAME)
            signature = zf.read(SIGNATURE_NAME).decode("ascii", errors="replace").strip()
        manifest = json.loads(manifest_bytes)
    except (
        zipfile.BadZipFile,
        KeyError,
        ValueError,
        zlib.error,
        EOFError,
        OSError,
        NotImplementedError,
        RuntimeError,  # RecursionError included
    ):
        return BUNDLE_TIER_MISMATCH
    if not isinstance(manifest, dict) or manifest.get("key") != entry["key"]:
        return BUNDLE_KEY_MISMATCH
    signer = identify_bundle_signer(manifest_bytes, signature)
    if entry["tier"] == TIER_DATA:
        expected = ("community", None)
    else:
        expected = ("publisher", entry["publisher"])
    if signer is None or (signer.tier, signer.publisher) != expected:
        return BUNDLE_TIER_MISMATCH
    return None


@dataclass
class Download:
    """A bundle fetched for ``entry``, checked against it."""

    entry: dict[str, Any]
    data: bytes
    filename: str


async def fresh_entry(url: str, key: str) -> dict[str, Any]:
    """The entry for ``key`` in an index downloaded now: listed and not revoked.

    Raises :class:`CommunityError` with a refusal code — never falls back to
    the cached copy. No session is open: the freshly downloaded index is
    cached through a short session of its own, so the revocation an install or
    a trust decision is checked against is never older than the decision.
    """
    if not url:
        raise CommunityError(DISABLED)
    try:
        index = await fetch_index(url)
    except CommunityError as exc:
        raise CommunityError(UNREACHABLE) from exc
    await _store(url, index)
    entry = index.entry(key)
    if entry is None:
        origin_publisher = key_origin(key)[1]
        if index.revocation(key, None, origin_publisher) is not None:
            raise CommunityError(REVOKED)
        raise CommunityError(NOT_LISTED)
    if index.revocation(key, entry["version"], entry["publisher"]) is not None:
        raise CommunityError(REVOKED)
    return entry


async def download(url: str, key: str) -> Download:
    """Check the :func:`fresh_entry` for ``key`` and download its bundle.

    Raises :class:`CommunityError` with a refusal code. No session is open.
    """
    entry = await fresh_entry(url, key)
    check_installable(entry, publisher_public_keys())
    target = bundle_url(url, entry["key"], entry["version"])
    try:
        data = await lc.fetch_limited(
            target, entry["size"], unreachable=BUNDLE_UNREACHABLE, too_large=BUNDLE_TOO_LARGE
        )
    except lc.CatalogueError as exc:
        raise CommunityError(exc.code) from exc
    if len(data) != entry["size"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
        raise CommunityError(BUNDLE_CHECKSUM)
    # Parsing the zip's central directory is CPU work proportional to its
    # entry count: off the event loop (no session is open here).
    refusal = await asyncio.to_thread(bundle_refusal, entry, data)
    if refusal is not None:
        raise CommunityError(refusal)
    return Download(entry=entry, data=data, filename=f"{entry['key']}-{entry['version']}.teax")
