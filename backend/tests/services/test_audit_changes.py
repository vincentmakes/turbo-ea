"""``services/audit_changes`` — semantic change items for the Security log.

Pure functions, no database: every test hand-writes a before / after pair and
asserts the exact list of items, so a change to the wording, the order or the
matching rules fails here first.
"""

from __future__ import annotations

import copy
import datetime

import pytest

from app.services import audit_changes as ac
from app.services.audit_changes import (
    AUDIT_ITEM_KINDS,
    attributes_schema_items,
    cap_items,
    fields_schema_items,
    item,
    keyed_list_items,
    list_items,
    permission_items,
    portal_card_config_items,
    portal_filter_items,
    role_permissions_items,
    section_config_items,
    translations_items,
)


def _field(key, label=None, type_="text", **extra):
    return {"key": key, "label": label or key.title(), "type": type_, **extra}


def _section(name, *fields, **extra):
    return {"section": name, "fields": list(fields), **extra}


# ── vocabulary ────────────────────────────────────────────────────────────


def test_the_kinds_are_the_vocabulary():
    assert AUDIT_ITEM_KINDS == {
        "section.added",
        "section.removed",
        "section.renamed",
        "section.moved",
        "section.changed",
        "field.added",
        "field.removed",
        "field.moved",
        "field.renamed",
        "field.changed",
        "option.added",
        "option.removed",
        "option.renamed",
        "option.changed",
        "attribute.added",
        "attribute.removed",
        "attribute.renamed",
        "attribute.changed",
        "subtype.added",
        "subtype.removed",
        "subtype.renamed",
        "subtype.changed",
        "hierarchy_label.added",
        "hierarchy_label.removed",
        "hierarchy_label.renamed",
        "hierarchy_label.changed",
        "stakeholder_role.added",
        "stakeholder_role.removed",
        "stakeholder_role.renamed",
        "stakeholder_role.changed",
        "layout.reordered",
        "quality_weight.changed",
        "builtin_required.changed",
        "translation.changed",
        "permission.granted",
        "permission.revoked",
        "permission.wildcard",
        "type_permission.changed",
        "portal_filter.changed",
        "portal_toggle.changed",
        "portal_option.changed",
        "dashboard_widget.added",
        "dashboard_widget.removed",
        "locale.enabled",
        "locale.disabled",
        "image.replaced",
        "image.removed",
        "user.changed",
        "user.deleted",
        "more",
    }


def test_item_rejects_an_unknown_kind():
    with pytest.raises(ValueError, match="'field.exploded'"):
        item("field.exploded", field="x")


def test_item_drops_none_except_old_and_new():
    assert item(
        "field.changed", section=None, field="Cost", property="weight", old=None, new=2
    ) == {
        "kind": "field.changed",
        "field": "Cost",
        "property": "weight",
        "old": None,
        "new": 2,
    }
    assert item("more", count=0) == {"kind": "more", "count": 0}
    assert item("permission.wildcard", granted=False) == {
        "kind": "permission.wildcard",
        "granted": False,
    }


# ── keyed lists ───────────────────────────────────────────────────────────


def test_keyed_list_no_change_is_empty():
    subtypes = [{"key": "a", "label": "A", "hidden_fields": ["x"]}]
    assert keyed_list_items(subtypes, copy.deepcopy(subtypes), noun="subtype") == []


def test_keyed_list_malformed_input_reads_as_empty():
    assert keyed_list_items(None, "nope", noun="subtype") == []
    assert keyed_list_items(
        None, [{"key": "a", "label": "A"}, "junk", {"label": "no key"}], noun="subtype"
    ) == [{"kind": "subtype.added", "label": "A"}]


def test_keyed_list_subtypes_with_hidden_fields():
    old = [
        {"key": "app", "label": "Application", "hidden_fields": ["cost"]},
        {"key": "svc", "label": "Service"},
        {"key": "gone", "label": "Gone"},
    ]
    new = [
        {"key": "new", "label": "", "hidden_fields": []},
        {"key": "app", "label": "Business App", "hidden_fields": ["cost", "risk"]},
        {"key": "svc", "label": "Service", "hidden_fields": None},
        {"key": "app", "label": "Duplicate ignored"},
    ]
    assert keyed_list_items(old, new, noun="subtype", props=("hidden_fields",)) == [
        {"kind": "subtype.added", "label": "new"},
        {"kind": "subtype.removed", "label": "Gone"},
        {"kind": "subtype.renamed", "old": "Application", "new": "Business App"},
        {
            "kind": "subtype.changed",
            "label": "Business App",
            "property": "hidden_fields",
            "old": ["cost"],
            "new": ["cost", "risk"],
        },
    ]


def test_keyed_list_prop_not_listed_is_ignored_and_nested_is_compacted():
    old = [{"key": "a", "label": "A", "color": "#111111", "meta": {"b": 1, "a": 2}}]
    new = [{"key": "a", "label": "A", "color": "#222222", "meta": {"a": 3}}]
    assert keyed_list_items(old, new, noun="hierarchy_label") == []
    assert keyed_list_items(old, new, noun="hierarchy_label", props=("color", "meta")) == [
        {
            "kind": "hierarchy_label.changed",
            "label": "A",
            "property": "color",
            "old": "#111111",
            "new": "#222222",
        },
        {
            "kind": "hierarchy_label.changed",
            "label": "A",
            "property": "meta",
            "old": '{"a":2,"b":1}',
            "new": '{"a":3}',
        },
    ]


def test_keyed_list_tuple_value_is_reported_as_a_list():
    old = [{"key": "a", "label": "A", "hidden_fields": ("x",)}]
    new = [{"key": "a", "label": "A", "hidden_fields": ("x", "y")}]
    result = keyed_list_items(old, new, noun="subtype", props=("hidden_fields",))
    assert result[0]["old"] == ["x"] and isinstance(result[0]["old"], list)
    assert result[0]["new"] == ["x", "y"] and isinstance(result[0]["new"], list)


def test_keyed_list_custom_key_and_label_and_translations():
    old = [{"id": 1, "name": "Owner", "translations": {"de": "Besitzer"}}]
    new = [{"id": 1, "name": "Owner", "translations": {"de": "Eigentümer", "fr": "Propriétaire"}}]
    assert keyed_list_items(old, new, noun="stakeholder_role", key="id", label="name") == [
        {
            "kind": "translation.changed",
            "property": "stakeholder_role:Owner",
            "locale": "de",
            "old": "Besitzer",
            "new": "Eigentümer",
        },
        {
            "kind": "translation.changed",
            "property": "stakeholder_role:Owner",
            "locale": "fr",
            "old": None,
            "new": "Propriétaire",
        },
    ]


