"""Which cost values a reader does not get, for the surfaces that return
cards in bulk.

The rule itself is ``PermissionService.card_ids_with_cost_access``; the cost
keys come from the metamodel (``cost_field_filter``). This module joins the
two for a list of cards, for a list of relations, and for the portfolio
payload the Portfolio and Lifecycle reports share. A filter or a sort on a
cost is the other half of the rule: it may not decide which rows a reader
gets (``types_showing_costs``).
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Mapping, Sequence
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


async def card_cost_redaction_map(
    db: AsyncSession, user: User, cards: Sequence[Card]
) -> dict[uuid.UUID, frozenset[str]]:
    """Return a map of card_id → cost field keys to strip for this user.

    Cards whose costs the user is allowed to see are absent from the map. A
    reader who sees every card's costs is answered without a query.
    """
    if not cards or await PermissionService.sees_all_costs(db, user):
        return {}
    type_keys = {c.type for c in cards if c.type}
    if not type_keys:
        return {}
    rows = await db.execute(
        select(CardType.key, CardType.fields_schema).where(CardType.key.in_(type_keys))
    )
    cost_keys_per_type: dict[str, frozenset[str]] = {}
    for tk, schema in rows.all():
        keys = cost_field_keys_from_card_schema(schema)
        if keys:
            cost_keys_per_type[tk] = keys
    if not cost_keys_per_type:
        return {}
    candidate_ids = [c.id for c in cards if c.type in cost_keys_per_type]
    if not candidate_ids:
        return {}
    allowed = await PermissionService.card_ids_with_cost_access(db, user, candidate_ids)
    redact: dict[uuid.UUID, frozenset[str]] = {}
    for card in cards:
        cost_keys = cost_keys_per_type.get(card.type)
        if cost_keys and card.id not in allowed:
            redact[card.id] = cost_keys
    return redact


async def relation_cost_redaction_map(
    db: AsyncSession, user: User, relations: Iterable[tuple[str, uuid.UUID]]
) -> dict[tuple[str, uuid.UUID], frozenset[str]]:
    """The cost attribute keys to strip per relation, for relations given as
    ``(relation type key, source card id)``.

    A relation's costs follow the card it starts from, the rule of
    ``GET /relations``. A relation whose costs the user may see is absent from
    the map, and a reader who sees every card's costs is answered without a
    query.
    """
    wanted = set(relations)
    if not wanted or await PermissionService.sees_all_costs(db, user):
        return {}
    rows = await db.execute(
        select(RelationType.key, RelationType.attributes_schema).where(
            RelationType.key.in_({type_key for type_key, _ in wanted})
        )
    )
    cost_keys = {key: cost_field_keys_from_relation_schema(schema) for key, schema in rows.all()}
    costed = {pair for pair in wanted if cost_keys.get(pair[0])}
    allowed = await PermissionService.card_ids_with_cost_access(
        db, user, {source_id for _, source_id in costed}
    )
    return {pair: cost_keys[pair[0]] for pair in costed if pair[1] not in allowed}


async def types_showing_costs(
    db: AsyncSession, user: User, type_keys: Iterable[str]
) -> frozenset[str]:
    """The card types of ``type_keys`` on which the user's role shows costs:
    ``costs.view``, minus the types it is denied View on.

    For everything that answers about a whole type — a filter, a sum. A
    stakeholder role showing the costs of one card counts for nothing here:
    it is no licence to probe the others.
    """
    if not await PermissionService.has_app_permission(db, user, "costs.view"):
        return frozenset()
    return frozenset(type_keys) - await PermissionService.view_denied_types(db, user)


def redacted_attributes(
    card: Card, redact: Mapping[uuid.UUID, frozenset[str]]
) -> dict[str, Any] | None:
    """``card.attributes`` without the keys ``redact``
    (``card_cost_redaction_map``) names for it."""
    return without_cost_keys(card.attributes, redact.get(card.id))


def without_cost_keys(
    attributes: dict[str, Any] | None, cost_keys: frozenset[str] | None
) -> dict[str, Any] | None:
    """``attributes`` minus ``cost_keys``, the bag itself when there is
    nothing to strip."""
    if not cost_keys or not isinstance(attributes, dict):
        return attributes
    return {k: v for k, v in attributes.items() if k not in cost_keys}


def _relation_source(item_id: str, relation: dict) -> str:
    """The id of the card a portfolio relation entry starts from: the item's
    own when the entry is outgoing, the related card's when it is incoming."""
    return item_id if relation["direction"] == "outgoing" else relation["related_id"]


async def redact_portfolio_costs(
    db: AsyncSession, user: User, payload: dict, card_type: CardType
) -> dict:
    """A portfolio payload (``build_portfolio_payload`` for ``card_type``)
    without the cost values ``user`` may not see.

    Each item's ``attributes`` follow the item's own card; a relation entry's
    ``attributes`` follow the relation's **source** card, as everywhere else
    (``_relation_cost_redaction``). The cost keys are read from the metamodel,
    not from the schemas the payload carries: the payload lists every relation
    row, including those of a relation type it leaves out of ``relation_types``
    because the type is hidden. Returns ``payload`` itself, without a query,
    for a reader who sees every card's costs.
    """
    if await PermissionService.sees_all_costs(db, user):
        return payload
    card_keys = cost_field_keys_from_card_schema(card_type.fields_schema)
    used_types = {
        relation["relation_type"] for item in payload["items"] for relation in item["relations"]
    }
    relation_keys: dict[str, frozenset[str]] = {}
    if used_types:
        rows = await db.execute(
            select(RelationType.key, RelationType.attributes_schema).where(
                RelationType.key.in_(used_types)
            )
        )
        relation_keys = {
            key: cost_field_keys_from_relation_schema(schema) for key, schema in rows.all()
        }
    if not card_keys and not any(relation_keys.values()):
        return payload

    candidates: set[uuid.UUID] = set()
    for item in payload["items"]:
        candidates.add(uuid.UUID(item["id"]))
        for relation in item["relations"]:
            if relation_keys.get(relation["relation_type"]):
                candidates.add(uuid.UUID(_relation_source(item["id"], relation)))
    allowed = {
        str(card_id)
        for card_id in await PermissionService.card_ids_with_cost_access(db, user, candidates)
    }

    items = []
    for item in payload["items"]:
        relations = [
            relation
            if _relation_source(item["id"], relation) in allowed
            else {
                **relation,
                "attributes": without_cost_keys(
                    relation["attributes"], relation_keys.get(relation["relation_type"])
                ),
            }
            for relation in item["relations"]
        ]
        attributes = item["attributes"]
        if item["id"] not in allowed:
            attributes = without_cost_keys(attributes, card_keys)
        items.append({**item, "attributes": attributes, "relations": relations})
    return {**payload, "items": items}
