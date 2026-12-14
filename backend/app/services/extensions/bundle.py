"""Signed ``.teax`` extension-bundle verification.

A ``.teax`` bundle is a zip::

    my-extension-1.2.0.teax
    ├── manifest.json    # identity, core compat, capabilities, per-file sha256
    ├── manifest.sig     # base64 Ed25519 signature over the RAW manifest.json bytes
    ├── wheels/          # optional backend wheels (py3-none-any only)
    ├── frontend/        # optional prebuilt ESM bundle(s)
    ├── content/         # optional data payloads (workspace-section shaped JSON)
    └── docs/            # optional, not verified against files map exemption

Verification order is strict and fail-closed:

1. the signature over the exact ``manifest.json`` bytes must verify
   against a vendor key, the community key, or an operator-registered key
   (provenance — nothing else is even parsed before this),
2. the manifest schema must be understood, and its key must match the
   signer (``local-*`` for an operator key, ``local-<publisher>--*`` for a
   named publisher key, ``community-<publisher>--*`` for the community key,
   anything else for a vendor key — :func:`check_origin`); a community
   bundle must also stay inside the data-only limits
   (:func:`community_problems`),
3. every zip member must appear in ``manifest["files"]`` with a matching
   sha256 (and every listed file must exist) — no unsigned bytes can
   ride along,
4. member names must be safe (no absolute paths, no ``..`` — zip-slip),
5. the running core version must satisfy the declared compat range.
"""

from __future__ import annotations

import hashlib
import json
import re
import zipfile
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Any, BinaryIO

from app.config import APP_VERSION
from app.core.extension_signing import (
    PUBLISHER_PATTERN,
    BundleOrigin,
    BundleSigner,
    community_public_keys,
    identify_bundle_signer,
    local_public_keys,
    publisher_public_keys,
    trusted_public_keys,
)
from app.services.catalogue_common import version_tuple

TEAX_SCHEMA = "turboea-extension/1"
MANIFEST_NAME = "manifest.json"
SIGNATURE_NAME = "manifest.sig"

VALID_CAPABILITIES = frozenset({"content", "backend", "frontend", "metamodel"})

# Core capability / data-scope strings a manifest may declare under ``grants``.
# The authoring-affordance grants unlock admin UI features
# (``metamodel.*`` — see api/v1/metamodel.py), the ``core.*`` grants unlock
# SDK bridge access (todos bridge + event subscriptions since SDK 1.2, the
# read-only users bridge since SDK 1.3, the decisions bridge since SDK 1.8 —
# evaluated at call/delivery time via
# registry.grants_for). An unknown grant is a hard BundleError: a signed
# manifest carrying a typo'd scope would otherwise be silently inert. Keep in
# sync with VALID_GRANTS in scripts/extension-tools/teax.py (deliberately
# duplicated — teax is stdlib-vendorable).
VALID_GRANTS = frozenset(
    {
        # No-op since 2.174.0 (#1297): field help text is a core feature every
        # metamodel admin authors. Still accepted so existing manifests lint.
        "metamodel.field_help",
        "metamodel.custom_field_types",
        "core.todos.read",
        "core.todos.write",
        "core.events.todo",
        "core.users.read",
        "core.cards.read",
        "core.cards.write",
        "core.events.card",
        "core.notifications.channel",
        "core.adr.read",
        "core.adr.write",
        "core.risks.read",
        "core.risks.write",
        "core.notifications.send",
        "core.stakeholders.write",
        "core.surveys.read",
        "core.surveys.write",
        # SDK 1.18: the extension offers operations to AI assistants through
        # the MCP server (``get_agent_tools()``; ``extensions/agent_tools.py``).
        "core.agent.tools",
        # SDK 1.22: the extension maintains chosen lifecycle phases of cards
        # (``ctx.data.maintain_lifecycle``; ``extensions/lifecycle_gate.py``).
        # Used together with ``core.cards.write``.
        "core.cards.maintain_lifecycle",
    }
)

# Notification types an extension may declare under ``notifications.types``
# (SDK 1.11): rows of its own in every person's notification preferences,
# labelled from the manifest so a backend-only extension still gets a proper
# row. Gated by the grant that lets the extension send. Keys share the
# ``ext.{key}.`` namespace with permissions and must fit ``notifications.type``
# (String(50)). Deliberately duplicated in scripts/extension-tools/teax.py —
# pinned together by tests/services/test_teax_grants_lint.py.
NOTIFICATION_TYPE_GRANT = "core.notifications.send"
MAX_NOTIFICATION_TYPES_PER_EXTENSION = 5
MAX_NOTIFICATION_TYPE_LABEL_LENGTH = 80
MAX_NOTIFICATION_TYPE_KEY_LENGTH = 50
_NOTIFICATION_TYPE_NAME = re.compile(r"^[a-z][a-z0-9_]*$")


