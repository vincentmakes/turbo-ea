"""Generic, introspection-driven export/import engine for module entities.

The bespoke core sections handle metamodel/config/settings/cards/relations with
hand-written logic. This generic engine covers ~30 card-context and module tables
(stakeholders, comments, attachments, diagrams, BPM, PPM, GRC risks, ADR/SoAW,
surveys, …) — the generic entity sections. Rather than writing a bespoke applier
per table, it drives them all from a small :class:`EntitySection` descriptor plus
SQLAlchemy column introspection.

Key design decision — **preserve source UUIDs**. Every module row keeps its
original primary key on import, so every *intra-module* foreign key (a task's
``wbs_id``, an occurrence's ``task_id``, a comment's self ``parent_id``, …)
resolves verbatim with no remapping. Only three things need translation:

* **card FKs** — a column pointing at ``cards.id``. Exported as ``{col}__ref`` +
  ``{col}__type`` (full ``parent_path / name``) plus ``{col}__id`` (the card's id
  on the source). On import the id is looked up in the cards pass's
  :class:`~app.services.workspace_io.remap.IdMap` first, the reference through
  ``CardResolver`` second. Cards do *not* preserve UUIDs (they're
  matched/created by the bespoke cards section), and the resolver sees ACTIVE
  cards only, so the id is what lets a row reach an archived card.
* **user FKs** — a column pointing at ``users.id``. Exported as ``{col}__email``;
  resolved via the email→id map on import.
* **binary/large assets** — ``LargeBinary``, or a Text/JSONB column holding
  diagram/BPMN XML. Offloaded to ``assets/<sheet>/<pk>__<col>`` in the zip.

A section that stores card, relation or tag ids *inside* a value column (a
diagram's XML, a report's config, …) declares a ``rewrite`` and lists those
columns in ``id_bearing_columns``; see :mod:`remap`.

Idempotency: a row whose preserved PK already exists on the target is skipped
— unless it is still exactly what an earlier import wrote and only its
embedded ids were stale, in which case it is healed (see
:func:`apply_entity_section`).
"""

from __future__ import annotations

import copy
import json
import uuid as uuid_mod
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.attachment_validation import sniff_raster_image
from app.services.card_resolver import CardResolver
from app.services.workspace_io import schema
from app.services.workspace_io.bundle import WorkspaceBundle
from app.services.workspace_io.remap import (
    CARDS,
    RemapContext,
    RewriteTally,
    RowRewriter,
)
from app.services.workspace_io.rights import RowGate

_TIMESTAMP_COLUMNS = frozenset({"created_at", "updated_at"})


