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


def test_validate_element_names_archimate_element_when_no_where_is_given():
    with pytest.raises(ArchimateMappingError) as exc:
        validate_element("no-such-element")
    assert str(exc.value) == "archimate_element: unknown ArchiMate element 'no-such-element'"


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


def test_validate_subtypes_checks_a_subtype_after_ones_without_the_key():
    with pytest.raises(ArchimateMappingError, match="subtype 'b' archimate_element"):
        validate_subtypes(
            [{"key": "a"}, "not-an-object", {"key": "b", "archimate_element": "bogus"}]
        )


def test_validate_subtypes_checks_a_new_subtype_after_an_exempt_stored_pair():
    stored = [{"key": "a", "archimate_element": "legacy-unknown"}]
    with pytest.raises(ArchimateMappingError, match="subtype 'b' archimate_element"):
        validate_subtypes(
            [
                {"key": "a", "archimate_element": "legacy-unknown"},
                {"key": "b", "archimate_element": "bogus"},
            ],
            stored,
        )


def test_validate_subtypes_ignores_stored_entries_that_are_not_objects_with_the_key():
    assert (
        validate_subtypes(
            [{"key": "a", "archimate_element": "application-component"}],
            stored=[["archimate_element"], "archimate_element", {"key": "a"}],
        )
        is None
    )


def test_validate_subtypes_never_trips_over_a_key_that_is_not_a_string():
    # Subtype keys are not validated (as on main); only the element is.
    for st in ({"key": ["x"]}, {"key": {"a": 1}}, {"key": 7}, {"key": None}, {}):
        validate_subtypes([{**st, "archimate_element": "goal"}])
        validate_subtypes(
            [{**st, "archimate_element": "goal"}], [{**st, "archimate_element": "goal"}]
        )
        with pytest.raises(ArchimateMappingError):
            validate_subtypes([{**st, "archimate_element": "widget"}])


def test_validate_subtypes_exempts_any_stored_pair_resent_unchanged():
    # Whatever the key (a workspace bundle may carry anything), an identical
    # stored (key, element) pair never blocks an unrelated edit.
    for st in ({"key": ["x"]}, {"key": {"a": 1}}, {"key": 7}, {"key": None}, {}):
        stored = [{**st, "archimate_element": "legacy-thing"}]
        validate_subtypes([{**st, "archimate_element": "legacy-thing"}], stored)
        with pytest.raises(ArchimateMappingError):
            validate_subtypes([{**st, "archimate_element": "other-thing"}], stored)
    # Exactly what is stored: same type and equal, so 1 is not True, 0 not False.
    for stored_key, sent_key in ((1, True), (True, 1), (0, False)):
        with pytest.raises(ArchimateMappingError):
            validate_subtypes(
                [{"key": sent_key, "archimate_element": "legacy"}],
                [{"key": stored_key, "archimate_element": "legacy"}],
            )
    for stored_el, sent_el in ((1, True), (0, False)):
        with pytest.raises(ArchimateMappingError):
            validate_subtypes(
                [{"key": "a", "archimate_element": sent_el}],
                [{"key": "a", "archimate_element": stored_el}],
            )
    validate_subtypes(
        [{"key": "a", "archimate_element": 1}], [{"key": "a", "archimate_element": 1}]
    )
    # A number that changed numeric type on a JSON round trip is still the same value.
    validate_subtypes(
        [{"key": 1, "archimate_element": 1}], [{"key": 1.0, "archimate_element": 1.0}]
    )
    # A duplicated stored key: every stored pair counts, not only the last.
    stored = [
        {"key": "a", "archimate_element": "first-old"},
        {"key": "a", "archimate_element": "second-old"},
    ]
    validate_subtypes(
        [
            {"key": "a", "archimate_element": "first-old"},
            {"key": "a", "archimate_element": "second-old"},
        ],
        stored,
    )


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
