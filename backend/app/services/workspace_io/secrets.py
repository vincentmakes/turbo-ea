"""What never leaves an instance in a workspace bundle, and never lands on one.

This module is the SINGLE source of truth for the part of an instance's
settings that stays on that instance. The exporter runs it on the way out,
server-side, before any value is written into the workbook; the importer runs
it on the way in, so an older or hand-edited bundle cannot do what a new one
does not.

Three kinds of setting stay behind:

1. **Secrets** (SMTP password, SSO client secret, AI API key, extension
   secrets). Sensitive on their own, and every encrypted (``enc:``-prefixed)
   value is a Fernet token derived from the *source* instance's ``SECRET_KEY``:
   the target could not decrypt it.
2. **How this instance connects to the outside and who may get in**: the SSO
   configuration, the AI provider connection, the whole of the e-mail settings
   (the public base URL in password-reset links is one of them), the MCP switch
   and self-registration. A bundle that carried them made the target sign in
   against the source's identity provider and send mail through the source's
   server (#1507). The target keeps its own; a new one is configured by hand.
3. **This instance's own state** (sweep markers, what it last checked and
   announced).

``GENERAL_SECRET_PATHS`` / ``EMAIL_SECRET_PATHS`` also feed the audit log's
redaction list (``app/services/audit_log.py``), so both stay complete even
where a whole block is withheld here.
"""

from __future__ import annotations

import copy
from typing import Any

from app.core.encryption import is_encrypted
from app.services.calculation_daily_sweep import MARKER_KEY as CALCULATION_SWEEP_MARKER_KEY
from app.services.extension_store_check import STATE_SETTING as EXTENSION_STORE_CHECK_KEY
from app.services.relation_lifecycle_sweep import MARKER_KEY as RELATION_SWEEP_MARKER_KEY
from app.services.update_check import STATE_SETTING as UPDATE_CHECK_KEY
from app.services.upgrade_announce import ANNOUNCED_FROM_KEY, LAST_ANNOUNCED_KEY

# Dotted paths (relative to the named settings blob) that are always dropped.
GENERAL_SECRET_PATHS: tuple[tuple[str, ...], ...] = (
    ("sso", "client_secret"),
    ("ai", "apiKey"),
)
EMAIL_SECRET_PATHS: tuple[tuple[str, ...], ...] = (
    ("smtp_password",),
    ("oauth_client_secret",),
    ("service_account_json",),
)

# Top-level ``general_settings`` keys that belong to this instance and not to
# the workspace: never exported, and ignored in an incoming bundle so the target
# keeps its own value.
#
# State: the two nightly sweeps' last day (a bundle exported after the source
# swept would make the target skip the days it has not swept yet), and what the
# update, extension-store and upgrade notices last checked or announced.
#
# Connection and access: the SSO configuration (role map included: it names the
# source directory's groups, and an import skips the checks the settings route
# runs on it), whether AI tools may connect over MCP, and whether anyone may
# sign up. The ``ai`` block is not here because part of it travels: see
# ``AI_PORTABLE_KEYS``.
INSTANCE_LOCAL_GENERAL_KEYS: frozenset[str] = frozenset(
    {
        RELATION_SWEEP_MARKER_KEY,
        CALCULATION_SWEEP_MARKER_KEY,
        UPDATE_CHECK_KEY,
        EXTENSION_STORE_CHECK_KEY,
        LAST_ANNOUNCED_KEY,
        ANNOUNCED_FROM_KEY,
        "sso",
        "mcp",
        "registrationEnabled",
    }
)

# The only keys of the ``ai`` block that are workspace preferences: which card
# types offer suggestions, and whether portfolio insights are on. Everything
# else in the block is the provider connection. An allowlist, so a connection
# key added later stays behind without a change here.
AI_BLOCK = "ai"
AI_PORTABLE_KEYS: frozenset[str] = frozenset({"enabledTypes", "portfolioInsightsEnabled"})

# User-FK columns that are instance-local and meaningless on the target. They
# are dropped on export and re-resolved on import via the email→user map.
INSTANCE_LOCAL_FK_COLUMNS: frozenset[str] = frozenset(
    {"owner_id", "created_by", "updated_by", "archived_by", "user_id", "created_by_id"}
)


def is_extension_secret_key(key: str) -> bool:
    """True for ``ext.<key>.secret.<name>``, where ``ctx.set_secret`` stores an
    extension's credentials (``extensions/jobs.py``).

    Matched by key, not value: the ``enc:`` scrub misses an empty secret and a
    plain-text one planted in a hand-edited bundle. Extension keys never contain
    a dot (``KEY_PATTERN``), so the third segment is the namespace and an
    extension that is itself named ``secret`` keeps its ordinary settings.
    """
    parts = key.split(".", 3)
    return len(parts) == 4 and parts[0] == "ext" and parts[2] == "secret"


def _drop_path(blob: dict[str, Any], path: tuple[str, ...]) -> None:
    """Delete a nested key by dotted path, tolerating missing intermediates."""
    node: Any = blob
    for key in path[:-1]:
        if not isinstance(node, dict) or key not in node:
            return
        node = node[key]
    if isinstance(node, dict):
        node.pop(path[-1], None)


def _scrub_encrypted(node: Any) -> Any:
    """Recursively remove any ``enc:``-prefixed value anywhere in a JSON blob.

    Defensive catch-all so a future nested secret key is excluded without a
    code change here. Returns a cleaned deep copy.
    """
    if isinstance(node, dict):
        return {
            k: _scrub_encrypted(v)
            for k, v in node.items()
            if not (isinstance(v, str) and is_encrypted(v))
        }
    if isinstance(node, list):
        return [_scrub_encrypted(v) for v in node]
    return node


def portable_general_settings(general_settings: dict[str, Any] | None) -> dict[str, Any]:
    """Return the part of ``general_settings`` that travels in a bundle.

    Drops the known credential paths, the extension secrets and every
    instance-local key (``INSTANCE_LOCAL_GENERAL_KEYS``), reduces the ``ai``
    block to its workspace preferences (``AI_PORTABLE_KEYS``; a block with none
    is left out), then defensively scrubs any remaining ``enc:`` value. Never
    mutates the input.

    The exporter runs it on the way out and the importer on the way in, so a
    bundle written before these settings stayed behind, or edited by hand, can
    no more change them on the target than a new one can carry them.
    ``email_settings`` has no counterpart: none of that blob travels.
    """
    general = copy.deepcopy(general_settings or {})

    for path in GENERAL_SECRET_PATHS:
        _drop_path(general, path)
    general = {
        k: v
        for k, v in general.items()
        if not is_extension_secret_key(k) and k not in INSTANCE_LOCAL_GENERAL_KEYS
    }
    ai = general.pop(AI_BLOCK, None)
    if isinstance(ai, dict):
        portable = {k: v for k, v in ai.items() if k in AI_PORTABLE_KEYS}
        if portable:
            general[AI_BLOCK] = portable

    scrubbed: dict[str, Any] = _scrub_encrypted(general)
    return scrubbed


def is_secret_settings_key(blob_name: str, dotted: tuple[str, ...]) -> bool:
    """True when a settings path is a known credential (used by the importer to
    skip writing it back)."""
    paths = GENERAL_SECRET_PATHS if blob_name == "general" else EMAIL_SECRET_PATHS
    return dotted in paths
