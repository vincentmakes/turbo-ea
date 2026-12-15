"""Canonical data-quality scorer for cards.

A card's data-quality score is a weighted completeness ratio:
``filled_weight / total_weight * 100``. Two layers of weights feed it:

1. **Per-field weights** from the card type's ``fields_schema`` (default 1;
   ``weight <= 0`` excludes the field).
2. **Built-in contributor weights** — Description, Lifecycle, mandatory
   Relations, mandatory Tag groups and Stakeholders — which admins tune
   per card type via the reserved ``section_config.__dataQuality`` key (each
   default 1, 0 = exclude).

Description, Lifecycle and Stakeholders are each a single slot worth their
bucket weight. Relations and Tags multiply theirs by the number of *applicable
mandatory items*, because each of those genuinely has to be satisfied before
the card can be approved.

A **mandatory-field gate** precedes the ratio: while any visible required field
(excluding boolean and readonly fields) is empty, the score is pinned to 0.

The same gate covers the **mandatory built-in attributes** (discussion #1527):
a type lists, under the reserved ``section_config.__required`` key, which of
Description, Lifecycle and Subtype a card must have. "Empty" is the bucket's
own test (blank description, no lifecycle date, no subtype), and a requirement
nobody could meet does not apply: Description / Lifecycle whose section the
type hides, Subtype on a type with no subtypes. A bucket weight of 0 does not
lift a requirement, as it does not for a required field. The empty ones are
listed apart from the field keys
(``ScoreBreakdown.blocked_by_required_builtins``), since a custom field may be
keyed ``description``.

And it covers the **required stakeholder roles** (#1527): each stakeholder
role of a type can be marked ``required``, and a card is missing it while
nobody holds that role on it. An archived role's requirement does not apply
(nobody could be assigned it), and the requirement is independent of
``counts_for_quality``. The missing roles are listed apart again
(``ScoreBreakdown.blocked_by_required_roles``), since a role may be keyed like
a field or a built-in.

This is the single source of truth: ``cards.py``, ``ppm.py`` and
``turbolens_commit.py`` all call :func:`calc_data_quality`, and the batched
:func:`rescore_cards` runs the same :func:`score_card` over a
:class:`ScoringContext` loaded once per type and :class:`CardFacts` loaded once
per chunk. ``seed_demo.py``
keeps its own dict-based approximation because it runs before relations/tags
exist and cannot evaluate the mandatory buckets.
"""

from __future__ import annotations

import dataclasses
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.card import Card
from app.models.card_type import CardType
from app.models.stakeholder import Stakeholder
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.services.card_completeness import (
    NO_LINKS,
    LinkFacts,
    MandatoryConfig,
    load_link_facts,
    load_mandatory_config,
    mandatory_items,
    optional_relation_sides,
)
from app.services.derived_writes import derived_maintenance

# Reserved key on CardType.section_config holding the built-in weights.
DATA_QUALITY_CONFIG_KEY = "__dataQuality"
_BUILT_IN_BUCKETS = ("description", "lifecycle", "relations", "tags", "stakeholders")

# Reserved key on CardType.section_config listing the mandatory built-in
# attributes (#1527), and the attributes it may name, in canonical order.
REQUIRED_BUILTINS_KEY = "__required"
REQUIRED_BUILTINS: tuple[str, ...] = ("description", "lifecycle", "subtype")
# The built-ins that are card-detail sections an admin can hide.
_SECTION_BUILTINS = ("description", "lifecycle")
_REQUIRED_BUILTINS_HINT = ", ".join(REQUIRED_BUILTINS)


class RequiredBuiltinsError(ValueError):
    """A ``section_config.__required`` value a save may not store."""


def required_builtins(section_config: object) -> tuple[str, ...]:
    """The mandatory built-ins ``section_config`` lists, in canonical order.

    Tolerant, because an imported workspace bundle must never break scoring: a
    value that is not a list reads as none, and an entry that is not one of
    :data:`REQUIRED_BUILTINS` is ignored.
    """
    raw = section_config.get(REQUIRED_BUILTINS_KEY) if isinstance(section_config, dict) else None
    if not isinstance(raw, list):
        return ()
    listed = {entry for entry in raw if isinstance(entry, str)}
    return tuple(key for key in REQUIRED_BUILTINS if key in listed)


