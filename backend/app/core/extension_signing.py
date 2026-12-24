"""Signature verification for the Extension Store (bundles + licenses).

Extensions and license files are signed offline by the vendor with an
Ed25519 private key; every Turbo EA instance verifies them with the
matching public key. Verification is fully local — no network, no
activation server — so signed extensions work identically on connected
and air-gapped installs.

Provenance is a hard requirement: only bundles signed by a trusted
vendor key may be installed or loaded. The trust anchor is the baked-in
``DEFAULT_VENDOR_PUBLIC_KEYS`` map below (``key_id`` → public key). Two
key ids are reserved by convention:

- ``vendor-1`` — the primary vendor key used for signing extension
  bundles and manually issued licenses,
- ``store-1``  — a second license-signing key, kept separate from
  ``vendor-1`` so licenses can be issued without ever touching the
  bundle-signing key. Compromise of one key is contained to its key id
  and rotated with a core release.

Having two independent keys lets the vendor sign licenses and bundles
with different keys and rotate either without a format change; the
private halves and their custody are the vendor's concern and live
outside this repo.

A second, operator-configured tier exists for **self-built ("local")
extensions**: public keys listed in ``EXTENSION_LOCAL_PUBLIC_KEYS``
(:func:`local_public_keys`). They are deliberately narrow — they verify
*bundles only* (never a licence: :func:`trusted_public_keys` never returns
them, so ``license.parse_and_verify`` cannot see them) and a bundle they
sign must carry a ``local-`` extension key (``bundle.check_origin``), so a
local key can neither impersonate a store extension nor be impersonated by
one. :func:`verify_bundle_signature` reports which tier matched.

The same variable also takes **named publisher entries**, ``<publisher>=<key>``
(:func:`publisher_public_keys`): a key trusted for exactly one publisher's
extensions, ``local-<publisher>--<name>``, and for nothing else — an unnamed
operator key never verifies such a bundle, and a publisher's key never
verifies another publisher's or an ordinary ``local-*`` one.

Publisher keys have a second source: an administrator may trust the publisher
of a **community catalogue entry** from the Extensions page
(``services/extensions/publisher_trust.py``), which stores the key the
catalogue lists in the sealed file ``extension_trust_store`` keeps on the data
volume. Those records are read only while ``EXTENSION_IN_APP_PUBLISHER_TRUST``
is on, a named server entry (usable or not) wins for a publisher in both, a
record that cannot count is dropped at startup (:func:`stored_record_problems`),
and they are held to the same rules as a named entry — nothing but ``local-<publisher>--<name>``
bundles, never a licence. Unnamed keys come from the server setting alone.

A fourth tier is baked in like the vendor keys, in a map of its own:
:data:`DEFAULT_COMMUNITY_PUBLIC_KEYS`, the key the community extension
repository signs data-only packs with (``community-<publisher>--<name>``). It
holds the public half of the library's key (``community-1``); a fork that
empties it installs no community pack. Like the operator keys it never
verifies a licence and never a bundle of another tier.

Every key belongs to exactly one tier (and one publisher): an operator entry
or in-app record that repeats a vendor key, a community key or another entry's
key is dropped, so the signer of a manifest is unambiguous and :func:`identify_bundle_signer`
can name it before anything in the manifest is parsed. What that signer may
sign is ``bundle.check_origin``'s rule, applied at install and at every boot.

Keys are base64 of the raw 32-byte Ed25519 public key; signatures are
base64 of the raw signature — the same encoding ``ops_auth.py`` uses.
Signatures always cover the *exact bytes as shipped* (raw
``manifest.json`` bytes for bundles, the base64-decoded payload bytes
for licenses); there is deliberately no JSON canonicalization step.
"""

from __future__ import annotations

import base64
import logging
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from app.config import settings
from app.core import extension_trust_store
from app.core.extension_trust_store import PUBLISHER_PATTERN, TrustedPublisher
from app.core.extension_trust_store import raw_public_key as _raw_public_key

logger = logging.getLogger(__name__)