def notification_types_error(block: Any, ext_key: str, grants: list[str]) -> str | None:
    """None when ``block`` is a usable ``notifications`` manifest block, else why not."""
    if not isinstance(block, dict):
        return "notifications must be an object with a types list"
    types = block.get("types")
    if not isinstance(types, list) or not types:
        return "notifications.types must be a non-empty list"
    if NOTIFICATION_TYPE_GRANT not in [str(g) for g in grants]:
        return f"notifications.types requires the {NOTIFICATION_TYPE_GRANT} grant"
    if len(types) > MAX_NOTIFICATION_TYPES_PER_EXTENSION:
        return (
            f"notifications.types allows at most {MAX_NOTIFICATION_TYPES_PER_EXTENSION} "
            f"entries (got {len(types)})"
        )
    prefix = f"ext.{ext_key}."
    seen: set[str] = set()
    for i, entry in enumerate(types):
        where = f"notifications.types[{i}]"
        if not isinstance(entry, dict):
            return f"{where} must be an object"
        key = entry.get("key")
        if (
            not isinstance(key, str)
            or not key.startswith(prefix)
            or not _NOTIFICATION_TYPE_NAME.match(key[len(prefix) :])
        ):
            return f"{where}: key must be {prefix}<name> with <name> matching [a-z][a-z0-9_]*"
        if len(key) > MAX_NOTIFICATION_TYPE_KEY_LENGTH:
            return f"{where}: key exceeds {MAX_NOTIFICATION_TYPE_KEY_LENGTH} characters"
        if key in seen:
            return f"{where}: duplicate key {key!r}"
        seen.add(key)
        label = entry.get("label")
        if not isinstance(label, str) or not label.strip():
            return f"{where}: label must be a non-empty string"
        if len(label) > MAX_NOTIFICATION_TYPE_LABEL_LENGTH:
            return f"{where}: label exceeds {MAX_NOTIFICATION_TYPE_LABEL_LENGTH} characters"
        translations = entry.get("translations")
        if translations is not None and (
            not isinstance(translations, dict)
            or not all(
                isinstance(loc, str)
                and isinstance(text, str)
                and text.strip()
                and len(text) <= MAX_NOTIFICATION_TYPE_LABEL_LENGTH
                for loc, text in translations.items()
            )
        ):
            return (
                f"{where}: translations must map locale codes to non-empty strings of at "
                f"most {MAX_NOTIFICATION_TYPE_LABEL_LENGTH} characters"
            )
        for flag in ("in_app_default", "email_default"):
            if flag in entry and not isinstance(entry[flag], bool):
                return f"{where}: {flag} must be a boolean"
    return None


# fields_schema field types an extension may contribute: the built-in set, or
# a custom type namespaced under the extension's own key (ext.{key}.*).
_BUILTIN_FIELD_TYPES = frozenset(
    {
        "text",
        "multiline_text",
        "number",
        "cost",
        "boolean",
        "date",
        "url",
        "single_select",
        "multiple_select",
        "percentage",
    }
)
KEY_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}$")

# Artwork an extension may ship as its own logo, shown on the Store and
# Installed tabs. Raster or SVG; the suffix allowlist is what stops a manifest
# nominating `manifest.json` or a wheel as its "logo" and thereby making it
# readable through the unauthenticated asset route. Keep in sync with
# LOGO_EXTENSIONS / MAX_LOGO_BYTES in scripts/extension-tools/teax.py
# (deliberately duplicated — teax is stdlib-vendorable).
# Where a contributed field section lands in a card type's stored section order
# (``section_config["__order"]``) the first time anything places it.
#
# Core holds NO opinion beyond the default: an extension says where its own
# section belongs, because "just above Relations" is right for a regulatory
# attribute block and wrong for, say, a post-decision summary meant to read
# last. Grammar: ``start``, ``end``, ``before:<anchor>`` or ``after:<anchor>``.
#
# Anchors are the built-in section keys only. ``custom:N`` is deliberately not
# addressable: it is a POSITIONAL index into the target type's fields_schema,
# so it means a different section on every install.
SECTION_ANCHORS = frozenset(
    {
        "description",
        "eol",
        "lifecycle",
        "hierarchy",
        "successors",
        "tags",
        "relations",
    }
)

# Applied when a contribution declares no placement — which every bundle built
# before the key existed does. Keeps a contributed section with the card's own
# content, matching where custom sections render when no order is stored.
DEFAULT_SECTION_PLACEMENT = "before:relations"


def placement_error(value: object) -> str | None:
    """``None`` when ``value`` is a usable placement, else why it is not.

    Shared by the bundle verifier and (mirrored) by ``teax lint`` so an
    extension cannot pass lint and then fail verify.
    """
    if not isinstance(value, str) or not value.strip():
        return "placement must be a non-empty string"
    spec = value.strip()
    if spec in ("start", "end"):
        return None
    prefix, _, anchor = spec.partition(":")
    if prefix not in ("before", "after") or not anchor:
        return f"placement {spec!r} must be 'start', 'end', 'before:<section>' or 'after:<section>'"
    if anchor not in SECTION_ANCHORS:
        return (
            f"placement {spec!r} anchors on unknown section {anchor!r} "
            f"(one of: {', '.join(sorted(SECTION_ANCHORS))})"
        )
    return None


LOGO_EXTENSIONS = frozenset({".png", ".svg", ".webp", ".jpg", ".jpeg"})
MAX_LOGO_BYTES = 512 * 1024

# Largest single file we will read into memory while hashing (bundle members and
# on-disk re-verification). Bounds the zip-bomb / tampered-file blast radius; no
# legitimate extension member approaches this.
MAX_HASHED_FILE_BYTES = 64 * 1024 * 1024


class BundleError(ValueError):
    """Raised when a ``.teax`` bundle is unsigned, tampered, or malformed."""


# Extension-key prefix reserved for self-built extensions signed with an
# operator key from ``EXTENSION_LOCAL_PUBLIC_KEYS``. The prefix IS the origin,
# enforced both ways by :func:`check_origin` at install and at every boot, so a
# local extension can never collide with, update or impersonate a store one.
# Mirrored in scripts/extension-tools/teax.py (pinned by
# tests/services/test_teax_grants_lint.py).
LOCAL_KEY_PREFIX = "local-"