def _js_truthy(value: object) -> bool:
    """JavaScript's ``!!value`` for a JSON value: only null, false, 0 and ""
    are false (an empty list or object is true)."""
    if value is None or value is False or value == "":
        return False
    if isinstance(value, (int, float)):
        return value != 0
    return True


def section_hidden(section_config: object, key: str) -> bool:
    """Whether card detail hides the built-in section ``key``.

    Mirrors ``hidden`` of ``makeSectionConfigReader``
    (``frontend/src/features/cards/sectionConfig.ts``): ``!!sc[key]?.hidden``.
    Its legacy label lookup is for ``custom:N`` sections only, so a built-in
    section is read under its own key alone.
    """
    cfg = section_config.get(key) if isinstance(section_config, dict) else None
    return isinstance(cfg, dict) and _js_truthy(cfg.get("hidden"))


def effective_required_builtins(section_config: object) -> tuple[str, ...]:
    """:func:`required_builtins` less Description / Lifecycle while the type
    hides that section — a requirement nobody could see to meet."""
    return tuple(
        key
        for key in required_builtins(section_config)
        if key not in _SECTION_BUILTINS or not section_hidden(section_config, key)
    )


def validate_required_builtins(value: object) -> list[str]:
    """Check a ``section_config.__required`` value a save carries: a list of
    :data:`REQUIRED_BUILTINS` keys, each at most once. Returns it unchanged;
    raises :class:`RequiredBuiltinsError` otherwise."""
    if not isinstance(value, list):
        raise RequiredBuiltinsError(
            f"section_config.{REQUIRED_BUILTINS_KEY} must be a list of built-in "
            f"attributes ({_REQUIRED_BUILTINS_HINT})"
        )
    seen: set[str] = set()
    for entry in value:
        if not isinstance(entry, str) or entry not in REQUIRED_BUILTINS:
            raise RequiredBuiltinsError(
                f"section_config.{REQUIRED_BUILTINS_KEY}: {entry!r} is not a built-in "
                f"attribute ({_REQUIRED_BUILTINS_HINT})"
            )
        if entry in seen:
            raise RequiredBuiltinsError(
                f"section_config.{REQUIRED_BUILTINS_KEY} lists {entry!r} more than once"
            )
        seen.add(entry)
    return value


def _bucket_weight(dq_cfg: dict, name: str) -> float:
    """Return the admin-tuned weight for a built-in contributor.

    Defaults to 1 when unset; clamps negatives to 0; tolerant of bad values.
    """
    try:
        w = float(dq_cfg.get(name, 1))
    except (TypeError, ValueError):
        w = 1.0
    return w if w > 0 else 0.0


@dataclass(frozen=True)
class ScoringContext:
    """Everything about a card *type* the scorer reads, loaded once per type.

    ``mandatory`` is ``None`` when both the relations and tags buckets are
    switched off, and ``counting_role_keys`` is empty when the stakeholders
    bucket is off — in both cases nothing about the card is loaded for them.
    ``required_builtins`` is :func:`effective_required_builtins` of the type's
    ``section_config``. ``required_role_keys`` are the keys of the type's
    required, non-archived stakeholder roles in ``sort_order`` then key order;
    when it is empty (and no role counts) no assignment is loaded at all.
    """

    fields_schema: list
    subtypes: list | None
    dq_cfg: dict
    mandatory: MandatoryConfig | None
    counting_role_keys: tuple[str, ...]
    required_builtins: tuple[str, ...] = ()
    required_role_keys: tuple[str, ...] = ()


@dataclass(frozen=True)
class CardFacts:
    """What one card holds of the type's mandatory items, counting roles and
    required roles (``held_required_roles``: those somebody holds on it)."""

    links: LinkFacts = NO_LINKS
    holds_counting_stakeholder: bool = False
    held_required_roles: frozenset[str] = frozenset()