# The vendor's trusted Ed25519 public keys (base64, raw 32 bytes), keyed by
# ``key_id``. Public keys only *verify* — they are safe to publish — so the
# vendor's own keys are baked in here and ship in every release image. An
# operator who builds extensions for their own instance does NOT edit this map:
# they generate a keypair with ``python scripts/extension-tools/teax.py
# keygen`` and list the public half in ``EXTENSION_LOCAL_PUBLIC_KEYS`` (see
# :func:`local_public_keys`), which trusts it for ``local-*`` bundles only.
# Replacing these keys is only for a fork that replaces the vendor itself
# (its own store, its own licences). If this map is emptied, every vendor
# bundle and every license is refused.
DEFAULT_VENDOR_PUBLIC_KEYS: dict[str, str] = {
    # Primary vendor key — signs .teax bundles + manually issued licenses.
    "vendor-1": "y+L5r+Pj6K0oc4mSA3dVWtGhW+PMoRkjCvEJkTryijg=",
    # Secondary license-signing key, kept separate from vendor-1; never signs
    # bundles. Rotates with a core release.
    "store-1": "rfjoGjveWUvMnmwo72N2nufua1iEkpPcH/xd1gg/ZDQ=",
}

# The community extension library's data-pack signing keys (base64, raw 32
# bytes), keyed by ``key_id``. ``community-1`` is the public half of the key
# the library signs its data-only packs with; the private half is held by the
# library repository's owner and never by core. A code constant like the
# vendor map — never an env var, and never part of :func:`trusted_public_keys`,
# so a community key can never sign a licence, and ``bundle.check_origin``
# holds whatever it signs to a ``community-*`` key. A fork that empties this
# map gets no community data packs: no ``community-*`` bundle verifies and the
# community catalogue leaves its data entries out.
DEFAULT_COMMUNITY_PUBLIC_KEYS: dict[str, str] = {
    # Community library key — signs data-only community packs, never a licence.
    "community-1": "Bcq+2PkXxH1BFvKm7C5TdSNZ1WwnWxuabn0slA/xZQo=",
}

# Key id assumed for signed envelopes that carry no ``key_id`` of their own.
DEFAULT_VENDOR_KEY_ID = "vendor-1"

# Which artifact types each baked-in key is permitted to sign. This is what
# makes the "store-1 never signs bundles" separation real: even though the
# public key verifies any Ed25519 signature, a bundle signed with ``store-1``
# is refused because ``store-1`` is not a bundle-signing key. A key id absent
# from this map (a custom key a fork or test supplies) is permissive — it may
# sign any artifact — so only the vendor's own keys carry the tighter grant.
KEY_ROLES: dict[str, frozenset[str]] = {
    "vendor-1": frozenset({"bundle", "license"}),
    "store-1": frozenset({"license"}),
}


def _key_allows(key_id: str, artifact: str | None) -> bool:
    """True when ``key_id`` may sign ``artifact`` (or no artifact is required)."""
    if artifact is None:
        return True
    roles = KEY_ROLES.get(key_id)
    return roles is None or artifact in roles


def trusted_public_keys() -> dict[str, str]:
    """Return the ``key_id`` → public-key map trusted by this deployment.

    The trust anchor is the baked-in :data:`DEFAULT_VENDOR_PUBLIC_KEYS`.
    Returns ``{}`` only if that map is empty, which callers must treat as
    "refuse everything".

    Operator keys from ``EXTENSION_LOCAL_PUBLIC_KEYS`` are never part of this
    map — licence verification reads it, and a local key must never sign a
    licence. Bundle verification reaches them through
    :func:`verify_bundle_signature` alone.
    """
    return dict(DEFAULT_VENDOR_PUBLIC_KEYS)


# Prefix of the positional ids :func:`local_public_keys` assigns.
LOCAL_KEY_ID_PREFIX = "local-"

# Raw entries of ``EXTENSION_LOCAL_PUBLIC_KEYS`` already reported as unusable,
# so a bad entry is logged once per process rather than on every verification.
_reported_local_key_problems: set[str] = set()


def _report_local_key_problem(entry: str, why: str) -> None:
    if entry in _reported_local_key_problems:
        return
    _reported_local_key_problems.add(entry)
    logger.warning("Ignoring an EXTENSION_LOCAL_PUBLIC_KEYS entry (%s): %.12s…", why, entry)


