"""Archiving and restoring a card through ``transition_card_lifecycle``.

A card's status is ACTIVE or ARCHIVED and changes only through the backend's
archive and restore routes. The tool used to ``PATCH`` it, and offered three
values the backend has never known, which hid the card from most views.
"""

from __future__ import annotations

import json
from contextlib import ExitStack
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest

from turbo_ea_mcp import server

CARD = "3f2a6c1e-0d4b-4a77-9b1e-5c8d2e7f9a01"
OTHER = "7b9d4e20-1c3f-4d58-8a6b-0e1f2a3b4c02"
OPEN = "/mutation-batches?row_count=1"
CLOSE = "/mutation-batches/B-1/commit"


class Backend:
    """Answers by ``(method, path)``; an exception as an answer is raised."""

    def __init__(self, **answers) -> None:
        self.answers = {
            ("post", OPEN): {"id": "B-1"},
            ("post", CLOSE): {},
            **{tuple(k.split(" ", 1)): v for k, v in answers.items()},
        }
        self.calls: list[tuple] = []

    def patched(self) -> ExitStack:
        stack = ExitStack()
        for method in ("get", "post", "patch", "put", "delete"):

            async def answer(path, json=None, params=None, _method=method):
                self.calls.append((_method, path, json))
                reply = self.answers[(_method, path)]
                if isinstance(reply, Exception):
                    raise reply
                return reply

            stack.enter_context(patch.object(server.TurboEAClient, method, side_effect=answer))
        return stack

    @property
    def inner(self) -> list[tuple]:
        return [c for c in self.calls if c[1] not in (OPEN, CLOSE)]

    @property
    def summary(self) -> dict:
        assert self.calls[-1][:2] == ("post", CLOSE)
        return self.calls[-1][2]["summary"]


def _http_error(status: int, detail: object) -> httpx.HTTPStatusError:
    request = httpx.Request("POST", "http://backend/x")
    return httpx.HTTPStatusError(
        f"Client error '{status}'",
        request=request,
        response=httpx.Response(status, json={"detail": detail}, request=request),
    )


async def _run(backend: Backend, target: str, **kwargs) -> dict:
    with backend.patched():
        return json.loads(await server.transition_card_lifecycle(CARD, target, **kwargs))


@pytest.fixture(autouse=True)
def _signed_in(monkeypatch):
    monkeypatch.setattr(server, "_stdio_token", "test-token")


CHILDREN = {
    "error": "children_present",
    "message": (
        "This card has child cards, so archiving it needs a decision about them. "
        "Call archive_cards with this card's id and a child_strategy: "
        '"cascade" (archive them too), "disconnect" or "reparent".'
    ),
}


def _already(status: str) -> dict:
    return {
        "error": "already_in_status",
        "status": status,
        "message": f"This card's status is already {status}; nothing was changed.",
    }


