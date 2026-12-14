"""Daily probe for new and updated extensions in the store catalogue.

The app-update check (``app/services/update_check.py``) tells administrators
that a newer release of Turbo EA itself exists. This is the same idea one level
down: the extension store publishes new extensions and new versions of existing
ones, and until now the only place that surfaced was a button label on
Admin → Extensions → Store — visible only to an administrator who happened to
open the page. A security fix to an installed extension could sit unnoticed
indefinitely.

Awareness only. Nothing is downloaded, installed or restarted; the one-click
install on the Store tab stays the action surface.

Two things are announced, as two separate notification types so an
administrator can mute store announcements without also muting update alerts:

* ``extension_available`` — an extension we have never seen in the catalogue
  before, and which is not installed. A **service** listing (a catalogue item
  with nothing to install) is announced through the same type: it is new in the
  same store, an administrator acts on it in the same place, and a separate
  type would be one more switch to find in the preferences for something that
  arrives a few times a year. Only the wording differs — a service is never
  called an extension.
* ``extension_update_available`` — an installed extension whose catalogue
  version is strictly newer than the installed one.

Four properties worth preserving:

* **Once per thing, not once per day.** Seen keys and announced versions are
  persisted, so a catalogue that sits unchanged for a month produces one
  notification, not thirty.
* **One digest, not one row per extension.** A catalogue release day that adds
  five extensions must not drop five rows into every administrator's bell.
* **Quiet on the first successful fetch.** An instance meeting the catalogue for
  the first time would otherwise announce every extension in it. The seeding
  flag is set on the first *successful* fetch rather than the first *run*, so an
  install that cannot reach the store stays un-seeded and seeds silently
  whenever it first gets through, rather than announcing forty extensions then.
* **Off means off.** The toggle is read *before* the HTTP call, so disabling it
  stops the outbound request rather than just muting the notification.

Session discipline matters here exactly as it does in ``update_check`` (see
CLAUDE.md, guarded by ``tests/services/test_db_session_holding.py``): read the
settings on a short session, close it, make the network round-trip holding
nothing, then reopen a session for the writes.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.app_settings import AppSettings
from app.models.extension import Extension
from app.services.catalogue_common import now_iso
from app.services.extensions import community_catalog
from app.services.extensions.bundle import key_origin
from app.services.extensions.store_catalog import fetch_store_catalog_safe, store_update_available
from app.services.notification_recipients import users_with_permission
from app.services.notification_service import deliver_notification_batch

logger = logging.getLogger(__name__)

#: ``app_settings.general_settings`` keys owned by this module.
ENABLED_SETTING = "extensionNoticesEnabled"
STATE_SETTING = "extensionStoreCheck"

NEW_NOTIFICATION_TYPE = "extension_available"
UPDATE_NOTIFICATION_TYPE = "extension_update_available"

#: Who can act on this — the permission gating both the Store tab and the
#: ``/admin/extensions`` route, so a notification never points somewhere its
#: recipient cannot open.
ADMIN_PERMISSION = "admin.manage_extensions"

#: A revoked installed extension is announced under the update type: it is
#: about an installed extension and is acted on in the same place, and a new
#: type would need a row of its own in every preference dialog.
REVOKED_NOTIFICATION_TYPE = UPDATE_NOTIFICATION_TYPE
#: Where an administrator acts on a revoked extension: the Installed tab.
INSTALLED_LINK = "/admin/extensions"
#: State key: ``key@version`` of every revoked installed extension already
#: announced. Recomputed each run, so it never outgrows the installed set.
REVOKED_STATE = "notifiedRevocations"

#: Relative, so the bell navigates in-app rather than opening a tab, and so an
#: emailed copy still resolves (``email_service`` prefixes the instance URL).
STORE_LINK = "/admin/extensions?tab=store"

#: The state blob lives on the singleton settings row that every settings read
#: touches, so both collections are bounded.
MAX_TRACKED_KEYS = 500
MAX_LISTED_ITEMS = 20


@dataclass(frozen=True)
class NewExtension:
    key: str
    name: str
    version: str
    #: A catalogue item with nothing to install (a support subscription).
    #: Carried so the digest can name it correctly; it changes no branch.
    service: bool = False


@dataclass(frozen=True)
class ExtensionUpdate:
    key: str
    name: str
    installed_version: str
    store_version: str


@dataclass(frozen=True)
class StoreChanges:
    """What is worth telling an administrator about a given catalogue."""

    new: list[NewExtension]
    updates: list[ExtensionUpdate]

    def __bool__(self) -> bool:
        return bool(self.new or self.updates)


@dataclass(frozen=True)
class StoreDigests:
    """Recipient payloads ready for ``deliver_notification_batch``.

    Delivery is deliberately *not* done while the settings session is open: it
    ends in an SMTP handshake per emailed administrator, and a background job
    must never hold a connection across that (CLAUDE.md; guarded by
    ``tests/services/test_db_session_holding.py``). ``record_result`` therefore
    does the database work and hands the digests back, and the caller delivers
    them after committing.
    """

    new: list[dict]
    updates: list[dict]

    def __bool__(self) -> bool:
        return bool(self.new or self.updates)


async def _settings_row(db: AsyncSession) -> AppSettings | None:
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    return result.scalar_one_or_none()


async def extension_notices_enabled(db: AsyncSession) -> bool:
    """Whether the instance may probe the store catalogue. Defaults to on."""
    row = await _settings_row(db)
    general = (row.general_settings if row else None) or {}
    return bool(general.get(ENABLED_SETTING, True))


async def installed_versions(db: AsyncSession) -> dict[str, str]:
    """``{key: version}`` for every extension row that is not ``removed``.

    A *disabled* extension is still installed and its update is still worth
    knowing about, so only ``removed`` is excluded — matching what the Store
    tab's catalogue endpoint considers installed.
    """
    rows = (
        (await db.execute(select(Extension).where(Extension.status != "removed"))).scalars().all()
    )
    return {row.key: row.version for row in rows}


def _entry(item: dict) -> tuple[str, str, str]:
    """``(key, name, version)`` from a catalogue row, all narrowed to strings."""
    key = str(item.get("key") or "")
    return key, str(item.get("name") or key), str(item.get("version") or "")


def classify(
    items: list[dict],
    *,
    installed: dict[str, str],
    known_keys: set[str],
    notified_versions: dict[str, str],
    seeded: bool,
) -> StoreChanges:
    """Pure: decide what in this catalogue is news.

    The two branches are mutually exclusive by construction — the new-extension
    branch requires the extension *not* to be installed — so an extension
    installed from a file that later shows up in the store is never announced as
    new, and only its updates are reported.
    """
    new: list[NewExtension] = []
    updates: list[ExtensionUpdate] = []

    for item in items:
        key, name, version = _entry(item)
        if not key:
            continue

        current = installed.get(key)
        if current is not None:
            # Installed: report a strictly newer catalogue version, once.
            if store_update_available(version, current) and notified_versions.get(key) != version:
                updates.append(
                    ExtensionUpdate(
                        key=key, name=name, installed_version=current, store_version=version
                    )
                )
            continue

        # Not installed: news only the first time we ever see the key, and only
        # once this instance has seen a catalogue at all.
        if seeded and key not in known_keys:
            new.append(
                NewExtension(
                    key=key,
                    name=name,
                    version=version,
                    service=item.get("service") is True,
                )
            )

    return StoreChanges(new=new, updates=updates)


def _names(entries: Sequence[NewExtension] | Sequence[ExtensionUpdate]) -> str:
    """``"A, B and 2 more"`` — keeps a digest message inside the bell's width."""
    names = [e.name for e in entries]
    if len(names) == 1:
        return names[0]
    if len(names) == 2:
        return f"{names[0]} and {names[1]}"
    return f"{names[0]}, {names[1]} and {len(names) - 2} more"


