"""Apply a parsed workspace bundle into the live database.

Two entry points share one engine:

* :func:`apply_bundle` writes the bundle flat in the caller's transaction and
  commits once. Sections run in dependency order; per-row failures are recorded
  on the section result (not raised), while an unexpected section error aborts
  the whole import so the job handler can roll back and mark it failed.
* :func:`diff_bundle` runs the *same* engine inside a single savepoint that is
  rolled back at the end, so the returned counts reflect exactly what an apply
  would do (including same-batch parent/endpoint resolution) without persisting
  anything — the dry-run preview.

Running every section in one transaction scope (no per-section savepoint
released mid-run) keeps cards created in the cards pass visible to the
relations/tags passes.

Idempotent upsert-by-natural-key throughout: metamodel/config by key, settings
by merge, users by email, cards by ``external_id``/``(type, parent, name)``,
relations by ``(type, source, target)``. Re-importing the same bundle is a
no-op (all-skip).
"""

from __future__ import annotations

import functools
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import timezone
from typing import Any

from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import (
    migrate_legacy_app_permissions,
    strip_legacy_card_permissions,
    with_legacy_cost_grant,
)
from app.models.app_settings import AppSettings
from app.models.architecture_decision import ArchitectureDecision
from app.models.architecture_decision_link import ArchitectureDecisionLink
from app.models.bookmark import Bookmark, bookmark_shares
from app.models.card import Card
from app.models.card_type import CardType
from app.models.card_type_category import CardTypeCategory
from app.models.diagram import Diagram, diagram_cards
from app.models.diagram_group import DiagramGroup, diagram_group_members
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.role import Role
from app.models.stakeholder_role_definition import StakeholderRoleDefinition
from app.models.tag import CardTag, Tag, TagGroup
from app.models.user import User
from app.services import (
    approval_gate,
    archimate,
    card_reference,
    card_type_categories,
    decision_links_legacy,
)
from app.services.attachment_validation import sniff_raster_image
from app.services.card_resolver import CardResolver
from app.services.lifecycle import normalize_relation_lifecycle
from app.services.permission_service import PermissionService
from app.services.principle_service import ensure_principle_references
from app.services.relation_orientation import oriented
from app.services.workspace_io import append_only as ao
from app.services.workspace_io import exporter as exp
from app.services.workspace_io import remap as rm
from app.services.workspace_io import schema
from app.services.workspace_io.bundle import WorkspaceBundle, from_cell
from app.services.workspace_io.entities import NOT_AN_IMAGE, _nullable, apply_entity_section
from app.services.workspace_io.rights import import_rights, section_gate
from app.services.workspace_io.secrets import (
    GENERAL_SECRET_PATHS,
    portable_general_settings,
)
from app.services.workspace_io.sections import (
    ENTITY_SECTIONS,
    SHEET_BOOKMARK_SHARES,
    SHEET_DIAGRAM_CARDS,
    SHEET_DIAGRAM_GROUP_MEMBERS,
)

# Roles a synthetic (auto-created) user may take. Anything else falls back to
# ``member`` so an export from a customised role set can't grant elevated
# access on the target.
_SAFE_SYNTHETIC_ROLE = "member"


@dataclass(frozen=True)
class PendingCardEvent:
    """A ``card.created`` event the Cards pass holds until the run stands."""

    event_type: str
    data: dict[str, Any]
    card_id: uuid.UUID
    user_id: uuid.UUID

    async def publish(self, db: AsyncSession) -> None:
        from app.services.event_bus import event_bus

        await event_bus.publish(
            self.event_type, self.data, db=db, card_id=self.card_id, user_id=self.user_id
        )


@dataclass
class SectionResult:
    sheet: str
    created: int = 0
    updated: int = 0
    skipped: int = 0
    conflict: int = 0
    failed: int = 0
    errors: list[str] = field(default_factory=list)
    # Reason-keyed skip counters (e.g. {"identical": 30}). Keys are stable
    # snake_case identifiers translated client-side; a skip is almost always
    # "already present on this instance — no action needed".
    skip_reasons: dict[str, int] = field(default_factory=dict)
    # What translating the ids inside this section's blobs did (#1246):
    # remapped / relinked_by_name / unresolved / ambiguous / … / healed.
    references: dict[str, int] = field(default_factory=dict)
    # How many of ``errors`` are reference notes (a diagram card the name
    # fallback could not place). Capped so they cannot crowd out a row failure.
    reference_notes: int = field(default=0, repr=False)
    # Things the admin should act on that are neither a skip nor an error,
    # keyed like ``skip_reasons`` (e.g. {"users_deactivated": 3}, #1435).
    notes: dict[str, int] = field(default_factory=dict)

    def note(self, key: str, n: int = 1) -> None:
        self.notes[key] = self.notes.get(key, 0) + n

    def skip(self, reason: str = "already_present") -> None:
        self.skipped += 1
        self.skip_reasons[reason] = self.skip_reasons.get(reason, 0) + 1

    def note_references(self, tally: rm.RewriteTally, *, healed: bool = False) -> None:
        """Fold one row's rewrite into the section. A healed row — an earlier
        import's row whose stale ids were rewritten in place — counts as an
        update and is named as such."""
        for key, n in tally.counts.items():
            self.references[key] = self.references.get(key, 0) + n
        room = rm.MAX_MESSAGES - self.reference_notes
        if room > 0 and tally.messages:
            self.errors.extend(tally.messages[:room])
            self.reference_notes += min(room, len(tally.messages))
        if healed:
            self.updated += 1
            self.references["healed"] = self.references.get("healed", 0) + 1

    def as_dict(self) -> dict[str, Any]:
        return {
            "sheet": self.sheet,
            "created": self.created,
            "updated": self.updated,
            "skipped": self.skipped,
            "conflict": self.conflict,
            "failed": self.failed,
            "errors": self.errors[:50],
            "errors_total": len(self.errors),
            "skip_reasons": dict(self.skip_reasons),
            "references": dict(self.references),
            "notes": dict(self.notes),
        }


@dataclass
class ApplyResult:
    dry_run: bool
    sections: list[SectionResult] = field(default_factory=list)
    # Extensions the imported workspace uses (an ``ext`` stamp on a card
    # type's section, field or subtype) that are not installed here, sorted.
    # A workspace bundle carries what an extension added — fields, values,
    # calculations — but never the install itself, so the admin is told what
    # to install again (#1515). Filled for a whole-workspace import only.
    missing_extensions: list[str] = field(default_factory=list)
    # Rows an append-only run (a community content pack) may not create: each
    # would attach to something the run did not create, or sits on a sheet
    # the rule refuses. Filled only under ``append_only``; the caller's
    # ``check`` refuses the run when it is not empty.
    append_only_problems: list[str] = field(default_factory=list)

    @property
    def total_failed(self) -> int:
        return sum(s.failed for s in self.sections)

    @property
    def total_conflict(self) -> int:
        return sum(s.conflict for s in self.sections)

    def as_dict(self) -> dict[str, Any]:
        out = {
            "dry_run": self.dry_run,
            "sections": [s.as_dict() for s in self.sections],
            "missing_extensions": list(self.missing_extensions),
            "totals": {
                "created": sum(s.created for s in self.sections),
                "updated": sum(s.updated for s in self.sections),
                "skipped": sum(s.skipped for s in self.sections),
                "conflict": self.total_conflict,
                "failed": self.total_failed,
            },
        }
        if self.append_only_problems:
            out["append_only_problems"] = list(self.append_only_problems[:50])
        return out


def _coerce(row: dict[str, Any], columns: tuple[str, ...], json_cols: frozenset[str]) -> dict:
    """Coerce one sheet row into column values.

    A column the sheet does not carry is left out of the result entirely,
    rather than coerced to None. "This bundle has nothing to say about the
    column" is not the same statement as "set this column to NULL": a bundle
    written before the column existed, or a hand-authored content pack that
    lists only the columns it cares about, must not blank it — and for a
    NOT NULL column with a default, writing None fails the insert outright.
    An empty *cell* in a column the sheet does declare still clears the value,
    so exports keep their ability to blank a field.
    """
    out: dict[str, Any] = {}
    for col in columns:
        if col not in row:
            continue
        out[col] = from_cell(row[col], is_json=col in json_cols)
    return out


def _update_if_changed(current: Any, data: dict[str, Any], cols, sr: SectionResult) -> None:
    """Write only the columns that actually differ. Counts the row as
    ``updated`` when something changed and ``skipped`` when it's identical, so
    re-importing an unchanged export into the same instance is a true no-op."""
    # A column the bundle does not carry is left alone — see _coerce.
    changed = [c for c in cols if c in data and getattr(current, c) != data[c]]
    for col in changed:
        setattr(current, col, data[col])
    if changed:
        sr.updated += 1
    else:
        sr.skip("identical")


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


async def apply_bundle(db: AsyncSession, bundle: WorkspaceBundle, user: User) -> ApplyResult:
    missing = await missing_extensions(db, bundle)
    result = await _run(db, bundle, user, dry_run=False)
    result.missing_extensions = missing
    return result


async def diff_bundle(db: AsyncSession, bundle: WorkspaceBundle, user: User) -> ApplyResult:
    missing = await missing_extensions(db, bundle)
    result = await _run(db, bundle, user, dry_run=True)
    result.missing_extensions = missing
    return result