@dataclass(frozen=True)
class EntitySection:
    """Declarative descriptor for one module table.

    ``columns`` are auto-derived (all model columns minus the managed/derived
    ones), so adding a column to a model needs no change here.
    """

    sheet: str
    model: Any  # a SQLAlchemy declarative model class
    card_fk_columns: tuple[str, ...] = ()
    user_fk_columns: tuple[str, ...] = ()
    # (column, kind: bytes|text|json, file extension for the asset)
    asset_columns: tuple[tuple[str, str, str], ...] = ()
    # Offload one *sub-key* of a JSONB column to its own asset file while keeping
    # the rest of the dict inline — e.g. ("data", "xml", "drawio") writes a real
    # .drawio file from ``data["xml"]`` and stores the remaining keys as JSON.
    json_asset_columns: tuple[tuple[str, str, str], ...] = ()  # (column, subkey, ext)
    # When set, asset files for this section are named from this column's value
    # (the original filename, e.g. "report.pdf") instead of "<pk>__<col>.<ext>".
    filename_column: str | None = None
    self_parent_column: str | None = None
    exclude_columns: tuple[str, ...] = ()
    # Optional SQLAlchemy whereclause limiting which rows are exported (e.g.
    # only analysis runs referenced by a compliance finding). Import is
    # unaffected — whatever rows are in the bundle are applied.
    export_where: Any = None
    # Optional ORDER BY for the export (e.g. a timeline's ``seq``). Rows are
    # inserted in sheet order on import, so this order is what the target's
    # own identity values follow.
    export_order_by: tuple[Any, ...] = ()
    # Translates the card / relation / tag ids a row holds inside its value
    # columns from the source instance's to the target's (#1246). Runs on the
    # row's import kwargs — card FKs already resolved — just before insert.
    rewrite: RowRewriter | None = None
    # The columns ``rewrite`` reads and writes. A skipped row is healed only
    # when these are still exactly what the bundle carries.
    # ``test_workspace_io_id_bearing_columns`` requires every JSON / text /
    # asset column to be listed here or allowlisted with a reason.
    id_bearing_columns: tuple[str, ...] = ()
    # Timestamp columns this section carries although every other section
    # leaves ``created_at`` / ``updated_at`` to the target: a discussion is
    # ordered by its comments' ``created_at`` and a timeline row's
    # ``created_at`` is its date. Read back as a datetime; an empty cell
    # leaves the column to its server default.
    carry_timestamps: tuple[str, ...] = ()
    # A natural key besides the preserved PK. A row whose PK is not on the
    # target but whose natural key is (two instances that each created the
    # same custom language) is matched to that row and skipped, and the
    # source PK → target PK pair is recorded for the sections below it.
    natural_key: tuple[str, ...] = ()
    # ``(column, parent sheet)``: an FK to a section above whose rows may have
    # been matched by natural key; the column is rewritten through that map,
    # and a row whose parent was refused is refused too.
    parent_columns: tuple[tuple[str, str], ...] = ()
    # Refuses a row (``reason``) that must not land, whatever the bundle says
    # (a custom language under a built-in code). Runs on the import kwargs.
    refuse: Callable[[dict[str, Any]], str | None] | None = None
    # ``(bytes column, type column)`` of a section whose rows are pictures the
    # app serves: the type is read from the bytes, never taken from the bundle,
    # and a row that is no allowed picture is refused.
    image_columns: tuple[str, str] | None = None

    def value_columns(self) -> list[str]:
        managed = (
            set(self.card_fk_columns)
            | set(self.user_fk_columns)
            | {a[0] for a in self.asset_columns}
            | {a[0] for a in self.json_asset_columns}
            | set(self.exclude_columns)
            | (_TIMESTAMP_COLUMNS - set(self.carry_timestamps))
        )
        return [c.name for c in self.model.__table__.columns if c.name not in managed]

    def empty_text_columns(self) -> frozenset[str]:
        """The value columns whose empty cell reads back as ``""``: the NOT
        NULL string columns, in every section.

        The workbook reads ``""`` back as an empty cell, and a NOT NULL text
        column can legitimately hold ``""`` (a cost line or a to-do without a
        description, a deleted comment, a rejection without a reason). Read
        as ``None``, one such row reached the flush as NULL and failed the
        whole import (#1435). A column the sheet does not carry at all is a
        different thing, a bundle older than the column, and is left to the
        column's default (:func:`apply_entity_section`)."""
        values = set(self.value_columns())
        return frozenset(
            col.name
            for col in self.model.__table__.columns
            if col.name in values and not col.nullable and isinstance(col.type, sa.String)
        )

    def pk_columns(self) -> list[str]:
        return [c.name for c in self.model.__table__.primary_key.columns]

    def header(self) -> list[str]:
        cols = list(self.value_columns())
        for c in self.card_fk_columns:
            cols += [f"{c}__ref", f"{c}__type", f"{c}__id"]
        for c in self.user_fk_columns:
            cols.append(f"{c}__email")
        for c, _kind, _ext in self.asset_columns:
            cols.append(f"{c}__asset")
        for c, subkey, _ext in self.json_asset_columns:
            cols += [f"{c}__meta", f"{c}__{subkey}__asset"]
        return cols


