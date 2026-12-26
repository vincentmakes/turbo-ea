"""Unit tests for the PPM board's ``group_by`` parsing (no database)."""

from __future__ import annotations

import pytest

from app.schemas.ppm import PpmGroupOption
from app.services.ppm_portfolio_service import (
    SUBTYPE_GROUP_PREFIX,
    offered_group_by,
    subtype_group_key,
)


class TestSubtypeGroupKey:
    def test_the_prefix_is_the_wire_format(self):
        assert SUBTYPE_GROUP_PREFIX == "subtype:"

    def test_a_subtype_value_names_its_key(self):
        assert subtype_group_key("subtype:program") == "program"

    def test_only_the_leading_prefix_is_stripped(self):
        assert subtype_group_key("subtype:subtype:x") == "subtype:x"

    def test_an_empty_key_is_still_a_subtype_value(self):
        assert subtype_group_key("subtype:") == ""

    def test_a_type_key_is_not_a_subtype_value(self):
        assert subtype_group_key("Organization") is None
        assert subtype_group_key("xsubtype:program") is None
        assert subtype_group_key("Subtype:program") is None

    def test_no_value(self):
        assert subtype_group_key(None) is None
        assert subtype_group_key("") is None


class TestOfferedGroupBy:
    """What a visitor of the public board may group by."""

    OPTIONS = [
        PpmGroupOption(type_key="Application", type_label="Application"),
        PpmGroupOption(type_key="Organization", type_label="Organization"),
    ]

    @pytest.mark.parametrize("value", ["Application", "Organization"])
    def test_an_offered_type_groups_the_board(self, value):
        assert offered_group_by(value, self.OPTIONS) == value

    @pytest.mark.parametrize("value", ["Platform", "Initiative", "application", "", None])
    def test_anything_else_is_no_grouping(self, value):
        assert offered_group_by(value, self.OPTIONS) is None

    @pytest.mark.parametrize("value", ["subtype:program", "subtype:nope", "subtype:"])
    def test_a_subtype_value_passes_whatever_is_offered(self, value):
        assert offered_group_by(value, []) == value