def _report_app_key_problem(publisher: str, key: str, why: str) -> None:
    marker = f"app:{publisher}={key}"
    if marker in _reported_local_key_problems:
        return
    _reported_local_key_problems.add(marker)
    logger.warning("Ignoring the key trusted in the app for publisher %r (%s)", publisher, why)


def _split_named_entry(entry: str) -> tuple[str, str] | None:
    """``(publisher, key)`` when ``entry`` is a named ``<publisher>=<key>`` entry.

    Split at the first ``=``: an unnamed base64 key is 43 characters plus
    padding, longer than any publisher name, so it never parses as named.
    """
    name, sep, key = entry.partition("=")
    if sep and key and PUBLISHER_PATTERN.match(name):
        return name, key
    return None


def _raw_keys(values: Iterable[str]) -> set[bytes]:
    return {raw for raw in (_raw_public_key(v) for v in values) if raw is not None}


def community_public_keys() -> dict[str, str]:
    """The baked-in community keys (``key_id`` → key) that may sign ``community-*`` bundles.

    Bundle-only, never part of :func:`trusted_public_keys`. A value that is not
    a usable key, or that repeats a vendor key, is left out.
    """
    vendor_raw = _raw_keys(DEFAULT_VENDOR_PUBLIC_KEYS.values())
    out: dict[str, str] = {}
    for key_id, value in DEFAULT_COMMUNITY_PUBLIC_KEYS.items():
        raw = _raw_public_key(value)
        if raw is None or raw in vendor_raw:
            continue
        out[key_id] = value
    return out


def _operator_entries() -> list[str]:
    return [e for e in re.split(r"[\s,]+", settings.EXTENSION_LOCAL_PUBLIC_KEYS or "") if e]


def local_public_keys() -> dict[str, str]:
    """Operator-registered keys for self-built bundles (``local-1``, ``local-2``, …).

    Parsed from ``settings.EXTENSION_LOCAL_PUBLIC_KEYS`` on every call (it is
    tiny), split on commas and whitespace. Each entry must be strict base64 of
    a raw 32-byte Ed25519 public key — exactly what ``teax keygen`` prints as
    ``TEAX_PUBLIC_KEY``. An entry that is not, or that equals a baked-in
    vendor or community key (which would let one key sign under two tiers), is
    dropped and logged once; a repeated entry is kept once. Ids are positional
    over the accepted entries. Named ``<publisher>=<key>`` entries are not
    here — see :func:`trusted_publishers`.

    These keys verify bundles only — see :func:`verify_bundle_signature`.
    """
    vendor_raw = _raw_keys(DEFAULT_VENDOR_PUBLIC_KEYS.values())
    community_raw = _raw_keys(community_public_keys().values())
    accepted: list[str] = []
    seen: set[bytes] = set()
    for entry in _operator_entries():
        if _split_named_entry(entry) is not None:
            continue
        raw = _raw_public_key(entry)
        if raw is None:
            _report_local_key_problem(entry, "not base64 of a 32-byte Ed25519 public key")
            continue
        if raw in vendor_raw:
            _report_local_key_problem(entry, "it is a vendor key")
            continue
        if raw in community_raw:
            _report_local_key_problem(entry, "it is a community key")
            continue
        if raw in seen:
            continue
        seen.add(raw)
        accepted.append(entry)
    return {f"{LOCAL_KEY_ID_PREFIX}{i}": key for i, key in enumerate(accepted, start=1)}


#: Where a publisher's key was trusted: ``EXTENSION_LOCAL_PUBLIC_KEYS`` or the app.
TrustSource = Literal["server", "app"]


@dataclass(frozen=True)
class PublisherKey:
    """A trusted publisher's key and where the trust comes from."""

    key: str
    source: TrustSource


#: Why a stored record does not count when the server names its publisher.
NAMED_ON_SERVER = "EXTENSION_LOCAL_PUBLIC_KEYS has an entry for this publisher"


def _claim(claimed: dict[bytes, str], key: str) -> str | None:
    """Claim ``key`` for one publisher, or say why it cannot be used."""
    raw = _raw_public_key(key)
    if raw is None:
        return "not base64 of a 32-byte Ed25519 public key"
    if raw in claimed:
        return claimed[raw]
    claimed[raw] = "another publisher already uses this key"
    return None


