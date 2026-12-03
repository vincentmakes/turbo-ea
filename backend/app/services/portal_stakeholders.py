"""The Stakeholders filter on card-list web portals (discussion #1481).

Two audiences, two vocabularies:

- **The admin preset** (``filters.card_filters.stakeholderFilters``,
  ``{role key: [user id | "__empty__"]}``) is applied as SQL by
  ``portal_card_filters.stakeholder_role_conditions``. Only a caller who may
  see who is assigned to the portal's card type (``stakeholders.view`` for
  that type) may set, change or remove it. Anyone else is refused (403)
  when they send a different preset (``guard_stakeholder_preset``) or change
  the view or card type of a portal that holds one (``guard_scope_change``),
  and the stored value is carried over otherwise. Nor may they switch on the
  visitor stakeholder filter (``guard_visitor_stakeholder_filter``). The
  Stakeholders display toggle is not guarded here: any portal manager may
  show role and display name on the published tiles. The dialog's options
  come from ``filter_option_stakeholders``.
- **The anonymous visitor** never sees a user id. The public portal payload
  carries the type's roles (``stakeholder_roles``) whenever the page shows
  stakeholders, and the display names a visitor may pick
  (``stakeholder_options``) only when the admin ticked the ``subscribers``
  visitor filter. The visitor filters with ``stakeholderNames``, matched by
  display name (``portal_card_filters.stakeholder_name_conditions``), and
  only while the filter is ticked: it is never something a visitor adds
  through "Add filter", so an unticked portal ignores the parameter.
- **The admin API** returns the preset only to a caller who may see who is
  assigned to the portal's type; anyone else gets the portal without it and
  a count of the roles it names (``shape_admin_portals``). A preset sent in a
  malformed shape is refused (422, ``check_preset_shape``); one stored
  malformed fails closed (``portal_card_filters.UNUSABLE_PICK``).

Reads only; never commits.
"""

from __future__ import annotations

import copy
from collections.abc import Iterable, Mapping
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.user import User
from app.services import portal_card_filters
from app.services.permission_service import PermissionService
from app.services.portal_visibility import PortalVisibility
from app.services.stakeholder_filter_data import with_stakeholder_filter_data
from app.services.stakeholder_service import roles_for_type


def _is_role_key(key: object) -> bool:
    """A usable role key: a non-empty string. A malformed legacy role list
    may hold anything, an unhashable list included."""
    return isinstance(key, str) and bool(key)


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


def normalised_preset_filters(filters: object) -> object:
    """``filters`` with a present ``card_filters.stakeholderFilters`` in its
    normalised shape (``stored_stakeholder_preset``: ids canonical, an
    unusable value as ``UNUSABLE_PICK``), for the audit diff, so that only a
    change of what the page applies is logged. Anything else as is; the
    input is not modified."""
    if not isinstance(filters, dict):
        return filters
    cf = filters.get("card_filters")
    if not isinstance(cf, dict) or PRESET_KEY not in cf:
        return filters
    return {**filters, "card_filters": {**cf, PRESET_KEY: stored_stakeholder_preset(filters)}}


def check_preset_shape(filters: object) -> None:
    """Refuse (422) a body whose ``filters.card_filters.stakeholderFilters``
    is present and not an object of role key → list of strings
    (``portal_card_filters.stakeholder_preset_error``). Read as stored, a
    malformed preset fails closed; written, it is refused, never stored."""
    cf = filters.get("card_filters") if isinstance(filters, dict) else None
    if not isinstance(cf, dict) or PRESET_KEY not in cf:
        return
    error = portal_card_filters.stakeholder_preset_error(cf[PRESET_KEY])
    if error:
        raise HTTPException(422, error)


#: What an under-privileged caller is told when a change would touch the
#: stakeholder preset. Says nothing about who is assigned.
PRESET_LOCKED_MESSAGE = (
    "This portal has a stakeholder filter that you may not change: changing it, "
    "or the portal's view or card type, needs the permission to view who is "
    "assigned to cards of this type."
)
#: The same for the visitor stakeholder filter (``subscribers``).
VISITOR_FILTER_LOCKED_MESSAGE = (
    "You may not offer visitors the stakeholder filter: it needs the permission "
    "to view who is assigned to cards of this type."
)


