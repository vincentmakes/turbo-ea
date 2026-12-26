"""An id a tool puts in a backend path names one record, or the call is refused.

An unchecked id is a piece of URL: ``<uuid>#`` cuts the rest of the route off
(``DELETE /cards/<uuid>#/logo`` deletes the card, not its logo) and ``../``
climbs to another one, past every limit the tool states. So each tool checks
its ids as UUIDs before the first request, previews included, and these tests
count requests on the wire rather than calls to a mocked client.
"""

from __future__ import annotations

import json

import httpx
import pytest

from turbo_ea_mcp import api_client, server

CARD = "3f2a6c1e-0d4b-4a77-9b1e-5c8d2e7f9a01"
OTHER = "7b9d4e20-1c3f-4d58-8a6b-0e1f2a3b4c02"

HOSTILE = {
    "fragment": f"{CARD}#",
    "climb": "../x",
    "climb-after-uuid": f"{CARD}/../../users/{OTHER}",
    "query": f"{CARD}?",
    "empty-ish": " ",
}


class Wire:
    def __init__(self) -> None:
        self.requests: list[tuple[str, str]] = []
        self.bodies: list = []
        self.answers: dict[str, object] = {}

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.raw_path.decode().removeprefix("/api/v1")
        self.requests.append((request.method, path))
        self.bodies.append(json.loads(request.content) if request.content else None)
        if path.startswith("/mutation-batches?"):
            return httpx.Response(200, json={"id": "B-1"})
        return httpx.Response(200, json=self.answers.get(path, {}))

    def inner(self) -> list[tuple[str, str]]:
        """What was asked besides opening and closing the batch."""
        return [
            r
            for r in self.requests
            if not r[1].startswith("/mutation-batches?") and r[1] != "/mutation-batches/B-1/commit"
        ]


@pytest.fixture
def wire(monkeypatch):
    w = Wire()
    real = httpx.AsyncClient

    def client(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(w.handler), **kwargs)

    monkeypatch.setattr(api_client.httpx, "AsyncClient", client)
    monkeypatch.setattr(server, "_stdio_token", "test-token")
    return w


#: Reads: ``tool -> (call, parameter, hint the message ends with, path)``.
_CARD_HINT = "search_cards finds a card's id."
_RISK_HINT = "list_risks gives a risk's id."
_ADR_HINT = "list_adrs gives the id of a decision's revisions."
_BATCH_HINT = "get_change_history lists the batches."
_DIAGRAM_HINT = "list_diagrams gives a diagram's id."
_VIEW_HINT = "list_inventory_views gives a view's id."

READS = {
    "get_card": (server.get_card, "card_id", _CARD_HINT, "/cards/{}"),
    "get_card_hierarchy": (server.get_card_hierarchy, "card_id", _CARD_HINT, "/cards/{}/hierarchy"),
    "get_card_risks": (server.get_card_risks, "card_id", _CARD_HINT, "/cards/{}/risks"),
    "get_card_stakeholders": (
        server.get_card_stakeholders,
        "card_id",
        _CARD_HINT,
        "/cards/{}/stakeholders",
    ),
    "get_card_comments": (server.get_card_comments, "card_id", _CARD_HINT, "/cards/{}/comments"),
    "get_card_documents": (server.get_card_documents, "card_id", _CARD_HINT, "/cards/{}/documents"),
    "get_card_logo": (server.get_card_logo, "card_id", _CARD_HINT, "/cards/{}"),
    "get_risk": (server.get_risk, "risk_id", _RISK_HINT, "/risks/{}"),
    "get_adr": (server.get_adr, "adr_id", _ADR_HINT, "/adr/{}"),
    "get_diagram": (server.get_diagram, "diagram_id", _DIAGRAM_HINT, "/diagrams/{}"),
    "get_change_history": (
        server.get_change_history,
        "batch_id",
        _BATCH_HINT,
        "/mutation-batches/{}/events",
    ),
}