async def load_scoring_context(db: AsyncSession, type_key: str) -> ScoringContext | None:
    """Load a type's scoring config; ``None`` when the type does not exist."""
    # The required roles ride on the type row as one aggregated subquery, so a
    # type with every bucket off still costs a single statement. Archived
    # roles are left out: nobody can be assigned one, so its requirement does
    # not apply.
    required_roles = (
        select(
            func.array_agg(
                aggregate_order_by(
                    StakeholderRoleDefinition.key,
                    StakeholderRoleDefinition.sort_order,
                    StakeholderRoleDefinition.key,
                )
            )
        )
        .where(
            StakeholderRoleDefinition.card_type_key == CardType.key,
            StakeholderRoleDefinition.required.is_(True),
            StakeholderRoleDefinition.is_archived.is_(False),
        )
        .scalar_subquery()
    )
    row = (
        await db.execute(
            select(
                CardType.fields_schema,
                CardType.subtypes,
                CardType.section_config,
                required_roles,
            ).where(CardType.key == type_key)
        )
    ).one_or_none()
    if not row:
        return None
    schema, subtypes, section_config, required_role_keys = row
    dq_cfg = (section_config or {}).get(DATA_QUALITY_CONFIG_KEY) or {}
    required = effective_required_builtins(section_config)

    mandatory = None
    if _bucket_weight(dq_cfg, "relations") > 0 or _bucket_weight(dq_cfg, "tags") > 0:
        mandatory = await load_mandatory_config(db, type_key)

    # `counts_for_quality` is what keeps the stakeholders slot honest: a purely
    # passive role (the built-in `observer`) is excluded, so watching a card can
    # never stand in for owning it. Archived roles are excluded too, so an
    # assignment held under one does not fill the slot.
    role_keys: tuple[str, ...] = ()
    if _bucket_weight(dq_cfg, "stakeholders") > 0:
        role_keys = tuple(
            (
                await db.execute(
                    select(StakeholderRoleDefinition.key).where(
                        StakeholderRoleDefinition.card_type_key == type_key,
                        StakeholderRoleDefinition.is_archived.is_(False),
                        StakeholderRoleDefinition.counts_for_quality.is_(True),
                    )
                )
            ).scalars()
        )
    return ScoringContext(
        fields_schema=schema,
        subtypes=subtypes,
        dq_cfg=dq_cfg,
        mandatory=mandatory,
        counting_role_keys=role_keys,
        required_builtins=required,
        required_role_keys=tuple(required_role_keys or ()),
    )


async def load_scoring_facts(
    db: AsyncSession, ctx: ScoringContext, card_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, CardFacts]:
    """The per-card facts for ``card_ids``, in a fixed number of queries.

    Every id gets an entry. The cards must all be of the type ``ctx`` was
    loaded for.
    """
    ids = list(card_ids)
    links: dict[uuid.UUID, LinkFacts] = {}
    if ctx.mandatory is not None:
        links = await load_link_facts(db, ctx.mandatory, ids)
    # Which (card, role) pairs are held, over the counting and required roles
    # together: one query, and none when the type has neither.
    held: dict[uuid.UUID, set[str]] = {}
    wanted = set(ctx.counting_role_keys) | set(ctx.required_role_keys)
    if wanted:
        rows = await db.execute(
            select(Stakeholder.card_id, Stakeholder.role)
            .where(
                Stakeholder.card_id.in_(ids),
                Stakeholder.role.in_(sorted(wanted)),
            )
            .distinct()
        )
        for cid, role in rows:
            held.setdefault(cid, set()).add(role)
    counting = set(ctx.counting_role_keys)
    required = set(ctx.required_role_keys)
    return {
        cid: CardFacts(
            links=links.get(cid, NO_LINKS),
            holds_counting_stakeholder=bool(held.get(cid, set()) & counting),
            held_required_roles=frozenset(held.get(cid, set()) & required),
        )
        for cid in ids
    }


@dataclass(slots=True)
class Factor:
    """One slot of a card's score: what it is, what it weighs, whether it counts.

    ``kind`` is ``field``, ``description``, ``lifecycle``, ``relation``,
    ``tag_group`` or ``stakeholders``. ``key`` is the field key, the relation
    type key, the tag group id, or the bucket name for the three single slots.
    The rest is kind-specific and metamodel-only — never another card's id or
    name: ``section`` (field), ``side`` / ``other_type_key`` / ``label``
    (relation), ``name`` (tag group).
    """

    kind: str
    key: str
    weight: float
    filled: bool
    section: str | None = None
    side: str | None = None
    other_type_key: str | None = None
    label: str | None = None
    name: str | None = None