# ---------------------------------------------------------------------------
# Column kind introspection + scalar coercion
# ---------------------------------------------------------------------------


def _kind(model: Any, col: str) -> str:
    t = model.__table__.columns[col].type
    if isinstance(t, JSONB):
        return "json"
    if isinstance(t, PG_UUID):
        return "uuid"
    if isinstance(t, sa.DateTime):
        return "datetime"
    if isinstance(t, sa.Date):
        return "date"
    return "scalar"


def _nullable(model: Any, col: str) -> bool:
    return bool(model.__table__.columns[col].nullable)


def _to_cell(value: Any, kind: str) -> Any:
    if value is None:
        return None
    if kind == "uuid":
        return str(value)
    if kind in ("datetime", "date"):
        return value.isoformat() if hasattr(value, "isoformat") else str(value)
    if kind == "json":
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return value


def _from_cell(value: Any, kind: str) -> Any:
    if value is None or value == "":
        return None
    if kind == "uuid":
        return value if isinstance(value, uuid_mod.UUID) else uuid_mod.UUID(str(value))
    if kind == "datetime":
        return value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    if kind == "date":
        if isinstance(value, datetime):
            return value.date()
        return value if isinstance(value, date) else date.fromisoformat(str(value))
    if kind == "json":
        return json.loads(value) if isinstance(value, str) else value
    return value


def import_value(model: Any, col: str, cell: Any, empty_text: frozenset[str]) -> Any:
    """One value column's import value: :func:`_from_cell`, except that an
    empty cell of a column in ``empty_text`` is ``""``
    (:meth:`EntitySection.empty_text_columns`)."""
    value = _from_cell(cell, _kind(model, col))
    if value is None and col in empty_text:
        return ""
    return value


def _encode_asset(content: Any, kind: str) -> bytes:
    if kind == "bytes":
        return bytes(content)
    if kind == "text":
        return str(content).encode("utf-8")
    if kind == "json":
        return json.dumps(content, ensure_ascii=False).encode("utf-8")
    raise ValueError(f"Unknown asset kind {kind!r}")


def _safe_filename(name: str) -> str:
    """Make a value usable as a zip path segment (keep the original extension)."""
    cleaned = "".join(c if c.isalnum() or c in "._- " else "_" for c in name).strip()
    return cleaned[:120] or "file"


def _decode_asset(raw: bytes | None, kind: str) -> Any:
    if raw is None:
        return None
    if kind == "bytes":
        return raw
    if kind == "text":
        return raw.decode("utf-8")
    if kind == "json":
        return json.loads(raw.decode("utf-8"))
    raise ValueError(f"Unknown asset kind {kind!r}")


def build_card_ref(card: Any, card_map: dict[Any, Any]) -> str:
    """Full ``parent_path / name`` reference for a card (root→name, escaped)."""
    return schema.build_ref_string(schema.ancestor_names(card, card_map), card.name)


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------