def test_keyed_list_rejects_an_unknown_noun():
    with pytest.raises(ValueError):
        keyed_list_items([], [{"key": "a"}], noun="widget")


# ── fields_schema ─────────────────────────────────────────────────────────


BASE = [
    _section("__description", _field("alias", "Alias")),
    _section(
        "Finance",
        _field("cost", "Cost", "cost", weight=1),
        _field(
            "tier",
            "Tier",
            "single_select",
            options=[
                {"key": "gold", "label": "Gold", "color": "#ffd700"},
                {"key": "old", "label": "Old"},
            ],
        ),
    ),
    _section("Ops", _field("sla", "SLA"), _field("owner", "Owner")),
]


def test_fields_schema_no_change_is_empty():
    assert fields_schema_items(BASE, copy.deepcopy(BASE)) == []
    assert fields_schema_items(None, None) == []
    assert fields_schema_items({"not": "a list"}, 42) == []


def test_fields_schema_add_field_to_existing_section():
    new = copy.deepcopy(BASE)
    new[1]["fields"].append(_field("capex", "CapEx", "number"))
    assert fields_schema_items(BASE, new) == [
        {"kind": "field.added", "section": "Finance", "field": "CapEx", "type": "number"}
    ]


def test_fields_schema_remove_field_and_description_section():
    new = copy.deepcopy(BASE)
    new[0]["fields"] = []
    assert fields_schema_items(BASE, new) == [
        {"kind": "field.removed", "section": "__description", "field": "Alias"}
    ]


def test_fields_schema_move_field_between_sections():
    new = copy.deepcopy(BASE)
    sla = new[2]["fields"].pop(0)
    new[1]["fields"].append(sla)
    assert fields_schema_items(BASE, new) == [
        {"kind": "field.moved", "field": "SLA", "from_section": "Ops", "to_section": "Finance"}
    ]


def test_fields_schema_rename_field():
    new = copy.deepcopy(BASE)
    new[1]["fields"][0]["label"] = "Annual cost"
    assert fields_schema_items(BASE, new) == [
        {"kind": "field.renamed", "section": "Finance", "old": "Cost", "new": "Annual cost"}
    ]


def test_fields_schema_change_type_required_weight():
    new = copy.deepcopy(BASE)
    cost = new[1]["fields"][0]
    cost["type"] = "number"
    cost["required"] = True
    cost["weight"] = 3
    assert fields_schema_items(BASE, new) == [
        {
            "kind": "field.changed",
            "section": "Finance",
            "field": "Cost",
            "property": "type",
            "old": "cost",
            "new": "number",
        },
        {
            "kind": "field.changed",
            "section": "Finance",
            "field": "Cost",
            "property": "required",
            "old": False,
            "new": True,
        },
        {
            "kind": "field.changed",
            "section": "Finance",
            "field": "Cost",
            "property": "weight",
            "old": 1,
            "new": 3,
        },
    ]


def test_fields_schema_explicit_false_flag_is_not_a_change():
    new = copy.deepcopy(BASE)
    new[1]["fields"][0].update(required=False, readonly=False, hidden=False)
    assert fields_schema_items(BASE, new) == []


def test_fields_schema_every_other_field_property():
    old = [_section("S", _field("f", "F", group="g1", column=0, help="h", badge="b"))]
    new = [
        _section(
            "S",
            _field(
                "f",
                "F",
                group="g2",
                column=1,
                help="h2",
                badge=None,
                readonly=True,
                hidden=True,
                config={"min": 1, "max": 5},
            ),
        )
    ]
    changed = [(i["property"], i["old"], i["new"]) for i in fields_schema_items(old, new)]
    assert changed == [
        ("readonly", False, True),
        ("group", "g1", "g2"),
        ("column", 0, 1),
        ("help", "h", "h2"),
        ("badge", "b", None),
        ("config", None, '{"max":5,"min":1}'),
        ("hidden", False, True),
    ]


def test_fields_schema_config_compared_as_json():
    old = [_section("S", _field("f", config={"a": 1, "b": [1, 2]}))]
    same = [_section("S", _field("f", config={"b": [1, 2], "a": 1}))]
    changed = [_section("S", _field("f", config={"a": 2}))]
    assert fields_schema_items(old, same) == []
    assert fields_schema_items(old, changed) == [
        {
            "kind": "field.changed",
            "section": "S",
            "field": "F",
            "property": "config",
            "old": '{"a":1,"b":[1,2]}',
            "new": '{"a":2}',
        }
    ]


def test_fields_schema_option_add_remove_rename_recolour_hide():
    new = copy.deepcopy(BASE)
    tier = new[1]["fields"][1]
    tier["options"] = [
        {"key": "gold", "label": "Golden", "color": "#ffaa00", "hidden": True},
        {"key": "new", "label": "New"},
    ]
    assert fields_schema_items(BASE, new) == [
        {"kind": "option.added", "field": "Tier", "option": "New"},
        {"kind": "option.removed", "field": "Tier", "option": "Old"},
        {"kind": "option.renamed", "field": "Tier", "old": "Gold", "new": "Golden"},
        {
            "kind": "option.changed",
            "field": "Tier",
            "option": "Golden",
            "property": "color",
            "old": "#ffd700",
            "new": "#ffaa00",
        },
        {
            "kind": "option.changed",
            "field": "Tier",
            "option": "Golden",
            "property": "hidden",
            "old": False,
            "new": True,
        },
    ]


def test_fields_schema_section_add_and_remove():
    new = copy.deepcopy(BASE)
    new.pop(2)
    new.append(_section("Risk", _field("risk", "Risk")))
    items = fields_schema_items(BASE, new)
    assert items == [
        {"kind": "section.added", "section": "Risk"},
        {"kind": "section.removed", "section": "Ops"},
        {"kind": "field.added", "section": "Risk", "field": "Risk", "type": "text"},
        {"kind": "field.removed", "section": "Ops", "field": "SLA"},
        {"kind": "field.removed", "section": "Ops", "field": "Owner"},
    ]


