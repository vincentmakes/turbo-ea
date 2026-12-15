"""The approval gate's pure decisions (discussion #1494). No database.

``approval_gate`` is the one definition of "may this card be approved": the
approve endpoint, the readiness read and bulk create all go through it, so
every rule is pinned here, boundaries included.
"""

from __future__ import annotations

import pytest

from app.services import approval_gate as gate
from app.services.approval_gate import (
    CODE_MANDATORY_MISSING,
    CODE_PERMISSION_MISSING,
    CODE_POLICY,
    NO_POLICY,
    ApprovalBlockers,
    ApprovalPolicy,
    ApprovalPolicyError,
    clean_policy_row,
    displayed_score,
    evaluate,
    resolve_created_status,
    validate_policy,
)
from app.services.data_quality import ScoreBreakdown

NOTHING_MISSING = {"relations": [], "tag_groups": []}
REL = {"key": "app_org", "label": "operated by", "side": "source", "other_type_key": "Org"}
TAG = {"id": "00000000-0000-0000-0000-000000000001", "name": "Criticality"}

SCHEMA = [
    {
        "section": "General",
        "fields": [
            {"key": "owner", "label": "Owner", "required": True},
            {"key": "cost", "label": "Cost"},
        ],
    },
    {
        "section": "Hidden weight",
        "fields": [{"key": "zero", "label": "Zero weight", "required": True, "weight": 0}],
    },
    "not a section",
    {"section": "Odd", "fields": ["not a field", {"label": "no key"}, {"key": "nolabel"}]},
]


def breakdown(
    score: float = 50.0, *, total: float = 4.0, blocked=(), builtins=(), roles=()
) -> ScoreBreakdown:
    return ScoreBreakdown(
        score=score,
        ungated_score=score,
        total_weight=total,
        filled_weight=total * score / 100,
        blocked_by_required=list(blocked),
        factors=[],
        blocked_by_required_builtins=list(builtins),
        blocked_by_required_roles=list(roles),
    )


# ── displayed_score ────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("score", "shown"),
    [
        (0.0, 0),
        (69.4, 69),
        (69.5, 70),
        (70.5, 71),  # half-to-even would give 70
        (71.5, 72),
        (99.4, 99),
        (99.5, 100),
        (100.0, 100),
    ],
)
def test_displayed_score_rounds_half_up(score, shown):
    assert displayed_score(score) == shown
    assert isinstance(displayed_score(score), int)


# ── ApprovalPolicy ─────────────────────────────────────────────────────


def test_policy_is_off_by_default():
    assert NO_POLICY == ApprovalPolicy()
    assert NO_POLICY.requires_fields is False
    assert NO_POLICY.min_data_quality is None
    assert NO_POLICY.active is False


@pytest.mark.parametrize(
    ("policy", "active"),
    [
        (ApprovalPolicy(requires_fields=True), True),
        (ApprovalPolicy(min_data_quality=1), True),
        (ApprovalPolicy(requires_fields=True, min_data_quality=70), True),
        (ApprovalPolicy(requires_fields=False, min_data_quality=None), False),
    ],
)
def test_policy_is_active_when_either_rule_is_on(policy, active):
    assert policy.active is active


# ── ApprovalBlockers ───────────────────────────────────────────────────


def test_nothing_blocks_by_default():
    b = ApprovalBlockers()
    assert b.blocked is False
    assert b.code is None
    assert b.as_dict() == {
        "missing_relations": [],
        "missing_tag_groups": [],
        "missing_required_fields": [],
        "data_quality": None,
    }
    assert b.as_detail() == {"code": None, **b.as_dict()}


@pytest.mark.parametrize(
    ("kwargs", "code"),
    [
        ({"missing_relations": [REL]}, CODE_MANDATORY_MISSING),
        ({"missing_tag_groups": [TAG]}, CODE_MANDATORY_MISSING),
        ({"missing_required_fields": [{"key": "f"}]}, CODE_POLICY),
        ({"data_quality": {"score": 1, "minimum": 2}}, CODE_POLICY),
        # Mixed: the original code wins, so an old client still recognises it.
        (
            {"missing_relations": [REL], "data_quality": {"score": 1, "minimum": 2}},
            CODE_MANDATORY_MISSING,
        ),
        (
            {"missing_tag_groups": [TAG], "missing_required_fields": [{"key": "f"}]},
            CODE_MANDATORY_MISSING,
        ),
    ],
)
def test_each_blocker_blocks_with_its_code(kwargs, code):
    b = ApprovalBlockers(**kwargs)
    assert b.blocked is True
    assert b.code == code
    detail = b.as_detail()
    assert detail["code"] == code
    assert set(detail) == {
        "code",
        "missing_relations",
        "missing_tag_groups",
        "missing_required_fields",
        "data_quality",
    }
    for key, value in kwargs.items():
        assert detail[key] == value