# Extension-key prefix of the community repository's data-only packs, signed
# with a key from ``DEFAULT_COMMUNITY_PUBLIC_KEYS``. The whole key is
# ``community-<publisher>--<name>``. Mirrored in teax.py like LOCAL_KEY_PREFIX.
COMMUNITY_KEY_PREFIX = "community-"

# Between the publisher and the extension name in a scoped key. A publisher
# name never holds two hyphens in a row, so the first ``--`` is the separator.
PUBLISHER_SEPARATOR = "--"

# The extension-name part of a scoped key.
EXTENSION_NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

# The largest bundle core accepts from an upload or a download.
MAX_BUNDLE_BYTES = 200 * 1024 * 1024

# What an unverifiable bundle's error says, for both install and boot.
UNTRUSTED_SIGNATURE_HINT = (
    "this extension was not signed by a trusted vendor key, nor by an operator key "
    "listed in EXTENSION_LOCAL_PUBLIC_KEYS (a self-built bundle needs its public key "
    "there, and a key starting with 'local-')"
)


def is_local_key(key: object) -> bool:
    """True when ``key`` names a self-built (``local-*``) extension."""
    return isinstance(key, str) and key.startswith(LOCAL_KEY_PREFIX)


def is_community_key(key: object) -> bool:
    """True when ``key`` names a community data pack (``community-*``)."""
    return isinstance(key, str) and key.startswith(COMMUNITY_KEY_PREFIX)


def split_scoped_key(key: object, prefix: str) -> tuple[str, str] | None:
    """``(publisher, name)`` of ``<prefix><publisher>--<name>``, else ``None``.

    Both parts must match their patterns and the whole key core's
    :data:`KEY_PATTERN`.
    """
    if not isinstance(key, str) or not key.startswith(prefix) or not KEY_PATTERN.match(key):
        return None
    publisher, sep, name = key[len(prefix) :].partition(PUBLISHER_SEPARATOR)
    if not sep or not PUBLISHER_PATTERN.match(publisher):
        return None
    if not EXTENSION_NAME_PATTERN.match(name):
        return None
    return publisher, name


def key_origin(
    key: object, publishers: Iterable[str] | None = None
) -> tuple[BundleOrigin, str | None]:
    """``(origin, publisher)`` an extension key stands for.

    A pure function of the key and the configured publisher names (read from
    ``EXTENSION_LOCAL_PUBLIC_KEYS`` when ``publishers`` is not given), which
    install and every boot hold to the key that signed the bundle.
    """
    if is_community_key(key):
        scoped = split_scoped_key(key, COMMUNITY_KEY_PREFIX)
        return "community", scoped[0] if scoped else None
    if is_local_key(key):
        names = set(publisher_public_keys() if publishers is None else publishers)
        scoped = split_scoped_key(key, LOCAL_KEY_PREFIX)
        if scoped is not None and scoped[0] in names:
            return "publisher", scoped[0]
        return "local", None
    return "vendor", None


def check_origin(
    manifest: dict[str, Any], origin: BundleOrigin, publisher: str | None = None
) -> None:
    """Hold a verified manifest's key to the signer that signed it.

    Each key prefix has exactly one class of signer, both ways:

    - ``community-<publisher>--<name>`` ⇔ a community key;
    - ``local-<publisher>--<name>`` of a configured publisher ⇔ that
      publisher's own key;
    - any other ``local-*`` ⇔ an unnamed operator key;
    - anything else ⇔ a vendor key.

    Raises :class:`BundleError` otherwise.
    """
    key = manifest.get("key")
    if origin == "community":
        if split_scoped_key(key, COMMUNITY_KEY_PREFIX) is None:
            raise BundleError(
                f"Bundle {key!r} is signed with the community key, so its extension key must "
                f"be {COMMUNITY_KEY_PREFIX}<publisher>{PUBLISHER_SEPARATOR}<name>"
            )
        return
    if is_community_key(key):
        raise BundleError(
            f"Bundle {key!r} uses the {COMMUNITY_KEY_PREFIX!r} key prefix, which is reserved "
            "for packs signed by the community extension repository"
        )
    if origin == "vendor":
        if is_local_key(key):
            raise BundleError(
                f"Bundle {key!r} is vendor-signed but uses the {LOCAL_KEY_PREFIX!r} key prefix, "
                "which is reserved for self-built extensions"
            )
        return
    if not is_local_key(key):
        raise BundleError(
            f"Bundle {key!r} is signed with a key from EXTENSION_LOCAL_PUBLIC_KEYS, so its "
            f"extension key must start with {LOCAL_KEY_PREFIX!r}"
        )
    key_tier, key_publisher = key_origin(key)
    if origin == "publisher":
        if key_tier != "publisher" or key_publisher != publisher:
            raise BundleError(
                f"Bundle {key!r} is signed with the key of publisher {publisher!r}, so its "
                f"extension key must be {LOCAL_KEY_PREFIX}{publisher}{PUBLISHER_SEPARATOR}<name>"
            )
        return
    if key_tier == "publisher":
        raise BundleError(
            f"Bundle {key!r} belongs to publisher {key_publisher!r}: only the key listed as "
            f"{key_publisher}=<key> in EXTENSION_LOCAL_PUBLIC_KEYS may sign it"
        )


# ---------------------------------------------------------------------------
# Community (data-only) limits
#
# A community pack is signed by the community repository's pipeline, which core
# does not trust beyond "it signed this": every limit below is an ALLOW-list,
# checked at install, at every boot and (append-only) at apply. Mirrored in
# scripts/extension-tools/teax.py, pinned by tests/services/test_teax_grants_lint.py.
# ---------------------------------------------------------------------------