def _server_publisher_keys() -> tuple[dict[str, PublisherKey], set[str], dict[bytes, str]]:
    """What the server settles about publisher keys, whatever is trusted in the app.

    The accepted named entries, every publisher an entry names (usable or
    not), and every raw key that already names a signer with the reason no
    (other) publisher may use it.
    """
    claimed: dict[bytes, str] = {
        **dict.fromkeys(_raw_keys(DEFAULT_VENDOR_PUBLIC_KEYS.values()), "it is a vendor key"),
        **dict.fromkeys(_raw_keys(community_public_keys().values()), "it is a community key"),
        **dict.fromkeys(
            _raw_keys(local_public_keys().values()), "it is also listed as an unnamed key"
        ),
    }
    accepted: dict[str, PublisherKey] = {}
    named: set[str] = set()
    for entry in _operator_entries():
        split = _split_named_entry(entry)
        if split is None:
            continue
        publisher, key = split
        named.add(publisher)
        if publisher in accepted:
            problem: str | None = f"publisher {publisher!r} is listed twice"
        else:
            problem = _claim(claimed, key)
        if problem:
            _report_local_key_problem(entry, problem)
        else:
            accepted[publisher] = PublisherKey(key, "server")
    return accepted, named, claimed


def _record_problems(
    records: Mapping[str, TrustedPublisher], named: set[str], claimed: dict[bytes, str]
) -> dict[str, str]:
    """Publisher → why its stored record cannot count; claims the other keys."""
    problems: dict[str, str] = {}
    for publisher, record in records.items():
        problem = NAMED_ON_SERVER if publisher in named else _claim(claimed, record.key)
        if problem:
            problems[publisher] = problem
    return problems


def stored_record_problems(records: Mapping[str, TrustedPublisher]) -> dict[str, str]:
    """Publisher → why its record in ``records`` cannot count, for those that cannot.

    The rule :func:`trusted_publishers` applies, but independent of
    ``EXTENSION_IN_APP_PUBLISHER_TRUST``: a record that is merely switched off
    has no problem. ``publisher_trust`` drops the ones listed here.
    """
    _, named, claimed = _server_publisher_keys()
    return _record_problems(records, named, claimed)


def _merge_publisher_keys() -> tuple[dict[str, PublisherKey], dict[bytes, str]]:
    """The one pass over both sources of publisher keys.

    Returns the accepted keys by publisher, and every raw key that already
    names a signer with the reason no (other) publisher may use it.
    """
    out, named, claimed = _server_publisher_keys()
    if settings.EXTENSION_IN_APP_PUBLISHER_TRUST:
        records = extension_trust_store.load()
        problems = _record_problems(records, named, claimed)
        for publisher, record in records.items():
            problem = problems.get(publisher)
            if problem is None:
                out[publisher] = PublisherKey(record.key, "app")
            elif problem != NAMED_ON_SERVER:  # The server entry wins; nothing to report.
                _report_app_key_problem(publisher, record.key, problem)
    return out, claimed


def trusted_publishers() -> dict[str, PublisherKey]:
    """Every trusted publisher with its key and source, parsed per call.

    A named entry ``<publisher>=<key>`` of ``EXTENSION_LOCAL_PUBLIC_KEYS``, or
    (while ``EXTENSION_IN_APP_PUBLISHER_TRUST`` is on) a publisher trusted on
    the Extensions page, trusts ``key`` for that publisher's extensions
    (``local-<publisher>--<name>``) only. The key gets the same check as an
    unnamed one; one that equals a vendor key, a community key, an unnamed
    entry or an earlier publisher's key is dropped and logged once, and a
    publisher listed twice keeps its first entry, server entries first — so
    every key names one signer.
    """
    return _merge_publisher_keys()[0]


def publisher_public_keys() -> dict[str, str]:
    """``{publisher: key}`` of :func:`trusted_publishers`."""
    return {name: entry.key for name, entry in trusted_publishers().items()}


