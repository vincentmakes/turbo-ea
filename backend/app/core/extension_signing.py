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

Keys are base64 of the raw 32-byte Ed25519 public key; signatures are
base64 of the raw signature — the same encoding ``ops_auth.py`` uses.
Signatures always cover the *exact bytes as shipped* (raw
``manifest.json`` bytes for bundles, the base64-decoded payload bytes
for licenses); there is deliberately no JSON canonicalization step.
"""

from __future__ import annotations

import base64
import binascii
import logging
import re
from typing import Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from app.config import settings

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


def _raw_public_key(value: str) -> bytes | None:
    """The 32 raw key bytes ``value`` encodes in strict base64, else ``None``."""
    try:
        raw = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        return None
    return raw if len(raw) == 32 else None


def local_public_keys() -> dict[str, str]:
    """Operator-registered keys for self-built bundles (``local-1``, ``local-2``, …).

    Parsed from ``settings.EXTENSION_LOCAL_PUBLIC_KEYS`` on every call (it is
    tiny), split on commas and whitespace. Each entry must be strict base64 of
    a raw 32-byte Ed25519 public key — exactly what ``teax keygen`` prints as
    ``TEAX_PUBLIC_KEY``. An entry that is not, or that equals a baked-in
    vendor key (which would let one key sign under both tiers), is dropped and
    logged once; a repeated entry is kept once. Ids are positional over the
    accepted entries.

    These keys verify bundles only — see :func:`verify_bundle_signature`.
    """
    vendor_raw = {_raw_public_key(v) for v in DEFAULT_VENDOR_PUBLIC_KEYS.values()}
    accepted: list[str] = []
    seen: set[bytes] = set()
    for entry in re.split(r"[\s,]+", settings.EXTENSION_LOCAL_PUBLIC_KEYS or ""):
        if not entry:
            continue
        raw = _raw_public_key(entry)
        if raw is None:
            _report_local_key_problem(entry, "not base64 of a 32-byte Ed25519 public key")
            continue
        if raw in vendor_raw:
            _report_local_key_problem(entry, "it is a vendor key")
            continue
        if raw in seen:
            continue
        seen.add(raw)
        accepted.append(entry)
    return {f"{LOCAL_KEY_ID_PREFIX}{i}": key for i, key in enumerate(accepted, start=1)}


BundleOrigin = Literal["vendor", "local"]


def verify_bundle_signature(payload: bytes, signature_b64: str) -> BundleOrigin | None:
    """Which trust tier signed a bundle manifest: ``"vendor"``, ``"local"`` or ``None``.

    Vendor keys permitted to sign bundles are tried first (a store bundle is
    always reported as vendor even if an operator listed the same key, which
    :func:`local_public_keys` refuses anyway), then each operator key. Fail
    closed: any error is ``None``. The caller must still hold the manifest to
    its origin (``bundle.check_origin``) — the signature alone says who signed,
    not what they may sign.
    """
    if verify_with_trusted(payload, signature_b64, None, trusted_public_keys(), artifact="bundle"):
        return "vendor"
    if any(verify_bytes(payload, signature_b64, key) for key in local_public_keys().values()):
        return "local"
    return None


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