def test_codes_are_the_contract_strings():
    assert CODE_MANDATORY_MISSING == "approval_blocked_mandatory_missing"
    assert CODE_POLICY == "approval_blocked_policy"
    assert CODE_PERMISSION_MISSING == "approval_permission_missing"


def test_as_dict_copies_so_the_caller_cannot_mutate_the_verdict():
    shortfall = {"score": 1, "minimum": 2}
    b = ApprovalBlockers(missing_relations=[REL], data_quality=shortfall)
    out = b.as_dict()
    out["missing_relations"].append("x")
    out["data_quality"]["score"] = 99
    assert b.missing_relations == [REL]
    assert b.data_quality == {"score": 1, "minimum": 2}


# ── evaluate ───────────────────────────────────────────────────────────


def test_both_rules_off_is_todays_gate():
    """No policy: only mandatory relations / tag groups, nothing scored."""
    b = evaluate(NO_POLICY, {"relations": [REL], "tag_groups": [TAG]}, None)
    assert b.as_detail() == {
        "code": CODE_MANDATORY_MISSING,
        "missing_relations": [REL],
        "missing_tag_groups": [TAG],
        "missing_required_fields": [],
        "data_quality": None,
    }


def test_both_rules_off_ignore_even_a_given_breakdown():
    b = evaluate(NO_POLICY, NOTHING_MISSING, breakdown(0.0, blocked=["owner"]), SCHEMA)
    assert b.blocked is False
    assert b.missing_required_fields == []
    assert b.data_quality is None


def test_evaluate_tolerates_a_partial_missing_dict():
    assert evaluate(NO_POLICY, {}, None).blocked is False


def test_requires_fields_blocks_on_an_empty_required_field_with_label_and_section():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "owner",
            "label": "Owner",
            "section": "General",
            "kind": "field",
            "translations": None,
        }
    ]
    assert b.data_quality is None
    assert b.code == CODE_POLICY


def test_a_weight_zero_required_field_is_labelled_from_the_schema():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["zero"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "zero",
            "label": "Zero weight",
            "section": "Hidden weight",
            "kind": "field",
            "translations": None,
        }
    ]


def test_a_field_without_label_or_definition_falls_back_to_its_key():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["nolabel", "ghost"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "nolabel",
            "label": "nolabel",
            "section": "Odd",
            "kind": "field",
            "translations": None,
        },
        {"key": "ghost", "label": "ghost", "section": None, "kind": "field", "translations": None},
    ]


def test_a_required_key_the_schema_no_longer_names_is_a_plain_field_entry():
    """A required field the schema no longer holds (renamed or dropped since the
    card was scored) is still a field entry, the key standing in as label,
    exactly as wide as a schema field's entry."""
    retired = {
        "key": "retired",
        "label": "retired",
        "section": None,
        "kind": "field",
        "translations": None,
    }
    assert gate._unknown_field("retired") == retired
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner", "retired"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "owner",
            "label": "Owner",
            "section": "General",
            "kind": "field",
            "translations": None,
        },
        retired,
    ]


def test_a_malformed_schema_labels_nothing_but_still_blocks():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner"]),
        {"not": "a list"},
    )
    assert b.missing_required_fields == [
        {"key": "owner", "label": "owner", "section": None, "kind": "field", "translations": None}
    ]


def test_requires_fields_passes_when_every_required_field_is_filled():
    b = evaluate(ApprovalPolicy(requires_fields=True), NOTHING_MISSING, breakdown(10.0), SCHEMA)
    assert b.blocked is False
    assert b.code is None


def test_requires_fields_alone_ignores_the_score():
    b = evaluate(ApprovalPolicy(requires_fields=True), NOTHING_MISSING, breakdown(1.0), SCHEMA)
    assert b.data_quality is None