def guard_stakeholder_preset(
    new_filters: object, stored_filters: object, *, may_set: bool, keep_stored: bool
) -> object:
    """``new_filters`` as a caller may write them.

    A caller who may see stakeholders on the portal's type (``may_set``)
    writes what they send. Anyone else cannot set, change or remove the
    stakeholder preset:

    - a NON-EMPTY preset in ``new_filters`` is refused with 403, even one
      equal to the stored preset: answering "same" with 200 and "different"
      with 403 would let the caller recover, pick by pick, the user ids the
      admin API withholds from them (``shape_admin_portals``). The dialog
      sends no preset for such a caller. Without the refusal a sent preset
      would be dropped silently and the page would publish more than the
      body asked for;
    - otherwise (no preset sent, or an empty one) the stored value is
      carried over when
      ``keep_stored`` (an update on the same card type), whatever else the
      body says: other card filters changed, no ``card_filters`` at all, or
      ``null``. So re-saving the portal never drops the preset.

    Changing the view or card type of a portal that holds a preset is refused
    before this runs (``guard_scope_change``).

    Pure: ``new_filters`` is not modified."""
    if may_set:
        return new_filters
    stored = stored_stakeholder_preset(stored_filters) if keep_stored else {}
    if stored_stakeholder_preset(new_filters):
        raise HTTPException(403, PRESET_LOCKED_MESSAGE)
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


def guard_scope_change(
    stored_filters: object, *, may_set: bool, changes_view: bool, changes_type: bool
) -> None:
    """Refuse (403) a caller who may not see stakeholders on the portal's
    STORED card type (``may_set``) a change of view or card type while the
    portal holds a stakeholder preset: either drops every card filter, the
    preset with them, so switching back would publish every card."""
    if may_set or not (changes_view or changes_type):
        return
    if stored_stakeholder_preset(stored_filters):
        raise HTTPException(403, PRESET_LOCKED_MESSAGE)


def _visitor_filter_keys(card_config: object) -> list[object]:
    listed = card_config.get("visitor_filters") if isinstance(card_config, dict) else None
    return listed if isinstance(listed, list) else []


def guard_visitor_stakeholder_filter(
    new_card_config: object, stored_card_config: object, *, may_set: bool
) -> None:
    """Refuse (403) a caller who may not see stakeholders on the portal's type
    (``may_set``) who INTRODUCES the stakeholder visitor filter
    (``subscribers`` in ``card_config.visitor_filters``): it publishes the
    names holding each role (``stakeholder_options``) and lets a visitor
    filter by them — and only a ticked filter does: a visitor can never add
    it, so on a portal where it is not ticked a ``stakeholderNames`` filter
    changes nothing (``portal_visibility.visitor_filter_lists``). Keeping it
    as stored, or removing it, is allowed. ``stored_card_config`` is ``None``
    on a create and on a change of card type, where the filter would
    introduce the new type's people: ``may_set`` is then judged on the new
    type and keeping the old type's tick counts as introducing it."""
    if may_set:
        return
    if VISITOR_FILTER_KEY in _visitor_filter_keys(
        new_card_config
    ) and VISITOR_FILTER_KEY not in _visitor_filter_keys(stored_card_config):
        raise HTTPException(403, VISITOR_FILTER_LOCKED_MESSAGE)


# ---------------------------------------------------------------------------
# The admin API's portal payload
# ---------------------------------------------------------------------------

#: The key of the admin payload counting the roles the stored preset names.
PRESET_ROLES_KEY = "stakeholder_preset_roles"


def without_preset(filters: object) -> object:
    """``filters`` with ``card_filters.stakeholderFilters`` taken out; the
    stored value itself is not modified."""
    if not isinstance(filters, dict):
        return filters
    cf = filters.get("card_filters")
    if not isinstance(cf, dict) or PRESET_KEY not in cf:
        return filters
    return {
        **filters,
        "card_filters": {k: v for k, v in cf.items() if k != PRESET_KEY},
    }


