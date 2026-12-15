"""The external reference on a PPM work package or task (discussion 1525):
the URL and display-name rules, and the pairing rule on create and on a PATCH.

Pure functions; no database.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas.ppm import PpmTaskCreate, PpmTaskUpdate, PpmWbsCreate, PpmWbsUpdate
from app.services.ppm_external_ref import (
    MAX_EXTERNAL_REF_LENGTH,
    MAX_EXTERNAL_URL_LENGTH,
    PAIR_MESSAGE,
    REF_LENGTH_MESSAGE,
    REF_TEXT_MESSAGE,
    URL_LENGTH_MESSAGE,
    URL_SCHEME_MESSAGE,
    check_reference_pair,
    merge_external_reference,
    normalise_external_ref,
    normalise_external_url,
)


class TestNormaliseExternalUrl:
    @pytest.mark.parametrize("value", [None, "", "   ", "\t\n"])
    def test_blank_is_no_url(self, value):
        assert normalise_external_url(value) is None

    @pytest.mark.parametrize(
        "value",
        [
            "https://jira.example.com/browse/PROJ-123",
            "http://planner.example/task?id=4#x",
            "HTTPS://Example.com",
            "Http://h",
            "https://host:8443/a b".replace(" ", "%20"),
        ],
    )
    def test_http_and_https_are_kept_as_typed(self, value):
        assert normalise_external_url(value) == value

    def test_surrounding_space_is_stripped(self):
        assert normalise_external_url("  https://x.io/a \n") == "https://x.io/a"

    @pytest.mark.parametrize(
        "value",
        [
            "javascript:alert(1)",
            "mailto:x@y.z",
            "ftp://x",
            "data:text/html,hi",
            "//host/path",
            "/relative",
            "relative/path",
            "jira.example.com",
            "https://",
            "https:///path",
            "https://?q",
            "https://#frag",
            "https:/x",
            "https://exa mple.com",
            "https://x\x00y",
            "https://x\x7fy",
            " xhttps://x",
        ],
    )
    def test_anything_else_is_refused(self, value):
        with pytest.raises(ValueError) as exc:
            normalise_external_url(value)
        assert str(exc.value) == URL_SCHEME_MESSAGE

    def test_length_cap(self):
        base = "https://example.com/"
        at_cap = base + "a" * (MAX_EXTERNAL_URL_LENGTH - len(base))
        assert len(at_cap) == 2048
        assert normalise_external_url(at_cap) == at_cap
        assert normalise_external_url(f"  {at_cap}  ") == at_cap
        with pytest.raises(ValueError) as exc:
            normalise_external_url(at_cap + "a")
        assert str(exc.value) == URL_LENGTH_MESSAGE
        assert "2048" in URL_LENGTH_MESSAGE


class TestNormaliseExternalRef:
    @pytest.mark.parametrize("value", [None, "", "  "])
    def test_blank_is_no_name(self, value):
        assert normalise_external_ref(value) is None

    def test_stripped(self):
        assert normalise_external_ref("  PROJ-123 ") == "PROJ-123"

    def test_text_is_kept_verbatim(self):
        assert normalise_external_ref("<b>AB#7</b> & co") == "<b>AB#7</b> & co"

    def test_length_cap(self):
        assert MAX_EXTERNAL_REF_LENGTH == 200
        assert normalise_external_ref("x" * 200) == "x" * 200
        assert normalise_external_ref(" " + "x" * 200 + " ") == "x" * 200
        with pytest.raises(ValueError) as exc:
            normalise_external_ref("x" * 201)
        assert str(exc.value) == REF_LENGTH_MESSAGE
        assert "200" in REF_LENGTH_MESSAGE

    @pytest.mark.parametrize("value", ["a\nb", "a\tb", "a\x00b", "a\x1fb", "a\x7fb"])
    def test_control_characters_are_refused(self, value):
        with pytest.raises(ValueError) as exc:
            normalise_external_ref(value)
        assert str(exc.value) == REF_TEXT_MESSAGE

    def test_a_space_inside_is_fine(self):
        assert normalise_external_ref("Sprint 4 item") == "Sprint 4 item"


class TestCheckReferencePair:
    @pytest.mark.parametrize(
        ("url", "ref"), [(None, None), ("https://x.io", None), ("https://x.io", "X-1")]
    )
    def test_allowed(self, url, ref):
        assert check_reference_pair(url, ref) is None

    def test_a_name_without_a_url_is_refused(self):
        with pytest.raises(ValueError) as exc:
            check_reference_pair(None, "X-1")
        assert str(exc.value) == PAIR_MESSAGE


class TestMergeExternalReference:
    URL = "https://x.io/1"

    def test_nothing_sent_changes_nothing(self):
        data = {"title": "T"}
        merge_external_reference(data, self.URL, "X-1")
        assert data == {"title": "T"}

    def test_a_name_alone_on_a_row_with_a_url(self):
        data = {"external_ref": "X-2"}
        merge_external_reference(data, self.URL, None)
        assert data == {"external_ref": "X-2"}

    def test_a_name_alone_on_a_row_without_a_url_is_refused(self):
        with pytest.raises(ValueError) as exc:
            merge_external_reference({"external_ref": "X-2"}, None, None)
        assert str(exc.value) == PAIR_MESSAGE

    def test_clearing_the_url_clears_the_stored_name(self):
        data = {"external_url": None}
        merge_external_reference(data, self.URL, "X-1")
        assert data == {"external_url": None, "external_ref": None}

    def test_clearing_the_url_on_a_row_without_a_name(self):
        data = {"external_url": None}
        merge_external_reference(data, self.URL, None)
        assert data == {"external_url": None}

    def test_clearing_the_url_while_sending_a_name_is_refused(self):
        with pytest.raises(ValueError):
            merge_external_reference({"external_url": None, "external_ref": "X-9"}, self.URL, "X")

    def test_clearing_both(self):
        data = {"external_url": None, "external_ref": None}
        merge_external_reference(data, self.URL, "X-1")
        assert data == {"external_url": None, "external_ref": None}

    def test_a_new_url_keeps_the_stored_name(self):
        data = {"external_url": "https://y.io"}
        merge_external_reference(data, None, None)
        assert data == {"external_url": "https://y.io"}
        data = {"external_url": "https://y.io"}
        merge_external_reference(data, self.URL, "X-1")
        assert data == {"external_url": "https://y.io"}

    def test_a_row_without_a_reference(self):
        data = {"title": "T"}
        merge_external_reference(data, None, None)
        assert data == {"title": "T"}


class TestSchemas:
    @pytest.mark.parametrize("schema", [PpmTaskCreate, PpmWbsCreate])
    def test_create_normalises_and_pairs(self, schema):
        body = schema(title="T", external_url=" https://x.io ", external_ref=" X-1 ")
        assert (body.external_url, body.external_ref) == ("https://x.io", "X-1")
        blank = schema(title="T", external_url="", external_ref="  ")
        assert (blank.external_url, blank.external_ref) == (None, None)
        with pytest.raises(ValidationError, match=PAIR_MESSAGE):
            schema(title="T", external_ref="X-1")
        with pytest.raises(ValidationError, match="http"):
            schema(title="T", external_url="mailto:a@b.c")
        with pytest.raises(ValidationError):
            schema(title="T", external_url="https://x.io", external_ref="x" * 201)

    @pytest.mark.parametrize("schema", [PpmTaskUpdate, PpmWbsUpdate])
    def test_update_normalises_and_leaves_the_pair_to_the_route(self, schema):
        body = schema(external_ref=" X-1 ")
        assert body.model_dump(exclude_unset=True) == {"external_ref": "X-1"}
        cleared = schema(external_url="  ")
        assert cleared.model_dump(exclude_unset=True) == {"external_url": None}
        with pytest.raises(ValidationError):
            schema(external_url="javascript:alert(1)")
