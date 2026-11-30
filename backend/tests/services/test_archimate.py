"""Unit tests for the ArchiMate vocabulary and validators (no database)."""

from __future__ import annotations

import re

import pytest

from app.services import archimate
from app.services.archimate import (
    ARCHIMATE_ELEMENTS,
    ARCHIMATE_RELATIONSHIPS,
    ArchimateMappingError,
    validate_element,
    validate_relationship,
    validate_subtypes,
)


def test_the_vocabularies_are_the_archimate_4_library():
    assert len(ARCHIMATE_ELEMENTS) == 58
    assert ARCHIMATE_RELATIONSHIPS == {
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
    for element in ("application-component", "business-actor", "work-package", "role", "path"):
        assert element in ARCHIMATE_ELEMENTS
    # ArchiMate 3.2-only entries of the same DrawIO release are not accepted.
    for legacy in ("business-interaction", "contract", "gap", "representation", "interface"):
        assert legacy not in ARCHIMATE_ELEMENTS
    # Built with ``addEntry`` in the palette, not ``createEdgeTemplateEntry``.
    assert "influence" in ARCHIMATE_RELATIONSHIPS
    assert validate_relationship("influence") == "influence"


def test_every_id_is_kebab_case():
    for value in ARCHIMATE_ELEMENTS | ARCHIMATE_RELATIONSHIPS:
        assert re.fullmatch(r"[a-z]+(-[a-z]+)*", value), value
        assert len(value) <= 30


def test_the_docstring_names_the_version_and_the_source():
    assert "ArchiMate 4" in archimate.__doc__
    assert "Sidebar-ArchiMate4.js" in archimate.__doc__


def test_validate_element():
    assert validate_element("node") == "node"
    assert validate_element(None) is None
    for bad in ("Node", "nodes", "", 3, ["node"], "influence"):
        with pytest.raises(ArchimateMappingError) as exc:
            validate_element(bad)
        assert "archimate_element" in str(exc.value)
    with pytest.raises(ArchimateMappingError, match="^here: unknown ArchiMate element 'x'$"):
        validate_element("x", where="here")


def test_validate_relationship():
    assert validate_relationship("serving") == "serving"
    assert validate_relationship(None) is None
    for bad in ("Serving", "node", "influences", "association-multiplicity", "", 1, True):
        with pytest.raises(
            ArchimateMappingError, match="archimate_relationship: unknown ArchiMate relationship"
        ):
            validate_relationship(bad)


def test_validate_subtypes_checks_only_subtypes_that_carry_the_key():
    validate_subtypes(
        [
            {"key": "a", "archimate_element": "device"},
            {"key": "b"},
            {"key": "c", "archimate_element": None},
            "junk",
        ]
    )
    validate_subtypes(None)
    validate_subtypes({"not": "a list"})
    with pytest.raises(ArchimateMappingError, match="subtype 'b' archimate_element"):
        validate_subtypes(
            [{"key": "a", "archimate_element": "device"}, {"key": "b", "archimate_element": "x"}]
        )


def test_validate_subtypes_refuses_a_mapped_subtype_whose_key_is_not_a_string():
    for key in (["x"], {"a": 1}, 7):
        with pytest.raises(ArchimateMappingError, match="subtype key"):
            validate_subtypes([{"key": key, "archimate_element": "goal"}])
    # An unhashable key already stored never breaks the lookup either.
    stored = [{"key": ["x"], "archimate_element": "goal"}, {"key": "a", "archimate_element": "old"}]
    validate_subtypes([{"key": "a", "archimate_element": "old"}], stored)
    # A subtype without a mapping is not this check's business.
    validate_subtypes([{"key": ["x"]}])


def test_validate_subtypes_lets_an_unchanged_stored_entry_with_an_odd_key_through():
    # Arrived another way (a workspace bundle): re-sending it unchanged is fine.
    for key in (["x"], 7):
        stored = [{"key": key, "archimate_element": "goal"}]
        validate_subtypes([{"key": key, "archimate_element": "goal"}], stored)
        with pytest.raises(ArchimateMappingError, match="subtype key"):
            validate_subtypes([{"key": key, "archimate_element": "node"}], stored)


def test_validate_subtypes_accepts_a_stored_value_resent_unchanged():
    stored = [{"key": "a", "archimate_element": "old"}, {"key": "b"}]
    validate_subtypes([{"key": "a", "archimate_element": "old"}], stored)
    # A changed value, the same value on another key, or a new key is checked.
    with pytest.raises(ArchimateMappingError):
        validate_subtypes([{"key": "a", "archimate_element": "older"}], stored)
    with pytest.raises(ArchimateMappingError):
        validate_subtypes([{"key": "b", "archimate_element": "old"}], stored)
    with pytest.raises(ArchimateMappingError):
        validate_subtypes([{"key": "z", "archimate_element": "old"}], stored)
    with pytest.raises(ArchimateMappingError):
        validate_subtypes([{"key": "a", "archimate_element": "old"}], "junk")
