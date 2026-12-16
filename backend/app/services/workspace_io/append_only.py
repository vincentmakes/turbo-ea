"""The append-only rule, held on what the engine RESOLVED.

A community content pack may only add to a workspace (``content_pack``,
``append_only=True``). Counting ``updated`` and ``conflict`` rows is not enough
for that: a row the engine *creates* can still attach to something that was
already there — a relation between two cards an administrator owns, a tag in
their tag group, a card hung under their card, a stakeholder role on their
card type. The pack's own sheets cannot tell those apart (the importer matches
names case-insensitively and parses a ``parent_path`` its own way), so the rule
is held here, on the ids the engine resolved:

* every row the run creates may reference only instances the SAME run created
  (:meth:`AppendOnlyLedger.require`);
* types are different: a new card of an existing card type, or a relation of
  an existing relation type, is fine — the type is the vocabulary, not data;
* a row matched to an existing object and identical stays a no-op, so a
  re-install is still a no-op.

**Refused by default.** Only the sheets in :data:`APPEND_ONLY_SECTIONS` report
what their created rows attach to. The engine refuses every other sheet under
append-only before running it (``applier._run``), so a section added to the
engine later is refused until someone teaches it to report here and adds it to
that set on purpose.

**Clamped columns.** A few columns of a created row reach beyond the row
(a built-in flag an administrator cannot undo, a mandatory flag that blocks
the approval of every existing card, an approval status the pack did not
earn). :data:`APPEND_ONLY_CLAMPS` fixes their value on a row the run creates
and keeps them out of the comparison with a row that already exists, so an
administrator who later changes one (activates a principle) does not turn a
re-install into a refused ``updated`` row.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from app.services.workspace_io import schema

#: What a created row may attach to, by kind.
CARD = "card"
TAG = "tag"
TAG_GROUP = "tag group"
CARD_TYPE = "card type"

#: Config sections (``schema.CONFIG_SECTIONS``) that report under append-only,
#: with the column of a created row that names an instance, and its kind.
CONFIG_REFERENCES: dict[str, dict[str, str]] = {
    schema.SHEET_STAKEHOLDER_ROLES: {"card_type_key": CARD_TYPE},
    schema.SHEET_PRINCIPLES: {},
    schema.SHEET_COMPLIANCE_REGS: {},
    schema.SHEET_RESOURCE_TYPES: {},
}

#: The sheets whose appliers report what their created rows attach to. Every
#: other sheet is refused under append-only — see the module docstring.
APPEND_ONLY_SECTIONS: frozenset[str] = frozenset(
    {
        schema.SHEET_CARD_TYPE_CATEGORIES,
        schema.SHEET_CARD_TYPES,
        schema.SHEET_RELATION_TYPES,
        schema.SHEET_TAG_GROUPS,
        schema.SHEET_TAGS,
        schema.SHEET_CARDS,
        schema.SHEET_CARD_TAGS,
        schema.SHEET_RELATIONS,
        *CONFIG_REFERENCES,
    }
)

#: Columns fixed on a row an append-only run creates, and ignored when it is
#: compared with a row that already exists. ``None`` drops the column, so the
#: model's own default applies (``created_via`` is then stamped by the
#: importing request, as for any import that carries none).
APPEND_ONLY_CLAMPS: dict[str, dict[str, Any]] = {
    schema.SHEET_CARD_TYPE_CATEGORIES: {"built_in": False},
    # role_permissions names the instance's app roles; a stranger's pack does
    # not decide what those roles may do.
    schema.SHEET_CARD_TYPES: {"built_in": False, "role_permissions": {}},
    schema.SHEET_RELATION_TYPES: {
        "built_in": False,
        "source_mandatory": False,
        "target_mandatory": False,
    },
    schema.SHEET_TAG_GROUPS: {"mandatory": False},
    # A required role nobody holds holds the score of every card of its type
    # at 0 and blocks their approval.
    schema.SHEET_STAKEHOLDER_ROLES: {"required": False},
    schema.SHEET_CARDS: {"approval_status": "DRAFT", "created_via": None},
    schema.SHEET_PRINCIPLES: {"is_active": False},
    schema.SHEET_COMPLIANCE_REGS: {"is_enabled": False, "built_in": False},
    schema.SHEET_RESOURCE_TYPES: {"built_in": False},
}


#: Column classes of :data:`COLUMN_CLASSES`.
DATA = "data"  # plain data of the row itself
INSTANCE = "instance"  # names a row (card, tag, tag group): the ledger holds it
TYPE = "type"  # names a type or registry key: an existing one is fine
CLAMP = "clamp"  # reaches beyond the row: APPEND_ONLY_CLAMPS fixes it

#: Every column of every sheet an append-only run applies, classified. A
#: column the engine gains later fails ``test_append_only_columns.py`` until
#: someone classifies it here. Nothing references a user or another
#: pre-existing object beyond these: no sheet below carries a user column.
COLUMN_CLASSES: dict[str, dict[str, str]] = {
    schema.SHEET_CARD_TYPE_CATEGORIES: {
        "key": DATA,
        "label": DATA,
        "color": DATA,
        "sort_order": DATA,
        "built_in": CLAMP,
        "translations": DATA,
    },
    schema.SHEET_CARD_TYPES: {
        "key": DATA,
        "label": DATA,
        "description": DATA,
        "icon": DATA,
        "color": DATA,
        "category": TYPE,  # a category registry key; the route validates it
        "has_hierarchy": DATA,
        "has_successors": DATA,
        "allow_card_logo": DATA,
        "archimate_element": DATA,
        # These four only govern cards of this (created) type.
        "approval_requires_fields": DATA,
        "approval_min_data_quality": DATA,
        "subtypes": DATA,
        "hierarchy_labels": DATA,
        "fields_schema": DATA,
        "stakeholder_roles": DATA,
        "section_config": DATA,
        "reference_config": DATA,
        "role_permissions": CLAMP,
        "built_in": CLAMP,
        "is_hidden": DATA,
        "sort_order": DATA,
        "translations": DATA,
    },
    schema.SHEET_RELATION_TYPES: {
        "key": DATA,
        "label": DATA,
        "reverse_label": DATA,
        "description": DATA,
        "source_type_key": TYPE,
        "target_type_key": TYPE,
        "cardinality": DATA,
        "attributes_schema": DATA,
        "built_in": CLAMP,
        "is_hidden": DATA,
        "sort_order": DATA,
        "translations": DATA,
        # Visible only shows the (new) relation type's section; mandatory
        # would block the approval of every existing card of the end types.
        "source_visible": DATA,
        "source_mandatory": CLAMP,
        "target_visible": DATA,
        "target_mandatory": CLAMP,
        "lifecycle_enabled": DATA,
        "archimate_relationship": DATA,
        "archimate_inverse": DATA,
    },
    schema.SHEET_TAG_GROUPS: {
        "name": DATA,
        "description": DATA,
        "mode": DATA,
        "restrict_to_types": TYPE,
        "mandatory": CLAMP,
    },
    schema.SHEET_TAGS: {
        "group_name": INSTANCE,
        "name": DATA,
        "description": DATA,
        "color": DATA,
        "sort_order": DATA,
        "source_id": INSTANCE,  # only maps the row's own id
    },
    schema.SHEET_CARDS: {
        "type": TYPE,
        "name": DATA,
        "parent_path": INSTANCE,
        "parent_label": INSTANCE,
        "subtype": TYPE,
        "description": DATA,
        "external_id": DATA,
        "reference": DATA,
        "alias": DATA,
        "approval_status": CLAMP,
        "status": DATA,
        "lifecycle": DATA,
        "attributes": DATA,
        "created_via": CLAMP,
        "source_id": INSTANCE,  # a card matched by it is not created
    },
    schema.SHEET_CARD_TAGS: {
        "card_type": TYPE,
        "card_ref": INSTANCE,
        "group_name": INSTANCE,
        "tag_name": INSTANCE,
        "card_id": INSTANCE,
    },
    schema.SHEET_RELATIONS: {
        "type": TYPE,
        "source_type": TYPE,
        "source_ref": INSTANCE,
        "target_type": TYPE,
        "target_ref": INSTANCE,
        "description": DATA,
        "attributes": DATA,
        "lifecycle": DATA,
        "source_id": INSTANCE,
        "source_card_id": INSTANCE,
        "target_card_id": INSTANCE,
    },
    schema.SHEET_STAKEHOLDER_ROLES: {
        "card_type_key": INSTANCE,  # must be a card type this run created
        "key": DATA,
        "label": DATA,
        "description": DATA,
        "color": DATA,
        "permissions": DATA,  # card-level, on cards of the pack's own type
        "is_archived": DATA,
        "counts_for_quality": DATA,
        "required": CLAMP,
        "sort_order": DATA,
        "translations": DATA,
    },
    schema.SHEET_PRINCIPLES: {
        "title": DATA,
        "description": DATA,
        "rationale": DATA,
        "implications": DATA,
        "is_active": CLAMP,
        "sort_order": DATA,
        "catalogue_id": DATA,
    },
    schema.SHEET_COMPLIANCE_REGS: {
        "key": DATA,
        "label": DATA,
        "description": DATA,
        "is_enabled": CLAMP,  # an enabled regulation joins every compliance scan
        "built_in": CLAMP,
        "sort_order": DATA,
        "translations": DATA,
    },
    schema.SHEET_RESOURCE_TYPES: {
        "kind": DATA,
        "key": DATA,
        "label": DATA,
        "description": DATA,
        "icon": DATA,
        # A new link type / file category listed in its picker is what the
        # row is for; it changes no existing resource.
        "is_enabled": DATA,
        "built_in": CLAMP,
        "sort_order": DATA,
        "translations": DATA,
    },
}


@dataclass
class AppendOnlyLedger:
    """What an append-only run created, and the rows that broke the rule."""

    made: dict[str, set[str]] = field(default_factory=dict)
    problems: list[str] = field(default_factory=list)

    def record(self, kind: str, ident: Any) -> None:
        """``ident`` (an id, or a key for a card type) was created by this run."""
        self.made.setdefault(kind, set()).add(str(ident))

    def created(self, kind: str, ident: Any) -> bool:
        return ident is not None and str(ident) in self.made.get(kind, set())

    def require(self, kind: str, ident: Any, *, row: str, label: Any) -> bool:
        """True when ``ident`` was created by this run; else note why ``row``
        may not be created (it would attach to an existing ``kind``)."""
        if self.created(kind, ident):
            return True
        self.problems.append(
            f"{row}: would attach to the existing {kind} {label!r}, which this pack did not create"
        )
        return False

    def refuse_sheet(self, sheet: str) -> None:
        problem = f"{sheet}: this sheet cannot be applied by an append-only pack"
        if problem not in self.problems:
            self.problems.append(problem)


_LEDGER: ContextVar[AppendOnlyLedger | None] = ContextVar(
    "workspace_append_only_ledger", default=None
)


def ledger() -> AppendOnlyLedger | None:
    """The ledger of the append-only run in progress, else ``None``."""
    return _LEDGER.get()


@contextmanager
def append_only_run(active: bool) -> Iterator[AppendOnlyLedger | None]:
    """Scope one engine run: a fresh ledger when ``active``, none otherwise."""
    token = _LEDGER.set(AppendOnlyLedger() if active else None)
    try:
        yield _LEDGER.get()
    finally:
        _LEDGER.reset(token)


def clamp(sheet: str, data: dict[str, Any], *, created: bool) -> None:
    """Hold ``data`` (one coerced row of ``sheet``) to :data:`APPEND_ONLY_CLAMPS`.

    No-op outside an append-only run. On a row the run creates, each clamped
    column takes its fixed value; on a row matched to an existing one, the
    clamped columns are dropped, so they neither change the stored value nor
    count as a difference.
    """
    if ledger() is None:
        return
    for col, value in APPEND_ONLY_CLAMPS.get(sheet, {}).items():
        if created and value is not None:
            data[col] = value
        else:
            data.pop(col, None)


def row_label(sheet: str, index: int) -> str:
    """``"<sheet> row <n>"``, 1-based in the pack's own order."""
    return f"{sheet} row {index + 1}"
