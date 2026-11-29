from __future__ import annotations

import asyncio
import logging
import uuid
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Callable

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event import Event
from app.services import card_watch

logger = logging.getLogger(__name__)

# Set by `OriginMiddleware` in `app.main` from the `X-Turbo-EA-Origin`
# request header. ``publish()`` reads this and stamps the event payload so
# admins can filter MCP-driven writes out of the audit log separately from
# web-UI actions. Unset (None) means a request without the header — typical
# web-UI or system-initiated event — and we omit the key entirely so the
# audit log stays clean for pre-existing rows.
request_origin: ContextVar[str | None] = ContextVar("request_origin", default=None)

# Set by the mutation-batch service when an MCP tool wrapper opens a batch
# at the start of a request. ``publish()`` stamps the batch id onto every
# event emitted during the request so ``GET /mutation-batches/{id}/events``
# can return the whole batch's audit trail in a single query — that is the
# foundation S6 (change history) and S7 (rollback) ride on.
request_batch_id: ContextVar[uuid.UUID | None] = ContextVar("request_batch_id", default=None)

# Captured by the same middleware as ``request_origin``: the HTTP method +
# path of the in-flight request. Used to label auto-created batches when a
# web-UI or direct-API write publishes events without an MCP-style explicit
# batch — gives admins something more useful than "POST /api/v1/cards" in
# the audit log's Tool column.
request_endpoint: ContextVar[str | None] = ContextVar("request_endpoint", default=None)

# Set by ``capture_request_origin`` in ``app.main`` when the request's JWT
# carries an ``impersonated_role`` claim — i.e. an admin has activated a
# "View as role" session from the user menu. Tuple is
# (impersonator_user_id, impersonated_role_key). ``publish()`` stamps both
# onto every event's data payload so an auditor can later reconstruct
# "who, real-identity-wise, performed this action while pretending to be
# what role". Permission checks read this via
# ``PermissionService._effective_role(user)`` to evaluate the impersonated
# role instead of the user's real role.
request_impersonation: ContextVar[tuple[str, str] | None] = ContextVar(
    "request_impersonation", default=None
)

# Event types whose ``publish()`` calls should NOT lazy-create an
# auto-batch. Notifications fire once per recipient per relevant write —
# the underlying card / relation / ADR / risk write that triggered them is
# already captured by its own event under the same request, so the
# notification event alone would just create a noisy duplicate batch. The
# ``event.stream.`` / ``kpi.`` prefixes are reserved for any future
# per-user UI-state events (none today). MCP-driven publishes are
# unaffected — they always carry an explicit batch_id and short-circuit
# the lazy branch entirely.
_NO_AUTO_BATCH_PREFIXES: frozenset[str] = frozenset(
    {
        "notification.",
        "kpi.",
        "event.stream.",
    }
)


#: Decides, at publish time, whether a subscriber wants a message at all.
Accepts = Callable[[dict[str, Any]], bool]


@dataclass(eq=False)
class _Subscriber:
    """One ``subscribe()`` call: its queue, its filter, and whether it was dropped.

    ``accepts`` runs inside ``publish`` — in the writer's request, before its
    commit — so a message a subscriber would only discard never wakes it. A
    subscriber whose queue is full is ``dropped``: removed from the bus and its
    generator ends, so the consumer can reconnect instead of waiting forever
    on a queue nothing writes to any more.
    """

    queue: asyncio.Queue
    accepts: Accepts | None = None
    dropped: bool = False
    #: The predicate raised once already (logged then, silent after).
    accepts_failed: bool = False

    def wants(self, message: dict[str, Any]) -> bool:
        if self.accepts is None:
            return True
        try:
            return bool(self.accepts(message))
        except Exception:  # noqa: BLE001 - a filter must never fail the publish
            if not self.accepts_failed:
                self.accepts_failed = True
                logger.exception(
                    "Event bus subscriber filter raised on %r; such messages are withheld",
                    message.get("event"),
                )
            return False