def _new_nouns(new: list[NewExtension]) -> tuple[str, str]:
    """``(singular, plural)`` for what was published.

    A service is not an extension, and a digest that calls it one is wrong on
    the one line an administrator reads. All services, all extensions, or a
    mix of both — the mixed case needs a word that covers both, and "listing"
    is what the store itself calls a catalogue entry.
    """
    kinds = {entry.service for entry in new}
    if kinds == {True}:
        return "service", "services"
    if kinds == {False}:
        return "extension", "extensions"
    return "listing", "listings"


def _new_summary(new: list[NewExtension]) -> tuple[str, str]:
    singular, plural = _new_nouns(new)
    if len(new) == 1:
        item = new[0]
        return (
            f"{item.name} is available in the extension store",
            f"A new {singular} was published. Open the store to take a look.",
        )
    return (
        f"{len(new)} new {plural} in the extension store",
        f"{_names(new)}. Open the store to take a look.",
    )


def _update_summary(updates: list[ExtensionUpdate]) -> tuple[str, str]:
    if len(updates) == 1:
        item = updates[0]
        return (
            f"{item.name} {item.store_version} is available",
            f"You have {item.installed_version} installed. Open the store to update.",
        )
    return (
        f"{len(updates)} extension updates are available",
        f"{_names(updates)} have a newer version in the store.",
    )