#: Capabilities a community pack may declare.
COMMUNITY_CAPABILITIES = frozenset({"content", "metamodel"})

#: Manifest keys a community pack may carry: identity, version, compatibility,
#: capabilities, its content and metamodel blocks, and descriptive metadata.
#: Anything else — backend, frontend, grants, permissions, notifications,
#: logo, free, or a key core does not know yet — refuses the bundle.
COMMUNITY_MANIFEST_KEYS = frozenset(
    {
        "schema",
        "key",
        "key_id",
        "name",
        "version",
        "vendor",
        "description",
        "homepage",
        "license",
        "changelog",
        "core",
        "sdk_version",
        "entitlement_key",
        "capabilities",
        "content",
        "metamodel",
        "files",
    }
)

#: Bundle members a community pack may carry besides its manifest, its
#: signature and the content files its manifest lists.
COMMUNITY_EXTRA_MEMBERS = frozenset({"CHANGELOG.md", "README.md", "LICENSE"})

#: Where a community pack's content files live: JSON under ``content/``.
COMMUNITY_CONTENT_PATH = re.compile(
    r"^content/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.json$"
)

#: Content sheets a community pack may ship: the content-pack sheets minus
#: ``Calculations`` (a calculation rewrites values on existing cards) and
#: ``Surveys`` (a survey addresses people). Pinned against
#: ``content_pack.CONTENT_ALLOWED_SHEETS`` by the tests.
COMMUNITY_CONTENT_SHEETS = frozenset(
    {
        "CardTypeCategories",
        "CardTypes",
        "RelationTypes",
        "StakeholderRoles",
        "Principles",
        "ComplianceRegs",
        "ResourceTypes",
        "TagGroups",
        "Tags",
        "Cards",
        "CardTags",
        "Relations",
    }
)

# How many problems one refusal names before it summarises the rest.
_MAX_PROBLEMS_SHOWN = 5


def _card_ref(type_key: Any, parent_path: Any, name: Any) -> tuple[str, str]:
    from app.services.workspace_io import schema as ws_schema

    ref = ws_schema.build_ref_string(
        ws_schema.split_escaped_path(str(parent_path or "")), str(name or "")
    )
    return str(type_key or ""), ref


def _shipped(name: Any, names: set[Any]) -> bool:
    """Whether ``name`` is one of ``names`` — never hashing a non-string, which
    a hostile content file may put anywhere."""
    return isinstance(name, str) and name in names


def _community_link_problems(sheets: dict[str, list[Any]]) -> list[str]:
    """Link rows may only name what the same pack ships.

    ``Relations`` and ``CardTags`` rows must reference cards of the pack's own
    ``Cards`` sheet (by type and hierarchy reference, the way the importer
    resolves them), and ``Tags`` / ``CardTags`` only tag groups of its own
    ``TagGroups`` sheet — so a pack can never attach anything to a card or a
    tag group an administrator owns. A ``Cards`` row that names a parent
    (``parent_path``) must find that parent among the same pack's cards of the
    same type, so a pack never hangs a new card under a card an administrator
    owns.
    """
    from app.services.workspace_io import schema as ws_schema

    problems: list[str] = []
    cards = {
        _card_ref(r.get("type"), r.get("parent_path"), r.get("name"))
        for r in sheets.get("Cards", [])
        if isinstance(r, dict)
    }
    for i, row in enumerate(sheets.get("Cards", [])):
        if not isinstance(row, dict):
            continue
        segments = ws_schema.split_escaped_path(str(row.get("parent_path") or ""))
        if not segments:
            continue
        parent = (
            str(row.get("type") or ""),
            ws_schema.build_ref_string(segments[:-1], segments[-1]),
        )
        if parent not in cards:
            problems.append(
                f"Cards row {i + 1}: the parent card {parent[1]!r} ({parent[0]}) is not a card "
                "this pack ships"
            )
    groups = {
        r.get("name")
        for r in sheets.get("TagGroups", [])
        if isinstance(r, dict) and isinstance(r.get("name"), str)
    }
    for i, row in enumerate(sheets.get("Relations", [])):
        if not isinstance(row, dict):
            continue
        for end in ("source", "target"):
            ref = (str(row.get(f"{end}_type") or ""), str(row.get(f"{end}_ref") or ""))
            if ref not in cards:
                problems.append(
                    f"Relations row {i + 1}: the {end} card {ref[1]!r} ({ref[0]}) is not a card "
                    "this pack ships"
                )
    for i, row in enumerate(sheets.get("CardTags", [])):
        if not isinstance(row, dict):
            continue
        ref = (str(row.get("card_type") or ""), str(row.get("card_ref") or ""))
        if ref not in cards:
            problems.append(
                f"CardTags row {i + 1}: the card {ref[1]!r} ({ref[0]}) is not a card this pack "
                "ships"
            )
        if not _shipped(row.get("group_name"), groups):
            problems.append(
                f"CardTags row {i + 1}: the tag group {row.get('group_name')!r} is not a tag "
                "group this pack ships"
            )
    for i, row in enumerate(sheets.get("Tags", [])):
        if isinstance(row, dict) and not _shipped(row.get("group_name"), groups):
            problems.append(
                f"Tags row {i + 1}: the tag group {row.get('group_name')!r} is not a tag group "
                "this pack ships"
            )
    return problems


def _as_list(value: Any) -> list[Any]:
    """``value`` when it is a list, else empty: a wrong-typed block is reported
    by the manifest checks, never iterated."""
    return value if isinstance(value, list) else []