@dataclass(slots=True)
class ScoreBreakdown:
    """Why a card scores what it scores (#1334).

    ``score`` is exactly what :func:`score_card` returns. ``ungated_score`` is
    the weighted ratio before the mandatory-field gate; the two differ only
    while ``blocked_by_required`` (the empty required field keys),
    ``blocked_by_required_builtins`` (the empty mandatory built-ins, in
    :data:`REQUIRED_BUILTINS` order) or ``blocked_by_required_roles`` (the
    required stakeholder roles nobody holds, in the type's role order) is
    non-empty.
    """

    score: float
    ungated_score: float
    total_weight: float
    filled_weight: float
    blocked_by_required: list[str]
    factors: list[Factor]
    blocked_by_required_builtins: list[str] = dataclasses.field(default_factory=list)
    blocked_by_required_roles: list[str] = dataclasses.field(default_factory=list)

    def score_if_filled(self, factor: Factor) -> float:
        """The ungated score the card would reach with ``factor`` filled too."""
        if not self.total_weight:
            return 0.0
        return round((self.filled_weight + factor.weight) / self.total_weight * 100, 1)

    def gain(self, factor: Factor) -> float:
        """How many points filling ``factor`` adds to the (ungated) score."""
        if not self.total_weight:
            return 0.0
        return round(factor.weight / self.total_weight * 100, 1)