class TestArchive:
    @pytest.mark.asyncio
    async def test_the_preview_shows_what_archive_cards_would(self):
        impact = {"child_count": 0, "related_cards": []}
        backend = Backend(
            **{
                f"get /cards/{CARD}": {"id": CARD, "status": "ACTIVE"},
                f"get /cards/{CARD}/archive-impact": impact,
            }
        )
        assert await _run(backend, "ARCHIVED") == {
            "dry_run": True,
            "would_transition": {
                "card_id": CARD,
                "target": "ARCHIVED",
                "family": "status",
                "effective_date": None,
                "status_before": "ACTIVE",
                "status_after": "ARCHIVED",
                "impact": impact,
            },
            "batch_id": "B-1",
        }
        assert backend.calls[0] == (
            "post",
            OPEN,
            {"tool_name": "transition_card_lifecycle", "dry_run": True},
        )
        assert backend.inner == [
            ("get", f"/cards/{CARD}", None),
            ("get", f"/cards/{CARD}/archive-impact", None),
        ]
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED", "status": "previewed"}

    @pytest.mark.asyncio
    async def test_the_commit_goes_through_the_archive_route(self):
        answer = {
            "requested": 1,
            "archived_card_ids": [CARD],
            "cascaded_card_ids": [],
            "skipped": [],
        }
        backend = Backend(**{"post /cards/bulk-archive": answer})
        assert await _run(backend, "ARCHIVED", dry_run=False) == {**answer, "batch_id": "B-1"}
        assert backend.inner == [
            ("post", "/cards/bulk-archive", {"card_ids": [CARD], "cascade_all_related": False})
        ]
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED"}

    @pytest.mark.asyncio
    async def test_a_parent_is_sent_to_archive_cards_on_the_preview(self):
        backend = Backend(
            **{
                f"get /cards/{CARD}": {"id": CARD, "status": "ACTIVE"},
                f"get /cards/{CARD}/archive-impact": {"child_count": 1},
            }
        )
        assert await _run(backend, "ARCHIVED") == {
            **CHILDREN,
            "card_id": CARD,
            "target": "ARCHIVED",
            "batch_id": "B-1",
        }
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED", "status": "refused"}

    @pytest.mark.asyncio
    async def test_a_parent_is_sent_to_archive_cards_on_the_commit(self):
        error = _http_error(409, {"error": "children_present", "child_count": 2})
        backend = Backend(**{"post /cards/bulk-archive": error})
        assert await _run(backend, "ARCHIVED", dry_run=False) == {
            **CHILDREN,
            "card_id": CARD,
            "target": "ARCHIVED",
            "batch_id": "B-1",
        }
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED", "status": "refused"}

    @pytest.mark.asyncio
    async def test_an_archived_card_is_refused_on_the_preview(self):
        backend = Backend(**{f"get /cards/{CARD}": {"id": CARD, "status": "ARCHIVED"}})
        data = await _run(backend, "ARCHIVED")
        assert data == {
            **_already("ARCHIVED"),
            "card_id": CARD,
            "target": "ARCHIVED",
            "batch_id": "B-1",
        }

    @pytest.mark.parametrize(
        ("reason", "refusal"),
        [
            ("already_archived", _already("ARCHIVED")),
            (
                "not_found",
                {"error": "not_found", "message": "There is no such card; nothing was changed."},
            ),
        ],
    )
    @pytest.mark.asyncio
    async def test_a_skipped_card_is_never_reported_as_archived(self, reason, refusal):
        answer = {
            "requested": 1,
            "archived_card_ids": [],
            "cascaded_card_ids": [],
            "skipped": [{"card_id": CARD, "reason": reason}],
        }
        backend = Backend(**{"post /cards/bulk-archive": answer})
        assert await _run(backend, "ARCHIVED", dry_run=False) == {
            **refusal,
            "card_id": CARD,
            "target": "ARCHIVED",
            "batch_id": "B-1",
        }
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED", "status": "refused"}


class TestRestore:
    @pytest.mark.asyncio
    async def test_the_preview_names_the_cards_archived_with_it(self):
        impact = {"passengers": [{"id": "p", "name": "P"}]}
        backend = Backend(
            **{
                f"get /cards/{CARD}": {"id": CARD, "status": "ARCHIVED"},
                f"get /cards/{CARD}/restore-impact": impact,
            }
        )
        data = await _run(backend, "ACTIVE")
        assert data["would_transition"] == {
            "card_id": CARD,
            "target": "ACTIVE",
            "family": "status",
            "effective_date": None,
            "status_before": "ARCHIVED",
            "status_after": "ACTIVE",
            "impact": impact,
        }

    @pytest.mark.asyncio
    async def test_the_commit_goes_through_the_restore_route(self):
        answer = {"primary": {"id": CARD}, "restored_passenger_ids": []}
        backend = Backend(**{f"post /cards/{CARD}/restore": answer})
        assert await _run(backend, "ACTIVE", dry_run=False) == {**answer, "batch_id": "B-1"}
        assert backend.inner == [("post", f"/cards/{CARD}/restore", {})]

    @pytest.mark.asyncio
    async def test_an_active_card_is_refused_on_the_preview(self):
        backend = Backend(**{f"get /cards/{CARD}": {"id": CARD, "status": "ACTIVE"}})
        data = await _run(backend, "ACTIVE")
        assert (data["error"], data["status"]) == ("already_in_status", "ACTIVE")

    @pytest.mark.asyncio
    async def test_an_active_card_is_refused_on_the_commit(self):
        error = _http_error(400, "Card is not archived")
        backend = Backend(**{f"post /cards/{CARD}/restore": error})
        assert await _run(backend, "ACTIVE", dry_run=False) == {
            **_already("ACTIVE"),
            "card_id": CARD,
            "target": "ACTIVE",
            "batch_id": "B-1",
        }