def community_problems(
    manifest: dict[str, Any], members: Iterable[str], read: Callable[[str], bytes]
) -> list[str]:
    """Everything that keeps ``manifest`` + ``members`` from being a community pack.

    ``members`` are the bundle's member paths (zip entries at install, files
    on disk at boot); ``read`` returns a member's bytes. Pure apart from
    ``read``; an empty list means the pack is within the limits.
    """
    problems: list[str] = []
    extra_keys = sorted(set(manifest) - COMMUNITY_MANIFEST_KEYS)
    if extra_keys:
        problems.append(f"manifest keys not allowed in a community pack: {extra_keys}")
    capabilities = manifest.get("capabilities")
    if not isinstance(capabilities, list) or not capabilities:
        problems.append("a community pack must declare the content and/or metamodel capability")
    else:
        unknown = sorted({str(c) for c in capabilities} - COMMUNITY_CAPABILITIES)
        if unknown:
            problems.append(
                f"capabilities not allowed in a community pack: {unknown} (only content and "
                "metamodel)"
            )

    content = manifest.get("content") or []
    if not isinstance(content, list) or not all(isinstance(c, str) for c in content):
        problems.append("content must be a list of file paths")
        content = []
    bad_paths = sorted(c for c in content if not COMMUNITY_CONTENT_PATH.match(c))
    if bad_paths:
        problems.append(f"content files must be JSON under content/: {bad_paths}")
    allowed_members = set(content) | COMMUNITY_EXTRA_MEMBERS | {MANIFEST_NAME, SIGNATURE_NAME}
    stray = sorted(m for m in members if m not in allowed_members)
    if stray:
        problems.append(f"files not allowed in a community pack: {stray}")

    block = manifest.get("metamodel")
    if isinstance(block, dict):
        for i, contrib in enumerate(_as_list(block.get("field_sections"))):
            if not isinstance(contrib, dict):
                continue
            for j, field in enumerate(_as_list(contrib.get("fields"))):
                ftype = field.get("type") if isinstance(field, dict) else None
                if not isinstance(ftype, str) or ftype not in _BUILTIN_FIELD_TYPES:
                    problems.append(
                        f"metamodel.field_sections[{i}].fields[{j}]: a community pack may only "
                        f"use built-in field types, not {ftype!r}"
                    )

    sheets: dict[str, list[Any]] = {}
    for rel in content:
        if rel not in members or not COMMUNITY_CONTENT_PATH.match(rel):
            continue
        try:
            payload = json.loads(read(rel).decode("utf-8"))
        except (OSError, KeyError, ValueError, RecursionError):
            problems.append(f"{rel} is not a readable JSON file")
            continue
        if not isinstance(payload, dict):
            problems.append(f"{rel} must be an object of sheet -> rows")
            continue
        for sheet, rows in payload.items():
            if sheet not in COMMUNITY_CONTENT_SHEETS:
                problems.append(f"{rel}: sheet {sheet!r} is not allowed in a community pack")
                continue
            if isinstance(rows, list):
                sheets.setdefault(sheet, []).extend(rows)
    problems.extend(_community_link_problems(sheets))
    return problems


def check_community_limits(
    manifest: dict[str, Any], members: Iterable[str], read: Callable[[str], bytes]
) -> None:
    """Raise :class:`BundleError` when a community pack breaks its limits."""
    problems = community_problems(manifest, list(members), read)
    if problems:
        shown = "; ".join(problems[:_MAX_PROBLEMS_SHOWN])
        more = len(problems) - _MAX_PROBLEMS_SHOWN
        suffix = f" (and {more} more)" if more > 0 else ""
        raise BundleError(
            f"Community pack {manifest.get('key')!r} is outside the data-only limits: "
            f"{shown}{suffix}"
        )


@dataclass(frozen=True)
class VerifiedBundle:
    """A bundle whose signature, hashes, and manifest all checked out."""

    manifest: dict[str, Any]
    path: Path
    # Which trust tier signed it: the vendor, an operator key (self-built), a
    # named publisher's key, or the community key.
    origin: BundleOrigin
    # The publisher whose key signed it (``publisher`` tier only).
    publisher: str | None = None

    @property
    def key(self) -> str:
        return str(self.manifest["key"])

    @property
    def version(self) -> str:
        return str(self.manifest["version"])

    @property
    def capabilities(self) -> list[str]:
        return list(self.manifest.get("capabilities", []))

    @property
    def free(self) -> bool:
        """Whether this extension runs without a license entitlement."""
        return self.manifest.get("free") is True

    @property
    def logo(self) -> str | None:
        """Relative path of the bundle's own logo artwork, if it ships one."""
        return extension_logo_path(self.manifest)


def extension_logo_path(manifest: dict[str, Any]) -> str | None:
    """The manifest's declared logo as a validated relative path, or ``None``.

    Pure and total — an absent, malformed or ineligible ``logo`` yields
    ``None`` rather than raising, so the serving path can ask without a
    try/except while :func:`_validate_manifest` turns "declared but invalid"
    into a hard :class:`BundleError`. Having exactly one implementation of the
    rules is the point: the validator, the API layer and the asset route must
    agree on what the logo path *is*, or the route would serve something the
    validator never approved.
    """
    raw = manifest.get("logo")
    if not isinstance(raw, str):
        return None
    rel = raw.strip()
    if not rel or not _safe_member_name(rel):
        return None
    if PurePosixPath(rel).suffix.lower() not in LOGO_EXTENSIONS:
        return None
    return rel


def _safe_member_name(name: str) -> bool:
    """Reject absolute paths, drive letters, backslashes, and ``..`` segments."""
    if not name or name.endswith("/"):
        return False
    if "\\" in name or name.startswith("/"):
        return False
    parts = PurePosixPath(name).parts
    return bool(parts) and ".." not in parts and not PurePosixPath(name).is_absolute()


