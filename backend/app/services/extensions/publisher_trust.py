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
* **A record that cannot count is dropped, not kept in waiting** (:func:`prune`,
  at every start and with every write): one hidden by a server entry for the
  same publisher, or whose key another signer holds, would otherwise be trusted
  again, unseen, once that entry goes.
* **No change stands unlogged.** The caller records it in the Security log and
  calls :func:`undo_trust` / :func:`undo_untrust` when that fails; a cancelled
  request's change is taken back here.

The records live in ``extension_trust_store``; ``extension_signing`` decides
which of them count. No database session is held while the index is downloaded
or the file written.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, TypeVar

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core import extension_trust_store as store
from app.core.extension_signing import (
    NAMED_ON_SERVER,
    TrustSource,
    publisher_key_problem,
    publisher_trust_sources,
    stored_record_problems,
    trusted_publishers,
)
from app.models.extension import Extension
from app.services.extensions import community_catalog as cat
from app.services.extensions.bundle import key_origin

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Refusal codes besides the catalogue's own.
IN_APP_TRUST_DISABLED = "in_app_trust_disabled"
NOT_A_FULL_EXTENSION = "not_a_full_extension"
FINGERPRINT_MISMATCH = "fingerprint_mismatch"
KEY_MISMATCH = cat.PUBLISHER_KEY_MISMATCH
KEY_UNUSABLE = "publisher_key_unusable"
NOT_TRUSTED = cat.PUBLISHER_NOT_TRUSTED
SET_ON_SERVER = "publisher_set_on_server"

#: Why :func:`prune` dropped a record, beside ``SET_ON_SERVER``.
KEY_IN_USE = "publisher_key_in_use"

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
        "This publisher is set in EXTENSION_LOCAL_PUBLIC_KEYS on the server, so its trust can "
        "only be changed there.",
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

    @property
    def record(self) -> store.TrustedPublisher:
        """An in-app trust as the store keeps it."""
        return store.TrustedPublisher(self.key, self.trusted_by, self.trusted_at)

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


@dataclass(frozen=True)
class DroppedRecord:
    """A stored record :func:`prune` removed: ``cause`` is a code, ``why`` a sentence."""

    publisher: str
    key: str
    cause: str
    why: str


# One writer at a time: a write reads the whole list, changes it and saves it.
# A thread lock, held by the thread that writes: an asyncio lock would be
# released by a cancelled request while its thread is still between the two.
_write_lock = threading.Lock()


def _save(records: Mapping[str, store.TrustedPublisher]) -> list[DroppedRecord]:
    """Save the records that can count and return the others. Call it locked."""
    problems = stored_record_problems(records)
    store.save({name: rec for name, rec in records.items() if name not in problems})
    dropped = []
    for publisher, why in problems.items():
        logger.warning("Dropped the trust in extension publisher %r: %s", publisher, why)
        cause = SET_ON_SERVER if why == NAMED_ON_SERVER else KEY_IN_USE
        dropped.append(DroppedRecord(publisher, records[publisher].key, cause, why))
    return dropped


def prune() -> list[DroppedRecord]:
    """Drop the stored records that cannot count; writes only when there are any.

    Synchronous file work: call it in a thread. Records that are only switched
    off (``EXTENSION_IN_APP_PUBLISHER_TRUST``) stay.
    """
    with _write_lock:
        records = store.load()
        return _save(records) if stored_record_problems(records) else []


async def _change(change: Callable[[], T], undo: Callable[[T], None]) -> T:
    """Run a store change in a thread. When the request is cancelled meanwhile,
    nobody is left to log the change, so it is undone once it has been made."""
    task = asyncio.ensure_future(asyncio.to_thread(change))

    def take_back(done: asyncio.Future[T]) -> None:
        if not done.cancelled() and done.exception() is None:
            undo(done.result())

    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        task.add_done_callback(take_back)
        raise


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


def _add(entry: Mapping[str, Any], trusted_by: str) -> TrustResult:
    """Trust the entry's publisher with the entry's key."""
    publisher, key = entry["publisher"], entry["publisher_key"]
    with _write_lock:
        current = next((t for t in trusted() if t.publisher == publisher), None)
        if current is not None:
            if cat.raw_public_key(current.key) != cat.raw_public_key(key):
                raise TrustRefused(KEY_MISMATCH)
            return TrustResult(trust=current, entry=dict(entry), created=False)
        if publisher_key_problem(key) is not None:
            raise TrustRefused(KEY_UNUSABLE)
        added = PublisherTrust(
            publisher=publisher,
            key=key,
            source="app",
            trusted_by=trusted_by,
            trusted_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
        records = {**store.load(), publisher: added.record}
        if publisher in stored_record_problems(records):
            # The server names this publisher with a value that is no usable key.
            raise TrustRefused(SET_ON_SERVER)
        _save(records)
        return TrustResult(trust=added, entry=dict(entry), created=True)


def undo_trust(result: TrustResult) -> None:
    """Take back what :func:`trust` stored, unless it has been changed since."""
    if not result.created:
        return
    with _write_lock:
        records = store.load()
        if records.get(result.trust.publisher) == result.trust.record:
            del records[result.trust.publisher]
            _save(records)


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
    return await _change(lambda: _add(entry, trusted_by), undo_trust)


def _remove(publisher: str) -> PublisherTrust:
    with _write_lock:
        if publisher_trust_sources().get(publisher) == "server":
            raise TrustRefused(SET_ON_SERVER)
        records = store.load()
        record = records.pop(publisher, None)
        if record is None:
            raise TrustRefused(NOT_TRUSTED)
        _save(records)
    return PublisherTrust(publisher, record.key, "app", record.trusted_by, record.trusted_at)


def undo_untrust(removed: PublisherTrust) -> None:
    """Put back the record :func:`untrust` removed, unless there is a new one."""
    with _write_lock:
        records = store.load()
        if removed.publisher not in records:
            _save({**records, removed.publisher: removed.record})


async def untrust(publisher: str) -> PublisherTrust:
    """Remove an in-app record and return it. Allowed with the setting off."""
    return await _change(lambda: _remove(publisher), undo_untrust)