def test_fields_schema_section_rename_at_half_shared_keys():
    # Two of four field keys survive: 50 % of the larger section is a rename.
    old = [_section("Ops", _field("a"), _field("b"))]
    new = [_section("Operations", _field("a"), _field("b"), _field("c"), _field("d"))]
    assert fields_schema_items(old, new) == [
        {"kind": "section.renamed", "old": "Ops", "new": "Operations"},
        {"kind": "field.added", "section": "Operations", "field": "C", "type": "text"},
        {"kind": "field.added", "section": "Operations", "field": "D", "type": "text"},
    ]


def test_fields_schema_section_below_half_shared_keys_is_remove_and_add():
    old = [_section("Ops", _field("a"), _field("b"), _field("c"))]
    new = [_section("Operations", _field("a"), _field("x"), _field("y"))]
    assert fields_schema_items(old, new) == [
        {"kind": "section.added", "section": "Operations"},
        {"kind": "section.removed", "section": "Ops"},
        {"kind": "field.added", "section": "Operations", "field": "X", "type": "text"},
        {"kind": "field.added", "section": "Operations", "field": "Y", "type": "text"},
        {"kind": "field.removed", "section": "Ops", "field": "B"},
        {"kind": "field.removed", "section": "Ops", "field": "C"},
        {"kind": "field.moved", "field": "A", "from_section": "Ops", "to_section": "Operations"},
    ]


def test_fields_schema_rename_picks_the_best_candidate_and_skips_empty_sections():
    old = [_section("Ops", _field("a"), _field("b")), _section("Empty")]
    new = [
        _section("Half", _field("a"), _field("x")),
        _section("Full", _field("a"), _field("b")),
        _section("Blank"),
    ]
    items = fields_schema_items(old, new)
    assert items[:4] == [
        {"kind": "section.added", "section": "Half"},
        {"kind": "section.added", "section": "Blank"},
        {"kind": "section.removed", "section": "Empty"},
        {"kind": "section.renamed", "old": "Ops", "new": "Full"},
    ]


def test_fields_schema_rename_share_is_over_the_larger_section():
    # One shared key: half of the smaller section, a quarter of the larger.
    old = [_section("Ops", _field("a"), _field("b"))]
    new = [_section("Operations", _field("a"), _field("c"), _field("d"), _field("e"))]
    assert fields_schema_items(old, new)[:2] == [
        {"kind": "section.added", "section": "Operations"},
        {"kind": "section.removed", "section": "Ops"},
    ]


def test_fields_schema_rename_tie_goes_to_the_first_candidate():
    old = [_section("Ops", _field("a"), _field("b"))]
    new = [
        _section("First", _field("a"), _field("x")),
        _section("Second", _field("b"), _field("y")),
    ]
    assert fields_schema_items(old, new)[:2] == [
        {"kind": "section.added", "section": "Second"},
        {"kind": "section.renamed", "old": "Ops", "new": "First"},
    ]


def test_fields_schema_rename_never_reuses_a_paired_section():
    old = [_section("A", _field("a")), _section("B", _field("a"))]
    new = [_section("C", _field("a"))]
    items = fields_schema_items(old, new)
    assert items[:2] == [
        {"kind": "section.removed", "section": "B"},
        {"kind": "section.renamed", "old": "A", "new": "C"},
    ]


def test_fields_schema_section_reorder():
    new = [copy.deepcopy(BASE[2]), copy.deepcopy(BASE[0]), copy.deepcopy(BASE[1])]
    assert fields_schema_items(BASE, new) == [
        {"kind": "section.moved", "section": "__description", "from": 1, "to": 2},
        {"kind": "section.moved", "section": "Finance", "from": 2, "to": 3},
        {"kind": "section.moved", "section": "Ops", "from": 3, "to": 1},
    ]


def test_fields_schema_adding_a_section_first_moves_nothing():
    new = [_section("New"), *copy.deepcopy(BASE)]
    assert fields_schema_items(BASE, new) == [{"kind": "section.added", "section": "New"}]


def test_fields_schema_section_properties():
    old = [_section("S", _field("f"), columns=1, groups=["g"], defaultExpanded=True)]
    new = [
        _section("S", _field("f"), columns=2, groups=["g", "h"], defaultExpanded=False, hidden=True)
    ]
    assert fields_schema_items(old, new) == [
        {"kind": "section.changed", "section": "S", "property": p, "old": a, "new": b}
        for p, a, b in (
            ("columns", 1, 2),
            ("groups", ["g"], ["g", "h"]),
            ("defaultExpanded", True, False),
            ("hidden", False, True),
        )
    ]


def test_fields_schema_translations_on_section_field_and_option():
    old = [
        _section(
            "S",
            _field(
                "f",
                "F",
                "single_select",
                translations={"de": "Feld"},
                helpTranslations={"de": "Hilfe"},
                options=[{"key": "o", "label": "O", "translations": {"de": "A"}}],
            ),
            translations={"de": "Abschnitt"},
            groupTranslations={"g": {"de": "Gruppe"}},
        )
    ]
    new = [
        _section(
            "S",
            _field(
                "f",
                "F",
                "single_select",
                translations={"de": "Feld 2"},
                badgeTranslations={"fr": "Badge"},
                options=[{"key": "o", "label": "O", "translations": {}}],
            ),
            translations={"de": "Abschnitt", "fr": "Section"},
            groupTranslations={"h": {"fr": "Groupe"}},
        )
    ]
    assert fields_schema_items(old, new) == [
        {
            "kind": "translation.changed",
            "property": "option:O",
            "locale": "de",
            "old": "A",
            "new": None,
        },
        {
            "kind": "translation.changed",
            "property": "section:S",
            "locale": "fr",
            "old": None,
            "new": "Section",
        },
        {
            "kind": "translation.changed",
            "property": "group:g",
            "locale": "de",
            "old": "Gruppe",
            "new": None,
        },
        {
            "kind": "translation.changed",
            "property": "group:h",
            "locale": "fr",
            "old": None,
            "new": "Groupe",
        },
        {
            "kind": "translation.changed",
            "property": "field:F",
            "locale": "de",
            "old": "Feld",
            "new": "Feld 2",
        },
        {
            "kind": "translation.changed",
            "property": "field_help:F",
            "locale": "de",
            "old": "Hilfe",
            "new": None,
        },
        {
            "kind": "translation.changed",
            "property": "field_badge:F",
            "locale": "fr",
            "old": None,
            "new": "Badge",
        },
    ]