def verify_files_on_disk(manifest: dict[str, Any], base_dir: Path) -> None:
    """Re-hash every file in the signed ``files`` map against ``base_dir``.

    The at-rest counterpart to the in-zip check in :func:`_verify_zip`: the
    manifest signature only pins the *manifest* bytes, and the manifest in
    turn pins each file's sha256 — so re-hashing the extracted files is what
    makes tampering with code on the extensions volume detectable at boot.
    Raises :class:`BundleError` on any missing file, unsafe path, oversized
    member, or hash mismatch.
    """
    files = manifest.get("files")
    if not isinstance(files, dict):
        raise BundleError("Bundle manifest is missing the files hash map")
    for member, expected in files.items():
        if not isinstance(member, str) or not _safe_member_name(member):
            raise BundleError(f"Bundle manifest lists an unsafe path: {member}")
        target = base_dir / member
        if not target.is_file():
            raise BundleError(f"Installed extension is missing a signed file: {member}")
        if target.stat().st_size > MAX_HASHED_FILE_BYTES:
            raise BundleError(f"Installed extension file is implausibly large: {member}")
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        if digest != expected:
            raise BundleError(f"Installed extension file hash mismatch (tampered?): {member}")


#: Optional manifest blocks core reads structurally, by the JSON type each
#: must have when present (``grants``, ``notifications``, ``metamodel``,
#: ``logo`` and ``files`` have checks of their own). A signed manifest is
#: still untrusted input (a community key is assumed hostile), so a wrong type
#: is refused here as a BundleError rather than left to raise something else
#: further down.
_FIELD_TYPES: dict[str, tuple[type, str]] = {
    "content": (list, "a list of file paths"),
    "backend": (dict, "an object"),
    "frontend": (dict, "an object"),
    "core": (dict, "an object"),
}


def _check_field_types(manifest: dict[str, Any]) -> None:
    """Refuse an optional manifest field of the wrong JSON type."""
    for name, (kind, what) in _FIELD_TYPES.items():
        value = manifest.get(name)
        if value is not None and not isinstance(value, kind):
            raise BundleError(f"Bundle manifest field `{name}` must be {what}")
    content = manifest.get("content")
    if isinstance(content, list) and not all(isinstance(c, str) for c in content):
        raise BundleError("Bundle manifest field `content` must be a list of file paths")
    backend = manifest.get("backend") or {}
    if "entrypoint" in backend and not isinstance(backend["entrypoint"], str):
        raise BundleError("Bundle manifest field `backend.entrypoint` must be a string")
    wheels = backend.get("wheels")
    if wheels is not None and (
        not isinstance(wheels, list) or not all(isinstance(w, str) for w in wheels)
    ):
        raise BundleError("Bundle manifest field `backend.wheels` must be a list of file paths")
    frontend = manifest.get("frontend") or {}
    if "entry" in frontend and not isinstance(frontend["entry"], str):
        raise BundleError("Bundle manifest field `frontend.entry` must be a string")


def _manifest_version(value: Any, field_name: str) -> tuple[int, ...]:
    """A manifest version string as a comparable tuple; BundleError when it is not one."""
    if not isinstance(value, str) or len(value) > 64:
        raise BundleError(f"Bundle manifest field `{field_name}` must be a version like 2.244.0")
    try:
        return version_tuple(value)
    except ValueError as exc:  # e.g. a digit int() cannot read, or thousands of them
        raise BundleError(
            f"Bundle manifest field `{field_name}` must be a version like 2.244.0"
        ) from exc


