"""Who holds which stakeholder role on the cards of a portfolio-style payload,
for the reports' and the PPM board's Stakeholders filter.

Attached AFTER a route's own reshaping (``roadmap_from_portfolio``,
``card_filter_payload``), from the ids of the items already in the payload, so
it inherits the payload's read scope: a person who only holds a role on a card
the reader does not get is never named.

Three keys are added:

- per item ``stakeholders``: ``{role_key: [user_id, ...]}`` (only the roles
  ``stakeholder_service.roles_for_type`` returns for the type: its active
  definitions, or — for a type with none — its legacy role list, else the two
  default roles; an item with nobody gets ``{}``);
- ``stakeholder_roles``: those same roles, in their order, trimmed to
  ``{key, label, translations}``;
- ``stakeholder_people``: everyone named in the items, ``{id, display_name}``
  only, sorted by display name then id.

A reader without ``stakeholders.view`` on the type gets the payload unchanged,
the three keys absent: that absence is the client's signal that there is no
Stakeholders filter for them.
"""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.stakeholder import Stakeholder
from app.models.user import User
from app.services.permission_service import PermissionService
from app.services.stakeholder_service import roles_for_type

# One stakeholder assignment: (card id, role key, user id, display name).
Assignment = tuple[str, str, str, str]


async def load_stakeholder_assignments(db: AsyncSession, type_key: str) -> list[Assignment]:
    """Every stakeholder row on the ACTIVE cards of ``type_key``, with the
    holder's display name. Filtered to the payload's items by the caller, so the
    query never carries a list of thousands of ids. Reads only."""
    rows = await db.execute(
        select(Stakeholder.card_id, Stakeholder.role, User.id, User.display_name)
        .join(Card, Card.id == Stakeholder.card_id)
        .join(User, User.id == Stakeholder.user_id)
        .where(Card.type == type_key, Card.status == "ACTIVE")
    )
    return [
        (str(card_id), role, str(user_id), display_name or "")
        for card_id, role, user_id, display_name in rows.all()
    ]


def attach_stakeholder_filter_data(
    payload: dict, roles: list[dict], assignments: Iterable[Assignment]
) -> dict:
    """``payload`` with the three stakeholder keys added. Pure.

    ``roles`` are what ``roles_for_type`` returns for the type (an entry that
    is not an object, or whose key is not a non-empty string, is skipped — a
    malformed legacy list);
    an assignment whose role is not among them, or whose card is not an item
    of the payload, is left out of the items and of the people list.
    """
    usable_roles = [
        r for r in roles if isinstance(r, dict) and isinstance(r.get("key"), str) and r["key"]
    ]
    known_roles = {r["key"] for r in usable_roles}
    item_ids = {item["id"] for item in payload["items"]}
    holders: dict[str, dict[str, list[str]]] = {}
    people: dict[str, str] = {}
    for card_id, role, user_id, display_name in assignments:
        if card_id not in item_ids or role not in known_roles:
            continue
        users = holders.setdefault(card_id, {}).setdefault(role, [])
        if user_id not in users:
            users.append(user_id)
        people[user_id] = display_name
    items = [
        {
            **item,
            "stakeholders": {
                role: sorted(users) for role, users in holders.get(item["id"], {}).items()
            },
        }
        for item in payload["items"]
    ]
    return {
        **payload,
        "items": items,
        "stakeholder_roles": [
            {
                "key": r["key"],
                "label": r.get("label") or r["key"],
                "translations": r.get("translations") or {},
            }
            for r in usable_roles
        ],
        "stakeholder_people": [
            {"id": user_id, "display_name": name}
            for user_id, name in sorted(people.items(), key=lambda p: (p[1].casefold(), p[0]))
        ],
    }


async def with_stakeholder_filter_data(
    db: AsyncSession, user: User, payload: dict, type_key: str
) -> dict:
    """The route-facing wrapper: ``payload`` unchanged unless ``user`` may see
    who is assigned to the type's cards (``stakeholders.view``, per-type
    overrides honoured), otherwise with the stakeholder keys attached."""
    if not await PermissionService.has_app_permission(
        db, user, "stakeholders.view", card_type_key=type_key
    ):
        return payload
    roles = await roles_for_type(db, type_key)
    assignments = await load_stakeholder_assignments(db, type_key)
    return attach_stakeholder_filter_data(payload, roles, assignments)