def test_fields_schema_field_in_renamed_section_is_not_moved():
    old = [_section("Ops", _field("a"), _field("b"))]
    new = [_section("Operations", _field("a", "A2"), _field("b"))]
    assert fields_schema_items(old, new) == [
        {"kind": "section.renamed", "old": "Ops", "new": "Operations"},
        {"kind": "field.renamed", "section": "Operations", "old": "A", "new": "A2"},
    ]


def test_fields_schema_a_field_key_in_two_sections_counts_once():
    old = [_section("S", _field("a")), _section("T", _field("a", "Dup"))]
    assert fields_schema_items(old, copy.deepcopy(old)) == []


# ── attributes_schema ─────────────────────────────────────────────────────


def test_attributes_schema_items():
    old = [
        _field(
            "usageType",
            "Usage",
            "single_select",
            options=[{"key": "owner", "label": "Owner"}],
            translations={"de": "Nutzung"},
        ),
        _field("note", "Note"),
    ]
    new = [
        _field("flow", "Flow", "single_select"),
        _field(
            "usageType",
            "Usage type",
            "single_select",
            required=True,
            options=[{"key": "owner", "label": "Owner"}, {"key": "user", "label": "User"}],
            translations={"de": "Nutzungsart"},
        ),
    ]
    assert attributes_schema_items(old, new) == [
        {"kind": "attribute.added", "attribute": "Flow", "type": "single_select"},
        {"kind": "attribute.removed", "attribute": "Note"},
        {"kind": "attribute.renamed", "old": "Usage", "new": "Usage type"},
        {
            "kind": "attribute.changed",
            "attribute": "Usage type",
            "property": "required",
            "old": False,
            "new": True,
        },
        {"kind": "option.added", "field": "Usage type", "option": "User"},
        {
            "kind": "translation.changed",
            "property": "field:Usage type",
            "locale": "de",
            "old": "Nutzung",
            "new": "Nutzungsart",
        },
    ]
    assert attributes_schema_items(old, copy.deepcopy(old)) == []
    assert attributes_schema_items("x", None) == []


# ── section_config ────────────────────────────────────────────────────────


# What ``custom:N`` indexes: the custom sections only — ``__description`` is
# not one of them (it renders inside Description).
NAMES = ["Finance", "Ops"]


def test_section_config_no_change_is_empty():
    cfg = {"__order": ["description", "custom:0"], "custom:0": {"hidden": True}}
    assert section_config_items(cfg, copy.deepcopy(cfg), NAMES) == []
    assert section_config_items(None, "x", None) == []


def test_section_config_order_resolves_custom_sections():
    old = {"__order": ["description", "custom:0", "custom:1", "relations"]}
    new = {
        "__order": ["custom:1", "description", "custom:0", "relations", "custom:2", "custom:x", 7]
    }
    assert section_config_items(old, new, NAMES) == [
        {
            "kind": "layout.reordered",
            "old": ["description", "Finance", "Ops", "relations"],
            "new": ["Ops", "description", "Finance", "relations", "custom:2", "custom:x", 7],
        }
    ]


def test_section_config_order_appearing_for_the_first_time():
    assert section_config_items({}, {"__order": ["custom:0", "lifecycle"]}, NAMES) == [
        {"kind": "layout.reordered", "old": None, "new": ["Finance", "lifecycle"]}
    ]


def test_section_config_section_flags_and_quality_weights():
    old = {
        "custom:1": {"hidden": False, "defaultExpanded": True},
        "lifecycle": {"hidden": True},
        "__dataQuality": {"lifecycle": 1, "description": 1},
    }
    new = {
        "custom:1": {"hidden": True, "defaultExpanded": True},
        "lifecycle": {},
        "tags": {"defaultExpanded": False},
        "__dataQuality": {"lifecycle": 0, "description": 1, "tags": 2},
    }
    assert section_config_items(old, new, NAMES) == [
        {
            "kind": "section.changed",
            "section": "Ops",
            "property": "hidden",
            "old": False,
            "new": True,
        },
        {
            "kind": "section.changed",
            "section": "lifecycle",
            "property": "hidden",
            "old": True,
            "new": False,
        },
        {
            "kind": "section.changed",
            "section": "tags",
            "property": "defaultExpanded",
            "old": True,
            "new": False,
        },
        {"kind": "quality_weight.changed", "component": "lifecycle", "old": 1, "new": 0},
        {"kind": "quality_weight.changed", "component": "tags", "old": None, "new": 2},
    ]


def test_section_config_required_builtins_one_item_per_attribute_that_changed():
    # Reported in canonical order, whatever order the lists were saved in;
    # ``attribute`` is the key (a system enumeration the drawer labels).
    old = {"__required": ["subtype", "description"]}
    new = {"__required": ["lifecycle", "description", "stakeholders"]}
    assert section_config_items(old, new, NAMES) == [
        {"kind": "builtin_required.changed", "attribute": "lifecycle", "old": False, "new": True},
        {
            "kind": "builtin_required.changed",
            "attribute": "stakeholders",
            "old": False,
            "new": True,
        },
        {"kind": "builtin_required.changed", "attribute": "subtype", "old": True, "new": False},
    ]


def test_section_config_required_builtins_absent_and_empty_are_the_same():
    assert section_config_items({}, {"__required": []}, NAMES) == []
    assert section_config_items({"__required": ["subtype"]}, {}, NAMES) == [
        {"kind": "builtin_required.changed", "attribute": "subtype", "old": True, "new": False}
    ]


def test_section_config_required_builtins_is_never_a_section():
    # A malformed value (a dict carrying ``hidden``) is read as no requirement
    # by the scorer, and is not reported as a section called ``__required``.
    old = {"__required": {"hidden": True, "defaultExpanded": False}}
    assert section_config_items(old, {}, NAMES) == []
    # Unknown entries and non-strings are ignored, as the scorer ignores them.
    assert (
        section_config_items({"__required": ["owner", 3]}, {"__required": "subtype"}, NAMES) == []
    )


