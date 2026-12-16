#!/usr/bin/env python3
"""teax — build, sign, and verify Turbo EA extension bundles and licenses.

Self-contained on purpose (stdlib + the `cryptography` package only) so it
can be vendored into private extension repos and run in CI or on an
air-gapped operator machine. The formats match the verifiers in
`backend/app/services/extensions/` exactly:

- bundles: Ed25519 signature over the RAW manifest.json bytes (manifest.sig)
  plus a per-file sha256 map inside the signed manifest,
- licenses: envelope {schema, key_id, payload: b64(json), signature}.

Commands
--------
  keygen                            Generate an Ed25519 keypair (base64 raw)
  pack <dir> --key <priv>          Build + sign a .teax bundle from a source dir
  verify <bundle> --pubkey <pub>   Verify a bundle offline
  sign-license <payload.json> --key <priv>   Produce a signed license file
  verify-license <file> --pubkey <pub>       Verify a license file
  lint <dir>                        Sanity-check an extension source dir

Self-built extensions: an operator building for their own instance runs
`keygen`, sets the printed TEAX_PUBLIC_KEY in the backend's
EXTENSION_LOCAL_PUBLIC_KEYS, names the extension `local-<something>` and
packs with the private key. See docs/admin/extension-authoring.md.

The source dir layout expected by `pack`/`lint`:

  my-extension/
    extension.json    # manifest WITHOUT schema/files (added by pack)
    content/*.json    # optional content-pack payloads
    wheels/*.whl      # optional backend wheels (py3-none-any only)
    frontend/*.js     # optional UI bundle(s)
    docs/**           # optional

Keys: pass private keys via --key-file or the TEAX_SIGNING_KEY env var in
CI; --key on the command line is fine for local use.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import re
import sys
import zipfile
from pathlib import Path, PurePosixPath
from typing import Any

try:
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import (
        Ed25519PrivateKey,
        Ed25519PublicKey,
    )
except ImportError:  # pragma: no cover
    print(
        "teax requires the 'cryptography' package: pip install cryptography",
        file=sys.stderr,
    )
    sys.exit(2)

TEAX_SCHEMA = "turboea-extension/1"
LICENSE_SCHEMA = "turboea-license/1"
MANIFEST_NAME = "manifest.json"
SIGNATURE_NAME = "manifest.sig"
SOURCE_MANIFEST = "extension.json"
# Extension-key prefix of self-built extensions, signed with an operator key
# listed in the backend's EXTENSION_LOCAL_PUBLIC_KEYS. Core requires it on a
# locally signed bundle and refuses it on a vendor-signed one. Deliberately
# duplicated from backend/app/services/extensions/bundle.py (LOCAL_KEY_PREFIX).
LOCAL_KEY_PREFIX = "local-"
# Extension-key prefix of community data packs: `community-<publisher>--<name>`,
# signed by the community repository's key and held to the data-only limits
# below (core checks them at install, at every boot and at apply). Mirrored from
# bundle.py, pinned by tests/services/test_teax_grants_lint.py.
COMMUNITY_KEY_PREFIX = "community-"
COMMUNITY_KEY_ID = "community-1"
PUBLISHER_SEPARATOR = "--"
PUBLISHER_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}\Z")
EXTENSION_NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*\Z")
COMMUNITY_CAPABILITIES = {"content", "metamodel"}
COMMUNITY_MANIFEST_KEYS = {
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
COMMUNITY_EXTRA_MEMBERS = {"CHANGELOG.md", "README.md", "LICENSE"}
COMMUNITY_CONTENT_PATH = re.compile(
    r"^content/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.json\Z"
)
COMMUNITY_CONTENT_SHEETS = {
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
# The one module tree of core an extension's backend code may import.
SDK_MODULE = "app.services.extensions.sdk"
VALID_CAPABILITIES = {"content", "backend", "frontend", "metamodel"}
# Core capability / data-scope strings a manifest may declare under `grants`.
# Deliberately duplicated from backend/app/services/extensions/bundle.py
# (VALID_GRANTS) — teax stays stdlib-vendorable into private repos.
VALID_GRANTS = {
    # No-op since core 2.174.0 (#1297): field help text is a core feature.
    # Still accepted so existing manifests keep linting.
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
    "core.agent.tools",
    "core.cards.maintain_lifecycle",
}
# Artwork an extension may ship as its own logo (manifest `logo`), shown on the
# Store and Installed tabs. Deliberately duplicated from
# backend/app/services/extensions/bundle.py (LOGO_EXTENSIONS / MAX_LOGO_BYTES).
# Mirrors app.services.extensions.bundle — pinned by test_teax_grants_lint.py.
# Where a contributed field section lands in a card type's stored section order
# the first time anything places it. Core holds no opinion beyond the default;
# the extension says where its own section belongs. Anchors are built-in
# section keys only — `custom:N` is positional and means a different section
# on every install.
SECTION_ANCHORS = {
    "description",
    "eol",
    "lifecycle",
    "hierarchy",
    "successors",
    "tags",
    "relations",
}
DEFAULT_SECTION_PLACEMENT = "before:relations"


def placement_error(value):
    """None when `value` is a usable placement, else why it is not."""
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
_NOTIFICATION_TYPE_NAME = re.compile(r"^[a-z][a-z0-9_]*\Z")


def notification_types_error(block, ext_key, grants):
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
    seen = set()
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


LOGO_EXTENSIONS = {".png", ".svg", ".webp", ".jpg", ".jpeg"}
MAX_LOGO_BYTES = 512 * 1024
# Grants that require SDK 1.2+ surfaces at runtime.
SDK_1_2_GRANT_PREFIXES = ("core.",)
# Grants that require the SDK 1.3 users bridge specifically.
SDK_1_3_GRANTS = {"core.users.read"}
# Grants that require the SDK 1.5 inventory bridge / card events specifically.
SDK_1_5_GRANTS = {"core.cards.read", "core.cards.write", "core.events.card"}
# Grants that require the SDK 1.6 notification-channel surface specifically.
SDK_1_6_GRANTS = {"core.notifications.channel"}
# Grants that require the SDK 1.8 decisions bridge specifically.
SDK_1_8_GRANTS = {"core.adr.read", "core.adr.write"}
# Grants that require the SDK 1.18 agent-tools hook (operations offered to AI
# assistants through the MCP server).
SDK_1_18_GRANTS = {"core.agent.tools"}
# Grants that require the SDK 1.22 maintained-lifecycle bridge calls.
SDK_1_22_GRANTS = {"core.cards.maintain_lifecycle"}
# Manifest keys that require the SDK 1.11 surface (extension-declared
# notification types + the `detail` flag on the notify bridge).
SDK_1_11_MANIFEST_KEYS = {"notifications"}
BUILTIN_FIELD_TYPES = {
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
KEY_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}\Z")
CONTENT_SHEETS = {
    "CardTypeCategories",
    "CardTypes",
    "RelationTypes",
    "StakeholderRoles",
    "Calculations",
    "Principles",
    "ComplianceRegs",
    "ResourceTypes",
    "TagGroups",
    "Tags",
    "Cards",
    "CardTags",
    "Relations",
    "Surveys",
}


def split_scoped_key(key, prefix):
    """`(publisher, name)` of `<prefix><publisher>--<name>`, else None."""
    if not isinstance(key, str) or not key.startswith(prefix) or not KEY_PATTERN.match(key):
        return None
    publisher, sep, name = key[len(prefix) :].partition(PUBLISHER_SEPARATOR)
    if not sep or not PUBLISHER_PATTERN.match(publisher):
        return None
    if not EXTENSION_NAME_PATTERN.match(name):
        return None
    return publisher, name


def _split_escaped_path(path):
    """A `parent_path` cell's segment names (the workspace format's ` / ` with
    `\\` escapes) — mirrors workspace_io.schema.split_escaped_path."""
    if not path or not str(path).strip():
        return []
    path = str(path)
    segments, buf, i = [], [], 0
    while i < len(path):
        ch = path[i]
        if ch == "\\" and i + 1 < len(path):
            buf.append(path[i : i + 2])
            i += 2
            continue
        if path[i : i + 3] == " / ":
            segments.append("".join(buf))
            buf = []
            i += 3
            continue
        buf.append(ch)
        i += 1
    segments.append("".join(buf))
    out = []
    for seg in segments:
        seg = seg.strip()
        if not seg:
            continue
        chars, j = [], 0
        while j < len(seg):
            if seg[j] == "\\" and j + 1 < len(seg):
                chars.append(seg[j + 1])
                j += 2
                continue
            chars.append(seg[j])
            j += 1
        out.append("".join(chars))
    return out


def _encode_ref(parts):
    def enc(segment):
        return segment.replace("\\", "\\\\").replace("/", "\\/")

    return " / ".join(enc(p) for p in parts)


def _card_ref(type_key, parent_path, name):
    return str(type_key or ""), _encode_ref([*_split_escaped_path(parent_path), str(name or "")])


def _shipped(name, names):
    """Whether `name` is one of `names` — never hashing a non-string, which a
    hostile content file may put anywhere. Mirrors bundle._shipped."""
    return isinstance(name, str) and name in names


def _as_list(value):
    """`value` when it is a list, else empty (mirrors bundle._as_list)."""
    return value if isinstance(value, list) else []


#: Size and row caps of a community pack. The community repository accepts at
#: most 5000 content rows and 5 MiB of source; core is never stricter. The byte
#: cap counts every member as it inflates (declared sizes at install, file
#: sizes on disk at boot).
COMMUNITY_MAX_ROWS = 5000
COMMUNITY_MAX_UNPACKED_BYTES = 8 * 1024 * 1024

#: Columns of a community pack's content rows whose effect reaches beyond the
#: row, and the only values the pack may give them (absent or ``null`` is
#: always fine). The engine also clamps them on every row an append-only run
#: creates (``workspace_io.append_only.APPEND_ONLY_CLAMPS``), so a value that
#: slipped past this readable refusal still never lands.
COMMUNITY_REFUSED_VALUES: dict[str, dict[str, tuple[Any, ...]]] = {
    "CardTypeCategories": {"built_in": (False,)},
    "CardTypes": {"built_in": (False,), "role_permissions": ({},)},
    "RelationTypes": {
        "built_in": (False,),
        "source_mandatory": (False,),
        "target_mandatory": (False,),
    },
    "TagGroups": {"mandatory": (False,)},
    "StakeholderRoles": {"required": (False,)},
    "Cards": {"approval_status": ("", "DRAFT")},
    "ComplianceRegs": {"built_in": (False,)},
    "ResourceTypes": {"built_in": (False,)},
}

#: A field a community pack contributes to a card type is named
#: ``comm_<name>``: the prefix is reserved for community packs, so a pack can
#: never take a key a vendor or core field adopts later.
COMMUNITY_FIELD_KEY = re.compile(r"^comm_[A-Za-z0-9_]{1,59}\Z")
COMMUNITY_MAX_LABEL = 80
COMMUNITY_MAX_HELP = 200
COMMUNITY_MAX_NAME = 100
COMMUNITY_MAX_DESCRIPTION = 2000
COMMUNITY_MAX_FIELDS = 100
COMMUNITY_MAX_OPTIONS = 200
COMMUNITY_MAX_SUBTYPES = 50
COMMUNITY_MAX_TRANSLATIONS = 50
_COMMUNITY_VERSION = re.compile(r"^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\Z")
_COMMUNITY_KEY_ID = re.compile(r"^community-[0-9]{1,4}\Z")
_LOCALE = re.compile(r"^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?\Z")
_OPTION_KEY = re.compile(r"^[A-Za-z0-9_.-]{1,64}\Z")
_COLOR = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\Z")
_SDK_VERSION = re.compile(r"^[0-9]{1,4}\.[0-9]{1,4}\Z")

#: Characters no community text may hold: line and paragraph separators, the
#: zero-width and directional marks, the bidi embeddings, overrides and
#: isolates, and the byte-order mark. (Control characters are refused by
#: category.) Mirrored by ``community_catalog`` for catalogue text.
HIDDEN_CHARACTERS = frozenset(
    "\u2028\u2029\u200b\u200c\u200d\u200e\u200f"
    "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"
)


def is_plain_text(value: Any, max_length: int) -> bool:
    """A non-empty, trimmed, single-line string of at most ``max_length``
    characters with no control, bidi, zero-width or separator character."""
    import unicodedata

    if not isinstance(value, str) or not value.strip() or value != value.strip():
        return False
    if len(value) > max_length:
        return False
    return not any(
        unicodedata.category(ch) in ("Cc", "Cs") or ch in HIDDEN_CHARACTERS for ch in value
    )


def _label_problem(value: Any, where: str, max_length: int = COMMUNITY_MAX_LABEL) -> str | None:
    """Why ``value`` is not a community label, else ``None``: plain text of at
    most ``max_length`` characters that carries no link."""
    if not is_plain_text(value, max_length):
        return (
            f"{where} must be plain single-line text of at most {max_length} characters "
            "(no control, bidi or zero-width characters)"
        )
    lowered = value.lower()
    if "://" in lowered or "www." in lowered:
        return f"{where} may not carry a link"
    return None


def _translations_problems(
    value: Any, where: str, max_length: int = COMMUNITY_MAX_LABEL
) -> list[str]:
    """A ``{locale: text}`` map of community labels, else what is wrong with it."""
    if value is None:
        return []
    if not isinstance(value, dict) or len(value) > COMMUNITY_MAX_TRANSLATIONS:
        return [
            f"{where} must be an object of at most {COMMUNITY_MAX_TRANSLATIONS} "
            "locale -> text entries"
        ]
    problems = []
    for locale, text in value.items():
        if not _LOCALE.match(locale):
            problems.append(f"{where}: {locale!r} is not a locale code")
            continue
        problem = _label_problem(text, f"{where}.{locale}", max_length)
        if problem:
            problems.append(problem)
    return problems


def _is_whole(value: Any, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def _community_field_problems(field: Any, where: str) -> list[str]:
    if not isinstance(field, dict):
        return []  # the shape check refuses it
    problems: list[str] = []
    key = field.get("key")
    if not isinstance(key, str) or not COMMUNITY_FIELD_KEY.match(key):
        problems.append(
            f"{where}: a community field key must be comm_<name> (letters, digits, _), not {key!r}"
        )
    if field.get("required") not in (None, False):
        problems.append(f"{where}: a community field may not be required")
    if field.get("weight") not in (None, 0):
        problems.append(
            f"{where}: a community field may not weigh in data quality (weight must be 0)"
        )
    for name, max_length in (("label", COMMUNITY_MAX_LABEL), ("group", COMMUNITY_MAX_LABEL)):
        if name in field or name == "label":
            problem = _label_problem(field.get(name), f"{where}.{name}", max_length)
            if problem:
                problems.append(problem)
    for name, max_length in (("help", COMMUNITY_MAX_HELP), ("badge", COMMUNITY_MAX_LABEL)):
        if field.get(name) is not None:
            problem = _label_problem(field[name], f"{where}.{name}", max_length)
            if problem:
                problems.append(problem)
    for name, max_length in (
        ("translations", COMMUNITY_MAX_LABEL),
        ("helpTranslations", COMMUNITY_MAX_HELP),
        ("badgeTranslations", COMMUNITY_MAX_LABEL),
    ):
        problems.extend(_translations_problems(field.get(name), f"{where}.{name}", max_length))
    if "column" in field and not _is_whole(field["column"], 0, 3):
        problems.append(f"{where}.column must be a whole number from 0 to 3")
    if "readonly" in field and not isinstance(field["readonly"], bool):
        problems.append(f"{where}.readonly must be true or false")
    config = field.get("config")
    if config is not None and (
        not isinstance(config, dict)
        or len(config) > 20
        or not all(
            isinstance(k, str)
            and len(k) <= 64
            and (
                v is None
                or isinstance(v, (bool, int, float))
                or (isinstance(v, str) and len(v) <= COMMUNITY_MAX_HELP)
            )
            for k, v in config.items()
        )
    ):
        problems.append(
            f"{where}.config must be an object of at most 20 plain values (text, number, "
            "true / false)"
        )
    options = field.get("options")
    if options is not None:
        if not isinstance(options, list) or len(options) > COMMUNITY_MAX_OPTIONS:
            problems.append(
                f"{where}.options must be a list of at most {COMMUNITY_MAX_OPTIONS} options"
            )
        else:
            for k, option in enumerate(options):
                problems.extend(_option_problems(option, f"{where}.options[{k}]"))
    return problems


def _option_problems(option: Any, where: str) -> list[str]:
    """A select option (or a subtype): ``key``, ``label``, ``color``, ``translations``."""
    if not isinstance(option, dict):
        return [f"{where} must be an object"]
    problems: list[str] = []
    key = option.get("key")
    if not isinstance(key, str) or not _OPTION_KEY.match(key):
        problems.append(f"{where}.key must be 1-64 letters, digits, '_', '.' or '-'")
    problem = _label_problem(option.get("label"), f"{where}.label")
    if problem:
        problems.append(problem)
    color = option.get("color")
    if color is not None and (not isinstance(color, str) or not _COLOR.match(color)):
        problems.append(f"{where}.color must be a #rgb or #rrggbb colour")
    problems.extend(_translations_problems(option.get("translations"), f"{where}.translations"))
    return problems


def _community_metamodel_problems(block: Any) -> list[str]:
    """What a community pack's ``metamodel`` block may not do.

    Contributing fields and subtypes to existing card types is the point of
    the tier, so the limits keep it harmless to what is already there: no
    field is required or weighs in data quality, no section picks its own
    place, field keys carry the reserved ``comm_`` prefix, and every label is
    short plain text with no link.
    """
    if not isinstance(block, dict):
        return []
    problems: list[str] = []
    for i, contrib in enumerate(_as_list(block.get("field_sections"))):
        where = f"metamodel.field_sections[{i}]"
        if not isinstance(contrib, dict):
            continue
        if "placement" in contrib:
            problems.append(f"{where}: a community pack may not choose a section placement")
        problem = _label_problem(contrib.get("section"), f"{where}.section")
        if problem:
            problems.append(problem)
        if "columns" in contrib and not _is_whole(contrib["columns"], 1, 4):
            problems.append(f"{where}.columns must be a whole number from 1 to 4")
        problems.extend(
            _translations_problems(contrib.get("translations"), f"{where}.translations")
        )
        groups = contrib.get("groupTranslations")
        if groups is not None:
            if not isinstance(groups, dict) or len(groups) > 20:
                problems.append(f"{where}.groupTranslations must be an object of at most 20 groups")
            else:
                for group, labels in groups.items():
                    problems.extend(
                        _translations_problems(labels, f"{where}.groupTranslations.{group}")
                    )
        fields = _as_list(contrib.get("fields"))
        if len(fields) > COMMUNITY_MAX_FIELDS:
            problems.append(f"{where}.fields may hold at most {COMMUNITY_MAX_FIELDS} fields")
        for j, field in enumerate(fields):
            fw = f"{where}.fields[{j}]"
            ftype = field.get("type") if isinstance(field, dict) else None
            if not isinstance(ftype, str) or ftype not in BUILTIN_FIELD_TYPES:
                problems.append(
                    f"{fw}: a community pack may only use built-in field types, not {ftype!r}"
                )
            problems.extend(_community_field_problems(field, fw))
    for i, contrib in enumerate(_as_list(block.get("subtypes"))):
        where = f"metamodel.subtypes[{i}]"
        if not isinstance(contrib, dict):
            continue
        rows = _as_list(contrib.get("subtypes"))
        if len(rows) > COMMUNITY_MAX_SUBTYPES:
            problems.append(f"{where}.subtypes may hold at most {COMMUNITY_MAX_SUBTYPES} subtypes")
        for j, subtype in enumerate(rows):
            problems.extend(_option_problems(subtype, f"{where}.subtypes[{j}]"))
    return problems


def _https_url(value: Any) -> bool:
    from urllib.parse import urlsplit

    if not is_plain_text(value, 500) or any(ch.isspace() for ch in value):
        return False
    parts = urlsplit(value)
    return parts.scheme == "https" and bool(parts.hostname)


def _community_manifest_problems(manifest: dict[str, Any]) -> list[str]:
    """The text and values of a community manifest: what a stranger writes and
    an administrator reads (name, description) stays plain and short, and
    every other allowed key has the one shape core expects."""
    problems: list[str] = []
    key = manifest.get("key")
    version = manifest.get("version")
    if not isinstance(version, str) or not _COMMUNITY_VERSION.match(version):
        problems.append("version must be MAJOR.MINOR.PATCH, for example 1.0.0")
    if not is_plain_text(manifest.get("name"), COMMUNITY_MAX_NAME):
        problems.append(
            f"name must be plain single-line text of at most {COMMUNITY_MAX_NAME} characters "
            "(no control, bidi or zero-width characters)"
        )
    for field_name, max_length in (
        ("description", COMMUNITY_MAX_DESCRIPTION),
        ("vendor", COMMUNITY_MAX_NAME),
        ("license", COMMUNITY_MAX_NAME),
        ("changelog", COMMUNITY_MAX_HELP),
    ):
        if manifest.get(field_name) is not None and not is_plain_text(
            manifest[field_name], max_length
        ):
            problems.append(
                f"{field_name} must be plain single-line text of at most {max_length} "
                "characters (no control, bidi or zero-width characters)"
            )
    if manifest.get("homepage") is not None and not _https_url(manifest["homepage"]):
        problems.append("homepage must be an https:// URL")
    if manifest.get("entitlement_key") not in (None, key):
        problems.append("entitlement_key must be absent or equal to the key")
    key_id = manifest.get("key_id")
    if key_id is not None and (not isinstance(key_id, str) or not _COMMUNITY_KEY_ID.match(key_id)):
        problems.append("key_id must be absent or a community key id such as community-1")
    sdk = manifest.get("sdk_version")
    if sdk is not None and (not isinstance(sdk, str) or not _SDK_VERSION.match(sdk)):
        problems.append("sdk_version must be absent or look like 1.2")
    core = manifest.get("core")
    if isinstance(core, dict):
        extra = sorted(set(core) - {"min", "max_exclusive"})
        if extra:
            problems.append(f"core may only hold min and max_exclusive, not {extra}")
        for bound in ("min", "max_exclusive"):
            value = core.get(bound)
            if value is not None and (
                not isinstance(value, str) or not _COMMUNITY_VERSION.match(value)
            ):
                problems.append(f"core.{bound} must be MAJOR.MINOR.PATCH, for example 2.244.0")
    return problems


def community_size_problem(total_bytes: int) -> str | None:
    """Why ``total_bytes`` of files is too much for a community pack, else ``None``."""
    if total_bytes > COMMUNITY_MAX_UNPACKED_BYTES:
        return (
            f"a community pack may hold at most {COMMUNITY_MAX_UNPACKED_BYTES // (1024 * 1024)} "
            f"MiB of files (this one has {total_bytes} bytes)"
        )
    return None


def _community_row_problems(sheets: dict[str, list[Any]]) -> list[str]:
    """Row count, and the columns that reach beyond the row
    (:data:`COMMUNITY_REFUSED_VALUES`)."""
    problems: list[str] = []
    total = sum(len(rows) for rows in sheets.values())
    if total > COMMUNITY_MAX_ROWS:
        problems.append(
            f"a community pack may ship at most {COMMUNITY_MAX_ROWS} content rows "
            f"(this one has {total})"
        )
    for sheet in sorted(COMMUNITY_REFUSED_VALUES):
        for i, row in enumerate(sheets.get(sheet, [])):
            if not isinstance(row, dict):
                continue
            for col, allowed in COMMUNITY_REFUSED_VALUES[sheet].items():
                value = row.get(col)
                if value is not None and value not in allowed:
                    problems.append(
                        f"{sheet} row {i + 1}: a community pack may not set {col} to "
                        f"{value!r} (allowed: absent or {' / '.join(map(repr, allowed))})"
                    )
    return problems


def _community_link_problems(sheets):
    problems = []
    cards = {
        _card_ref(r.get("type"), r.get("parent_path"), r.get("name"))
        for r in sheets.get("Cards", [])
        if isinstance(r, dict)
    }
    for i, row in enumerate(sheets.get("Cards", [])):
        if not isinstance(row, dict):
            continue
        segments = _split_escaped_path(row.get("parent_path"))
        if not segments:
            continue
        parent = (str(row.get("type") or ""), _encode_ref(segments))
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


def community_problems(src: Path, manifest: dict) -> list[str]:
    """Everything that keeps the source dir `src` (with its `manifest`) from
    being a community data pack. Mirrors bundle.community_problems in core;
    `lint` and `pack` report these for a `community-*` key."""
    if not isinstance(manifest, dict):
        return [f"{SOURCE_MANIFEST} must be a JSON object"]
    problems = []
    problems.extend(_community_manifest_problems(manifest))
    key = manifest.get("key")
    if split_scoped_key(key, COMMUNITY_KEY_PREFIX) is None:
        problems.append(
            f"a community pack's key must be {COMMUNITY_KEY_PREFIX}<publisher>"
            f"{PUBLISHER_SEPARATOR}<name> (publisher: a lower-case GitHub login)"
        )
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
    members = set(_collect_files(src))
    allowed = set(content) | COMMUNITY_EXTRA_MEMBERS | {MANIFEST_NAME, SIGNATURE_NAME}
    stray = sorted(m for m in members if m not in allowed)
    if stray:
        problems.append(f"files not allowed in a community pack: {stray}")
    size = community_size_problem(sum((src / m).stat().st_size for m in members))
    if size:
        problems.append(size)
    problems.extend(_community_metamodel_problems(manifest.get("metamodel")))
    sheets = {}
    for rel in content:
        if rel not in members or not COMMUNITY_CONTENT_PATH.match(rel):
            continue
        try:
            payload = json.loads((src / rel).read_bytes().decode("utf-8"))
        except (OSError, ValueError, RecursionError):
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
    problems.extend(_community_row_problems(sheets))
    problems.extend(_community_link_problems(sheets))
    return problems


def _fail(message: str) -> "sys.NoReturn":
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def _load_private_key(args) -> Ed25519PrivateKey:
    raw = None
    if getattr(args, "key", None):
        raw = args.key
    elif getattr(args, "key_file", None):
        raw = Path(args.key_file).read_text().strip()
    elif os.environ.get("TEAX_SIGNING_KEY"):
        raw = os.environ["TEAX_SIGNING_KEY"].strip()
    if not raw:
        _fail("no signing key: pass --key, --key-file, or set TEAX_SIGNING_KEY")
    try:
        return Ed25519PrivateKey.from_private_bytes(base64.b64decode(raw))
    except (ValueError, TypeError) as exc:
        _fail(f"invalid private key: {exc}")


def _b64_public(private: Ed25519PrivateKey) -> str:
    return base64.b64encode(
        private.public_key().public_bytes(
            encoding=serialization.Encoding.Raw, format=serialization.PublicFormat.Raw
        )
    ).decode()


def _safe_member(name: str) -> bool:
    if not name or name.endswith("/") or "\\" in name or name.startswith("/"):
        return False
    parts = PurePosixPath(name).parts
    return bool(parts) and ".." not in parts


# ---------------------------------------------------------------------------
# keygen
# ---------------------------------------------------------------------------


def cmd_keygen(_args) -> int:
    private = Ed25519PrivateKey.generate()
    private_b64 = base64.b64encode(
        private.private_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PrivateFormat.Raw,
            encryption_algorithm=serialization.NoEncryption(),
        )
    ).decode()
    print("# Keep the private key OFFLINE (or in a protected CI environment secret).")
    print("#")
    print("# Building extensions for your own instance: put TEAX_PUBLIC_KEY in the")
    print("# backend's EXTENSION_LOCAL_PUBLIC_KEYS (comma-separated for several keys),")
    print(f"# give the extension a key starting with {LOCAL_KEY_PREFIX!r}, and pack it with")
    print("# TEAX_PRIVATE_KEY. Such a key signs bundles only, never licences.")
    print("#")
    print("# Only a fork that replaces the vendor bakes the public key into")
    print("# backend/app/core/extension_signing.py (DEFAULT_VENDOR_PUBLIC_KEYS).")
    print(f"TEAX_PRIVATE_KEY={private_b64}")
    print(f"TEAX_PUBLIC_KEY={_b64_public(private)}")
    return 0


# ---------------------------------------------------------------------------
# lint / pack
# ---------------------------------------------------------------------------


def _is_build_debris(rel: str) -> bool:
    """Python byte-code and in-tree wheel-build output, never part of a bundle."""
    parts = PurePosixPath(rel).parts
    if any(p == "__pycache__" or p.endswith(".egg-info") for p in parts):
        return True
    return parts[:2] == ("backend", "build")


def _collect_files(src: Path) -> dict[str, Path]:
    files: dict[str, Path] = {}
    for path in sorted(src.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(src).as_posix()
        if rel in (SOURCE_MANIFEST, MANIFEST_NAME, SIGNATURE_NAME) or rel.startswith("."):
            continue
        if _is_build_debris(rel):
            continue
        files[rel] = path
    return files


def _sdk_import_allowed(module: str, names: list[str] | None = None) -> bool:
    """Whether importing ``module`` (or ``names`` from it) stays on the SDK.

    ``names`` is given for ``from module import names``; the only allowed
    form of that on a parent package is ``from app.services.extensions import sdk``.
    """
    if module == SDK_MODULE or module.startswith(SDK_MODULE + "."):
        return True
    if names is not None and module == SDK_MODULE.rpartition(".")[0]:
        return all(n == "sdk" for n in names)
    return False


# Directories the SDK-import check never reads: build output, caches and the
# extension's own tests (a test may reach into core to set up fixtures; it is
# not shipped in the wheel).
_SDK_SCAN_SKIP_DIRS = {"build", "dist", "tests", "test", "__pycache__", "node_modules"}


def sdk_import_problems(src: Path) -> list[str]:
    """Imports of core outside the SDK in the extension's backend sources.

    Walks every ``*.py`` under ``<src>/backend`` (skipping build output,
    ``*.egg-info``, dot-directories and tests) and flags ``import app.x`` /
    ``from app.x import ...`` unless it is the SDK module
    (``app.services.extensions.sdk``, a submodule, or
    ``from app.services.extensions import sdk``). Relative imports and
    third-party imports are fine. The SDK is the semver'd contract; anything
    else under ``app`` is core-internal and may change in any release.
    """
    import ast

    root = src / "backend"
    if not root.is_dir():
        return []
    problems: list[str] = []
    for path in sorted(root.rglob("*.py")):
        rel_parts = path.relative_to(root).parts[:-1]
        if any(
            p in _SDK_SCAN_SKIP_DIRS or p.startswith(".") or p.endswith(".egg-info")
            for p in rel_parts
        ):
            continue
        if path.name == "conftest.py" or path.name.startswith("test_"):
            continue
        rel = path.relative_to(src).as_posix()
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=rel)
        except (SyntaxError, ValueError, RecursionError, OSError) as exc:
            # ValueError covers bad UTF-8 and null bytes; RecursionError a
            # file nested deeper than the parser goes.
            problems.append(f"{rel}: cannot be parsed ({exc})")
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    name = alias.name
                    if (name == "app" or name.startswith("app.")) and not _sdk_import_allowed(name):
                        problems.append(
                            f"{rel}:{node.lineno}: imports {name!r} — extension code may only "
                            f"import core through {SDK_MODULE}"
                        )
            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                if node.level or not (module == "app" or module.startswith("app.")):
                    continue
                names = [a.name for a in node.names]
                if not _sdk_import_allowed(module, names):
                    problems.append(
                        f"{rel}:{node.lineno}: imports from {module!r} — extension code may "
                        f"only import core through {SDK_MODULE}"
                    )
    return problems


def _lint_notes(manifest: dict) -> list[str]:
    """Things worth knowing about a valid manifest (never a failure)."""
    notes: list[str] = []
    key = manifest.get("key")
    if isinstance(key, str) and key.startswith(COMMUNITY_KEY_PREFIX):
        notes.append(
            f"{key!r} is a community data pack: only the community repository's key "
            f"({COMMUNITY_KEY_ID}) can sign it, and Turbo EA applies it append-only"
        )
    if isinstance(key, str) and key.startswith(LOCAL_KEY_PREFIX):
        notes.append(
            f"{key!r} is a self-built extension: sign it with a key whose public half is "
            "listed in the backend's EXTENSION_LOCAL_PUBLIC_KEYS, or the instance refuses it"
        )
    return notes


# Manifest fields `lint` reads structurally, by the JSON type each must have
# when present. A manifest is untrusted input (the community repository lints
# files anyone can open a pull request with), so a wrong type is a problem
# line, never an exception further down.
_FIELD_TYPE_RULES = (
    ("name", str, "a string"),
    ("version", str, "a string"),
    ("capabilities", list, "a list of strings"),
    ("core", dict, "an object"),
    ("content", list, "a list of file paths"),
    ("backend", dict, "an object"),
    ("frontend", dict, "an object"),
    ("metamodel", dict, "an object"),
    ("files", dict, "an object"),
)
_NESTED_TYPE_RULES = (
    ("core", "min", str, "a string"),
    ("core", "max_exclusive", str, "a string"),
    ("backend", "entrypoint", str, "a string"),
    ("backend", "wheels", list, "a list of file paths"),
    ("frontend", "entry", str, "a string"),
    ("metamodel", "field_sections", list, "a list"),
    ("metamodel", "subtypes", list, "a list"),
)
# List fields whose entries must be strings.
_STRING_LISTS = {"capabilities", "content", "wheels"}


def manifest_type_problems(manifest: dict) -> tuple[list[str], set[str]]:
    """Wrong-typed manifest fields, as problem lines, and their dotted names.

    Each wrong-typed field is removed from ``manifest`` (in place; a nested
    block is copied first, so a shallow copy taken before this call keeps the
    values as written) so the rest of `lint` reads it as absent and never
    trips over it; the names returned
    let `lint` skip its "missing" message for a field already reported.
    `null` counts as absent, as it always has.
    """
    problems: list[str] = []
    bad: set[str] = set()

    def wrong(value, kind, field):
        if not isinstance(value, kind):
            return True
        return field in _STRING_LISTS and not all(isinstance(v, str) for v in value)

    for field, kind, what in _FIELD_TYPE_RULES:
        value = manifest.get(field)
        if value is not None and wrong(value, kind, field):
            problems.append(f"manifest field `{field}` must be {what}")
            bad.add(field)
            del manifest[field]
    for parent, field, kind, what in _NESTED_TYPE_RULES:
        block = manifest.get(parent)
        value = block.get(field) if isinstance(block, dict) else None
        if value is not None and wrong(value, kind, field):
            problems.append(f"manifest field `{parent}.{field}` must be {what}")
            bad.add(f"{parent}.{field}")
            manifest[parent] = block = dict(block)
            del block[field]
    permissions = manifest.get("permissions")
    if permissions is not None and not isinstance(permissions, (dict, list)):
        problems.append("manifest field `permissions` must be an object")
        bad.add("permissions")
        del manifest["permissions"]
    return problems, bad


def _lint_source(src: Path) -> tuple[dict, dict[str, Path], list[str], list[str]]:
    problems: list[str] = []
    warnings: list[str] = []
    manifest_path = src / SOURCE_MANIFEST
    if not manifest_path.is_file():
        _fail(f"{src} has no {SOURCE_MANIFEST}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (ValueError, RecursionError) as exc:  # bad JSON, bad UTF-8, too deep
        _fail(f"{SOURCE_MANIFEST} is not valid JSON: {exc}")
    if not isinstance(manifest, dict):
        problems.append(f"{SOURCE_MANIFEST} must be a JSON object")
        manifest = {}
    as_written = dict(manifest)
    type_problems, bad = manifest_type_problems(manifest)
    problems.extend(type_problems)

    key = manifest.get("key", "")
    if not isinstance(key, str) or not KEY_PATTERN.match(key):
        problems.append("key must be 2-64 chars of lowercase letters, digits, hyphens")
    for field in ("name", "version"):
        if field not in bad and not str(manifest.get(field, "")).strip():
            problems.append(f"manifest is missing {field}")
    capabilities = manifest.get("capabilities") or []
    unknown = set(capabilities) - VALID_CAPABILITIES
    if not capabilities and "capabilities" not in bad:
        problems.append("manifest must declare at least one capability")
    if unknown:
        problems.append(f"unknown capabilities: {sorted(unknown)}")
    core = manifest.get("core") or {}
    if not core.get("min") and not bad & {"core", "core.min"}:
        problems.append("manifest is missing core.min (compatibility range)")
    if core.get("max_exclusive"):
        warnings.append(
            "core.max_exclusive is set — an upper bound makes this extension "
            "self-disable on Turbo EA "
            f"{core['max_exclusive']} and every later release, even when the "
            "extension contract did not change. Prefer core.min only, and raise "
            "it when you adopt a new capability. Keep a ceiling ONLY for a known "
            "incompatibility."
        )

    if isinstance(key, str) and key.startswith(LOCAL_KEY_PREFIX) and PUBLISHER_SEPARATOR in key:
        warnings.append(
            f"{key!r} has the shape {LOCAL_KEY_PREFIX}<publisher>{PUBLISHER_SEPARATOR}<name>, "
            "which is reserved for a named publisher: it installs only where the operator "
            "lists that publisher's key by name (<publisher>=<key> in "
            "EXTENSION_LOCAL_PUBLIC_KEYS), never with an unnamed key"
        )

    files = _collect_files(src)

    # `pack` sweeps the whole source dir and passes unknown manifest keys
    # through verbatim, so a root logo.png is already hashed into `files` and
    # zipped — lint is the only place that needs to know about it.
    logo = manifest.get("logo")
    is_community = str(key).startswith(COMMUNITY_KEY_PREFIX)
    if logo is None and is_community:
        pass  # a community pack carries no logo
    elif logo is None:
        warnings.append(
            "no logo declared — the Store and Installed tabs will show a generated tile"
        )
    elif not isinstance(logo, str) or not logo.strip():
        problems.append("logo must be a relative path inside the bundle")
    elif not _safe_member(logo):
        problems.append(f"unsafe logo path: {logo}")
    elif PurePosixPath(logo).suffix.lower() not in LOGO_EXTENSIONS:
        problems.append(f"logo must end in one of {sorted(LOGO_EXTENSIONS)}: {logo}")
    elif logo not in files:
        problems.append(f"logo file listed but missing: {logo}")
    elif files[logo].stat().st_size > MAX_LOGO_BYTES:
        problems.append(f"logo is larger than {MAX_LOGO_BYTES // 1024} KB: {logo}")

    if "content" in capabilities:
        content = manifest.get("content") or [p for p in files if p.startswith("content/")]
        if not content and "content" not in bad:
            problems.append("content capability declared but no content/*.json present")
        for rel in content:
            if rel not in files:
                problems.append(f"content file listed but missing: {rel}")
                continue
            try:
                payload = json.loads(files[rel].read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc:
                problems.append(f"{rel} is not valid JSON: {exc}")
                continue
            if not isinstance(payload, dict):
                problems.append(f"{rel} must be an object of sheet -> rows")
                continue
            for sheet in payload:
                if sheet not in CONTENT_SHEETS:
                    problems.append(f"{rel} targets unsupported sheet {sheet!r}")
        manifest["content"] = content

    if "backend" in capabilities:
        backend = manifest.get("backend") or {}
        entrypoint = str(backend.get("entrypoint", ""))
        if ":" not in entrypoint and not bad & {"backend", "backend.entrypoint"}:
            problems.append('backend capability needs backend.entrypoint "pkg.module:attr"')
        wheels = backend.get("wheels") or [p for p in files if p.startswith("wheels/")]
        if not wheels and not bad & {"backend", "backend.wheels"}:
            problems.append("backend capability declared but no wheels/*.whl present")
        for rel in wheels:
            if rel not in files:
                problems.append(f"wheel listed but missing: {rel}")
            elif not rel.endswith("py3-none-any.whl"):
                problems.append(f"{rel}: only pure-Python py3-none-any wheels are installable")
        backend["wheels"] = wheels
        manifest["backend"] = backend

    if "frontend" in capabilities:
        frontend = manifest.get("frontend") or {}
        entry = str(frontend.get("entry", ""))
        if not entry:
            candidates = [p for p in files if p.startswith("frontend/") and p.endswith(".js")]
            entry = candidates[0] if len(candidates) == 1 else ""
        if (not entry or entry not in files) and not bad & {"frontend", "frontend.entry"}:
            problems.append("frontend capability needs frontend.entry pointing at a bundled file")
        else:
            frontend["entry"] = entry
            manifest["frontend"] = frontend

    if "metamodel" in capabilities:
        block = manifest.get("metamodel") or {}
        sections = block.get("field_sections")
        subtype_rows = block.get("subtypes")
        if (
            (not isinstance(sections, list) or not sections)
            and (not isinstance(subtype_rows, list) or not subtype_rows)
            and not bad & {"metamodel", "metamodel.field_sections", "metamodel.subtypes"}
        ):
            problems.append("metamodel capability needs field_sections and/or subtypes")
        for i, contrib in enumerate(subtype_rows if isinstance(subtype_rows, list) else []):
            where = f"metamodel.subtypes[{i}]"
            if not isinstance(contrib, dict):
                problems.append(f"{where} must be an object")
                continue
            if not str(contrib.get("card_type", "")).strip():
                problems.append(f"{where} is missing card_type")
            rows = contrib.get("subtypes")
            if not isinstance(rows, list) or not rows:
                problems.append(f"{where} needs a non-empty subtypes list")
                continue
            for j, s in enumerate(rows):
                sw = f"{where}.subtypes[{j}]"
                if not isinstance(s, dict):
                    problems.append(f"{sw} must be an object")
                    continue
                for req in ("key", "label"):
                    if not str(s.get(req, "")).strip():
                        problems.append(f"{sw} is missing {req}")
        for i, contrib in enumerate(sections or []):
            where = f"metamodel.field_sections[{i}]"
            if not isinstance(contrib, dict):
                problems.append(f"{where} must be an object")
                continue
            for req in ("card_type", "section"):
                if not str(contrib.get(req, "")).strip():
                    problems.append(f"{where} is missing {req}")
            if "placement" in contrib:
                problem = placement_error(contrib["placement"])
                if problem:
                    problems.append(f"{where}: {problem}")
            flds = contrib.get("fields")
            if not isinstance(flds, list) or not flds:
                problems.append(f"{where} needs a non-empty fields list")
                continue
            for j, f in enumerate(flds):
                fw = f"{where}.fields[{j}]"
                if not isinstance(f, dict):
                    problems.append(f"{fw} must be an object")
                    continue
                for req in ("key", "label", "type"):
                    if not str(f.get(req, "")).strip():
                        problems.append(f"{fw} is missing {req}")
                ftype = str(f.get("type", ""))
                if (
                    ftype
                    and ftype not in BUILTIN_FIELD_TYPES
                    and not ftype.startswith(f"ext.{key}.")
                ):
                    problems.append(f"{fw}: type {ftype!r} must be built-in or ext.{key}.*")
    elif manifest.get("metamodel"):
        problems.append("manifest has a metamodel block but no metamodel capability declared")

    permissions = manifest.get("permissions") or {}
    for perm in permissions:
        if not str(perm).startswith(f"ext.{key}."):
            problems.append(f"permission {perm!r} must be namespaced ext.{key}.*")

    if "notifications" in manifest:
        declared_grants = manifest.get("grants")
        problem = notification_types_error(
            manifest["notifications"],
            key,
            declared_grants if isinstance(declared_grants, list) else [],
        )
        if problem:
            problems.append(problem)
        declared_sdk = str(manifest.get("sdk_version", ""))
        if declared_sdk:
            try:
                major, minor = (int(x) for x in declared_sdk.split(".")[:2])
                if (major, minor) < (1, 11):
                    warnings.append(
                        f"notifications.types requires SDK 1.11+ but sdk_version is {declared_sdk}"
                    )
            except ValueError:
                pass  # reported below by the grants block

    if "free" in manifest and not isinstance(manifest["free"], bool):
        problems.append("free must be a boolean (true = no license required to run)")

    grants = manifest.get("grants")
    if grants is not None:
        if not isinstance(grants, list) or not all(isinstance(g, str) for g in grants):
            problems.append("grants must be a list of strings")
        else:
            for g in sorted(set(grants) - VALID_GRANTS):
                problems.append(f"unknown grant {g!r} (valid: {sorted(VALID_GRANTS)})")
            declared_sdk = str(manifest.get("sdk_version", ""))
            needs_1_2 = any(g.startswith(SDK_1_2_GRANT_PREFIXES) for g in grants)
            needs_1_3 = bool(set(grants) & SDK_1_3_GRANTS)
            needs_1_5 = bool(set(grants) & SDK_1_5_GRANTS)
            needs_1_6 = bool(set(grants) & SDK_1_6_GRANTS)
            needs_1_8 = bool(set(grants) & SDK_1_8_GRANTS)
            needs_1_18 = bool(set(grants) & SDK_1_18_GRANTS)
            needs_1_22 = bool(set(grants) & SDK_1_22_GRANTS)
            if needs_1_22 and "core.cards.write" not in grants:
                warnings.append(
                    "core.cards.maintain_lifecycle is only usable together with core.cards.write"
                )
            if (
                needs_1_2
                or needs_1_3
                or needs_1_5
                or needs_1_6
                or needs_1_8
                or needs_1_18
                or needs_1_22
            ) and declared_sdk:
                try:
                    major, minor = (int(x) for x in declared_sdk.split(".")[:2])
                    if needs_1_22 and (major, minor) < (1, 22):
                        warnings.append(
                            "core.cards.maintain_lifecycle requires SDK 1.22+ "
                            f"but sdk_version is {declared_sdk}"
                        )
                    elif needs_1_18 and (major, minor) < (1, 18):
                        warnings.append(
                            f"core.agent.tools requires SDK 1.18+ but sdk_version is {declared_sdk}"
                        )
                    elif needs_1_8 and (major, minor) < (1, 8):
                        warnings.append(
                            f"core.adr.* grants require SDK 1.8+ but sdk_version is {declared_sdk}"
                        )
                    elif needs_1_6 and (major, minor) < (1, 6):
                        warnings.append(
                            f"core.notifications.channel requires SDK 1.6+ "
                            f"but sdk_version is {declared_sdk}"
                        )
                    elif needs_1_5 and (major, minor) < (1, 5):
                        warnings.append(
                            f"core.cards.* / core.events.card grants require SDK 1.5+ "
                            f"but sdk_version is {declared_sdk}"
                        )
                    elif needs_1_3 and (major, minor) < (1, 3):
                        warnings.append(
                            f"core.users.* grants require SDK 1.3+ but sdk_version "
                            f"is {declared_sdk}"
                        )
                    elif needs_1_2 and (major, minor) < (1, 2):
                        warnings.append(
                            f"core.* grants require SDK 1.2+ but sdk_version is {declared_sdk}"
                        )
                except ValueError:
                    problems.append(f"sdk_version {declared_sdk!r} must look like `1.2`")

    for rel in files:
        if not _safe_member(rel):
            problems.append(f"unsafe file path: {rel}")

    problems.extend(sdk_import_problems(src))

    if is_community:
        # The community limits read a wrong-typed field as written, as core
        # does; everything else as lint completed it (the content list).
        community_view = dict(manifest)
        for field, value in as_written.items():
            if field in bad or any(b.startswith(f"{field}.") for b in bad):
                community_view[field] = value
        problems.extend(community_problems(src, community_view))

    return manifest, files, problems, warnings


def cmd_lint(args) -> int:
    manifest, files, problems, warnings = _lint_source(Path(args.source_dir))
    for n in _lint_notes(manifest):
        print(f"lint: note: {n}")
    for w in warnings:
        print(f"lint: warning: {w}")
    for p in problems:
        print(f"lint: {p}")
    print(f"{len(files)} file(s) scanned, {len(problems)} problem(s), {len(warnings)} warning(s)")
    return 1 if problems else 0


def cmd_pack(args) -> int:
    src = Path(args.source_dir)
    manifest, files, problems, warnings = _lint_source(src)
    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)
    if problems:
        for p in problems:
            print(f"lint: {p}", file=sys.stderr)
        _fail("fix the problems above before packing")

    private = _load_private_key(args)

    manifest = {
        "schema": TEAX_SCHEMA,
        **{k: v for k, v in manifest.items() if k not in ("schema", "files")},
    }
    manifest.setdefault("entitlement_key", manifest["key"])
    # Default to the SDK this teax ships with. The loader's compatibility
    # check is major-only, so a 1.6 default still loads on a 1.1 core (with
    # a newer-minor warning there).
    manifest.setdefault("sdk_version", "1.6")
    # key_id only selects among vendor keys; a self-built bundle is checked
    # against every operator key, so it carries none unless asked to. A
    # community pack is signed with the community key, `community-1`.
    is_local = str(manifest["key"]).startswith(LOCAL_KEY_PREFIX)
    is_community = str(manifest["key"]).startswith(COMMUNITY_KEY_PREFIX)
    key_id = args.key_id or (COMMUNITY_KEY_ID if is_community else None if is_local else "vendor-1")
    if key_id:
        manifest["key_id"] = key_id
    manifest["files"] = {
        rel: hashlib.sha256(path.read_bytes()).hexdigest() for rel, path in files.items()
    }

    manifest_bytes = json.dumps(manifest, indent=2, ensure_ascii=False).encode()
    signature = base64.b64encode(private.sign(manifest_bytes)).decode()

    out = Path(args.out or f"{manifest['key']}-{manifest['version']}.teax")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(MANIFEST_NAME, manifest_bytes)
        zf.writestr(SIGNATURE_NAME, signature)
        for rel, path in files.items():
            zf.writestr(rel, path.read_bytes())
    out.write_bytes(buf.getvalue())
    print(
        f"packed {out} ({len(files)} file(s), signed with key id "
        f"{manifest.get('key_id', 'default')})"
    )
    print(f"public key for this signature: {_b64_public(private)}")
    for n in _lint_notes(manifest):
        print(f"note: {n}")
    return 0


# ---------------------------------------------------------------------------
# verify (bundle)
# ---------------------------------------------------------------------------


def _verify_signature(payload: bytes, signature_b64: str, public_b64: str) -> bool:
    try:
        public = Ed25519PublicKey.from_public_bytes(base64.b64decode(public_b64))
        public.verify(base64.b64decode(signature_b64), payload)
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def cmd_verify(args) -> int:
    path = Path(args.bundle)
    try:
        zf = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as exc:
        _fail(f"not a readable .teax bundle: {exc}")
    names = set(zf.namelist())
    if MANIFEST_NAME not in names or SIGNATURE_NAME not in names:
        _fail("bundle is missing manifest.json or manifest.sig")
    manifest_bytes = zf.read(MANIFEST_NAME)
    signature = zf.read(SIGNATURE_NAME).decode("ascii", errors="replace").strip()
    if not _verify_signature(manifest_bytes, signature, args.pubkey):
        _fail("signature verification FAILED — bundle was not signed by this key")
    try:
        manifest = json.loads(manifest_bytes)
    except (ValueError, RecursionError) as exc:  # bad JSON, bad UTF-8, too deep
        _fail(f"manifest.json is not valid JSON: {exc}")
    if not isinstance(manifest, dict):
        _fail("manifest.json must be a JSON object")
    if manifest.get("schema") != TEAX_SCHEMA:
        _fail(f"unsupported schema {manifest.get('schema')!r}")
    file_hashes = manifest.get("files") or {}
    if not isinstance(file_hashes, dict):
        _fail("manifest field `files` must be an object")
    members = [n for n in names if n not in (MANIFEST_NAME, SIGNATURE_NAME) and not n.endswith("/")]
    for member in members:
        if not _safe_member(member):
            _fail(f"unsafe path in bundle: {member}")
        expected = file_hashes.get(member)
        if expected is None:
            _fail(f"file not covered by the signed manifest: {member}")
        if hashlib.sha256(zf.read(member)).hexdigest() != expected:
            _fail(f"hash mismatch (tampered?): {member}")
    missing = set(file_hashes) - set(members)
    if missing:
        _fail(f"files listed in manifest but missing from bundle: {sorted(missing)}")
    core = manifest.get("core")
    print(
        f"OK: {manifest.get('key')} {manifest.get('version')} — signature valid, "
        f"{len(members)} file(s) intact, core compat "
        f">= {core.get('min') if isinstance(core, dict) else None}"
    )
    return 0


# ---------------------------------------------------------------------------
# licenses
# ---------------------------------------------------------------------------


def _validate_instance_id(value: str) -> bool:
    """TEA-XXXX-XXXX-XXXX, Crockford base32, last char a weighted mod-32
    checksum — mirrors app/services/extensions/instance_id.py exactly."""
    alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    parts = value.split("-")
    if len(parts) != 4 or parts[0] != "TEA" or any(len(p) != 4 for p in parts[1:]):
        return False
    body = "".join(parts[1:])
    if any(ch not in alphabet for ch in body):
        return False
    total = sum((idx + 1) * alphabet.index(ch) for idx, ch in enumerate(body[:11]))
    return alphabet[total % 32] == body[-1]


def cmd_sign_license(args) -> int:
    payload_path = Path(args.payload)
    try:
        payload = json.loads(payload_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        _fail(f"cannot read license payload: {exc}")
    if not str(payload.get("licensee", "")).strip():
        _fail("license payload needs a licensee")
    for idx, ent in enumerate(payload.get("entitlements", [])):
        if not str(ent.get("extension_key", "")).strip():
            _fail(f"entitlement #{idx + 1} is missing extension_key")

    # Licenses are BOUND to a Turbo EA instance — an unbound file is refused
    # by production cores, so refuse to produce one here in the first place.
    instance_id = str(getattr(args, "instance_id", None) or payload.get("instance_id") or "")
    if not instance_id:
        _fail("license payload needs an instance_id — pass --instance-id TEA-XXXX-XXXX-XXXX")
    if not _validate_instance_id(instance_id):
        _fail(f"invalid instance id {instance_id!r} (bad format or checksum)")
    payload["instance_id"] = instance_id

    private = _load_private_key(args)
    payload_bytes = json.dumps(payload, ensure_ascii=False).encode()
    envelope = {
        "schema": LICENSE_SCHEMA,
        "key_id": args.key_id,
        "payload": base64.b64encode(payload_bytes).decode(),
        "signature": base64.b64encode(private.sign(payload_bytes)).decode(),
    }
    text = json.dumps(envelope, indent=2)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    else:
        print(text)
    return 0


def cmd_verify_license(args) -> int:
    try:
        envelope = json.loads(Path(args.license).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        _fail(f"cannot read license: {exc}")
    if envelope.get("schema") != LICENSE_SCHEMA:
        _fail("unsupported license schema")
    try:
        payload_bytes = base64.b64decode(envelope["payload"], validate=True)
    except (KeyError, ValueError) as exc:
        _fail(f"bad license payload: {exc}")
    if not _verify_signature(payload_bytes, envelope.get("signature", ""), args.pubkey):
        _fail("license signature verification FAILED")
    payload = json.loads(payload_bytes)
    print(f"OK: licensed to {payload.get('licensee')} (grace {payload.get('grace_days', 30)}d)")
    for ent in payload.get("entitlements", []):
        expires = ent.get("expires_at") or "perpetual"
        print(f"  - {ent.get('extension_key')} until {expires}")
    return 0


# ---------------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="teax", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("keygen", help="generate an Ed25519 keypair")

    p = sub.add_parser("pack", help="build + sign a .teax bundle from a source dir")
    p.add_argument("source_dir")
    p.add_argument("--key", help="base64 raw Ed25519 private key")
    p.add_argument("--key-file", help="file containing the base64 private key")
    p.add_argument(
        "--key-id",
        default=None,
        help="trusted vendor key id this bundle is signed with (default: vendor-1; "
        "none for a local-* extension)",
    )
    p.add_argument("--out", help="output path (default: <key>-<version>.teax)")

    p = sub.add_parser("verify", help="verify a .teax bundle offline")
    p.add_argument("bundle")
    p.add_argument("--pubkey", required=True, help="base64 raw Ed25519 public key")

    p = sub.add_parser("sign-license", help="sign a license payload JSON")
    p.add_argument("payload")
    p.add_argument("--key", help="base64 raw Ed25519 private key")
    p.add_argument("--key-file", help="file containing the base64 private key")
    p.add_argument("--key-id", default="vendor-1")
    p.add_argument(
        "--instance-id",
        help="Turbo EA instance this license is bound to (TEA-XXXX-XXXX-XXXX); "
        "required unless the payload JSON already carries instance_id",
    )
    p.add_argument("--out", help="write the license file here (default: stdout)")

    p = sub.add_parser("verify-license", help="verify a signed license file")
    p.add_argument("license")
    p.add_argument("--pubkey", required=True)

    p = sub.add_parser("lint", help="sanity-check an extension source dir")
    p.add_argument("source_dir")

    args = parser.parse_args(argv)
    handlers = {
        "keygen": cmd_keygen,
        "pack": cmd_pack,
        "verify": cmd_verify,
        "sign-license": cmd_sign_license,
        "verify-license": cmd_verify_license,
        "lint": cmd_lint,
    }
    return handlers[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
