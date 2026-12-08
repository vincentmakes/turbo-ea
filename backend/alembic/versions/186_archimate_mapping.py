"""ArchiMate mapping on the metamodel.

Three columns:

- ``card_types.archimate_element`` ``String(60)`` nullable — the ArchiMate 4
  element a card type is drawn as in an ArchiMate-notation diagram;
- ``relation_types.archimate_relationship`` ``String(30)`` nullable — the
  ArchiMate relationship a relation type is drawn as;
- ``relation_types.archimate_inverse`` Boolean NOT NULL default false — the
  ArchiMate source is the relation's *target*.

A subtype's own element is a prop ``archimate_element`` on its object inside
``card_types.subtypes`` (absent = inherit the type's), so it needs no column.

**Guarded backfill** of the default mapping for the built-ins, the same values
``seed.py`` gives a fresh install (pinned against each other by
``tests/services/test_alembic_186_archimate_mapping.py``). The values are
written here, never imported from the seed:

- a card type is written only when it is ``built_in`` and its
  ``archimate_element`` is still NULL;
- a relation type only when it is ``built_in`` and its
  ``archimate_relationship`` is still NULL (``archimate_inverse`` is set with
  it, never on its own);
- a subtype only when its type is built-in, the subtype object has no
  ``archimate_element`` key at all, and it is not stamped by an extension
  (``ext``). The subtype list is rewritten in Python, as migration 099 does,
  so no JSONB operators meet SQLAlchemy's bind-parameter parser;
- a lineage relation type — a self-relation (source type = target type) whose
  key ends in ``Successor``, built-in or not — gets ``triggering`` with the
  inverse flag when its ``archimate_relationship`` is still NULL. Enabling
  "Supports Lineage" on a type auto-creates ``rel{TypeKey}Successor`` with
  ``built_in = false``, and the app maps a new one the same way, so one
  created before this upgrade must not stay unmapped.

Custom types are otherwise never touched.

Downgrade drops the three columns (and the subtype props the upgrade wrote).

Revision ID: 186
Revises: 185
"""

from __future__ import annotations

import copy
import json
from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from sqlalchemy.sql import text

from alembic import op

revision: str = "186"
down_revision: Union[str, None] = "185"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CARD_TYPES = "card_types"
RELATION_TYPES = "relation_types"

TYPE_ELEMENTS: dict[str, str] = {
    "Objective": "goal",
    "Platform": "grouping",
    "Initiative": "work-package",
    "Organization": "business-actor",
    "BusinessCapability": "capability",
    "BusinessContext": "business-function",
    "BusinessProcess": "business-process",
    "Application": "application-component",
    "Interface": "application-interface",
    "DataObject": "data-object",
    "ITComponent": "node",
    "TechCategory": "grouping",
    "Provider": "business-actor",
}

SUBTYPE_ELEMENTS: dict[str, dict[str, str]] = {
    "Organization": {"region": "location"},
    "BusinessContext": {
        "process": "business-process",
        "valueStream": "value-stream",
        "customerJourney": "value-stream",
        "businessProduct": "product",
        "esgCapability": "capability",
    },
    "ITComponent": {
        "software": "system-software",
        "hardware": "device",
        "saas": "technology-service",
        "paas": "technology-service",
        "service": "technology-service",
        "aiModel": "artifact",
    },
}

# key -> (relationship, inverse)
RELATION_MAPPING: dict[str, tuple[str, bool]] = {
    # realization
    "relInitiativeToObjective": ("realization", False),
    "relInitiativeToBC": ("realization", False),
    "relAppToBC": ("realization", False),
    "relITCToPlatform": ("realization", False),
    "relProcessToBC": ("realization", False),
    "relProcessToBizCtx": ("realization", False),
    "relObjectiveToBC": ("realization", True),
    # serving
    "relAppToBizCtx": ("serving", False),
    "relOrgToApp": ("serving", True),
    "relAppToITC": ("serving", True),
    "relInterfaceToITC": ("serving", True),
    "relProcessToApp": ("serving", True),
    "relProcessToITC": ("serving", True),
    "relProcessDependency": ("serving", True),
    # access
    "relAppToDataObj": ("access", False),
    "relInterfaceToDataObj": ("access", False),
    "relProcessToDataObj": ("access", False),
    # assignment
    "relOrgToInitiative": ("assignment", False),
    "relOrgToBizCtx": ("assignment", False),
    "relProcessToOrg": ("assignment", True),
    # aggregation
    "relPlatformToApp": ("aggregation", False),
    "relPlatformToITC": ("aggregation", False),
    "relITCToTechCat": ("aggregation", True),
    # flow (the drawn direction follows the relation's flowDirection)
    "relAppToInterface": ("flow", False),
    # triggering
    "relProcessCalls": ("triggering", False),
    "relAppSuccessor": ("triggering", True),
    "relITCSuccessor": ("triggering", True),
    "relInitiativeSuccessor": ("triggering", True),
    "relPlatformSuccessor": ("triggering", True),
    "relProcessSuccessor": ("triggering", True),
    "relInterfaceSuccessor": ("triggering", True),
    "relDataObjectSuccessor": ("triggering", True),
    # influence
    "relPlatformToObjective": ("influence", False),
    "relProcessToObjective": ("influence", False),
    # association: every other built-in relation type
    "relInitiativeToPlatform": ("association", False),
    "relInitiativeToApp": ("association", False),
    "relInitiativeToInterface": ("association", False),
    "relInitiativeToDataObj": ("association", False),
    "relInitiativeToITC": ("association", False),
    "relOrgToObjective": ("association", False),
    "relOrgToITC": ("association", False),
    "relProviderToInitiative": ("association", False),
    "relProviderToApp": ("association", False),
    "relProviderToITC": ("association", False),
    "relBizCtxToBC": ("association", False),
    "relProcessToInitiative": ("association", False),
}