def _merge_known(known: list[str], items: list[dict]) -> list[str]:
    """First-seen-ordered union of the seen keys and this catalogue's keys.

    Capped by dropping from the *front* — the oldest key is the one that can
    most afford to be forgotten. Capping a sorted list instead (the original
    shape) evicted by key name, so past ``MAX_TRACKED_KEYS`` an extension whose
    key sorts late fell out of the set on every run and was announced as new on
    every following one.
    """
    seen = set(known)
    merged = list(known)
    for item in items:
        key, _, _ = _entry(item)
        if key and key not in seen:
            seen.add(key)
            merged.append(key)
    return merged[-MAX_TRACKED_KEYS:]


def _pending_versions(items: list[dict], installed: dict[str, str]) -> dict[str, str]:
    """``{key: store_version}`` for every update that is *currently* pending.

    Recomputed from scratch each run rather than accumulated, so the map cleans
    itself the moment an administrator installs the update and can never grow
    past the number of installed extensions.
    """
    pending: dict[str, str] = {}
    for item in items:
        key, _, version = _entry(item)
        current = installed.get(key)
        if key and current is not None and store_update_available(version, current):
            pending[key] = version
    return pending


async def record_result(
    db: AsyncSession,
    *,
    items: list[dict] | None,
    error: str | None,
) -> StoreDigests:
    """Persist the probe result and build the digests administrators should get.

    Returns what still needs delivering rather than delivering it: sending ends
    in an SMTP round-trip per emailed administrator, and this session is open
    and holding a pooled connection. The caller commits, then delivers, then
    stamps the count with ``record_notified``. Does **not** commit — the caller
    owns the session and knows what else it has pending.
    """
    row = await _settings_row(db)
    if row is None:
        row = AppSettings(id="default", email_settings={}, general_settings={})
        db.add(row)

    general = dict(row.general_settings or {})
    state = dict(general.get(STATE_SETTING) or {})

    state["checkedAt"] = now_iso()
    state["error"] = error

    digests = StoreDigests(new=[], updates=[])
    if items is not None:
        installed = await installed_versions(db)
        # Both come back out of JSONB, so they are only the right shape by
        # convention — narrow before use.
        known_list = [k for k in (state.get("knownKeys") or []) if isinstance(k, str)]
        known = set(known_list)
        notified = {
            k: v
            for k, v in (state.get("notifiedVersions") or {}).items()
            if isinstance(k, str) and isinstance(v, str)
        }

        changes = classify(
            items,
            installed=installed,
            known_keys=known,
            notified_versions=notified,
            seeded=bool(state.get("seeded")),
        )

        if changes:
            recipients = await users_with_permission(db, ADMIN_PERMISSION)
            digests = _build_digests(recipients, changes)

        # Stamped even when every administrator has muted the types: as far as
        # this instance is concerned the catalogue has been seen, and tomorrow's
        # run must not retry them. `knownKeys` is a *union* — an outage that
        # returns an empty or partial catalogue must not make everything look
        # new again when the store recovers.
        #
        # The union is kept in *first-seen* order and capped by dropping from
        # the front, because the cap must evict the oldest key rather than the
        # alphabetically last one: sorting first and slicing meant that past the
        # cap an extension whose key sorts late was dropped from the seen set on
        # every run and re-announced as new on the next one, forever.
        state["knownKeys"] = _merge_known(known_list, items)
        state["notifiedVersions"] = _pending_versions(items, installed)
        state["seeded"] = True
        # What the last run actually found, so the admin status readout can say
        # "checked, nothing was new" instead of only "checked".
        state["lastNew"] = len(changes.new)
        state["lastUpdates"] = len(changes.updates)
        # Nothing has been delivered yet — ``record_notified`` overwrites this
        # once the send is done. Left at 0 when delivery never happens, which
        # is the honest reading of "how many people did we reach".
        state["lastNotified"] = 0

    general[STATE_SETTING] = state
    # Reassign rather than mutate — SQLAlchemy does not track in-place JSONB edits.
    row.general_settings = general
    return digests


