"""Source-neutral migration apply pipeline.

Walks the :class:`StagedRecord` rows produced by
:mod:`app.services.migration.staging` in dependency order, one pass per
``entity_kind``:

1. ``metamodel_type``, 2. ``metamodel_field``, 3. ``metamodel_relation_type``
   — custom metamodel must exist before any card or relation referencing
   it lands.
4. ``user`` — referenced by subscriptions and comments below.
5. ``card`` — topological parent-first order; populates the identity map
   so relation endpoints can resolve.
6. ``tag_group``, 7. ``tag`` — must come before the card-tag joins.
8. ``card_tag``.
9. ``relation`` — endpoints resolved against the now-fresh identity map,
   stored in the relation type's direction.
10. ``subscription`` — Stakeholder rows referencing users + cards from
    earlier passes.
11. ``document``, 12. ``comment`` — matched on the identity map (the
    source's own id) with a natural-key fallback, so a re-import of an
    updated export updates or skips them instead of duplicating.

Every pass catches per-row exceptions so one entity the pipeline cannot
place (an unresolved target, an unknown action) does not poison the
rest of the import: the error is captured onto
``staged_records.error_message`` and the migration lands ``failed`` with
the count, so the admin can see exactly what failed without reading
server logs. There are no savepoints: the whole apply is one
transaction the job commits at the end, so a *database* error (a
violated constraint) aborts that transaction and the job records the
migration as failed with nothing applied.

The pipeline is source-agnostic — it walks rows by ``entity_kind`` and
``action`` and never touches the adapter (mappings were already
applied at staging time).
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.models.card import Card
from app.models.card_type import CardType
from app.models.comment import Comment
from app.models.document import Document
from app.models.migration import IdentityMap, Migration, StagedRecord
from app.models.relation import Relation
from app.models.relation_type import RelationType
from app.models.stakeholder import Stakeholder
from app.models.tag import CardTag, Tag, TagGroup
from app.models.user import User
from app.services import card_type_categories
from app.services.data_quality import rescore_cards
from app.services.event_bus import event_bus
from app.services.extensions import field_gate, lifecycle_gate
from app.services.lifecycle import normalize_relation_lifecycle
from app.services.relation_orientation import orient_endpoints
from app.services.stakeholder_service import (
    DEFAULT_STAKEHOLDER_ROLES,
    ensure_role_definitions,
    publish_stakeholder_event,
    role_label_for,
    role_labels,
    roles_by_type,
)

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------


async def apply_migration(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    """Execute every applicable pass for ``migration``.

    Returns a counter dict the caller can merge into
    ``migration.stats``. Errors are kept per-pass so the admin can see
    which entity kind failed even when later passes succeed.
    """
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    per_pass: dict[str, dict[str, int]] = {}

    for pass_name, runner in (
        ("metamodel_type", _apply_metamodel_type_pass),
        ("metamodel_field", _apply_metamodel_field_pass),
        ("metamodel_relation_type", _apply_metamodel_relation_type_pass),
        ("user", _apply_user_pass),
        ("card", _apply_card_pass),
        ("tag_group", _apply_tag_group_pass),
        ("tag", _apply_tag_pass),
        ("card_tag", _apply_card_tag_pass),
        ("relation", _apply_relation_pass),
        ("subscription", _apply_subscription_pass),
        ("document", _apply_document_pass),
        ("comment", _apply_comment_pass),
    ):
        pass_counts = await runner(db, migration, user)
        per_pass[pass_name] = pass_counts
        for k, v in pass_counts.items():
            # ``conflicts`` is opt-in per pass — passes that haven't been
            # updated yet still report under ``skipped`` only. Aggregate
            # whichever shape they return.
            counts[k] = counts.get(k, 0) + v

    counts["per_pass"] = per_pass  # type: ignore[assignment]
    return counts


# ---------------------------------------------------------------------------
# Card pass — topological apply respecting BC parent chains
# ---------------------------------------------------------------------------


# Lifecycle-target sentinel must stay in lockstep with
# ``LIFECYCLE_TARGET_PREFIX`` in ``app.api.v1.migration``.
_LIFECYCLE_PREFIX = "__lifecycle__:"


def _coerce_lifecycle_date(value: Any) -> str | None:
    """Coerce an arbitrary attribute value into a ``YYYY-MM-DD`` string.

    Card lifecycle slots are date-only ISO strings (see how the LeanIX
    parser writes them in ``xlsx_parser._coerce_datetime``). When the
    admin maps a custom date / datetime / text column onto a lifecycle
    phase, the value may arrive as ``"2027-06-30"``, ``"2027-06-30T00:00:00"``,
    ``"2027-06-30T00:00:00+00:00"``, an ``int`` timestamp, or a parser
    fallback string. We accept the first 10 chars of any ISO-shaped
    string (that's the ``YYYY-MM-DD`` prefix); empty / unparseable
    values are dropped so they don't pollute the lifecycle map.
    """
    if value is None:
        return None
    if isinstance(value, str):
        s = value.strip()
        if not s:
            return None
        # ISO 8601 strings always start with YYYY-MM-DD; anything else
        # (free text, "TBD", a vendor name) is not a valid lifecycle
        # date and is silently dropped.
        head = s[:10]
        if len(head) == 10 and head[4] == "-" and head[7] == "-":
            return head
        return None
    # Datetimes / dates that survived JSON serialisation as objects
    # (very rare on the staging path, but handle it for safety).
    iso = getattr(value, "isoformat", None)
    if callable(iso):
        try:
            return str(iso())[:10]
        except Exception:  # noqa: BLE001
            return None
    return None


def _remap_attributes(
    attributes: dict[str, Any],
    mapping: dict[str, str],
    *,
    lifecycle: dict[str, str] | None = None,
) -> tuple[dict[str, Any], dict[str, str]]:
    """Rewrite attribute keys using the admin's per-type field mapping.

    Returns the rewritten ``attributes`` dict and a (possibly extended)
    ``lifecycle`` dict — admins can route a custom date attribute onto
    a standard lifecycle phase via the ``__lifecycle__:<phase>``
    sentinel key. Empty string / ``None`` / missing key in the mapping
    passes through unchanged. The literal ``"__skip__"`` target drops
    the value. Lifecycle-targeted values that don't parse as
    ``YYYY-MM-DD`` are dropped silently (better than corrupting the
    lifecycle slot with garbage). Last-write-wins if two source keys
    map onto the same TEA key.
    """
    out_attrs: dict[str, Any] = {}
    out_lifecycle: dict[str, str] = dict(lifecycle or {})
    for native_key, value in attributes.items():
        target = mapping.get(native_key)
        if target == "__skip__":
            continue
        if target and target.startswith(_LIFECYCLE_PREFIX):
            phase = target[len(_LIFECYCLE_PREFIX) :]
            coerced = _coerce_lifecycle_date(value)
            if coerced and phase:
                out_lifecycle[phase] = coerced
            # Either way the value never lands back in ``attributes``.
            continue
        out_attrs[target or native_key] = value
    return out_attrs, out_lifecycle


async def _apply_card_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    field_mappings = migration.field_mappings or {}

    rows = list(
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "card",
                )
            )
        )
        .scalars()
        .all()
    )

    # Topo sort: parents (no parent_source_id, or parent already
    # resolved earlier in the list) come first. Detect cycles by
    # tracking unresolved IDs across iterations — if a pass makes no
    # progress, the remaining rows are part of a cycle and apply
    # in arrival order with a logged warning.
    ordered = _topo_sort(rows)
    # Read-only extension fields per card type, resolved once for the pass.
    locked_by_type: dict[str, dict[str, str]] = {}

    for staged in ordered:
        if staged.action == "skip":
            # Existing card with no diff. The identity-map row is still
            # refreshed so later passes (relations, card_tag,
            # subscription, …) can resolve the native id → Turbo EA
            # card uuid. Without this, a re-import after an identity
            # map wipe leaves every downstream pass with dangling
            # endpoints.
            if staged.target_id is not None:
                try:
                    await _upsert_identity_map(db, staged)
                except Exception:  # noqa: BLE001
                    logger.exception(
                        "migration apply: identity_map refresh for skipped card %s failed",
                        staged.source_id,
                    )
            counts["skipped"] += 1
            staged.status = "applied"
            continue
        if staged.action == "conflict":
            counts["conflicts"] += 1
            staged.status = "applied"  # conflict was already surfaced; treat as terminal
            continue

        try:
            await _apply_single_card(
                db, staged, user, field_mappings=field_mappings, locked_by_type=locked_by_type
            )
            counts["created" if staged.action == "create" else "updated"] += 1
            staged.status = "applied"
        except Exception as exc:  # noqa: BLE001 — collect, don't crash the pass
            logger.exception("migration apply: card %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]

    await db.flush()
    return counts


def _note_skipped_fields(staged: StagedRecord, skipped: list[str]) -> None:
    """Record the read-only extension fields an import did not write."""
    if not skipped:
        return
    note = "Read-only extension fields not imported: " + ", ".join(skipped)
    logger.warning("migration apply: card %s — %s", staged.source_id, note)
    staged.error_message = note[:1000]


def _note_skipped_phases(staged: StagedRecord, skipped: list[str]) -> None:
    """Record the maintained lifecycle phases an import did not write, after
    any note :func:`_note_skipped_fields` already left."""
    if not skipped:
        return
    note = "Lifecycle phases maintained by an extension not imported: " + ", ".join(skipped)
    logger.warning("migration apply: card %s — %s", staged.source_id, note)
    staged.error_message = "; ".join(m for m in (staged.error_message, note) if m)[:1000]


async def _locked_fields(
    db: AsyncSession, type_key: str, cache: dict[str, dict[str, str]] | None
) -> dict[str, str]:
    """``field_gate.locked_fields_for_type``, memoised in ``cache`` when given."""
    if cache is None:
        return await field_gate.locked_fields_for_type(db, type_key)
    if type_key not in cache:
        cache[type_key] = await field_gate.locked_fields_for_type(db, type_key)
    return cache[type_key]


async def _apply_single_card(
    db: AsyncSession,
    staged: StagedRecord,
    user: User,
    field_mappings: dict[str, dict[str, str]] | None = None,
    locked_by_type: dict[str, dict[str, str]] | None = None,
) -> None:
    payload = (staged.source_data or {}).get("payload") or {}
    raw = (staged.source_data or {}).get("raw") or {}
    native_type = raw.get("type")
    # Honour the per-migration field mapping: rewrite custom-field keys
    # (still in their native source names inside ``attributes``) to the
    # admin's chosen Turbo EA field keys. Custom date columns routed
    # onto a standard lifecycle phase via the ``__lifecycle__:<phase>``
    # sentinel get coerced to ``YYYY-MM-DD`` and folded into
    # ``payload['lifecycle']`` instead of staying in ``attributes``.
    # Unmapped keys pass through unchanged and land as new custom
    # attributes via the metamodel pass.
    if field_mappings and native_type:
        mapping_for_type = field_mappings.get(native_type) or {}
        if mapping_for_type and payload.get("attributes"):
            new_attrs, new_lifecycle = _remap_attributes(
                payload["attributes"],
                mapping_for_type,
                lifecycle=payload.get("lifecycle") or {},
            )
            payload = {
                **payload,
                "attributes": new_attrs,
                "lifecycle": new_lifecycle,
            }
    parent_id = await _resolve_parent_card_id(db, staged)

    # A field an inactive or unlicensed extension contributed is read-only: the
    # import keeps its stored value, skips the change and notes it on the row.
    if staged.action == "create":
        locked = await _locked_fields(db, payload["type"], locked_by_type)
        attributes, skipped = field_gate.apply_field_lock(
            {}, payload.get("attributes") or {}, locked
        )
        _note_skipped_fields(staged, skipped)
        card = Card(
            type=payload["type"],
            subtype=payload.get("subtype"),
            name=payload["name"],
            description=payload.get("description"),
            parent_id=parent_id,
            lifecycle=payload.get("lifecycle") or {},
            attributes=attributes,
            status=payload.get("status") or "ACTIVE",
            approval_status=payload.get("approval_status") or "DRAFT",
            external_id=payload.get("external_id"),
            alias=payload.get("alias"),
            created_by=user.id,
            updated_by=user.id,
        )
        db.add(card)
        await db.flush()
        staged.target_id = card.id
        # A migration apply writes cards, so it moves their Modified date — it
        # owes the History tab an entry like any other write path (#995).
        await event_bus.publish(
            "card.created",
            {
                "id": str(card.id),
                "type": card.type,
                "name": card.name,
                "source": "migration",
                "source_type": staged.source_type,
            },
            db=db,
            card_id=card.id,
            user_id=user.id,
        )
    elif staged.action == "update":
        if staged.target_id is None:
            raise ValueError(f"update staged row {staged.id} has no target_id")
        existing_card = (
            await db.execute(select(Card).where(Card.id == staged.target_id))
        ).scalar_one_or_none()
        if existing_card is None:
            raise ValueError(f"target card {staged.target_id} no longer exists")
        card = existing_card
        # Snapshot before the merge so the History entry below can say what
        # actually moved. `staged.diff` is unusable for this: it is computed at
        # staging time, before `_remap_attributes` rewrites native source column
        # names to metamodel field keys, and it nests per attribute key rather
        # than carrying the whole-blob old/new the History tab renders.
        before = {
            "name": card.name,
            "description": card.description,
            "subtype": card.subtype,
            "lifecycle": dict(card.lifecycle or {}),
            "attributes": dict(card.attributes or {}),
            "external_id": card.external_id,
            "parent_id": str(card.parent_id) if card.parent_id else None,
        }
        # Apply diff'd fields back onto the existing card. Attributes
        # the import doesn't know about are intentionally **not** wiped
        # — merge instead of replace.
        if payload.get("name"):
            card.name = payload["name"]
        if "description" in payload:
            card.description = payload["description"]
        if payload.get("subtype"):
            card.subtype = payload["subtype"]
        merged_attrs = {**(card.attributes or {}), **(payload.get("attributes") or {})}
        locked = await _locked_fields(db, card.type, locked_by_type)
        merged_attrs, skipped = field_gate.apply_field_lock(card.attributes, merged_attrs, locked)
        _note_skipped_fields(staged, skipped)
        card.attributes = merged_attrs
        if payload.get("lifecycle"):
            merged_lifecycle = {**(card.lifecycle or {}), **payload["lifecycle"]}
            # A phase an installed, licensed extension maintains keeps its
            # stored date; the skip is noted on the staged row, after any
            # read-only field note.
            lock = lifecycle_gate.effective_lock(card.lifecycle_maintained)
            if lock is not None:
                merged_lifecycle, skipped_phases = lifecycle_gate.apply_lifecycle_lock(
                    card.lifecycle, merged_lifecycle, lock.phases
                )
                _note_skipped_phases(staged, skipped_phases)
            card.lifecycle = merged_lifecycle
        if payload.get("external_id"):
            card.external_id = payload["external_id"]
        if parent_id is not None:
            card.parent_id = parent_id

        after = {
            "name": card.name,
            "description": card.description,
            "subtype": card.subtype,
            "lifecycle": dict(card.lifecycle or {}),
            "attributes": dict(card.attributes or {}),
            "external_id": card.external_id,
            "parent_id": str(card.parent_id) if card.parent_id else None,
        }
        changes = {
            field: {"old": before[field], "new": after[field]}
            for field in before
            if before[field] != after[field]
        }
        # Re-applying a snapshot that changes nothing must leave the card
        # entirely alone — `updated_by` alone is enough to re-date it.
        if changes:
            card.updated_by = user.id
            await event_bus.publish(
                "card.updated",
                {
                    "id": str(card.id),
                    "source": "migration",
                    "source_type": staged.source_type,
                    "changes": changes,
                },
                db=db,
                card_id=card.id,
                user_id=user.id,
            )
    else:
        raise ValueError(f"unknown action {staged.action!r}")

    # Identity-map upsert so future imports of the same snapshot stay idempotent.
    await _upsert_identity_map(db, staged)


async def _resolve_parent_card_id(
    db: AsyncSession,
    staged: StagedRecord,
) -> uuid.UUID | None:
    if not staged.parent_source_id:
        return None
    parent_staged = (
        await db.execute(
            select(StagedRecord).where(
                StagedRecord.migration_id == staged.migration_id,
                StagedRecord.entity_kind == "card",
                StagedRecord.source_id == staged.parent_source_id,
            )
        )
    ).scalar_one_or_none()
    if parent_staged is not None and parent_staged.target_id is not None:
        return parent_staged.target_id
    # Parent not staged in this migration — look it up via the persistent identity map.
    im = (
        await db.execute(
            select(IdentityMap).where(
                IdentityMap.source_id == staged.parent_source_id,
                IdentityMap.entity_kind == "card",
                IdentityMap.source_type == staged.source_type,
            )
        )
    ).scalar_one_or_none()
    return im.target_id if im is not None else None


async def _upsert_identity_map(
    db: AsyncSession,
    staged: StagedRecord,
) -> None:
    if staged.target_id is None:
        return
    existing = (
        await db.execute(
            select(IdentityMap).where(
                IdentityMap.source_id == staged.source_id,
                IdentityMap.entity_kind == "card",
                IdentityMap.source_type == staged.source_type,
            )
        )
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if existing is None:
        db.add(
            IdentityMap(
                source_id=staged.source_id,
                source_type=staged.source_type,
                entity_kind="card",
                target_id=staged.target_id,
                migration_id=staged.migration_id,
                last_seen_at=now,
            )
        )
    else:
        existing.target_id = staged.target_id
        existing.migration_id = staged.migration_id
        existing.last_seen_at = now


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _topo_sort(rows: list[StagedRecord]) -> list[StagedRecord]:
    """Order staged rows so parents come before children.

    Returns a new list. Rows whose parent is **not** present in the
    staged set are scheduled first (their parents are resolved against
    the persistent identity map at apply time). Cycle detection: if a
    full pass over the remaining rows makes no progress, the leftover
    rows are appended in arrival order with a warning log.
    """
    by_id = {r.source_id: r for r in rows}
    placed: set[str] = set()
    out: list[StagedRecord] = []

    # First scheduling round: rows with no in-snapshot parent.
    pending: list[StagedRecord] = []
    for r in rows:
        if not r.parent_source_id or r.parent_source_id not in by_id:
            out.append(r)
            placed.add(r.source_id)
        else:
            pending.append(r)

    # Subsequent rounds: drain until empty or stalled.
    while pending:
        next_pending: list[StagedRecord] = []
        for r in pending:
            if r.parent_source_id in placed:
                out.append(r)
                placed.add(r.source_id)
            else:
                next_pending.append(r)
        if len(next_pending) == len(pending):  # nothing placed this round
            logger.warning(
                "migration apply: cycle detected in card parent chain, "
                "appending %d rows in arrival order",
                len(next_pending),
            )
            out.extend(next_pending)
            break
        pending = next_pending

    return out


# ---------------------------------------------------------------------------
# Tag-group / tag / card-tag passes
# ---------------------------------------------------------------------------


async def _apply_tag_group_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "tag_group",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            if staged.action == "skip" and staged.target_id is not None:
                # Already exists — just keep the cached target_id.
                staged.status = "applied"
                counts["skipped"] += 1
                continue
            payload = staged.source_data or {}
            group = TagGroup(
                id=uuid.uuid4(),
                name=payload["name"],
                mode=payload.get("mode") or "multi",
                description=f"Imported from {staged.source_type}",
            )
            db.add(group)
            await db.flush()
            staged.target_id = group.id
            staged.status = "applied"
            counts["created"] += 1
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: tag_group %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


async def _apply_tag_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    # Build group-name → group_id index from the freshly-applied tag_group rows.
    group_rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "tag_group",
                )
            )
        )
        .scalars()
        .all()
    )
    group_index: dict[str, uuid.UUID] = {
        gr.source_id: gr.target_id  # type: ignore[misc]
        for gr in group_rows
        if gr.target_id is not None
    }
    fallback_group_name = f"Imported from {migration.source_type}"

    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "tag",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            if staged.action == "skip" and staged.target_id is not None:
                staged.status = "applied"
                counts["skipped"] += 1
                await _upsert_identity_map_kind(db, staged, "tag")
                continue
            payload = staged.source_data or {}
            group_id = group_index.get(payload.get("group_name") or fallback_group_name)
            if group_id is None:
                # Resolve from DB as a fallback (re-imports skip the
                # group-create step but the group still exists).
                group_name = payload.get("group_name") or fallback_group_name
                existing_group = (
                    await db.execute(select(TagGroup).where(TagGroup.name == group_name))
                ).scalar_one_or_none()
                if existing_group is None:
                    raise ValueError(f"tag group {group_name!r} not resolvable")
                group_id = existing_group.id
            tag = Tag(
                id=uuid.uuid4(),
                tag_group_id=group_id,
                name=payload["name"],
                color=payload.get("color"),
            )
            db.add(tag)
            await db.flush()
            staged.target_id = tag.id
            staged.status = "applied"
            counts["created"] += 1
            await _upsert_identity_map_kind(db, staged, "tag")
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: tag %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


async def _apply_card_tag_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "card_tag",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            payload = staged.source_data or {}
            card_uuid = await _identity_lookup(
                db, payload.get("entity_id"), "card", staged.source_type
            )
            tag_uuid = await _identity_lookup(db, payload.get("tag_id"), "tag", staged.source_type)
            if card_uuid is None or tag_uuid is None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Endpoint not resolved (card or tag missing)"
                continue
            # Idempotent — don't double-insert.
            linked = (
                await db.execute(
                    select(exists().where(CardTag.card_id == card_uuid, CardTag.tag_id == tag_uuid))
                )
            ).scalar()
            if linked:
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            db.add(CardTag(card_id=card_uuid, tag_id=tag_uuid))
            counts["created"] += 1
            staged.status = "applied"
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: card_tag %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


# ---------------------------------------------------------------------------
# Relation pass
# ---------------------------------------------------------------------------


async def _apply_relation_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "relation",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        if staged.action == "conflict":
            counts["conflicts"] += 1
            staged.status = "applied"
            continue
        try:
            payload = staged.source_data or {}
            # Endpoint UUIDs were cached on the staged row at staging
            # time, but the card pass may have created the cards just
            # now — re-resolve unconditionally.
            src_uuid = await _identity_lookup(
                db, payload["from_entity_id"], "card", staged.source_type
            )
            tgt_uuid = await _identity_lookup(
                db, payload["to_entity_id"], "card", staged.source_type
            )
            if src_uuid is None or tgt_uuid is None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Endpoint card not resolved in identity map"
                continue
            if staged.action == "create":
                # The source platform's from/to is its own convention; store
                # the relation the way the Turbo EA type runs (#1140), and
                # reuse the row when that turned it onto one already present.
                src_uuid, tgt_uuid = await orient_endpoints(
                    db, payload["tea_type"], src_uuid, tgt_uuid
                )
                present = (
                    await db.execute(
                        select(Relation).where(
                            Relation.type == payload["tea_type"],
                            Relation.source_id == src_uuid,
                            Relation.target_id == tgt_uuid,
                        )
                    )
                ).scalar_one_or_none()
                if present is not None:
                    present.attributes = {
                        **(present.attributes or {}),
                        **(payload.get("attributes") or {}),
                    }
                    _apply_relation_lifecycle(present, payload)
                    staged.target_id = present.id
                    counts["updated"] += 1
                else:
                    rel = Relation(
                        type=payload["tea_type"],
                        source_id=src_uuid,
                        target_id=tgt_uuid,
                        attributes=payload.get("attributes") or {},
                        lifecycle=_staged_relation_lifecycle(payload) or {},
                    )
                    db.add(rel)
                    await db.flush()
                    staged.target_id = rel.id
                    counts["created"] += 1
            elif staged.action == "update":
                if staged.target_id is None:
                    raise ValueError("update relation has no cached target_id")
                existing_rel = (
                    await db.execute(select(Relation).where(Relation.id == staged.target_id))
                ).scalar_one_or_none()
                if existing_rel is None:
                    raise ValueError("target relation no longer exists")
                rel = existing_rel
                merged = {**(rel.attributes or {}), **(payload.get("attributes") or {})}
                rel.attributes = merged
                _apply_relation_lifecycle(rel, payload)
                counts["updated"] += 1
            else:  # skip
                counts["skipped"] += 1
            staged.status = "applied"
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: relation %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


def _staged_relation_lifecycle(payload: dict) -> dict[str, str]:
    """The relation lifecycle a staged row carries, validated as every other
    relation write is. A value the validator refuses (a row staged by hand or
    by an adapter that got it wrong) is dropped rather than failing the
    relation: the dates are an addition to the link, not the link."""
    try:
        return normalize_relation_lifecycle(payload.get("lifecycle"))
    except ValueError:
        logger.warning("migration apply: dropping an invalid relation lifecycle")
        return {}


def _apply_relation_lifecycle(rel: Relation, payload: dict) -> None:
    """Replace ``rel``'s lifecycle with the staged one when the source sent
    dates; a source carrying none leaves the stored lifecycle alone."""
    lifecycle = _staged_relation_lifecycle(payload)
    if lifecycle:
        rel.lifecycle = lifecycle


# ---------------------------------------------------------------------------
# Identity-map helpers shared by tag / card_tag / relation passes
# ---------------------------------------------------------------------------


async def _identity_lookup(
    db: AsyncSession,
    source_id: str | None,
    entity_kind: str,
    source_type: str,
) -> uuid.UUID | None:
    if not source_id:
        return None
    row = (
        await db.execute(
            select(IdentityMap).where(
                IdentityMap.source_id == source_id,
                IdentityMap.entity_kind == entity_kind,
                IdentityMap.source_type == source_type,
            )
        )
    ).scalar_one_or_none()
    return row.target_id if row is not None else None


async def _upsert_identity_map_kind(
    db: AsyncSession,
    staged: StagedRecord,
    entity_kind: str,
) -> None:
    """Write a (source_id, entity_kind, source_type) → target_id mapping for a non-card kind."""
    if staged.target_id is None:
        return
    existing = (
        await db.execute(
            select(IdentityMap).where(
                IdentityMap.source_id == staged.source_id,
                IdentityMap.entity_kind == entity_kind,
                IdentityMap.source_type == staged.source_type,
            )
        )
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if existing is None:
        db.add(
            IdentityMap(
                source_id=staged.source_id,
                source_type=staged.source_type,
                entity_kind=entity_kind,
                target_id=staged.target_id,
                migration_id=staged.migration_id,
                last_seen_at=now,
            )
        )
    else:
        existing.target_id = staged.target_id
        existing.migration_id = staged.migration_id
        existing.last_seen_at = now


# ---------------------------------------------------------------------------
# Metamodel passes — must run before any card insert
# ---------------------------------------------------------------------------


async def _apply_metamodel_type_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    """Create new (non-builtin) card types for custom native entity types."""
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "metamodel_type",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            if staged.action != "create":
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            payload = staged.source_data or {}
            type_key = payload.get("proposed_tea_key") or payload.get("native_name")
            if not type_key:
                raise ValueError("missing proposed_tea_key")
            existing = (
                await db.execute(select(CardType).where(CardType.key == type_key))
            ).scalar_one_or_none()
            if existing is not None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.target_id = existing.id
                continue
            subtypes = payload.get("subtypes") or []
            # Tenant-imported types default to ``has_hierarchy=True`` and
            # ``has_successors=True``. Source platforms model both
            # natively (every entity supports parent/child and
            # predecessor/successor chains), so the imported data carries
            # those edges. Without these flags the frontend's CardDetail
            # hides the hierarchy and lineage sections — the data is in
            # the DB but invisible.
            new_type = CardType(
                id=uuid.uuid4(),
                key=type_key,
                label=type_key,
                category="Imported",
                icon="extension",
                color="#888888",
                built_in=False,
                has_hierarchy=True,
                has_successors=True,
                subtypes=[{"key": s, "label": s} for s in subtypes],
            )
            db.add(new_type)
            await db.flush()
            # Imported subscriptions land as `responsible` / `observer`: give
            # the type real definitions of them, as the route does (#1437).
            await ensure_role_definitions(db, type_key, DEFAULT_STAKEHOLDER_ROLES)
            # The route refuses a category the registry lacks; adopt this one
            # so the imported type stays editable.
            await card_type_categories.ensure_categories(db, [new_type.category])
            staged.target_id = new_type.id
            staged.status = "applied"
            counts["created"] += 1
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: metamodel_type %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


async def _apply_metamodel_field_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    """Append custom native fields to the target card type's fields_schema.

    Idempotent: fields whose key already exists on the type are
    skipped without raising. New fields are grouped under a synthetic
    ``Imported from {source}`` section so customers can recognise what
    came from the migration.
    """
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    section_name = f"Imported from {migration.source_type}"
    field_mappings = migration.field_mappings or {}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "metamodel_field",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            if staged.action != "create":
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            payload = staged.source_data or {}
            type_key = payload["target_type"]
            # Skip materialising the metamodel field when the admin has
            # remapped this native field to an existing TEA field on the
            # target type (or explicitly dropped it). The card pass
            # already rewrites the attribute key on the way in.
            #
            # ``source_id`` is shaped ``<native_type>:<field_key>`` so we
            # can look the mapping up without a second query.
            native_type, _, _ = staged.source_id.partition(":")
            type_mapping = field_mappings.get(native_type) or {}
            mapped_target = type_mapping.get(payload.get("field_key", ""))
            if mapped_target:
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            ct = (
                await db.execute(select(CardType).where(CardType.key == type_key))
            ).scalar_one_or_none()
            if ct is None:
                raise ValueError(f"target card type {type_key!r} not found")
            schema = list(ct.fields_schema or [])
            # Find or create the synthetic section.
            imported_section: dict | None = None
            for sec in schema:
                if isinstance(sec, dict) and sec.get("section") == section_name:
                    imported_section = sec
                    break
            if imported_section is None:
                imported_section = {
                    "section": section_name,
                    "columns": 1,
                    "fields": [],
                }
                schema.append(imported_section)
            field_key = payload["field_key"]
            # A key already on the type — in any section, not only the
            # imported one — is the same attribute slot; adding it again
            # would give the type two fields reading one value.
            if any(
                f.get("key") == field_key
                for sec in schema
                if isinstance(sec, dict)
                for f in (sec.get("fields") or [])
                if isinstance(f, dict)
            ):
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            new_field: dict[str, Any] = {
                "key": field_key,
                "label": payload.get("label") or field_key,
                "type": payload["tea_type"],
                "weight": 0,
            }
            if payload.get("options"):
                new_field["options"] = payload["options"]
            if payload.get("translations"):
                new_field["translations"] = payload["translations"]
            imported_section.setdefault("fields", []).append(new_field)
            ct.fields_schema = schema
            # ``fields_schema`` is a JSONB list-of-dicts without
            # ``MutableList``/``MutableDict`` wrappers — SQLAlchemy
            # only diffs the column by identity, so the in-place
            # ``append`` above is invisible to the change-tracker.
            # Without ``flag_modified``, only the **first** field per
            # type ever lands; subsequent iterations think the
            # column is unchanged and emit no UPDATE on flush.
            flag_modified(ct, "fields_schema")
            counts["created"] += 1
            staged.status = "applied"
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: metamodel_field %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


async def _apply_metamodel_relation_type_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    """Create new (non-builtin) relation types for custom native relations."""
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "metamodel_relation_type",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            if staged.action != "create":
                counts["skipped"] += 1
                staged.status = "applied"
                continue
            payload = staged.source_data or {}
            key = payload.get("native_name")
            src = payload.get("from_type")
            tgt = payload.get("to_type")
            if not (key and src and tgt):
                # FACT_SHEET_REFERENCE fields drop here with to_type
                # null — admin must edit the row in preview to pick
                # a target type before applying. Skip without erroring.
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Relation endpoint missing — set 'to_type' in preview"
                continue
            existing = (
                await db.execute(select(RelationType).where(RelationType.key == key))
            ).scalar_one_or_none()
            if existing is not None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.target_id = existing.id
                continue
            new_rt = RelationType(
                id=uuid.uuid4(),
                key=key,
                label=payload.get("label") or key,
                reverse_label=payload.get("label") or key,
                source_type_key=src,
                target_type_key=tgt,  # cardinality takes its default, "n:m"
                attributes_schema=payload.get("attributes_schema") or [],
                built_in=False,
            )
            db.add(new_rt)
            await db.flush()
            staged.target_id = new_rt.id
            staged.status = "applied"
            counts["created"] += 1
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: metamodel_relation_type %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


# ---------------------------------------------------------------------------
# User pass — auto-create deactivated users referenced by subscriptions
# ---------------------------------------------------------------------------


async def _apply_user_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "user",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        if staged.action == "conflict":
            # A malformed address the staging step flagged for the admin
            # is never a user to create.
            counts["conflicts"] += 1
            staged.status = "applied"
            continue
        try:
            if staged.action == "skip":
                # User already exists — populate identity map and move on.
                counts["skipped"] += 1
                staged.status = "applied"
                await _upsert_identity_map_kind(db, staged, "user")
                continue
            payload = staged.source_data or {}
            email = payload["email"]
            new_user = User(
                id=uuid.uuid4(),
                email=email,
                display_name=payload.get("display_name") or email,
                is_active=False,  # deactivated until admin activates
                # role and auth_provider take their defaults: "member", "local"
            )
            db.add(new_user)
            await db.flush()
            staged.target_id = new_user.id
            staged.status = "applied"
            counts["created"] += 1
            await _upsert_identity_map_kind(db, staged, "user")
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: user %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


# ---------------------------------------------------------------------------
# Subscription pass — write Stakeholder rows
# ---------------------------------------------------------------------------


async def _apply_subscription_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "subscription",
                )
            )
        )
        .scalars()
        .all()
    )
    # A stakeholder added here is added the way the app adds one: an event on
    # the card's History, then a re-score of every card the pass touched — a
    # required role or the stakeholders slot it fills moves the score.
    touched: set[uuid.UUID] = set()
    labels_by_type: dict[str, dict[str, str]] | None = None
    for staged in rows:
        if staged.action == "conflict":
            counts["conflicts"] += 1
            staged.status = "applied"
            continue
        try:
            payload = staged.source_data or {}
            card_uuid = await _identity_lookup(
                db, payload.get("entity_id"), "card", staged.source_type
            )
            user_uuid = await _identity_lookup(
                db, payload.get("user_email"), "user", staged.source_type
            )
            if card_uuid is None or user_uuid is None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Endpoint (card or user) not resolved"
                continue
            role_key = payload.get("tea_role_key") or "responsible"
            existing = (
                await db.execute(
                    select(Stakeholder).where(
                        Stakeholder.card_id == card_uuid,
                        Stakeholder.user_id == user_uuid,
                        Stakeholder.role == role_key,
                    )
                )
            ).scalar_one_or_none()
            if existing is not None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.target_id = existing.id
                continue
            # The row is atomic without a savepoint (this module uses none — see
            # its docstring): every lookup runs, and the History event is
            # written, *before* the stakeholder row exists. Anything that raises
            # up to that point leaves nothing behind for the ``except`` to
            # orphan; the insert itself is last, so a row reported applied
            # always has its event and is always re-scored below. The event
            # can precede the insert because it names the stakeholder by an id
            # chosen here, never by a foreign key.
            if labels_by_type is None:
                labels_by_type = {
                    key: role_labels(roles) for key, roles in (await roles_by_type(db)).items()
                }
            card_type, person = (
                await db.execute(
                    select(Card.type, User)
                    .join(User, User.id == user_uuid)
                    .where(Card.id == card_uuid)
                )
            ).one()
            stake = Stakeholder(
                id=uuid.uuid4(),
                card_id=card_uuid,
                user_id=user_uuid,
                role=role_key,
            )
            await publish_stakeholder_event(
                db,
                "stakeholder.added",
                stake,
                role_label=role_label_for(labels_by_type, card_type, role_key),
                user_display_name=person.display_name or person.email,
                actor_id=user.id,
                extra={"source": "migration", "source_type": staged.source_type},
            )
            db.add(stake)
            await db.flush()
            touched.add(card_uuid)
            staged.target_id = stake.id
            staged.status = "applied"
            counts["created"] += 1
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: subscription %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    if touched:
        await rescore_cards(db, sorted(touched))
    return counts


# ---------------------------------------------------------------------------
# Document pass — URL-only Document rows
# ---------------------------------------------------------------------------


async def _apply_document_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "document",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        if staged.action == "conflict":
            counts["conflicts"] += 1
            staged.status = "applied"
            continue
        try:
            payload = staged.source_data or {}
            card_uuid = await _identity_lookup(
                db, payload.get("entity_id"), "card", staged.source_type
            )
            if card_uuid is None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Card not resolved in identity map"
                continue
            existing_doc = await _find_existing_document(db, staged, card_uuid, payload.get("url"))
            if existing_doc is not None:
                # Re-import: the same link is already on the card. Take a
                # renamed title along; never add a second copy.
                if payload.get("name") and existing_doc.name != payload["name"]:
                    existing_doc.name = payload["name"]
                    counts["updated"] += 1
                else:
                    counts["skipped"] += 1
                staged.target_id = existing_doc.id
                staged.status = "applied"
                await _upsert_identity_map_kind(db, staged, "document")
                continue
            doc = Document(
                id=uuid.uuid4(),
                card_id=card_uuid,
                name=payload["name"],
                url=payload.get("url"),
                created_by=user.id,  # type takes its default, "link"
            )
            db.add(doc)
            await db.flush()
            staged.target_id = doc.id
            staged.status = "applied"
            counts["created"] += 1
            await _upsert_identity_map_kind(db, staged, "document")
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: document %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts


async def _find_existing_document(
    db: AsyncSession,
    staged: StagedRecord,
    card_uuid: uuid.UUID,
    url: str | None,
) -> Document | None:
    """The Document an earlier import landed for this staged row, if any.

    The identity map (the source's own document id) is the primary key;
    the card + URL pair is the fallback for an identity map that was
    wiped, mirroring the ``external_id`` fallback cards get.
    """
    target = await _identity_lookup(db, staged.source_id, "document", staged.source_type)
    if target is not None:
        doc = (await db.execute(select(Document).where(Document.id == target))).scalar_one_or_none()
        if doc is not None:
            return doc
    if not url:
        return None
    return (
        await db.execute(
            select(Document)
            .where(Document.card_id == card_uuid, Document.url == url)
            .order_by(Document.created_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _find_existing_comment(
    db: AsyncSession,
    staged: StagedRecord,
    card_uuid: uuid.UUID,
    author_uuid: uuid.UUID,
    body: str,
) -> Comment | None:
    """The Comment an earlier import landed for this staged row, if any —
    the identity map first, then the same author saying the same thing
    on the same card."""
    target = await _identity_lookup(db, staged.source_id, "comment", staged.source_type)
    if target is not None:
        row = (await db.execute(select(Comment).where(Comment.id == target))).scalar_one_or_none()
        if row is not None:
            return row
    return (
        await db.execute(
            select(Comment)
            .where(
                Comment.card_id == card_uuid,
                Comment.user_id == author_uuid,
                Comment.content == body,
            )
            .order_by(Comment.created_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()


# ---------------------------------------------------------------------------
# Comment pass — top-level only; threading is intentionally flattened
# ---------------------------------------------------------------------------


async def _apply_comment_pass(
    db: AsyncSession,
    migration: Migration,
    user: User,
) -> dict[str, int]:
    counts = {"created": 0, "updated": 0, "skipped": 0, "errors": 0, "conflicts": 0}
    rows = (
        (
            await db.execute(
                select(StagedRecord).where(
                    StagedRecord.migration_id == migration.id,
                    StagedRecord.entity_kind == "comment",
                )
            )
        )
        .scalars()
        .all()
    )
    for staged in rows:
        try:
            payload = staged.source_data or {}
            card_uuid = await _identity_lookup(
                db, payload.get("entity_id"), "card", staged.source_type
            )
            if card_uuid is None:
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Card not resolved"
                continue
            author_email = payload.get("author_email")
            author_uuid: uuid.UUID | None = None
            if author_email:
                author_uuid = await _identity_lookup(db, author_email, "user", staged.source_type)
            if author_uuid is None:
                # Author wasn't in the subscription list — drop the
                # comment to avoid fabricating attribution. This is
                # documented in the user-manual page as a known
                # limitation.
                counts["skipped"] += 1
                staged.status = "applied"
                staged.error_message = "Author not resolved — comment skipped"
                continue
            existing_comment = await _find_existing_comment(
                db, staged, card_uuid, author_uuid, payload["body"]
            )
            if existing_comment is not None:
                # Re-import: the source's own comment id matched (or the
                # same author said the same thing on the same card). An
                # edited body is carried over; a second copy is never added.
                if existing_comment.content != payload["body"]:
                    existing_comment.content = payload["body"]
                    counts["updated"] += 1
                else:
                    counts["skipped"] += 1
                staged.target_id = existing_comment.id
                staged.status = "applied"
                await _upsert_identity_map_kind(db, staged, "comment")
                continue
            comment = Comment(
                id=uuid.uuid4(),
                card_id=card_uuid,
                user_id=author_uuid,
                content=payload["body"],
                # No parent_id: threading is intentionally flattened.
            )
            db.add(comment)
            await db.flush()
            staged.target_id = comment.id
            staged.status = "applied"
            counts["created"] += 1
            await _upsert_identity_map_kind(db, staged, "comment")
        except Exception as exc:  # noqa: BLE001
            logger.exception("migration apply: comment %s failed", staged.source_id)
            counts["errors"] += 1
            staged.status = "error"
            staged.error_message = str(exc)[:1000]
    await db.flush()
    return counts