#: Writes: ``tool -> (call(id, dry_run), parameter, hint, first request a commit sends)``.
WRITES = {
    "rollback_batch": (
        lambda i, d: server.rollback_batch(i, dry_run=d),
        "batch_id",
        _BATCH_HINT,
        ("POST", "/mutation-batches/{}/rollback"),
    ),
    "transition_card_lifecycle": (
        lambda i, d: server.transition_card_lifecycle(i, "reject", dry_run=d),
        "card_id",
        _CARD_HINT,
        ("POST", "/cards/{}/approval-status?action=reject"),
    ),
    "add_card_comment": (
        lambda i, d: server.add_card_comment(i, "hi", dry_run=d),
        "card_id",
        _CARD_HINT,
        ("POST", "/cards/{}/comments"),
    ),
    "update_diagram": (
        lambda i, d: server.update_diagram(i, drawio_xml="<x/>", dry_run=d),
        "diagram_id",
        _DIAGRAM_HINT,
        ("GET", "/diagrams/{}"),
    ),
    "update_adr": (
        lambda i, d: server.update_adr(i, title="t", dry_run=d),
        "adr_id",
        _ADR_HINT,
        ("PATCH", "/adr/{}"),
    ),
    "sign_adr": (
        lambda i, d: server.sign_adr(i, dry_run=d),
        "adr_id",
        _ADR_HINT,
        ("POST", "/adr/{}/sign"),
    ),
    "save_inventory_view": (
        lambda i, d: server.save_inventory_view("V", {"type": "T"}, view_id=i, dry_run=d),
        "view_id",
        _VIEW_HINT,
        ("PATCH", "/bookmarks/{}"),
    ),
}


def _refusal(parameter: str, hint: str, **context) -> dict:
    return {
        "error": "invalid_id",
        "parameter": parameter,
        **context,
        "message": f"{parameter} must be a UUID; {hint}",
    }


bad_ids = pytest.mark.parametrize("bad", HOSTILE.values(), ids=HOSTILE)
modes = pytest.mark.parametrize("dry_run", [True, False], ids=["preview", "commit"])


class TestOneIdPerCall:
    @bad_ids
    @pytest.mark.parametrize("tool", READS)
    @pytest.mark.asyncio
    async def test_a_read_refuses_the_id_and_sends_nothing(self, wire, tool, bad):
        call, parameter, hint, _path = READS[tool]
        assert json.loads(await call(bad)) == _refusal(parameter, hint)
        assert wire.requests == []

    @pytest.mark.parametrize("tool", READS)
    @pytest.mark.asyncio
    async def test_a_read_asks_for_the_record_by_its_canonical_id(self, wire, tool):
        call, _parameter, _hint, path = READS[tool]
        await call(CARD.upper())
        assert wire.requests == [("GET", path.format(CARD))]

    @bad_ids
    @modes
    @pytest.mark.parametrize("tool", WRITES)
    @pytest.mark.asyncio
    async def test_a_write_refuses_the_id_and_opens_no_batch(self, wire, tool, dry_run, bad):
        call, parameter, hint, _request = WRITES[tool]
        assert json.loads(await call(bad, dry_run)) == _refusal(parameter, hint)
        assert wire.requests == []

    @pytest.mark.parametrize("tool", WRITES)
    @pytest.mark.asyncio
    async def test_a_write_reaches_the_record_by_its_canonical_id(self, wire, tool):
        call, _parameter, _hint, (method, path) = WRITES[tool]
        await call(CARD.upper(), False)
        assert wire.inner()[0] == (method, path.format(CARD))

    @modes
    @pytest.mark.parametrize("bad", [*HOSTILE.values(), None, 7])
    @pytest.mark.asyncio
    async def test_revise_adr_keeps_its_own_refusal(self, wire, dry_run, bad):
        data = json.loads(await server.revise_adr(bad, dry_run=dry_run))
        assert (data["error"], data["adr_id"]) == ("invalid_adr_id", bad)
        assert wire.requests == []

    @pytest.mark.asyncio
    async def test_revise_adr_reaches_the_revision_by_its_canonical_id(self, wire):
        await server.revise_adr(CARD.upper(), dry_run=False)
        assert wire.inner() == [("POST", f"/adr/{CARD}/revise")]

    @pytest.mark.asyncio
    async def test_a_new_view_needs_no_id(self, wire):
        await server.save_inventory_view("V", {"type": "T"}, dry_run=False)
        assert wire.inner() == [("POST", "/bookmarks")]

    @pytest.mark.asyncio
    async def test_the_batch_list_needs_no_id(self, wire):
        await server.get_change_history()
        assert wire.requests == [("GET", "/mutation-batches?limit=50")]