class TestStatusErrors:
    @pytest.mark.parametrize("target", ["ACTIVE", "ARCHIVED"])
    @pytest.mark.asyncio
    async def test_a_missing_archive_permission_is_pending(self, target):
        path = {"ACTIVE": f"/cards/{CARD}/restore", "ARCHIVED": "/cards/bulk-archive"}[target]
        error = httpx.HTTPStatusError(
            "Client error '403 Forbidden'",
            request=httpx.Request("POST", "http://backend/x"),
            response=httpx.Response(403),
        )
        backend = Backend(**{f"post {path}": error})
        data = await _run(backend, target, dry_run=False)
        assert (data["status"], data["reason"]) == ("pending", "missing_permission")

    @pytest.mark.parametrize(
        ("target", "status", "detail"),
        [
            ("ARCHIVED", 409, "conflict"),
            ("ARCHIVED", 409, {"error": "something_else"}),
            ("ARCHIVED", 400, "Card is not archived"),
            ("ARCHIVED", 500, {"error": "children_present"}),
            ("ACTIVE", 400, "something else"),
            ("ACTIVE", 404, "Card not found"),
        ],
    )
    @pytest.mark.asyncio
    async def test_any_other_refusal_is_raised_as_it_came(self, target, status, detail):
        path = {"ACTIVE": f"/cards/{CARD}/restore", "ARCHIVED": "/cards/bulk-archive"}[target]
        backend = Backend(**{f"post {path}": _http_error(status, detail)})
        with pytest.raises(httpx.HTTPStatusError):
            await _run(backend, target, dry_run=False)

    @pytest.mark.parametrize("dry_run", [True, False])
    @pytest.mark.parametrize(
        ("target", "phase"),
        [("PHASING_IN", "phaseIn"), ("PHASING_OUT", "phaseOut"), ("END_OF_LIFE", "endOfLife")],
    )
    @pytest.mark.asyncio
    async def test_a_phase_written_as_a_status_names_the_phase(self, target, phase, dry_run):
        backend = Backend()
        assert await _run(backend, target, dry_run=dry_run) == {
            "error": "invalid_target",
            "message": (
                f"'{target}' is a lifecycle phase, not a card status. "
                f"Call again with target='{phase}' to set that phase's date."
            ),
            "use_target": phase,
        }
        assert backend.calls == []

    @pytest.mark.asyncio
    async def test_an_unknown_target_lists_the_two_statuses(self):
        backend = Backend()
        assert await _run(backend, "bogus") == {
            "error": "invalid_target",
            "message": (
                "target='bogus' is not recognised. "
                "Approval: ['approve', 'reject', 'reset']. "
                "Phase: ['active', 'endOfLife', 'phaseIn', 'phaseOut', 'plan']. "
                "Status: ['ACTIVE', 'ARCHIVED']."
            ),
        }
        assert backend.calls == []


class TestUpdateCardsBulkRefusesStatus:
    @pytest.mark.parametrize("dry_run", [True, False])
    @pytest.mark.parametrize("status", ["ARCHIVED", None])
    @pytest.mark.asyncio
    async def test_before_any_request(self, status, dry_run):
        backend = Backend()
        rows = [{"card_id": CARD, "name": "n"}, {"card_id": CARD, "status": status}]
        with backend.patched():
            data = json.loads(await server.update_cards_bulk(rows, dry_run=dry_run))
        assert data == {
            "error": "status_not_updatable",
            "index": 1,
            "card_id": CARD,
            "message": (
                "A card's status is not a field to update. Archive cards with "
                "archive_cards, and restore one with transition_card_lifecycle "
                "target='ACTIVE'. Nothing was changed."
            ),
        }
        assert backend.calls == []


