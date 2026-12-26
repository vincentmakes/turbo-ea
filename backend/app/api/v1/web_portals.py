from __future__ import annotations

import copy
import logging
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.api.v1.auth import _is_secure_request
from app.core.rate_limit import limiter
from app.core.security import create_portal_token, decode_portal_token, portal_token_matches
from app.database import get_db
from app.models.app_settings import AppSettings
from app.models.card import Card
from app.models.card_logo import CardLogo
from app.models.card_type import CardType
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder import Stakeholder
from app.models.tag import CardTag, Tag, TagGroup
from app.models.user import User
from app.models.web_portal import WebPortal
from app.schemas.bpm_public import BpmPublicFlow, BpmPublicProcessMap
from app.schemas.common import WebPortalCreate, WebPortalUpdate
from app.schemas.ppm_public import PpmPublicPortfolio
from app.services import (
    audit_changes,
    audit_labels,
    audit_log,
    portal_card_filters,
    portal_stakeholders,
    portal_visibility,
    sso_service,
)
from app.services import ppm_portfolio_service as ppm_portfolio
from app.services import process_map_service as process_map
from app.services.card_read_scope import CardReadScope
from app.services.cost_field_filter import cost_field_keys_from_card_schema
from app.services.lifecycle import lifecycle_in_effect_sql
from app.services.permission_service import PermissionService
from app.services.portfolio_payload import build_portfolio_payload
from app.services.public_access import (
    PUBLIC_ACCESS_COOKIE,
    build_sso_gate_config,
    resolve_sso_visitor_email,
    set_access_cookie,
)

router = APIRouter(prefix="/web-portals", tags=["web-portals"])
logger = logging.getLogger(__name__)

_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_ACCESS_MODES = ("public", "sso")

# Which board a portal publishes. "cards" is the card-list grid every portal
# rendered before this existed; "ppm_portfolio" is the read-only PPM portfolio
# board, always scoped to Initiative cards; "process_navigator" is the read-only
# Process House, always scoped to BusinessProcess cards.
_VIEWS = ("cards", "ppm_portfolio", "process_navigator")
PPM_PORTAL_CARD_TYPE = "Initiative"
BPM_PORTAL_CARD_TYPE = "BusinessProcess"

# The card type each non-"cards" view is pinned to. Pinning happens in
# ``_validate_view`` rather than at the call sites so ``update_portal``'s bare
# ``setattr`` loop can never repoint a board portal at another type.
_VIEW_CARD_TYPES = {
    "ppm_portfolio": PPM_PORTAL_CARD_TYPE,
    "process_navigator": BPM_PORTAL_CARD_TYPE,
}

# Ephemeral portal-session cookie. Path-scoped per portal (see
# ``_portal_cookie_path``) so a visitor's session for one portal is never sent
# to another and never clobbers it.
PORTAL_COOKIE = PUBLIC_ACCESS_COOKIE


def _portal_cookie_path(slug: str) -> str:
    return f"/api/v1/web-portals/public/{slug}"


def _set_portal_cookie(response: Response, token: str, *, slug: str, secure: bool) -> None:
    """Set the httpOnly, per-portal session cookie (see ``public_access``)."""
    set_access_cookie(response, token, path=_portal_cookie_path(slug), secure=secure)


async def _validate_access(
    db: AsyncSession, access_mode: str | None, allowed_email_domains: list[str] | None
) -> tuple[str, list[str] | None]:
    """Normalise + validate the portal access config.

    Returns ``(mode, domains)``. ``domains`` is a cleaned lowercase list for
    ``sso`` mode, or ``None`` (public mode always yields ``None``). Rejects an
    ``sso`` mode when org SSO is not enabled.
    """
    mode = access_mode or "public"
    if mode not in _ACCESS_MODES:
        raise HTTPException(400, f"Invalid access_mode: {mode!r}")
    if mode != "sso":
        return mode, None
    sso = await sso_service.get_sso_config(db)
    if not sso.get("enabled"):
        raise HTTPException(
            400,
            "SSO is not enabled. Configure single sign-on before creating an SSO-gated portal.",
        )
    domains = None
    if allowed_email_domains:
        cleaned = [d.lower().strip() for d in allowed_email_domains if d and d.strip()]
        domains = cleaned or None
    return mode, domains


async def _module_enabled(db: AsyncSession, key: str, default: bool) -> bool:
    """Whether an optional module is switched on for this instance.

    The default differs per module and is not cosmetic: ``ppmEnabled`` is opt-in
    (absent means off) while ``bpmEnabled`` is opt-out (absent means on, matching
    ``GET /settings/bpm-enabled``). Getting the BPM default backwards would make
    navigator portals uncreatable on every install that never touched the toggle.
    """
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    return bool(((row.general_settings if row else None) or {}).get(key, default))


async def _ppm_enabled(db: AsyncSession) -> bool:
    """Whether the PPM module is switched on for this instance."""
    return await _module_enabled(db, "ppmEnabled", False)


async def _bpm_enabled(db: AsyncSession) -> bool:
    """Whether the BPM module is switched on for this instance."""
    return await _module_enabled(db, "bpmEnabled", True)


# The optional module behind each board view. A card list belongs to no module,
# whatever its card type, so "cards" has no entry.
_VIEW_MODULES = {
    "ppm_portfolio": _ppm_enabled,
    "process_navigator": _bpm_enabled,
}


async def _validate_view(
    db: AsyncSession, view: str | None, card_type: str | None
) -> tuple[str, str | None]:
    """Normalise + validate the portal view, returning ``(view, card_type)``.

    A board portal is always scoped to one card type, so the card type is pinned
    rather than trusted from the request — the filters, subtype picker and tag
    picker downstream all key off it.
    """
    v = view or "cards"
    if v not in _VIEWS:
        raise HTTPException(400, f"Invalid view: {v!r}")
    if v == "cards":
        return v, card_type
    if v == "ppm_portfolio" and not await _ppm_enabled(db):
        raise HTTPException(
            400,
            "The PPM module is not enabled. Enable it before creating a portfolio portal.",
        )
    if v == "process_navigator" and not await _bpm_enabled(db):
        raise HTTPException(
            400,
            "The BPM module is not enabled. Enable it before creating a process portal.",
        )
    return v, _VIEW_CARD_TYPES[v]


def _normalise_filters(filters: object, view: str) -> object:
    """A portal's ``filters`` as stored: ``card_filters`` (the shared card
    filter set) only on a card-list portal, only in its canonical shape and
    only when it says something — an empty one would otherwise sit beside a
    legacy preset it does not replace. A board portal has its own scope and
    never reads it."""
    if not isinstance(filters, dict) or "card_filters" not in filters:
        return filters
    out = dict(filters)
    card_filters = portal_card_filters.normalise_card_filters(out.pop("card_filters"))
    if (
        view == "cards"
        and card_filters is not None
        and (
            portal_card_filters.has_active_card_filters(card_filters)
            or card_filters["includeDescendants"]
        )
    ):
        out["card_filters"] = card_filters
    return out


async def _may_set_stakeholder_preset(db: AsyncSession, user: User, card_type: str) -> bool:
    """May ``user`` set a portal's stakeholder preset for ``card_type``? Only
    with ``stakeholders.view`` on that type: the preset names who holds what."""
    return await PermissionService.has_app_permission(
        db, user, "stakeholders.view", card_type_key=card_type
    )