@pytest.mark.parametrize(
    ("minimum", "score", "blocked", "shown"),
    [
        (70, 69.4, True, 69),
        (70, 69.5, False, 70),  # displayed 70 meets 70
        (70, 70.0, False, 70),
        (71, 70.5, False, 71),  # banker's rounding would show 70 and block
        (72, 71.4, True, 71),
        (1, 0.0, True, 0),
        (1, 0.5, False, 1),
        (1, 0.4, True, 0),
        (100, 99.4, True, 99),
        (100, 99.5, False, 100),
        (100, 100.0, False, 100),
    ],
)
def test_minimum_compares_the_displayed_score(minimum, score, blocked, shown):
    b = evaluate(
        ApprovalPolicy(min_data_quality=minimum), NOTHING_MISSING, breakdown(score), SCHEMA
    )
    assert b.blocked is blocked
    if blocked:
        assert b.data_quality == {"score": shown, "minimum": minimum}
        assert b.code == CODE_POLICY
    else:
        assert b.data_quality is None


def test_minimum_is_vacuous_when_scoring_counts_nothing():
    b = evaluate(
        ApprovalPolicy(min_data_quality=70), NOTHING_MISSING, breakdown(0.0, total=0.0), SCHEMA
    )
    assert b.blocked is False


def test_a_tiny_total_weight_still_counts():
    b = evaluate(
        ApprovalPolicy(min_data_quality=70), NOTHING_MISSING, breakdown(0.0, total=0.01), SCHEMA
    )
    assert b.data_quality == {"score": 0, "minimum": 70}


def test_minimum_alone_still_lists_and_blocks_on_required_fields():
    """The empty required field explains a score pinned to 0, and blocks on
    its own — even where the minimum itself is vacuous."""
    b = evaluate(
        ApprovalPolicy(min_data_quality=50),
        NOTHING_MISSING,
        breakdown(0.0, total=0.0, blocked=["owner"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "owner",
            "label": "Owner",
            "section": "General",
            "kind": "field",
            "translations": None,
        }
    ]
    assert b.data_quality is None
    assert b.blocked is True


def test_both_rules_combined_report_everything():
    b = evaluate(
        ApprovalPolicy(requires_fields=True, min_data_quality=70),
        {"relations": [REL], "tag_groups": [TAG]},
        breakdown(0.0, blocked=["owner"]),
        SCHEMA,
    )
    assert b.as_detail() == {
        "code": CODE_MANDATORY_MISSING,
        "missing_relations": [REL],
        "missing_tag_groups": [TAG],
        "missing_required_fields": [
            {
                "key": "owner",
                "label": "Owner",
                "section": "General",
                "kind": "field",
                "translations": None,
            }
        ],
        "data_quality": {"score": 0, "minimum": 70},
    }


# ── Mandatory built-in attributes (#1527) ──────────────────────────────

ALL_BUILTINS = ["description", "lifecycle", "subtype"]


def test_builtin_labels_are_the_english_names():
    assert gate.BUILTIN_LABELS == {
        "description": "Description",
        "lifecycle": "Lifecycle",
        "subtype": "Subtype",
    }


def test_builtins_are_listed_after_the_fields_with_kind_builtin():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner"], builtins=ALL_BUILTINS),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "owner",
            "label": "Owner",
            "section": "General",
            "kind": "field",
            "translations": None,
        },
        {
            "key": "description",
            "label": "Description",
            "section": None,
            "kind": "builtin",
            "translations": None,
        },
        {
            "key": "lifecycle",
            "label": "Lifecycle",
            "section": None,
            "kind": "builtin",
            "translations": None,
        },
        {
            "key": "subtype",
            "label": "Subtype",
            "section": None,
            "kind": "builtin",
            "translations": None,
        },
    ]
    assert b.blocked is True
    assert b.code == CODE_POLICY
    assert b.as_detail() == {
        "code": CODE_POLICY,
        "missing_relations": [],
        "missing_tag_groups": [],
        "missing_required_fields": b.missing_required_fields,
        "data_quality": None,
    }


def test_a_builtin_alone_blocks_with_the_policy_code():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, builtins=["subtype"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "subtype",
            "label": "Subtype",
            "section": None,
            "kind": "builtin",
            "translations": None,
        }
    ]
    assert b.blocked is True
    assert b.code == CODE_POLICY


