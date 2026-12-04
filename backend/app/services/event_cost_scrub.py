"""Cost values in event payloads, removed for a reader without cost access.

A card's cost fields are redacted wherever the card itself is returned
(``PermissionService.can_view_costs`` / ``card_ids_with_cost_access``). The
events written about the card carry the same values a second time:

* ``card.updated`` stores ``changes.attributes`` as the **whole** old and new
  dict (the only shape the History tab renders), whoever made the edit — the
  PATCH route merges the cost values an editor may not see back in before the
  write, so even their own event holds them;
* a survey apply written before 2.163.0 stored one ``changes.attr_<key>`` per
  attribute, and a few writers one ``changes.<key>``;
* a rollback operation (``rollback.restore_card_fields``, a rollback batch's
  ``summary.results``, the rollback preview) carries the old values under
  ``fields``;
* ``relation.deleted`` and the ``recreate_relation`` operation that reverses
  it carry the deleted relation's whole ``attributes`` under
  ``relation_snapshot``. Those are a **relation** type's cost fields, judged
  the way ``GET /relations`` judges them: by the reader's cost access to the
  relation's source card (``source_id``), on the relation type the payload
  names (``type``). A ``type`` that names no existing relation type (since
  deleted, missing, or not a string) fails closed: which keys were cost keys
  cannot be known, so a reader without that cost access gets an empty
  ``attributes`` instead.

Nothing here touches what is stored: rollback restores a card from exactly
those values, so removing them at write time would turn a rollback into a wipe
of the cost fields. The values are removed when a payload is **read**, for a
reader who may not see that card's costs, by every feed that returns stored
events to someone other than an ``admin.events`` holder.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.relation_type import RelationType
from app.models.user import User
from app.services.cost_field_filter import (
    cost_field_keys_from_card_schema,
    cost_field_keys_from_relation_schema,
)
from app.services.permission_service import PermissionService

# The per-attribute change key survey applies wrote before 2.163.0.
LEGACY_ATTRIBUTE_PREFIX = "attr_"

# The payload key holding a deleted relation's stored values
# (``card_write_service.RELATION_SNAPSHOT_KEY``; not imported, to keep this
# module free of the write service).
RELATION_SNAPSHOT_KEY = "relation_snapshot"

# Payload keys that name the card an event (or a rollback operation) is about,
# tried in order when the event row itself carries no ``card_id``.
_CARD_ID_KEYS = ("card_id", "id")


def _is_cost_entry(field: str, cost_keys: frozenset[str]) -> bool:
    """True for a ``changes`` / ``fields`` entry that is one cost field's own."""
    if field in cost_keys:
        return True
    return (
        field.startswith(LEGACY_ATTRIBUTE_PREFIX)
        and field[len(LEGACY_ATTRIBUTE_PREFIX) :] in cost_keys
    )


def _without(value: Any, cost_keys: frozenset[str]) -> Any:
    """``value`` without the cost keys when it is an attributes dict."""
    if isinstance(value, dict):
        return {k: v for k, v in value.items() if k not in cost_keys}
    return value


def _strip_changes(changes: dict, cost_keys: frozenset[str]) -> dict:
    """``changes`` (``{field: {"old", "new"}}``) without any cost value.

    A cost key leaves **both** sides of ``attributes``: gone from one side
    only, it would read as a change from or to nothing.
    """
    out: dict = {}
    for field, change in changes.items():
        if _is_cost_entry(field, cost_keys):
            continue
        if field == "attributes" and isinstance(change, dict):
            change = {side: _without(value, cost_keys) for side, value in change.items()}
        out[field] = change
    return out


def _strip_fields(fields: dict, cost_keys: frozenset[str]) -> dict:
    """A rollback operation's ``fields`` (``{field: old value}``) without any
    cost value."""
    out: dict = {}
    for field, value in fields.items():
        if _is_cost_entry(field, cost_keys):
            continue
        out[field] = _without(value, cost_keys) if field == "attributes" else value
    return out