def test_section_config_absent_default_expanded_reads_as_expanded():
    # The first Card Layout save writes defaultExpanded / hidden explicitly for
    # every section; writing the rendered defaults is no change.
    old = {"custom:0": {}, "lifecycle": {}, "relations": {}}
    new = {
        "custom:0": {"defaultExpanded": True, "hidden": False},
        "lifecycle": {"defaultExpanded": True, "hidden": False},
        "relations": {"defaultExpanded": False, "hidden": False},
    }
    assert section_config_items(old, new, NAMES) == []


def test_section_config_absent_default_expanded_to_false_is_one_item():
    assert section_config_items({}, {"custom:0": {"defaultExpanded": False}}, NAMES) == [
        {
            "kind": "section.changed",
            "section": "Finance",
            "property": "defaultExpanded",
            "old": True,
            "new": False,
        }
    ]


def test_section_config_explicit_true_to_false_is_one_item():
    old = {"lifecycle": {"defaultExpanded": True}}
    new = {"lifecycle": {"defaultExpanded": False}}
    assert section_config_items(old, new, NAMES) == [
        {
            "kind": "section.changed",
            "section": "lifecycle",
            "property": "defaultExpanded",
            "old": True,
            "new": False,
        }
    ]


def test_section_config_relations_starts_collapsed():
    # Relations is the one section whose rendered default is collapsed.
    assert section_config_items({}, {"relations": {"defaultExpanded": True}}, NAMES) == [
        {
            "kind": "section.changed",
            "section": "relations",
            "property": "defaultExpanded",
            "old": False,
            "new": True,
        }
    ]


def test_fields_schema_hide_in_filters_alone_is_one_section_change():
    # The Card Layout editor's "Hidden from filters" switch writes only this
    # flag on the section dict; a save changing nothing else is still logged.
    old = [_section("S", _field("f"))]
    hidden = [_section("S", _field("f"), hideInFilters=True)]
    assert fields_schema_items(old, hidden) == [
        {
            "kind": "section.changed",
            "section": "S",
            "property": "hideInFilters",
            "old": False,
            "new": True,
        }
    ]
    # Switched back on (the editor removes the key): the reverse item.
    assert fields_schema_items(hidden, old) == [
        {
            "kind": "section.changed",
            "section": "S",
            "property": "hideInFilters",
            "old": True,
            "new": False,
        }
    ]


def test_fields_schema_hide_in_filters_absent_equals_false():
    old = [_section("S", _field("f"))]
    explicit = [_section("S", _field("f"), hideInFilters=False)]
    assert fields_schema_items(old, explicit) == []
    assert fields_schema_items(explicit, old) == []


def test_fields_schema_section_defaults_are_no_change():
    old = [_section("S", _field("f"))]
    new = [_section("S", _field("f"), defaultExpanded=True, hidden=False)]
    assert fields_schema_items(old, new) == []
    collapsed = [_section("S", _field("f"), defaultExpanded=False)]
    assert fields_schema_items(old, collapsed) == [
        {
            "kind": "section.changed",
            "section": "S",
            "property": "defaultExpanded",
            "old": True,
            "new": False,
        }
    ]


# ── translations ──────────────────────────────────────────────────────────


def test_translations_items():
    old = {"label": {"de": "Anwendung", "fr": "Application"}, "description": {"de": "x"}}
    new = {"label": {"de": "Applikation", "fr": "Application"}, "reverse_label": {"it": "y"}}
    assert translations_items(old, new) == [
        {
            "kind": "translation.changed",
            "property": "label",
            "locale": "de",
            "old": "Anwendung",
            "new": "Applikation",
        },
        {
            "kind": "translation.changed",
            "property": "description",
            "locale": "de",
            "old": "x",
            "new": None,
        },
        {
            "kind": "translation.changed",
            "property": "reverse_label",
            "locale": "it",
            "old": None,
            "new": "y",
        },
    ]
    assert translations_items(old, copy.deepcopy(old)) == []
    assert translations_items(None, []) == []


# ── permissions ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("old", "new", "states"),
    [
        ({"inventory.view": True}, {"inventory.view": False}, ("allow", "deny")),
        ({"inventory.view": False}, {"inventory.view": True}, ("deny", "allow")),
        ({"inventory.view": True}, {}, ("allow", "inherit")),
        ({}, {"inventory.view": True}, ("inherit", "allow")),
        ({"inventory.view": False}, {}, ("deny", "inherit")),
        ({}, {"inventory.view": False}, ("inherit", "deny")),
    ],
)
def test_role_permissions_every_transition(old, new, states):
    assert role_permissions_items({"viewer": old}, {"viewer": new}, {"viewer": "Viewer"}) == [
        {
            "kind": "type_permission.changed",
            "role": "Viewer",
            "permission": "inventory.view",
            "old": states[0],
            "new": states[1],
        }
    ]


def test_role_permissions_role_label_falls_back_to_key_and_no_op_is_empty():
    old = {"member": {"inventory.edit": True}}
    new = {"member": {"inventory.edit": True}, "custom": {"inventory.view": False}}
    assert role_permissions_items(old, new, {}) == [
        {
            "kind": "type_permission.changed",
            "role": "custom",
            "permission": "inventory.view",
            "old": "inherit",
            "new": "deny",
        }
    ]
    assert role_permissions_items(old, copy.deepcopy(old)) == []
    assert role_permissions_items(None, {"r": "junk"}, None) == []


def test_permission_items_grant_revoke_wildcard():
    old = {"inventory.view": True, "inventory.edit": True, "reports.view": False}
    new = {"inventory.view": True, "inventory.edit": False, "admin.users": True, "*": True}
    assert permission_items(old, new) == [
        {"kind": "permission.wildcard", "granted": True},
        {"kind": "permission.granted", "permission": "admin.users"},
        {"kind": "permission.revoked", "permission": "inventory.edit"},
    ]
    assert permission_items({"*": True}, {}) == [{"kind": "permission.wildcard", "granted": False}]
    assert permission_items(old, copy.deepcopy(old)) == []
    assert permission_items(None, None) == []


# ── portals ───────────────────────────────────────────────────────────────