async def missing_extensions(db: AsyncSession, bundle: WorkspaceBundle) -> list[str]:
    """The extension keys the bundle's card types are stamped with that have
    no install on this instance (no ``extensions`` row other than
    ``removed``; a disabled or failed install still counts), sorted.

    Only the whole-workspace import asks: a content pack's own stamps name the
    extension being installed, so :func:`apply_selected` never reports them.
    A cell that does not parse names nothing here — the card-types pass
    reports it.
    """
    from app.models.extension import Extension
    from app.services.extensions.contribution_guard import stamps_in

    used: set[str] = set()
    for row in bundle.rows(schema.SHEET_CARD_TYPES):
        try:
            data = _coerce(row, ("fields_schema", "subtypes"), exp.CARD_TYPE_JSON)
        except ValueError:
            continue
        used |= stamps_in(data.get("fields_schema"), data.get("subtypes"))
    if not used:
        return []
    # Every live install, not only the used keys: the table holds a handful of
    # rows, and the set difference below is what keeps the answer to ``used``.
    installed = set(
        (await db.execute(select(Extension.key).where(Extension.status != "removed"))).scalars()
    )
    return sorted(used - installed)


async def apply_selected(
    db: AsyncSession,
    bundle: WorkspaceBundle,
    user: User,
    *,
    sheets: set[str],
    dry_run: bool,
    check: Callable[[ApplyResult], None] | None = None,
    append_only: bool = False,
) -> ApplyResult:
    """Run the apply engine over a subset of sheets.

    Public facade for callers outside workspace transfer (the Extension
    Store's content packs) that reuse the idempotent upsert engine —
    built-in protection, topo-sorted cards, dry-run via savepoint — over an in-memory
    :class:`WorkspaceBundle` carrying only the listed sheets.

    ``check`` sees the result once every section has run and before anything
    commits; raising from it aborts the run. In a dry run the savepoint is
    rolled back as always; in a real apply nothing is committed and the
    caller rolls the transaction back (a community content pack's append-only
    rule uses this, so it holds at the real apply too).

    ``append_only`` holds every row the run creates to what the same run
    created (:mod:`workspace_io.append_only`), refuses every sheet that does
    not report what it attaches to, and clamps the columns whose effect
    reaches beyond the row. What breaks the rule lands in
    ``result.append_only_problems`` for ``check`` to refuse, so it needs one.
    """
    if append_only and check is None:
        raise ValueError("an append-only run needs a check that refuses its problems")
    return await _run(
        db, bundle, user, dry_run=dry_run, sheets=sheets, check=check, append_only=append_only
    )


async def _run(
    db: AsyncSession,
    bundle: WorkspaceBundle,
    user: User,
    *,
    dry_run: bool,
    sheets: set[str] | None = None,
    check: Callable[[ApplyResult], None] | None = None,
    append_only: bool = False,
) -> ApplyResult:
    with ao.append_only_run(append_only) as ledger:
        return await _run_sections(
            db, bundle, user, dry_run=dry_run, sheets=sheets, check=check, ledger=ledger
        )


async def _run_sections(
    db: AsyncSession,
    bundle: WorkspaceBundle,
    user: User,
    *,
    dry_run: bool,
    sheets: set[str] | None,
    check: Callable[[ApplyResult], None] | None,
    ledger: ao.AppendOnlyLedger | None,
) -> ApplyResult:
    result = ApplyResult(dry_run=dry_run)

    # Mirror the proven bulk-create dry-run pattern: ONE savepoint for the whole
    # preview, rolled back at the end. The real apply runs flat in the caller's
    # transaction and commits once. Either way every section runs in the SAME
    # transaction scope, so cards created in the cards pass are visible to the
    # relations/tags passes (a per-section savepoint that releases mid-run would
    # break that visibility under the test harness's savepoint-restart fixture).
    root = await db.begin_nested() if dry_run else None

    def _wanted(sheet: str) -> bool:
        if not (sheets is None or sheet in sheets):
            return False
        if ledger is not None and sheet not in ao.APPEND_ONLY_SECTIONS:
            # Refused by default: a sheet whose applier does not report what
            # its rows attach to never runs append-only. One with no rows is
            # simply skipped.
            if bundle.rows(sheet):
                ledger.refuse_sheet(sheet)
            return False
        return True

    # What the importer may decide beside content. Asked before any section runs,
    # so a role the bundle itself changes cannot answer for it.
    rights = await import_rights(db, user, sheets)

    # Source-instance id → target id for every card, relation and tag the core
    # passes create or match, so the entity sections can translate the ids
    # their blobs hold (#1246).
    id_map = rm.IdMap()
    # Card events wait until every section has run and ``check`` passed: the
    # event bus hands a message to its live subscribers (browsers, extension
    # handlers) at publish time, so an event published mid-run would announce
    # a card that a refused apply then rolls back.
    pending_events: list[PendingCardEvent] = []

    sections: list[tuple[str, Callable[..., Awaitable[None]]]] = [
        # Categories first: the card types name them, and a built-in one on the
        # target must win over whatever the bundle carries.
        (schema.SHEET_CARD_TYPE_CATEGORIES, _apply_card_type_categories),
        (
            schema.SHEET_CARD_TYPES,
            functools.partial(_apply_card_types, may_set_permissions=rights.metamodel),
        ),
        (schema.SHEET_RELATION_TYPES, _apply_relation_types),
        *(
            (
                sec.sheet,
                functools.partial(_apply_roles, may_set_permissions=rights.roles)
                if sec.sheet == schema.SHEET_ROLES
                else _make_config_applier(sec, may_set_permissions=rights.metamodel),
            )
            for sec in schema.CONFIG_SECTIONS
            if sec.sheet != schema.SHEET_CARD_TYPE_CATEGORIES
        ),
        (schema.SHEET_TAG_GROUPS, _apply_tag_groups),
        (schema.SHEET_TAGS, functools.partial(_apply_tags, id_map=id_map)),
        (
            schema.SHEET_USERS,
            functools.partial(_apply_users, id_map=id_map, may_create=rights.users),
        ),
        (schema.SHEET_SETTINGS, _apply_settings),
        (schema.SHEET_CARDS, _make_cards_applier(user, id_map, pending_events)),
        (schema.SHEET_CARD_TAGS, functools.partial(_apply_card_tags, id_map=id_map)),
        (schema.SHEET_RELATIONS, functools.partial(_apply_relations, id_map=id_map)),
    ]

    try:
        for sheet, applier in sections:
            if not _wanted(sheet):
                continue
            sr = SectionResult(sheet=sheet)
            result.sections.append(sr)
            await applier(db, bundle, sr, dry_run)
        # The Principles sheet does not carry the source's references (each
        # instance numbers its own), so number whatever that section created.
        await ensure_principle_references(db)

        # --- Generic entity sections (module + card-context tables) -----
        # Built after the cards pass so every card FK resolves. Cards never
        # preserve UUIDs; module rows do, so intra-module FKs copy verbatim.
        wanted_entity_sections = [ent for ent in ENTITY_SECTIONS if _wanted(ent.sheet)]
        needs_resolver = bool(wanted_entity_sections) or _wanted(SHEET_DIAGRAM_CARDS)
        # Only these sections read the card resolver and the email map, so
        # nothing is loaded for a run that applies none of them.
        if needs_resolver or _wanted(SHEET_BOOKMARK_SHARES):
            ent_resolver, email_to_id = await _load_entity_context(db)
        remap_ctx = None
        if wanted_entity_sections:
            remap_ctx = await _load_remap_context(
                db, bundle, id_map, ent_resolver, wanted_entity_sections
            )
        # An older bundle's decisions carry ``related_decisions``: note which
        # decisions exist before the entity pass, so only the ones it creates
        # are given their links and dates afterwards.
        adr_ids_before = await _legacy_adr_baseline(db, bundle) if _wanted(SHEET_ADRS) else None
        # Rows matched by natural key (and refused rows), by sheet, for the
        # sections below them.
        matched: dict[str, dict] = {}
        for ent in wanted_entity_sections:
            sr = SectionResult(sheet=ent.sheet)
            result.sections.append(sr)
            gate = await section_gate(db, ent.sheet, rights) if bundle.rows(ent.sheet) else None
            await apply_entity_section(
                db, ent, bundle, sr, ent_resolver, email_to_id, remap_ctx, matched, gate
            )
        if adr_ids_before is not None:
            await _apply_legacy_decisions(db, bundle, result, adr_ids_before)

        if _wanted(SHEET_DIAGRAM_CARDS):
            sr = SectionResult(sheet=SHEET_DIAGRAM_CARDS)
            result.sections.append(sr)
            await _apply_diagram_cards(db, bundle, sr, ent_resolver, id_map)

        if _wanted(SHEET_DIAGRAM_GROUP_MEMBERS):
            sr = SectionResult(sheet=SHEET_DIAGRAM_GROUP_MEMBERS)
            result.sections.append(sr)
            await _apply_diagram_group_members(db, bundle, sr)

        if _wanted(SHEET_BOOKMARK_SHARES):
            sr = SectionResult(sheet=SHEET_BOOKMARK_SHARES)
            result.sections.append(sr)
            await _apply_bookmark_shares(db, bundle, sr, email_to_id)

        # --- Final calculation + data-quality pass --------------------------
        # Re-run calculated fields and rescore every active card, now that
        # tags, relations, stakeholders, and PPM data are all in place.
        # Running during the cards pass would evaluate relation-dependent
        # formulas against an empty landscape (clobbering exported values) and
        # score the relation/tag/stakeholder buckets as unfilled. Covering ALL
        # cards (not just imported ones) also heals rows mis-scored by earlier
        # importer versions. Runs in dry-run too (the savepoint rolls it back)
        # so a preview exercises the same code path as an apply. Skipped for
        # selective runs that touch no card-affecting sheet.
        if sheets is None or sheets & {
            schema.SHEET_CARDS,
            schema.SHEET_CARD_TAGS,
            schema.SHEET_RELATIONS,
            schema.SHEET_CALCULATIONS,
        }:
            await _finalize_cards(db)
        if ledger is not None:
            result.append_only_problems = list(ledger.problems)
        if check is not None:
            check(result)
        if not dry_run:
            for event in pending_events:
                await event.publish(db)
    finally:
        if root is not None:
            await root.rollback()

    if not dry_run:
        await db.commit()
        # An import can rewrite roles and card types, both of which the
        # permission checks read through a per-process cache. Drop them so the
        # imported RBAC takes effect immediately rather than up to a TTL later.
        PermissionService.invalidate_role_cache()
        PermissionService.invalidate_srd_cache()
        PermissionService.invalidate_type_permission_cache()
    return result


