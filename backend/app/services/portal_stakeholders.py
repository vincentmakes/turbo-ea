"""The Stakeholders filter on card-list web portals (discussion #1481).

Two audiences, two vocabularies:

- **The admin preset** (``filters.card_filters.stakeholderFilters``,
  ``{role key: [user id | "__empty__"]}``) is applied as SQL by
  ``portal_card_filters.stakeholder_role_conditions``. Only a caller who may
  see who is assigned to the portal's card type (``stakeholders.view`` for
  that type) may set or change it: ``guard_stakeholder_preset`` keeps the
  stored value for anyone else. The dialog's options come from
  ``filter_option_stakeholders``.
- **The anonymous visitor** never sees a user id. The public portal payload
  carries the type's roles (``stakeholder_roles``) whenever the page shows
  stakeholders, and the display names a visitor may pick
  (``stakeholder_options``) only when the admin ticked the ``subscribers``
  visitor filter. The visitor filters with ``stakeholderNames``, matched by
  display name (``portal_card_filters.stakeholder_name_conditions``).

Reads only; never commits.
"""

from __future__ import annotations

import copy
from collections.abc import Iterable, Mapping
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.stakeholder import Stakeholder
from app.models.user import User
from app.services import portal_card_filters
from app.services.portal_visibility import PortalVisibility
from app.services.stakeholder_filter_data import with_stakeholder_filter_data
from app.services.stakeholder_service import roles_for_type

#: The preset's key inside ``filters.card_filters``.
PRESET_KEY = "stakeholderFilters"
#: The visitor-filter token (the Stakeholders built-in's toggle key).
VISITOR_FILTER_KEY = "subscribers"


# ---------------------------------------------------------------------------
# The admin preset: who may change it
# ---------------------------------------------------------------------------


def stored_stakeholder_preset(filters: object) -> dict[str, list[str]]:
    """The stakeholder picks a portal's stored ``filters`` hold, normalised;
    ``{}`` when there are none."""
    cf = filters.get("card_filters") if isinstance(filters, dict) else None
    normalised = portal_card_filters.normalise_card_filters(cf)
    return normalised[PRESET_KEY] if normalised else {}


def guard_stakeholder_preset(
    new_filters: object, stored_filters: object, *, may_set: bool, keep_stored: bool
) -> object:
    """``new_filters`` as a caller may write them.

    A caller who may see stakeholders on the portal's type (``may_set``)
    writes what they send. Anyone else cannot touch the stakeholder preset:
    its stored value is carried over whatever ``new_filters`` say — a body
    whose other card filters changed, one with no ``card_filters`` at all, or
    ``null`` — when ``keep_stored`` (an update on the same card type), and is
    stripped otherwise (a create, or a card type change, which drops the
    preset as it drops every other card filter). Without this, such an admin
    re-saving the portal would silently drop the preset and publish every
    card, or could probe who holds which role through the public count.

    Pure: ``new_filters`` is not modified."""
    if may_set:
        return new_filters
    stored = stored_stakeholder_preset(stored_filters) if keep_stored else {}
    out = copy.deepcopy(new_filters) if isinstance(new_filters, dict) else {}
    cf = out.get("card_filters")
    if isinstance(cf, dict):
        cf.pop(PRESET_KEY, None)
        if stored:
            cf[PRESET_KEY] = stored
    elif stored:
        out["card_filters"] = {PRESET_KEY: stored}
    if not isinstance(new_filters, dict) and not out:
        return new_filters
    return out


# ---------------------------------------------------------------------------
# The admin dialog's options
# ---------------------------------------------------------------------------


def holders_by_role(items: Iterable[Mapping[str, Any]]) -> dict[str, list[str]]:
    """``{role key: [user id, ...]}``: everyone holding each role on at least
    one of ``items`` (each carrying stage 1's ``stakeholders`` map), sorted
    and deduplicated. A role nobody holds is left out."""
    out: dict[str, set[str]] = {}
    for item in items:
        for role, users in (item.get("stakeholders") or {}).items():
            if users:
                out.setdefault(role, set()).update(users)
    return {role: sorted(users) for role, users in sorted(out.items())}


