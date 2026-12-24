"""The in-app list of trusted community publishers: a small sealed file.

An administrator holding ``admin.trust_extension_publishers`` can trust the
publisher of a community catalogue entry from the Extensions page. The result
is kept here, beside the extensions it vouches for, and not in the database:
the loader re-verifies every installed bundle while ``app.main`` is being
imported, before the database is reachable.

The file holds the JSON of ``{publisher: {key, trusted_by, trusted_at}}``
under :func:`seal`, so a file dropped on the data volume cannot add a key
without ``SECRET_KEY``. The seal has a key of its own: ``encrypt_value`` would
not do, because anybody who can store a secret of their choosing (an SMTP
password, an extension's setting) can obtain such a token over any text. Three
things follow, on purpose: the list never travels in a workspace transfer or a
database restore, rotating ``SECRET_KEY`` empties it, and **anything unreadable
is an empty list** — reported in the log once, never raised into the loader.

This module only stores and validates. Whether a stored key is *used* (the
``EXTENSION_IN_APP_PUBLISHER_TRUST`` setting, a server entry for the same
publisher, a key another signer already holds) is decided in
``extension_signing``, which imports this module — never the other way round.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import logging
import os
import re
import tempfile
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from app.config import settings

logger = logging.getLogger(__name__)

# On the ``backend_data`` volume, like ``data/extensions``.
TRUST_STORE_PATH = Path("data/extension_trust/publishers.json")

#: A publisher name: a lower-cased GitHub login. Never two hyphens in a row, so
#: ``--`` separates the publisher from the extension name unambiguously.
PUBLISHER_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}\Z")


# What the sealing key is derived for. Changing it empties every stored list.
_SEAL_CONTEXT = b"turbo-ea/extension-trust-store/v1\0"


def _sealing_key() -> Fernet:
    """This file's own key: derived from ``SECRET_KEY``, shared with no other secret."""
    digest = hashlib.sha256(_SEAL_CONTEXT + settings.SECRET_KEY.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def seal(plain: str) -> str:
    """``plain`` as the file stores it: encrypted and authenticated."""
    return _sealing_key().encrypt(plain.encode()).decode("ascii")


def unseal(sealed: str) -> bytes | None:
    """What :func:`seal` sealed on this instance, else ``None``."""
    try:
        return _sealing_key().decrypt(sealed.encode())
    except InvalidToken:
        return None


def raw_public_key(value: str) -> bytes | None:
    """The 32 raw key bytes ``value`` encodes in strict base64, else ``None``."""
    try:
        raw = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        return None
    return raw if len(raw) == 32 else None


@dataclass(frozen=True)
class TrustedPublisher:
    """One record: the trusted key, and who trusted it when (display snapshots)."""

    key: str
    trusted_by: str | None
    trusted_at: str | None


# The last parsed file and the file identity it was parsed from.
_Stamp = tuple[str, int, int, int]
_cache: tuple[_Stamp, dict[str, TrustedPublisher]] | None = None

# Problems already logged, so a bad file is reported once per process rather
# than on every verification.
_reported_problems: set[str] = set()


def _report(problem: str) -> None:
    if problem in _reported_problems:
        return
    _reported_problems.add(problem)
    logger.warning("Trusted publishers file %s: %s", TRUST_STORE_PATH, problem)


def _parse_record(publisher: str, raw: Any) -> TrustedPublisher | None:
    if not PUBLISHER_PATTERN.match(publisher) or not isinstance(raw, Mapping):
        return None
    key, by, at = raw.get("key"), raw.get("trusted_by"), raw.get("trusted_at")
    if not isinstance(key, str) or raw_public_key(key) is None:
        return None
    return TrustedPublisher(
        key=key,
        trusted_by=by if isinstance(by, str) else None,
        trusted_at=at if isinstance(at, str) else None,
    )


def _parse(sealed: str) -> dict[str, TrustedPublisher]:
    """The valid records in the file's text; ``{}`` when it cannot be trusted."""
    plain = unseal(sealed)
    if plain is None:
        _report("ignored, it was not sealed by this instance (was SECRET_KEY changed?)")
        return {}
    try:
        doc = json.loads(plain)
    except (ValueError, RecursionError):
        _report("ignored, it is not valid JSON")
        return {}
    if not isinstance(doc, dict):
        _report("ignored, it is not a list of publishers")
        return {}
    records: dict[str, TrustedPublisher] = {}
    for publisher, raw in doc.items():
        record = _parse_record(publisher, raw)
        if record is None:
            _report(f"ignored the unusable record of publisher {publisher!r}")
            continue
        records[publisher] = record
    return records


def load() -> dict[str, TrustedPublisher]:
    """The stored records by publisher. Fails closed: any problem is ``{}``.

    Synchronous because the loader runs at import time. The parsed file is
    kept until the file on disk changes; the returned dict is the caller's own.
    """
    global _cache
    path = TRUST_STORE_PATH
    try:
        stat = path.stat()
        stamp = (str(path), stat.st_ino, stat.st_mtime_ns, stat.st_size)
        # Answer from the local, never from ``_cache`` again: another thread may
        # have put an older list there, and a writer would then save that one.
        cached = _cache
        if cached is None or cached[0] != stamp:
            cached = (stamp, _parse(path.read_text(encoding="ascii", errors="replace")))
            _cache = cached
        return dict(cached[1])
    except FileNotFoundError:
        return {}
    except OSError as exc:
        _report(f"ignored, it cannot be read ({type(exc).__name__})")
        return {}


def save(records: Mapping[str, TrustedPublisher]) -> None:
    """Replace the whole list, atomically: a reader sees the old or the new file."""
    path = TRUST_STORE_PATH
    sealed = seal(json.dumps({name: asdict(rec) for name, rec in records.items()}))
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(fd, "w", encoding="ascii") as fh:
            fh.write(sealed)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