def plan_subtypes(type_key: str, subtypes: object) -> list | None:
    """The built-in type's ``subtypes`` with the default elements filled in,
    or ``None`` when nothing changes. Only a subtype object that has no
    ``archimate_element`` key and no ``ext`` stamp is written. Pure."""
    defaults = SUBTYPE_ELEMENTS.get(type_key)
    if not defaults or not isinstance(subtypes, list):
        return None
    out = copy.deepcopy(subtypes)
    changed = False
    for st in out:
        if not isinstance(st, dict) or st.get("ext") or "archimate_element" in st:
            continue
        element = defaults.get(st.get("key"))
        if element is not None:
            st["archimate_element"] = element
            changed = True
    return out if changed else None


def unplan_subtypes(type_key: str, subtypes: object) -> list | None:
    """The inverse of :func:`plan_subtypes` for the downgrade: drop the prop
    from a non-``ext`` subtype still carrying exactly the default. Pure."""
    defaults = SUBTYPE_ELEMENTS.get(type_key)
    if not defaults or not isinstance(subtypes, list):
        return None
    out = copy.deepcopy(subtypes)
    changed = False
    for st in out:
        if not isinstance(st, dict) or st.get("ext"):
            continue
        if "archimate_element" in st and st["archimate_element"] == defaults.get(st.get("key")):
            del st["archimate_element"]
            changed = True
    return out if changed else None


def backfill(conn) -> None:
    """The guarded backfill on ``conn`` (a sync connection). Idempotent."""
    for key, element in TYPE_ELEMENTS.items():
        conn.execute(
            text(
                "UPDATE card_types SET archimate_element = :element "
                "WHERE key = :key AND built_in = true AND archimate_element IS NULL"
            ),
            {"element": element, "key": key},
        )
    rows = conn.execute(
        text("SELECT key, subtypes FROM card_types WHERE built_in = true AND key = ANY(:keys)"),
        {"keys": sorted(SUBTYPE_ELEMENTS)},
    ).fetchall()
    for row in rows:
        planned = plan_subtypes(row.key, row.subtypes)
        if planned is None:
            continue
        conn.execute(
            text("UPDATE card_types SET subtypes = CAST(:s AS jsonb) WHERE key = :key"),
            {"s": json.dumps(planned, ensure_ascii=False), "key": row.key},
        )
    for key, (relationship, inverse) in RELATION_MAPPING.items():
        conn.execute(
            text(
                "UPDATE relation_types SET archimate_relationship = :rel, "
                "archimate_inverse = :inv "
                "WHERE key = :key AND built_in = true AND archimate_relationship IS NULL"
            ),
            {"rel": relationship, "inv": inverse, "key": key},
        )
    # Lineage relation types, auto-provisioned ones (built_in = false)
    # included. The suffix is the app's ``SUCCESSOR_KEY_SUFFIX``, inlined so
    # the migration stays self-contained.
    conn.execute(
        text(
            "UPDATE relation_types SET archimate_relationship = :rel, "
            "archimate_inverse = :inv "
            "WHERE source_type_key = target_type_key AND key LIKE :pattern "
            "AND archimate_relationship IS NULL"
        ),
        {"rel": "triggering", "inv": True, "pattern": "%Successor"},
    )


def upgrade() -> None:
    op.add_column(
        CARD_TYPES,
        sa.Column("archimate_element", sa.String(60), nullable=True),
    )
    op.add_column(
        RELATION_TYPES,
        sa.Column("archimate_relationship", sa.String(30), nullable=True),
    )
    op.add_column(
        RELATION_TYPES,
        sa.Column(
            "archimate_inverse",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    backfill(op.get_bind())


def downgrade() -> None:
    conn = op.get_bind()
    rows = conn.execute(
        text("SELECT key, subtypes FROM card_types WHERE built_in = true AND key = ANY(:keys)"),
        {"keys": sorted(SUBTYPE_ELEMENTS)},
    ).fetchall()
    for row in rows:
        planned = unplan_subtypes(row.key, row.subtypes)
        if planned is None:
            continue
        conn.execute(
            text("UPDATE card_types SET subtypes = CAST(:s AS jsonb) WHERE key = :key"),
            {"s": json.dumps(planned, ensure_ascii=False), "key": row.key},
        )
    op.drop_column(RELATION_TYPES, "archimate_inverse")
    op.drop_column(RELATION_TYPES, "archimate_relationship")
    op.drop_column(CARD_TYPES, "archimate_element")