def test_a_builtin_keyed_like_a_field_stays_a_builtin():
    """A custom field keyed ``description`` and the built-in are two entries."""
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["description"], builtins=["description"]),
        [{"section": "S", "fields": [{"key": "description", "label": "Summary"}]}],
    )
    assert b.missing_required_fields == [
        {
            "key": "description",
            "label": "Summary",
            "section": "S",
            "kind": "field",
            "translations": None,
        },
        {
            "key": "description",
            "label": "Description",
            "section": None,
            "kind": "builtin",
            "translations": None,
        },
    ]


def test_builtins_are_not_listed_with_the_policy_off():
    b = evaluate(NO_POLICY, NOTHING_MISSING, breakdown(0.0, builtins=ALL_BUILTINS), SCHEMA)
    assert b.missing_required_fields == []
    assert b.blocked is False
    assert b.code is None


def test_builtins_are_listed_with_only_the_minimum_on():
    b = evaluate(
        ApprovalPolicy(min_data_quality=50),
        NOTHING_MISSING,
        breakdown(0.0, total=0.0, builtins=["lifecycle"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "lifecycle",
            "label": "Lifecycle",
            "section": None,
            "kind": "builtin",
            "translations": None,
        }
    ]
    assert b.data_quality is None
    assert b.blocked is True
    assert b.code == CODE_POLICY


# ── Required stakeholder roles (#1527) ──────────────────────────────────

ROLES = {
    "sponsor": {"label": "Sponsor", "translations": {"label": {"de": "Auftraggeber"}}},
    "owner": {"label": "Business owner", "translations": {}},
}


def test_the_entry_kinds():
    assert (gate.KIND_FIELD, gate.KIND_BUILTIN, gate.KIND_STAKEHOLDER_ROLE) == (
        "field",
        "builtin",
        "stakeholder_role",
    )


def test_fields_then_builtins_then_roles_each_with_its_kind():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner"], builtins=["subtype"], roles=["sponsor", "owner"]),
        SCHEMA,
        ROLES,
    )
    assert b.missing_required_fields == [
        {
            "key": "owner",
            "label": "Owner",
            "section": "General",
            "kind": "field",
            "translations": None,
        },
        {
            "key": "subtype",
            "label": "Subtype",
            "section": None,
            "kind": "builtin",
            "translations": None,
        },
        {
            "key": "sponsor",
            "label": "Sponsor",
            "section": None,
            "kind": "stakeholder_role",
            "translations": {"label": {"de": "Auftraggeber"}},
        },
        {
            "key": "owner",
            "label": "Business owner",
            "section": None,
            "kind": "stakeholder_role",
            "translations": {},
        },
    ]
    assert b.blocked is True
    assert b.code == CODE_POLICY


def test_a_role_alone_blocks_and_one_without_a_definition_is_named_by_its_key():
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(100.0, roles=["ghost"]),
        SCHEMA,
    )
    assert b.missing_required_fields == [
        {
            "key": "ghost",
            "label": "ghost",
            "section": None,
            "kind": "stakeholder_role",
            "translations": {},
        }
    ]
    assert b.blocked is True
    assert b.code == CODE_POLICY


def test_role_entry_copies_the_translations():
    stored = {"label": "Sponsor", "translations": {"label": {"fr": "Commanditaire"}}}
    entry = gate.role_entry("sponsor", stored)
    assert entry["translations"] == {"label": {"fr": "Commanditaire"}}
    assert entry["translations"] is not stored["translations"]
    assert gate.role_entry("x", {"label": "", "translations": None}) == {
        "key": "x",
        "label": "x",
        "section": None,
        "kind": "stakeholder_role",
        "translations": {},
    }


def test_roles_are_not_listed_with_the_policy_off():
    b = evaluate(NO_POLICY, NOTHING_MISSING, breakdown(0.0, roles=["sponsor"]), SCHEMA, ROLES)
    assert b.missing_required_fields == []
    assert b.blocked is False


def test_roles_are_listed_with_only_the_minimum_on():
    b = evaluate(
        ApprovalPolicy(min_data_quality=50),
        NOTHING_MISSING,
        breakdown(0.0, total=0.0, roles=["sponsor"]),
        SCHEMA,
        ROLES,
    )
    assert [(e["key"], e["kind"]) for e in b.missing_required_fields] == [
        ("sponsor", "stakeholder_role")
    ]
    assert b.blocked is True


