"""What an importer may decide beside content.

``admin.import_workspace`` brings in content. What decides who may do what, or
who may read the workspace without an account, needs the key the route behind
its own page asks for, so a bundle can never do what its importer could not do
in the app. Every right is read once, before any section runs (:func:`import_rights`):
a role, a stakeholder or a permission map the bundle itself brings in cannot
answer for it.

The Roles, CardTypes, StakeholderRoles and Users sheets ask the flags in the
applier. The two generic entity sheets concerned get a gate here
(:func:`section_gate`), which ``apply_entity_section`` asks for every row.
"""

from __future__ import annotations

import uuid
from typing import Any, NamedTuple, Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.stakeholder import Stakeholder
from app.models.user import User
from app.services.permission_service import PermissionService
from app.services.portal_stakeholders import (
    VISITOR_FILTER_KEY,
    stored_stakeholder_preset,
    without_preset,
)
from app.services.portal_visibility import VISITOR_FILTERS_KEY
from app.services.stakeholder_service import roles_for_type

SHEET_STAKEHOLDERS = "Stakeholders"
SHEET_WEB_PORTALS = "WebPortals"


class TypeRight(NamedTuple):
    """One app-level right, and the card types that take it away again."""

    everywhere: bool
    denied_types: frozenset[str] = frozenset()

    def covers(self, type_key: str | None) -> bool:
        return self.everywhere and type_key not in self.denied_types


class StakeholderRight(NamedTuple):
    """Whose stakeholders the importer may set, as ``stakeholders.py`` decides
    it: ``stakeholders.manage`` on the card's type, or
    ``card.manage_stakeholders`` on the card itself."""

    everywhere: bool
    denied_types: frozenset[str] = frozenset()
    cards: frozenset[uuid.UUID] = frozenset()

    def covers(self, card_id: Any, type_key: str | None) -> bool:
        return card_id in self.cards or (self.everywhere and type_key not in self.denied_types)


class ImportRights(NamedTuple):
    roles: bool  # the Roles sheet: ``admin.roles``
    metamodel: bool  # per-type cells, stakeholder-role permissions: ``admin.metamodel``
    users: bool  # new accounts: ``admin.users``
    stakeholders: StakeholderRight  # who holds which role on a card
    portals: bool  # publishing a portal and its audience: ``web_portals.manage``
    see_stakeholders: TypeRight  # a portal's stakeholder filters: ``stakeholders.view``


async def import_rights(db: AsyncSession, user: User, sheets: set[str] | None) -> ImportRights:
    """The importer's own rights. A run over chosen ``sheets`` is a content pack:
    installing one is its own right, and the pack's sheets and columns are
    limited there."""
    if sheets is not None:
        return ImportRights(
            True, True, True, StakeholderRight(everywhere=True), True, TypeRight(everywhere=True)
        )
    return ImportRights(
        roles=await PermissionService.has_app_permission(db, user, "admin.roles"),
        metamodel=await PermissionService.has_app_permission(db, user, "admin.metamodel"),
        users=await PermissionService.has_app_permission(db, user, "admin.users"),
        stakeholders=await _stakeholder_right(db, user),
        portals=await PermissionService.has_app_permission(db, user, "web_portals.manage"),
        see_stakeholders=await _type_right(db, user, "stakeholders.view"),
    )


async def _type_right(db: AsyncSession, user: User, key: str) -> TypeRight:
    everywhere = await PermissionService.has_app_permission(db, user, key)
    denied: set[str] = set()
    if everywhere:
        for type_key in (await db.execute(select(CardType.key))).scalars().all():
            if not await PermissionService.has_app_permission(
                db, user, key, card_type_key=type_key
            ):
                denied.add(type_key)
    return TypeRight(everywhere, frozenset(denied))