SHEET_ADRS = "Adrs"
SHEET_ADR_LINKS = "AdrLinks"


async def _legacy_adr_baseline(db: AsyncSession, bundle: WorkspaceBundle) -> set[uuid.UUID] | None:
    """The decision ids already on this instance, when ``bundle`` is an older
    one whose ``Adrs`` sheet still carries ``related_decisions``; else ``None``."""
    rows = bundle.rows(SHEET_ADRS)
    if not any(decision_links_legacy.LEGACY_COLUMN in row for row in rows):
        return None
    return set((await db.execute(select(ArchitectureDecision.id))).scalars().all())


async def _apply_legacy_decisions(
    db: AsyncSession,
    bundle: WorkspaceBundle,
    result: ApplyResult,
    ids_before: set[uuid.UUID],
) -> None:
    """Bring the decisions an older bundle just created up to the register.

    Each ``related_decisions`` entry that names a decision of the bundle
    becomes a ``relates`` link (``decision_links_legacy.plan_bundle_links``:
    self links, missing targets and pairs already linked are skipped), counted
    as created on the ``AdrLinks`` section; and a signed decision's empty
    ``decided_on`` / ``effective_from`` take the UTC date of ``signed_at``, as
    migration 167 did for the decisions already stored (not counted: those
    rows are counted as created by the ``Adrs`` section). Only decisions this
    import created are touched, so a re-import changes nothing. Runs in the
    dry run too: the preview's savepoint rolls it back.
    """
    present = set((await db.execute(select(ArchitectureDecision.id))).scalars().all())
    created = present - ids_before
    if not created:
        return
    existing = (
        await db.execute(
            select(ArchitectureDecisionLink.source_id, ArchitectureDecisionLink.target_id).where(
                ArchitectureDecisionLink.source_id.in_(created)
            )
        )
    ).all()
    pairs = decision_links_legacy.plan_bundle_links(
        bundle.rows(SHEET_ADRS),
        created_ids=created,
        present_ids=present,
        existing_pairs=[(row[0], row[1]) for row in existing],
    )
    if pairs:
        sr = next((s for s in result.sections if s.sheet == SHEET_ADR_LINKS), None)
        if sr is None:
            sr = SectionResult(sheet=SHEET_ADR_LINKS)
            result.sections.append(sr)
        for source, target in pairs:
            db.add(ArchitectureDecisionLink(source_id=source, target_id=target, kind="relates"))
            sr.created += 1

    signed = (
        (
            await db.execute(
                select(ArchitectureDecision).where(
                    ArchitectureDecision.id.in_(created),
                    ArchitectureDecision.status == "signed",
                    ArchitectureDecision.signed_at.is_not(None),
                )
            )
        )
        .scalars()
        .all()
    )
    for adr in signed:
        signed_on = adr.signed_at.astimezone(timezone.utc).date()
        if adr.decided_on is None:
            adr.decided_on = signed_on
        if adr.effective_from is None:
            adr.effective_from = signed_on
    await db.flush()


async def _load_entity_context(db) -> tuple[CardResolver, dict[str, uuid.UUID]]:
    """The card resolver and email → user id map the entity sections share."""
    all_types = {str(k) for (k,) in (await db.execute(select(CardType.key))).all()}
    resolver = await CardResolver.load(db, all_types)
    users = (await db.execute(select(User))).scalars().all()
    return resolver, {u.email.lower(): u.id for u in users}


def _card_end(
    ids: rm.IdMap, resolver: CardResolver, ctype: Any, cref: Any, source_card_id: Any
) -> uuid.UUID | None:
    """The card a row names: by its id on the source first — exact, and the only
    way to reach an archived card, which the reference resolver never sees —
    then by reference."""
    mapped = ids.lookup(rm.CARDS, source_card_id)
    if mapped is not None:
        return uuid.UUID(mapped)
    if not ctype or not cref:
        return None
    res = resolver.resolve(str(ctype), str(cref))
    return res.card_id if res.status == "resolved" else None


def _relation_key(
    row: dict[str, Any], ids: rm.IdMap, resolver: CardResolver, rt_by_key: dict[str, Any]
) -> tuple[str, uuid.UUID, uuid.UUID] | None:
    """``(type, source_id, target_id)`` for a Relations row, in the relation
    type's direction — the one rule both the relations pass and the id-map
    backfill resolve an end by. None when an end cannot be found."""
    rtype = row.get("type")
    source_type, source_ref, target_type, target_ref = (
        row.get(k) for k in ("source_type", "source_ref", "target_type", "target_ref")
    )
    if not rtype or not all((source_type, source_ref, target_type, target_ref)):
        return None
    s_id = _card_end(ids, resolver, source_type, source_ref, row.get("source_card_id"))
    t_id = _card_end(ids, resolver, target_type, target_ref, row.get("target_card_id"))
    if s_id is None or t_id is None:
        return None
    # A bundle from an instance that still held a relation stored the other
    # way round lands in the relation type's direction here (#1140).
    source_id, target_id = oriented(
        rt_by_key.get(str(rtype)), s_id, t_id, str(source_type), str(target_type)
    )
    return str(rtype), source_id, target_id


def _card_row_ref(row: dict[str, Any]) -> str:
    return schema.build_ref_string(
        schema.split_escaped_path(row.get("parent_path") or ""), str(row.get("name") or "")
    )


async def _load_remap_context(
    db,
    bundle: WorkspaceBundle,
    id_map: rm.IdMap,
    resolver: CardResolver,
    wanted_sections,
) -> rm.RemapContext:
    """Everything the entity sections' blob rewriters consult (#1246).

    The core passes already recorded what they created or matched; this fills
    in what a run did not apply (a selective run over module sheets only) by
    resolving each bundle row's natural key, and — for a bundle written before
    ``source_id`` existed — builds the indexes the diagram name fallback reads.
    """
    ctx = rm.RemapContext(ids=id_map)
    card_rows = bundle.rows(schema.SHEET_CARDS)
    sheets = {sec.sheet for sec in wanted_sections}
    wants_diagrams = "Diagrams" in sheets

    def _resolve(ctype: str, ref: str) -> uuid.UUID | None:
        res = resolver.resolve(ctype, ref)
        return res.card_id if res.status == "resolved" else None

    rm.backfill(
        card_rows,
        id_map,
        rm.CARDS,
        lambda row: _resolve(str(row.get("type") or ""), _card_row_ref(row)),
    )

    tag_rows = bundle.rows(schema.SHEET_TAGS)
    if any(rm.canonical_uuid(r.get(schema.SOURCE_ID_COLUMN)) for r in tag_rows):
        group_name = {g.id: g.name for g in (await db.execute(select(TagGroup))).scalars().all()}
        tag_index = {
            (group_name.get(t.tag_group_id), t.name): t.id
            for t in (await db.execute(select(Tag))).scalars().all()
        }
        rm.backfill(
            tag_rows,
            id_map,
            rm.TAGS,
            lambda row: tag_index.get((row.get("group_name"), row.get("name"))),
        )

    # A selective run that did not apply the Users sheet still maps the users
    # the target already has, by e-mail.
    user_ids = {
        email.lower(): uid
        for email, uid in (await db.execute(select(User.email, User.id))).all()
        if email
    }
    rm.backfill(
        bundle.rows(schema.SHEET_USERS),
        id_map,
        rm.USERS,
        lambda row: user_ids.get(str(row.get("email") or "").strip().lower()),
    )

    ctx.legacy = not rm.bundle_carries_source_ids(card_rows)
    if ctx.legacy and "ProcessElements" in sheets:
        rm.harvest_legacy_process_refs(bundle.rows("ProcessElements"), id_map, _resolve)

    # Relation ids only live in diagram XML, so nothing else needs them.
    if not wants_diagrams:
        return ctx
    rt_by_key = {rt.key: rt for rt in (await db.execute(select(RelationType))).scalars().all()}
    rel_rows = (
        await db.execute(select(Relation.type, Relation.source_id, Relation.target_id, Relation.id))
    ).all()
    ctx.relations_by_ends = {
        (rel.type, str(rel.source_id), str(rel.target_id)): str(rel.id) for rel in rel_rows
    }

    def _resolve_relation(row: dict[str, Any]) -> uuid.UUID | None:
        key = _relation_key(row, id_map, resolver, rt_by_key)
        if key is None:
            return None
        rel_id = ctx.relations_by_ends.get((key[0], str(key[1]), str(key[2])))
        return uuid.UUID(rel_id) if rel_id else None

    rm.backfill(bundle.rows(schema.SHEET_RELATIONS), id_map, rm.RELATIONS, _resolve_relation)

    if ctx.legacy:
        cards = (await db.execute(select(Card.id, Card.type, Card.name, Card.status))).all()
        ctx.live_card_ids = {str(c.id) for c in cards}
        for c in cards:
            if c.status == "ACTIVE":
                key = (c.type, (c.name or "").strip().lower())
                ctx.cards_by_type_name.setdefault(key, []).append(str(c.id))
        for row in bundle.rows(SHEET_DIAGRAM_CARDS):
            found = _card_end(
                id_map, resolver, row.get("card_type"), row.get("card_ref"), row.get("card_id")
            )
            if found is not None and row.get("diagram_id"):
                hints = ctx.diagram_card_hints.setdefault(str(row["diagram_id"]).lower(), set())
                hints.add(str(found))
    return ctx


