"""The SDK inventory data bridge — extensions' sanctioned path to core cards,
relations, and the metamodel (SDK 1.5).

Design invariants (mirroring ``todos_bridge``):

* **Grant-gated per call.** Every method re-evaluates
  ``extension_registry.grants_for(key)`` — access revokes the moment the
  extension is disabled, removed, pending restart, or its license
  entitlement stops being usable. Reads need ``core.cards.read`` (or
  ``core.cards.write``, which implies it).
* **Short sessions.** Each call opens its own ``async_session`` and closes
  it before returning — the bridge never hands an extension a session and
  never holds one across non-DB work.
* **Wire-shaped payloads, never ORM rows.** Results are frozen dataclasses
  (:class:`~app.services.extensions.sdk.ExtCard`,
  :class:`~app.services.extensions.sdk.ExtRelation`) or plain dicts with
  string ids and ISO timestamps, safe to serialize as-is and impossible to
  lazy-load from.
* **Read posture is system-level.** The bridge is not a user: RBAC row
  shaping (cost redaction, stakeholder scoping) does not apply. What gates
  it instead is the operator-visible manifest grant. Archived cards and
  hidden-type cards are excluded by default, matching what the UI treats
  as the live inventory.
* **Writes are guarded in depth.** Every write delegates to the shared
  ``card_write_service`` (identical validation and side effects to the
  REST routes), runs in its own short session with origin ``"ext"`` and an
  ``ext:{key}`` mutation batch (grouped under ``batch(label)`` when the
  caller opens one), is size-capped per batch and rate-capped per
  extension, honours the instance-wide ``EXTENSION_WRITES_ENABLED`` kill
  switch, and supports ``dry_run`` (validate, then discard — no commit, no
  events). ``update_card`` MERGES the attributes patch so an enrichment
  write never wipes keys it does not carry; there is no hard delete and no
  relation delete.
"""

from __future__ import annotations

import logging
import time
import uuid
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator, Sequence
from contextlib import AbstractAsyncContextManager, asynccontextmanager, contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, TypeVar

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.config import settings
from app.database import async_session
from app.models.card import Card
from app.models.card_type import CardType
from app.models.mutation_batch import MutationBatch
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder import Stakeholder
from app.models.tag import Tag, TagGroup
from app.models.user import User
from app.services import (
    card_lifecycle,
    card_write_service,
    mutation_batch_service,
    stakeholder_service,
    tag_service,
)
from app.services.card_flags import eol_type_keys
from app.services.card_search import card_search_filter, card_search_rank
from app.services.card_write_service import WriteActor
from app.services.eol_custom_service import load_custom_cycles
from app.services.eol_service import resolve_eol_statuses
from app.services.event_bus import request_batch_id, request_origin
from app.services.extensions import lifecycle_gate
from app.services.extensions.registry import extension_registry
from app.services.extensions.sdk import (
    ExtBatch,
    ExtCard,
    ExtCardPage,
    ExtensionDataError,
    ExtensionPermissionError,
    ExtEolStatus,
    ExtRelation,
    ExtStakeholder,
)
from app.services.lifecycle import (
    lifecycle_in_effect_sql,
    normalize_relation_lifecycle,
    parse_lifecycle_date,
)

READ_GRANTS = frozenset({"core.cards.read", "core.cards.write"})
WRITE_GRANT = "core.cards.write"
# SDK 1.9 — its own grant because a stakeholder role confers permissions on
# the card: an extension that may enrich attributes should not thereby be
# able to hand someone `card.edit` on every card it touches.
STAKEHOLDER_WRITE_GRANT = "core.stakeholders.write"

MAX_PAGE_SIZE = 500
# Ids one batch read may carry (SDK 1.8) — the same figure as a search page
# and as MAX_CARD_IDS_PER_QUERY on GET /relations?card_ids=.
MAX_IDS_PER_CALL = MAX_PAGE_SIZE

# Card fields an extension update may touch. Everything else — reference,
# external_id (import identity), status / approval_status (workflow-owned),
# audit columns — is refused with an explicit error rather than ignored.
UPDATABLE_CARD_FIELDS = frozenset(
    {
        "name",
        "description",
        "subtype",
        "parent_id",
        "parent_label",
        "lifecycle",
        "attributes",
        "alias",
    }
)

logger = logging.getLogger(__name__)

_T = TypeVar("_T")


@dataclass
class _ActiveBatch:
    """Task-local state for an explicit ``batch(label)`` scope."""

    id: uuid.UUID
    label: str
    writes: int = 0


# ContextVar (not instance state): jobs, event handlers, and route tasks may
# share one memoized bridge instance concurrently — the active batch must be
# scoped to the task that opened it.
_active_batch: ContextVar[_ActiveBatch | None] = ContextVar("ext_active_batch", default=None)

# Sliding one-minute window of batch openings per extension key (implicit
# single-write batches included). In-process by design — the deployment is a
# single uvicorn worker.
_batch_times: dict[str, deque[float]] = {}
_RATE_WINDOW_SECONDS = 60.0


def reset_rate_limiter() -> None:
    """Test helper — drop the sliding-window state."""
    _batch_times.clear()


def active_batch_id() -> uuid.UUID | None:
    """The ``ctx.data.batch(label)`` scope the current task is inside, if
    any. SDK 1.9: the other write bridges (todos, decisions, risks) join it
    instead of opening a batch of their own, so one rule run — a card
    update, a risk, a todo — is ONE row in the Audit Log with one Rollback."""
    active = _active_batch.get()
    return active.id if active is not None else None


@dataclass(frozen=True)
class ActingPerson:
    """The signed-in person an ``on_behalf_of`` scope names (SDK 1.19).

    A snapshot of two columns, not the ORM row: the bridges write in sessions
    of their own, and a row from the request's session must never be
    lazy-loaded from one of them.
    """

    id: uuid.UUID
    display_name: str


# Task-local like the batch scope: a route serving one person and a job
# running for nobody may share the one memoized context concurrently.
_acting_person: ContextVar[ActingPerson | None] = ContextVar("ext_acting_person", default=None)


def acting_person() -> ActingPerson | None:
    """The person the current task's bridge writes are made for, if any."""
    return _acting_person.get()


def acting_person_id() -> uuid.UUID | None:
    """:func:`acting_person`'s id — what a bridge passes where it passed
    ``actor_id=None`` / ``created_by=None`` before SDK 1.19."""
    person = _acting_person.get()
    return person.id if person is not None else None