def _normalise_card_config(card_config: object, view: str) -> object:
    """``card_config`` with its visitor filter settings normalised
    (``portal_visibility.normalise_visitor_filter_config``); a malformed
    setting is a 422."""
    try:
        return portal_visibility.normalise_visitor_filter_config(card_config, view)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


def _portal_to_dict(p: WebPortal) -> dict:
    return {
        "id": str(p.id),
        "name": p.name,
        "slug": p.slug,
        "description": p.description,
        "card_type": p.card_type,
        "filters": p.filters,
        "display_fields": p.display_fields,
        "card_config": p.card_config,
        "is_published": p.is_published,
        "view": p.view or "cards",
        "access_mode": p.access_mode or "public",
        "allowed_email_domains": p.allowed_email_domains,
        "created_by": str(p.created_by) if p.created_by else None,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


async def _portal_response(db: AsyncSession, user: User, p: WebPortal) -> dict:
    """One portal as ``user`` may see it (``shape_admin_portals``)."""
    [shaped] = await portal_stakeholders.shape_admin_portals(db, user, [_portal_to_dict(p)])
    return shaped


# ── Admin CRUD (auth required) ──────────────────────────────────────────


@router.get("")
async def list_portals(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "web_portals.manage")
    result = await db.execute(select(WebPortal).order_by(WebPortal.created_at.desc()))
    # The stakeholder preset (user ids) only for a caller who may see who is
    # assigned to each portal's card type; a role count for everyone.
    return await portal_stakeholders.shape_admin_portals(
        db, user, [_portal_to_dict(p) for p in result.scalars().all()]
    )


# A portal is public exposure of inventory data, so every create / edit /
# delete is an ``admin.web_portal.*`` row in the Security log. Exposure-shaping
# columns are diffed as old/new pairs (the card type by its label); the
# configuration blobs become semantic change items — a filter's subtypes and
# tags by label, a per-item exposure switch by the item's label — and the
# description is kept as text, clipped.
_PORTAL_AUDIT_FIELDS = (
    "name",
    "slug",
    "card_type",
    "is_published",
    "view",
    "access_mode",
    "allowed_email_domains",
)
_PORTAL_AUDIT_BLOBS = ("filters", "display_fields", "card_config")


def _portal_audit_snapshot(portal: WebPortal) -> dict:
    snap = {f: getattr(portal, f) for f in _PORTAL_AUDIT_FIELDS}
    snap["description"] = portal.description
    for f in _PORTAL_AUDIT_BLOBS:
        snap[f] = copy.deepcopy(getattr(portal, f))
    # The stakeholder preset as the page reads it, on both sides of a diff:
    # re-writing a stored value in its canonical shape is not a change.
    snap["filters"] = portal_stakeholders.normalised_preset_filters(snap["filters"])
    return snap


def _clip_text(value: object) -> object:
    """A long string clipped (``audit_labels.clip_text``); anything else as is."""
    return audit_labels.clip_text(value) if isinstance(value, str) else value


@dataclass
class _PortalAuditLabels:
    """Display names for the keys a portal stores."""

    types: dict[str, str] = field(default_factory=dict)
    subtypes: dict[str, str] = field(default_factory=dict)
    tags: dict[str, str] = field(default_factory=dict)
    fields: dict[str, str] = field(default_factory=dict)
    relations: dict[str, str] = field(default_factory=dict)
    #: The shared card filter set: a related card's name by id, a facet's
    #: label by its key, an option's label by ``<facet key>:<option key>``.
    cards: dict[str, str] = field(default_factory=dict)
    facets: dict[str, str] = field(default_factory=dict)
    options: dict[str, str] = field(default_factory=dict)
    #: A picked tag's group id, by tag id.
    tag_groups: dict[str, str] = field(default_factory=dict)
    #: The stakeholder preset: a role's label by role key, one map per
    #: snapshot (each from its own card type), and a person's display name by
    #: user id — maps of their own (a role key can equal a field key).
    stakeholder_roles: list[dict[str, str]] = field(default_factory=list)
    users: dict[str, str] = field(default_factory=dict)

    def type_label(self, key: object) -> object:
        return self.types.get(key, key) if isinstance(key, str) else key

    def field_labels(self, keys: object) -> object:
        if not isinstance(keys, list):
            return keys
        return [self.fields.get(k, k) if isinstance(k, str) else k for k in keys]

    def item_labels(self) -> dict[str, str]:
        """``card_config.toggles`` / ``visitor_filters`` key → label: a field
        key (bare or ``field:<key>``) → its label, ``rel:<key>`` → the relation
        type's label; a built-in property and ``subtype`` keep their key, a
        code the Security log translates."""
        labels = dict(self.fields)
        labels.update({f"field:{k}": v for k, v in self.fields.items()})
        labels.update({f"rel:{k}": v for k, v in self.relations.items()})
        labels.update({k: k for k in portal_visibility.BUILT_IN_TOGGLES.values()})
        # A visitor filter on the subtype: a code the Security log translates.
        labels["subtype"] = "subtype"
        return labels


def _schema_field_labels(fields_schema: object) -> dict[str, str]:
    out: dict[str, str] = {}
    for section in fields_schema if isinstance(fields_schema, list) else []:
        if not isinstance(section, dict):
            continue
        for f in section.get("fields") or []:
            if isinstance(f, dict) and isinstance(f.get("key"), str):
                out.setdefault(f["key"], f.get("label") or f["key"])
    return out


def _filter_tag_ids(*filters: object) -> set[uuid.UUID]:
    ids: set[uuid.UUID] = set()
    for value in filters:
        if not isinstance(value, dict):
            continue
        # The same reading the audit items make: card filters' tags when the
        # portal has card filters, the legacy ``tag_ids`` otherwise.
        card_filters = value.get("card_filters")
        if isinstance(card_filters, dict):
            raw = card_filters.get("tagFilterIds")
        else:
            raw = value.get("tag_ids")
        for tag_id in raw if isinstance(raw, list) else []:
            try:
                ids.add(uuid.UUID(str(tag_id)))
            except ValueError:
                continue
    return ids


def _card_filter_values(*filters: object) -> list[dict]:
    """Each snapshot's ``card_filters``, normalised; absent ones skipped."""
    out = []
    for value in filters:
        raw = value.get("card_filters") if isinstance(value, dict) else None
        cf = portal_card_filters.normalise_card_filters(raw)
        if cf is not None:
            out.append(cf)
    return out


def _option_labels(prefix: str, fdef: dict) -> dict[str, str]:
    return {
        f"{prefix}:{o['key']}": o.get("label") or o["key"]
        for o in fdef.get("options") or []
        if isinstance(o, dict) and isinstance(o.get("key"), str)
    }


async def _card_filter_labels(
    db: AsyncSession, labels: _PortalAuditLabels, portal_types: set, values: list[dict]
) -> None:
    """Fill ``labels.cards`` / ``facets`` / ``options`` for every pick the
    snapshots' card filters name, a few queries in all."""
    rel_keys = {k for cf in values for k in cf["relationFilters"]}
    sub_keys = {k for cf in values for k in cf["relSubtypeFilters"]}
    bare = {portal_card_filters.parse_side_key(k)[0] for k in rel_keys}
    bare |= {k.partition("::")[0] for k in sub_keys}
    rows = await db.execute(select(RelationType).where(RelationType.key.in_(bare)))
    rts = {rt.key: rt for rt in rows.scalars().all()}

    def verb(rt: RelationType, is_source: bool | None) -> str:
        if is_source is None:
            is_source = rt.source_type_key in portal_types
        return (rt.label if is_source else rt.reverse_label) or rt.label or rt.key

    type_keys = {k for k in rel_keys if portal_card_filters.parse_side_key(k)[0] not in rts}
    if type_keys - set(labels.types):
        rows = await db.execute(
            select(CardType.key, CardType.label).where(CardType.key.in_(type_keys))
        )
        labels.types.update({key: label or key for key, label in rows.all()})
    # A key with no label is left out: the audit builder falls back to the key.
    for key in rel_keys:
        rel_key, is_source = portal_card_filters.parse_side_key(key)
        rt = rts.get(rel_key)
        if rt:
            labels.facets[key] = verb(rt, is_source)
        elif key in labels.types:
            labels.facets[key] = labels.types[key]
    for composite in sub_keys:
        rel_key, _, field_key = composite.partition("::")
        rt = rts.get(rel_key)
        fdef = next(
            (
                f
                for f in (rt.attributes_schema if rt else None) or []
                if isinstance(f, dict) and f.get("key") == field_key
            ),
            {},
        )
        rel_label = verb(rt, None) if rt else rel_key
        labels.facets[composite] = f"{rel_label} · {fdef.get('label') or field_key}"
        labels.options.update(_option_labels(composite, fdef))
    for cf in values:
        for key in (*cf["attrFilters"], *cf["attrConditions"]):
            if key in labels.fields:
                labels.facets[key] = labels.fields[key]

    card_ids = portal_card_filters.uuids(
        v for cf in values for vals in cf["relationFilters"].values() for v in vals
    )
    if card_ids:
        rows = await db.execute(select(Card.id, Card.name).where(Card.id.in_(card_ids)))
        labels.cards = {str(card_id): name for card_id, name in rows.all()}


def _toggle_relation_keys(*configs: object) -> set[str]:
    keys: set[str] = set()
    for config in configs:
        listed = config.get("visitor_filters") if isinstance(config, dict) else None
        keys.update(
            k.removeprefix("rel:")
            for k in [
                *portal_visibility.portal_toggles(config),
                *(listed if isinstance(listed, list) else []),
            ]
            if isinstance(k, str) and k.startswith("rel:")
        )
    return keys


async def _portal_audit_labels(db: AsyncSession, *snapshots: dict) -> _PortalAuditLabels:
    """Resolve every key the snapshots name to its label, one query per kind."""
    labels = _PortalAuditLabels()
    type_keys = {s.get("card_type") for s in snapshots} - {None}
    if type_keys:
        rows = await db.execute(select(CardType).where(CardType.key.in_(type_keys)))
        for ct in rows.scalars().all():
            labels.types[ct.key] = ct.label or ct.key
            for sub in ct.subtypes or []:
                if isinstance(sub, dict) and isinstance(sub.get("key"), str):
                    labels.subtypes.setdefault(sub["key"], sub.get("label") or sub["key"])
            for key, label in _schema_field_labels(ct.fields_schema).items():
                labels.fields.setdefault(key, label)
            for section in ct.fields_schema or []:
                if not isinstance(section, dict):
                    continue
                for fdef in section.get("fields") or []:
                    if isinstance(fdef, dict) and isinstance(fdef.get("key"), str):
                        labels.options.update(_option_labels(fdef["key"], fdef))
    filter_values = _card_filter_values(*(s.get("filters") for s in snapshots))
    if filter_values:
        await _card_filter_labels(db, labels, type_keys, filter_values)
    labels.stakeholder_roles, labels.users = await portal_stakeholders.preset_audit_labels(
        db, [(s.get("card_type"), s.get("filters")) for s in snapshots]
    )
    tag_ids = _filter_tag_ids(*(s.get("filters") for s in snapshots))
    if tag_ids:
        rows = await db.execute(
            select(Tag.id, Tag.name, Tag.tag_group_id).where(Tag.id.in_(tag_ids))
        )
        for tag_id, name, group_id in rows.all():
            labels.tags[str(tag_id)] = name
            labels.tag_groups[str(tag_id)] = str(group_id)
    rel_keys = _toggle_relation_keys(*(s.get("card_config") for s in snapshots))
    if rel_keys:
        rows = await db.execute(
            select(RelationType.key, RelationType.label).where(RelationType.key.in_(rel_keys))
        )
        labels.relations = {key: label or key for key, label in rows.all()}
    return labels


async def _shown_visitor_filters(db: AsyncSession, snapshot: dict) -> tuple[str, ...]:
    """The visitor filters a snapshot's bar shows, the default included
    (``load_portal_visibility``); none for a portal that is not a card list."""
    if (snapshot.get("view") or "cards") != "cards" or not snapshot.get("card_type"):
        return ()
    visibility = await portal_visibility.load_portal_visibility(
        db, snapshot["card_type"], snapshot.get("card_config")
    )
    return visibility.visitor_filters.shown


async def _visitor_filters_shown(
    db: AsyncSession, before: dict, after: dict
) -> tuple[tuple[str, ...], tuple[str, ...]] | None:
    """Both sides' resolved visitor filters, each with its own card type, view
    and toggles — or ``None`` when the admin's own ``visitor_filters`` setting
    did not change. A change to the page's toggles also moves the default bar
    (showing a relation adds its filter), but that is the toggle's own log line:
    logging it again as a filter change would double every toggle entry."""

    def stored(snapshot: dict) -> object:
        config = snapshot.get("card_config")
        return config.get("visitor_filters") if isinstance(config, dict) else None

    if stored(before) == stored(after):
        return None
    return await _shown_visitor_filters(db, before), await _shown_visitor_filters(db, after)


def _portal_audit_changes(
    before: dict,
    after: dict,
    labels: _PortalAuditLabels,
    visitor_filters_shown: tuple[tuple[str, ...], tuple[str, ...]] | None = None,
) -> tuple[dict, list]:
    """``(changes, items)`` between two snapshots: plain columns as old/new
    pairs (the card type and ``display_fields`` as labels, the description as
    clipped text), the configuration blobs as semantic change items. The
    visitor filter items diff ``visitor_filters_shown`` when given
    (``_visitor_filters_shown``)."""
    # One role-label map per snapshot (``_portal_audit_labels(db, before, after)``).
    old_role_labels, new_role_labels = labels.stakeholder_roles
    plain = (*_PORTAL_AUDIT_FIELDS, "description", "display_fields")
    changes = audit_log.diff(before, after, keys=plain)
    if "card_type" in changes:
        changes["card_type"] = {
            side: labels.type_label(changes["card_type"][side]) for side in ("old", "new")
        }
    if "description" in changes:
        changes["description"] = {
            side: _clip_text(changes["description"][side]) for side in ("old", "new")
        }
    if "display_fields" in changes:
        changes["display_fields"] = {
            side: labels.field_labels(changes["display_fields"][side]) for side in ("old", "new")
        }
    items = [
        *audit_changes.portal_filter_items(
            before.get("filters"),
            after.get("filters"),
            subtype_labels=labels.subtypes,
            tag_labels=labels.tags,
            card_labels=labels.cards,
            facet_labels=labels.facets,
            option_labels=labels.options,
            tag_groups=labels.tag_groups,
            stakeholder_role_labels=old_role_labels,
            user_labels=labels.users,
            new_stakeholder_role_labels=new_role_labels,
        ),
        *audit_changes.portal_card_config_items(
            before.get("card_config"),
            after.get("card_config"),
            item_labels=labels.item_labels(),
            visitor_filters_shown=visitor_filters_shown,
        ),
    ]
    return changes, audit_changes.cap_items(items)


@router.post("", status_code=201)
async def create_portal(
    body: WebPortalCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "web_portals.manage")
    if not _SLUG_RE.match(body.slug):
        raise HTTPException(
            400,
            "Slug must contain only lowercase letters, numbers, and hyphens",
        )
    # Check slug uniqueness
    existing = await db.execute(select(WebPortal).where(WebPortal.slug == body.slug))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "A portal with this slug already exists")
    view, card_type = await _validate_view(db, body.view, body.card_type)
    # Validate card type exists (the pinned one, for a portfolio portal)
    fst = await db.execute(select(CardType).where(CardType.key == card_type))
    if not fst.scalar_one_or_none():
        raise HTTPException(400, f"Card type '{card_type}' not found")

    access_mode, allowed_domains = await _validate_access(
        db, body.access_mode, body.allowed_email_domains
    )

    # Only a caller who may see who is assigned to the type sets a
    # stakeholder preset or offers visitors the stakeholder filter; anyone
    # else sending one is refused (403).
    portal_stakeholders.check_preset_shape(body.filters)
    may_set = await _may_set_stakeholder_preset(db, user, card_type)
    filters = portal_stakeholders.guard_stakeholder_preset(
        body.filters, None, may_set=may_set, keep_stored=False
    )
    portal_stakeholders.guard_visitor_stakeholder_filter(body.card_config, None, may_set=may_set)
    portal = WebPortal(
        name=body.name,
        slug=body.slug,
        description=body.description,
        card_type=card_type,
        filters=_normalise_filters(filters, view),
        display_fields=body.display_fields,
        card_config=_normalise_card_config(body.card_config, view),
        is_published=body.is_published,
        view=view,
        access_mode=access_mode,
        allowed_email_domains=allowed_domains,
        created_by=user.id,
    )
    db.add(portal)
    await db.flush()
    labels = await _portal_audit_labels(db, _portal_audit_snapshot(portal))
    await audit_log.record(
        db,
        action="admin.web_portal.created",
        category="admin",
        actor=user,
        target=("web_portal", str(portal.id), portal.name),
        context={
            "slug": portal.slug,
            "card_type": labels.type_label(portal.card_type),
            "is_published": portal.is_published,
            "view": portal.view,
            "access_mode": portal.access_mode,
            "allowed_email_domains": portal.allowed_email_domains,
        },
    )
    await db.commit()
    await db.refresh(portal)
    return await _portal_response(db, user, portal)