def test_portal_filter_items():
    old = {"subtypes": ["app", "svc"], "tag_ids": ["t1"]}
    new = {"subtypes": ["svc", "app"], "tag_ids": ["t1", "t2", None]}
    assert portal_filter_items(
        old, new, subtype_labels={"app": "Application"}, tag_labels={"t1": "Gold", "t2": "Red"}
    ) == [
        {"kind": "portal_filter.changed", "filter": "tags", "old": ["Gold"], "new": ["Gold", "Red"]}
    ]
    assert portal_filter_items(
        None, {"subtypes": ["app", "svc"]}, subtype_labels={"app": "Application"}
    ) == [
        {
            "kind": "portal_filter.changed",
            "filter": "subtypes",
            "old": [],
            "new": ["Application", "svc"],
        }
    ]
    assert portal_filter_items(old, copy.deepcopy(old)) == []


def test_portal_filter_items_read_the_card_filter_set():
    legacy = {"subtypes": ["app"], "tag_ids": ["t1"]}
    moved = {"card_filters": {"subtypeFilters": ["app"], "tagFilterIds": ["t1"]}}
    assert portal_filter_items(legacy, moved) == [], "same picks in the new shape: no change"

    new = {
        "approval_statuses": ["APPROVED"],
        "card_filters": {
            "subtypeFilters": ["app"],
            "tagFilterIds": ["t1"],
            "relationFilters": {"Organization": ["o1", "__empty__"], "orgOwnsApp": ["o2"]},
            "attrFilters": {"crit": ["high", "zzz"]},
            "relSubtypeFilters": {"orgUsesApp::usage": ["daily"]},
            "includeDescendants": True,
        },
    }
    items = portal_filter_items(
        moved,
        new,
        card_labels={"o1": "Corp"},
        facet_labels={
            "Organization": "Organization",
            "orgOwnsApp": "owns",
            "crit": "Criticality",
            "orgUsesApp::usage": "uses · Usage",
        },
        option_labels={"crit:high": "High", "orgUsesApp::usage:daily": "Daily"},
    )
    assert items == [
        {
            "kind": "portal_filter.changed",
            "filter": "related_cards",
            "old": [],
            "new": ["Organization: —", "Organization: Corp", "owns: o2"],
        },
        {
            "kind": "portal_filter.changed",
            "filter": "card_fields",
            "old": [],
            "new": ["Criticality: High", "Criticality: zzz"],
        },
        {
            "kind": "portal_filter.changed",
            "filter": "relation_subtypes",
            "old": [],
            "new": ["uses · Usage: Daily"],
        },
        {"kind": "portal_filter.changed", "filter": "include_sub_cards", "old": False, "new": True},
        {
            "kind": "portal_filter.changed",
            "filter": "approval_statuses",
            "old": [],
            "new": ["APPROVED"],
        },
    ]
    # Unlabelled facets and options fall back to their keys.
    assert portal_filter_items(None, {"card_filters": {"attrFilters": {"k": ["v"]}}}) == [
        {"kind": "portal_filter.changed", "filter": "card_fields", "old": [], "new": ["k: v"]}
    ]
    assert portal_filter_items(new, {**new}) == []


def test_portal_filter_items_log_a_changed_field_condition():
    """A text / number / date condition reads ``Field: condition`` in symbols
    (``_condition_text``), labelled by the field, never by its key."""
    old = {
        "card_filters": {
            "attrConditions": {"code": {"contains": "ORG-12"}, "cost": {"min": 10}},
        }
    }
    new = {
        "card_filters": {
            "attrConditions": {
                "code": {"contains": "ORG-13"},
                "cost": {"min": 10},
                "n": {"min": 10, "max": 20},
                "m": {"max": 0},
                "due": {"from": "2026-01-01"},
                "odd": {"x": 1},
            },
        }
    }
    items = portal_filter_items(old, new, facet_labels={"code": "Code", "due": "Due"})
    assert items == [
        {
            "kind": "portal_filter.changed",
            "filter": "card_conditions",
            "old": ['Code: "ORG-12"', "cost: ≥ 10"],
            "new": [
                'Code: "ORG-13"',
                "cost: ≥ 10",
                "Due: ≥ 2026-01-01",
                "m: ≤ 0",
                "n: 10 – 20",
                'odd: {"x": 1}',
            ],
        }
    ]
    assert portal_filter_items(new, {**new}) == []
    assert portal_filter_items(None, {"card_filters": {"attrConditions": {"d": {"to": "x"}}}}) == [
        {"kind": "portal_filter.changed", "filter": "card_conditions", "old": [], "new": ["d: ≤ x"]}
    ]
    # A legacy preset has no conditions, so moving to card filters without
    # any is not a change.
    assert portal_filter_items({"subtypes": []}, {"card_filters": {}}) == []


def test_an_unknown_condition_reads_as_json_with_sorted_keys():
    """A condition of no known shape is shown as its JSON: keys sorted, so the
    same condition always reads the same, and a value JSON cannot encode is
    shown as its text rather than failing the log line."""
    assert ac._condition_text({"y": 1, "x": 2}) == '{"x": 2, "y": 1}'
    assert ac._condition_text({"at": datetime.date(2026, 1, 2)}) == '{"at": "2026-01-02"}'


def test_portal_filter_items_label_the_old_side_too():
    old = {
        "card_filters": {
            "tagFilterIds": ["t1", "t9"],
            "relationFilters": {"Organization": ["o1", "o9"]},
            "attrFilters": {"crit": ["high", "zzz"]},
        }
    }
    items = portal_filter_items(
        old,
        None,
        tag_labels={"t1": "Gold"},
        card_labels={"o1": "Corp"},
        facet_labels={"Organization": "Organisation", "crit": "Criticality"},
        option_labels={"crit:high": "High"},
    )
    assert items == [
        {"kind": "portal_filter.changed", "filter": "tags", "old": ["Gold", "t9"], "new": []},
        {
            "kind": "portal_filter.changed",
            "filter": "related_cards",
            "old": ["Organisation: Corp", "Organisation: o9"],
            "new": [],
        },
        {
            "kind": "portal_filter.changed",
            "filter": "card_fields",
            "old": ["Criticality: High", "Criticality: zzz"],
            "new": [],
        },
    ]