@contextmanager
def on_behalf_of(user: Any) -> Iterator[None]:
    """``ctx.on_behalf_of(user)`` (SDK 1.19): record the bridge writes made
    inside as made for this signed-in person.

    ``user`` is the object an extension route's ``get_current_user``
    dependency returned — an active core user. Anything else (an id string, a
    dict, a deactivated user, ``None``) is refused with
    :class:`ExtensionDataError` before anything is set.

    Inside the scope a card, relation, tag or stakeholder write, a risk, a
    decision draft and a survey name the person as their author: the card's
    History tab shows their name, ``updated_by`` / ``created_by`` is theirs.
    The extension stays on the record too — events keep ``data["ext"]``,
    origin ``"ext"`` and the ``ext:{key}`` mutation batch — so the
    extension's own event handlers still filter its writes out. Not covered:
    todos (a person-created todo would count as theirs to edit and lose its
    extension origin), notifications (no actor by design) and the audit
    batch itself (it keeps no actor; the events inside it name the person).

    Synchronous on purpose — ``with ctx.on_behalf_of(user): await ...`` —
    and backed by a ``ContextVar``: an inner scope replaces the outer one
    until it exits, the outer person is back afterwards, and the value is
    reset on exit even when the body raises. A task spawned inside the scope
    inherits it (``asyncio`` copies the context at task creation). Needs no
    manifest grant: it opens no data domain, it only names who asked.
    """
    token = _acting_person.set(_validated_person(user))
    try:
        yield
    finally:
        _acting_person.reset(token)


def _validated_person(user: Any) -> ActingPerson:
    if not isinstance(user, User):
        raise ExtensionDataError(
            "on_behalf_of() takes the signed-in user an extension route received from "
            f"get_current_user, not {type(user).__name__}"
        )
    if not user.is_active:
        raise ExtensionDataError(f"User {user.id} is deactivated; no write can be made for them")
    return ActingPerson(id=user.id, display_name=user.display_name)


def count_write_in_active_batch() -> None:
    """Charge one write against the open batch's per-batch cap."""
    active = _active_batch.get()
    if active is None:
        return
    active.writes += 1
    if active.writes > settings.EXTENSION_MAX_WRITES_PER_BATCH:
        raise ExtensionDataError(
            f"Batch {active.label!r} exceeded the per-batch write cap "
            f"({settings.EXTENSION_MAX_WRITES_PER_BATCH})"
        )


def http_detail_text(detail: object) -> str:
    """The human sentence of an ``HTTPException`` detail.

    Core's structured refusals (``{"error", "message", ...}`` — a locked
    extension field, a required field emptied, a sibling-name clash) carry
    their text in ``message``; ``str()`` of the dict would hand the extension a
    Python repr instead.
    """
    if isinstance(detail, dict) and detail.get("message"):
        return str(detail["message"])
    return str(detail)