async def _stakeholder_right(db: AsyncSession, user: User) -> StakeholderRight:
    everywhere, denied = await _type_right(db, user, "stakeholders.manage")
    # Only a card the importer already is a stakeholder of can give the right.
    own = await db.execute(
        select(Stakeholder.card_id, Card.type)
        .join(Card, Card.id == Stakeholder.card_id)
        .where(Stakeholder.user_id == user.id)
        .distinct()
    )
    cards = {
        card_id
        for card_id, type_key in own.all()
        if await PermissionService.has_card_permission(
            db, user, card_id, "card.manage_stakeholders", type_key=type_key
        )
    }
    return StakeholderRight(everywhere, denied, frozenset(cards))


class RowGate(Protocol):
    """Asked for every row of a section, with the row's import values and the
    stored row it matches."""

    def admit(self, kwargs: dict[str, Any], current: Any | None, sr: Any) -> bool:
        """Whether the row goes on. May change ``kwargs``; counts a row it stops."""
        ...

    def report(self, sr: Any) -> None:
        """Say what was held back, once the section has run."""
        ...


class StakeholderGate:
    """Assignments the importer could make on the card's own page, no others."""

    def __init__(
        self,
        right: StakeholderRight,
        card_types: dict[Any, str],
        held: set[tuple[Any, Any, Any]],
        roles: dict[str, set[Any]] | None,
    ) -> None:
        self.right = right
        self.card_types = card_types  # card id → type key
        self.held = held  # (card, user, role) the target already has
        self.roles = roles  # type key → assignable roles; ``None``: any
        self.refused = 0

    def admit(self, kwargs: dict[str, Any], current: Any | None, sr: Any) -> bool:
        if current is not None:
            return True  # never changed by an import
        card_id, role = kwargs["card_id"], kwargs["role"]
        if (card_id, kwargs["user_id"], role) in self.held:
            sr.skip("already_present")
            return False
        type_key = self.card_types.get(card_id)
        if not self.right.covers(card_id, type_key):
            self.refused += 1
            return False
        if self.roles is not None and role not in self.roles.get(type_key or "", set()):
            sr.conflict += 1
            sr.errors.append(
                f"{SHEET_STAKEHOLDERS}: {role!r} is not an active stakeholder role of "
                f"{type_key!r} — row skipped"
            )
            return False
        return True

    def report(self, sr: Any) -> None:
        if self.refused:
            sr.conflict += self.refused
            sr.errors.append(
                f"{SHEET_STAKEHOLDERS}: assigning stakeholders needs the permission to manage "
                f"stakeholders (stakeholders.manage) — {self.refused} row(s) skipped"
            )


# What a portal shows that is off unless its config says so: money, people and
# the cards linked to a process step.
_PORTAL_DISCLOSURES = (("ppm", "show_costs"), ("ppm", "show_people"), ("bpm", "show_element_links"))


def close_portal(kwargs: dict[str, Any]) -> bool:
    """Turn a new portal's row into a draft with the narrowest audience; returns
    whether that changed anything.

    Unpublished, behind single sign-on (a domain list the bundle gives stays: it
    only narrows that), and with costs, people, step links and the visitors'
    stakeholder filter (it lists names) off.
    """
    changed = bool(kwargs.get("is_published")) or kwargs.get("access_mode") != "sso"
    if kwargs.get("access_mode") != "sso":
        kwargs["allowed_email_domains"] = None
    kwargs["is_published"] = False
    kwargs["access_mode"] = "sso"
    config = kwargs.get("card_config")
    if isinstance(config, dict):
        config = dict(config)
        for block, flag in _PORTAL_DISCLOSURES:
            cells = config.get(block)
            if isinstance(cells, dict) and cells.get(flag):
                config[block] = {**cells, flag: False}
                changed = True
        kwargs["card_config"] = config
    return _drop_visitor_stakeholders(kwargs) or changed