def test_portal_filter_items_log_the_tag_matching_change():
    legacy = {"tag_ids": ["t1", "t2"]}
    moved = {"card_filters": {"tagFilterIds": ["t2", "t1"]}}
    two_groups = {"t1": "g1", "t2": "g2"}
    item = {
        "kind": "portal_filter.changed",
        "filter": "tag_matching",
        "old": "any_tag",
        "new": "tag_per_group",
    }
    assert portal_filter_items(legacy, moved, tag_groups=two_groups) == [item]
    assert portal_filter_items(moved, legacy, tag_groups=two_groups) == [
        {**item, "old": "tag_per_group", "new": "any_tag"}
    ]
    # One group: any tag and one per group mean the same thing.
    assert portal_filter_items(legacy, moved, tag_groups={"t1": "g1", "t2": "g1"}) == []
    # Tags dropped altogether: there is nothing left to match either way.
    assert portal_filter_items(
        legacy, {"card_filters": {"subtypeFilters": ["a"]}}, tag_groups=two_groups
    ) == [
        {"kind": "portal_filter.changed", "filter": "subtypes", "old": [], "new": ["a"]},
        {"kind": "portal_filter.changed", "filter": "tags", "old": ["t1", "t2"], "new": []},
    ]
    # No tags at all: nothing to match differently.
    assert (
        portal_filter_items({"subtypes": ["a"]}, {"card_filters": {"subtypeFilters": ["a"]}}) == []
    )
    # Unknown groups count apart, the safe reading.
    assert portal_filter_items(legacy, moved) == [item]


def test_portal_card_config_items():
    old = {
        "toggles": {"description": {"card": True, "detail": True}, "cost": {"card": False}},
        "ppm": {"show_costs": True, "default_group_by": "Organization"},
        "show_logo": False,
    }
    new = {
        "toggles": {
            "description": {"card": False, "detail": True},
            "cost": {"card": False, "detail": True},
            "risk": {"card": True},
        },
        "ppm": {"show_costs": False, "default_group_by": "Organization"},
        "bpm": {"default_level": 3},
    }
    assert portal_card_config_items(old, new, item_labels={"cost": "Annual cost"}) == [
        {
            "kind": "portal_toggle.changed",
            "item": "description",
            "surface": "card",
            "old": True,
            "new": False,
        },
        {
            "kind": "portal_toggle.changed",
            "item": "Annual cost",
            "surface": "detail",
            "old": None,
            "new": True,
        },
        {
            "kind": "portal_toggle.changed",
            "item": "risk",
            "surface": "card",
            "old": None,
            "new": True,
        },
        {"kind": "portal_option.changed", "option": "ppm_show_costs", "old": True, "new": False},
        {"kind": "portal_option.changed", "option": "bpm_default_level", "old": None, "new": 3},
        {"kind": "portal_option.changed", "option": "show_logo", "old": False, "new": True},
    ]


def test_portal_card_config_unset_show_logo_reads_true_and_no_op_is_empty():
    assert portal_card_config_items(None, {"show_logo": True}) == []
    assert portal_card_config_items({"show_logo": True}, None) == []
    assert portal_card_config_items(None, {"show_logo": False}) == [
        {"kind": "portal_option.changed", "option": "show_logo", "old": True, "new": False}
    ]
    cfg = {"ppm": {"x": {"nested": 1}}, "toggles": {"a": {"card": True}}}
    assert portal_card_config_items(cfg, copy.deepcopy(cfg)) == []
    assert portal_card_config_items(
        cfg, {"ppm": {"x": {"nested": 2}}, **{"toggles": cfg["toggles"]}}
    ) == [
        {
            "kind": "portal_option.changed",
            "option": "ppm_x",
            "old": '{"nested":1}',
            "new": '{"nested":2}',
        }
    ]


def test_portal_card_config_visitor_filters():
    labels = {"field:code": "Code", "rel:owns": "owns", "tags": "tags"}
    old = {"visitor_filters": ["tags", "field:code"]}
    new = {"visitor_filters": ["field:code", "rel:owns"], "visitor_can_add_filters": False}
    assert portal_card_config_items(old, new, item_labels=labels) == [
        {
            "kind": "portal_toggle.changed",
            "item": "tags",
            "surface": "filter",
            "old": True,
            "new": False,
        },
        {
            "kind": "portal_toggle.changed",
            "item": "owns",
            "surface": "filter",
            "old": False,
            "new": True,
        },
        {
            "kind": "portal_option.changed",
            "option": "visitor_can_add_filters",
            "old": True,
            "new": False,
        },
    ]


def test_portal_card_config_visitor_filters_against_the_default():
    """A side without the list follows a default this builder cannot know:
    its value is None, and only the listed keys are reported."""
    listed = {"visitor_filters": ["subtype", 3]}
    assert portal_card_config_items(None, listed) == [
        {
            "kind": "portal_toggle.changed",
            "item": "subtype",
            "surface": "filter",
            "old": None,
            "new": True,
        }
    ]
    assert portal_card_config_items(listed, {}) == [
        {
            "kind": "portal_toggle.changed",
            "item": "subtype",
            "surface": "filter",
            "old": True,
            "new": None,
        }
    ]
    assert portal_card_config_items(listed, copy.deepcopy(listed)) == []
    assert portal_card_config_items({"visitor_filters": []}, {"visitor_filters": "x"}) == []


def test_stored_visitor_filters_past_a_non_string_key():
    """A non-string entry is skipped, not the end of the list: the keys after
    it are still reported."""
    assert portal_card_config_items({"visitor_filters": [3, "tags"]}, {"visitor_filters": []}) == [
        {
            "kind": "portal_toggle.changed",
            "item": "tags",
            "surface": "filter",
            "old": True,
            "new": False,
        }
    ]


_DEFAULT_SHOWN = ("subtype", "tags", "field:tier", "rel:owns")
_FILTER_LABELS = {"field:tier": "Tier", "rel:owns": "owns"}


def _filter_item(label: str, old: bool, new: bool) -> dict:
    return {
        "kind": "portal_toggle.changed",
        "item": label,
        "surface": "filter",
        "old": old,
        "new": new,
    }


def test_unticking_one_filter_from_the_default_logs_that_filter_only():
    """Regression: the side following the default was ``None`` and only the
    stored keys were walked, so the remaining filters read as newly added."""
    new = {"visitor_filters": ["subtype", "tags", "rel:owns"]}
    shown = (_DEFAULT_SHOWN, ("subtype", "tags", "rel:owns"))
    items = portal_card_config_items(
        None, new, item_labels=_FILTER_LABELS, visitor_filters_shown=shown
    )
    assert items == [_filter_item("Tier", True, False)]