async def export_entity_section(
    db: AsyncSession,
    section: EntitySection,
    card_map: dict[Any, Any],
    user_email: dict[Any, str],
    assets: dict[str, bytes],
) -> tuple[list[str], list[dict[str, Any]]]:
    """Return ``(header, rows)`` for a section and append any binary assets."""
    stmt = sa.select(section.model)
    # A blob column is normally deferred on the model so ordinary reads never
    # haul the bytes. Export is the one place that does want them, and reaching
    # them through a plain attribute access would emit a lazy load — illegal on
    # an async session. Ask for them up front instead.
    for _col, _kind_, _ext in section.asset_columns:
        attr = getattr(section.model, _col, None)
        if attr is not None:
            stmt = stmt.options(sa.orm.undefer(attr))
    if section.export_where is not None:
        stmt = stmt.where(section.export_where)
    if section.export_order_by:
        stmt = stmt.order_by(*section.export_order_by)
    objs: list[Any] = list((await db.execute(stmt)).scalars().all())
    value_cols = section.value_columns()
    pk0 = section.pk_columns()[0]
    rows: list[dict[str, Any]] = []
    for obj in objs:
        out: dict[str, Any] = {}
        for col in value_cols:
            out[col] = _to_cell(getattr(obj, col), _kind(section.model, col))
        for col in section.card_fk_columns:
            cid = getattr(obj, col)
            card = card_map.get(cid) if cid else None
            out[f"{col}__ref"] = build_card_ref(card, card_map) if card else None
            out[f"{col}__type"] = card.type if card else None
            out[f"{col}__id"] = str(card.id) if card else None
        for col in section.user_fk_columns:
            uid = getattr(obj, col)
            out[f"{col}__email"] = user_email.get(uid) if uid else None
        for col, kind, ext in section.asset_columns:
            content = getattr(obj, col)
            if content is None:
                out[f"{col}__asset"] = None
                continue
            pk = getattr(obj, pk0)
            fname = None
            if section.filename_column:
                fname = getattr(obj, section.filename_column, None)
            if fname:
                path = f"{section.sheet}/{pk}__{_safe_filename(str(fname))}"
            else:
                path = f"{section.sheet}/{pk}__{col}.{ext}"
            assets[path] = _encode_asset(content, kind)
            out[f"{col}__asset"] = path
        for col, subkey, ext in section.json_asset_columns:
            content = getattr(obj, col)
            data = content if isinstance(content, dict) else {}
            sub = data.get(subkey)
            meta = {k: v for k, v in data.items() if k != subkey}
            out[f"{col}__meta"] = json.dumps(meta, ensure_ascii=False) if meta else None
            if sub:
                pk = getattr(obj, pk0)
                fname = (
                    getattr(obj, section.filename_column, None) if section.filename_column else None
                )
                base = _safe_filename(str(fname)) if fname else f"{col}_{subkey}"
                path = f"{section.sheet}/{pk}__{base}.{ext}"
                assets[path] = _encode_asset(sub, "text")
                out[f"{col}__{subkey}__asset"] = path
            else:
                out[f"{col}__{subkey}__asset"] = None
        rows.append(out)
    return section.header(), rows


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------


def _topo_rows(rows: list[dict[str, Any]], section: EntitySection) -> list[dict[str, Any]]:
    """Order rows so a self-parent appears before its children (preserved PKs)."""
    if not section.self_parent_column:
        return rows
    pk0 = section.pk_columns()[0]
    parent_col = section.self_parent_column
    by_pk = {str(r.get(pk0)): r for r in rows}
    ordered: list[dict[str, Any]] = []
    placed: set[str] = set()

    def place(r: dict[str, Any]) -> None:
        key = str(r.get(pk0))
        if key in placed:
            return
        parent = r.get(parent_col)
        if parent and str(parent) in by_pk and str(parent) not in placed:
            place(by_pk[str(parent)])
        placed.add(key)
        ordered.append(r)

    for r in rows:
        place(r)
    return ordered


def resolve_card_fk(
    row: dict[str, Any],
    col: str,
    resolver: CardResolver,
    remap: RemapContext | None,
) -> tuple[bool, Any]:
    """Resolve one card FK cell pair → ``(present, card_id or None)``.

    ``present`` is False when the bundle names no card at all. The source id is
    tried first — it is exact and reaches archived cards — then the reference.
    """
    source_id = row.get(f"{col}__id")
    ref = row.get(f"{col}__ref")
    ctype = row.get(f"{col}__type")
    if remap is not None and source_id:
        mapped = remap.ids.lookup(CARDS, source_id)
        if mapped is not None:
            return True, uuid_mod.UUID(mapped)
    if not (ref and ctype):
        return False, None
    res = resolver.resolve(str(ctype), str(ref))
    return True, res.card_id if res.status == "resolved" else None