def test_an_active_policy_without_a_breakdown_blocks_on_nothing_extra():
    """The type is gone: nothing to score, the mandatory items still count."""
    b = evaluate(ApprovalPolicy(True, 70), {"relations": [REL]}, None, SCHEMA)
    assert b.missing_required_fields == []
    assert b.data_quality is None
    assert b.missing_relations == [REL]


# ── validate_policy ────────────────────────────────────────────────────


def test_validate_policy_leaves_absent_keys_out():
    assert validate_policy({}) == {}
    assert validate_policy({"label": "x"}) == {}


@pytest.mark.parametrize("value", [True, False])
def test_validate_policy_accepts_a_boolean_switch(value):
    assert validate_policy({"approval_requires_fields": value}) == {
        "approval_requires_fields": value
    }


@pytest.mark.parametrize("value", [None, 1, 0, "true", "false", [], {}])
def test_validate_policy_rejects_a_non_boolean_switch(value):
    with pytest.raises(ApprovalPolicyError, match="approval_requires_fields must be a boolean"):
        validate_policy({"approval_requires_fields": value})


@pytest.mark.parametrize("value", [None, 1, 2, 50, 70, 99, 100])
def test_validate_policy_accepts_null_or_1_to_100(value):
    assert validate_policy({"approval_min_data_quality": value}) == {
        "approval_min_data_quality": value
    }


@pytest.mark.parametrize("value", [0, -1, 101, 1000, True, False, 70.0, 70.5, "70", "", [70]])
def test_validate_policy_rejects_anything_else_as_minimum(value):
    with pytest.raises(ApprovalPolicyError) as exc:
        validate_policy({"approval_min_data_quality": value})
    assert str(exc.value) == (
        "approval_min_data_quality must be null or a whole number from 1 to 100"
    )


def test_validate_policy_checks_both_keys():
    assert validate_policy({"approval_requires_fields": True, "approval_min_data_quality": 70}) == {
        "approval_requires_fields": True,
        "approval_min_data_quality": 70,
    }
    with pytest.raises(ApprovalPolicyError):
        validate_policy({"approval_requires_fields": True, "approval_min_data_quality": 0})


def test_policy_error_is_a_value_error():
    assert issubclass(ApprovalPolicyError, ValueError)


# ── clean_policy_row (workspace import) ────────────────────────────────


def test_clean_leaves_a_row_without_the_columns_alone():
    data = {"key": "App"}
    assert clean_policy_row(data) == []
    assert data == {"key": "App"}


@pytest.mark.parametrize(
    ("raw", "value"),
    [
        (True, True),
        (False, False),
        ("TRUE", True),
        (" true ", True),
        ("yes", True),
        ("1", True),
        ("False", False),
        ("no", False),
        ("0", False),
        (1, True),
        (0, False),
    ],
)
def test_clean_reads_a_switch_cell(raw, value):
    data = {"approval_requires_fields": raw}
    assert clean_policy_row(data) == []
    assert data["approval_requires_fields"] is value


@pytest.mark.parametrize("raw", [None, ""])
def test_clean_drops_a_blank_switch_without_complaint(raw):
    data = {"approval_requires_fields": raw}
    assert clean_policy_row(data) == []
    assert "approval_requires_fields" not in data


@pytest.mark.parametrize("raw", ["maybe", 2, -1, 0.5, [True]])
def test_clean_drops_a_bad_switch_with_a_message(raw):
    data = {"approval_requires_fields": raw}
    assert clean_policy_row(data) == [f"approval_requires_fields {raw!r} is not a boolean; ignored"]
    assert "approval_requires_fields" not in data


@pytest.mark.parametrize(
    ("raw", "value"),
    [
        (70, 70),
        (1, 1),
        (100, 100),
        (70.0, 70),
        ("70", 70),
        (" 85 ", 85),
        (None, None),
        ("", None),
    ],
)
def test_clean_reads_a_minimum_cell(raw, value):
    data = {"approval_min_data_quality": raw}
    assert clean_policy_row(data) == []
    assert data["approval_min_data_quality"] == value
    assert type(data["approval_min_data_quality"]) is type(value)