def test_returning_to_the_default_logs_the_filter_that_came_back_only():
    old = {"visitor_filters": ["subtype", "tags", "rel:owns"]}
    shown = (("subtype", "tags", "rel:owns"), _DEFAULT_SHOWN)
    items = portal_card_config_items(
        old, {}, item_labels=_FILTER_LABELS, visitor_filters_shown=shown
    )
    assert items == [_filter_item("Tier", False, True)]


def test_equal_resolved_lists_log_nothing_even_when_the_stored_key_appears():
    new = {"visitor_filters": list(_DEFAULT_SHOWN)}
    shown = (_DEFAULT_SHOWN, list(_DEFAULT_SHOWN))
    assert portal_card_config_items(None, new, visitor_filters_shown=shown) == []
    # And the other way round: the stored list goes, the bar stays the same.
    back = (list(_DEFAULT_SHOWN), _DEFAULT_SHOWN)
    assert portal_card_config_items(new, None, visitor_filters_shown=back) == []


def test_resolved_lists_report_each_key_that_moved_in_order():
    shown = (("tags", "field:tier"), ("field:tier", "rel:owns", "subtype"))
    items = portal_card_config_items(
        {}, {}, item_labels=_FILTER_LABELS, visitor_filters_shown=shown
    )
    assert items == [
        _filter_item("tags", True, False),
        _filter_item("owns", False, True),
        _filter_item("subtype", False, True),
    ]


def test_portal_card_config_adding_switch_reads_unset_as_on():
    assert portal_card_config_items(None, {"visitor_can_add_filters": True}) == []
    assert portal_card_config_items({"visitor_can_add_filters": False}, None) == [
        {
            "kind": "portal_option.changed",
            "option": "visitor_can_add_filters",
            "old": False,
            "new": True,
        }
    ]
    assert (
        portal_card_config_items(
            {"visitor_can_add_filters": False}, {"visitor_can_add_filters": False}
        )
        == []
    )


# ── lists and caps ────────────────────────────────────────────────────────


def test_list_items():
    assert list_items(
        ["en", "de", "fr"],
        ["en", "fr", "da", "ar"],
        kind_added="locale.enabled",
        kind_removed="locale.disabled",
        arg="locale",
    ) == [
        {"kind": "locale.enabled", "locale": "da"},
        {"kind": "locale.enabled", "locale": "ar"},
        {"kind": "locale.disabled", "locale": "de"},
    ]
    assert (
        list_items(
            ["en"],
            ["en"],
            kind_added="locale.enabled",
            kind_removed="locale.disabled",
            arg="locale",
        )
        == []
    )
    assert (
        list_items(
            None, "en", kind_added="locale.enabled", kind_removed="locale.disabled", arg="locale"
        )
        == []
    )


def test_cap_items_at_and_above_the_limit():
    three = [item("locale.enabled", locale=c) for c in ("a", "b", "c")]
    assert cap_items(three, limit=3) == three
    assert cap_items(three, limit=3) is not three
    assert cap_items(three, limit=2) == [*three[:2], {"kind": "more", "count": 1}]
    many = [item("locale.enabled", locale=str(i)) for i in range(201)]
    capped = cap_items(many)
    assert len(capped) == 201
    assert capped[:200] == many[:200]
    assert capped[-1] == {"kind": "more", "count": 1}
    assert cap_items(many[:200]) == many[:200]


def test_every_item_produced_is_a_known_kind_with_flat_values():
    produced = (
        fields_schema_items(BASE, [])
        + fields_schema_items([], BASE)
        + permission_items({}, {"a": True, "*": True})
        + portal_card_config_items({}, {"ppm": {"x": [1, {"y": 2}]}})
    )
    for entry in produced:
        assert entry["kind"] in AUDIT_ITEM_KINDS
        for key, value in entry.items():
            assert ac._is_flat(value), (key, value)


def test_portal_filter_items_log_the_stakeholder_preset():
    """``Role label: Display name``; "(empty)" is the dash; a role key that
    equals a field key still reads the ROLE label (maps of their own); a user
    who no longer exists falls back to the stored value."""
    old = {"card_filters": {"stakeholderFilters": {"owner": ["u1"]}}}
    new = {
        "card_filters": {
            "stakeholderFilters": {"owner": ["u1", "__empty__"], "code": ["gone-user"]}
        }
    }
    items = portal_filter_items(
        old,
        new,
        facet_labels={"code": "Code field", "owner": "Owner field"},
        stakeholder_role_labels={"owner": "Business Owner", "code": "Code Reviewer"},
        user_labels={"u1": "Anna"},
    )
    assert items == [
        {
            "kind": "portal_filter.changed",
            "filter": "stakeholders",
            "old": ["Business Owner: Anna"],
            # Sorted by (role key, value), as the other pick rows.
            "new": ["Code Reviewer: gone-user", "Business Owner: —", "Business Owner: Anna"],
        }
    ]
    assert portal_filter_items(new, copy.deepcopy(new)) == []
    # Unlabelled: the keys, as everywhere else.
    assert portal_filter_items(None, old) == [
        {"kind": "portal_filter.changed", "filter": "stakeholders", "old": [], "new": ["owner: u1"]}
    ]
    # A legacy preset has no stakeholders: moving to card filters without
    # any is not a change.
    assert portal_filter_items({"subtypes": []}, {"card_filters": {}}) == []


def test_portal_filter_items_label_each_side_with_its_own_roles():
    """A card type change: the old side's role reads the old type's label,
    the new side's the new type's, even when both types use the same key."""
    old = {"card_filters": {"stakeholderFilters": {"owner": ["u1"]}}}
    new = {"card_filters": {"stakeholderFilters": {"owner": ["u1"], "lead": ["u1"]}}}
    items = portal_filter_items(
        old,
        new,
        stakeholder_role_labels={"owner": "Business Owner"},
        new_stakeholder_role_labels={"owner": "Server Owner", "lead": "Tech Lead"},
        user_labels={"u1": "Anna"},
    )
    assert items[0]["old"] == ["Business Owner: Anna"]
    assert items[0]["new"] == ["Tech Lead: Anna", "Server Owner: Anna"]
    # An empty new-side map is used as given, not replaced by the old one.
    [item] = portal_filter_items(
        old,
        new,
        stakeholder_role_labels={"owner": "Business Owner"},
        new_stakeholder_role_labels={},
    )
    assert item["new"] == ["lead: u1", "owner: u1"]