async def record_notified(db: AsyncSession, count: int) -> None:
    """Stamp how many administrators the last run actually reached.

    Split from ``record_result`` because the answer is only known after
    delivery, which happens with no session held. Touches one key and nothing
    else, so it cannot clobber state a concurrent run wrote. Does **not**
    commit.
    """
    row = await _settings_row(db)
    if row is None:
        return
    general = dict(row.general_settings or {})
    state = dict(general.get(STATE_SETTING) or {})
    state["lastNotified"] = count
    general[STATE_SETTING] = state
    row.general_settings = general


def _build_digests(recipients: Sequence[uuid.UUID], changes: StoreChanges) -> StoreDigests:
    """One digest per type per recipient — never one row per extension.

    Pure: no session, no I/O. Title, message and payload are identical for
    every administrator, so each is built once and fanned out. The payload is
    copied per recipient so two rows can never share a dict identity.
    """
    new_rows: list[dict] = []
    update_rows: list[dict] = []

    if changes.new:
        title, message = _new_summary(changes.new)
        payload = {
            "count": len(changes.new),
            "extensions": [
                {"key": e.key, "name": e.name, "version": e.version}
                for e in changes.new[:MAX_LISTED_ITEMS]
            ],
        }
        new_rows = [
            {
                "user_id": user_id,
                "title": title,
                "message": message,
                "link": STORE_LINK,
                "data": dict(payload),
            }
            for user_id in recipients
        ]

    if changes.updates:
        title, message = _update_summary(changes.updates)
        payload = {
            "count": len(changes.updates),
            "extensions": [
                {
                    "key": e.key,
                    "name": e.name,
                    "installed_version": e.installed_version,
                    "store_version": e.store_version,
                }
                for e in changes.updates[:MAX_LISTED_ITEMS]
            ],
        }
        update_rows = [
            {
                "user_id": user_id,
                "title": title,
                "message": message,
                "link": STORE_LINK,
                "data": dict(payload),
            }
            for user_id in recipients
        ]

    return StoreDigests(new=new_rows, updates=update_rows)


async def deliver_digests(digests: StoreDigests) -> int:
    """Send the digests with no session held. Returns rows actually created.

    One batch per notification type: ``deliver_notification_batch`` takes a
    single type, and the two are separately mutable so a recipient may want one
    and not the other.
    """
    created = 0
    if digests.new:
        created += await deliver_notification_batch(digests.new, notif_type=NEW_NOTIFICATION_TYPE)
    if digests.updates:
        created += await deliver_notification_batch(
            digests.updates, notif_type=UPDATE_NOTIFICATION_TYPE
        )
    return created


async def read_status(db: AsyncSession) -> dict:
    """The cached probe result. Never fetches.

    This is the only window onto a job that is otherwise entirely silent: it
    runs once a day in the background, and a store that cannot be reached
    records its error here and nowhere else. Without a reading of it, "no
    notification arrived" is indistinguishable from "the probe never ran", "the
    fetch was refused" and "it ran and nothing was new" — which are four very
    different problems.
    """
    row = await _settings_row(db)
    general = (row.general_settings if row else None) or {}
    state = general.get(STATE_SETTING) or {}
    return {
        "checked_at": state.get("checkedAt"),
        "error": state.get("error"),
        "seeded": bool(state.get("seeded")),
        "known_count": len(state.get("knownKeys") or []),
        "pending_updates": dict(state.get("notifiedVersions") or {}),
        "enabled": bool(general.get(ENABLED_SETTING, True)),
        "last_new": int(state.get("lastNew") or 0),
        "last_updates": int(state.get("lastUpdates") or 0),
        "last_notified": int(state.get("lastNotified") or 0),
    }


@dataclass(frozen=True)
class RevokedExtension:
    key: str
    name: str
    version: str
    reason: str


def community_tracked(installed: dict[str, str]) -> bool:
    """Whether any installed extension is one the community catalogue can revoke."""
    return any(key_origin(key)[0] in ("community", "publisher") for key in installed)