async def _apply_diagram_cards(
    db, bundle: WorkspaceBundle, sr: SectionResult, resolver, id_map: rm.IdMap | None = None
) -> None:
    """Bespoke Diagram↔Card association (preserved diagram_id + resolved card)."""
    ids = id_map if id_map is not None else rm.IdMap()
    rows = bundle.rows(SHEET_DIAGRAM_CARDS)
    if not rows:
        return
    existing = {(r.diagram_id, r.card_id) for r in (await db.execute(select(diagram_cards))).all()}
    existing_diagrams = set((await db.execute(select(Diagram.id))).scalars().all())
    for row in rows:
        diagram_id = row.get("diagram_id")
        ctype = row.get("card_type")
        cref = row.get("card_ref")
        if not diagram_id or not ctype or not cref:
            sr.failed += 1
            continue
        diag_uuid = uuid.UUID(str(diagram_id))
        card_id = _card_end(ids, resolver, ctype, cref, row.get("card_id"))
        if diag_uuid not in existing_diagrams or card_id is None:
            sr.conflict += 1
            continue
        pair = (diag_uuid, card_id)
        if pair in existing:
            sr.skip("already_present")
            continue
        await db.execute(diagram_cards.insert().values(diagram_id=diag_uuid, card_id=card_id))
        existing.add(pair)
        sr.created += 1


async def _apply_diagram_group_members(db, bundle: WorkspaceBundle, sr: SectionResult) -> None:
    """Bespoke Diagram↔Group membership — both PKs are preserved on import."""
    rows = bundle.rows(SHEET_DIAGRAM_GROUP_MEMBERS)
    if not rows:
        return
    existing = {
        (r.diagram_id, r.group_id) for r in (await db.execute(select(diagram_group_members))).all()
    }
    existing_diagrams = set((await db.execute(select(Diagram.id))).scalars().all())
    existing_groups = set((await db.execute(select(DiagramGroup.id))).scalars().all())
    for row in rows:
        diagram_id = row.get("diagram_id")
        group_id = row.get("group_id")
        if not diagram_id or not group_id:
            sr.failed += 1
            continue
        diag_uuid = uuid.UUID(str(diagram_id))
        grp_uuid = uuid.UUID(str(group_id))
        if diag_uuid not in existing_diagrams or grp_uuid not in existing_groups:
            sr.conflict += 1
            continue
        pair = (diag_uuid, grp_uuid)
        if pair in existing:
            sr.skip("already_present")
            continue
        await db.execute(
            diagram_group_members.insert().values(diagram_id=diag_uuid, group_id=grp_uuid)
        )
        existing.add(pair)
        sr.created += 1


async def _apply_bookmark_shares(
    db, bundle: WorkspaceBundle, sr: SectionResult, email_to_id: dict[str, Any]
) -> None:
    """Bespoke Bookmark↔User share — preserved bookmark PK + email-matched user."""
    rows = bundle.rows(SHEET_BOOKMARK_SHARES)
    if not rows:
        return
    existing = {
        (r.bookmark_id, r.user_id) for r in (await db.execute(select(bookmark_shares))).all()
    }
    existing_bookmarks = set((await db.execute(select(Bookmark.id))).scalars().all())
    for row in rows:
        bookmark_id = row.get("bookmark_id")
        email = row.get("user_email")
        if not bookmark_id or not email:
            sr.failed += 1
            continue
        bm_uuid = uuid.UUID(str(bookmark_id))
        user_id = email_to_id.get(str(email).lower())
        if bm_uuid not in existing_bookmarks or user_id is None:
            sr.conflict += 1
            sr.errors.append(
                f"bookmark share: bookmark {bookmark_id!r} or user {email!r} not found — skipped"
            )
            continue
        pair = (bm_uuid, user_id)
        if pair in existing:
            sr.skip("already_present")
            continue
        await db.execute(
            bookmark_shares.insert().values(
                bookmark_id=bm_uuid, user_id=user_id, can_edit=bool(row.get("can_edit"))
            )
        )
        existing.add(pair)
        sr.created += 1


# ---------------------------------------------------------------------------
# Metamodel
# ---------------------------------------------------------------------------


async def _apply_card_types(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    may_set_permissions: bool = True,
) -> None:
    """The CardTypes sheet. ``may_set_permissions`` says whether the importer may
    decide what a role may do on a type; without it a type keeps the overrides it
    has, and a new one has none (every role's landscape-wide rights apply)."""
    withheld = 0
    existing = {ct.key: ct for ct in (await db.execute(select(CardType))).scalars().all()}
    # A row replaces fields_schema / subtypes / section_config whole. What an
    # active extension contributed to a type on THIS instance is kept, by the
    # same guard a metamodel save runs — before the comparison, so a re-import
    # is a no-op and the preview shows exactly what the apply writes.
    from app.services.extensions import contribution_guard
    from app.services.extensions.registry import extension_registry

    await extension_registry.refresh_from_db(db)
    active_keys = contribution_guard.active_extension_keys()
    for row in bundle.rows(schema.SHEET_CARD_TYPES):
        data = _coerce(row, exp.CARD_TYPE_COLUMNS, exp.CARD_TYPE_JSON)
        # NOT NULL JSONB columns: a hand-authored content pack may declare the
        # column and leave the cell blank, which `from_cell` reads as None and
        # the insert would reject. An absent column is still left alone (see
        # `_coerce`) — this only normalises a declared-but-empty cell.
        for not_null_json in ("reference_config", "role_permissions", "translations"):
            if not_null_json in data and data[not_null_json] is None:
                data[not_null_json] = {}
        key = data.get("key")
        if not key:
            sr.failed += 1
            continue
        current = existing.get(key)
        if "role_permissions" in data:
            stored_cells = (current.role_permissions if current is not None else None) or {}
            if may_set_permissions:
                data["role_permissions"], problem = _type_cells(
                    data["role_permissions"], stored_cells
                )
                if problem:
                    sr.errors.append(f"{schema.SHEET_CARD_TYPES}: type {key!r}: {problem}")
            else:
                withheld += data.pop("role_permissions") != stored_cells
        # A bundle without the ``archimate_element`` column predates the
        # ArchiMate mapping: it has nothing to say about a subtype's element
        # either, so keep what the stored subtypes carry (matched by key)
        # rather than letting the whole-list replace drop it.
        if (
            "archimate_element" not in data
            and current is not None
            and isinstance(data.get("subtypes"), list)
        ):
            stored_elements = {
                st.get("key"): st.get("archimate_element")
                for st in current.subtypes or []
                if isinstance(st, dict) and st.get("archimate_element")
            }
            data["subtypes"] = [
                {**st, "archimate_element": stored_elements[st.get("key")]}
                if isinstance(st, dict)
                and "archimate_element" not in st
                and st.get("key") in stored_elements
                else st
                for st in data["subtypes"]
            ]
        # An element id outside the vocabulary (a hand-built sheet) would fail
        # the flush on the String(60) column: leave the stored value alone.
        element = data.get("archimate_element")
        if element and element not in archimate.ARCHIMATE_ELEMENTS:
            data.pop("archimate_element")
            sr.errors.append(f"card type {key!r}: unknown ArchiMate element {element!r} ignored")
        # The approval requirements (#1494) come from a spreadsheet: a whole
        # number may read back as 70.0, a blank switch must not write NULL into
        # the NOT NULL column, and a value the columns cannot hold is dropped
        # with a line in the report (the stored value stays).
        sr.errors.extend(
            f"card type {key!r}: {message}" for message in approval_gate.clean_policy_row(data)
        )
        # A type new here is guarded too, against nothing stored: the same
        # stamp rule as for a type this instance has (no forged stamps of an
        # extension installed here), and no transient read flags written.
        contribution_guard.guard_card_type_row(
            data,
            stored_schema=None if current is None else current.fields_schema,
            stored_subtypes=None if current is None else current.subtypes,
            stored_config=None if current is None else current.section_config,
            active_keys=active_keys,
            mode="import",
            installed=contribution_guard.installed_contributions(str(key)),
        )
        ao.clamp(schema.SHEET_CARD_TYPES, data, created=current is None)
        if current is None:
            ct = CardType(**{k: v for k, v in data.items()})
            db.add(ct)
            existing[key] = ct
            sr.created += 1
            if (ledger := ao.ledger()) is not None:
                ledger.record(ao.CARD_TYPE, key)
        else:
            # Never flip a built-in type's identity; merge mutable schema only.
            # (The row was matched by key, so the key itself never differs.)
            cols = [c for c in exp.CARD_TYPE_COLUMNS if c != "built_in"]
            _update_if_changed(current, data, cols, sr)
    _report_withheld(sr, schema.SHEET_CARD_TYPES, withheld)
    await db.flush()
    # A bundle older than the category registry (or a content pack that ships
    # no CardTypeCategories sheet) still names its layers: adopt any the
    # registry lacks, so the type editor never refuses to save such a type.
    await card_type_categories.ensure_categories(db, (ct.category for ct in existing.values()))
    if not dry_run:
        # Fallback only: the guard above already kept every active
        # contribution of the types this instance had, so this finds nothing
        # to do unless a contribution was missing before the import.
        from app.services.extensions.field_contributions import heal_contributions

        await heal_contributions(db)