def _parse_uuid(value: str, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    # A non-str reaches ``str.replace`` inside ``uuid.UUID``: AttributeError.
    except (AttributeError, TypeError, ValueError) as e:
        raise ExtensionDataError(f"Invalid {what}: {value!r}") from e


def _parse_id_list(values: Sequence[str], what: str) -> list[uuid.UUID]:
    """Dedupe (first occurrence wins), refuse malformed ids and over-long
    lists. Unlike the single-id reads, which answer ``None`` / ``[]`` for a
    malformed id, a batch call REFUSES: a silently dropped entry would be
    indistinguishable from "not found" in the result."""
    values = list(values)
    if len(values) > MAX_IDS_PER_CALL:
        raise ExtensionDataError(
            f"{what} accepts at most {MAX_IDS_PER_CALL} ids per call (got {len(values)}); "
            "split the set into smaller batches"
        )
    seen: set[uuid.UUID] = set()
    out: list[uuid.UUID] = []
    for raw in values:
        parsed = _parse_uuid(raw, "card id")
        if parsed not in seen:
            seen.add(parsed)
            out.append(parsed)
    return out


@dataclass(frozen=True)
class _EolCardSnapshot:
    """What ``resolve_eol_statuses`` reads off a card — copied out of the
    session so the outbound fetch runs with no connection checked out."""

    id: uuid.UUID
    attributes: dict
    lifecycle: dict


def _to_ext_card(card: Card) -> ExtCard:
    return ExtCard(
        id=str(card.id),
        type=card.type,
        subtype=card.subtype,
        name=card.name,
        description=card.description,
        parent_id=str(card.parent_id) if card.parent_id else None,
        parent_label=card.parent_label,
        status=card.status,
        approval_status=card.approval_status,
        reference=card.reference,
        alias=card.alias,
        lifecycle=dict(card.lifecycle or {}),
        attributes=dict(card.attributes or {}),
        data_quality=card.data_quality,
        created_at=card.created_at.isoformat() if card.created_at else None,
        updated_at=card.updated_at.isoformat() if card.updated_at else None,
        lifecycle_maintained=(
            dict(card.lifecycle_maintained) if card.lifecycle_maintained else None
        ),
    )


def normalise_maintained_values(values: object) -> dict[str, str | None]:
    """Validate ``maintain_lifecycle``'s ``values`` (SDK 1.22).

    A non-empty dict whose keys are lifecycle phases; each value ``None`` or
    ``""`` (remove the phase) or a string ``parse_lifecycle_date`` reads,
    returned as zero-padded ``YYYY-MM-DD`` — the relation-lifecycle date rule.
    Raises ``ExtensionDataError`` naming the offending key.
    """
    if not isinstance(values, dict) or not values:
        raise ExtensionDataError(
            "values must be a non-empty object of phase → date (or None to remove it)"
        )
    out: dict[str, str | None] = {}
    for phase, raw in values.items():
        if phase not in lifecycle_gate.PHASES:
            raise ExtensionDataError(
                f"lifecycle: unknown phase {phase!r} "
                f"(expected one of {', '.join(lifecycle_gate.PHASES)})"
            )
        if raw is None or raw == "":
            out[phase] = None
            continue
        parsed = parse_lifecycle_date(raw) if isinstance(raw, str) else None
        if parsed is None:
            raise ExtensionDataError(f"lifecycle: {phase!r} is not a date (expected YYYY-MM-DD)")
        out[phase] = parsed.isoformat()
    return out


def maintain_updates(card: Card, key: str, values: dict[str, str | None]) -> dict[str, Any]:
    """The ``update_card`` payload ``maintain_lifecycle`` writes: the merged
    lifecycle and the claim, each only when it changes. Refuses when another
    extension holds an EFFECTIVE claim; an ineffective one is taken over."""
    lock = lifecycle_gate.effective_lock(card.lifecycle_maintained)
    if lock is not None and lock.ext != key:
        raise ExtensionDataError(
            f"The lifecycle of card {card.id} is maintained by the extension {lock.name}"
        )
    phases = lifecycle_gate.ordered_phases(values)
    stored = dict(card.lifecycle or {})
    merged = lifecycle_gate.merge_maintained(stored, values, phases)
    marker = {"ext": key, "phases": list(phases)}
    updates: dict[str, Any] = {}
    if merged != stored:
        updates["lifecycle"] = merged
    if card.lifecycle_maintained != marker:
        updates["lifecycle_maintained"] = marker
    return updates


def release_updates(card: Card, key: str) -> dict[str, Any]:
    """The ``update_card`` payload ``release_lifecycle`` writes: the claim
    cleared when it is ``key``'s own, else nothing."""
    marker = card.lifecycle_maintained
    if isinstance(marker, dict) and marker.get("ext") == key:
        return {"lifecycle_maintained": None}
    return {}


def _to_ext_relation(rel: Relation) -> ExtRelation:
    return ExtRelation(
        id=str(rel.id),
        type=rel.type,
        source_id=str(rel.source_id),
        target_id=str(rel.target_id),
        attributes=dict(rel.attributes or {}),
        description=rel.description,
        created_at=rel.created_at.isoformat() if rel.created_at else None,
        lifecycle=dict(rel.lifecycle or {}),
    )


def _to_ext_stakeholder(row: Stakeholder) -> ExtStakeholder:
    return ExtStakeholder(card_id=str(row.card_id), user_id=str(row.user_id), role=row.role)


def _card_type_to_dict(ct: CardType) -> dict:
    return {
        "key": ct.key,
        "label": ct.label,
        "category": ct.category,
        "icon": ct.icon,
        "color": ct.color,
        "has_hierarchy": ct.has_hierarchy,
        "built_in": ct.built_in,
        "is_hidden": ct.is_hidden,
        "subtypes": list(ct.subtypes or []),
        "fields_schema": list(ct.fields_schema or []),
    }


def _relation_type_to_dict(rt: RelationType) -> dict:
    return {
        "key": rt.key,
        "label": rt.label,
        "reverse_label": rt.reverse_label,
        "source_type_key": rt.source_type_key,
        "target_type_key": rt.target_type_key,
        "cardinality": rt.cardinality,
        "attributes_schema": list(rt.attributes_schema or []),
        "built_in": rt.built_in,
        "is_hidden": rt.is_hidden,
        "lifecycle_enabled": bool(rt.lifecycle_enabled),
    }


#: Grants any one of which lets an extension open a ``ctx.batch(label)`` scope
#: (SDK 1.13): a batch only groups writes, so an extension that can write
#: through at least one bridge may group them, and one that cannot write has
#: nothing to group.
CONTEXT_BATCH_GRANTS = frozenset(
    {
        "core.cards.write",
        "core.todos.write",
        "core.risks.write",
        "core.adr.write",
        "core.stakeholders.write",
        "core.surveys.write",
    }
)


def _count_batch_against_rate(key: str) -> None:
    """Sliding-window cap on batch openings (implicit ones included) so a
    looping extension cannot flood the audit log or the inventory."""
    now = time.monotonic()
    window = _batch_times.setdefault(key, deque())
    while window and now - window[0] > _RATE_WINDOW_SECONDS:
        window.popleft()
    if len(window) >= settings.EXTENSION_MAX_BATCHES_PER_MINUTE:
        raise ExtensionDataError(
            f"Extension {key} exceeded the write rate cap "
            f"({settings.EXTENSION_MAX_BATCHES_PER_MINUTE} batches/minute)"
        )
    window.append(now)


def _require_writes_enabled() -> None:
    if not settings.EXTENSION_WRITES_ENABLED:
        raise ExtensionPermissionError(
            "Extension writes are disabled on this instance (EXTENSION_WRITES_ENABLED=false)"
        )


@asynccontextmanager
async def open_batch(key: str, label: str) -> AsyncIterator[ExtBatch]:
    """The one batch scope every write bridge joins.

    Opens an ``ext:{key}`` mutation batch, sets it on the task-local
    contextvars so the cards, todos, risks, decisions and stakeholder writes
    made inside land in it, and on exit either commits it — with
    ``summary={"label", "writes"}`` — or, when nothing was written, deletes
    the row again. The delete is what keeps "sync ran, nothing changed" out
    of the Audit Log: no bridge write happened, so no event can carry the id
    and nothing can reference the row. It runs on the exception path too and
    is best-effort, so a cleanup failure is logged and never masks the
    extension's own error.

    Callers gate access themselves: ``ExtensionData.batch`` on the inventory
    write grant, :func:`open_context_batch` on any write grant.
    """
    if _active_batch.get() is not None:
        raise ExtensionDataError("Extension write batches cannot nest")
    _count_batch_against_rate(key)
    inbound_batch_id = request_batch_id.get()
    async with async_session() as db:
        via_batch_id = await _existing_batch_id(db, inbound_batch_id)
        batch = await mutation_batch_service.create_batch(
            db,
            tool_name=f"ext:{key}"[:100],
            actor=None,
            origin="ext",
            dry_run=False,
        )
        await db.commit()
        batch_id = batch.id
    state = _ActiveBatch(id=batch_id, label=label)
    active_token = _active_batch.set(state)
    origin_token = request_origin.set("ext")
    batch_token = request_batch_id.set(batch_id)
    try:
        yield ExtBatch(id=str(batch_id), label=label)
        if state.writes > 0:
            async with async_session() as db:
                row = await db.get(MutationBatch, batch_id)
                if row is not None:
                    await mutation_batch_service.commit_batch(
                        db, row, summary=batch_summary(label, state.writes, via_batch_id)
                    )
                    await db.commit()
    finally:
        request_batch_id.reset(batch_token)
        request_origin.reset(origin_token)
        _active_batch.reset(active_token)
        if state.writes == 0:
            await _drop_empty_batch(key, batch_id)


async def _existing_batch_id(db: AsyncSession, batch_id: uuid.UUID | None) -> str | None:
    """``batch_id`` as a string when it names a stored mutation batch, else None.

    The inbound id comes from the ``X-Turbo-EA-Batch`` header (an MCP call
    opened that batch and is calling an extension route inside it); it is
    only a parsed UUID, so it is recorded only once it is known to exist.
    """
    if batch_id is None:
        return None
    row = await db.get(MutationBatch, batch_id)
    return str(batch_id) if row is not None else None


def batch_summary(label: str, writes: int, via_batch_id: str | None) -> dict[str, Any]:
    """The committed ``ext:{key}`` batch's summary.

    ``via_batch_id`` names the batch of the request the extension was serving
    when it wrote — an MCP tool call into one of its routes (SDK 1.18) — so
    the extension's bridge writes stay traceable to that call in the Audit
    Log. Absent when the writes came from a job or an event handler.
    """
    summary: dict[str, Any] = {"label": label, "writes": writes}
    if via_batch_id is not None:
        summary["via_batch_id"] = via_batch_id
    return summary


async def single_op_summary(
    db: AsyncSession, inbound_batch_id: uuid.UUID | None, summary: dict[str, Any] | None
) -> dict[str, Any] | None:
    """The summary an implicit single-op ``ext:{key}`` batch commits with.

    Every write bridge opens one when no ``batch()`` scope is open. Like
    :func:`open_batch`, it names the batch of the request the extension was
    serving as ``via_batch_id`` — but only when ``inbound_batch_id`` (read
    before the bridge set its own batch on the contextvar) names a stored
    batch. Otherwise ``summary`` is returned untouched (``None`` keeps the
    batch's own summary).
    """
    via_batch_id = await _existing_batch_id(db, inbound_batch_id)
    if via_batch_id is None:
        return summary
    return {**(summary or {}), "via_batch_id": via_batch_id}


async def _drop_empty_batch(key: str, batch_id: uuid.UUID) -> None:
    try:
        async with async_session() as db:
            row = await db.get(MutationBatch, batch_id)
            if row is not None:
                await db.delete(row)
                await db.commit()
    except Exception:  # noqa: BLE001 - cleanup must never mask the caller's error
        logger.exception("Extension %s: could not drop empty batch %s", key, batch_id)


def open_context_batch(key: str, label: str) -> AbstractAsyncContextManager[ExtBatch]:
    """``ctx.batch(label)`` (SDK 1.13): :func:`open_batch` for an extension
    holding any write grant, so a connector whose writes all go through the
    todos bridge can still make one sync one Audit Log row. Gated per call,
    like every bridge, so disabling the extension or a lapsed licence closes
    it immediately."""
    grants = set(extension_registry.grants_for(key))
    if not (CONTEXT_BATCH_GRANTS & grants):
        raise ExtensionPermissionError(
            f"Extension {key} requires a write grant "
            "(and an enabled, licensed install) to open a batch"
        )
    _require_writes_enabled()
    return open_batch(key, label)


class ExtensionData:
    """Per-extension bridge instance attached to ``ExtensionContext.data``."""

    def __init__(self, key: str):
        self._key = key

    # -- gating ------------------------------------------------------------

    def _require(self, *, write: bool) -> None:
        grants = set(extension_registry.grants_for(self._key))
        if write:
            allowed = WRITE_GRANT in grants
        else:
            allowed = bool(READ_GRANTS & grants)
        if not allowed:
            needed = WRITE_GRANT if write else "core.cards.read"
            raise ExtensionPermissionError(
                f"Extension {self._key} requires the {needed} grant "
                "(and an enabled, licensed install) for this call"
            )

    def _require_grant(self, grant: str) -> None:
        if grant not in set(extension_registry.grants_for(self._key)):
            raise ExtensionPermissionError(
                f"Extension {self._key} requires the {grant} grant "
                "(and an enabled, licensed install) for this call"
            )

    # -- reads -------------------------------------------------------------

    async def get_card(self, card_id: str) -> ExtCard | None:
        self._require(write=False)
        try:
            cid = uuid.UUID(card_id)
        except ValueError:
            return None
        async with async_session() as db:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            return _to_ext_card(card) if card else None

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
    ) -> ExtCardPage:
        """List cards with ``GET /cards`` filter semantics.

        Hidden-type cards are always excluded; archived cards only when
        ``include_archived``. Ordered by search relevance (when searching)
        then name, with the id as a stable pagination tiebreaker.
        """
        self._require(write=False)
        page = max(1, int(page))
        page_size = max(1, min(int(page_size), MAX_PAGE_SIZE))

        q = select(Card)
        count_q = select(func.count(Card.id))
        hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
        q = q.where(Card.type.not_in(hidden_types_sq))
        count_q = count_q.where(Card.type.not_in(hidden_types_sq))

        if type:
            q = q.where(Card.type == type)
            count_q = count_q.where(Card.type == type)
        if subtype:
            q = q.where(Card.subtype == subtype)
            count_q = count_q.where(Card.subtype == subtype)
        if not include_archived:
            q = q.where(Card.status == "ACTIVE")
            count_q = count_q.where(Card.status == "ACTIVE")
        if search:
            match = card_search_filter(search)
            q = q.where(match)
            count_q = count_q.where(match)
        if parent_id:
            pid = _parse_uuid(parent_id, "parent_id")
            q = q.where(Card.parent_id == pid)
            count_q = count_q.where(Card.parent_id == pid)

        if search:
            q = q.order_by(card_search_rank(search).asc(), Card.name.asc(), Card.id.asc())
        else:
            q = q.order_by(Card.name.asc(), Card.id.asc())
        q = q.offset((page - 1) * page_size).limit(page_size)

        async with async_session() as db:
            total = (await db.execute(count_q)).scalar() or 0
            cards = (await db.execute(q)).scalars().all()
            return ExtCardPage(
                items=tuple(_to_ext_card(c) for c in cards),
                total=int(total),
                page=page,
                page_size=page_size,
            )

    async def get_relations(
        self, card_id: str, *, include_inactive: bool = False
    ) -> list[ExtRelation]:
        """Every relation touching ``card_id`` in either direction, excluding
        relations whose other endpoint is archived (matching ``GET
        /relations`` — those rows reappear on restore).

        Only relations in effect today unless ``include_inactive`` (SDK 1.20):
        a relation whose dates say it has not started or has ended is left
        out, by the one definition in ``services/lifecycle.py``."""
        self._require(write=False)
        try:
            cid = uuid.UUID(card_id)
        except ValueError:
            return []
        src = aliased(Card)
        tgt = aliased(Card)
        q = (
            select(Relation)
            .join(src, Relation.source_id == src.id)
            .join(tgt, Relation.target_id == tgt.id)
            .where(or_(Relation.source_id == cid, Relation.target_id == cid))
            .where(src.status != "ARCHIVED", tgt.status != "ARCHIVED")
            .order_by(Relation.type.asc(), Relation.id.asc())
        )
        if not include_inactive:
            q = q.where(lifecycle_in_effect_sql(Relation))
        async with async_session() as db:
            rels = (await db.execute(q)).scalars().all()
            return [_to_ext_relation(r) for r in rels]

    async def get_cards(
        self, ids: Sequence[str], *, include_archived: bool = False
    ) -> list[ExtCard]:
        """Many cards in one query (SDK 1.8), up to :data:`MAX_IDS_PER_CALL`.

        Hidden-type cards are always excluded and archived cards unless
        ``include_archived``, so the result is a SUBSET of the ids asked for
        — ordered by name then id (the ``search_cards`` order), never by
        input position; build ``{c.id: c}`` for lookups. Malformed ids and
        over-long lists are refused, not skipped.
        """
        self._require(write=False)
        id_list = _parse_id_list(ids, "get_cards")
        if not id_list:
            return []
        hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
        q = select(Card).where(Card.id.in_(id_list), Card.type.not_in(hidden_types_sq))
        if not include_archived:
            q = q.where(Card.status == "ACTIVE")
        q = q.order_by(Card.name.asc(), Card.id.asc())
        async with async_session() as db:
            cards = (await db.execute(q)).scalars().all()
            return [_to_ext_card(c) for c in cards]

    async def get_relations_for(
        self, card_ids: Sequence[str], *, include_inactive: bool = False
    ) -> list[ExtRelation]:
        """Every relation touching ANY of ``card_ids`` (SDK 1.8), each once —
        only those in effect today unless ``include_inactive`` (SDK 1.20), as
        ``get_relations``.

        Exactly the shape of ``GET /relations?card_ids=``: both endpoints
        joined, hidden-type and archived endpoints excluded on either side.
        (The 1.5 single-id ``get_relations`` filters archived endpoints but
        not hidden-type ones; that is left as it was.) Refuses malformed ids
        and lists over :data:`MAX_IDS_PER_CALL`.
        """
        self._require(write=False)
        id_list = _parse_id_list(card_ids, "get_relations_for")
        if not id_list:
            return []
        src = aliased(Card)
        tgt = aliased(Card)
        hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
        q = (
            select(Relation)
            .join(src, Relation.source_id == src.id)
            .join(tgt, Relation.target_id == tgt.id)
            .where(or_(Relation.source_id.in_(id_list), Relation.target_id.in_(id_list)))
            .where(src.type.not_in(hidden_types_sq), tgt.type.not_in(hidden_types_sq))
            .where(src.status != "ARCHIVED", tgt.status != "ARCHIVED")
            .order_by(Relation.type.asc(), Relation.id.asc())
        )
        if not include_inactive:
            q = q.where(lifecycle_in_effect_sql(Relation))
        async with async_session() as db:
            rels = (await db.execute(q)).scalars().all()
            return [_to_ext_relation(r) for r in rels]

    async def get_stakeholders_for(self, card_ids: Sequence[str]) -> list[ExtStakeholder]:
        """Stakeholder assignments on ANY of ``card_ids`` (SDK 1.8): the card,
        the user id and the raw role key — and nothing about the person.
        Rows on hidden-type or archived cards are excluded like the cards
        themselves. Names come from ``ctx.users`` (``core.users.read``)."""
        self._require(write=False)
        id_list = _parse_id_list(card_ids, "get_stakeholders_for")
        if not id_list:
            return []
        hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
        q = (
            select(Stakeholder)
            .join(Card, Stakeholder.card_id == Card.id)
            .where(Stakeholder.card_id.in_(id_list))
            .where(Card.type.not_in(hidden_types_sq), Card.status != "ARCHIVED")
            .order_by(Stakeholder.card_id.asc(), Stakeholder.created_at.asc(), Stakeholder.id.asc())
        )
        async with async_session() as db:
            rows = (await db.execute(q)).scalars().all()
            return [_to_ext_stakeholder(r) for r in rows]

    async def get_eol_status(self, card_ids: Sequence[str]) -> dict[str, ExtEolStatus]:
        """Resolved end-of-life status per card (SDK 1.10), keyed by card id.

        Exactly what ``GET /eol/card-status`` computes for the EOL report:
        the endoflife.date cycle when the card links a product (or the
        organisation's own cycle for a ``custom:`` product, ``source``
        ``"custom"``), else the manual ``lifecycle.endOfLife`` date. A card with neither is absent
        from the map. Hidden-type and archived cards are excluded like
        ``get_cards``; malformed ids and over-long lists are refused.

        The lookup is one short session; it is closed before the outbound
        endoflife.date call (30-minute per-product cache in core), so a slow
        upstream never pins a pool connection.
        """
        self._require(write=False)
        id_list = _parse_id_list(card_ids, "get_eol_status")
        if not id_list:
            return {}
        hidden_types_sq = select(CardType.key).where(CardType.is_hidden == True)  # noqa: E712
        q = (
            select(Card.id, Card.attributes, Card.lifecycle)
            .where(Card.id.in_(id_list), Card.type.not_in(hidden_types_sq))
            .where(Card.status == "ACTIVE")
        )
        async with async_session() as db:
            # Only types whose End of Life section is on take part, like
            # every other EOL surface (`card_flags.type_tracks_eol`).
            q = q.where(Card.type.in_(await eol_type_keys(db)))
            rows = (await db.execute(q)).all()
            # Custom EOL products are database rows: read them in this same
            # short session, before the outbound endoflife.date fetch.
            custom_cycles = await load_custom_cycles(
                db, {(r.attributes or {}).get("eol_product") for r in rows}
            )
        snapshots = [_EolCardSnapshot(r.id, r.attributes or {}, r.lifecycle or {}) for r in rows]
        resolved = await resolve_eol_statuses(snapshots, custom_cycles)
        return {
            cid: ExtEolStatus(
                card_id=cid,
                status=str(entry.get("status") or "unknown"),
                source=str(entry.get("source") or "manual"),
                eol_product=entry.get("eol_product"),
                eol_cycle=entry.get("eol_cycle"),
                eol_date=entry.get("eol_date"),
                support_date=entry.get("support_date"),
                latest=entry.get("latest"),
            )
            for cid, entry in resolved.items()
        }

    async def get_tag_groups(self) -> list[dict]:
        """Every tag group with its tags (SDK 1.9)."""
        self._require(write=False)
        async with async_session() as db:
            groups = (
                (await db.execute(select(TagGroup).order_by(TagGroup.name.asc()))).scalars().all()
            )
            tags = (
                (
                    await db.execute(
                        select(Tag).order_by(Tag.tag_group_id, Tag.sort_order.asc(), Tag.name)
                    )
                )
                .scalars()
                .all()
            )
            by_group: dict[uuid.UUID, list[dict]] = {}
            for tag in tags:
                by_group.setdefault(tag.tag_group_id, []).append(
                    {"id": str(tag.id), "name": tag.name, "color": tag.color}
                )
            return [
                {
                    "id": str(g.id),
                    "name": g.name,
                    "mode": g.mode,
                    "mandatory": bool(g.mandatory),
                    "restrict_to_types": list(g.restrict_to_types or []),
                    "tags": by_group.get(g.id, []),
                }
                for g in groups
            ]

    async def get_card_tags(self, card_id: str) -> list[str]:
        """Tag ids on a card (SDK 1.9)."""
        self._require(write=False)
        try:
            cid = uuid.UUID(card_id)
        except ValueError:
            return []
        async with async_session() as db:
            return [str(t) for t in await tag_service.card_tag_ids(db, cid)]

    async def get_card_types(self) -> list[dict]:
        self._require(write=False)
        async with async_session() as db:
            rows = (
                (
                    await db.execute(
                        select(CardType)
                        .where(CardType.is_hidden == False)  # noqa: E712
                        .order_by(CardType.sort_order.asc(), CardType.key.asc())
                    )
                )
                .scalars()
                .all()
            )
            out = []
            for ct in rows:
                entry = _card_type_to_dict(ct)
                # SDK 1.9 — the role definitions an ``assign_stakeholder``
                # call is validated against, so an extension can offer the
                # same picker the app does without a second lookup path.
                entry["stakeholder_roles"] = [
                    {"key": r["key"], "label": r["label"]}
                    for r in await stakeholder_service.roles_for_type(db, ct.key)
                ]
                out.append(entry)
            return out

    async def get_relation_types(self) -> list[dict]:
        self._require(write=False)
        async with async_session() as db:
            rows = (
                (
                    await db.execute(
                        select(RelationType)
                        .where(RelationType.is_hidden == False)  # noqa: E712
                        .order_by(RelationType.sort_order.asc(), RelationType.key.asc())
                    )
                )
                .scalars()
                .all()
            )
            return [_relation_type_to_dict(rt) for rt in rows]

    # -- write plumbing ------------------------------------------------------

    def _actor(self) -> WriteActor:
        info = extension_registry.get(self._key)
        display = (info.name if info else None) or self._key
        person = _acting_person.get()
        if person is not None:
            # SDK 1.19 — made for a signed-in person: they are the author,
            # and ext_key keeps the extension on the event (data["ext"]).
            return WriteActor(
                user_id=person.id, display_name=person.display_name, ext_key=self._key
            )
        return WriteActor(user_id=None, display_name=display, ext_key=self._key)

    def _require_writes_enabled(self) -> None:
        _require_writes_enabled()

    def _count_batch_against_rate(self) -> None:
        _count_batch_against_rate(self._key)

    def _count_write_in_batch(self) -> None:
        count_write_in_active_batch()

    def batch(self, label: str):
        """Group several writes into one audited ``ext:{key}`` mutation batch.

        Usage: ``async with ctx.data.batch("nightly sync"): ...``. Without an
        open batch every write opens its own single-op batch. Batches never
        nest, and a dry-run write inside a batch still joins nothing (a
        preview leaves no audit trail). Yields an :class:`ExtBatch` (SDK
        1.8) carrying the audit batch id, so a caller that records where
        its writes landed can: ``async with ctx.data.batch(l) as b: b.id``.

        A scope that recorded **no** write leaves no row behind: the
        ``mutation_batches`` row is dropped on exit instead of committed, so
        a sync that found nothing to change, or a rule whose only actions are
        notifications, never appears in the Audit Log with a Rollback that
        would reverse nothing. The id the handle carried is then gone —
        record it only once something was written.

        SDK 1.13: ``ctx.batch(label)`` opens the same scope without the
        inventory grant, for extensions whose writes go through the todos,
        risks or decisions bridges (see :func:`open_context_batch`).
        """
        self._require(write=True)
        self._require_writes_enabled()
        return open_batch(self._key, label)

    async def _write(
        self,
        op: Callable[[AsyncSession], Awaitable[_T]],
        *,
        dry_run: bool = False,
        grant: str = WRITE_GRANT,
    ) -> _T:
        """Run ``op(db)`` in a fresh short session with ext provenance.

        Inside an open ``batch()`` scope the write joins that batch;
        otherwise it opens (and commits) its own single-op batch. A dry-run
        write validates and then discards the session without committing —
        no rows, no events, no audit trail. ``grant`` is the manifest grant
        the write needs — ``core.cards.write`` unless a surface has its own.
        """
        self._require_grant(grant)
        self._require_writes_enabled()
        if dry_run:
            # Validate + resolve, then roll the savepoint back: no rows, no
            # events (the service gates emission on dry_run), no audit batch.
            # expire_all clears the in-memory ORM mutations the rollback
            # cannot undo, so nothing from the preview can leak into a later
            # flush on the same connection.
            async with async_session() as db:
                sp = await db.begin_nested()
                try:
                    result = await op(db)
                except HTTPException as e:
                    raise ExtensionDataError(http_detail_text(e.detail)) from e
                finally:
                    if sp.is_active:
                        await sp.rollback()
                    db.expire_all()
                return result

        active = _active_batch.get()
        if active is not None:
            self._count_write_in_batch()
            async with async_session() as db:
                try:
                    result = await op(db)
                except HTTPException as e:
                    raise ExtensionDataError(http_detail_text(e.detail)) from e
                await db.commit()
                return result

        # Implicit single-op batch (todos-bridge shape).
        self._count_batch_against_rate()
        inbound_batch_id = request_batch_id.get()
        origin_token = request_origin.set("ext")
        batch_token = None
        try:
            async with async_session() as db:
                batch = await mutation_batch_service.create_batch(
                    db,
                    tool_name=f"ext:{self._key}"[:100],
                    actor=None,
                    origin="ext",
                    dry_run=False,
                )
                batch_token = request_batch_id.set(batch.id)
                try:
                    result = await op(db)
                except HTTPException as e:
                    raise ExtensionDataError(http_detail_text(e.detail)) from e
                await mutation_batch_service.commit_batch(
                    db, batch, summary=await single_op_summary(db, inbound_batch_id, None)
                )
                await db.commit()
                return result
        finally:
            if batch_token is not None:
                request_batch_id.reset(batch_token)
            request_origin.reset(origin_token)

    # -- writes --------------------------------------------------------------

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
    ) -> ExtCard:
        parent_uuid = _parse_uuid(parent_id, "parent_id") if parent_id else None

        async def op(db: AsyncSession) -> ExtCard:
            card = await card_write_service.create_card(
                db,
                self._actor(),
                type_key=type,
                name=name,
                subtype=subtype,
                description=description,
                parent_id=parent_uuid,
                lifecycle=lifecycle,
                attributes=attributes,
                alias=alias,
                dry_run=dry_run,
            )
            # Server-side timestamp defaults are expired after the flush;
            # refresh so the wire mapping below never lazy-loads.
            await db.refresh(card)
            return _to_ext_card(card)

        return await self._write(op, dry_run=dry_run)

    async def update_card(
        self,
        card_id: str,
        patch: dict[str, Any],
        *,
        dry_run: bool = False,
    ) -> ExtCard:
        """Apply ``patch`` to a card. ``attributes`` is MERGED onto the stored
        dict (a key set to ``None`` is removed) — unlike REST's full replace —
        so an enrichment write can never wipe keys it does not carry. Fields
        outside :data:`UPDATABLE_CARD_FIELDS` are refused."""
        cid = _parse_uuid(card_id, "card id")
        refused = sorted(set(patch) - UPDATABLE_CARD_FIELDS)
        if refused:
            raise ExtensionDataError(
                f"Field(s) not writable via the extension bridge: {', '.join(refused)} "
                f"(writable: {', '.join(sorted(UPDATABLE_CARD_FIELDS))})"
            )
        # The REST schema's rule (``normalize_parent_id``): empty clears the
        # parent, anything else must be a card id.
        if "parent_id" in patch:
            raw_parent = patch["parent_id"]
            patch = {
                **patch,
                "parent_id": str(_parse_uuid(raw_parent, "parent_id")) if raw_parent else None,
            }

        async def op(db: AsyncSession) -> ExtCard:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            updates = dict(patch)
            if "attributes" in updates:
                incoming = updates["attributes"] or {}
                if not isinstance(incoming, dict):
                    raise ExtensionDataError("attributes patch must be a dict")
                merged = dict(card.attributes or {})
                for k, v in incoming.items():
                    if v is None:
                        merged.pop(k, None)
                    else:
                        merged[k] = v
                updates["attributes"] = merged
            await card_write_service.update_card(db, self._actor(), card, updates, dry_run=dry_run)
            await db.flush()
            await db.refresh(card)
            return _to_ext_card(card)

        return await self._write(op, dry_run=dry_run)

    async def archive_card(self, card_id: str, *, cascade_children: bool = False) -> None:
        """Archive (soft-delete) a card; there is no hard delete
        (:meth:`restore_card` brings it back). A card with active children
        requires ``cascade_children=True`` (peer relations are never cascaded
        from the bridge)."""
        cid = _parse_uuid(card_id, "card id")

        async def op(db: AsyncSession) -> None:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            if card.status == "ARCHIVED":
                raise ExtensionDataError(f"Card {card_id} is already archived")
            direct_children = await card_lifecycle.direct_children(db, card.id)
            active_children = card_lifecycle.active_children(direct_children)
            if active_children and not cascade_children:
                raise ExtensionDataError(
                    f"Card {card_id} has {len(active_children)} child card(s); "
                    "pass cascade_children=True to archive the subtree"
                )
            strategy: card_lifecycle.ChildStrategy | None = (
                "cascade" if (direct_children and cascade_children) else None
            )
            descendants, related, full = await card_write_service.resolve_archive_delete_set(
                db,
                card,
                child_strategy=strategy,
                related_card_ids=[],
                cascade_all_related=False,
            )
            await card_write_service.archive_card_set(
                db,
                self._actor(),
                card,
                child_strategy=strategy,
                descendants=descendants,
                related_card_ids=related,
                full_affected=full,
                direct_children=direct_children,
            )
            return None

        return await self._write(op)

    async def restore_card(self, card_id: str) -> None:
        """Restore an archived card to ACTIVE (SDK 1.23) — the reverse of
        :meth:`archive_card`, sharing the ``POST /cards/{id}/restore`` logic.
        Only the card itself comes back: children archived with it stay
        archived until each is restored in turn (the bridge never cascades).
        A card that does not exist or is not archived is refused."""
        cid = _parse_uuid(card_id, "card id")

        async def op(db: AsyncSession) -> None:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            if card.status != "ARCHIVED":
                raise ExtensionDataError(f"Card {card_id} is not archived")
            await card_write_service.restore_card_set(db, self._actor(), card)
            return None

        return await self._write(op)

    async def delete_relation(self, relation_id: str) -> None:
        """Delete one relation by id (SDK 1.23), sharing the
        ``DELETE /relations/{id}`` logic: an event on both ends, both ends
        recalculated and rescored. The event keeps a snapshot of the row, so
        rolling the batch back recreates it. An unknown id is refused."""
        rid = _parse_uuid(relation_id, "relation id")

        async def op(db: AsyncSession) -> None:
            rel = (
                await db.execute(select(Relation).where(Relation.id == rid))
            ).scalar_one_or_none()
            if rel is None:
                raise ExtensionDataError(f"Relation {relation_id} not found")
            await card_write_service.delete_relation(db, self._actor(), rel)
            return None

        return await self._write(op)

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
    ) -> ExtRelation:
        """Idempotent upsert on ``(type, source, target)`` — POST /relations
        semantics: an existing relation is reused and supplied attributes /
        description merge onto it. :meth:`delete_relation` (SDK 1.23) removes one.

        ``lifecycle`` (SDK 1.20) replaces the relation's dates when provided —
        ``{}`` clears them — and leaves them alone when ``None``. An unknown
        phase or an unreadable date is refused before anything is written."""
        src = _parse_uuid(source_id, "source_id")
        tgt = _parse_uuid(target_id, "target_id")
        try:
            checked_lifecycle = (
                None if lifecycle is None else normalize_relation_lifecycle(lifecycle)
            )
        except ValueError as e:
            raise ExtensionDataError(str(e)) from e

        async def op(db: AsyncSession) -> ExtRelation:
            source = (await db.execute(select(Card).where(Card.id == src))).scalar_one_or_none()
            target = (await db.execute(select(Card).where(Card.id == tgt))).scalar_one_or_none()
            if source is None or target is None:
                missing = source_id if source is None else target_id
                raise ExtensionDataError(f"Card {missing} not found")
            rel, _, _ = await card_write_service.upsert_relation(
                db,
                self._actor(),
                type_key=type,
                source_id=src,
                target_id=tgt,
                attributes=attributes,
                description=description,
                lifecycle=checked_lifecycle,
                dry_run=dry_run,
            )
            await db.refresh(rel)
            return _to_ext_relation(rel)

        return await self._write(op, dry_run=dry_run)

    # -- maintained lifecycle phases (SDK 1.22) -----------------------------

    async def _lifecycle_claim_write(
        self,
        card_id: str,
        plan: Callable[[Card], dict[str, Any]],
        *,
        dry_run: bool,
    ) -> ExtCard:
        """Shared body of ``maintain_lifecycle`` / ``release_lifecycle``.

        ``plan(card)`` returns the ``update_card`` payload. A call whose plan is
        empty is answered from one read session and writes nothing — no
        audit batch, no event. Otherwise the write runs through ``_write``
        (batch, caps, kill switch, dry run) and ``update_card`` with
        ``lifecycle_maintainer`` set — the only write allowed to move the claim.
        """
        cid = _parse_uuid(card_id, "card id")
        self._require(write=True)
        self._require_grant(lifecycle_gate.MAINTAIN_GRANT)
        self._require_writes_enabled()

        async with async_session() as db:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            if not plan(card):
                return _to_ext_card(card)

        async def op(db: AsyncSession) -> ExtCard:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            updates = plan(card)
            if updates:
                await card_write_service.update_card(
                    db,
                    self._actor(),
                    card,
                    updates,
                    dry_run=dry_run,
                    lifecycle_maintainer=self._key,
                )
                await db.flush()
                await db.refresh(card)
            return _to_ext_card(card)

        # Both grants were checked above; ``_write`` re-checks the write grant.
        return await self._write(op, dry_run=dry_run)

    async def maintain_lifecycle(
        self,
        card_id: str,
        values: dict[str, str | None],
        *,
        dry_run: bool = False,
    ) -> ExtCard:
        """Set and claim lifecycle phases of a card (SDK 1.22).

        Needs ``core.cards.maintain_lifecycle`` and ``core.cards.write``.
        ``values`` maps phases to a date or ``None`` (remove); those phases
        become the claim ``{"ext": key, "phases": [...]}`` (chronological
        order) and are written with ``lifecycle_gate.merge_maintained`` — the
        other phases stay, a hand-typed one breaking the order is clamped.
        Refused when another extension's claim on the card is in force."""
        checked = normalise_maintained_values(values)
        return await self._lifecycle_claim_write(
            card_id, lambda card: maintain_updates(card, self._key, checked), dry_run=dry_run
        )

    async def release_lifecycle(self, card_id: str, *, dry_run: bool = False) -> ExtCard:
        """Drop this extension's own lifecycle claim on a card (SDK 1.22). The
        dates stay; a card without a claim of its own is left untouched."""
        return await self._lifecycle_claim_write(
            card_id, lambda card: release_updates(card, self._key), dry_run=dry_run
        )

    # -- tags + stakeholders (SDK 1.9) --------------------------------------

    async def set_card_tags(
        self,
        card_id: str,
        tag_ids: Sequence[str],
        *,
        mode: str = "replace",
        dry_run: bool = False,
    ) -> list[str]:
        """Set the card's tags — ``replace`` / ``add`` / ``remove`` semantics
        over the shared ``tag_service`` writer (group rules, rescore, History
        events). An unchanged set writes nothing and joins no batch."""
        cid = _parse_uuid(card_id, "card id")
        if mode not in ("replace", "add", "remove"):
            raise ExtensionDataError(
                f"Invalid tag write mode {mode!r} (one of: replace, add, remove)"
            )
        wanted = [_parse_uuid(raw, "tag id") for raw in tag_ids]

        async def op(db: AsyncSession) -> list[str]:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            if card.status == "ARCHIVED":
                raise ExtensionDataError(f"Card {card_id} is archived")
            try:
                await tag_service.set_card_tags(
                    db,
                    card,
                    wanted,
                    mode=mode,  # type: ignore[arg-type]
                    actor_id=acting_person_id(),
                    event_extra={"ext": self._key},
                    dry_run=dry_run,
                )
            except tag_service.TagWriteError as e:
                raise ExtensionDataError(str(e)) from e
            return [str(t) for t in await tag_service.card_tag_ids(db, cid)]

        return await self._write(op, dry_run=dry_run)

    async def assign_stakeholder(
        self, card_id: str, user_id: str, role: str, *, dry_run: bool = False
    ) -> ExtStakeholder:
        """Assign a stakeholder role (SDK 1.9, grant ``core.stakeholders.write``).
        Validated against the card type's role definitions exactly as the
        app's picker is; idempotent on ``(card, user, role)``."""
        cid = _parse_uuid(card_id, "card id")
        uid = _parse_uuid(user_id, "user id")
        role_key = str(role or "").strip()
        if not role_key:
            raise ExtensionDataError("A stakeholder assignment needs a role")

        async def op(db: AsyncSession) -> ExtStakeholder:
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            if card is None:
                raise ExtensionDataError(f"Card {card_id} not found")
            if card.status == "ARCHIVED":
                raise ExtensionDataError(f"Card {card_id} is archived")
            user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
            if user is None:
                raise ExtensionDataError(f"User {user_id} not found")
            if not user.is_active:
                raise ExtensionDataError(f"User {user_id} is deactivated")
            roles = await stakeholder_service.roles_for_type(db, card.type)
            labels = stakeholder_service.role_labels(roles)
            if role_key not in labels:
                raise ExtensionDataError(
                    f"Invalid role {role_key!r} for {card.type} "
                    f"(one of: {', '.join(sorted(labels))})"
                )
            existing = await stakeholder_service.find_assignment(db, cid, uid, role_key)
            if existing is not None:
                return _to_ext_stakeholder(existing)
            row = Stakeholder(card_id=cid, user_id=uid, role=role_key)
            db.add(row)
            await db.flush()
            await stakeholder_service.publish_stakeholder_event(
                db,
                "stakeholder.added",
                row,
                role_label=labels[role_key],
                user_display_name=user.display_name,
                actor_id=acting_person_id(),
                extra={"ext": self._key},
            )
            await stakeholder_service.rescore_after_stakeholder_change(db, cid)
            return _to_ext_stakeholder(row)

        return await self._write(op, dry_run=dry_run, grant=STAKEHOLDER_WRITE_GRANT)

    async def remove_stakeholder(self, card_id: str, user_id: str, role: str) -> bool:
        cid = _parse_uuid(card_id, "card id")
        uid = _parse_uuid(user_id, "user id")
        role_key = str(role or "").strip()

        async def op(db: AsyncSession) -> bool:
            row = await stakeholder_service.find_assignment(db, cid, uid, role_key)
            if row is None:
                return False
            card = (await db.execute(select(Card).where(Card.id == cid))).scalar_one_or_none()
            user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
            roles = await stakeholder_service.roles_for_type(db, card.type) if card else []
            labels = stakeholder_service.role_labels(roles)
            await stakeholder_service.publish_stakeholder_event(
                db,
                "stakeholder.removed",
                row,
                role_label=labels.get(role_key, role_key),
                user_display_name=user.display_name if user else None,
                actor_id=acting_person_id(),
                extra={"ext": self._key},
            )
            await db.delete(row)
            await db.flush()
            await stakeholder_service.rescore_after_stakeholder_change(db, cid)
            return True

        return await self._write(op, grant=STAKEHOLDER_WRITE_GRANT)
