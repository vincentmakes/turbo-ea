"""Extension SDK — the semver'd contract between core and backend extensions.

This module (plus ``require_extension`` re-exported below) is the ONLY
supported import surface for extension code. Anything else under
``app.*`` is core-internal and may change between releases without
notice; extensions that reach past the SDK void their compatibility
claim.

An extension bundle's manifest names an entrypoint (``"pkg.module:attr"``)
resolving to an object that satisfies the :class:`TurboExtension`
protocol. The loader instantiates nothing — the attribute IS the
extension instance (module-level singleton, mirroring how migration
source adapters register themselves).

Naming rules enforced at load time:

- permission keys must start with ``ext.{key}.``
- database tables created by extension migrations must be named
  ``ext_{key}_*`` (convention — the migration runner cannot inspect DDL,
  but the authoring lint checks it and code review enforces it)

Versioning: ``SDK_VERSION`` is major.minor. An extension declares the
SDK line it was built for; the loader refuses a different major and
warns on a newer minor.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Sequence
from contextlib import AbstractAsyncContextManager, AbstractContextManager
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol, runtime_checkable

from fastapi import APIRouter
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

# --- SDK 1.1 — route dependencies -------------------------------------------
# Sanctioned FastAPI dependencies for extension route handlers, re-exported so
# extensions never import core internals directly:
#
# - ``get_db`` — request-scoped AsyncSession (``db: AsyncSession = Depends(get_db)``).
#   Use it ONLY on the extension's own ``ext_{key}_*`` tables; core tables stay
#   off-limits (no core model imports). The sanctioned path to core data is
#   the typed bridge on ``ExtensionContext`` — ``ctx.todos`` (SDK 1.2) is the
#   first domain; REST-parity via a scoped service token is the eventual
#   generalization.
# - ``get_current_user`` — the authenticated user. Treat it as an opaque
#   record; the supported attributes are ``id``, ``email``, ``display_name``,
#   and ``role``.
# - ``require_permission("ext.{key}.something")`` — dependency factory
#   enforcing an app-level permission. Works with the extension's own
#   ``ext.{key}.*`` keys (registered via ``get_permissions()``) and with core
#   keys (e.g. gate a read on ``adr.view``).
#
# Every extension route is additionally gated by ``require_extension(key)``
# at mount time (enabled + usable entitlement), so handlers only need the
# permission/user dependencies above.
from app.api.deps import get_current_user, require_permission  # noqa: F401
from app.database import get_db  # noqa: F401


async def check_card_permission(
    db: AsyncSession,
    user: Any,
    app_permission: str,
    card_id: Any,
    card_permission: str,
) -> bool:
    """May ``user`` do ``card_permission`` to this one card? (SDK 1.12)

    True when the app-level permission grants it landscape-wide, OR when a
    stakeholder role the user holds ON THAT CARD carries the card-level key.
    The canonical pair for "may they see it" is
    ``("inventory.view", "card.view")``.

    A thin wrapper rather than a re-export of ``PermissionService``: that class
    also carries the role cache, the impersonation resolution and the
    stakeholder internals, none of which is a supported surface.

    An unknown card id answers False, not 404 — check existence first if the
    caller needs to tell the two apart.
    """
    from app.services.permission_service import PermissionService

    return await PermissionService.check_permission(
        db, user, app_permission, card_id, card_permission
    )


async def require_card_permission(
    db: AsyncSession,
    user: Any,
    app_permission: str,
    card_id: Any,
    card_permission: str,
) -> None:
    """:func:`check_card_permission`, raising 403 instead of returning False."""
    from app.services.permission_service import PermissionService

    await PermissionService.require_permission(db, user, app_permission, card_id, card_permission)


# --- SDK 1.2 — core-data bridge, events, secrets ----------------------------
# 1.2 added three additive surfaces (existing 1.0/1.1 extensions load and run
# unchanged):
#
# - ``ctx.todos`` — a typed bridge to the core ``todos`` table, gated by the
#   manifest grants ``core.todos.read`` / ``core.todos.write`` (write implies
#   read), evaluated on every call so disabling the extension or letting its
#   license lapse revokes access immediately. Writes are audited as an
#   ``ext:{key}`` mutation batch with origin ``ext``.
# - ``get_event_handlers()`` — an OPTIONAL hook on the extension instance
#   (deliberately NOT part of the ``TurboExtension`` protocol: the loader's
#   ``isinstance`` check is attribute-presence-based, so a required member
#   would break every already-shipped extension). Return
#   ``list[EventSubscription]`` to receive core events matching a prefix;
#   delivery is gated by the matching ``core.events.*`` grant.
# - ``ctx.get_secret`` / ``ctx.set_secret`` — credential storage encrypted
#   with the instance ``SECRET_KEY`` (Fernet). Values are ``str`` only. A
#   rotated ``SECRET_KEY`` makes ``get_secret`` return ``""`` — treat that as
#   "missing, re-prompt the operator", mirroring how core handles its own
#   SMTP/SSO secrets. Never store credentials via ``set_setting`` (plaintext,
#   and it leaves the instance in a workspace-transfer bundle).

# --- SDK 1.3 — users bridge, system-todo mirror fields -----------------------
# 1.3 added two additive surfaces for connector extensions:
#
# - ``ctx.users`` — a read-only typed bridge to the user directory, gated by
#   the manifest grant ``core.users.read`` (evaluated per call, like the
#   todos bridge). Returns the same least-privilege payload core's user
#   pickers get: id, email, display name, active flag — nothing more. Built
#   so connectors can map assignees to an external tracker's accounts
#   without a frontend-fed workaround.
# - The todos bridge now accepts ONE kind of write on ``is_system`` todos:
#   an ``update`` whose only fields are ``external_ref`` / ``external_url``
#   (mirror metadata; stamps ``external_source`` as usual). Status,
#   description, assignee, due date, ``complete`` and ``delete`` stay
#   refused — a sign-off can be *referenced* externally, never *performed*
#   externally.

# --- SDK 1.4 — batch settings ------------------------------------------------
# 1.4 added one additive surface (existing 1.x extensions load and run
# unchanged):
#
# - ``ctx.get_settings(names)`` / ``ctx.set_settings(values)`` — read or
#   write MANY namespaced settings in ONE database transaction. The per-key
#   ``get_setting`` / ``set_setting`` are each a full read-modify-write
#   round trip on the settings row, so an extension persisting N keys paid
#   N sequential transactions — seconds of latency on a remote database.
#   ``get_settings`` returns ``{name: value_or_None}``; ``set_settings``
#   refuses ``secret.``-prefixed names (credentials must go through
#   ``set_secret`` so they are Fernet-encrypted and transfer-scrubbed).

# --- SDK 1.5 — inventory data bridge, card events, cron jobs -----------------
# 1.5 added the inventory domain to the connector seam (existing 1.x
# extensions load and run unchanged):
#
# - ``ctx.data`` — a typed bridge to core cards, relations, and the metamodel,
#   gated per call by the manifest grants ``core.cards.read`` /
#   ``core.cards.write`` (write implies read). Reads return wire-shaped
#   payloads (``ExtCard`` / ``ExtRelation`` / plain metamodel dicts), exclude
#   hidden-type cards always and archived cards by default. Writes are
#   guarded: audited as an ``ext:{key}`` mutation batch with origin ``ext``
#   (grouped under ``ctx.data.batch(label)``), capped per batch and
#   rate-limited per extension, disabled instance-wide by the
#   ``EXTENSION_WRITES_ENABLED`` kill switch, and support ``dry_run``.
#   ``update_card`` MERGES ``attributes`` (unlike REST's full replace) so an
#   enrichment write can never wipe keys it does not carry. There is no hard
#   delete: ``archive_card`` is the only removal, and relations cannot be
#   deleted through the bridge at all.
# - ``core.events.card`` — a new event scope delivering ``card.*`` and
#   ``relation.*`` events to ``get_event_handlers()`` subscriptions. Events
#   caused by this extension's own bridge writes carry ``data["ext"]`` and
#   are filtered by the default ``include_self=False``, so a sync loop
#   cannot form; pair handlers with a periodic reconcile job — delivery is
#   at-most-once (bounded drop-oldest queue).
# - ``ExtensionJob.cron`` — a 5-field UTC cron expression as an alternative
#   to ``interval_seconds`` (exactly one of the two must be set). Numeric
#   fields only; day-of-month/day-of-week use the classic vixie OR rule.

# SDK 1.6 adds one surface:
#
# - ``NotificationChannel`` — a third delivery channel for core
#   notifications, registered through the OPTIONAL
#   ``get_notification_channels()`` hook and unlocked by the
#   ``core.notifications.channel`` grant. Core owns the preference matrix
#   (which types exist, who opted in); the extension owns the transport.
#   Every channel is opt-in-off per notification type, so installing an
#   extension never starts delivering on its own, and ``deliver`` must
#   return fast — persist to your own ``ext_{key}_*`` outbox and drain it
#   from an ``ExtensionJob``.

# SDK 1.7 widens one surface:
#
# - ``link`` on ``TodosBridge.create`` / ``update`` — the in-app deep link a
#   todo's Open button navigates to. Validated by the same ``validated_link``
#   the REST routes use (a relative path starting ``/``, never ``//`` or an
#   absolute URL — external-tracker references stay on ``external_url``).
#   System todos keep refusing it: their mirror carve-out remains
#   ``external_ref`` / ``external_url`` only.

# SDK 1.8 adds three additive surfaces (existing 1.x extensions load and run
# unchanged):
#
# - ``ctx.data.get_cards(ids)`` / ``get_relations_for(card_ids)`` /
#   ``get_stakeholders_for(card_ids)`` — batch lookups on the inventory
#   bridge: one query for up to 500 ids (the same cap as a ``search_cards``
#   page and ``GET /relations?card_ids=``), with the same hidden-type and
#   archived exclusions as the single-id reads. Unlike ``get_card``, a
#   malformed id or an over-long list is REFUSED with ``ExtensionDataError``
#   — on a batch call a silently dropped id is indistinguishable from "not
#   found". ``get_stakeholders_for`` returns ``(card_id, user_id, role)``
#   only: no name, no email — an extension that needs names declares
#   ``core.users.read`` and goes through ``ctx.users``.
# - ``ctx.decisions`` — a typed bridge to core decision records (ADRs),
#   gated by ``core.adr.read`` / ``core.adr.write`` (write implies read).
#   ``create_draft`` files a DRAFT only: an extension can never sign, send
#   for review or change status — the same posture as the todos bridge's
#   system-todo carve-out. ``attributes`` keys must be namespaced
#   ``ext.{own key}.*`` (stricter than REST's ``ext.*``), linked cards must
#   exist and be active, ``created_by`` is NULL and provenance is the
#   ``ext:{key}`` mutation batch with origin ``ext``.
# - ``ctx.data.batch(label)`` now yields an ``ExtBatch(id, label)`` handle so
#   an extension can record which audit batch its writes landed in.
#   ``async with ctx.data.batch(label):`` (ignoring the value) is unchanged.

# SDK 1.10 adds one additive read (existing 1.x extensions load and run
# unchanged):
#
# - ``ctx.data.get_eol_status(card_ids)`` — the resolved end-of-life status
#   of up to 500 cards in one call, as ``{card_id: ExtEolStatus}``: the same
#   ``eol`` / ``approaching`` / ``supported`` / ``unknown`` classification,
#   dates and endoflife.date product/cycle the EOL report and the
#   inventory's EOL column show, so an extension acting on a component's
#   remaining support never re-implements (or diverges from) core's
#   resolver. Cards with nothing recorded are absent rather than present
#   with a null status. It is outbound HTTP behind core's 30-minute
#   per-product cache; the database session is closed BEFORE the fetch.
#   Gated by ``core.cards.read``.

# SDK 1.12 adds the per-card half of the permission question (existing 1.x
# extensions load and run unchanged):
#
# - ``check_card_permission(db, user, app_permission, card_id, card_permission)``
#   and ``require_card_permission(...)`` — "may THIS caller do this to THIS
#   card?", answered by the same ``PermissionService`` core answers it with, so
#   an extension route that returns per-card data gates it exactly as a core
#   route does. The canonical pair is ``("inventory.view", "card.view")``,
#   which is the literal core repeats at every card-scoped read of its own.
#
#   ``require_permission`` cannot express this: it is a dependency factory, and
#   the card id is per-request path or body data that does not exist when the
#   dependency is declared. There is no ambient current-user seam either — the
#   contextvars carry origin, batch, endpoint and impersonation, never
#   identity — so these take ``db`` and ``user`` explicitly, the same shape
#   ``PermissionService`` uses.
#
#   UNGATED, deliberately, like the route dependencies above and unlike every
#   bridge on ``ExtensionContext``. Grants mark *data* an extension would not
#   otherwise hold; this returns one boolean about the caller, adds no content,
#   and can only ever subtract — and core already lets any authenticated user
#   ask strictly more of any card through ``GET /cards/{id}/my-permissions``.
#   An unknown card id answers False rather than 404, so a caller that needs a
#   404 checks existence first.

#
# 1.13 — ``ctx.batch(label)``: the audited batch scope, reachable without the
#   inventory grant. ``ctx.data.batch`` groups an extension's writes into ONE
#   Audit Log row with one Rollback, and every write bridge joins the open
#   scope — but ``ctx.data`` exists only with ``core.cards.*``, so a connector
#   whose writes all go through the todos bridge had no way to open one and
#   left one row per todo per poll. ``ctx.batch`` is the same scope, gated on
#   ANY write grant (``open_context_batch``). Also from 1.13: a scope that
#   recorded no write leaves no row — "sync ran, nothing changed" is not an
#   audit event, and an empty batch offered a Rollback that reversed nothing.

# 1.14: ``ctx.surveys`` — send a data-maintenance survey to the stakeholders of
#   a set of cards (grants ``core.surveys.read`` / ``core.surveys.write``). Send
#   only: an extension creates and activates the survey in one audited step
#   (the same writer as POST /surveys/{id}/send), while closing it and applying
#   the answers stay with people. The ``survey.sent`` events it fans out to the
#   matched cards are what a rollback of the batch reverses — by closing the
#   survey and dropping the responses nobody had answered yet.

# 1.15: hierarchy link labels (#1100). ``ExtCard.parent_label`` carries the
#   label on a card's link to its parent, and ``update_card`` accepts it — the
#   vocabulary is the card type's ``hierarchy_labels``, and the shared
#   ``card_write_service`` validator applies to the bridge exactly as it does to
#   a human PATCH, so an unknown key or a label on a rootless card is refused
#   rather than stored. Clearing ``parent_id`` clears the label with it.

# 1.16: survey reads. ``ctx.surveys.list_surveys`` lists surveys by status (and
#   optionally card type), and ``ctx.surveys.pending_responses`` returns the
#   (card, person) requests of one survey that are still unanswered, as
#   ``ExtSurveyResponse`` rows — so an extension can follow up on a survey it
#   did not send itself. Read-only, under the existing ``core.surveys.read``
#   grant (``core.surveys.write`` implies it); archived cards are left out,
#   matching the data bridge's default.

# 1.17: decision standing on ``ExtDecision``. Six trailing fields, all with
#   defaults so a positional eight-argument construction still works:
#   ``standing`` (``scheduled`` / ``in_force`` / ``amended`` / ``superseded`` /
#   ``revoked`` / ``expired``, ``None`` while unsigned), ``is_current`` (the
#   revision its chain counts as current — a revision now keeps its decision's
#   reference, so a reference can name several rows), the ISO dates
#   ``decided_on`` / ``effective_from`` / ``valid_until`` and ``recorded`` (a
#   decision recorded as already decided rather than signed in the app).
#   ``status`` keeps its three values. ``create_draft(related_decisions=)``
#   is unchanged; its entries are now stored as ``relates`` links.

# 1.18: agent tools. An extension may offer some of its OWN routes to AI
#   assistants through the core MCP server: the optional ``get_agent_tools()``
#   hook (duck-typed like ``get_event_handlers``, so older extensions load
#   untouched) returns :class:`AgentTool` rows, unlocked by the manifest grant
#   ``core.agent.tools``. Each row names a route on the extension's mounted
#   router; core checks it against that router at startup and drops (and
#   logs) any declaration it cannot vouch for — a configuration path, an
#   ``ext.{key}.admin`` permission, a file download, a route that does not
#   exist. ``GET /extensions/agent-tools`` lists the live tools filtered by the
#   caller's permissions; the MCP server then calls the route itself with the
#   user's token, so ``require_extension`` (installed, enabled, licensed) and
#   the route's own permission check stay the authority.

# 1.19: ``ctx.on_behalf_of(user)`` — a write an extension makes FOR a signed-in
#   person is recorded under that person's name. Opt-in and synchronous:
#   ``with ctx.on_behalf_of(user): await ctx.data.update_card(...)``, where
#   ``user`` is what the route's ``get_current_user`` dependency returned (an
#   active core user — an id, a dict, a deactivated user or ``None`` is refused
#   with ``ExtensionDataError``). Inside the scope the data bridge (cards,
#   relations, tags, stakeholders, archive), the risks bridge, the decisions
#   bridge (``create_draft``'s author) and the surveys bridge name the person
#   as actor / author; the extension stays on the record too (``data["ext"]``,
#   origin ``ext``, the ``ext:{key}`` batch), so the own-write event filter is
#   unchanged. NOT covered: todos (``created_by`` would make the todo the
#   person's to edit and drop its extension origin), notifications (no actor
#   by design) and the audit batch's own actor (it stays empty; the events in
#   it name the person). Writes outside a scope — jobs, syncs, event handlers —
#   are recorded exactly as before. Backed by a ContextVar: reset on exit (on
#   an exception too), an inner scope replaces the outer one for its duration,
#   and a task spawned inside inherits it. UNGATED, like the per-card
#   permission helpers: it opens no data domain, it names who asked.

# 1.20: relation lifecycle. A relation may carry the same five phase dates a
#   card does (``plan`` / ``phaseIn`` / ``active`` / ``phaseOut`` /
#   ``endOfLife`` → ``YYYY-MM-DD``); empty means always in effect.
#   ``ExtRelation.lifecycle`` is a TRAILING field with a default, so a
#   positional seven-argument construction still works.
#   ``ctx.data.upsert_relation(..., lifecycle=)`` replaces the stored dates
#   when provided (``{}`` clears them) and leaves them alone when omitted —
#   the ``POST /relations`` semantics; an unknown phase or an unreadable date
#   is refused with ``ExtensionDataError``. ``get_relations`` /
#   ``get_relations_for`` return only the relations IN EFFECT today by default
#   (started — ``active`` reached, or no ``plan`` / ``phaseIn`` date — and
#   ``endOfLife`` not reached, the one definition in core's lifecycle
#   service); ``include_inactive=True`` returns every row, as before. A
#   relation written before 1.20 carries no dates, so the default changes
#   nothing on upgrade. ``get_relation_types()`` rows carry
#   ``lifecycle_enabled`` (whether the UI offers the date editor on that type).

# 1.21: review outcomes. ``ExtDecision.outcome`` is a TRAILING field with a
#   default: how a decision's review ended short of a signature —
#   ``"changes_requested"`` (an editable draft again), ``"rejected"`` or
#   ``"withdrawn"`` (closed: locked until reopened in the app) — or ``None``.
#   ``status`` keeps its three values (a decision with an outcome is always a
#   ``"draft"``). The bridge still creates drafts only, so an extension never
#   sets an outcome; no new grant.

# 1.22: maintained lifecycle phases. An extension holding the grant
#   ``core.cards.maintain_lifecycle`` (plus ``core.cards.write``) may claim
#   chosen phases of a card's lifecycle and keep them up to date:
#   ``ctx.data.maintain_lifecycle(card_id, {"active": "2024-01-01",
#   "endOfLife": None})`` sets those phases (``None`` removes one), clamps a
#   hand-typed date of another phase that would break the chronological order
#   against them, and records the claim on the card; while the extension stays
#   enabled and licensed, nobody else can change those phases (REST, bulk
#   edit, imports and the plain ``update_card`` — the owner's own included —
#   are refused or skip them). ``ctx.data.release_lifecycle(card_id)`` drops
#   the extension's own claim; the dates stay. A claim another extension
#   holds effectively is refused; an ineffective one (its owner disabled,
#   lapsed or gone) is taken over. Disabling, a lapse or an uninstall makes the
#   phases editable again — values are never deleted. ``ExtCard`` gains a
#   TRAILING, defaulted ``lifecycle_maintained`` (the raw claim
#   ``{"ext", "phases"}`` or ``None``), so older constructions keep working.

# 1.23: undoing what a sync wrote. ``ctx.data.restore_card(card_id)`` brings
#   an archived card back to ACTIVE (the reverse of ``archive_card``; only the
#   card itself — children archived with it stay archived until each is
#   restored), and ``ctx.data.delete_relation(relation_id)`` removes one
#   relation. Both share the REST routes' logic, run under the existing
#   ``core.cards.write`` grant, land in the audited ``ext:{key}`` batch and
#   are reversed by its rollback (re-archive; recreate the relation with its
#   attributes, description and lifecycle). A missing card, a card that is not
#   archived and an unknown relation id raise ``ExtensionDataError``. No new
#   grant; still no hard card delete.

SDK_VERSION = "1.23"


@dataclass(frozen=True)
class ExtensionMigration:
    """One sequential schema step. ``version`` starts at 1 and increments.

    ``upgrade`` receives an :class:`AsyncConnection` inside a transaction
    owned by the runner; raise to abort (the extension is marked failed,
    core keeps booting).
    """

    version: int
    name: str
    upgrade: Callable[[AsyncConnection], Awaitable[None]]


@dataclass(frozen=True)
class ExtensionJob:
    """A scheduled background job, paused while the extension is disabled
    or unlicensed (checked every tick — no restart needed to resume).

    Exactly ONE of ``interval_seconds`` / ``cron`` must be set. An interval
    job runs every ``interval_seconds`` (sleep-first — never at boot; use
    ``on_startup`` for a first pass). A ``cron`` job (SDK 1.5) runs at the
    UTC instants matched by a 5-field cron expression (numeric fields only;
    ``*``, steps, ranges, lists; vixie day-of-month/day-of-week OR rule).
    A job declaring both, neither, or an invalid expression is skipped at
    startup with an error log — never fatal.
    """

    name: str
    interval_seconds: int | None
    run: Callable[["ExtensionContext"], Awaitable[None]]
    cron: str | None = None


class ExtensionError(Exception):
    """Base class for errors raised by SDK bridge surfaces."""


class ExtensionPermissionError(ExtensionError):
    """The extension lacks the required manifest grant, is disabled, or its
    license entitlement is not usable."""


class ExtensionDataError(ExtensionError):
    """A bridge call failed on the data itself: row not found, validation
    error, conflict, or an attempt to touch a row the extension may not
    write (non-mirror fields of ``is_system`` todos, rows owned by another
    ``external_source``)."""


@dataclass(frozen=True)
class ExtTodo:
    """Read model returned by the todos bridge. All ids are strings; dates
    and timestamps are ISO strings (the bridge is a wire-shaped surface so
    connector code can serialize it as-is)."""

    id: str
    card_id: str | None
    description: str
    status: str
    link: str | None
    is_system: bool
    assigned_to: str | None
    created_by: str | None
    due_date: str | None
    created_at: str | None
    updated_at: str | None
    external_ref: str | None
    external_url: str | None
    external_source: str | None
    series_id: str | None
    recurrence_unit: str


class TodosBridge(Protocol):
    """Typed access to the core ``todos`` table (SDK 1.2).

    Reads require the ``core.todos.read`` or ``core.todos.write`` grant;
    writes require ``core.todos.write``. Every write is scoped: only rows
    whose ``external_source`` is NULL or the extension's own key, and any
    write that sets external fields stamps ``external_source`` with the
    extension's key. ``is_system`` rows accept exactly one write shape
    (SDK 1.3): an ``update`` touching only ``external_ref`` /
    ``external_url`` — mirror metadata so a connector can reference the
    sign-off externally; everything else on them (status, description,
    assignee, due date, ``complete``, ``delete``) is refused. ``create``
    is one-shot only — external trackers own their own recurrence — but
    ``complete`` on a user's recurring todo rolls the series forward
    exactly like the UI.
    """

    async def list(
        self,
        *,
        status: str | None = None,
        card_id: str | None = None,
        assigned_to: str | None = None,
        external_source: str | None = None,
        external_ref: str | None = None,
        updated_since: datetime | None = None,
    ) -> list[ExtTodo]: ...

    async def get(self, todo_id: str) -> ExtTodo | None: ...

    async def create(
        self,
        *,
        description: str,
        card_id: str | None = None,
        assigned_to: str | None = None,
        due_date: str | None = None,
        link: str | None = None,
        external_ref: str | None = None,
        external_url: str | None = None,
    ) -> ExtTodo: ...

    async def update(
        self,
        todo_id: str,
        *,
        description: str | None = None,
        status: str | None = None,
        assigned_to: str | None = None,
        due_date: str | None = None,
        link: str | None = None,
        external_ref: str | None = None,
        external_url: str | None = None,
    ) -> ExtTodo: ...

    async def complete(self, todo_id: str) -> ExtTodo: ...

    async def delete(self, todo_id: str) -> None: ...


@dataclass(frozen=True)
class ExtUser:
    """Read model returned by the users bridge (SDK 1.3). Deliberately the
    same least-privilege shape core's user pickers receive (see
    ``_user_response_lite`` in the users API) — id, email, display name and
    the active flag; no role, login or preference data. Wire-shaped: the id
    is a string, ready to serialize as-is."""

    id: str
    email: str
    display_name: str
    is_active: bool


class UsersBridge(Protocol):
    """Read-only typed access to the user directory (SDK 1.3).

    Every call requires the ``core.users.read`` grant, re-evaluated per
    call so disabling the extension or a license lapse revokes access
    immediately. ``list`` excludes deactivated accounts unless
    ``include_inactive=True`` (matching core's own pickers);
    ``find_by_email`` matches case-insensitively. There is no write
    surface — user management stays core-only.
    """

    async def list(self, *, include_inactive: bool = False) -> list[ExtUser]: ...

    async def get(self, user_id: str) -> ExtUser | None: ...

    async def find_by_email(self, email: str) -> ExtUser | None: ...


@dataclass(frozen=True)
class ExtCard:
    """Read model returned by the data bridge (SDK 1.5). Wire-shaped: string
    ids, ISO timestamps, plain dicts — safe to serialize as-is. ``lifecycle``
    and ``attributes`` are copies; mutating them never touches the card."""

    id: str
    type: str
    subtype: str | None
    name: str
    description: str | None
    parent_id: str | None
    #: Label on this card's link to its parent, from the card type's
    #: ``hierarchy_labels`` vocabulary — ``None`` when unset or unrooted.
    parent_label: str | None
    status: str
    approval_status: str
    reference: str | None
    alias: str | None
    lifecycle: dict[str, Any]
    attributes: dict[str, Any]
    data_quality: float
    created_at: str | None
    updated_at: str | None
    #: SDK 1.22 — the raw lifecycle claim ``{"ext": key, "phases": [...]}`` or
    #: ``None``. Trailing and defaulted so older constructions keep working.
    lifecycle_maintained: dict[str, Any] | None = None


@dataclass(frozen=True)
class ExtCardPage:
    """One page of a card listing (SDK 1.5), mirroring ``GET /cards``
    pagination so a sync job can walk the inventory deterministically."""

    items: tuple[ExtCard, ...]
    total: int
    page: int
    page_size: int


@dataclass(frozen=True)
class ExtRelation:
    """Read model for a relation between two cards (SDK 1.5)."""

    id: str
    type: str
    source_id: str
    target_id: str
    attributes: dict[str, Any]
    description: str | None
    created_at: str | None
    # SDK 1.20 — trailing and defaulted so older constructions keep working.
    #: The relation's own phase dates; empty means always in effect.
    lifecycle: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class ExtBatch:
    """Handle yielded by ``DataBridge.batch`` (SDK 1.8): the id of the
    audited ``mutation_batches`` row the scope writes into, and the label
    the caller gave it."""

    id: str
    label: str


@dataclass(frozen=True)
class ExtStakeholder:
    """One stakeholder assignment on a card (SDK 1.8). Deliberately carries
    no name or email: resolve the user through ``ctx.users`` (grant
    ``core.users.read``) — the inventory grant alone never exposes the
    directory."""

    card_id: str
    user_id: str
    role: str


@dataclass(frozen=True)
class ExtEolStatus:
    """A card's resolved end-of-life status (SDK 1.10), exactly what the
    EOL report and the inventory's EOL column show. ``source`` is ``api``
    when the card links an endoflife.date product + cycle, ``custom`` when it
    links one of the organisation's custom EOL products and ``manual``
    when only a hand-kept ``lifecycle.endOfLife`` date exists; ``status``
    is ``eol`` / ``approaching`` / ``supported`` / ``unknown``. Dates are
    ISO strings or ``None``."""

    card_id: str
    status: str
    source: str
    eol_product: str | None
    eol_cycle: str | None
    eol_date: str | None
    support_date: str | None
    latest: str | None


@dataclass(frozen=True)
class ExtDecision:
    """Read model returned by the decisions bridge (SDK 1.8). Wire-shaped:
    string ids, ISO timestamps and dates, a plain ``attributes`` dict copy.

    The trailing fields (SDK 1.17) are derived by core's decision register:
    ``standing`` is ``None`` for a decision that is not signed; ``is_current``
    is True for exactly one revision of each decision; ``recorded`` marks a
    decision recorded as already decided instead of signed in the app.

    ``outcome`` (SDK 1.21) is how a review ended short of a signature:
    ``"changes_requested"`` (an editable draft), ``"rejected"`` or
    ``"withdrawn"`` (closed until reopened in the app), else ``None``. A
    decision with an outcome is always ``status="draft"``: ``status`` keeps
    its three values.
    """

    id: str
    reference_number: str
    title: str
    status: str
    revision_number: int
    linked_card_ids: tuple[str, ...]
    attributes: dict[str, Any]
    created_at: str | None
    standing: str | None = None
    is_current: bool = True
    decided_on: str | None = None
    effective_from: str | None = None
    valid_until: str | None = None
    recorded: bool = False
    outcome: str | None = None


class DecisionsBridge(Protocol):
    """Typed access to core decision records (SDK 1.8).

    ``get`` needs ``core.adr.read`` (or ``core.adr.write``, which implies
    it); ``create_draft`` needs ``core.adr.write``. Both are re-evaluated per
    call. Drafts only — status transitions, review requests and signing stay
    human-only through the app; ``attributes`` keys must be namespaced under
    the calling extension's own ``ext.{key}.`` prefix; every filing is an
    ``ext:{key}`` mutation batch in the audit log.
    """

    async def get(self, decision_id: str) -> ExtDecision | None: ...

    async def create_draft(
        self,
        *,
        title: str,
        context: str | None = None,
        decision: str | None = None,
        consequences: str | None = None,
        alternatives_considered: str | None = None,
        linked_card_ids: Sequence[str] = (),
        attributes: dict[str, Any] | None = None,
        related_decisions: Sequence[Any] | None = None,
    ) -> ExtDecision: ...


@dataclass(frozen=True)
class ExtRisk:
    """Read model for a risk-register entry (SDK 1.9). Wire-shaped like
    :class:`ExtCard`. ``source_ref`` is the extension's own reference as it
    passed it — the ``{key}:`` prefix core stores is stripped on the way
    out, so a caller can compare against what it wrote."""

    id: str
    reference: str
    title: str
    description: str
    category: str
    status: str
    source_type: str
    source_ref: str | None
    initial_probability: str
    initial_impact: str
    initial_level: str
    residual_level: str | None
    owner_id: str | None
    target_resolution_date: str | None
    linked_card_ids: tuple[str, ...]
    created_at: str | None


class RisksBridge(Protocol):
    """Typed access to the risk register (SDK 1.9), grant-gated per call:
    ``core.risks.read`` for reads, ``core.risks.write`` for ``create`` /
    ``update`` (write implies read). An extension can raise a risk and keep
    its owner and target date current; it can never move a risk through its
    status workflow, accept it or close it — those stay with people, the
    same posture as the decisions bridge's drafts-only rule. Every risk it
    files carries ``source_type="extension"`` and a ``source_ref`` prefixed
    with the extension key, which is what ``find_by_source_ref`` looks up
    so a rule that fires again finds the risk it already raised."""

    async def get(self, risk_id: str) -> ExtRisk | None: ...

    async def list_for_card(self, card_id: str) -> list[ExtRisk]: ...

    async def find_by_source_ref(self, source_ref: str) -> ExtRisk | None: ...

    async def create(
        self,
        *,
        title: str,
        description: str = "",
        category: str = "operational",
        probability: str = "medium",
        impact: str = "medium",
        owner_id: str | None = None,
        target_resolution_date: str | None = None,
        card_ids: Sequence[str] = (),
        source_ref: str | None = None,
    ) -> ExtRisk: ...

    async def update(
        self,
        risk_id: str,
        *,
        title: str | None = None,
        description: str | None = None,
        owner_id: str | None = None,
        clear_owner: bool = False,
        target_resolution_date: str | None = None,
        clear_target_resolution_date: bool = False,
        add_card_ids: Sequence[str] = (),
    ) -> ExtRisk: ...


@dataclass(frozen=True)
class ExtSurvey:
    """Read model for a survey (SDK 1.14). ``card_count`` is the number of
    cards the survey named, ``targeted_card_count`` how many of them had
    someone to ask, ``user_count`` the distinct people asked,
    ``response_count`` the (card, person) requests it created and
    ``completed_count`` how many were answered."""

    id: str
    name: str
    status: str
    target_type: str
    card_count: int
    targeted_card_count: int
    user_count: int
    response_count: int
    completed_count: int
    sent_at: str | None
    closed_at: str | None


@dataclass(frozen=True)
class ExtSurveyPreview:
    """Who a survey would reach (SDK 1.14): ``cards_matched`` is every card
    passed in, ``cards_with_targets`` those holding at least one person in
    the chosen roles, ``users`` the distinct people, ``requests`` the (card,
    person) pairs a send would create. ``targets`` lists the per-card user
    ids so a caller can show who is asked about what."""

    cards_matched: int
    cards_with_targets: int
    users: int
    requests: int
    targets: tuple[dict[str, Any], ...] = ()


@dataclass(frozen=True)
class ExtSurveyResponse:
    """One (card, person) request of a survey (SDK 1.16). ``requested_at`` is
    when the request was created — the survey's send, for a survey sent once —
    as an ISO timestamp, so a caller can tell how long it has been waiting."""

    survey_id: str
    card_id: str
    user_id: str
    status: str
    requested_at: str


class SurveysBridge(Protocol):
    """Send data-maintenance surveys (SDK 1.14), grant-gated per call:
    ``core.surveys.read`` for ``get`` / ``preview`` / ``list_surveys`` /
    ``pending_responses`` (SDK 1.16), ``core.surveys.write``
    for ``send`` (write implies read). ``send`` creates the survey AND
    activates it in one audited step: one response per (card, stakeholder in
    ``roles``), one notification per person, the cards' History tabs record
    it, and a rollback of the batch closes the survey. The extension names
    the cards explicitly (at most 500, all active and of ``target_type``) and
    the fields by key — labels, sections and options come from the card
    type's metamodel, exactly as the survey builder fills them in. An
    extension can never close a survey or apply its answers: those stay in
    Admin → Surveys, with people."""

    async def get(self, survey_id: str) -> ExtSurvey | None: ...

    async def list_surveys(
        self, *, status: str = "active", target_type: str | None = None, limit: int = 200
    ) -> tuple[ExtSurvey, ...]: ...

    async def pending_responses(
        self, survey_id: str, *, card_ids: Sequence[str] | None = None, limit: int = 5000
    ) -> tuple[ExtSurveyResponse, ...]: ...

    async def preview(
        self, *, target_type: str, card_ids: Sequence[str], roles: Sequence[str]
    ) -> ExtSurveyPreview: ...

    async def send(
        self,
        *,
        name: str,
        target_type: str,
        card_ids: Sequence[str],
        roles: Sequence[str],
        fields: Sequence[dict[str, Any]],
        message: str = "",
        description: str = "",
    ) -> ExtSurvey: ...


class NotifyBridge(Protocol):
    """Send an in-app notification to named people (SDK 1.9), grant
    ``core.notifications.send``. The message lands as the generic
    ``extension_notice`` type, so each recipient's own preference matrix
    decides where it reaches them — bell, email, or an extension channel —
    and can switch it off; the extension never chooses a channel. ``link``
    must be an in-app relative path (the same rule as a todo's link). At most
    50 recipients per call; inactive users are skipped silently. Returns the
    number of recipients the notification was created for.

    Since SDK 1.11: ``type`` names one of the notification types this
    extension declares under ``notifications.types`` in its manifest (each a
    row of its own in the recipient's preferences; any other value is
    refused), and ``detail=True`` asks the bell to open the notification's
    details in the app — full text plus the extension's ``notification.detail``
    slot — instead of following ``link``, which is then offered as a button
    only to people who may open it. ``data`` is bounded to 16 KiB and the keys
    ``ext`` / ``open`` are core's."""

    async def send(
        self,
        user_ids: Sequence[str],
        *,
        title: str,
        message: str = "",
        link: str | None = None,
        card_id: str | None = None,
        data: dict[str, Any] | None = None,
        type: str | None = None,  # noqa: A002
        detail: bool = False,
    ) -> int: ...


class DataBridge(Protocol):
    """Typed access to core cards, relations, and the metamodel (SDK 1.5).

    Reads require the ``core.cards.read`` or ``core.cards.write`` grant;
    writes require ``core.cards.write``. Both are re-evaluated per call, so
    disabling the extension or a license lapse revokes access immediately.

    Reads exclude hidden-type cards always and archived cards unless asked
    for. Writes run through the same core service the REST routes use —
    validation, data-quality recompute, calculated fields, approval-breaking
    and event emission behave identically whether a human or an extension
    performed the write — and are guarded in depth: every write lands in an
    ``ext:{key}`` mutation batch (visible in the admin audit log, revertible
    via rollback), batches are size-capped and rate-limited, the operator
    kill switch ``EXTENSION_WRITES_ENABLED=false`` pauses all extension
    writes without a restart, and ``dry_run=True`` validates then rolls back
    without emitting events. ``update_card`` MERGES the ``attributes`` patch
    onto the stored dict (REST's PATCH replaces it wholesale) — an
    enrichment write must never wipe keys it does not carry; a key set to
    ``None`` is removed. There is no hard delete and no relation delete.
    """

    # -- reads --------------------------------------------------------------

    async def get_card(self, card_id: str) -> ExtCard | None: ...

    async def search_cards(
        self,
        *,
        type: str | None = None,  # noqa: A002 - mirrors GET /cards
        subtype: str | None = None,
        search: str | None = None,
        parent_id: str | None = None,
        include_archived: bool = False,
        page: int = 1,
        page_size: int = 50,
    ) -> ExtCardPage: ...

    async def get_relations(
        self, card_id: str, *, include_inactive: bool = False
    ) -> list[ExtRelation]:
        """Relations touching ``card_id``; only those in effect today unless
        ``include_inactive`` (SDK 1.20)."""
        ...

    async def get_cards(
        self, ids: Sequence[str], *, include_archived: bool = False
    ) -> list[ExtCard]: ...

    async def get_relations_for(
        self, card_ids: Sequence[str], *, include_inactive: bool = False
    ) -> list[ExtRelation]:
        """Relations touching any of ``card_ids``; only those in effect today
        unless ``include_inactive`` (SDK 1.20)."""
        ...

    async def get_stakeholders_for(self, card_ids: Sequence[str]) -> list[ExtStakeholder]: ...

    async def get_eol_status(self, card_ids: Sequence[str]) -> dict[str, ExtEolStatus]:
        """Resolved end-of-life status per card (SDK 1.10), keyed by card id.
        A card with neither an endoflife.date link nor a manual End of Life
        date is ABSENT from the map — "no entry" cannot be misread as a
        status. Same id cap and exclusions as ``get_cards``."""
        ...

    async def get_tag_groups(self) -> list[dict]:
        """Every tag group with its tags (SDK 1.9) — ``{id, name, mode,
        mandatory, restrict_to_types, tags: [{id, name, color}]}``."""
        ...

    async def get_card_tags(self, card_id: str) -> list[str]:
        """Tag ids on a card (SDK 1.9); ``[]`` for an unknown card."""
        ...

    async def get_card_types(self) -> list[dict]: ...

    async def get_relation_types(self) -> list[dict]: ...

    # -- writes -------------------------------------------------------------

    def batch(self, label: str) -> AbstractAsyncContextManager[ExtBatch]:
        """Group several writes into ONE audited mutation batch. Without it
        each write opens its own single-op batch. Yields the batch handle
        (SDK 1.8) — ``async with ctx.data.batch(label) as b: ... b.id``."""
        ...

    async def create_card(
        self,
        *,
        type: str,  # noqa: A002 - mirrors POST /cards
        name: str,
        subtype: str | None = None,
        description: str | None = None,
        parent_id: str | None = None,
        lifecycle: dict[str, Any] | None = None,
        attributes: dict[str, Any] | None = None,
        alias: str | None = None,
        dry_run: bool = False,
    ) -> ExtCard: ...

    async def update_card(
        self,
        card_id: str,
        patch: dict[str, Any],
        *,
        dry_run: bool = False,
    ) -> ExtCard: ...

    async def archive_card(self, card_id: str, *, cascade_children: bool = False) -> None: ...

    async def restore_card(self, card_id: str) -> None:
        """Restore an archived card to ACTIVE (SDK 1.23). Only the card itself;
        a missing or non-archived card raises ``ExtensionDataError``."""
        ...

    async def delete_relation(self, relation_id: str) -> None:
        """Delete one relation by id (SDK 1.23); a rollback of the batch
        recreates it. An unknown id raises ``ExtensionDataError``."""
        ...

    async def upsert_relation(
        self,
        *,
        type: str,  # noqa: A002 - mirrors POST /relations
        source_id: str,
        target_id: str,
        attributes: dict[str, Any] | None = None,
        description: str | None = None,
        dry_run: bool = False,
        lifecycle: dict[str, str] | None = None,
    ) -> ExtRelation: ...

    async def set_card_tags(
        self,
        card_id: str,
        tag_ids: Sequence[str],
        *,
        mode: str = "replace",
        dry_run: bool = False,
    ) -> list[str]:
        """Make the card's tags equal to (``replace``), include (``add``) or
        exclude (``remove``) ``tag_ids`` (SDK 1.9, grant ``core.cards.write``).
        Single-choice groups and type-restricted groups are enforced; an
        unchanged set writes nothing. Returns the resulting tag ids."""
        ...

    async def assign_stakeholder(
        self, card_id: str, user_id: str, role: str, *, dry_run: bool = False
    ) -> ExtStakeholder:
        """Give ``user_id`` the stakeholder ``role`` on a card (SDK 1.9,
        grant ``core.stakeholders.write`` — its own grant because a role
        confers permissions on the card). The role must be one the card's
        type defines. Idempotent: an existing assignment is returned as-is."""
        ...

    async def remove_stakeholder(self, card_id: str, user_id: str, role: str) -> bool:
        """Remove one assignment (SDK 1.9). ``False`` when there was none."""
        ...

    async def maintain_lifecycle(
        self, card_id: str, values: dict[str, str | None], *, dry_run: bool = False
    ) -> ExtCard:
        """Set and claim lifecycle phases of a card (SDK 1.22, grants
        ``core.cards.maintain_lifecycle`` and ``core.cards.write``).

        ``values`` maps phases (``plan`` / ``phaseIn`` / ``active`` /
        ``phaseOut`` / ``endOfLife``) to a ``YYYY-MM-DD`` date or ``None``
        (remove the phase). Those phases become the card's maintained set:
        while the extension is enabled and licensed nobody else may change
        them. A hand-typed date of another phase that would break the
        chronological order against a maintained one is clamped to it.
        Refused when another extension holds an effective claim on the card;
        a call that changes nothing writes nothing."""
        ...

    async def release_lifecycle(self, card_id: str, *, dry_run: bool = False) -> ExtCard:
        """Drop this extension's own lifecycle claim on a card (SDK 1.22); the
        dates stay. A no-op when the card carries no claim of its own."""
        ...


@dataclass
class ExtensionContext:
    """Runtime services handed to extension jobs and ``on_startup``.

    SDK 1.2 additions (all defaulted, so 1.1-era direct constructions keep
    working): ``todos`` — the core-data bridge (grant-checked per call);
    ``get_secret`` / ``set_secret`` — encrypted credential storage (``str``
    only; a ``SECRET_KEY`` rotation makes ``get_secret`` return ``""``,
    which means "re-prompt the operator"). SDK 1.3 adds ``users`` — the
    read-only user-directory bridge (grant ``core.users.read``). SDK 1.4
    adds ``get_settings`` / ``set_settings`` — batch variants that cost one
    database transaction for N keys (``set_settings`` refuses ``secret.``
    names; use ``set_secret``). SDK 1.5 adds ``data`` — the inventory
    bridge to cards, relations, and the metamodel (grants
    ``core.cards.read`` / ``core.cards.write``). SDK 1.8 adds ``decisions``
    — the decision-record bridge (grants ``core.adr.read`` /
    ``core.adr.write``; drafts only). SDK 1.9 adds ``risks`` — the
    risk-register bridge (grants ``core.risks.read`` / ``core.risks.write``;
    no status transitions) — and ``notify`` — in-app notifications to named
    people (grant ``core.notifications.send``); the data bridge gains tag
    and stakeholder writes. SDK 1.13 adds ``batch`` — ``async with
    ctx.batch("nightly sync"):`` groups every bridge write made inside into
    one audited mutation batch (one Audit Log row, one Rollback), open to
    any extension holding a write grant; a scope that wrote nothing leaves
    no row. SDK 1.14 adds ``surveys`` — send a data-maintenance survey to
    the stakeholders of a set of cards (grants ``core.surveys.read`` /
    ``core.surveys.write``; send only). SDK 1.19 adds ``on_behalf_of`` —
    ``with ctx.on_behalf_of(user):`` records the bridge writes made inside as
    made for that signed-in person (no grant; see the 1.19 note above).
    """

    key: str
    session_factory: Callable[[], AsyncSession]
    logger: logging.Logger
    get_setting: Callable[[str], Awaitable[Any]]
    set_setting: Callable[[str, Any], Awaitable[None]]
    settings_namespace: str = ""
    todos: TodosBridge | None = None
    get_secret: Callable[[str], Awaitable[str | None]] | None = None
    set_secret: Callable[[str, str], Awaitable[None]] | None = None
    users: UsersBridge | None = None
    get_settings: Callable[[Sequence[str]], Awaitable[dict[str, Any]]] | None = None
    set_settings: Callable[[dict[str, Any]], Awaitable[None]] | None = None
    data: DataBridge | None = None
    decisions: DecisionsBridge | None = None
    risks: RisksBridge | None = None
    notify: NotifyBridge | None = None
    batch: Callable[[str], AbstractAsyncContextManager[ExtBatch]] | None = None
    surveys: SurveysBridge | None = None
    on_behalf_of: Callable[[Any], AbstractContextManager[None]] | None = None

    def __post_init__(self) -> None:
        if not self.settings_namespace:
            self.settings_namespace = f"ext.{self.key}."


@dataclass(frozen=True)
class EventSubscription:
    """A declarative subscription to core events (SDK 1.2).

    ``prefix`` matches event types by prefix (``"todo."`` matches
    ``todo.created``, ``todo.completed``, …) and must be covered by a
    ``core.events.*`` grant in the extension's manifest or the subscription
    is skipped at registration with a warning. ``handler`` receives the
    extension's :class:`ExtensionContext` and the raw event message
    (``{"event", "data", "card_id", "user_id", "batch_id", "timestamp"}`` —
    ``user_id`` since SDK 1.9, ``None`` when no person caused it); it runs
    with a 30s timeout and a crash is logged, never fatal. ``include_self``
    controls whether events caused by this extension's own bridge writes
    (``data["ext"] == key``) are delivered — the default ``False`` breaks
    the write→event→handler→write sync loop by construction.
    """

    prefix: str
    handler: Callable[["ExtensionContext", dict[str, Any]], Awaitable[None]]
    include_self: bool = False


@dataclass(frozen=True)
class NotificationDelivery:
    """One notification handed to a delivery channel (SDK 1.6).

    Wire-shaped — string ids, an ISO-8601 ``created_at``, a plain ``data``
    dict — so it can be serialized and queued as-is.

    ``notification_id`` is ``None`` when the recipient has the in-app
    channel switched off for this type: there is no bell row behind the
    delivery, only this payload. ``link`` is the app-relative path as
    stored; ``url`` is the same path resolved against the instance's base
    URL, which is what core's own notification emails link to.

    The recipient's email address is deliberately absent. A channel that
    needs it declares ``core.users.read`` and resolves it through
    ``ctx.users``, so an extension that only needs to fan out to its own
    transport never sees the directory.
    """

    notification_id: str | None
    user_id: str
    type: str  # noqa: A003 - mirrors notifications.type
    title: str
    message: str
    link: str | None
    url: str | None
    data: dict[str, Any]
    created_at: str


@dataclass(frozen=True)
class NotificationChannel:
    """A third delivery channel for core notifications (SDK 1.6).

    ``key`` must be the extension's own key or ``"{key}.something"`` — it
    becomes a per-user preference key and a column id in the notification
    preferences dialog, so the namespace is enforced at registration the
    same way ``ext.{key}.*`` permissions and ``ext_{key}_*`` tables are.

    Delivery requires the ``core.notifications.channel`` grant and is
    re-checked live, so disabling the extension or a license lapse pauses
    the channel at once — no restart, and no stored opt-in is lost.

    ``deliver`` MUST return fast. It runs on a shared per-channel worker
    behind a bounded drop-oldest queue with a 30s timeout, and core calls
    it with the emitting request's transaction still open. Persist the
    payload to your own ``ext_{key}_*`` outbox and do the outbound call
    from an ``ExtensionJob``; that also gives you retries and back-off,
    which an inline call cannot have.

    Channels are ALWAYS opt-in: a user receives nothing here until they
    switch this channel on for a notification type. Types core marks
    in-app-only (an upgrade announcement that fans out to every account)
    are never delivered to a channel, whatever a preference row says.
    """

    key: str
    deliver: Callable[["ExtensionContext", NotificationDelivery], Awaitable[None]]


class SupportsNotificationChannels(Protocol):
    """Typing helper for extensions that implement the OPTIONAL
    ``get_notification_channels`` hook. Deliberately not
    ``runtime_checkable`` and deliberately not part of
    :class:`TurboExtension` — the loader discovers the hook via
    ``getattr``, so extensions without it keep loading."""

    def get_notification_channels(self) -> list[NotificationChannel]: ...


AGENT_TOOL_KINDS = ("read", "write", "destructive")


@dataclass(frozen=True)
class AgentTool:
    """One operation an extension offers to AI assistants (SDK 1.18).

    It names a route on the extension's own router — ``path`` relative to it,
    exactly as declared there (``"/scenarios/{scenario_id}"``) — and is offered
    through the core MCP server only while the extension is enabled, licensed
    and declares the ``core.agent.tools`` grant, and only to people holding
    ``permission``. The MCP server calls the route with the person's own
    token: this row describes an operation, it confers no authority.

    - ``name``: ``^[a-z][a-z0-9_]{0,62}$``, unique within the extension.
    - ``method``: the HTTP method of the route (``GET``, ``POST``, …).
    - ``permission``: an ``ext.{key}.*`` key (never ``ext.{key}.admin``) or a
      core permission key — the one the route itself checks.
    - ``kind``: ``read`` (GET or POST, changes nothing), ``write`` or
      ``destructive`` (removes or overwrites; refused by the MCP server unless
      the operator opts in).
    - ``input_schema``: a JSON-schema object for the arguments. Derived from
      the route's pydantic body model when omitted; required when the route
      takes a bare ``dict`` body.
    - ``path_params``: must equal the route's path parameters.
    - ``query_params``: arguments sent in the query string (everything else
      goes in the JSON body; on a GET or DELETE everything is a query
      parameter, so such a route takes no body).
    - ``supports_dry_run``: the route accepts ``dry_run: true`` in its body and
      then validates without storing anything — the MCP preview forwards it.

    Configuration routes (settings, credentials, connection tests, demo data)
    and file downloads are never accepted.
    """

    name: str
    title: str
    description: str
    method: str
    path: str
    permission: str
    kind: str
    input_schema: dict[str, Any] | None = None
    path_params: tuple[str, ...] = ()
    query_params: tuple[str, ...] = ()
    supports_dry_run: bool = False


class SupportsAgentTools(Protocol):
    """Typing helper for extensions that implement the OPTIONAL
    ``get_agent_tools`` hook (SDK 1.18). Deliberately not
    ``runtime_checkable`` and deliberately not part of
    :class:`TurboExtension` — the loader discovers the hook via ``getattr``,
    so extensions without it keep loading."""

    def get_agent_tools(self) -> list[AgentTool]: ...


class SupportsEventHandlers(Protocol):
    """Typing helper for extensions that implement the OPTIONAL
    ``get_event_handlers`` hook. Deliberately not ``runtime_checkable`` and
    deliberately not part of :class:`TurboExtension` — the loader discovers
    the hook via ``getattr``, so extensions without it keep loading."""

    def get_event_handlers(self) -> list[EventSubscription]: ...


@runtime_checkable
class TurboExtension(Protocol):
    """The backend extension contract (all hooks optional in effect —
    return ``None`` / empty collections for surfaces you don't use)."""

    key: str
    sdk_version: str

    def get_router(self) -> APIRouter | None:
        """Router mounted under ``/api/v1/ext/{key}/``, request-gated by
        ``require_extension(key)``."""
        ...

    def get_permissions(self) -> dict[str, str]:
        """``{"ext.{key}.something": "description"}`` — merged into the
        app permission registry under the Extensions group."""
        ...

    def get_migrations(self) -> list[ExtensionMigration]:
        """Sequential schema migrations for ``ext_{key}_*`` tables."""
        ...

    def get_jobs(self) -> list[ExtensionJob]:
        """Periodic background jobs."""
        ...

    async def on_startup(self, ctx: ExtensionContext) -> None:
        """One-shot hook after migrations, before jobs start."""
        ...


def sdk_compatible(declared: str) -> bool:
    """An extension built for SDK ``declared`` loads iff majors match."""
    try:
        ext_major = int(str(declared).split(".", 1)[0])
        core_major = int(SDK_VERSION.split(".", 1)[0])
    except ValueError:
        return False
    return ext_major == core_major


def sdk_minor_newer(declared: str) -> bool:
    """True when ``declared`` is the same major but a NEWER minor than this
    core's SDK — the extension may reference surfaces this core doesn't have
    yet. The loader logs a warning (it still loads; new surfaces are additive
    and fail with clear AttributeErrors, not silently)."""
    try:
        parts = str(declared).split(".")
        ext_major, ext_minor = int(parts[0]), int(parts[1])
        core_parts = SDK_VERSION.split(".")
        core_major, core_minor = int(core_parts[0]), int(core_parts[1])
    except (ValueError, IndexError):
        return False
    return ext_major == core_major and ext_minor > core_minor