async def shape_admin_portals(
    db: AsyncSession, user: User, portals: Iterable[Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """The admin API's portal dicts as ``user`` may see them.

    Each gets ``stakeholder_preset_roles``: how many roles the stored preset
    names (``stored_stakeholder_preset``; 0 without one), so the dialog can
    say a stakeholder filter applies. The preset itself — user ids — is
    returned only to a caller with ``stakeholders.view`` on the portal's card
    type, who may see and change it; for anyone else
    ``filters.card_filters.stakeholderFilters`` is left out, as the dialog
    never shows it to them. The permission is read once per card type."""
    may_see: dict[object, bool] = {}
    out: list[dict[str, Any]] = []
    for portal in portals:
        shaped = dict(portal)
        filters = portal.get("filters")
        shaped[PRESET_ROLES_KEY] = len(stored_stakeholder_preset(filters))
        type_key = portal.get("card_type")
        if type_key not in may_see:
            may_see[type_key] = isinstance(type_key, str) and (
                await PermissionService.has_app_permission(
                    db, user, "stakeholders.view", card_type_key=type_key
                )
            )
        if not may_see[type_key]:
            shaped["filters"] = without_preset(filters)
        out.append(shaped)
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


async def _audit_role_labels(db: AsyncSession, type_key: str) -> dict[str, str]:
    """``{role key: label}`` for ``type_key``: what ``roles_for_type`` gives
    (its fallback roles included), then every definition row of the type,
    archived ones too — a preset keeps naming a role after it is archived."""
    labels = {
        r["key"]: r.get("label") or r["key"]
        for r in await roles_for_type(db, type_key)
        if isinstance(r, dict) and _is_role_key(r.get("key"))
    }
    rows = await db.execute(
        select(StakeholderRoleDefinition.key, StakeholderRoleDefinition.label).where(
            StakeholderRoleDefinition.card_type_key == type_key
        )
    )
    for key, label in rows.all():
        labels[key] = label or key
    return labels


def _raw_preset_values(filters: Any) -> list[str]:
    """Every string a snapshot's stored preset names, as stored (not
    canonicalised): the audit builder looks labels up by the stored value.
    Only called for ``filters`` that hold a preset (``stored_stakeholder_preset``
    is non-empty), so ``card_filters`` is an object carrying ``PRESET_KEY``."""
    picks = filters["card_filters"][PRESET_KEY]
    if not isinstance(picks, dict):
        return []
    return [
        v for vals in picks.values() if isinstance(vals, list) for v in vals if isinstance(v, str)
    ]


async def preset_audit_labels(
    db: AsyncSession, snapshots: Iterable[tuple[object, object]]
) -> tuple[list[dict[str, str]], dict[str, str]]:
    """``(role labels per snapshot, display name by user id)`` for the
    stakeholder presets of ``snapshots`` (``(card type key, filters)`` each).

    Each snapshot's roles are labelled from ITS OWN card type
    (``_audit_role_labels``, archived definitions included); ``{}`` for a
    snapshot without a preset. A user is keyed by every spelling the
    snapshots store (an id in upper case too) and by the canonical id; a
    user who no longer exists is left out, so the audit builder falls back to
    the stored value."""
    pairs = list(snapshots)
    by_type: dict[str, dict[str, str]] = {}
    roles: list[dict[str, str]] = []
    raw: list[str] = []
    for type_key, filters in pairs:
        if not stored_stakeholder_preset(filters) or not isinstance(type_key, str):
            roles.append({})
            continue
        if type_key not in by_type:
            by_type[type_key] = await _audit_role_labels(db, type_key)
        roles.append(by_type[type_key])
        raw.extend(_raw_preset_values(filters))
    ids = portal_card_filters.uuids(raw)
    users: dict[str, str] = {}
    if ids:
        rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
        names = {uid: name or str(uid) for uid, name in rows.all()}
        for value in raw:
            for uid in portal_card_filters.uuids([value]):
                if uid in names:
                    users[value] = names[uid]
                    users[str(uid)] = names[uid]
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
        # ``stakeholders.user_id`` is the one foreign key to ``users``: the ON
        # clause SQLAlchemy infers is that one.
        .join(User)
        .where(Stakeholder.role.in_(keys), Stakeholder.card_id.in_(published))
        .distinct()
    )
    out: dict[str, set[str]] = {}
    for role, name in rows.all():
        # A name that reads as the "(empty)" sentinel would be taken for it.
        if name and name != portal_card_filters.EMPTY_KEY:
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
    roles = [
        public_role(r)
        for r in await roles_for_type(db, card_type)
        if isinstance(r, dict) and _is_role_key(r.get("key"))
    ]
    out: dict[str, Any] = {"stakeholder_roles": roles}
    if VISITOR_FILTER_KEY in visibility.visitor_filters.shown:
        out["stakeholder_options"] = await public_stakeholder_options(
            db, card_type, filters, [r["key"] for r in roles]
        )
    return out
