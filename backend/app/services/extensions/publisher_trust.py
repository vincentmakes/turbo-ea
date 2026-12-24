"""Trusting a community publisher from the Extensions page.

Trusting a publisher lets its extensions run code in this process, so the rules
are narrow:

* **Only the publisher of a community catalogue entry, only with the key the
  catalogue lists.** The caller names an entry and the fingerprint it was
  shown; the key itself is read from an index downloaded for this request
  (``community_catalog.fresh_entry``: listed, not revoked) and never taken
  from the caller. Unnamed keys, and publishers outside the library, are
  trusted through ``EXTENSION_LOCAL_PUBLIC_KEYS`` alone.
* A publisher already trusted with another key is refused, never replaced.
* ``EXTENSION_IN_APP_PUBLISHER_TRUST`` switches trusting off. Removing a
  record stays possible.

The records live in ``extension_trust_store``; ``extension_signing`` decides
which of them count. No database session is held while the index is downloaded
or the file written.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core import extension_trust_store as store
from app.core.extension_signing import (
    TrustSource,
    publisher_key_problem,
    publisher_trust_sources,
    trusted_publishers,
)
from app.models.extension import Extension
from app.services.extensions import community_catalog as cat
from app.services.extensions.bundle import key_origin

# Refusal codes besides the catalogue's own.
IN_APP_TRUST_DISABLED = "in_app_trust_disabled"
NOT_A_FULL_EXTENSION = "not_a_full_extension"
FINGERPRINT_MISMATCH = "fingerprint_mismatch"
KEY_MISMATCH = cat.PUBLISHER_KEY_MISMATCH
KEY_UNUSABLE = "publisher_key_unusable"
NOT_TRUSTED = cat.PUBLISHER_NOT_TRUSTED
SET_ON_SERVER = "publisher_set_on_server"

#: Code → (HTTP status, plain-English message).
REFUSALS: dict[str, tuple[int, str]] = {
    IN_APP_TRUST_DISABLED: (
        403,
        "Trusting a publisher on this page is switched off on this instance: its key has to "
        "be added to EXTENSION_LOCAL_PUBLIC_KEYS on the server.",
    ),
    NOT_A_FULL_EXTENSION: (
        400,
        "This is a data pack, which the community library signs: there is no publisher to trust.",
    ),
    FINGERPRINT_MISMATCH: (
        409,
        "The community catalogue now lists a different key for this publisher than the one "
        "you were shown. Refresh the catalogue and check the fingerprint again.",
    ),
    KEY_MISMATCH: (
        409,
        "This publisher is already trusted here with a different key. That trust has to be "
        "removed before another key can be trusted.",
    ),
    KEY_UNUSABLE: (
        400,
        "The key listed for this publisher cannot be trusted: another signer on this "
        "instance already uses it.",
    ),
    NOT_TRUSTED: (404, "This publisher is not trusted on this instance."),
    SET_ON_SERVER: (
        409,
        "This publisher is trusted through EXTENSION_LOCAL_PUBLIC_KEYS on the server, so it "
        "can only be removed there.",
    ),
}


class TrustRefused(cat.CommunityError):
    """A refusal with a code of :data:`REFUSALS`."""

    @property
    def status(self) -> int:
        return REFUSALS[self.code][0]

    @property
    def message(self) -> str:
        return REFUSALS[self.code][1]


@dataclass(frozen=True)
class PublisherTrust:
    """A trusted publisher as the page shows it."""

    publisher: str
    key: str
    source: TrustSource
    trusted_by: str | None = None
    trusted_at: str | None = None

    def as_item(self, extensions: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
        return {
            "publisher": self.publisher,
            "fingerprint": cat.fingerprint(self.key),
            "source": self.source,
            "trusted_by": self.trusted_by,
            "trusted_at": self.trusted_at,
            "extensions": list(extensions),
        }


@dataclass(frozen=True)
class TrustResult:
    """What :func:`trust` did: ``created`` is false when nothing had to change."""

    trust: PublisherTrust
    entry: dict[str, Any]
    created: bool


# One writer at a time: a write reads the whole list, changes it and saves it.
_write_lock = asyncio.Lock()


def trusted() -> list[PublisherTrust]:
    """Every publisher whose key counts now, sorted by name.

    An in-app record that is ignored (the setting is off, or its key belongs to
    another signer) is not trusted, so it is not listed.
    """
    records = store.load()
    out = []
    for publisher, entry in sorted(trusted_publishers().items()):
        record = records.get(publisher) if entry.source == "app" else None
        out.append(
            PublisherTrust(
                publisher=publisher,
                key=entry.key,
                source=entry.source,
                trusted_by=record.trusted_by if record else None,
                trusted_at=record.trusted_at if record else None,
            )
        )
    return out


async def installed_by_publisher(db: AsyncSession) -> dict[str, list[dict[str, str]]]:
    """Publisher → its installed extensions, whatever state they are in."""
    rows = (
        await db.execute(
            select(Extension).where(Extension.status != "removed").order_by(Extension.key)
        )
    ).scalars()
    out: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        origin, publisher = key_origin(row.key)
        if origin == "publisher" and publisher is not None:
            out.setdefault(publisher, []).append(
                {"key": row.key, "name": row.name, "version": row.version}
            )
    return out


def _add(entry: Mapping[str, Any], trusted_by: str) -> tuple[PublisherTrust, bool]:
    """Trust the entry's publisher with the entry's key; ``(trust, created)``."""
    publisher, key = entry["publisher"], entry["publisher_key"]
    current = next((t for t in trusted() if t.publisher == publisher), None)
    if current is not None:
        if cat.raw_public_key(current.key) != cat.raw_public_key(key):
            raise TrustRefused(KEY_MISMATCH)
        return current, False
    if publisher_key_problem(key) is not None:
        raise TrustRefused(KEY_UNUSABLE)
    record = store.TrustedPublisher(
        key=key,
        trusted_by=trusted_by,
        trusted_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
    )
    store.save({**store.load(), publisher: record})
    return PublisherTrust(publisher, key, "app", record.trusted_by, record.trusted_at), True


async def trust(url: str, key: str, fingerprint: str, *, trusted_by: str) -> TrustResult:
    """Trust the publisher of catalogue entry ``key``.

    ``fingerprint`` is what the administrator was shown and confirmed; it only
    ever refuses. Raises :class:`community_catalog.CommunityError`.
    """
    if not settings.EXTENSION_IN_APP_PUBLISHER_TRUST:
        raise TrustRefused(IN_APP_TRUST_DISABLED)
    entry = await cat.fresh_entry(url, key)
    if entry["tier"] != cat.TIER_CODE:
        raise TrustRefused(NOT_A_FULL_EXTENSION)
    if cat.fingerprint(entry["publisher_key"]) != fingerprint:
        raise TrustRefused(FINGERPRINT_MISMATCH)
    async with _write_lock:
        result, created = await asyncio.to_thread(_add, entry, trusted_by)
    return TrustResult(trust=result, entry=entry, created=created)


def _remove(publisher: str) -> PublisherTrust:
    if publisher_trust_sources().get(publisher) == "server":
        raise TrustRefused(SET_ON_SERVER)
    records = store.load()
    record = records.pop(publisher, None)
    if record is None:
        raise TrustRefused(NOT_TRUSTED)
    store.save(records)
    return PublisherTrust(publisher, record.key, "app", record.trusted_by, record.trusted_at)


async def untrust(publisher: str) -> PublisherTrust:
    """Remove an in-app record and return it. Allowed with the setting off."""
    async with _write_lock:
        return await asyncio.to_thread(_remove, publisher)