def publisher_trust_sources() -> dict[str, TrustSource]:
    """``{publisher: "server" | "app"}`` of :func:`trusted_publishers`."""
    return {name: entry.source for name, entry in trusted_publishers().items()}


def publisher_key_problem(key: str) -> str | None:
    """Why ``key`` cannot be trusted for one more publisher, else ``None``."""
    raw = _raw_public_key(key)
    if raw is None:
        return "not base64 of a 32-byte Ed25519 public key"
    return _merge_publisher_keys()[1].get(raw)


BundleOrigin = Literal["vendor", "local", "publisher", "community"]


@dataclass(frozen=True)
class BundleSigner:
    """Who signed a bundle manifest: the tier, and for ``publisher`` its name."""

    tier: BundleOrigin
    publisher: str | None = None


def identify_bundle_signer(payload: bytes, signature_b64: str) -> BundleSigner | None:
    """Which key signed a bundle manifest, or ``None`` when no trusted key did.

    Tries the bundle-permitted vendor keys, the community keys, the unnamed
    operator keys and the publisher keys (named on the server or trusted in
    the app). Each key belongs to one tier (the parsers drop a key listed under
    two), so at most one signer matches.
    Fail closed: any error is ``None``. The caller must still hold the
    manifest to its signer (``bundle.check_origin``) — the signature alone says
    who signed, not what they may sign.
    """
    if verify_with_trusted(payload, signature_b64, None, trusted_public_keys(), artifact="bundle"):
        return BundleSigner("vendor")
    if any(verify_bytes(payload, signature_b64, key) for key in community_public_keys().values()):
        return BundleSigner("community")
    if any(verify_bytes(payload, signature_b64, key) for key in local_public_keys().values()):
        return BundleSigner("local")
    for publisher, key in publisher_public_keys().items():
        if verify_bytes(payload, signature_b64, key):
            return BundleSigner("publisher", publisher)
    return None


def verify_bundle_signature(payload: bytes, signature_b64: str) -> BundleOrigin | None:
    """The trust tier that signed a bundle manifest, or ``None``.

    The tier alone; :func:`identify_bundle_signer` also names the publisher of
    a ``publisher``-signed bundle, which ``bundle.check_origin`` needs.
    """
    signer = identify_bundle_signer(payload, signature_b64)
    return signer.tier if signer else None


def vendor_public_key() -> str:
    """Backward-compatible single-key accessor.

    Returns the primary baked-in key (or the first available). Prefer
    :func:`trusted_public_keys` + :func:`verify_with_trusted` in new code.
    """
    keys = trusted_public_keys()
    if not keys:
        return ""
    return keys.get(DEFAULT_VENDOR_KEY_ID) or next(iter(keys.values()))


def verify_bytes(payload: bytes, signature_b64: str, public_key_b64: str) -> bool:
    """Verify an Ed25519 signature over ``payload``. Fail closed on any error."""
    if not public_key_b64:
        return False
    try:
        public = Ed25519PublicKey.from_public_bytes(base64.b64decode(public_key_b64))
        public.verify(base64.b64decode(signature_b64), payload)
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def verify_with_trusted(
    payload: bytes,
    signature_b64: str,
    key_id: str | None = None,
    trusted: dict[str, str] | None = None,
    *,
    artifact: str | None = None,
) -> bool:
    """Verify ``payload`` against the trusted key set.

    When the envelope names a ``key_id`` that is trusted, that key is
    tried first; otherwise every trusted key is tried (the set is tiny —
    at most a handful of keys — and this keeps envelopes signed before a
    key rotation, or without a key_id at all, verifying). Fail closed.

    ``artifact`` (``"bundle"`` / ``"license"``) restricts which keys are
    even considered to those permitted to sign that artifact type (see
    :data:`KEY_ROLES`), so a license-only key cannot validate a bundle.
    """
    keys = trusted_public_keys() if trusted is None else trusted
    candidates = {k: v for k, v in keys.items() if _key_allows(k, artifact)}
    if not candidates:
        return False
    ordered: list[str] = []
    if key_id and key_id in candidates:
        ordered.append(candidates[key_id])
    ordered.extend(v for k, v in candidates.items() if not (key_id and k == key_id))
    return any(verify_bytes(payload, signature_b64, key) for key in ordered)