def score_breakdown(card: Card, ctx: ScoringContext, facts: CardFacts) -> ScoreBreakdown:
    """A card's data-quality score with every factor that went into it.

    Pure: everything it reads about the database is in ``ctx`` and ``facts``.
    It is the scorer itself — :func:`score_card` returns its ``score`` — so the
    breakdown a user reads and the score stored on the card cannot disagree.
    It runs on the bulk rescore path: no lookups, no labels, plain dataclasses.
    """
    schema, subtypes, dq_cfg = ctx.fields_schema, ctx.subtypes, ctx.dq_cfg

    # Determine hidden fields for the card's subtype
    hidden_keys: set[str] = set()
    if card.subtype and subtypes:
        for st in subtypes:
            if st.get("key") == card.subtype:
                hidden_keys = set(st.get("hidden_fields", []))
                break

    total_weight = 0.0
    filled_weight = 0.0
    attrs = card.attributes or {}
    factors: list[Factor] = []

    # Mandatory-field gate: while any visible required field is empty, the
    # score is pinned to 0 — the regular weighted calculation only applies once
    # every mandatory field is filled. Boolean fields are exempt (Not set is
    # one of a boolean's three states, #1266) and so are readonly (calculated) fields, whose value
    # the user cannot enter by hand. The ratio is still worked out below, so the
    # breakdown can say what the score would be once the gate lifts.
    blocked: list[str] = []
    for section in schema:
        for field in section.get("fields", []):
            if (
                not field.get("required")
                or field["key"] in hidden_keys
                or field.get("type") == "boolean"
                or field.get("readonly")
            ):
                continue
            val = attrs.get(field["key"])
            if val is None or val == "" or val == []:
                blocked.append(field["key"])

    for section in schema:
        for field in section.get("fields", []):
            if field["key"] in hidden_keys:
                continue
            weight = field.get("weight", 1)
            if weight <= 0:
                continue
            total_weight += weight
            val = attrs.get(field["key"])
            # `[]` is an emptied multiple_select — the mandatory gate above and
            # `_is_empty_attr` both read it as empty, so scoring it as filled
            # was a self-contradiction. A boolean has three states since #1266
            # (None / Yes / No): an explicit **No** is a maintained value and
            # counts, exactly like `0`; only None, "" and [] are empty — the
            # same rule as `isEmptyAttrValue` on the client, so the breakdown
            # never promises a gain that setting the field cannot deliver.
            filled = val is not None and val != "" and val != []
            if filled:
                filled_weight += weight
            factors.append(
                Factor("field", field["key"], weight, filled, section=section.get("section"))
            )

    # Description bucket (admin-tunable; default weight 1, 0 = exclude)
    desc_filled = bool(card.description and card.description.strip())
    desc_w = _bucket_weight(dq_cfg, "description")
    if desc_w > 0:
        total_weight += desc_w
        if desc_filled:
            filled_weight += desc_w
        factors.append(Factor("description", "description", desc_w, desc_filled))

    # Lifecycle bucket (at least one date set)
    lc = card.lifecycle or {}
    lc_filled = any(lc.get(p) for p in ("plan", "phaseIn", "active", "phaseOut", "endOfLife"))
    lc_w = _bucket_weight(dq_cfg, "lifecycle")
    if lc_w > 0:
        total_weight += lc_w
        if lc_filled:
            filled_weight += lc_w
        factors.append(Factor("lifecycle", "lifecycle", lc_w, lc_filled))

    # Mandatory relation sides and mandatory tag groups: each applicable item
    # contributes its bucket weight to total, and to filled only when satisfied.
    # (Summed as count × weight, as before, so the float is unchanged.)
    rel_w = _bucket_weight(dq_cfg, "relations")
    tag_w = _bucket_weight(dq_cfg, "tags")
    # (`mandatory` is loaded exactly when one of the two weights is on.)
    if ctx.mandatory is not None:
        sides, groups = mandatory_items(
            ctx.mandatory, facts.links, optional_relation_sides(subtypes, card.subtype)
        )
        if rel_w > 0:
            total_weight += len(sides) * rel_w
            filled_weight += sum(1 for _, held in sides if held) * rel_w
            factors.extend(
                Factor(
                    "relation",
                    s.key,
                    rel_w,
                    held,
                    side=s.side,
                    other_type_key=s.other_type_key,
                    label=s.label,
                )
                for s, held in sides
            )
        if tag_w > 0:
            total_weight += len(groups) * tag_w
            filled_weight += sum(1 for _, held in groups if held) * tag_w
            factors.extend(
                Factor("tag_group", str(tg.id), tag_w, held, name=tg.name) for tg, held in groups
            )

    # Stakeholders bucket: ONE yes/no slot, exactly like description and
    # lifecycle — is anybody assigned to this card, in a role that counts?
    #
    # It used to award one slot *per role defined on the type*, which the admin
    # UI never expressed: the Data quality panel shows a single slider and its
    # Score-composition bar draws it as a single slice, so a type carrying both
    # `responsible` and `observer` silently cost two slots and a card with an
    # owner named but nobody watching was capped at half the bucket (#944).
    # Relations and tags keep their per-item multiplication below — each
    # mandatory item genuinely has to be satisfied — but stakeholder roles
    # carry no mandatory flag, so "all of them or a partial score" was never a
    # rule anyone declared.
    #
    # `counts_for_quality` is what keeps this honest: a purely passive role
    # (the built-in `observer`) is excluded, so watching a card can never stand
    # in for owning it. Archived and non-counting roles are filtered out of
    # `counting_role_keys` (see `load_scoring_context`), so an assignment
    # held under one does not fill the slot.
    stake_w = _bucket_weight(dq_cfg, "stakeholders")
    # A type with no counting roles adds no slot at all, rather than one
    # nobody could ever fill. (`counting_role_keys` is only loaded while the
    # bucket is on.)
    if stake_w > 0 and ctx.counting_role_keys:
        total_weight += stake_w
        if facts.holds_counting_stakeholder:
            filled_weight += stake_w
        factors.append(
            Factor("stakeholders", "stakeholders", stake_w, facts.holds_counting_stakeholder)
        )

    # Mandatory built-ins (#1527) gate exactly like required fields, each
    # "empty" by its bucket's own test. Subtype applies only on a type that
    # defines a subtype; hidden sections are already left out of
    # `ctx.required_builtins`.
    empty_builtin = {
        "description": not desc_filled,
        "lifecycle": not lc_filled,
        "subtype": bool(subtypes) and not card.subtype,
    }
    blocked_builtins = [
        key for key in REQUIRED_BUILTINS if key in ctx.required_builtins and empty_builtin[key]
    ]
    # Required stakeholder roles (#1527) gate the same way while nobody holds
    # them; archived roles are already left out of `ctx.required_role_keys`.
    blocked_roles = [key for key in ctx.required_role_keys if key not in facts.held_required_roles]

    ungated = round((filled_weight / total_weight) * 100, 1) if total_weight else 0.0
    return ScoreBreakdown(
        score=0.0 if blocked or blocked_builtins or blocked_roles else ungated,
        ungated_score=ungated,
        total_weight=total_weight,
        filled_weight=filled_weight,
        blocked_by_required=blocked,
        factors=factors,
        blocked_by_required_builtins=blocked_builtins,
        blocked_by_required_roles=blocked_roles,
    )


def score_card(card: Card, ctx: ScoringContext, facts: CardFacts) -> float:
    """A card's data-quality score (0-100) from weighted completeness.

    Pure: everything it reads about the database is in ``ctx`` and ``facts``.
    """
    return score_breakdown(card, ctx, facts).score