def _validate_manifest(manifest: dict[str, Any], core_version: str) -> None:
    if manifest.get("schema") != TEAX_SCHEMA:
        raise BundleError("Bundle manifest has an unsupported or missing schema")

    key = manifest.get("key")
    if not isinstance(key, str) or not KEY_PATTERN.match(key):
        raise BundleError("Bundle key must be 2-64 chars of lowercase letters, digits, and hyphens")
    for field_name in ("name", "version"):
        if not isinstance(manifest.get(field_name), str) or not manifest[field_name].strip():
            raise BundleError(f"Bundle manifest is missing {field_name}")

    capabilities = manifest.get("capabilities")
    if not isinstance(capabilities, list) or not capabilities:
        raise BundleError("Bundle manifest must declare at least one capability")
    if not all(isinstance(c, str) for c in capabilities):
        raise BundleError("Bundle manifest field `capabilities` must be a list of strings")
    unknown = set(capabilities) - VALID_CAPABILITIES
    if unknown:
        raise BundleError(f"Bundle declares unknown capabilities: {sorted(unknown)}")

    # Optional ``free`` flag: a free extension needs no license entitlement to
    # run. Orthogonal to capabilities. When present it must be a real boolean.
    if "free" in manifest and not isinstance(manifest["free"], bool):
        raise BundleError("Bundle manifest field `free` must be a boolean")

    # Optional ``grants``: core capability / data-scope strings. Hard-fail on
    # unknowns — a typo'd scope in a signed manifest must surface at
    # install/verify time, not sit silently inert until a bridge call 403s.
    if "grants" in manifest:
        grants = manifest["grants"]
        if not isinstance(grants, list) or not all(isinstance(g, str) for g in grants):
            raise BundleError("Bundle manifest field `grants` must be a list of strings")
        unknown_grants = set(grants) - VALID_GRANTS
        if unknown_grants:
            raise BundleError(f"Bundle declares unknown grants: {sorted(unknown_grants)}")

    # Optional ``notifications``: types the extension declares as rows of its
    # own in the preferences dialog (SDK 1.11). Namespaced like permissions
    # and gated on the send grant, so an extension that may not notify anyone
    # cannot register a switch either.
    if "notifications" in manifest:
        problem = notification_types_error(
            manifest["notifications"], key, list(manifest.get("grants") or [])
        )
        if problem:
            raise BundleError(f"Bundle manifest: {problem}")

    # Optional ``sdk_version``: when present it must be major.minor. The
    # loader's compatibility check reads the code attribute, but a malformed
    # manifest value is still an authoring error worth failing early.
    if "sdk_version" in manifest and not re.fullmatch(r"\d+\.\d+", str(manifest["sdk_version"])):
        raise BundleError("Bundle manifest field `sdk_version` must look like `1.2`")

    _check_field_types(manifest)
    if "content" in capabilities and not manifest.get("content"):
        raise BundleError("Bundle declares the content capability but lists no content files")
    if "backend" in capabilities:
        backend = manifest.get("backend") or {}
        if not isinstance(backend, dict) or not backend.get("entrypoint"):
            raise BundleError("Bundle declares the backend capability but no entrypoint")
    if "frontend" in capabilities:
        frontend = manifest.get("frontend") or {}
        if not isinstance(frontend, dict) or not frontend.get("entry"):
            raise BundleError("Bundle declares the frontend capability but no entry file")
    if "metamodel" in capabilities:
        _validate_metamodel_block(manifest, key)
    elif manifest.get("metamodel"):
        raise BundleError(
            "Bundle carries a metamodel block but does not declare the metamodel capability"
        )

    files = manifest.get("files")
    if not isinstance(files, dict):
        raise BundleError("Bundle manifest is missing the files hash map")

    if "logo" in manifest:
        logo = extension_logo_path(manifest)
        if logo is None:
            raise BundleError(
                "Bundle manifest field `logo` must be a relative path inside the bundle "
                f"ending in one of {sorted(LOGO_EXTENSIONS)}"
            )
        if logo not in files:
            # The whole security story in one line: the logo is served
            # unauthenticated, so it must be covered by manifest.sig and by the
            # per-boot on-disk re-hash. A file dropped onto the volume beside a
            # signed manifest is never served — it quarantines the extension.
            raise BundleError(f"Bundle logo is not covered by the signed files map: {logo}")

    core = manifest.get("core") or {}
    if not isinstance(core, dict) or not core.get("min"):
        raise BundleError("Bundle manifest is missing the core compatibility range")
    running = version_tuple(core_version)
    if running < _manifest_version(core["min"], "core.min"):
        raise BundleError(
            f"Extension requires Turbo EA >= {core['min']} (this instance runs {core_version})"
        )
    max_exclusive = core.get("max_exclusive")
    if max_exclusive and running >= _manifest_version(max_exclusive, "core.max_exclusive"):
        raise BundleError(
            f"Extension supports Turbo EA < {max_exclusive} (this instance runs {core_version})"
        )


def _validate_metamodel_block(manifest: dict[str, Any], ext_key: str) -> None:
    """Shape-check ``manifest["metamodel"]["field_sections"]``.

    Contributed field types must be built-in or namespaced under THIS
    extension (``ext.{key}.*``) so one extension can never squat on
    another's custom types.
    """
    block = manifest.get("metamodel")
    if not isinstance(block, dict):
        raise BundleError("metamodel capability requires a metamodel object in the manifest")
    sections = block.get("field_sections")
    subtype_rows = block.get("subtypes")
    if (not isinstance(sections, list) or not sections) and (
        not isinstance(subtype_rows, list) or not subtype_rows
    ):
        raise BundleError(
            "metamodel block must declare a non-empty field_sections and/or subtypes list"
        )
    if sections is not None and not isinstance(sections, list):
        raise BundleError("metamodel.field_sections must be a list")
    if subtype_rows is not None:
        if not isinstance(subtype_rows, list):
            raise BundleError("metamodel.subtypes must be a list")
        for i, contrib in enumerate(subtype_rows):
            where = f"metamodel.subtypes[{i}]"
            if not isinstance(contrib, dict):
                raise BundleError(f"{where} must be an object")
            if not isinstance(contrib.get("card_type"), str) or not contrib["card_type"].strip():
                raise BundleError(f"{where} is missing card_type")
            rows = contrib.get("subtypes")
            if not isinstance(rows, list) or not rows:
                raise BundleError(f"{where} must declare a non-empty subtypes list")
            for j, s in enumerate(rows):
                sw = f"{where}.subtypes[{j}]"
                if not isinstance(s, dict):
                    raise BundleError(f"{sw} must be an object")
                for req in ("key", "label"):
                    if not isinstance(s.get(req), str) or not s[req].strip():
                        raise BundleError(f"{sw} is missing {req}")
    for i, contrib in enumerate(sections or []):
        where = f"metamodel.field_sections[{i}]"
        if not isinstance(contrib, dict):
            raise BundleError(f"{where} must be an object")
        for req in ("card_type", "section"):
            if not isinstance(contrib.get(req), str) or not contrib[req].strip():
                raise BundleError(f"{where} is missing {req}")
        if "placement" in contrib:
            problem = placement_error(contrib["placement"])
            if problem:
                raise BundleError(f"{where}: {problem}")
        fields = contrib.get("fields")
        if not isinstance(fields, list) or not fields:
            raise BundleError(f"{where} must declare a non-empty fields list")
        for j, f in enumerate(fields):
            fw = f"{where}.fields[{j}]"
            if not isinstance(f, dict):
                raise BundleError(f"{fw} must be an object")
            for req in ("key", "label", "type"):
                if not isinstance(f.get(req), str) or not f[req].strip():
                    raise BundleError(f"{fw} is missing {req}")
            ftype = f["type"]
            if ftype not in _BUILTIN_FIELD_TYPES and not ftype.startswith(f"ext.{ext_key}."):
                raise BundleError(
                    f"{fw}: type {ftype!r} must be a built-in field type or "
                    f"namespaced ext.{ext_key}.*"
                )