def heal_row(
    obj: Any,
    original: dict[str, Any],
    rewritten: dict[str, Any],
    columns: tuple[str, ...],
    tally: RewriteTally,
) -> bool:
    """Write the translated ids onto a row an earlier import left stale.

    Only when the rewrite changed something and every id-bearing column on the
    stored row is still byte-for-byte what the bundle carries: a row anyone has
    edited since is theirs, and a re-import into the instance the bundle came
    from rewrites nothing, so it stays the no-op it always was.
    """
    if not columns or not tally.changed():
        return False
    if any(getattr(obj, col) != original.get(col) for col in columns):
        return False
    for col in columns:
        setattr(obj, col, rewritten.get(col))
    return True


def _natural(section: EntitySection, row: dict[str, Any]) -> tuple[Any, ...]:
    """The row's natural-key values (``()`` for a section without one, which
    has no natural index to look it up in)."""
    return tuple(row.get(column) for column in section.natural_key)


def _rewrite_parents(
    section: EntitySection, kwargs: dict[str, Any], matched: dict[str, dict[Any, Any]]
) -> str | None:
    """Point each ``parent_columns`` FK at the target row its parent was
    matched to; the reason to refuse the row when its parent was refused."""
    for col, parent in section.parent_columns:
        parents = matched.get(parent) or {}
        value = kwargs.get(col)
        if value in parents:
            if parents[value] is None:
                return f"its {parent} row was refused"
            kwargs[col] = parents[value]
    return None


#: Why a picture in a bundle did not land.
NOT_AN_IMAGE = "is not a PNG, JPEG, GIF or WebP image"


def settle_image(section: EntitySection, kwargs: dict[str, Any]) -> str | None:
    """Set a picture row's type from its bytes, or say why the row is refused
    (``EntitySection.image_columns``)."""
    if section.image_columns is None:
        return None
    data_col, type_col = section.image_columns
    data = kwargs.get(data_col)
    mime = sniff_raster_image(data) if data else None
    if mime is None:
        return f"the file {NOT_AN_IMAGE}"
    kwargs[type_col] = mime
    return None