class EventBus:
    def __init__(self) -> None:
        self._subscribers: list[_Subscriber] = []

    def _attach(self, queue: asyncio.Queue, accepts: Accepts | None = None) -> _Subscriber:
        sub = _Subscriber(queue=queue, accepts=accepts)
        self._subscribers.append(sub)
        return sub

    def _detach(self, sub: _Subscriber) -> None:
        if sub in self._subscribers:
            self._subscribers.remove(sub)

    def _queues(self) -> list[asyncio.Queue]:
        """The subscribed queues, in order (for tests and diagnostics)."""
        return [sub.queue for sub in self._subscribers]

    async def publish(
        self,
        event_type: str,
        data: dict[str, Any],
        db: AsyncSession | None = None,
        card_id: uuid.UUID | None = None,
        user_id: uuid.UUID | None = None,
        batch_id: uuid.UUID | None = None,
    ) -> None:
        origin = request_origin.get()
        if origin and "origin" not in data:
            # Stamp into the JSONB payload so downstream queries (the
            # /events endpoint, the per-card history timeline, the SSE
            # stream) all see the origin without a schema change.
            data = {**data, "origin": origin}
        impersonation = request_impersonation.get()
        if impersonation and "impersonator_user_id" not in data:
            impersonator_id, impersonated_role = impersonation
            data = {
                **data,
                "impersonator_user_id": impersonator_id,
                "impersonated_role": impersonated_role,
            }
        effective_batch_id = batch_id if batch_id is not None else request_batch_id.get()

        # Lazy auto-batch creation: web-UI and direct-API writes do not
        # open a mutation batch the way MCP tools do, so without this
        # their events would land in the audit log with batch_id=NULL
        # and never surface on the Admin → Audit log page. Create one on
        # the first publish in the request and stash it on the
        # contextvar so any subsequent publish in the same request
        # shares it. MCP requests already set request_batch_id via the
        # X-Turbo-EA-Batch header, so they short-circuit this branch.
        if (
            effective_batch_id is None
            and db is not None
            and not any(event_type.startswith(p) for p in _NO_AUTO_BATCH_PREFIXES)
        ):
            effective_batch_id = await self.open_auto_batch(
                db, user_id=user_id, event_type=event_type
            )

        if db:
            event = Event(
                card_id=card_id,
                user_id=user_id,
                event_type=event_type,
                data=data,
                batch_id=effective_batch_id,
            )
            db.add(event)
            await db.flush()

        message = {
            "event": event_type,
            "data": data,
            "card_id": str(card_id) if card_id else None,
            # The person behind the change, when there was one (an extension
            # or a system job leaves it None). SDK 1.9: an extension event
            # handler may address "the actor", and the audit row already
            # carries this id, so the message carries it too.
            "user_id": str(user_id) if user_id else None,
            "batch_id": str(effective_batch_id) if effective_batch_id else None,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        # Live card updates: a browser watching this card gets a reduced ping
        # straight into its own queue — after the commit when the event is
        # persisted, at once when it is not — never through the fan-out below.
        # The id is recorded whether or not anybody watches yet; the watchers
        # are looked up at the commit (``card_watch``).
        if card_id is not None:
            card_watch.note_change(db, card_id)

        dead: list[_Subscriber] = []
        for sub in self._subscribers:
            if not sub.wants(message):
                continue
            try:
                sub.queue.put_nowait(message)
            except asyncio.QueueFull:
                dead.append(sub)
        for sub in dead:
            # Told, not forgotten: the generator sees the flag at its next
            # step and ends, so the stream closes and the browser reconnects.
            sub.dropped = True
            self._detach(sub)
            logger.warning(
                "Event bus subscriber fell %d messages behind and was disconnected",
                sub.queue.qsize(),
            )

    async def open_auto_batch(
        self,
        db: AsyncSession,
        *,
        user_id: uuid.UUID | None,
        event_type: str,
    ) -> uuid.UUID:
        """Open the request's auto-batch and stash it on the contextvar.

        ``publish`` calls this on the first persisted event of a request. A
        route that publishes inside per-row savepoints calls it up front
        instead: a batch row flushed inside a savepoint that then rolls back
        is gone, while the contextvar still names it, and every later event
        would point at a batch that does not exist.
        """
        from app.models.mutation_batch import MutationBatch

        origin = request_origin.get()
        endpoint = request_endpoint.get()
        # ``mutation_batches.tool_name`` is ``String(100)``. Real
        # routes with two embedded UUIDs (e.g. ``PATCH /api/v1/risks/
        # <uuid>/cards/<uuid>`` = 99 chars,
        # ``POST /api/v1/diagrams/<uuid>/cards/<uuid>`` = 101 chars,
        # ``POST /api/v1/mitigation-tasks/<uuid>/occurrences/<uuid>/
        # complete`` = 124 chars) blow that cap and PG raises
        # ``22001 value too long``. Truncate so any sufficiently
        # long path still fits — losing the tail of one UUID is an
        # acceptable trade-off for the audit-log Tool column.
        tool_label = (endpoint or f"event:{event_type}")[:100]
        auto = MutationBatch(
            tool_name=tool_label,
            actor_user_id=user_id,
            origin=origin or "api",
            dry_run=False,
            # Auto-batches don't follow the open → write → commit
            # dance; they're closed the moment they're opened
            # because they represent a single in-flight request.
            committed_at=datetime.now(timezone.utc),
        )
        db.add(auto)
        await db.flush()
        request_batch_id.set(auto.id)
        return auto.id

    async def subscribe(
        self,
        inbox: asyncio.Queue | None = None,
        accepts: Accepts | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """Yield each published event the subscriber accepts, as a raw dict.

        ``inbox`` lets the caller own the queue the bus writes to — the event
        stream hands its queue to ``card_watch`` too, so the stream's
        live-update pings arrive through the same loop. Without one the bus
        creates a 256-deep queue, as it always has.

        ``accepts`` filters at publish time: a message it refuses is never
        queued, so the subscriber is not woken for it. The SSE endpoint
        (`events.py`) passes its per-subscriber visibility rule here and checks
        it again before sending; it also owns SSE serialization. A predicate
        that raises withholds the message and never fails the publish.

        The generator **ends** when the bus drops the subscriber (its queue
        filled up): whatever is still queued is discarded rather than yielded,
        because the consumer has already missed messages and must resync. The
        drop can only happen while the queue is full, so the next ``get()``
        returns at once whether the consumer was waiting in it (woken by an
        earlier put) or suspended at ``yield``; the flag is checked before and
        after every ``get()``. It never ends otherwise — closing or cancelling
        it is the caller's.
        """
        q: asyncio.Queue = inbox if inbox is not None else asyncio.Queue(maxsize=256)
        sub = self._attach(q, accepts)
        try:
            while not sub.dropped:
                msg = await q.get()
                if sub.dropped:
                    return
                yield msg
        finally:
            self._detach(sub)


event_bus = EventBus()