@pytest.mark.parametrize("raw", [0, 101, 70.5, "70%", "abc", True, -5, "-5", 0.0, "0"])
def test_clean_drops_a_bad_minimum_with_a_message(raw):
    data = {"approval_min_data_quality": raw}
    assert clean_policy_row(data) == [
        f"approval_min_data_quality {raw!r} is not a whole number from 1 to 100; ignored"
    ]
    assert "approval_min_data_quality" not in data


def test_clean_reports_both_columns():
    data = {"approval_requires_fields": "x", "approval_min_data_quality": 500, "key": "A"}
    errors = clean_policy_row(data)
    assert len(errors) == 2
    assert data == {"key": "A"}


# ── resolve_created_status (bulk create) ───────────────────────────────

BLOCKED = ApprovalBlockers(data_quality={"score": 10, "minimum": 70})
CLEAR = ApprovalBlockers()


@pytest.mark.parametrize("requested", [None, "DRAFT"])
@pytest.mark.parametrize("has_permission", [True, False])
def test_draft_needs_nothing(requested, has_permission):
    assert resolve_created_status(requested, has_permission, None) == ("DRAFT", None)


@pytest.mark.parametrize("requested", ["APPROVED", "BROKEN", "REJECTED"])
def test_any_other_status_needs_the_permission(requested):
    status, blocked = resolve_created_status(requested, False, CLEAR)
    assert status == "DRAFT"
    assert blocked == {
        "requested": requested,
        "code": CODE_PERMISSION_MISSING,
        "missing_relations": [],
        "missing_tag_groups": [],
        "missing_required_fields": [],
        "data_quality": None,
    }


@pytest.mark.parametrize("requested", ["BROKEN", "REJECTED"])
def test_broken_and_rejected_are_not_gated(requested):
    assert resolve_created_status(requested, True, None) == (requested, None)
    assert resolve_created_status(requested, True, BLOCKED) == (requested, None)


def test_approved_passes_the_gate():
    assert resolve_created_status("APPROVED", True, CLEAR) == ("APPROVED", None)


def test_approved_blocked_by_the_gate_lands_as_draft():
    status, blocked = resolve_created_status("APPROVED", True, BLOCKED)
    assert status == "DRAFT"
    assert blocked == {
        "requested": "APPROVED",
        "code": CODE_POLICY,
        "missing_relations": [],
        "missing_tag_groups": [],
        "missing_required_fields": [],
        "data_quality": {"score": 10, "minimum": 70},
    }


def test_approved_blocked_by_a_mandatory_item_keeps_that_code():
    status, blocked = resolve_created_status(
        "APPROVED", True, ApprovalBlockers(missing_relations=[REL])
    )
    assert status == "DRAFT"
    assert blocked["code"] == CODE_MANDATORY_MISSING
    assert blocked["missing_relations"] == [REL]


def test_approved_without_a_verdict_fails_closed():
    with pytest.raises(ValueError, match="blockers"):
        resolve_created_status("APPROVED", True, None)


def test_the_permission_is_checked_before_the_gate():
    status, blocked = resolve_created_status("APPROVED", False, BLOCKED)
    assert status == "DRAFT"
    assert blocked["code"] == CODE_PERMISSION_MISSING
    assert blocked["data_quality"] is None


def test_module_exposes_the_policy_keys():
    assert gate.REQUIRES_FIELDS_KEY == "approval_requires_fields"
    assert gate.MIN_SCORE_KEY == "approval_min_data_quality"


@pytest.mark.parametrize(
    "fields_schema",
    [None, 7, "General", {"section": "General", "fields": [{"key": "owner", "label": "Owner"}]}],
    ids=["none", "int", "string", "single-section-dict"],
)
def test_a_schema_that_is_not_a_list_labels_the_empty_field_by_its_key(fields_schema):
    """Only a list of sections is read; anything else (a type stored with a
    damaged ``fields_schema``) still blocks, the key standing in as label."""
    b = evaluate(
        ApprovalPolicy(requires_fields=True),
        NOTHING_MISSING,
        breakdown(0.0, blocked=["owner"]),
        fields_schema,
    )
    assert b.blocked is True
    assert b.missing_required_fields == [
        {"key": "owner", "label": "owner", "section": None, "kind": "field", "translations": None}
    ]


def test_approved_without_a_verdict_names_what_is_missing():
    with pytest.raises(ValueError, match=r"^APPROVED needs the card's approval blockers$"):
        resolve_created_status("APPROVED", True, None)