# The one column of a built-in category a bundle may change: its place in the
# layer order. Label, colour and translations stay locked.
_BUILT_IN_CATEGORY_MOVABLE = frozenset({"sort_order"})
# Columns a bundle never changes on a category it matched: the key is what it
# was matched by, and ``built_in`` is the target instance's own verdict.
_CATEGORY_IMMUTABLE_COLUMNS = frozenset({"key", "built_in"})


async def _apply_card_type_categories(
    db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool
) -> None:
    """Create the categories the target lacks and update its custom ones.

    On a target row that is ``built_in`` only ``sort_order`` is applied: the
    four default layers' label, colour and translations are locked on every
    instance, so a bundle carrying a recoloured default cannot repaint the
    target's, but their place in the layer order is the admin's (a custom
    layer may sit between two defaults) and must survive a transfer. Such a
    row counts as updated when it moved, and is skipped ``built_in_locked``
    only when the bundle wanted to change a locked column and nothing moved.
    ``built_in`` is never flipped either way. A target row the bundle does not
    carry is left alone."""
    sec = next(s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_CARD_TYPE_CATEGORIES)
    existing = {c.key: c for c in (await db.execute(select(CardTypeCategory))).scalars().all()}
    for row in bundle.rows(schema.SHEET_CARD_TYPE_CATEGORIES):
        data = _coerce(row, sec.columns, sec.json_columns)
        key = data.get("key")
        if not isinstance(key, str) or not key.strip():
            sr.failed += 1
            continue
        key = key.strip()
        data["key"] = key
        if data.get("translations") is None and "translations" in data:
            data["translations"] = {}
        current = existing.get(key)
        ao.clamp(schema.SHEET_CARD_TYPE_CATEGORIES, data, created=current is None)
        if current is None:
            fresh = {k: v for k, v in data.items() if v is not None}
            fresh.setdefault("label", key)
            if "sort_order" not in fresh:
                fresh["sort_order"] = await card_type_categories.next_sort_order(db)
            # A built-in layer exists on every instance; one arriving here is a
            # bundle's own invention and lands as an ordinary custom row — the
            # model's default, like the colour a row does not carry.
            fresh.pop("built_in", None)
            obj = CardTypeCategory(**fresh)
            db.add(obj)
            existing[key] = obj
            await db.flush()
            sr.created += 1
        else:
            cols = [c for c in sec.columns if c not in _CATEGORY_IMMUTABLE_COLUMNS]
            if not current.built_in:
                _update_if_changed(current, data, cols, sr)
                continue
            differs = [c for c in cols if c in data and getattr(current, c) != data[c]]
            moved = [c for c in differs if c in _BUILT_IN_CATEGORY_MOVABLE]
            for col in moved:
                setattr(current, col, data[col])
            if moved:
                sr.updated += 1
            elif differs:
                sr.skip("built_in_locked")
            else:
                sr.skip("identical")
    await db.flush()


async def _apply_relation_types(
    db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool
) -> None:
    existing = {rt.key: rt for rt in (await db.execute(select(RelationType))).scalars().all()}
    # Relation types are keyed by ``key`` alone. Any number of them may share an
    # ordered (source, target) pair — the bundle is applied as authored, matching
    # what the API (metamodel.py) and the platform-migration importer accept.
    for row in bundle.rows(schema.SHEET_RELATION_TYPES):
        data = _coerce(row, exp.RELATION_TYPE_COLUMNS, exp.RELATION_TYPE_JSON)
        # An empty ``lifecycle_enabled`` cell (a hand-built sheet) says nothing
        # about the switch: it must not write NULL into a NOT NULL column.
        if data.get("lifecycle_enabled") is None:
            data.pop("lifecycle_enabled", None)
        # The same for the NOT NULL ``archimate_inverse`` switch.
        if data.get("archimate_inverse") is None:
            data.pop("archimate_inverse", None)
        key = data.get("key")
        if not key:
            sr.failed += 1
            continue
        # A relationship id outside the vocabulary (a hand-built sheet) would
        # fail the flush on the String(30) column: leave the stored value alone.
        relationship = data.get("archimate_relationship")
        if relationship and relationship not in archimate.ARCHIMATE_RELATIONSHIPS:
            data.pop("archimate_relationship")
            sr.errors.append(
                f"relation type {key!r}: unknown ArchiMate relationship {relationship!r} ignored"
            )
        current = existing.get(key)
        ao.clamp(schema.SHEET_RELATION_TYPES, data, created=current is None)
        if current is None:
            rt = RelationType(**{k: v for k, v in data.items()})
            db.add(rt)
            existing[key] = rt
            sr.created += 1
        else:
            # Matched by key, so only the built-in flag needs keeping out.
            cols = [c for c in exp.RELATION_TYPE_COLUMNS if c != "built_in"]
            _update_if_changed(current, data, cols, sr)
    await db.flush()


# ---------------------------------------------------------------------------
# Declarative config sections
# ---------------------------------------------------------------------------


# The first release whose stakeholder role maps carry ``card.view_costs``.
VIEW_COSTS_SINCE = (2, 206, 0)


def _predates_view_costs(bundle: WorkspaceBundle) -> bool:
    """True for a bundle exported by a release older than ``VIEW_COSTS_SINCE``."""
    version = bundle.app_version
    return version is not None and version < VIEW_COSTS_SINCE


_WILDCARD = "*"
_NEVER_GRANTS = "an import never grants full access (*), it was left out"
_NEVER_REMOVES = "an import never removes full access (*), it was kept"
_UNREADABLE = "its permissions are not a permission map, they were left out"


def _keep_wildcard(
    incoming: Any, current: dict[str, Any] | None
) -> tuple[dict[str, Any], str | None]:
    """``incoming`` role permissions with full access (``"*"``) as this instance
    has it, and what to report when the bundle would have changed that.

    Full access is only ever given or taken on the Roles page: a bundle that
    adds it would make its author an administrator, and one that drops it would
    lock every administrator out. ``current`` is ``None`` for a new role. A cell
    that holds no permission map at all changes nothing.
    """
    if not isinstance(incoming, dict):
        return current or {}, _UNREADABLE
    wanted, held = bool(incoming.get(_WILDCARD)), bool((current or {}).get(_WILDCARD))
    if wanted == held:
        return incoming, None
    if wanted:
        kept = {k: v for k, v in incoming.items() if k != _WILDCARD}
        return kept, _NEVER_GRANTS
    return {**incoming, _WILDCARD: True}, _NEVER_REMOVES