async def apply_entity_section(
    db: AsyncSession,
    section: EntitySection,
    bundle: WorkspaceBundle,
    sr: Any,
    resolver: CardResolver,
    email_to_id: dict[str, Any],
    remap: RemapContext | None = None,
    matched: dict[str, dict[Any, Any]] | None = None,
    gate: RowGate | None = None,
) -> None:
    """Create rows for a section, preserving PKs and resolving card/user FKs.

    ``matched`` is shared across the sections of one run: ``{sheet: {source
    PK: target PK, or None when the row was refused}}`` (see
    ``EntitySection.natural_key`` / ``parent_columns``).

    ``gate`` holds back what the importer could not do in the app (``rights``).

    A dry run needs nothing of its own here: ``_run`` wraps the whole preview
    in one savepoint and rolls it back.
    """
    matched = matched if matched is not None else {}
    rows = bundle.rows(section.sheet)
    if not rows:
        return
    model = section.model
    pk_cols = section.pk_columns()
    value_cols = section.value_columns()
    empty_text = section.empty_text_columns()
    rewrite = section.rewrite if remap is not None else None

    existing_by_pk: dict[tuple, Any] = {}
    existing_by_natural: dict[tuple, Any] = {}
    existing_objs: list[Any] = list((await db.execute(sa.select(model))).scalars().all())
    for obj in existing_objs:
        existing_by_pk[tuple(getattr(obj, c) for c in pk_cols)] = obj
        if section.natural_key:
            existing_by_natural[tuple(getattr(obj, c) for c in section.natural_key)] = obj
    own_matches = matched.setdefault(section.sheet, {})

    # An empty-text column no row carries is absent from the sheet (a bundle
    # older than the column): it takes its default rather than ``""``.
    carried = set().union(*(r.keys() for r in rows))
    absent_text = empty_text - carried

    for row in _topo_rows(rows, section):
        # Build the full row first — a PK column can itself be a card FK (the
        # association tables RiskCard / AdrCard), so the PK isn't knowable until
        # the card reference is resolved.
        kwargs: dict[str, Any] = {}
        for col in value_cols:
            if col in absent_text:
                continue
            kwargs[col] = import_value(model, col, row.get(col), empty_text)
        for col in section.carry_timestamps:
            # An empty cell must not insert NULL: the server default dates it.
            if kwargs.get(col) is None:
                kwargs.pop(col, None)

        unresolved: str | None = None
        for col in section.card_fk_columns:
            present, card_id = resolve_card_fk(row, col, resolver, remap)
            if card_id is not None or not present or _nullable(model, col):
                kwargs[col] = card_id
            else:
                unresolved = f"card {col} = {row.get(f'{col}__ref')!r} ({row.get(f'{col}__type')})"
                break
        if unresolved:
            sr.conflict += 1
            sr.errors.append(f"{section.sheet}: required {unresolved} not found — row skipped")
            continue

        # A required user that can't be matched by email must not slip through
        # as NULL — the flush-time IntegrityError would abort the whole import.
        missing_user: str | None = None
        for col in section.user_fk_columns:
            email = row.get(f"{col}__email")
            uid = email_to_id.get(str(email).lower()) if email else None
            if uid is None and not _nullable(model, col):
                missing_user = f"{col} = {email!r}"
                break
            kwargs[col] = uid
        if missing_user:
            sr.conflict += 1
            sr.errors.append(
                f"{section.sheet}: required user {missing_user} not found — row skipped"
            )
            continue

        for col, kind, _ext in section.asset_columns:
            path = row.get(f"{col}__asset")
            kwargs[col] = _decode_asset(bundle.assets.get(str(path)), kind) if path else None

        for col, subkey, _ext in section.json_asset_columns:
            meta_raw = row.get(f"{col}__meta")
            data = json.loads(meta_raw) if isinstance(meta_raw, str) and meta_raw else {}
            apath = row.get(f"{col}__{subkey}__asset")
            sub = _decode_asset(bundle.assets.get(str(apath)), "text") if apath else None
            if sub is not None:
                data[subkey] = sub
            kwargs[col] = data

        refused = (
            _rewrite_parents(section, kwargs, matched)
            or (section.refuse(kwargs) if section.refuse is not None else None)
            or settle_image(section, kwargs)
        )
        pk_vals = tuple(kwargs.get(c) for c in pk_cols)
        if refused is not None:
            sr.conflict += 1
            sr.errors.append(f"{section.sheet}: {refused} — row skipped")
            if len(pk_vals) == 1:
                own_matches[pk_vals[0]] = None
            continue
        if any(v is None for v in pk_vals):
            sr.failed += 1
            continue
        current = existing_by_pk.get(pk_vals)
        if current is None:
            # Not there by id: maybe by natural key (``EntitySection.natural_key``).
            current = existing_by_natural.get(_natural(section, kwargs))
            if current is not None and len(pk_vals) == 1:
                own_matches[pk_vals[0]] = getattr(current, pk_cols[0])
        if gate is not None and not gate.admit(kwargs, current, sr):
            continue
        if current is not None:
            if rewrite is not None and remap is not None:
                original = {c: copy.deepcopy(kwargs.get(c)) for c in section.id_bearing_columns}
                tally = rewrite(kwargs, remap)
                if heal_row(current, original, kwargs, section.id_bearing_columns, tally):
                    sr.note_references(tally, healed=True)
                    continue
            sr.skip("already_present")
            continue

        if rewrite is not None and remap is not None:
            sr.note_references(rewrite(kwargs, remap))
        obj = model(**kwargs)
        db.add(obj)
        existing_by_pk[pk_vals] = obj
        if section.natural_key:
            existing_by_natural[_natural(section, kwargs)] = obj
        sr.created += 1
    if gate is not None:
        gate.report(sr)
    await db.flush()