@router.get("/filter-options")
async def get_portal_filter_options(
    type: str = Query(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """What the portal dialog's card filters offer for one card type.

    The same relation types, related cards, fields and tag groups the
    portfolio reports filter on (``build_portfolio_payload``), without the
    cards themselves, and gated on the portal permission rather than the
    report one: configuring a portal must not depend on reading reports. The
    related cards stay inside the admin's own read scope.

    With ``stakeholders.view`` on the type it also returns
    ``stakeholder_roles``, ``stakeholder_people`` (``{id, display_name}``) and
    ``stakeholder_holders`` (``{role key: [user id]}``, the people holding each
    role on those cards); without it, none of the three keys.
    """
    await PermissionService.require_permission(db, user, "web_portals.manage")
    all_types = (await db.execute(select(CardType))).scalars().all()
    target_type = next((t for t in all_types if t.key == type), None)
    if target_type is None or target_type.is_hidden:
        raise HTTPException(404, f"Card type '{type}' not found")
    read_scope = await CardReadScope.load(db, user)
    payload = await build_portfolio_payload(db, read_scope, target_type, all_types)
    return {
        "fields_schema": payload["fields_schema"],
        "relation_types": payload["relation_types"],
        "groupable_types": payload["groupable_types"],
        "tag_groups": payload["tag_groups"],
        # The Stakeholders row, only for a caller with stakeholders.view on
        # the type: who holds which role on the cards the caller may read.
        **await portal_stakeholders.filter_option_stakeholders(db, user, type, payload["items"]),
    }


@router.get("/{portal_id}")
async def get_portal(
    portal_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "web_portals.manage")
    result = await db.execute(select(WebPortal).where(WebPortal.id == uuid.UUID(portal_id)))
    portal = result.scalar_one_or_none()
    if not portal:
        raise HTTPException(404, "Portal not found")
    return await _portal_response(db, user, portal)


@router.patch("/{portal_id}")
async def update_portal(
    portal_id: str,
    body: WebPortalUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "web_portals.manage")
    result = await db.execute(select(WebPortal).where(WebPortal.id == uuid.UUID(portal_id)))
    portal = result.scalar_one_or_none()
    if not portal:
        raise HTTPException(404, "Portal not found")

    updates = body.model_dump(exclude_unset=True)
    if "filters" in updates:
        portal_stakeholders.check_preset_shape(updates["filters"])

    if "slug" in updates:
        if not _SLUG_RE.match(updates["slug"]):
            raise HTTPException(
                400,
                "Slug must contain only lowercase letters, numbers, and hyphens",
            )
        dup = await db.execute(
            select(WebPortal).where(
                WebPortal.slug == updates["slug"],
                WebPortal.id != portal.id,
            )
        )
        if dup.scalar_one_or_none():
            raise HTTPException(400, "A portal with this slug already exists")

    # Re-validate access whenever the mode or the domain list is touched. Compute
    # the effective mode/domains from the incoming patch layered over the current
    # row, then normalise (clears the allowlist when switching away from sso).
    # Re-validate the view whenever it or the card type is touched; a portfolio
    # portal re-pins its card type so a patch can never point it elsewhere.
    if "view" in updates or "card_type" in updates:
        eff_view = updates.get("view", portal.view)
        eff_card_type = updates.get("card_type", portal.card_type)
        view, card_type = await _validate_view(db, eff_view, eff_card_type)
        updates["view"] = view
        if card_type is not None:
            updates["card_type"] = card_type

    # A caller who may not see who is assigned to the stored type cannot
    # change the view or card type of a portal holding a stakeholder preset:
    # either drops the preset (``guard_scope_change``).
    portal_stakeholders.guard_scope_change(
        portal.filters,
        may_set=await _may_set_stakeholder_preset(db, user, portal.card_type),
        # ``view`` is NOT NULL (default "cards"), so the stored value is compared as is.
        changes_view="view" in updates and updates["view"] != portal.view,
        changes_type="card_type" in updates and updates["card_type"] != portal.card_type,
    )

    if "filters" in updates or "view" in updates or "card_type" in updates:
        eff_view = updates.get("view", portal.view) or "cards"
        filters = updates.get("filters", portal.filters)
        eff_type = updates.get("card_type", portal.card_type)
        if "filters" not in updates and eff_type != portal.card_type and isinstance(filters, dict):
            # Card filters name the old type's fields, relations and options.
            filters = {k: v for k, v in filters.items() if k != "card_filters"}
        # The stakeholder preset is kept as stored for a caller who may not
        # see who is assigned to the type, and any preset they send is refused
        # (``guard_stakeholder_preset``). Without ``filters`` in the body the
        # stored value stands in for them: its preset is theirs to keep, not
        # one they sent.
        may_set = await _may_set_stakeholder_preset(db, user, eff_type)
        if not may_set and "filters" not in updates:
            filters = portal_stakeholders.without_preset(filters)
        filters = portal_stakeholders.guard_stakeholder_preset(
            filters,
            portal.filters,
            may_set=may_set,
            keep_stored=eff_type == portal.card_type,
        )
        updates["filters"] = _normalise_filters(filters, eff_view)
        if "filters" not in body.model_fields_set and updates["filters"] == portal.filters:
            del updates["filters"]

    # The visitor stakeholder filter, judged on the EFFECTIVE card type: on a
    # type change it is introduced there, whether or not ``card_config`` was
    # sent, so nothing counts as stored (``guard_visitor_stakeholder_filter``).
    eff_type = updates.get("card_type", portal.card_type)
    type_changes = eff_type != portal.card_type
    # (A card type in the body always sets ``updates["view"]`` above, so a
    # type change takes this branch through ``"view" in updates``.)
    if "card_config" in updates or "view" in updates:
        eff_view = updates.get("view", portal.view) or "cards"
        card_config = _normalise_card_config(
            updates.get("card_config", portal.card_config), eff_view
        )
        portal_stakeholders.guard_visitor_stakeholder_filter(
            card_config,
            None if type_changes else portal.card_config,
            may_set=await _may_set_stakeholder_preset(db, user, eff_type),
        )
        if "card_config" in updates or card_config != portal.card_config:
            updates["card_config"] = card_config

    if "access_mode" in updates or "allowed_email_domains" in updates:
        eff_mode = updates.get("access_mode", portal.access_mode)
        eff_domains = updates.get("allowed_email_domains", portal.allowed_email_domains)
        mode, domains = await _validate_access(db, eff_mode, eff_domains)
        updates["access_mode"] = mode
        updates["allowed_email_domains"] = domains

    audit_before = _portal_audit_snapshot(portal)
    for field_name, value in updates.items():
        setattr(portal, field_name, value)

    audit_after = _portal_audit_snapshot(portal)
    labels = await _portal_audit_labels(db, audit_before, audit_after)
    shown = await _visitor_filters_shown(db, audit_before, audit_after)
    changes, items = _portal_audit_changes(audit_before, audit_after, labels, shown)
    if changes or items:
        await audit_log.record(
            db,
            action="admin.web_portal.updated",
            category="admin",
            actor=user,
            target=("web_portal", str(portal.id), portal.name),
            changes=changes,
            items=items,
            # The portal's current slug and publication state: the two facts a
            # reviewer needs to judge what the change exposed — whether it hit
            # a live portal — even when the edit left them alone.
            context={"slug": portal.slug, "is_published": portal.is_published},
        )
    await db.commit()
    await db.refresh(portal)
    return await _portal_response(db, user, portal)


@router.delete("/{portal_id}", status_code=204)
async def delete_portal(
    portal_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await PermissionService.require_permission(db, user, "web_portals.manage")
    result = await db.execute(select(WebPortal).where(WebPortal.id == uuid.UUID(portal_id)))
    portal = result.scalar_one_or_none()
    if not portal:
        raise HTTPException(404, "Portal not found")
    await audit_log.record(
        db,
        action="admin.web_portal.deleted",
        category="admin",
        actor=user,
        target=("web_portal", str(portal.id), portal.name),
        context={
            "slug": portal.slug,
            "is_published": portal.is_published,
            "access_mode": portal.access_mode,
        },
    )
    await db.delete(portal)
    await db.commit()


# ── Public endpoints ────────────────────────────────────────────────────
#
# A published portal is either `public` (world-readable, historical behaviour)
# or `sso` (visitor must authenticate against the org IdP for an account-less
# session). The `/gate` endpoint is always public and leaks only name + mode +
# SSO-initiation config; every data endpoint sits behind `require_portal_access`
# so nothing else serves data pre-auth.


async def _load_published_portal(slug: str, db: AsyncSession) -> WebPortal:
    result = await db.execute(
        select(WebPortal).where(WebPortal.slug == slug, WebPortal.is_published == True)  # noqa: E712
    )
    portal = result.scalar_one_or_none()
    if not portal:
        raise HTTPException(404, "Portal not found")
    return portal


async def require_portal_access(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> WebPortal:
    """Resolve a published portal and enforce its access mode.

    Public portals pass straight through. SSO-gated portals require a valid
    portal-session cookie bound to this portal (``psid``); otherwise raise a
    machine-readable ``401 portal_locked`` so the frontend shows the sign-in
    gate instead of a generic error.
    """
    portal = await _load_published_portal(slug, db)
    if (portal.access_mode or "public") != "sso":
        return portal
    token = request.cookies.get(PORTAL_COOKIE, "")
    claims = decode_portal_token(token) if token else None
    if not portal_token_matches(claims, "portal", portal.id):
        raise HTTPException(401, detail="portal_locked")
    return portal


async def _require_portal_view(portal: WebPortal, db: AsyncSession, *views: str) -> None:
    """Refuse a portal that does not publish one of ``views``, or whose module is off.

    The first statement of every handler behind ``require_portal_access``: a
    portal publishes one view, and each route serves the data of its own view
    only. A route every view needs passes ``*_VIEWS``.

    A 404 (never a 400 or 403) is raised, so a portal's slug never confirms that
    another view's route exists. The module check is defence in depth: switching
    PPM or BPM off must take every portal of that module dark, without an admin
    having to remember to unpublish each one. A card list has no module, so one
    over Initiative or BusinessProcess cards stays up.

    One helper rather than a check per route, so no route can be added with only
    half the guard (``tests/services/test_portal_view_guard.py``).
    """
    if portal.view not in views:
        raise HTTPException(404, "Portal not found")
    module_enabled = _VIEW_MODULES.get(portal.view)
    if module_enabled is not None and not await module_enabled(db):
        raise HTTPException(404, "Portal not found")


@router.get("/public/{slug}/gate")
async def get_portal_gate(
    slug: str,
    db: AsyncSession = Depends(get_db),
):
    """Always-public gate metadata: which access mode a portal uses, and — for
    SSO — the config the viewer needs to start the IdP redirect. Returns only
    name + mode + SSO-initiation fields; never description, filters, or cards."""
    portal = await _load_published_portal(slug, db)
    out: dict = {"access_mode": portal.access_mode or "public", "name": portal.name}

    if (portal.access_mode or "public") == "sso":
        sso_out = await build_sso_gate_config(db, context=f"portal {slug}")
        if sso_out:
            out["sso"] = sso_out

    return out


class PortalSsoCallbackRequest(BaseModel):
    code: str
    redirect_uri: str


@router.post("/public/{slug}/sso/callback")
@limiter.limit("20/minute")
async def portal_sso_callback(
    slug: str,
    request: Request,
    response: Response,
    body: PortalSsoCallbackRequest,
    db: AsyncSession = Depends(get_db),
):
    """Exchange an SSO authorization code for an account-less portal session.

    Verifies the id_token against the org IdP, enforces email verification, the
    Google hosted-domain rule, and the portal's optional email-domain allowlist,
    then mints a portal-session cookie. Creates NO user account.
    """
    portal = await _load_published_portal(slug, db)
    if (portal.access_mode or "public") != "sso":
        raise HTTPException(400, "This portal does not use SSO access")

    email = await resolve_sso_visitor_email(
        db,
        code=body.code,
        redirect_uri=body.redirect_uri,
        allowed_email_domains=portal.allowed_email_domains,
        denied_message="Your account is not allowed to access this portal.",
    )

    token = create_portal_token(portal.id, slug, email, resource="portal")
    _set_portal_cookie(response, token, slug=slug, secure=_is_secure_request(request))
    return {"ok": True}


@router.get("/public/{slug}")
async def get_public_portal(
    slug: str,
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    await _require_portal_view(portal, db, *_VIEWS)
    is_card_list = portal.view == "cards"

    # Also return the type metadata so frontend can render properly
    fst_result = await db.execute(select(CardType).where(CardType.key == portal.card_type))
    fst = fst_result.scalar_one_or_none()

    type_info = None
    if fst:
        # Public portals are unauthenticated — always strip cost fields from the
        # exposed schema so the rendered form/columns never reference them.
        public_schema = portal_visibility.public_fields_schema(
            fst.fields_schema, cost_field_keys_from_card_schema(fst.fields_schema)
        )
        type_info = {
            "key": fst.key,
            "label": fst.label,
            "icon": fst.icon,
            "color": fst.color,
            "fields_schema": public_schema,
            "subtypes": fst.subtypes,
            "translations": fst.translations or {},
        }

    # Fetch available relation types for this card type (for filter options).
    # Only a card list has that filter bar: a board's metadata lists none.
    rel_types_raw: Sequence[RelationType] = []
    if is_card_list:
        rel_types_result = await db.execute(
            select(RelationType).where(
                or_(
                    RelationType.source_type_key == portal.card_type,
                    RelationType.target_type_key == portal.card_type,
                ),
                RelationType.is_hidden == False,  # noqa: E712
            )
        )
        rel_types_raw = rel_types_result.scalars().all()

    # Collect all related type keys to batch-fetch their labels + hidden status
    related_type_keys = set()
    for rt in rel_types_raw:
        if rt.source_type_key != portal.card_type:
            related_type_keys.add(rt.source_type_key)
        if rt.target_type_key != portal.card_type:
            related_type_keys.add(rt.target_type_key)

    type_labels: dict[str, str] = {}
    hidden_type_keys: set[str] = set()
    if related_type_keys:
        labels_result = await db.execute(
            select(CardType.key, CardType.label, CardType.is_hidden).where(
                CardType.key.in_(related_type_keys)
            )
        )
        for row in labels_result.all():
            type_labels[row.key] = row.label
            if row.is_hidden:
                hidden_type_keys.add(row.key)

    rel_types = []
    for rt in rel_types_raw:
        other_type = (
            rt.target_type_key if rt.source_type_key == portal.card_type else rt.source_type_key
        )
        # Skip relations where the other end type is hidden
        if other_type in hidden_type_keys:
            continue
        rel_types.append(
            {
                "key": rt.key,
                "label": rt.label,
                "reverse_label": rt.reverse_label,
                "source_type_key": rt.source_type_key,
                "target_type_key": rt.target_type_key,
                "other_type_key": other_type,
                "other_type_label": type_labels.get(other_type, other_type),
                "translations": rt.translations or {},
            }
        )

    # What a visitor may filter on, resolved here once for the viewer and by
    # the same function the cards route enforces with.
    visibility = await portal_visibility.load_portal_visibility(
        db, portal.card_type, portal.card_config
    )

    # Fetch tag groups applicable to this portal's card type (honour
    # `restrict_to_types`) so the filter bar only offers relevant groups —
    # none at all when the page hides tags (their names are not published) or
    # is a board, which has no such filter bar.
    tag_groups = []
    shown_groups: Sequence[TagGroup] = []
    if is_card_list and visibility.shows_built_in("tags"):
        tag_groups_result = await db.execute(select(TagGroup).order_by(TagGroup.name))
        shown_groups = tag_groups_result.scalars().all()
    for tg in shown_groups:
        if tg.restrict_to_types and portal.card_type not in tg.restrict_to_types:
            continue
        tags_result = await db.execute(
            select(Tag).where(Tag.tag_group_id == tg.id).order_by(Tag.name)
        )
        tag_groups.append(
            {
                "id": str(tg.id),
                "name": tg.name,
                "tags": [
                    {"id": str(t.id), "name": t.name, "color": t.color}
                    for t in tags_result.scalars().all()
                ],
            }
        )

    return {
        "id": str(portal.id),
        "name": portal.name,
        "slug": portal.slug,
        "description": portal.description,
        "card_type": portal.card_type,
        "view": portal.view,
        "filters": portal_card_filters.public_filters(portal.filters),
        "display_fields": portal.display_fields,
        "card_config": portal.card_config,
        "type_info": type_info,
        "relation_types": rel_types,
        "tag_groups": tag_groups,
        "visitor_filters": visibility.visitor_filters.as_payload(),
        # Role labels while the page shows stakeholders; the names a visitor
        # may pick only when the admin ticked that filter. Never a user id.
        **(
            await portal_stakeholders.public_stakeholder_payload(
                db, portal.card_type, portal.filters, visibility
            )
            if is_card_list
            else {}
        ),
    }


@router.get("/public/{slug}/relation-options")
async def get_public_portal_relation_options(
    slug: str,
    type_key: str = Query(...),
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    """Return card name/id pairs for a given type, for filter dropdowns.

    A card-list route: a portal published with any other view answers 404.

    M-7: Only returns cards that are actually related to at least one card
    visible through the portal (matching the portal's card_type and filters),
    and only through a relation type the portal shows: the page offers this
    filter for those alone, and any other answer would publish the names of
    cards the portal hides.
    """
    await _require_portal_view(portal, db, "cards")

    visibility = await portal_visibility.load_portal_visibility(
        db, portal.card_type, portal.card_config
    )
    # Only a relation filter the visitor may use: with adding switched off,
    # one the admin did not list is not offered, so its cards are not named.
    rel_keys = portal_visibility.filterable_relation_types(visibility, type_key)
    if not rel_keys:
        return []

    # Build a subquery for portal-visible card IDs (apply portal filters)
    visible_q = select(Card.id).where(
        Card.type == portal.card_type,
        Card.status == "ACTIVE",
        *await portal_card_filters.preset_conditions(db, portal.card_type, portal.filters),
    )

    # Only return cards of type_key that are related to a portal-visible card
    # A portal publishes the landscape now: only relations in effect today.
    in_effect = lifecycle_in_effect_sql(Relation)
    related_ids = (
        select(Relation.target_id)
        .where(Relation.type.in_(rel_keys), Relation.source_id.in_(visible_q), in_effect)
        .union(
            select(Relation.source_id).where(
                Relation.type.in_(rel_keys), Relation.target_id.in_(visible_q), in_effect
            )
        )
    )

    card_result = await db.execute(
        select(Card.id, Card.name)
        .where(
            Card.type == type_key,
            Card.status == "ACTIVE",
            Card.id.in_(related_ids),
        )
        .order_by(Card.name)
    )
    return [{"id": str(row.id), "name": row.name} for row in card_result.all()]


@router.get("/public/{slug}/cards")
@limiter.limit("240/minute")
async def get_public_portal_cards(
    slug: str,
    request: Request,
    search: str | None = Query(None),
    filters: str | None = Query(
        None,
        description=(
            "The visitor's filters as a JSON object: subtypeFilters, attrFilters, "
            "attrConditions, relationFilters, tagFilterIds, stakeholderNames "
            "({role key: [display name]}). Filters the portal does "
            "not let a visitor use are ignored. ANDed with the legacy parameters. "
            "A value (or legacy JSON parameter) over 8192 characters is refused with 422."
        ),
    ),
    subtype: str | None = Query(None),
    tag_ids: str | None = Query(None),
    related_type: str | None = Query(None),
    related_id: str | None = Query(None),
    relation_filters: str | None = Query(None),
    attr_filters: str | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=100),
    sort_by: str = Query("name"),
    sort_dir: str = Query("asc"),
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    """Public endpoint: returns cards for a published portal with optional filtering.

    A card-list route: a portal published with any other view answers 404.

    Each card carries only what the portal's page shows (``card_config.toggles``),
    and a filter or sort on anything else is ignored: a filtered ``total`` would
    otherwise reveal the value the page hides. ``search`` matches the card name,
    and the description while the portal shows it. A visitor filters with
    ``filters`` (or the legacy parameters ``subtype``, ``tag_ids``,
    ``attr_filters``, ``relation_filters``, ``related_type`` / ``related_id``);
    both are cut to the portal's ``visitor_filters.allowed`` and, when both
    are sent, both apply.
    """
    await _require_portal_view(portal, db, "cards")

    visibility = await portal_visibility.load_portal_visibility(
        db, portal.card_type, portal.card_config
    )
    q = select(Card).where(
        Card.type == portal.card_type,
        Card.status == "ACTIVE",
    )
    count_q = select(func.count(Card.id)).where(
        Card.type == portal.card_type,
        Card.status == "ACTIVE",
    )

    # Apply the portal's preset: what the admin narrowed the page to, which no
    # visitor filter below can widen.
    preset = await portal_card_filters.preset_conditions(db, portal.card_type, portal.filters)
    if preset:
        q = q.where(*preset)
        count_q = count_q.where(*preset)

    # Apply user-supplied search, over what the portal shows only
    search_rank = None
    if search:
        match, search_rank = portal_card_filters.public_search(
            search, shows_description=visibility.shows_built_in("description")
        )
        q = q.where(match)
        count_q = count_q.where(match)

    # The visitor's own filters, cut to what the portal lets a visitor filter
    # on (``visitor_filters.allowed``) and ANDed with the preset above.
    # An over-long parameter is refused: ignoring it would list every card
    # while the visitor's bar shows picks.
    try:
        visitor = await portal_card_filters.public_visitor_conditions(
            db,
            portal.card_type,
            allowed=visibility.visitor_filters.allowed,
            field_types=visibility.field_types,
            filters=filters,
            legacy={
                "subtype": subtype,
                "tag_ids": tag_ids,
                "attr_filters": attr_filters,
                "relation_filters": relation_filters,
                "related_type": related_type,
                "related_id": related_id,
            },
        )
    except portal_card_filters.VisitorFiltersTooLongError as exc:
        raise HTTPException(422, str(exc)) from exc
    if visitor:
        q = q.where(*visitor)
        count_q = count_q.where(*visitor)

    # Sorting — H9: whitelist sort columns
    _allowed_sorts = {
        "name",
        "type",
        "status",
        "approval_status",
        "data_quality",
        "created_at",
        "updated_at",
        "subtype",
    }
    if sort_by not in _allowed_sorts:
        sort_by = "name"
    # The order of a hidden property would reveal its values.
    if sort_by in portal_visibility.BUILT_IN_TOGGLES and not visibility.shows_built_in(sort_by):
        sort_by = "name"
    sort_col = getattr(Card, sort_by, Card.name)
    order = [sort_col.desc() if sort_dir == "desc" else sort_col.asc()]
    # Best matches first when searching — but only while the ordering would
    # otherwise be name-ascending, which relevance *refines* (each tier is
    # still name-ascending) rather than contradicts. A visitor who picked a
    # different column or direction keeps exactly what they asked for (#918).
    if search_rank is not None and sort_by == "name" and sort_dir != "desc":
        order.insert(0, search_rank.asc())
    q = q.order_by(*order)
    q = q.offset((page - 1) * page_size).limit(page_size)

    total_result = await db.execute(count_q)
    total = total_result.scalar() or 0

    card_result = await db.execute(q)
    cards = card_result.scalars().all()

    # Collect tag data for the result cards
    card_ids = [card.id for card in cards]
    tags_map: dict[str, list] = {}
    if card_ids and visibility.shows_built_in("tags"):
        tag_rows = await db.execute(
            select(
                CardTag.card_id,
                Tag.id,
                Tag.name,
                Tag.color,
                TagGroup.name.label("group_name"),
            )
            .join(Tag, Tag.id == CardTag.tag_id)
            .join(TagGroup, TagGroup.id == Tag.tag_group_id)
            .where(CardTag.card_id.in_(card_ids))
        )
        for row in tag_rows.all():
            fsid = str(row[0])
            tags_map.setdefault(fsid, []).append(
                {
                    "id": str(row[1]),
                    "name": row[2],
                    "color": row[3],
                    "group_name": row[4],
                }
            )

    # Collect relations for the result cards (to show related items): only the
    # relation types the page shows, and only to cards that are still active —
    # an archived card's name is not published.
    relations_map: dict[str, list] = {}
    rel_keys = visibility.relation_types
    if card_ids and rel_keys:
        # Only relations in effect today are published.
        in_effect = lifecycle_in_effect_sql(Relation)
        # Source relations
        src_rows = await db.execute(
            select(
                Relation.source_id,
                Relation.type,
                Relation.target_id,
                Card.name.label("target_name"),
                Card.type.label("target_type"),
            )
            .join(Card, Card.id == Relation.target_id)
            .where(
                Relation.source_id.in_(card_ids),
                Relation.type.in_(rel_keys),
                Card.status == "ACTIVE",
                in_effect,
            )
        )
        for row in src_rows.all():
            fsid = str(row[0])
            relations_map.setdefault(fsid, []).append(
                {
                    "type": row[1],
                    "related_id": str(row[2]),
                    "related_name": row[3],
                    "related_type": row[4],
                    "direction": "outgoing",
                }
            )
        # Target relations
        tgt_rows = await db.execute(
            select(
                Relation.target_id,
                Relation.type,
                Relation.source_id,
                Card.name.label("source_name"),
                Card.type.label("source_type"),
            )
            .join(Card, Card.id == Relation.source_id)
            .where(
                Relation.target_id.in_(card_ids),
                Relation.type.in_(rel_keys),
                Card.status == "ACTIVE",
                in_effect,
            )
        )
        for row in tgt_rows.all():
            fsid = str(row[0])
            relations_map.setdefault(fsid, []).append(
                {
                    "type": row[1],
                    "related_id": str(row[2]),
                    "related_name": row[3],
                    "related_type": row[4],
                    "direction": "incoming",
                }
            )

    # Collect stakeholders for the result cards
    subs_map: dict[str, list] = {}
    if card_ids and visibility.shows_built_in("stakeholders"):
        sub_rows = await db.execute(
            select(
                Stakeholder.card_id,
                Stakeholder.role,
                User.display_name,
            )
            .join(User, User.id == Stakeholder.user_id)
            .where(Stakeholder.card_id.in_(card_ids))
        )
        for row in sub_rows.all():
            fsid = str(row[0])
            subs_map.setdefault(fsid, []).append(
                {
                    "role": row[1],
                    "display_name": row[2],
                }
            )

    # Custom logos, when this portal's card type has them switched on. The
    # image itself is served by the unauthenticated /cards/{id}/logo route, so
    # an anonymous visitor renders it with no further plumbing.
    allow_card_logo = (
        await db.execute(select(CardType.allow_card_logo).where(CardType.key == portal.card_type))
    ).scalar_one_or_none()
    logo_map: dict[str, str] = {}
    if card_ids and allow_card_logo:
        logo_rows = await db.execute(
            select(CardLogo.card_id, CardLogo.updated_at).where(CardLogo.card_id.in_(card_ids))
        )
        logo_map = {
            str(cid): updated_at.isoformat() for cid, updated_at in logo_rows.all() if updated_at
        }

    # Every item goes through the portal's visibility: attributes are cut to
    # the fields the page shows (cost fields are never among them, as there is
    # no authenticated user to evaluate costs.view for) and hidden built-in
    # properties are blanked.
    items = []
    for card in cards:
        fsid = str(card.id)
        items.append(
            portal_visibility.shape_public_item(
                {
                    "id": fsid,
                    "name": card.name,
                    "type": card.type,
                    "subtype": card.subtype,
                    "description": card.description,
                    "lifecycle": card.lifecycle,
                    "attributes": card.attributes,
                    "approval_status": card.approval_status,
                    "data_quality": card.data_quality,
                    "tags": tags_map.get(fsid, []),
                    "relations": relations_map.get(fsid, []),
                    "stakeholders": subs_map.get(fsid, []),
                    "updated_at": card.updated_at.isoformat() if card.updated_at else None,
                    "logo_updated_at": logo_map.get(fsid),
                },
                exposed_fields=visibility.exposed_fields,
                built_ins=visibility.built_ins,
                visible_relation_types=visibility.relation_types,
            )
        )

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/public/{slug}/ppm/portfolio", response_model=PpmPublicPortfolio)
@limiter.limit("60/minute")
async def get_public_portal_ppm_portfolio(
    slug: str,
    request: Request,
    group_by: str | None = Query(
        None,
        description=(
            "Card type key to group by, or subtype:<key> to group every initiative "
            "under the top-most initiative of that Initiative subtype above it"
        ),
    ),
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    """The read-only PPM portfolio board, for a portal published with that view.

    Shares one builder with the authenticated ``/reports/ppm/*`` routes so the two
    boards cannot drift, then projects the result onto a separate, opt-in public
    shape (``to_public_portfolio``) rather than filtering fields out of the
    internal one — a subtractive filter would publish whatever field someone adds
    to ``PpmGanttItem`` next.

    On what may be published: ``show_costs`` governs the capex/opex aggregates and
    the portfolio budget total, which are sums over ``ppm_cost_lines`` /
    ``ppm_budget_lines``. It does **not** reach the Initiative card's own
    ``costBudget`` / ``costActual`` attributes — those are ``type: "cost"``
    metamodel fields, and public portals strip cost-typed fields unconditionally
    (see ``get_public_portal``). This is not an exemption from that invariant; the
    PPM tables simply sit outside it, and the board renders the two card
    attributes nowhere.

    A 404 (never a 400) is returned when the portal is not a portfolio portal or
    the module is off, so a card-portal slug never confirms that this route exists.
    """
    await _require_portal_view(portal, db, "ppm_portfolio")

    scope = ppm_portfolio.PortfolioScope.from_portal_filters(portal.filters)
    initiatives = await ppm_portfolio.load_initiatives(db, scope)
    init_ids = [c.id for c in initiatives]
    latest = await ppm_portfolio.latest_reports(db, init_ids)
    group_options = await ppm_portfolio.build_group_options(db)
    # The visitor chooses the value; only a grouping the board offers is applied.
    group_by = ppm_portfolio.offered_group_by(group_by, group_options)

    items = await ppm_portfolio.build_gantt_items(
        db,
        initiatives,
        latest,
        group_by=group_by,
        role_keys=ppm_portfolio.BOARD_ROLE_KEYS,
        # An unnamed user must never be published by email address.
        allow_email_fallback=False,
    )
    dashboard = ppm_portfolio.build_dashboard(
        initiatives, latest, await ppm_portfolio.sum_budget_actual(db, init_ids)
    )

    return ppm_portfolio.to_public_portfolio(
        items,
        dashboard,
        group_options,
        cfg=ppm_portfolio.PpmPortalConfig.from_card_config(portal.card_config),
        group_by=group_by,
    )


@router.get("/public/{slug}/bpm/process-map", response_model=BpmPublicProcessMap)
@limiter.limit("60/minute")
async def get_public_portal_process_map(
    slug: str,
    request: Request,
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    """The read-only Process House, for a portal published with that view.

    Shares one builder with the authenticated ``/reports/bpm/process-map`` route
    so the two houses cannot drift, then projects the result onto a separate,
    opt-in public shape (``to_public_process_map``) rather than filtering fields
    out of the internal one — a subtractive filter would publish whatever field
    someone adds to the internal item next.

    On what is *not* published: the internal item carries every linked
    Application with its full attributes (costs included), every linked
    DataObject, an application count and a cost rollup. None of it is here, and
    there is no switch to turn it on — a navigator portal publishes how the
    organisation works, not which systems run it. See ``app/schemas/bpm_public.py``.
    """
    await _require_portal_view(portal, db, "process_navigator")

    scope = process_map.ProcessScope.from_portal_filters(portal.filters)
    # The landscape behind a process is not published, so it is not loaded:
    # only the Organization links the house's own filter needs.
    data = await process_map.build_process_map(db, scope, include_landscape=False)
    row_order = await process_map.load_row_order(db)
    return process_map.to_public_process_map(data, row_order)


@router.get("/public/{slug}/bpm/processes/{process_id}/flow", response_model=BpmPublicFlow)
@limiter.limit("120/minute")
async def get_public_portal_process_flow(
    slug: str,
    process_id: str,
    request: Request,
    portal: WebPortal = Depends(require_portal_access),
    db: AsyncSession = Depends(get_db),
):
    """The published BPMN flow and its steps for one in-scope process.

    One route rather than two because the Steps tab, the flow thumbnail and the
    fullscreen preview are three renderings of the same published artefact; the
    authenticated navigator fetches it three times over two endpoints today. One
    route means one scope check and one rate-limit bucket.

    **The scope check is the security of this route.** A portal narrowed by
    ``filters`` publishes a subset of processes, and process ids are handed out
    freely by other portals' maps — so without re-running the portal's own
    predicate against the requested id, a portal scoped to one branch of the
    house would serve every other process's BPMN to anyone who asks.

    Only a ``published`` version is ever served. A process with only drafts, only
    archived or withdrawn revisions, or only a legacy ``process_diagrams`` row
    returns an empty flow — and its steps stay empty too, because that legacy
    save path populates ``process_elements`` with no approval involved.
    """
    await _require_portal_view(portal, db, "process_navigator")

    try:
        pid = uuid.UUID(process_id)
    except (ValueError, AttributeError, TypeError):
        # A malformed id is a miss, not a server error — this is a public path.
        raise HTTPException(404, "Process not found") from None

    scope = process_map.ProcessScope.from_portal_filters(portal.filters)
    if not await process_map.process_in_scope(db, scope, pid):
        raise HTTPException(404, "Process not found")

    version = await process_map.load_published_version(db, pid)
    elements = await process_map.load_elements(db, pid) if version else []
    return process_map.to_public_flow(
        version,
        elements,
        cfg=process_map.BpmPortalConfig.from_card_config(portal.card_config),
    )