def parse_manifest_bytes(manifest_bytes: bytes) -> dict[str, Any]:
    """The verified ``manifest.json`` as an object; BundleError on anything else.

    ``ValueError`` covers bad JSON, bad UTF-8 and an integer literal too long
    to read; ``RecursionError`` a document nested deeper than the parser goes.
    """
    try:
        manifest = json.loads(manifest_bytes)
    except (ValueError, RecursionError) as exc:
        raise BundleError("Bundle manifest is not valid JSON") from exc
    if not isinstance(manifest, dict):
        raise BundleError("Bundle manifest must be a JSON object")
    return manifest


def _verify_zip(zf: zipfile.ZipFile, *, core_version: str) -> tuple[dict[str, Any], BundleSigner]:
    names = zf.namelist()
    # Duplicate entry names let a bundle carry two members with the same path;
    # namelist() reports both while read(name) returns the last, so verify and
    # extract could otherwise be tricked into disagreeing. Reject outright.
    if len(names) != len(set(names)):
        raise BundleError("Bundle contains duplicate entry names")
    if MANIFEST_NAME not in names:
        raise BundleError(f"Bundle is missing {MANIFEST_NAME}")
    if SIGNATURE_NAME not in names:
        raise BundleError(f"Bundle is missing {SIGNATURE_NAME} — refusing unsigned extension")

    if not (
        trusted_public_keys()
        or local_public_keys()
        or publisher_public_keys()
        or community_public_keys()
    ):
        raise BundleError(
            "This build has no extension vendor key configured — bundles cannot be verified"
        )

    # Bound the manifest's decompressed size before reading it — the manifest is
    # the one member read pre-verification, so cap the deflate-bomb surface.
    if zf.getinfo(MANIFEST_NAME).file_size > MAX_HASHED_FILE_BYTES:
        raise BundleError("Bundle manifest is implausibly large")
    manifest_bytes = zf.read(MANIFEST_NAME)
    signature_b64 = zf.read(SIGNATURE_NAME).decode("ascii", errors="replace").strip()
    # Only vendor keys permitted to sign *bundles* are considered, so a
    # license-only key (store-1) can never validate installable code; then the
    # community and operator keys, which are bundle-only by construction.
    signer = identify_bundle_signer(manifest_bytes, signature_b64)
    if signer is None:
        raise BundleError(f"Bundle signature verification failed — {UNTRUSTED_SIGNATURE_HINT}")

    # Signature verified — the manifest bytes are now trusted input.
    manifest = parse_manifest_bytes(manifest_bytes)

    _validate_manifest(manifest, core_version)
    check_origin(manifest, signer.tier, signer.publisher)

    # The manifest carries hashes, not sizes, so the logo's size is checked
    # here where the zip entry is at hand. Once verified it is pinned by its
    # hash, so no per-request size check is ever needed.
    logo_rel = extension_logo_path(manifest)
    if logo_rel is not None and zf.getinfo(logo_rel).file_size > MAX_LOGO_BYTES:
        raise BundleError(f"Bundle logo is larger than {MAX_LOGO_BYTES // 1024} KB: {logo_rel}")

    files: dict[str, str] = manifest["files"]
    members = [n for n in names if n not in (MANIFEST_NAME, SIGNATURE_NAME) and not n.endswith("/")]
    for member in members:
        if not _safe_member_name(member):
            raise BundleError(f"Bundle contains an unsafe path: {member}")
        expected = files.get(member)
        if expected is None:
            raise BundleError(
                f"Bundle contains a file not covered by the signed manifest: {member}"
            )
        digest = hashlib.sha256(zf.read(member)).hexdigest()
        if digest != expected:
            raise BundleError(f"Bundle file hash mismatch (tampered?): {member}")
    missing = set(files) - set(members)
    if missing:
        raise BundleError(f"Bundle is missing files listed in the manifest: {sorted(missing)}")

    if signer.tier == "community":
        check_community_limits(manifest, members, zf.read)

    return manifest, signer


def read_bundle(path: Path, *, core_version: str = APP_VERSION) -> VerifiedBundle:
    """Open, verify, and describe a ``.teax`` bundle on disk.

    Raises :class:`BundleError` on any provenance, integrity, schema, or
    compatibility problem. Never extracts anything.
    """
    try:
        with zipfile.ZipFile(path) as zf:
            manifest, signer = _verify_zip(zf, core_version=core_version)
    except zipfile.BadZipFile as exc:
        raise BundleError("Uploaded file is not a valid .teax bundle (bad zip)") from exc
    return VerifiedBundle(
        manifest=manifest, path=Path(path), origin=signer.tier, publisher=signer.publisher
    )


def read_bundle_fileobj(fileobj: BinaryIO, *, core_version: str = APP_VERSION) -> dict[str, Any]:
    """Verify a bundle from an open binary stream and return its manifest."""
    try:
        with zipfile.ZipFile(fileobj) as zf:
            return _verify_zip(zf, core_version=core_version)[0]
    except zipfile.BadZipFile as exc:
        raise BundleError("Uploaded file is not a valid .teax bundle (bad zip)") from exc