def _drop_visitor_stakeholders(kwargs: dict[str, Any]) -> bool:
    """Take the visitors' stakeholder filter out of a portal's row; returns
    whether it was there."""
    config = kwargs.get("card_config")
    if not isinstance(config, dict):
        return False
    listed = config.get(VISITOR_FILTERS_KEY)
    if not isinstance(listed, list) or VISITOR_FILTER_KEY not in listed:
        return False
    kept = [key for key in listed if key != VISITOR_FILTER_KEY]
    kwargs["card_config"] = {**config, VISITOR_FILTERS_KEY: kept}
    return True


def drop_stakeholder_filters(kwargs: dict[str, Any]) -> bool:
    """Take out what the portal routes refuse (403) from someone who may not see
    who is assigned to the portal's card type: the stakeholder preset and the
    visitors' stakeholder filter. Returns whether there was either.

    The preset narrows the page, so without it the page would show cards the
    bundle's never did: such a portal lands unpublished.
    """
    dropped = _drop_visitor_stakeholders(kwargs)
    filters = kwargs.get("filters")
    if stored_stakeholder_preset(filters):
        kwargs["filters"] = without_preset(filters)
        kwargs["is_published"] = False
        dropped = True
    return dropped


class PortalGate:
    """New portals, as far as the importer could have made them: without the
    right to manage portals one lands closed (:func:`close_portal`), without the
    right to see a type's stakeholders it lands without the filters naming them
    (:func:`drop_stakeholder_filters`). A stored one is never changed."""

    def __init__(self, may_manage: bool, see_stakeholders: TypeRight) -> None:
        self.may_manage = may_manage
        self.see_stakeholders = see_stakeholders
        self.closed = 0
        self.unfiltered = 0

    def admit(self, kwargs: dict[str, Any], current: Any | None, sr: Any) -> bool:
        if current is not None:
            return True  # its settings are never changed by an import
        if not self.see_stakeholders.covers(kwargs.get("card_type")):
            self.unfiltered += drop_stakeholder_filters(kwargs)
        if not self.may_manage:
            self.closed += close_portal(kwargs)
        return True

    def report(self, sr: Any) -> None:
        if self.closed:
            sr.conflict += self.closed
            sr.errors.append(
                f"{SHEET_WEB_PORTALS}: publishing a portal and choosing who may open it needs "
                f"the permission to manage web portals (web_portals.manage) — {self.closed} "
                "portal(s) imported as closed drafts"
            )
        if self.unfiltered:
            sr.conflict += self.unfiltered
            sr.errors.append(
                f"{SHEET_WEB_PORTALS}: a portal's stakeholder filters need the permission to view "
                f"stakeholders of its card type (stakeholders.view) — {self.unfiltered} portal(s) "
                "imported without them, unpublished where the filter limited the cards shown"
            )


async def section_gate(db: AsyncSession, sheet: str, rights: ImportRights) -> RowGate | None:
    """The gate of one entity sheet, ``None`` when the importer needs none."""
    if sheet == SHEET_WEB_PORTALS:
        see = rights.see_stakeholders
        if rights.portals and see.everywhere and not see.denied_types:
            return None
        return PortalGate(rights.portals, see)
    if sheet != SHEET_STAKEHOLDERS:
        return None
    right = rights.stakeholders
    if right.everywhere and not right.denied_types and rights.metamodel:
        return None
    card_types: dict[Any, str] = {
        card_id: type_key for card_id, type_key in (await db.execute(select(Card.id, Card.type)))
    }
    stored = await db.execute(select(Stakeholder.card_id, Stakeholder.user_id, Stakeholder.role))
    # Whoever may define roles may hand out any; for anyone else only what the
    # card's own picker offers, as in ``stakeholders.py``.
    roles = (
        None
        if rights.metamodel
        else {
            type_key: {r.get("key") for r in await roles_for_type(db, type_key)}
            for type_key in set(card_types.values())
        }
    )
    return StakeholderGate(right, card_types, {tuple(row) for row in stored.all()}, roles)