class TestDocstrings:
    """What an agent reads names only the statuses the backend knows."""

    @pytest.mark.parametrize(
        "tool", ["search_cards", "transition_card_lifecycle", "update_cards_bulk"]
    )
    def test_no_tool_offers_an_unknown_status(self, tool):
        description = server.mcp._tool_manager.get_tool(tool).description
        for value in ("PHASING_IN", "PHASING_OUT", "END_OF_LIFE"):
            assert value not in description


def _client(**answers) -> SimpleNamespace:
    """A client whose ``get`` answers by path; an unlisted path is a KeyError."""
    paths = {k.removeprefix("get "): v for k, v in answers.items()}

    async def get(path):
        return paths[path]

    return SimpleNamespace(get=get)


class TestTransitionFamily:
    """The helper's whole answer, so that neither half of the pair can drift."""

    @pytest.mark.parametrize(
        ("target", "family"),
        [
            ("approve", "approval"),
            ("reject", "approval"),
            ("reset", "approval"),
            ("plan", "lifecycle_phase"),
            ("phaseIn", "lifecycle_phase"),
            ("active", "lifecycle_phase"),
            ("phaseOut", "lifecycle_phase"),
            ("endOfLife", "lifecycle_phase"),
            ("ACTIVE", "status"),
            ("ARCHIVED", "status"),
        ],
    )
    def test_a_known_target_has_a_family_and_no_refusal(self, target, family):
        assert server._transition_family(target) == (family, None)

    def test_a_phase_written_as_a_status_has_no_family(self):
        assert server._transition_family("PHASING_OUT") == (
            "",
            {
                "error": "invalid_target",
                "message": (
                    "'PHASING_OUT' is a lifecycle phase, not a card status. "
                    "Call again with target='phaseOut' to set that phase's date."
                ),
                "use_target": "phaseOut",
            },
        )

    def test_an_unknown_target_has_no_family(self):
        assert server._transition_family("bogus") == (
            "",
            {
                "error": "invalid_target",
                "message": (
                    "target='bogus' is not recognised. "
                    "Approval: ['approve', 'reject', 'reset']. "
                    "Phase: ['active', 'endOfLife', 'phaseIn', 'phaseOut', 'plan']. "
                    "Status: ['ACTIVE', 'ARCHIVED']."
                ),
            },
        )

    @pytest.mark.asyncio
    async def test_the_preview_of_a_phase_names_its_family(self):
        backend = Backend(**{f"get /cards/{CARD}": {"id": CARD, "lifecycle": {}}})
        data = await _run(backend, "phaseOut", effective_date="2027-01-01")
        assert data["would_transition"]["family"] == "lifecycle_phase"


class TestStatusPreviewHelper:
    IMPACT = {"child_count": 0, "related_cards": []}

    async def _preview(self, card, target, impact=None):
        client = _client(
            **{
                f"get /cards/{CARD}": card,
                f"get /cards/{CARD}/archive-impact": impact,
                f"get /cards/{CARD}/restore-impact": impact,
            }
        )
        return await server._status_preview(client, CARD, target)

    @pytest.mark.parametrize("card", [None, [], "text", {}])
    @pytest.mark.parametrize("target", ["ARCHIVED", "ACTIVE"])
    @pytest.mark.asyncio
    async def test_an_answer_without_a_status_leaves_it_unknown(self, card, target):
        assert await self._preview(card, target, self.IMPACT) == (
            {"status_before": None, "status_after": target, "impact": self.IMPACT},
            None,
        )

    @pytest.mark.parametrize("impact", [None, [], ["child_count"], {}])
    @pytest.mark.asyncio
    async def test_an_impact_without_a_child_count_is_shown_as_it_came(self, impact):
        assert await self._preview({"status": "ACTIVE"}, "ARCHIVED", impact) == (
            {"status_before": "ACTIVE", "status_after": "ARCHIVED", "impact": impact},
            None,
        )

    @pytest.mark.asyncio
    async def test_a_parent_gives_no_preview_fields(self):
        assert await self._preview({"status": "ACTIVE"}, "ARCHIVED", {"child_count": 1}) == (
            {},
            CHILDREN,
        )

    @pytest.mark.parametrize("status", ["ACTIVE", "ARCHIVED"])
    @pytest.mark.asyncio
    async def test_a_card_already_there_gives_no_preview_fields(self, status):
        assert await self._preview({"status": status}, status) == ({}, _already(status))