class TestRowsOfIds:
    @bad_ids
    @modes
    @pytest.mark.asyncio
    async def test_clear_card_logos_sends_nothing_when_no_row_is_a_card(self, wire, dry_run, bad):
        data = json.loads(await server.clear_card_logos([bad], dry_run=dry_run))
        assert data == {
            "dry_run": dry_run,
            ("would_clear" if dry_run else "cleared"): 0,
            "results": [_logo_refusal(bad)],
        }
        assert wire.requests == []

    @pytest.mark.asyncio
    async def test_clear_card_logos_clears_the_other_rows(self, wire):
        bad = f"{OTHER}#"
        data = json.loads(await server.clear_card_logos([bad, CARD.upper()], dry_run=False))
        assert data == {
            "dry_run": False,
            "cleared": 1,
            "batch_id": "B-1",
            "results": [_logo_refusal(bad), {"card_id": CARD, "status": "cleared"}],
        }
        assert wire.requests == [
            ("POST", "/mutation-batches?row_count=2"),
            ("DELETE", f"/cards/{CARD}/logo"),
            ("POST", "/mutation-batches/B-1/commit"),
        ]
        assert wire.bodies[-1] == {"summary": {"rows": 2, "cleared": 1}}

    @pytest.mark.asyncio
    async def test_clear_card_logos_previews_the_other_rows(self, wire):
        bad = f"{OTHER}#"
        wire.answers[f"/cards?ids={CARD}&page_size=1"] = {
            "items": [{"id": CARD, "logo_updated_at": "2026-01-01"}]
        }
        data = json.loads(await server.clear_card_logos([CARD, bad]))
        assert data == {
            "dry_run": True,
            "would_clear": 1,
            "results": [_logo_refusal(bad), {"card_id": CARD, "status": "would_clear"}],
            "batch_id": "B-1",
        }
        assert wire.requests[0] == ("POST", "/mutation-batches?row_count=2")
        assert wire.bodies[-1] == {"summary": {"rows": 2, "would_clear": 1}}

    @bad_ids
    @modes
    @pytest.mark.asyncio
    async def test_set_card_logos_reports_the_row(self, wire, dry_run, bad):
        items = [{"card_id": bad, "icon_slug": "sap"}]
        data = json.loads(await server.set_card_logos(items, dry_run=dry_run))
        assert data["results"] == [{"row_index": 0, **_logo_refusal(bad)}]
        assert wire.inner() == []

    @pytest.mark.asyncio
    async def test_set_card_logos_writes_the_canonical_id(self, wire):
        items = [{"card_id": CARD.upper(), "icon_slug": "sap"}]
        await server.set_card_logos(items, dry_run=False)
        assert wire.inner() == [("POST", f"/cards/{CARD}/logo")]

    @bad_ids
    @modes
    @pytest.mark.asyncio
    async def test_archive_cards_refuses_the_call_and_names_the_ids(self, wire, dry_run, bad):
        data = json.loads(await server.archive_cards([CARD, bad], dry_run=dry_run))
        assert data == {
            "error": "invalid_id",
            "parameter": "card_ids",
            "invalid": [bad],
            "message": f"card_ids must be UUIDs; {_CARD_HINT} Nothing was archived.",
        }
        assert wire.requests == []

    @pytest.mark.asyncio
    async def test_archive_cards_previews_and_archives_the_canonical_ids(self, wire):
        await server.archive_cards([CARD.upper()])
        assert wire.inner() == [("GET", f"/cards/{CARD}/archive-impact")]
        wire.requests.clear()
        await server.archive_cards([CARD.upper()], dry_run=False)
        assert wire.inner() == [("POST", "/cards/bulk-archive")]
        assert wire.bodies[-2] == {"card_ids": [CARD], "cascade_all_related": False}

    @bad_ids
    @modes
    @pytest.mark.asyncio
    async def test_update_risks_names_the_row(self, wire, dry_run, bad):
        rows = [{"risk_id": CARD, "title": "a"}, {"risk_id": bad, "title": "b"}]
        data = json.loads(await server.update_risks(rows, dry_run=dry_run))
        assert data == _refusal("risk_id", _RISK_HINT, index=1)
        assert wire.requests == []

    @pytest.mark.asyncio
    async def test_update_risks_writes_the_canonical_id(self, wire):
        rows = [{"risk_id": CARD.upper(), "title": "a", "linked_card_ids": [OTHER]}]
        await server.update_risks(rows, dry_run=False)
        assert wire.inner() == [("PATCH", f"/risks/{CARD}"), ("POST", f"/risks/{CARD}/cards")]

    @bad_ids
    @modes
    @pytest.mark.parametrize("action", ["assign", "remove"])
    @pytest.mark.asyncio
    async def test_assign_stakeholders_names_the_row(self, wire, action, dry_run, bad):
        op, parameter, hint = {
            "assign": ({"card_id": bad, "user_id": OTHER, "role": "r"}, "card_id", _CARD_HINT),
            "remove": (
                {"action": "remove", "stakeholder_id": bad},
                "stakeholder_id",
                "get_card_stakeholders lists the assignments of a card.",
            ),
        }[action]
        good = {"action": "remove", "stakeholder_id": CARD}
        data = json.loads(await server.assign_stakeholders([good, op], dry_run=dry_run))
        assert data == _refusal(parameter, hint, index=1)
        assert wire.requests == []

    @pytest.mark.asyncio
    async def test_assign_stakeholders_writes_the_canonical_ids(self, wire):
        ops = [
            {"card_id": CARD.upper(), "user_id": OTHER, "role": "r"},
            {"action": "remove", "stakeholder_id": OTHER.upper()},
        ]
        await server.assign_stakeholders(ops, dry_run=False)
        assert wire.inner() == [
            ("POST", f"/cards/{CARD}/stakeholders"),
            ("DELETE", f"/stakeholders/{OTHER}"),
        ]