def revoked_installed(
    index: community_catalog.Index, rows: Sequence[Extension]
) -> list[RevokedExtension]:
    """Pure: the installed extensions ``index`` revokes."""
    out: list[RevokedExtension] = []
    for row in rows:
        reason = community_catalog.revocation_for(index, row.key, row.version)
        if reason is not None:
            out.append(
                RevokedExtension(key=row.key, name=row.name, version=row.version, reason=reason)
            )
    return out


async def record_revocations(db: AsyncSession, index: community_catalog.Index) -> list[dict]:
    """Note which installed extensions ``index`` revokes; return the
    notifications for the ones not announced before (one per extension per
    administrator). Nothing is disabled. Does **not** commit."""
    rows = (
        (await db.execute(select(Extension).where(Extension.status != "removed"))).scalars().all()
    )
    revoked = revoked_installed(index, rows)
    row = await _settings_row(db)
    if row is None:
        row = AppSettings(id="default", email_settings={}, general_settings={})
        db.add(row)
    general = dict(row.general_settings or {})
    state = dict(general.get(STATE_SETTING) or {})
    announced = {k for k in (state.get(REVOKED_STATE) or []) if isinstance(k, str)}
    fresh = [r for r in revoked if f"{r.key}@{r.version}" not in announced]
    state[REVOKED_STATE] = sorted(f"{r.key}@{r.version}" for r in revoked)
    general[STATE_SETTING] = state
    row.general_settings = general
    if not fresh:
        return []
    recipients = await users_with_permission(db, ADMIN_PERMISSION)
    return [
        {
            "user_id": user_id,
            "title": f"{item.name} has been revoked",
            "message": (
                f"The community catalogue revoked {item.name} {item.version}: {item.reason} "
                "It keeps running until you disable or uninstall it."
            ),
            "link": INSTALLED_LINK,
            "data": {
                "kind": "revoked",
                "key": item.key,
                "version": item.version,
                "reason": item.reason,
            },
        }
        for item in fresh
        for user_id in recipients
    ]


async def check_community_revocations() -> int:
    """Refresh the community index — only when the catalogue is configured and
    a community or publisher extension is installed — and announce newly
    revoked installed extensions. Returns the notifications created. Holds no
    session across the download or the delivery."""
    from app.database import async_session

    url = settings.EXTENSION_COMMUNITY_URL
    if not url:
        return 0
    async with async_session() as db:
        installed = await installed_versions(db)
    if not community_tracked(installed):
        return 0
    try:
        index = await community_catalog.refresh_cache(url)
    except community_catalog.CommunityError as exc:
        logger.info("Community extension catalogue not refreshed: %s", exc.code)
        return 0
    async with async_session() as db:
        rows = await record_revocations(db, index)
        await db.commit()
    if not rows:
        return 0
    return await deliver_notification_batch(rows, notif_type=REVOKED_NOTIFICATION_TYPE)


async def run_extension_store_check() -> dict:
    """One full probe cycle. Opens its own short-lived sessions.

    Returns what the run found so a caller that triggered it on demand can say
    so immediately; the daily loop ignores the return value.
    """
    from app.database import async_session

    base_url = settings.EXTENSION_STORE_URL.strip()
    if not base_url:
        # No store configured — no request to make and no state worth churning.
        return {"configured": False}

    async with async_session() as db:
        if not await extension_notices_enabled(db):
            # Off means off: the toggle is read before the request, so disabling
            # it stops the outbound traffic rather than just muting the bell.
            return {"configured": True, "disabled": True}

    # No session held across the network round-trip.
    items, error = await fetch_store_catalog_safe(base_url)

    async with async_session() as db:
        digests = await record_result(db, items=items, error=error)
        await db.commit()

    # Delivery holds no session: it ends in an SMTP connect/TLS/auth handshake
    # per emailed administrator, and this is a write transaction on a pool of
    # DB_POOL_SIZE + DB_MAX_OVERFLOW.
    created = await deliver_digests(digests)
    # Revocations from the community catalogue, under the same toggle.
    created += await check_community_revocations()

    async with async_session() as db:
        if created:
            await record_notified(db, created)
            await db.commit()
        status = await read_status(db)

    if created:
        logger.info("Extension store changes notified to %d administrator(s)", created)

    return {
        "configured": True,
        "disabled": False,
        "new": status["last_new"],
        "updates": status["last_updates"],
        "notified": created,
        "error": status["error"],
        "checked_at": status["checked_at"],
    }