def _type_cells(incoming: Any, stored: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
    """A card type's per-role permission cells without full access, and what to
    report. ``*`` means nothing there today; it is not kept to mean something later."""
    if not isinstance(incoming, dict):
        return stored, _UNREADABLE
    kept = {
        role: {k: v for k, v in cells.items() if k != _WILDCARD}
        if isinstance(cells, dict)
        else cells
        for role, cells in incoming.items()
        if role != _WILDCARD
    }
    return kept, None if kept == incoming else _NEVER_GRANTS


def _report_withheld(sr: SectionResult, sheet: str, rows: int) -> None:
    """Say that ``rows`` landed without the permissions the bundle carried."""
    if rows:
        sr.conflict += rows
        sr.errors.append(
            f"{sheet}: importing permissions needs the permission to manage the metamodel "
            f"(admin.metamodel) — the permissions of {rows} row(s) skipped"
        )


async def _apply_roles(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    may_set_permissions: bool,
) -> None:
    """The Roles sheet, for an importer who may edit roles on this instance.

    ``admin.import_workspace`` alone must not decide what a role may do: without
    ``admin.roles`` every row is left out and reported, and the import goes on.
    """
    rows = bundle.rows(schema.SHEET_ROLES)
    if not rows:
        return
    if not may_set_permissions:
        sr.conflict += len(rows)
        sr.errors.append(
            f"{schema.SHEET_ROLES}: importing roles needs the permission to manage roles "
            f"(admin.roles) — {len(rows)} row(s) skipped"
        )
        return
    [sec] = [s for s in schema.CONFIG_SECTIONS if s.sheet == schema.SHEET_ROLES]
    await _make_config_applier(sec)(db, bundle, sr, dry_run)


def _withhold_permissions(data: dict[str, Any], current: StakeholderRoleDefinition | None) -> bool:
    """Take out of a stakeholder-role row what decides who may do what; returns
    whether it would have changed anything."""
    stored = (current.permissions if current is not None else None) or {}
    changed = "permissions" in data and data.pop("permissions") != stored
    if current is not None and current.is_archived and not data.get("is_archived", True):
        del data["is_archived"]
        changed = True
    return changed


def _make_config_applier(sec: schema.ConfigSection, *, may_set_permissions: bool = True):
    """``may_set_permissions`` concerns the stakeholder roles: without it a role
    keeps its permission map, and a new one takes the model's default, which
    grants nothing. An archived one stays archived too: restoring it would give
    everyone who holds it its permissions back."""

    async def _apply(db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool) -> None:
        withheld = 0
        existing_rows = (await db.execute(select(sec.model))).scalars().all()
        index: dict[tuple, Any] = {
            tuple(getattr(r, k) for k in sec.natural_key): r for r in existing_rows
        }
        ledger = ao.ledger()
        references = ao.CONFIG_REFERENCES.get(sec.sheet, {})
        for row_no, row in enumerate(bundle.rows(sec.sheet)):
            data = _coerce(row, sec.columns, sec.json_columns)
            # An empty cell cannot clear a NOT NULL column (a calculation's
            # ``blanks_as_zero`` / ``recalculate_daily`` switches in a
            # hand-written content pack): it says nothing, like a column the
            # sheet does not carry, so the row keeps its value — or takes the
            # column's default when it is created.
            data = {k: v for k, v in data.items() if v is not None or _nullable(sec.model, k)}
            # A bundle exported from an install that predates the permission
            # renames carries keys the validators would reject. This path writes
            # straight onto the model, bypassing Pydantic entirely, so without
            # this an old bundle would silently re-poison a repaired instance
            # and break its role editor — the very bug 140 exists to fix, only
            # reintroduced through the back door and with no migration watching.
            #
            # The two tiers are normalised differently on purpose: dead
            # card-level keys are dropped (they grant nothing), while app-level
            # keys are renamed onto the permissions they still mean, so an
            # import never silently revokes access a role actually had.
            #
            # ``card.view_costs`` is the same promise the other way round: a
            # bundle exported before the key existed describes roles that all
            # showed costs, so they keep doing so (Observer excepted) — the rule
            # migration 175 applied to an upgraded install. A bundle that names
            # no older version is taken at its word: no key, no cost access.
            if "permissions" in data:
                if sec.model is StakeholderRoleDefinition:
                    perms = strip_legacy_card_permissions(data["permissions"])
                    if _predates_view_costs(bundle):
                        perms = with_legacy_cost_grant(str(data.get("key")), perms)
                    data["permissions"] = perms
                elif sec.model is Role:
                    data["permissions"] = migrate_legacy_app_permissions(data["permissions"])
            nk = tuple(data.get(k) for k in sec.natural_key)
            if any(part is None for part in nk):
                sr.failed += 1
                continue
            current = index.get(nk)
            if sec.model is StakeholderRoleDefinition and not may_set_permissions:
                withheld += _withhold_permissions(data, current)
            elif "permissions" in data:
                data["permissions"], problem = _keep_wildcard(
                    data["permissions"], current.permissions if current is not None else None
                )
                if problem:
                    sr.errors.append(f"{sec.sheet}: role {data['key']!r}: {problem}")
            ao.clamp(sec.sheet, data, created=current is None)
            if current is None:
                if ledger is not None and not all(
                    ledger.require(
                        kind,
                        data.get(col),
                        row=ao.row_label(sec.sheet, row_no),
                        label=data.get(col),
                    )
                    for col, kind in references.items()
                ):
                    continue
                obj = sec.model(**{k: v for k, v in data.items()})
                db.add(obj)
                index[nk] = obj
                sr.created += 1
            else:
                cols = [c for c in sec.columns if c not in sec.natural_key]
                _update_if_changed(current, data, cols, sr)
        _report_withheld(sr, sec.sheet, withheld)
        await db.flush()

    return _apply


# ---------------------------------------------------------------------------
# Tags
# ---------------------------------------------------------------------------


async def _apply_tag_groups(db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool) -> None:
    existing = {g.name: g for g in (await db.execute(select(TagGroup))).scalars().all()}
    created: list[TagGroup] = []
    for row in bundle.rows(schema.SHEET_TAG_GROUPS):
        data = _coerce(row, exp.TAG_GROUP_COLUMNS, exp.TAG_GROUP_JSON)
        name = data.get("name")
        if not name:
            sr.failed += 1
            continue
        current = existing.get(name)
        ao.clamp(schema.SHEET_TAG_GROUPS, data, created=current is None)
        if current is None:
            g = TagGroup(**{k: v for k, v in data.items()})
            db.add(g)
            existing[name] = g
            sr.created += 1
            created.append(g)
        else:
            # Matched by name, so the name itself never differs.
            _update_if_changed(current, data, exp.TAG_GROUP_COLUMNS, sr)
    await db.flush()
    if (ledger := ao.ledger()) is not None:
        for g in created:
            ledger.record(ao.TAG_GROUP, g.id)


async def _apply_tags(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    id_map: rm.IdMap | None = None,
) -> None:
    ids = id_map if id_map is not None else rm.IdMap()
    groups = {g.name: g for g in (await db.execute(select(TagGroup))).scalars().all()}
    existing = {
        (t.tag_group_id, t.name): t for t in (await db.execute(select(Tag))).scalars().all()
    }
    ledger = ao.ledger()
    for index, row in enumerate(bundle.rows(schema.SHEET_TAGS)):
        group_name = row.get("group_name")
        name = row.get("name")
        group = groups.get(group_name)
        if group is None or not name:
            sr.conflict += 1
            sr.errors.append(f"tag {name!r}: group {group_name!r} not found — skipped")
            continue
        nk = (group.id, name)
        current = existing.get(nk)
        source_id = row.get(schema.SOURCE_ID_COLUMN)
        if current is None:
            if ledger is not None and not ledger.require(
                ao.TAG_GROUP,
                group.id,
                row=ao.row_label(schema.SHEET_TAGS, index),
                label=group.name,
            ):
                continue
            tag = Tag(
                id=uuid.uuid4(),
                tag_group_id=group.id,
                name=name,
                description=row.get("description"),
                color=row.get("color"),
                sort_order=row.get("sort_order") or 0,
            )
            db.add(tag)
            existing[nk] = tag
            ids.record(rm.TAGS, source_id, tag.id)
            sr.created += 1
            if ledger is not None:
                ledger.record(ao.TAG, tag.id)
        else:
            ids.record(rm.TAGS, source_id, current.id)
            new_desc = row.get("description")
            new_color = row.get("color")
            new_order = row.get("sort_order") or 0
            if (
                current.color != new_color
                or current.sort_order != new_order
                or current.description != new_desc
            ):
                current.description = new_desc
                current.color = new_color
                current.sort_order = new_order
                sr.updated += 1
            else:
                sr.skip("identical")
    await db.flush()


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


async def _apply_users(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    id_map: rm.IdMap | None = None,
    may_create: bool = True,
) -> None:
    """Create the users the target lacks (matched by e-mail) and record where
    every bundle user's id landed — created or matched, in a dry run too — so
    the user ids inside rich text and signatory lists can follow (2.200.0).
    A bundle without ``source_id`` records nothing. ``may_create`` is whether the
    importer may manage users: without it a missing user is left out and reported,
    and one that exists is still matched."""
    refused = 0
    ids = id_map if id_map is not None else rm.IdMap()
    valid_roles = {r for (r,) in (await db.execute(select(Role.key))).all()}
    existing = {u.email.lower(): u.id for u in (await db.execute(select(User))).scalars().all()}
    for row in bundle.rows(schema.SHEET_USERS):
        email = (row.get("email") or "").strip()
        if not email:
            sr.failed += 1
            continue
        if email.lower() in existing:
            ids.record(rm.USERS, row.get(schema.SOURCE_ID_COLUMN), existing[email.lower()])
            sr.skip("user_exists")
            continue
        if not may_create:
            refused += 1
            continue
        role = row.get("role")
        if role not in valid_roles:
            role = _SAFE_SYNTHETIC_ROLE
        user = User(
            id=uuid.uuid4(),
            email=email,
            display_name=row.get("display_name") or email,
            role=role,
            is_active=False,  # synthetic users land deactivated; admin enables them
            auth_provider=row.get("auth_provider") or "local",
            locale=row.get("locale") or "en",
        )
        db.add(user)
        existing[email.lower()] = user.id
        ids.record(rm.USERS, row.get(schema.SOURCE_ID_COLUMN), user.id)
        sr.created += 1
        # No password travels, so a created user cannot sign in until an admin
        # activates them: the preview and the result say how many (#1435).
        sr.note("users_deactivated")
    if refused:
        sr.conflict += refused
        sr.errors.append(
            f"{schema.SHEET_USERS}: creating users needs the permission to manage users "
            f"(admin.users) — {refused} row(s) skipped"
        )
    await db.flush()


# ---------------------------------------------------------------------------
# Settings (only what travels is written; the target keeps the rest)
# ---------------------------------------------------------------------------


async def _apply_settings(db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool) -> None:
    row_obj = (
        await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    ).scalar_one_or_none()
    if row_obj is None:
        row_obj = AppSettings()  # the singleton: its id and both blobs take their defaults
        db.add(row_obj)

    # The exporter serialises every Settings ``value`` cell as JSON (a dict for
    # the general settings, plain strings for the MIME types), so parse them all
    # the same way.
    incoming: dict[str, Any] = {}
    for row in bundle.rows(schema.SHEET_SETTINGS):
        key = row.get("key")
        if key:
            incoming[key] = from_cell(row.get("value"), is_json=True)

    # The incoming blob is cut down to what travels before the merge: the
    # exporter's own definition, so a bundle written before the SSO, AI and
    # access settings stayed behind, or edited by hand, cannot change them here
    # or plant a credential. The merge only adds and replaces keys, so the
    # target keeps its own.
    #
    # An ``email_settings`` row (older bundles carry one) is not read at all:
    # how this instance sends mail, and the public address in the links it
    # sends, is never the source's (#1507). Applying it also switched the
    # running mail transport during the preview, which no rollback undid.
    if "general_settings" in incoming and isinstance(incoming["general_settings"], dict):
        general = dict(row_obj.general_settings or {})
        clean_general = portable_general_settings(incoming["general_settings"])
        merged = _merge_settings(general, clean_general, GENERAL_SECRET_PATHS)
        if merged != (row_obj.general_settings or {}):
            row_obj.general_settings = merged
            sr.updated += 1
        else:
            sr.skip("identical")
    # Branding binaries live in assets/branding/logo.<ext> / favicon.<ext>. Their
    # type is read from the bytes: the ``custom_*_mime`` rows are what the source
    # called them, and both images are served to visitors with no account.
    logo = _branding_image(bundle, "logo", sr)
    if logo is not None:
        row_obj.custom_logo, row_obj.custom_logo_mime = logo
    favicon = _branding_image(bundle, "favicon", sr)
    if favicon is not None:
        row_obj.custom_favicon, row_obj.custom_favicon_mime = favicon
    await db.flush()


def _branding_image(
    bundle: WorkspaceBundle, name: str, sr: SectionResult
) -> tuple[bytes, str] | None:
    """The bundle's logo or favicon with its sniffed type, or ``None`` when it
    carries none or one no upload would accept (reported)."""
    data = _find_asset(bundle, f"branding/{name}")
    if data is None:
        return None
    mime = sniff_raster_image(data)
    if mime is None:
        sr.conflict += 1
        sr.errors.append(f"{schema.SHEET_SETTINGS}: {name} {NOT_AN_IMAGE} — skipped")
        return None
    return data, mime


def _find_asset(bundle: WorkspaceBundle, prefix: str) -> bytes | None:
    """Return the first asset whose path matches ``prefix`` (any extension).

    Iterates names and reads the one match — the store may be lazy, so asking
    for every value here would inflate the whole assets tree.
    """
    for path in bundle.assets.keys():
        if path == prefix or path.startswith(prefix + "."):
            return bundle.assets.get(path)
    return None


def _merge_settings(
    target: dict[str, Any], incoming: dict[str, Any], secret_paths: tuple[tuple[str, ...], ...]
) -> dict[str, Any]:
    """Merge ``incoming`` into ``target``, block by block, never writing a secret path.

    The exporter strips secrets, so a bundle carrying one is hand-edited or
    malicious — an incoming secret leaf is ignored entirely (it would land
    unencrypted), and the target's own value is always preserved. An incoming
    block is merged into the target's, or into an empty one when the target
    has none: copying it whole is how a secret inside it used to get through.
    """
    secret_leaves = {p[0] for p in secret_paths if len(p) == 1}
    merged = dict(target)
    for key, value in incoming.items():
        if key in secret_leaves:
            continue
        if isinstance(value, dict):
            current = merged.get(key)
            sub_secrets = tuple(p[1:] for p in secret_paths if p and p[0] == key)
            merged[key] = _merge_settings(
                current if isinstance(current, dict) else {}, value, sub_secrets
            )
        else:
            merged[key] = value
    return merged


# ---------------------------------------------------------------------------
# Cards (topological create-or-skip)
# ---------------------------------------------------------------------------


async def _finalize_cards(db) -> None:
    """Re-run calculated fields and rescore data quality for every active card.

    Mirrors the live card routes: calculations run with the same PPM-managed
    field exclusions (``costBudget``/``costActual`` when budget/cost lines
    exist — the PPM entity sections have already been applied at this point),
    then the data-quality score is derived from the final attribute state.
    """
    from app.services.calculation_engine import run_calculations_for_card
    from app.services.card_write_service import _get_ppm_exclusions
    from app.services.data_quality import calc_data_quality
    from app.services.derived_writes import derived_maintenance

    ids = list((await db.execute(select(Card.id).where(Card.status != "ARCHIVED"))).scalars().all())
    # Cards the bundle created carry their own `card.created` event; cards the
    # target already had are only being rescored, so this pass must not re-date
    # the whole inventory to the moment of the import.
    with derived_maintenance(db):
        for i in range(0, len(ids), 500):
            chunk = ids[i : i + 500]
            cards = (await db.execute(select(Card).where(Card.id.in_(chunk)))).scalars().all()
            for card in cards:
                ppm_excl = await _get_ppm_exclusions(db, card)
                await run_calculations_for_card(db, card, exclude_fields=ppm_excl)
                score = await calc_data_quality(db, card)
                if card.data_quality != score:
                    card.data_quality = score
        await db.flush()


def _make_cards_applier(
    user: User,
    id_map: rm.IdMap | None = None,
    pending_events: list[PendingCardEvent] | None = None,
):
    """The Cards pass. ``pending_events`` collects the ``card.created`` events
    for the caller to publish once the run is known to stand; without it each
    is published as its card lands."""
    ids = id_map if id_map is not None else rm.IdMap()

    async def _apply(db, bundle: WorkspaceBundle, sr: SectionResult, dry_run: bool) -> None:
        from app.services.card_write_service import (
            _check_hierarchy_depth,
            _sync_hierarchy_levels,
            _validate_url_attributes,
        )

        rows = bundle.rows(schema.SHEET_CARDS)
        type_keys: set[str] = {str(r["type"]) for r in rows if r.get("type")}
        resolver = await CardResolver.load(db, type_keys)
        # Archived rows match the archived card they already landed as — the
        # ACTIVE-only resolver above cannot see one — by the same path rule.
        archived: CardResolver | None = None
        if any(r.get("status") == "ARCHIVED" for r in rows):
            archived = await CardResolver.load(db, type_keys, status="ARCHIVED")

        # Parents (shorter parent_path) before children — a valid topo order
        # for trees because a child's parent has exactly one fewer segment.
        def depth(r: dict) -> int:
            return len(schema.split_escaped_path(r.get("parent_path") or ""))

        created_refs: dict[tuple[str, str], Any] = {}
        # Every card already here, any status, by id — one query rather than
        # one per row for the source-id match below.
        type_by_id: dict[str, str] = {
            str(cid): ctype for cid, ctype in (await db.execute(select(Card.id, Card.type))).all()
        }

        ledger = ao.ledger()
        for index, row in sorted(enumerate(rows), key=lambda pair: depth(pair[1])):
            data = _coerce(row, exp.CARD_COLUMNS, exp.CARD_JSON)
            type_key = data.get("type")
            name = data.get("name")
            if not type_key or not name:
                sr.failed += 1
                continue
            parent_path = data.get("parent_path") or ""
            own_ref = _card_row_ref(data)
            external_id = data.get("external_id")
            source_id = row.get(schema.SOURCE_ID_COLUMN)

            # Skip if already present (idempotency): by created this batch, by
            # the card's own id (a re-import into the instance it came from),
            # by external_id, resolvable in the live DB, or — for an archived
            # row, which neither of the last two can see — by the archived card
            # it already landed as. Every match records where the row's id went.
            if (type_key, own_ref) in created_refs:
                ids.record(rm.CARDS, source_id, created_refs[(type_key, own_ref)])
                sr.skip("duplicate_in_bundle")
                continue
            same = _card_by_source_id(type_by_id, type_key, source_id)
            if same is not None:
                ids.record(rm.CARDS, source_id, same)
                sr.skip("already_present")
                continue
            if external_id:
                hit = await _card_by_external_id(db, type_key, external_id)
                if hit:
                    ids.record(rm.CARDS, source_id, hit[0])
                    sr.skip("already_present")
                    continue
            if archived is not None and data.get("status") == "ARCHIVED":
                gone = await _archived_card_match(
                    db, archived, type_key, own_ref, data.get("reference"), external_id
                )
                if gone is not None:
                    ids.record(rm.CARDS, source_id, gone)
                    sr.skip("already_present")
                    continue
            existing = resolver.resolve(type_key, own_ref)
            if existing.status == "resolved":
                ids.record(rm.CARDS, source_id, existing.card_id)
                sr.skip("already_present")
                continue
            if existing.status == "ambiguous":
                sr.skip("ambiguous_match")
                continue

            ao.clamp(schema.SHEET_CARDS, data, created=True)
            # Resolve parent.
            resolved_parent = None
            if parent_path.strip():
                if (type_key, parent_path) in created_refs:
                    resolved_parent = created_refs[(type_key, parent_path)]
                elif ledger is not None:
                    # Append-only: a parent is a card this run created, never
                    # one resolved among the cards already here.
                    ledger.problems.append(
                        f"{ao.row_label(schema.SHEET_CARDS, index)}: would attach to the "
                        f"existing card {parent_path!r} as its parent, which this pack "
                        "did not create"
                    )
                    continue
                else:
                    pres = resolver.resolve(type_key, parent_path)
                    if pres.status == "resolved":
                        resolved_parent = pres.card_id
                    else:
                        sr.conflict += 1
                        sr.errors.append(f"card {name!r}: parent {parent_path!r} not found")
                        continue

            # One savepoint per row, as bulk create does: a row refused after
            # it was added — the depth check reads the flushed card, a value too
            # long for its column fails at flush — must leave nothing behind and
            # must not take the rows after it down with it.
            row_sp = await db.begin_nested()
            try:
                await _validate_url_attributes(db, type_key, data.get("attributes") or {})
                # Carry the human-readable reference verbatim so IDs stay stable
                # across a move/restore. On a unique-index collision, regenerate
                # from the type config (auto/custom) else drop it, keeping the card
                # importable.
                resolved_reference = data.get("reference") or None
                if resolved_reference:
                    clash = (
                        await db.execute(
                            select(exists().where(Card.reference == resolved_reference))
                        )
                    ).scalar()
                    if clash:
                        ct = (
                            await db.execute(select(CardType).where(CardType.key == type_key))
                        ).scalar_one_or_none()
                        mode = card_reference.get_mode(ct) if ct is not None else "off"
                        if mode != "off":
                            cfg = ct.reference_config or {}
                            resolved_reference = await card_reference.next_reference_for_prefix(
                                db,
                                str(cfg.get("prefix") or ""),
                                int(cfg.get("start", card_reference.DEFAULT_START)),
                                int(cfg.get("padding", card_reference.DEFAULT_PADDING)),
                            )
                        else:
                            resolved_reference = None
                card = Card(
                    type=type_key,
                    subtype=data.get("subtype"),
                    name=name,
                    description=data.get("description"),
                    parent_id=resolved_parent,
                    parent_label=(
                        data.get("parent_label") if resolved_parent is not None else None
                    ),
                    lifecycle=data.get("lifecycle") or {},
                    attributes=data.get("attributes") or {},
                    external_id=external_id,
                    reference=resolved_reference,
                    alias=data.get("alias"),
                    status=data.get("status") or "ACTIVE",
                    approval_status=data.get("approval_status") or "DRAFT",
                    # The exported channel, verbatim. A pre-157 bundle carries
                    # none: None lets ``ProvenanceMixin`` stamp the importing
                    # request's channel instead.
                    created_via=data.get("created_via"),
                    created_by=user.id,
                    updated_by=user.id,
                )
                db.add(card)
                await db.flush()
                if card.parent_id:
                    await _check_hierarchy_depth(db, card, card.parent_id)
                await _sync_hierarchy_levels(db, card)
                # Calculations and data_quality run in the final pass, once the
                # card's relations/tags/stakeholders/PPM data have landed too —
                # running them here would evaluate relation-dependent formulas
                # against an empty landscape and clobber the exported values.
                if not dry_run:
                    event = PendingCardEvent(
                        event_type="card.created",
                        data={"id": str(card.id), "type": card.type, "name": card.name},
                        card_id=card.id,
                        user_id=user.id,
                    )
                    if pending_events is None:
                        await event.publish(db)
                    else:
                        pending_events.append(event)
            except Exception as exc:  # noqa: BLE001
                await row_sp.rollback()
                sr.failed += 1
                sr.errors.append(f"card {name!r}: {exc}")
            else:
                await row_sp.commit()
                created_refs[(type_key, own_ref)] = card.id
                ids.record(rm.CARDS, source_id, card.id)
                sr.created += 1
                if ledger is not None:
                    ledger.record(ao.CARD, card.id)
        await db.flush()

    return _apply


def _card_by_source_id(type_by_id: dict[str, str], type_key: str, source_id: Any) -> str | None:
    """The card that still carries the row's own id, in any status.

    Card ids are random, so this only ever hits when a bundle is re-imported
    into the instance it was exported from — where it is literally the same
    card. It is what keeps such a re-import a no-op for archived cards, which
    every other matcher deliberately ignores.
    """
    key = rm.canonical_uuid(source_id)
    if key is None or type_by_id.get(key) != type_key:
        return None
    return key


async def _archived_card_match(
    db,
    archived: CardResolver,
    type_key: str,
    own_ref: str,
    reference: Any,
    external_id: Any,
) -> uuid.UUID | None:
    """The archived card an archived row already landed as on this instance.

    Resolved by type + hierarchy path exactly like an active row; several
    archived cards on the same path are told apart by the row's reference or
    external id. Without it every re-import of a bundle that includes archived
    cards created each of them again. Only an archived row reaches this, so an
    archived card never absorbs an active row — that rule stays with
    ``_card_by_external_id``.
    """
    res = archived.resolve(type_key, own_ref)
    if res.status == "resolved":
        return res.card_id
    if res.status != "ambiguous" or not res.candidates:
        return None
    candidate_ids = [c.id for c in res.candidates]
    keys = []
    if reference:
        keys.append(Card.reference == str(reference))
    if external_id:
        keys.append(Card.external_id == str(external_id))
    if not keys:
        return None
    found = (
        await db.execute(
            select(Card.id)
            .where(Card.id.in_(candidate_ids), or_(*keys))
            .order_by(Card.created_at, Card.id)
        )
    ).first()
    return uuid.UUID(str(found[0])) if found else None


async def _card_by_external_id(db, type_key: str, external_id: str):
    return (
        await db.execute(
            select(Card.id).where(
                Card.type == type_key,
                Card.external_id == external_id,
                Card.status != "ARCHIVED",
            )
        )
    ).first()


# ---------------------------------------------------------------------------
# Card tags + relations (resolved against cards created in the cards pass)
# ---------------------------------------------------------------------------


async def _apply_card_tags(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    id_map: rm.IdMap | None = None,
) -> None:
    ids = id_map if id_map is not None else rm.IdMap()
    rows = bundle.rows(schema.SHEET_CARD_TAGS)
    type_keys: set[str] = {str(r["card_type"]) for r in rows if r.get("card_type")}
    resolver = await CardResolver.load(db, type_keys)
    groups = {g.name: g for g in (await db.execute(select(TagGroup))).scalars().all()}
    tags = (await db.execute(select(Tag))).scalars().all()
    tag_index = {(t.tag_group_id, t.name): t for t in tags}
    existing_links = {
        (ct.card_id, ct.tag_id) for ct in (await db.execute(select(CardTag))).scalars().all()
    }
    ledger = ao.ledger()
    for index, row in enumerate(rows):
        ctype = row.get("card_type")
        cref = row.get("card_ref")
        group = groups.get(row.get("group_name"))
        if not ctype or not cref or group is None:
            sr.conflict += 1
            sr.errors.append(
                f"card tag {row.get('tag_name')!r}: group {row.get('group_name')!r} "
                f"or card ref missing — skipped"
            )
            continue
        tag = tag_index.get((group.id, row.get("tag_name")))
        card_id = _card_end(ids, resolver, ctype, cref, row.get("card_id"))
        if tag is None or card_id is None:
            sr.conflict += 1
            sr.errors.append(
                f"card tag {row.get('tag_name')!r}: tag or card {cref!r} unresolved — skipped"
            )
            continue
        link = (card_id, tag.id)
        if link in existing_links:
            sr.skip("already_present")
            continue
        if ledger is not None:
            where = ao.row_label(schema.SHEET_CARD_TAGS, index)
            card_ok = ledger.require(ao.CARD, card_id, row=where, label=cref)
            tag_ok = ledger.require(ao.TAG, tag.id, row=where, label=tag.name)
            if not (card_ok and tag_ok):
                continue
        db.add(CardTag(card_id=card_id, tag_id=tag.id))
        existing_links.add(link)
        sr.created += 1
    await db.flush()


def _bundle_relation_lifecycle(data: dict[str, Any], sr: SectionResult) -> dict[str, str]:
    """The lifecycle a bundle's relation row carries, validated as every other
    relation write is (``normalize_relation_lifecycle``: an object of the five
    phases, each a zero-padded ``YYYY-MM-DD``, which is what keeps the Python
    and SQL "in effect" twins agreeing).

    A bundle written before relations carried dates has no lifecycle column:
    always in effect, as the row was there. A value the validator refuses — a
    hand-edited bundle or a content pack that got it wrong — is dropped and
    named in the section's errors, without failing the relation: the dates are
    an addition to the link, not the link (the platform migration's
    ``_staged_relation_lifecycle`` makes the same call).
    """
    try:
        return normalize_relation_lifecycle(data.get("lifecycle") or None)
    except ValueError as exc:
        sr.errors.append(
            f"relation {data.get('type')!r} ({data.get('source_ref')!r} -> "
            f"{data.get('target_ref')!r}): lifecycle dropped — {exc}"
        )
        return {}


async def _apply_relations(
    db,
    bundle: WorkspaceBundle,
    sr: SectionResult,
    dry_run: bool,
    *,
    id_map: rm.IdMap | None = None,
) -> None:
    ids = id_map if id_map is not None else rm.IdMap()
    rows = bundle.rows(schema.SHEET_RELATIONS)
    type_keys: set[str] = set()
    for r in rows:
        if r.get("source_type"):
            type_keys.add(r["source_type"])
        if r.get("target_type"):
            type_keys.add(r["target_type"])
    resolver = await CardResolver.load(db, type_keys)
    rt_by_key = {rt.key: rt for rt in (await db.execute(select(RelationType))).scalars().all()}
    existing = {
        (rel.type, rel.source_id, rel.target_id): rel.id
        for rel in (await db.execute(select(Relation))).scalars().all()
    }

    ledger = ao.ledger()
    for index, row in enumerate(rows):
        data = _coerce(row, exp.RELATION_COLUMNS, exp.RELATION_JSON)
        resolved = _relation_key({**row, **data}, ids, resolver, rt_by_key)
        if resolved is None:
            sr.conflict += 1
            sr.errors.append(
                f"relation {data.get('type')!r}: endpoint(s) unresolved "
                f"({data.get('source_ref')!r} -> {data.get('target_ref')!r})"
            )
            continue
        rtype, source_id, target_id = resolved
        key = (rtype, source_id, target_id)
        if key in existing:
            ids.record(rm.RELATIONS, row.get(schema.SOURCE_ID_COLUMN), existing[key])
            sr.skip("already_present")
            continue
        if ledger is not None:
            where = ao.row_label(schema.SHEET_RELATIONS, index)
            source_ok = ledger.require(ao.CARD, source_id, row=where, label=data.get("source_ref"))
            target_ok = ledger.require(ao.CARD, target_id, row=where, label=data.get("target_ref"))
            if not (source_ok and target_ok):
                continue
        relation = Relation(
            id=uuid.uuid4(),
            type=rtype,
            source_id=source_id,
            target_id=target_id,
            description=data.get("description"),
            attributes=data.get("attributes") or {},
            lifecycle=_bundle_relation_lifecycle(data, sr),
        )
        db.add(relation)
        existing[key] = relation.id
        ids.record(rm.RELATIONS, row.get(schema.SOURCE_ID_COLUMN), relation.id)
        sr.created += 1
    await db.flush()
