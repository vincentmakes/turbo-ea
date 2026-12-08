"""The ArchiMate® standard as Turbo EA's metamodel maps onto it.

Turbo EA targets **ArchiMate 4**. A card type (and each of its subtypes) may
name the ArchiMate element it is drawn as (``card_types.archimate_element``,
``subtypes[i].archimate_element``), and a relation type the ArchiMate
relationship it is drawn as (``relation_types.archimate_relationship``, with
``archimate_inverse`` meaning "the ArchiMate source is this relation's
target"). These are admin-editable data; this module only describes the
vocabulary they are validated against.

Both vocabularies were derived from the ArchiMate 4 library of the DrawIO
release Turbo EA self-hosts (v32.7.10,
``src/main/webapp/js/diagramly/sidebar/Sidebar-ArchiMate4.js``), never written
from memory:

- **Elements**: the titles of every labelled element entry of that library's
  palettes (Common, Motivation, Strategy, Business, Application, Technology,
  Implementation and Migration), kebab-cased. Junctions and the icon-only
  variants of the same elements are not elements of their own. The same DrawIO
  release also ships an ArchiMate 3.2 library (``Sidebar-ArchiMate3.js``); ids
  that exist only there (``interaction``, ``contract``, ``gap``, …) are
  deliberately not accepted.
- **Relationships**: every relationship of the "Relationships and Junctions"
  palette, kebab-cased — the ``createEdgeTemplateEntry`` entries and
  *Influence*, which that palette builds with ``addEntry`` instead. Its three
  *Access* drawings are one id; *Association with Multiplicity* (also an
  ``addEntry``) is a labelled *association*; *Association (Directed)*
  (``endArrow=openAsync``) says something the undirected line does not — a
  direction — so it is its own id, ``association-directed``, and
  ``association`` stays undirected. Junctions are not relationships.

When the pinned DrawIO version changes, re-derive both lists from the new
sidebar file; ``frontend/src/lib/archimate.ts`` pins the same sets.
"""

from __future__ import annotations

ARCHIMATE_ELEMENTS: frozenset[str] = frozenset(
    {
        # Common
        "role",
        "collaboration",
        "path",
        "service",
        "process",
        "function",
        "event",
        "grouping",
        "location",
        # Motivation
        "stakeholder",
        "driver",
        "assessment",
        "goal",
        "outcome",
        "principle",
        "requirement",
        "meaning",
        "value",
        # Strategy
        "resource",
        "capability",
        "value-stream",
        "course-of-action",
        # Business
        "business-actor",
        "business-role",
        "business-collaboration",
        "business-interface",
        "business-service",
        "business-process",
        "business-function",
        "business-event",
        "business-object",
        "product",
        # Application
        "application-component",
        "application-collaboration",
        "application-interface",
        "application-service",
        "application-process",
        "application-function",
        "application-event",
        "data-object",
        # Technology
        "node",
        "technology-interface",
        "device",
        "system-software",
        "technology-collaboration",
        "technology-service",
        "technology-process",
        "technology-function",
        "technology-event",
        "equipment",
        "facility",
        "communication-network",
        "distribution-network",
        "artifact",
        "material",
        # Implementation and Migration
        "work-package",
        "deliverable",
        "plateau",
    }
)

ARCHIMATE_RELATIONSHIPS: frozenset[str] = frozenset(
    {
        "aggregation",
        "composition",
        "assignment",
        "realization",
        "serving",
        "access",
        "influence",
        "association",
        "association-directed",
        "triggering",
        "flow",
        "specialization",
    }
)


class ArchimateMappingError(ValueError):
    """An ArchiMate mapping value that is not in the vocabulary."""


def validate_element(value: object, *, where: str = "archimate_element") -> str | None:
    """``value`` when it is ``None`` (no mapping) or a known element id.

    Raises :class:`ArchimateMappingError` naming ``where`` otherwise."""
    if value is None:
        return None
    if isinstance(value, str) and value in ARCHIMATE_ELEMENTS:
        return value
    raise ArchimateMappingError(f"{where}: unknown ArchiMate element {value!r}")


def validate_relationship(value: object) -> str | None:
    """``value`` when it is ``None`` (no mapping) or a known relationship id."""
    if value is None:
        return None
    if isinstance(value, str) and value in ARCHIMATE_RELATIONSHIPS:
        return value
    raise ArchimateMappingError(f"archimate_relationship: unknown ArchiMate relationship {value!r}")


def _same(a: object, b: object) -> bool:
    """The same stored value: equal, with a boolean never equal to a number
    (``True`` is not ``1``), while ``1`` and ``1.0`` — one number after a JSON
    round trip — are."""
    return isinstance(a, bool) == isinstance(b, bool) and a == b


def validate_subtypes(subtypes: object, stored: object = None) -> None:
    """Check the ``archimate_element`` of every subtype object that carries one.

    An absent key inherits the type's element; an explicit ``None`` is the same
    as absent. Anything else must be a known element id, or
    :class:`ArchimateMappingError` is raised — that is all this rejects. A
    subtype that re-sends exactly a ``(key, archimate_element)`` pair ``stored``
    holds is exempt, whatever its key (pairs are compared with ``==``, a
    boolean never matching a number, never hashed, and every stored entry
    counts), so a value that arrived another way (a workspace bundle) cannot
    block an unrelated edit. Subtype keys
    themselves are not validated here, nor anywhere else, as on main."""
    if not isinstance(subtypes, list):
        return
    current = [
        (st.get("key"), st.get("archimate_element"))
        for st in (stored if isinstance(stored, list) else [])
        if isinstance(st, dict) and "archimate_element" in st
    ]
    for st in subtypes:
        if not (isinstance(st, dict) and "archimate_element" in st):
            continue
        value = st["archimate_element"]
        key = st.get("key")
        if any(_same(key, k) and _same(value, v) for k, v in current):
            continue
        validate_element(value, where=f"subtype {key!r} archimate_element")