class TestHelpers:
    """The helpers' whole answers: a caller unpacks both halves."""

    def test_an_id_is_answered_canonical_with_no_refusal(self):
        assert server._path_id("card_id", CARD.upper(), _CARD_HINT) == (CARD, None)

    def test_a_refused_id_is_answered_empty(self):
        assert server._path_id("card_id", "x", _CARD_HINT) == ("", _refusal("card_id", _CARD_HINT))

    def test_a_refused_id_names_its_row(self):
        assert server._path_id("risk_id", None, _RISK_HINT, index=3) == (
            "",
            _refusal("risk_id", _RISK_HINT, index=3),
        )

    def test_card_ids_are_split_in_the_order_given(self):
        assert server._split_card_ids(["b", CARD.upper(), None, OTHER, "a"]) == (
            [CARD, OTHER],
            ["b", None, "a"],
        )

    def test_no_card_ids_are_two_empty_lists(self):
        assert server._split_card_ids([]) == ([], [])

    def test_a_refused_logo_row(self):
        assert server._invalid_logo_card("x") == _logo_refusal("x")

    def test_a_refused_archive_call(self):
        assert server._invalid_archive_ids(["x", None]) == {
            "error": "invalid_id",
            "parameter": "card_ids",
            "invalid": ["x", None],
            "message": f"card_ids must be UUIDs; {_CARD_HINT} Nothing was archived.",
        }

    @pytest.mark.parametrize("path", ["/cards", f"/cards/{CARD}?a=1"])
    def test_a_safe_path_is_answered_as_given(self, path):
        assert api_client._check_path(path) == path


def _logo_refusal(card_id: str) -> dict:
    return {
        "card_id": card_id,
        "status": "invalid_card_id",
        "message": f"card_id must be a UUID; {_CARD_HINT}",
    }