class TestArchiveSkipRefusal:
    @pytest.mark.parametrize(
        "data", [None, [], "text", {}, {"skipped": []}, {"archived_card_ids": [CARD]}]
    )
    def test_an_answer_that_skipped_nothing_is_no_refusal(self, data):
        assert server._archive_skip_refusal(data) is None

    @pytest.mark.asyncio
    async def test_an_answer_that_is_no_object_is_handed_on(self):
        backend = Backend(**{"post /cards/bulk-archive": ["ok"]})
        assert await _run(backend, "ARCHIVED", dry_run=False) == ["ok"]
        assert backend.summary == {"card_id": CARD, "target": "ARCHIVED"}


class TestStatusRefusal:
    def test_an_error_without_a_response_is_no_refusal(self):
        assert server._status_refusal(RuntimeError("x"), "ACTIVE") is None

    def test_children_present(self):
        error = _http_error(409, {"error": "children_present"})
        assert server._status_refusal(error, "ARCHIVED") == CHILDREN

    def test_not_archived(self):
        error = _http_error(400, "Card is not archived")
        assert server._status_refusal(error, "ACTIVE") == _already("ACTIVE")


class TestArchiveBody:
    """The body of ``POST /cards/bulk-archive``, for both tools that send it."""

    CASES = [
        ({}, {"cascade_all_related": False}),
        ({"reason": "old"}, {"cascade_all_related": False, "reason": "old"}),
        (
            {"child_strategy": "disconnect"},
            {"cascade_all_related": False, "child_strategy": "disconnect"},
        ),
        (
            {"child_strategy": "cascade", "reason": "old", "cascade_all_related": True},
            {"cascade_all_related": True, "child_strategy": "cascade", "reason": "old"},
        ),
    ]

    @pytest.mark.parametrize(("arguments", "body"), CASES)
    def test_the_helper_names_only_what_was_given(self, arguments, body):
        assert server._archive_payload([CARD], **arguments) == {"card_ids": [CARD], **body}

    @pytest.mark.parametrize(("arguments", "body"), CASES)
    @pytest.mark.asyncio
    async def test_archive_cards_sends_it(self, arguments, body):
        backend = Backend(**{"post /cards/bulk-archive": {"archived_card_ids": [CARD]}})
        with backend.patched():
            await server.archive_cards([CARD], dry_run=False, **arguments)
        assert backend.inner == [("post", "/cards/bulk-archive", {"card_ids": [CARD], **body})]

    @pytest.mark.asyncio
    async def test_the_preview_shows_each_card_with_its_impact(self):
        impacts = {CARD: {"child_count": 2}, OTHER: {"child_count": 0}}
        backend = Backend(
            **{f"get /cards/{cid}/archive-impact": impact for cid, impact in impacts.items()}
        )
        backend.answers[("post", "/mutation-batches?row_count=2")] = {"id": "B-1"}
        with backend.patched():
            data = json.loads(await server.archive_cards([CARD, OTHER], reason="old"))
        assert data == {
            "dry_run": True,
            "results": [
                {"card_id": CARD, "impact": {"child_count": 2}},
                {"card_id": OTHER, "impact": {"child_count": 0}},
            ],
            "would_archive": 2,
            "would_send": {
                "card_ids": [CARD, OTHER],
                "cascade_all_related": False,
                "reason": "old",
            },
            "batch_id": "B-1",
        }

    @pytest.mark.asyncio
    async def test_the_impacts_helper_pairs_each_card_with_its_answer(self):
        client = _client(**{f"get /cards/{CARD}/archive-impact": {"child_count": 2}})
        assert await server._archive_impacts(client, [CARD]) == [
            {"card_id": CARD, "impact": {"child_count": 2}}
        ]


class TestStatusUpdateProblem:
    def test_rows_without_a_status_pass(self):
        assert server._status_update_problem([{"card_id": CARD, "name": "n"}]) is None

    def test_the_first_row_with_one_is_named(self):
        rows = [{"card_id": OTHER}, {"status": "ACTIVE"}, {"card_id": CARD, "status": "ACTIVE"}]
        problem = server._status_update_problem(rows)
        assert (problem["index"], problem["card_id"]) == (1, None)