def strip_cost_values(data: dict, cost_keys: frozenset[str]) -> dict:
    """One payload without the values of ``cost_keys``.

    Returns ``data`` itself when there is nothing to remove from, so a caller
    can tell an untouched payload by identity; never mutates its input.
    """
    if not cost_keys:
        return data
    out = data
    changes = data.get("changes")
    if isinstance(changes, dict):
        out = {**out, "changes": _strip_changes(changes, cost_keys)}
    fields = data.get("fields")
    if isinstance(fields, dict):
        out = {**out, "fields": _strip_fields(fields, cost_keys)}
    return out


def carries_values(data: Any) -> bool:
    """True for a payload that can hold field values at all."""
    return isinstance(data, dict) and (
        isinstance(data.get("changes"), dict) or isinstance(data.get("fields"), dict)
    )


def subject_card_id(card_id: uuid.UUID | None, data: dict) -> uuid.UUID | None:
    """The card a payload is about: the event row's own, else the payload's."""
    if card_id is not None:
        return card_id
    for key in _CARD_ID_KEYS:
        try:
            return uuid.UUID(str(data.get(key)))
        except (ValueError, TypeError):
            continue
    return None


def carries_relation_snapshot(data: Any) -> bool:
    """True for a payload holding a deleted relation's stored values."""
    return isinstance(data, dict) and isinstance(data.get(RELATION_SNAPSHOT_KEY), dict)


def strip_relation_snapshot(data: dict, cost_keys: frozenset[str]) -> dict:
    """One payload whose ``relation_snapshot.attributes`` lost ``cost_keys``.
    Never mutates its input."""
    snapshot = data[RELATION_SNAPSHOT_KEY]
    return {
        **data,
        RELATION_SNAPSHOT_KEY: {
            **snapshot,
            "attributes": _without(snapshot.get("attributes"), cost_keys),
        },
    }