async def calc_data_quality_breakdown(db: AsyncSession, card: Card) -> ScoreBreakdown | None:
    """One card's score with every factor behind it; None when its type is gone.

    The single way to score one card from the database: the stored score
    (:func:`calc_data_quality`) and the breakdown a user reads
    (``GET /cards/{id}/data-quality``) both come through here, so a change to
    how the facts are loaded cannot make the two disagree.
    """
    ctx = await load_scoring_context(db, card.type)
    if ctx is None:
        return None
    facts = await load_scoring_facts(db, ctx, [card.id])
    return score_breakdown(card, ctx, facts[card.id])


async def calc_data_quality(db: AsyncSession, card: Card) -> float:
    """Calculate a card's data-quality score (0-100) from weighted completeness."""
    breakdown = await calc_data_quality_breakdown(db, card)
    return breakdown.score if breakdown else 0.0


async def rescore_cards(
    db: AsyncSession, card_ids: Iterable[uuid.UUID], *, chunk_size: int = 500
) -> int:
    """Rescore the given cards; return how many stored scores changed.

    For the card-context mutations that feed the score but never go through
    ``PATCH /cards`` — stakeholders, relations, tags — and for the config
    changes ``rescore_card_type`` handles. Those all shape a built-in bucket,
    so without this the stored score silently reflects whatever the state was
    at the card's last edit.

    The ids may span several types (rollback, bulk stakeholder changes): each
    type's config is loaded once per call, and each chunk's facts in a fixed
    number of queries per type, so the cost does not grow with the card count.

    Never commits and never flushes: the caller owns the transaction, and in
    the bulk endpoints it owns a dry-run savepoint that must still be able to
    discard everything this wrote.
    """
    ids = list(dict.fromkeys(card_ids))
    changed = 0
    contexts: dict[str, ScoringContext | None] = {}
    for i in range(0, len(ids), chunk_size):
        chunk = ids[i : i + chunk_size]
        cards = (await db.execute(select(Card).where(Card.id.in_(chunk)))).scalars().all()
        by_type: dict[str, list[Card]] = {}
        for card in cards:
            by_type.setdefault(card.type, []).append(card)
        scores: list[tuple[Card, float]] = []
        for type_key, group in by_type.items():
            if type_key not in contexts:
                contexts[type_key] = await load_scoring_context(db, type_key)
            ctx = contexts[type_key]
            if ctx is None:
                scores.extend((card, 0.0) for card in group)
                continue
            facts = await load_scoring_facts(db, ctx, [card.id for card in group])
            scores.extend((card, score_card(card, ctx, facts[card.id])) for card in group)
        # Assigned only once every query of the chunk has run, so no autoflush
        # interleaves an UPDATE per card between them.
        for card, score in scores:
            if card.data_quality != score:
                card.data_quality = score
                changed += 1
    return changed


async def rescore_card_type(db: AsyncSession, type_key: str) -> int:
    """Rescore every active card of a type after a scoring-config change.

    Changing a card type's weights, or which of its stakeholder roles count,
    moves the denominator for every card of that type at once — so the change
    has to take effect immediately rather than waiting for each card to be
    edited. Does not commit; the caller owns the transaction.
    """
    ids = list(
        (
            await db.execute(select(Card.id).where(Card.type == type_key, Card.status == "ACTIVE"))
        ).scalars()
    )
    # Config-driven housekeeping: the admin who moved a weight did not review
    # every card of the type, so their Modified dates must not say otherwise.
    with derived_maintenance(db):
        return await rescore_cards(db, ids)


async def recompute_all_data_quality(db: AsyncSession, *, chunk_size: int = 500) -> int:
    """Rescore ``data_quality`` for every non-archived card. Returns the count
    of cards whose stored score changed.

    Used wherever scores may have been produced by something other than the
    canonical scorer above — the demo seed's dict-based approximation, or an
    older workspace importer — so the Dashboard's Average Completion reflects
    the same math everywhere.
    """
    ids = list((await db.execute(select(Card.id).where(Card.status != "ARCHIVED"))).scalars().all())
    with derived_maintenance(db):
        changed = await rescore_cards(db, ids, chunk_size=chunk_size)
        await db.flush()
    return changed