async def filter_option_stakeholders(
    db: AsyncSession, user: User, type_key: str, items: list[dict]
) -> dict[str, Any]:
    """What ``GET /web-portals/filter-options`` adds for the Stakeholders row:
    ``stakeholder_roles`` (``{key, label, translations}``),
    ``stakeholder_people`` (``{id, display_name}``) and
    ``stakeholder_holders`` (``holders_by_role`` over ``items``, the cards the
    caller may read). ``{}`` — no key at all — for a caller without
    ``stakeholders.view`` on the type."""
    shaped = await with_stakeholder_filter_data(
        db, user, {"items": [{"id": item["id"]} for item in items]}, type_key
    )
    if "stakeholder_roles" not in shaped:
        return {}
    return {
        "stakeholder_roles": shaped["stakeholder_roles"],
        "stakeholder_people": shaped["stakeholder_people"],
        "stakeholder_holders": holders_by_role(shaped["items"]),
    }


# ---------------------------------------------------------------------------
# Audit labels
# ---------------------------------------------------------------------------


async def preset_audit_labels(
    db: AsyncSession, type_keys: Iterable[str], filters: Iterable[object]
) -> tuple[dict[str, str], dict[str, str]]:
    """``(role label by role key, display name by user id)`` for every pick
    the snapshots' stakeholder presets name. A user who no longer exists is
    left out, so the audit builder falls back to the stored value."""
    presets = [stored_stakeholder_preset(f) for f in filters]
    if not any(presets):
        return {}, {}
    roles: dict[str, str] = {}
    for type_key in sorted(set(type_keys)):
        for role in await roles_for_type(db, type_key):
            if isinstance(role.get("key"), str):
                roles.setdefault(role["key"], role.get("label") or role["key"])
    ids = portal_card_filters.uuids(v for p in presets for vals in p.values() for v in vals)
    users: dict[str, str] = {}
    if ids:
        rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
        users = {str(uid): name or str(uid) for uid, name in rows.all()}
    return roles, users


# ---------------------------------------------------------------------------
# The public page
# ---------------------------------------------------------------------------


def public_role(role: Mapping[str, Any]) -> dict[str, Any]:
    """A role as an anonymous visitor may see it: key, label, translations."""
    return {
        "key": role["key"],
        "label": role.get("label") or role["key"],
        "translations": role.get("translations") or {},
    }


async def public_stakeholder_options(
    db: AsyncSession, card_type: str, filters: object, role_keys: Iterable[str]
) -> dict[str, list[str]]:
    """``{role key: [display name, ...]}``: the people holding each role on
    an ACTIVE card of ``card_type`` that the portal's preset publishes
    (``preset_conditions``, as ``/relation-options`` narrows). Display names
    only — never an id or an email — sorted and deduplicated; a role nobody
    holds there is left out."""
    keys = list(role_keys)
    if not keys:
        return {}
    published = select(Card.id).where(
        Card.type == card_type,
        Card.status == "ACTIVE",
        *await portal_card_filters.preset_conditions(db, card_type, filters),
    )
    rows = await db.execute(
        select(Stakeholder.role, User.display_name)
        .join(User, User.id == Stakeholder.user_id)
        .where(Stakeholder.role.in_(keys), Stakeholder.card_id.in_(published))
        .distinct()
    )
    out: dict[str, set[str]] = {}
    for role, name in rows.all():
        if name:
            out.setdefault(role, set()).add(name)
    return {
        role: sorted(names, key=lambda n: (n.casefold(), n)) for role, names in sorted(out.items())
    }


async def public_stakeholder_payload(
    db: AsyncSession, card_type: str, filters: object, visibility: PortalVisibility
) -> dict[str, Any]:
    """The keys ``GET /web-portals/public/{slug}`` adds for stakeholders:
    nothing when the page hides them; ``stakeholder_roles`` when it shows
    them; ``stakeholder_options`` too when the admin ticked the visitor
    filter (``subscribers`` in ``visitor_filters.shown``)."""
    if not visibility.shows_built_in("stakeholders"):
        return {}
    roles = [public_role(r) for r in await roles_for_type(db, card_type) if r.get("key")]
    out: dict[str, Any] = {"stakeholder_roles": roles}
    if VISITOR_FILTER_KEY in visibility.visitor_filters.shown:
        out["stakeholder_options"] = await public_stakeholder_options(
            db, card_type, filters, [r["key"] for r in roles]
        )
    return out