def _as_uuid(value: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


async def scrub_event_costs(
    db: AsyncSession, user: User, events: Sequence[tuple[uuid.UUID | None, Any]]
) -> list[Any]:
    """The payloads of ``events`` (``(event card id, data)`` pairs), with cost
    values removed where ``user`` may not see that card's costs.

    Issues no query when no payload carries values or the reader sees every
    card's costs. A payload with no card to ask about — the card is gone, or
    the event was never about one — is judged by ``costs.view`` alone, on the
    type it names (``data.type``) when that is a card type; a reader without
    the grant loses that type's cost keys, or every cost key any card type
    defines when no type is named. A relation snapshot is judged on its own
    terms (see the module docstring).
    """
    payloads = [data for _, data in events]
    carrying = [i for i, data in enumerate(payloads) if carries_values(data)]
    snapshots = [i for i, data in enumerate(payloads) if carries_relation_snapshot(data)]
    if not (carrying or snapshots) or await PermissionService.sees_all_costs(db, user):
        return payloads
    if carrying:
        await _scrub_card_values(db, user, events, payloads, carrying)
    if snapshots:
        await _scrub_relation_snapshots(db, user, payloads, snapshots)
    return payloads


async def _scrub_card_values(
    db: AsyncSession,
    user: User,
    events: Sequence[tuple[uuid.UUID | None, Any]],
    payloads: list[Any],
    carrying: list[int],
) -> None:
    """Remove card cost values from ``payloads[i]`` for each ``i`` in ``carrying``."""
    subjects = {i: subject_card_id(events[i][0], payloads[i]) for i in carrying}
    card_ids = {card_id for card_id in subjects.values() if card_id is not None}
    # Keyed as it is looked up: a payload with no subject asks for ``None``.
    type_of: dict[uuid.UUID | None, str] = {}
    if card_ids:
        rows = await db.execute(select(Card.id, Card.type).where(Card.id.in_(card_ids)))
        type_of = {card_id: type_key for card_id, type_key in rows.all()}

    schemas = await db.execute(select(CardType.key, CardType.fields_schema))
    keys_of = {key: cost_field_keys_from_card_schema(schema) for key, schema in schemas.all()}
    every_key = frozenset().union(*keys_of.values())
    if not every_key:
        return

    allowed = await PermissionService.card_ids_with_cost_access(db, user, type_of)
    for i in carrying:
        card_id = subjects[i]
        if card_id in allowed:
            continue
        data = payloads[i]
        type_key = type_of.get(card_id)
        if type_key is None:
            # No card left to ask about (deleted, or the payload is not about
            # a card at all): the landscape-wide grant decides, on the type
            # the payload names when it names a known one.
            named = data.get("type")
            type_key = named if isinstance(named, str) and named in keys_of else None
            if await PermissionService.has_app_permission(
                db, user, "costs.view", card_type_key=type_key
            ):
                continue
        cost_keys = every_key if type_key is None else keys_of[type_key]
        payloads[i] = strip_cost_values(data, cost_keys)


def _relation_type_of(data: dict) -> str | None:
    """The relation type key a payload names, or None when it names none."""
    named = data.get("type")
    return named if isinstance(named, str) else None


async def _scrub_relation_snapshots(
    db: AsyncSession, user: User, payloads: list[Any], snapshots: list[int]
) -> None:
    """Remove relation cost attributes from each snapshot whose source card's
    costs ``user`` may not see. A payload naming no readable source id loses
    them. A payload whose relation type does not exist (any more) loses every
    attribute: its cost keys cannot be told from the rest."""
    named = {i: _relation_type_of(payloads[i]) for i in snapshots}
    rows = await db.execute(
        select(RelationType.key, RelationType.attributes_schema).where(
            RelationType.key.in_({k for k in named.values() if k is not None})
        )
    )
    keys_of = {key: cost_field_keys_from_relation_schema(schema) for key, schema in rows.all()}
    # ``None`` cost keys: the type is unknown, so every attribute goes.
    cost_keys_of: dict[int, frozenset[str] | None] = {}
    for i, type_key in named.items():
        if type_key not in keys_of:
            cost_keys_of[i] = None
        elif keys_of[type_key]:
            cost_keys_of[i] = keys_of[type_key]
    if not cost_keys_of:
        return
    sources = {i: _as_uuid(payloads[i].get("source_id")) for i in cost_keys_of}
    allowed = await PermissionService.card_ids_with_cost_access(db, user, sources.values())
    for i, cost_keys in cost_keys_of.items():
        if sources[i] in allowed:
            continue
        if cost_keys is None:
            snapshot = payloads[i][RELATION_SNAPSHOT_KEY]
            payloads[i] = {**payloads[i], RELATION_SNAPSHOT_KEY: {**snapshot, "attributes": {}}}
        else:
            payloads[i] = strip_relation_snapshot(payloads[i], cost_keys)


async def scrub_operation_costs(db: AsyncSession, user: User, operations: Any) -> Any:
    """Rollback operations (each names its ``card_id`` and the old ``fields``)
    with cost values removed where ``user`` may not see that card's costs.
    Anything that is not a list is returned as it is."""
    if not isinstance(operations, list):
        return operations
    return await scrub_event_costs(db, user, [(None, op) for op in operations])


# Where a mutation batch's summary, a rollback preview and a rollback result
# list their operations.
_OPERATION_LISTS = ("results", "operations")


async def scrub_summary_costs(db: AsyncSession, user: User, summary: Any) -> Any:
    """A batch summary or rollback response with its operation lists scrubbed.
    Returns ``summary`` itself when it lists none."""
    if not isinstance(summary, dict):
        return summary
    out = summary
    for key in _OPERATION_LISTS:
        if isinstance(summary.get(key), list):
            out = {**out, key: await scrub_operation_costs(db, user, summary[key])}
    return out
