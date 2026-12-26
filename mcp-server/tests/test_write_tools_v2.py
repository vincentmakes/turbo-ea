"""Tests for Sprint-3/4/5 MCP write tools and Sprint-2 rollback.

These follow the same `_patched_post_batch_aware` / `AsyncMock` pattern
as the existing write-tool tests — open-batch / underlying-write /
commit-batch get routed by path so each test can assert on the
underlying-write call specifically.
"""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from turbo_ea_mcp import server

ADR_ID = "00000000-0000-4000-8000-0000000000a1"
BATCH_ID = "00000000-0000-4000-8000-0000000000b7"
CARD_1 = "00000000-0000-4000-8000-0000000000c1"
CARD_2 = "00000000-0000-4000-8000-0000000000c2"
CARD_9 = "00000000-0000-4000-8000-0000000000c9"
DIAGRAM_ID = "00000000-0000-4000-8000-0000000000d1"
RISK_ID = "00000000-0000-4000-8000-000000000051"
STAKEHOLDER_ID = "00000000-0000-4000-8000-0000000000e1"


@pytest.fixture
def fake_token(monkeypatch):
    monkeypatch.setattr(server, "_stdio_token", "test-token")
    yield "test-token"


def _parse(s: str) -> dict | list:
    return json.loads(s)


def _route_writes_through_batch(
    *,
    write_responses: dict[str, object] | None = None,
    patch_responses: dict[str, object] | None = None,
    get_responses: dict[str, object] | None = None,
    batch_id: str = "B-001",
    confirm_token: str | None = None,
):
    """Build POST/GET/PATCH side-effect routers that handle the
    open / write / commit sequence and let tests stub responses by
    path prefix."""
    write_responses = write_responses or {}
    patch_responses = patch_responses or {}
    get_responses = get_responses or {}
    post_calls: list[tuple[str, dict | None]] = []
    patch_calls: list[tuple[str, dict | None]] = []
    get_calls: list[tuple[str, dict | None]] = []

    async def post_router(path, json=None):
        post_calls.append((path, json))
        if path.startswith("/mutation-batches/") and path.endswith("/commit"):
            return {"id": batch_id, "committed_at": "now"}
        if path.startswith("/mutation-batches"):
            resp = {"id": batch_id, "dry_run": (json or {}).get("dry_run", False)}
            if confirm_token:
                resp["confirm_token"] = confirm_token
            return resp
        for prefix, body in write_responses.items():
            if path.startswith(prefix):
                return body
        return {}

    async def patch_router(path, json=None):
        patch_calls.append((path, json))
        for prefix, body in patch_responses.items():
            if path.startswith(prefix):
                return body
        return {}

    async def get_router(path, params=None):
        get_calls.append((path, params))
        for prefix, body in get_responses.items():
            if path.startswith(prefix):
                return body
        return {}

    return (
        post_router,
        patch_router,
        get_router,
        {"post": post_calls, "patch": patch_calls, "get": get_calls},
    )


class TestUpdateCardsBulk:
    @pytest.mark.asyncio
    async def test_groups_by_patch_and_dispatches(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={
                "/cards/bulk": {
                    "dry_run": True,
                    "results": [
                        {
                            "row_index": 0,
                            "card_id": "c1",
                            "status": "would_update",
                            "before": {"name": "Old"},
                            "after": {"name": "New"},
                        }
                    ],
                    "would_update": 1,
                }
            }
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            out = await server.update_cards_bulk(
                updates=[
                    {"card_id": "c1", "name": "New"},
                    {"card_id": "c2", "name": "New"},  # same patch → same group
                    {"card_id": "c3", "description": "Hi"},  # different patch
                ]
            )
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["batch_id"] == "B-001"
        # Two PATCH calls (two patch groups)
        assert len(calls["patch"]) == 2

    @pytest.mark.asyncio
    async def test_strict_attributes_propagated(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={"/cards/bulk": {"dry_run": True, "results": []}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            await server.update_cards_bulk(
                updates=[{"card_id": "c1", "attributes": {"k": "v"}}],
                strict_attributes=True,
            )
        # Find the PATCH call and confirm strict_attributes landed in the
        # patch payload (alongside the actual fields).
        path, body = calls["patch"][0]
        assert path == "/cards/bulk"
        assert body["updates"]["strict_attributes"] is True

    @pytest.mark.asyncio
    async def test_missing_card_id_rejected(self, fake_token):
        out = await server.update_cards_bulk(updates=[{"name": "missing card_id"}])
        data = _parse(out)
        assert data["error"] == "missing_card_id"


class TestArchiveCards:
    @pytest.mark.asyncio
    async def test_dry_run_aggregates_impacts(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            get_responses={
                f"/cards/{CARD_1}/archive-impact": {
                    "child_count": 1,
                    "children": [{"id": "kid"}],
                },
                f"/cards/{CARD_2}/archive-impact": {"child_count": 0},
            }
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.archive_cards(card_ids=[CARD_1, CARD_2])
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["would_archive"] == 2
        ids = [r["card_id"] for r in data["results"]]
        assert ids == [CARD_1, CARD_2]

    @pytest.mark.asyncio
    async def test_commit_calls_bulk_archive(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            write_responses={
                "/cards/bulk-archive": {
                    "requested": 2,
                    "archived_card_ids": [CARD_1, CARD_2],
                    "cascaded_card_ids": [],
                    "skipped": [],
                }
            }
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.archive_cards(
                card_ids=[CARD_1, CARD_2], dry_run=False, reason="test"
            )
        data = _parse(out)
        assert data["batch_id"] == "B-001"
        assert "archived_card_ids" in data
        # Look at the bulk-archive POST specifically.
        bulk_calls = [c for c in calls["post"] if c[0] == "/cards/bulk-archive"]
        assert len(bulk_calls) == 1
        assert bulk_calls[0][1]["card_ids"] == [CARD_1, CARD_2]
        assert bulk_calls[0][1]["reason"] == "test"


class TestAdrTools:
    @pytest.mark.asyncio
    async def test_create_adr_dry_run_shows_translated_payload(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_adr(
                title="Use Postgres",
                sections=[
                    {"heading": "Context", "body": "We need a database."},
                    {"heading": "Alternatives Considered", "body": "MySQL."},
                ],
            )
        # A preview posts no ADR: only its own dry-run batch, opened and closed.
        assert calls["post"] == [
            ("/mutation-batches?row_count=1", {"tool_name": "create_adr", "dry_run": True}),
            ("/mutation-batches/B-001/commit", {"summary": {"status": "previewed"}}),
        ]
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["batch_id"] == "B-001"
        # The preview is the exact backend payload — sections are already
        # mapped onto the stored columns (#800).
        assert data["would_create"]["title"] == "Use Postgres"
        assert data["would_create"]["context"] == "We need a database."
        assert data["would_create"]["alternatives_considered"] == "MySQL."
        assert "sections" not in data["would_create"]

    @pytest.mark.asyncio
    async def test_create_adr_commit_sends_backend_fields(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            write_responses={"/adr": {"id": "ADR-1", "title": "x"}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_adr(
                title="x",
                sections=[
                    {"heading": "context", "body": "ctx"},
                    {"heading": "Decision", "body": "dec"},
                ],
                linked_card_ids=["c1", "c2"],
                related_adr_ids=["ADR-000"],
                dry_run=False,
            )
        data = _parse(out)
        assert data["id"] == "ADR-1"
        assert data["batch_id"] == "B-001"
        adr_calls = [c for c in calls["post"] if c[0] == "/adr"]
        assert len(adr_calls) == 1
        body = adr_calls[0][1]
        assert body["context"] == "ctx"
        assert body["decision"] == "dec"
        assert body["linked_card_ids"] == ["c1", "c2"]
        assert body["related_decisions"] == ["ADR-000"]
        assert "sections" not in body
        assert "related_adr_ids" not in body

    @pytest.mark.asyncio
    async def test_create_adr_rejects_unknown_heading(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out = await server.create_adr(
                title="x",
                sections=[{"heading": "Rationale", "body": "b"}],
                dry_run=False,
            )
        post_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "unknown_heading"
        assert data["heading"] == "Rationale"
        assert "Alternatives Considered" in data["supported_headings"]

    @pytest.mark.asyncio
    async def test_create_adr_rejects_workflow_status(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out = await server.create_adr(
                title="x",
                sections=[{"heading": "Context", "body": "b"}],
                status="in_review",
                dry_run=False,
            )
        post_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "invalid_status"

    @pytest.mark.asyncio
    async def test_create_adr_concatenates_repeated_headings(self, fake_token):
        with patch.object(server.TurboEAClient, "post", AsyncMock()):
            out = await server.create_adr(
                title="x",
                sections=[
                    {"heading": "Context", "body": "First."},
                    {"heading": "context", "body": "Second."},
                ],
            )
        data = _parse(out)
        assert data["would_create"]["context"] == "First.\n\nSecond."

    @pytest.mark.asyncio
    async def test_update_adr_commit_sends_backend_fields(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={f"/adr/{ADR_ID}": {"id": ADR_ID, "title": "x"}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            out = await server.update_adr(
                adr_id=ADR_ID,
                sections=[{"heading": "Consequences", "body": "cons"}],
                linked_card_ids=[],
                dry_run=False,
            )
        data = _parse(out)
        assert data["batch_id"] == "B-001"
        assert len(calls["patch"]) == 1
        body = calls["patch"][0][1]
        assert body["consequences"] == "cons"
        # Empty list means "remove all links" and must survive translation.
        assert body["linked_card_ids"] == []
        assert "sections" not in body

    @pytest.mark.asyncio
    async def test_update_adr_dry_run_shows_translated_payload(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()
        patch_mock = AsyncMock()  # must not be called
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", patch_mock),
        ):
            out = await server.update_adr(
                adr_id=ADR_ID,
                sections=[{"heading": "alternatives_considered", "body": "alt"}],
            )
        patch_mock.assert_not_called()
        assert calls["post"] == [
            ("/mutation-batches?row_count=1", {"tool_name": "update_adr", "dry_run": True}),
            (
                "/mutation-batches/B-001/commit",
                {"summary": {"adr_id": ADR_ID, "status": "previewed"}},
            ),
        ]
        assert _parse(out) == {
            "dry_run": True,
            "adr_id": ADR_ID,
            "would_update": {"alternatives_considered": "alt"},
            "batch_id": "B-001",
        }

    @pytest.mark.asyncio
    async def test_update_adr_rejects_signed_status(self, fake_token):
        patch_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "patch", patch_mock):
            out = await server.update_adr(adr_id=ADR_ID, status="signed", dry_run=False)
        patch_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "invalid_status"
        assert "sign_adr" in data["message"]

    @pytest.mark.asyncio
    async def test_update_adr_rejects_unknown_status(self, fake_token):
        patch_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "patch", patch_mock):
            out = await server.update_adr(adr_id=ADR_ID, status="accepted", dry_run=False)
        patch_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "unknown_status"

    @pytest.mark.asyncio
    async def test_sign_adr_403_returns_pending_deep_link(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()

        async def raising(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise _status_error(403, {"detail": "Not enough permissions"})

        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=raising)):
            out = await server.sign_adr(adr_id=ADR_ID, dry_run=False)
        data = _parse(out)
        assert data["status"] == "pending"
        assert data["reason"] == "missing_adr_sign_permission"
        assert data["deep_link"] == f"/ea-delivery/adr/{ADR_ID}?action=sign"
        assert data["batch_id"] == "B-001"
        # The attempt is still a closed batch in the audit log.
        assert calls["post"][-1] == (
            "/mutation-batches/B-001/commit",
            {"summary": {"adr_id": ADR_ID, "status": "pending"}},
        )


class TestTransitionLifecycle:
    @pytest.mark.asyncio
    async def test_approve_action_posts(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch(
            write_responses={f"/cards/{CARD_1}/approval-status": {"approval_status": "APPROVED"}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.transition_card_lifecycle(
                card_id=CARD_1, target="approve", dry_run=False
            )
        writes = [c for c in calls["post"] if not c[0].startswith("/mutation-batches")]
        assert writes == [(f"/cards/{CARD_1}/approval-status?action=approve", None)]
        assert _parse(out) == {"approval_status": "APPROVED", "batch_id": "B-001"}

    @pytest.mark.asyncio
    async def test_phase_target_merges_lifecycle(self, fake_token):
        # PATCH /cards/{id} replaces the whole lifecycle JSONB — the tool
        # must read-merge-write with the canonical phase→date keys, not
        # send a `{"phase": ...}` dict that wipes existing dates.
        get_mock = AsyncMock(
            return_value={
                "id": CARD_1,
                "lifecycle": {"plan": "2025-01-01", "active": "2025-06-01"},
            }
        )
        patch_mock = AsyncMock(return_value={"id": CARD_1})
        with (
            patch.object(server.TurboEAClient, "get", get_mock),
            patch.object(server.TurboEAClient, "patch", patch_mock),
            patch.object(
                server.TurboEAClient,
                "post",
                AsyncMock(side_effect=_route_writes_through_batch()[0]),
            ),
        ):
            await server.transition_card_lifecycle(
                card_id=CARD_1,
                target="phaseOut",
                effective_date="2026-12-31",
                dry_run=False,
            )
        path = patch_mock.call_args[0][0]
        body = patch_mock.call_args[1]["json"]
        assert path == f"/cards/{CARD_1}"
        assert body["lifecycle"] == {
            "plan": "2025-01-01",
            "active": "2025-06-01",
            "phaseOut": "2026-12-31",
        }

    @pytest.mark.asyncio
    async def test_phase_target_defaults_effective_date_to_today(self, fake_token):
        get_mock = AsyncMock(return_value={"id": CARD_1, "lifecycle": {}})
        patch_mock = AsyncMock(return_value={"id": CARD_1})
        with (
            patch.object(server.TurboEAClient, "get", get_mock),
            patch.object(server.TurboEAClient, "patch", patch_mock),
            patch.object(
                server.TurboEAClient,
                "post",
                AsyncMock(side_effect=_route_writes_through_batch()[0]),
            ),
        ):
            await server.transition_card_lifecycle(card_id=CARD_1, target="active", dry_run=False)
        body = patch_mock.call_args[1]["json"]
        # ISO date, not a phase marker
        assert len(body["lifecycle"]["active"]) == 10
        assert body["lifecycle"]["active"].count("-") == 2

    @pytest.mark.asyncio
    async def test_plan_is_a_valid_phase_target(self, fake_token):
        get_mock = AsyncMock(return_value={"id": CARD_1, "lifecycle": {}})
        patch_mock = AsyncMock(return_value={"id": CARD_1})
        with (
            patch.object(server.TurboEAClient, "get", get_mock),
            patch.object(server.TurboEAClient, "patch", patch_mock),
            patch.object(
                server.TurboEAClient,
                "post",
                AsyncMock(side_effect=_route_writes_through_batch()[0]),
            ),
        ):
            out = await server.transition_card_lifecycle(
                card_id=CARD_1, target="plan", effective_date="2026-01-01", dry_run=False
            )
        data = _parse(out)
        assert "error" not in data
        assert patch_mock.call_args[1]["json"]["lifecycle"]["plan"] == "2026-01-01"

    @pytest.mark.asyncio
    async def test_phase_dry_run_shows_before_and_after(self, fake_token):
        get_mock = AsyncMock(return_value={"id": CARD_1, "lifecycle": {"plan": "2025-01-01"}})
        patch_mock = AsyncMock()
        with (
            patch.object(server.TurboEAClient, "get", get_mock),
            patch.object(server.TurboEAClient, "patch", patch_mock),
            patch.object(
                server.TurboEAClient,
                "post",
                AsyncMock(side_effect=_route_writes_through_batch()[0]),
            ),
        ):
            out = await server.transition_card_lifecycle(
                card_id=CARD_1, target="active", effective_date="2026-03-01"
            )
        patch_mock.assert_not_called()
        assert _parse(out) == {
            "dry_run": True,
            "would_transition": {
                "card_id": CARD_1,
                "target": "active",
                "family": "lifecycle_phase",
                "effective_date": "2026-03-01",
                "lifecycle_before": {"plan": "2025-01-01"},
                "lifecycle_after": {"plan": "2025-01-01", "active": "2026-03-01"},
            },
            "batch_id": "B-001",
        }

    @pytest.mark.asyncio
    async def test_invalid_target_rejected(self, fake_token):
        out = await server.transition_card_lifecycle(card_id=CARD_1, target="bogus")
        data = _parse(out)
        assert data["error"] == "invalid_target"


def _status_error(status: int, body: object) -> httpx.HTTPStatusError:
    """An error as ``api_client`` raises it: the backend's JSON body on the
    response, its detail appended to the message."""
    request = httpx.Request("POST", "http://backend/api/v1/cards/c1/approval-status")
    response = httpx.Response(status, json=body, request=request)
    return httpx.HTTPStatusError(
        f"Client error '{status}'\nBackend detail: {json.dumps(body)}",
        request=request,
        response=response,
    )


_BLOCKERS = {
    "missing_relations": [],
    "missing_tag_groups": [],
    "missing_required_fields": [
        {"key": "businessCriticality", "label": "Business Criticality", "section": "Business"}
    ],
    "data_quality": {"score": 42, "minimum": 70},
}


def _commit_summary(calls: dict) -> dict:
    """The summary the batch was closed with."""
    path, body = calls["post"][-1]
    assert path == "/mutation-batches/B-001/commit"
    return body["summary"]


class TestApprovalGate:
    """The approve target asks the backend's approval gate on the preview and
    turns its refusal on commit into a structured ``approval_refused``."""

    @pytest.mark.asyncio
    async def test_dry_run_refused_by_the_gate(self, fake_token):
        post, _patch, get, calls = _route_writes_through_batch(
            get_responses={
                f"/cards/{CARD_1}/approval-readiness": {
                    "can_approve": False,
                    "code": "approval_blocked_policy",
                    "blockers": _BLOCKERS,
                }
            }
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.transition_card_lifecycle(card_id=CARD_1, target="approve")
        assert _parse(out) == {
            "error": "approval_refused",
            "detail": {"code": "approval_blocked_policy", **_BLOCKERS},
            "card_id": CARD_1,
            "target": "approve",
            "dry_run": True,
            "batch_id": "B-001",
        }
        assert calls["get"] == [(f"/cards/{CARD_1}/approval-readiness", None)]
        # Nothing but the batch open and close was posted.
        assert [p for p, _ in calls["post"] if not p.startswith("/mutation-batches")] == []
        assert _commit_summary(calls) == {
            "card_id": CARD_1,
            "target": "approve",
            "status": "refused",
        }

    @pytest.mark.asyncio
    async def test_dry_run_passing_gate_is_marked_checked(self, fake_token):
        post, _patch, get, calls = _route_writes_through_batch(
            get_responses={
                f"/cards/{CARD_1}/approval-readiness": {
                    "can_approve": True,
                    "code": None,
                    "blockers": {**_BLOCKERS, "missing_required_fields": [], "data_quality": None},
                }
            }
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.transition_card_lifecycle(card_id=CARD_1, target="approve")
        assert _parse(out) == {
            "dry_run": True,
            "would_transition": {
                "card_id": CARD_1,
                "target": "approve",
                "family": "approval",
                "effective_date": None,
                "gate_checked": True,
            },
            "batch_id": "B-001",
        }
        assert _commit_summary(calls) == {
            "card_id": CARD_1,
            "target": "approve",
            "status": "previewed",
        }

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "answer",
        [
            _status_error(404, {"detail": "Not Found"}),
            RuntimeError("connection refused"),
        ],
        ids=["older-backend-404", "any-error"],
    )
    async def test_dry_run_falls_back_when_the_gate_cannot_be_read(self, fake_token, answer):
        post, _patch, _get, calls = _route_writes_through_batch()
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=answer)),
        ):
            out = await server.transition_card_lifecycle(card_id=CARD_1, target="approve")
        assert _parse(out) == {
            "dry_run": True,
            "would_transition": {
                "card_id": CARD_1,
                "target": "approve",
                "family": "approval",
                "effective_date": None,
                "gate_checked": False,
            },
            "batch_id": "B-001",
        }
        assert _commit_summary(calls)["status"] == "previewed"

    @pytest.mark.asyncio
    async def test_dry_run_falls_back_on_an_answer_without_can_approve(self, fake_token):
        post, _patch, get, _calls = _route_writes_through_batch(
            get_responses={
                f"/cards/{CARD_1}/approval-readiness": {"code": "approval_blocked_policy"}
            }
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.transition_card_lifecycle(card_id=CARD_1, target="approve")
        assert _parse(out)["would_transition"]["gate_checked"] is False

    @pytest.mark.asyncio
    @pytest.mark.parametrize("target", ["reject", "reset"])
    async def test_reject_and_reset_previews_do_not_ask_the_gate(self, fake_token, target):
        post, _patch, _get, _calls = _route_writes_through_batch()
        get_mock = AsyncMock()
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", get_mock),
        ):
            out = await server.transition_card_lifecycle(card_id=CARD_1, target=target)
        get_mock.assert_not_called()
        assert "gate_checked" not in _parse(out)["would_transition"]

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "code", ["approval_blocked_mandatory_missing", "approval_blocked_policy"]
    )
    async def test_commit_refused_by_the_gate(self, fake_token, code):
        post, _patch, _get, calls = _route_writes_through_batch()
        detail = {
            "code": code,
            **_BLOCKERS,
            "missing_tag_groups": [{"id": "g1", "name": "Hosting"}],
        }

        async def refusing(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise _status_error(400, {"detail": detail})

        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=refusing)):
            out = await server.transition_card_lifecycle(
                card_id=CARD_1, target="approve", dry_run=False
            )
        assert _parse(out) == {
            "error": "approval_refused",
            "detail": detail,
            "card_id": CARD_1,
            "target": "approve",
            "batch_id": "B-001",
        }
        assert _commit_summary(calls) == {
            "card_id": CARD_1,
            "target": "approve",
            "status": "refused",
        }

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "body",
        [
            {"detail": {"code": "invalid_action"}},
            {"detail": "Invalid action"},
        ],
        ids=["other-code", "plain-detail"],
    )
    async def test_commit_any_other_400_still_raises(self, fake_token, body):
        post, _patch, _get, _calls = _route_writes_through_batch()
        error = _status_error(400, body)

        async def refusing(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise error

        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=refusing)),
            pytest.raises(httpx.HTTPStatusError) as raised,
        ):
            await server.transition_card_lifecycle(card_id=CARD_1, target="approve", dry_run=False)
        assert raised.value is error

    @pytest.mark.asyncio
    async def test_commit_403_is_still_pending(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()

        async def forbidden(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise _status_error(403, {"detail": "Not enough permissions"})

        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=forbidden)):
            out = await server.transition_card_lifecycle(
                card_id=CARD_1, target="approve", dry_run=False
            )
        assert _parse(out) == {
            "status": "pending",
            "reason": "missing_permission",
            "deep_link": f"/cards/{CARD_1}?tab=approval",
            "target": "approve",
            "batch_id": "B-001",
        }
        assert _commit_summary(calls) == {
            "card_id": CARD_1,
            "target": "approve",
            "status": "pending",
        }

    @pytest.mark.asyncio
    async def test_a_gate_code_on_a_status_write_is_not_an_approval_refusal(self, fake_token):
        # Only the approval family maps the gate's codes; a restore that
        # (hypothetically) answered one is raised like any other 400.
        post, _patch, _get, _calls = _route_writes_through_batch()
        error = _status_error(400, {"detail": {"code": "approval_blocked_policy"}})

        async def refusing(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            assert path == f"/cards/{CARD_1}/restore"
            raise error

        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=refusing)),
            pytest.raises(httpx.HTTPStatusError),
        ):
            await server.transition_card_lifecycle(card_id=CARD_1, target="ACTIVE", dry_run=False)

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", [409, 500])
    async def test_commit_gate_code_on_another_status_still_raises(self, fake_token, status):
        # Only a 400 is the gate's refusal: the same detail on a 409 or a 500
        # is raised as it came, never turned into ``approval_refused``.
        post, _patch, _get, calls = _route_writes_through_batch()
        error = _status_error(status, {"detail": {"code": "approval_blocked_policy", **_BLOCKERS}})

        async def refusing(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise error

        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=refusing)),
            pytest.raises(httpx.HTTPStatusError) as raised,
        ):
            await server.transition_card_lifecycle(card_id=CARD_1, target="approve", dry_run=False)
        assert raised.value is error
        # The batch is closed as errored with the original error, not refused.
        assert _commit_summary(calls) == {"status": "errored", "error": str(error)}

    @pytest.mark.asyncio
    async def test_commit_non_http_error_is_raised_as_it_came(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()

        async def failing(path, json=None):
            if path.startswith("/mutation-batches"):
                return await post(path, json)
            raise RuntimeError("boom")

        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=failing)),
            pytest.raises(RuntimeError, match="boom") as raised,
        ):
            await server.transition_card_lifecycle(card_id=CARD_1, target="approve", dry_run=False)
        assert type(raised.value) is RuntimeError
        assert _commit_summary(calls) == {"status": "errored", "error": "boom"}

    @pytest.mark.parametrize(
        ("exc", "expected"),
        [
            (RuntimeError("x"), None),
            (_status_error(409, {"detail": {"code": "approval_blocked_policy"}}), None),
            (_status_error(500, {"detail": {"code": "approval_blocked_policy"}}), None),
            (
                _status_error(400, {"detail": {"code": "approval_blocked_policy", "a": 1}}),
                {"code": "approval_blocked_policy", "a": 1},
            ),
            (
                _status_error(400, {"detail": {"code": "approval_blocked_mandatory_missing"}}),
                {"code": "approval_blocked_mandatory_missing"},
            ),
            (_status_error(400, {"detail": {"code": "invalid_action"}}), None),
        ],
        ids=["non-http", "409-gate", "500-gate", "400-policy", "400-mandatory", "400-other"],
    )
    def test_approval_refused_detail(self, exc, expected):
        assert server._approval_refused_detail(exc) == expected


class TestCreateCardsBulkApprovalDowngraded:
    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("response_extra", "expected"),
        [({"approval_downgraded": 2}, 2), ({}, 0)],
        ids=["reported", "older-backend"],
    )
    async def test_summary_carries_approval_downgraded(self, fake_token, response_extra, expected):
        response = {
            "results": [
                {
                    "row_index": 0,
                    "status": "created",
                    "id": "c1",
                    "approval_status": "DRAFT",
                    "approval_blocked": {
                        "requested": "APPROVED",
                        "code": "approval_permission_missing",
                        **_BLOCKERS,
                    },
                }
            ],
            "created": 1,
            "failed": 0,
            "dry_run": False,
            **response_extra,
        }
        post, _patch, _get, calls = _route_writes_through_batch(
            write_responses={"/cards/bulk-create": response}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_cards_bulk(
                cards=[
                    {
                        "row_index": 0,
                        "type": "Application",
                        "name": "X",
                        "approval_status": "APPROVED",
                    }
                ],
                dry_run=False,
            )
        assert _commit_summary(calls) == {
            "rows": 1,
            "created": 1,
            "failed": 0,
            "approval_downgraded": expected,
        }
        data = _parse(out)
        # The per-row reason is passed through untouched.
        assert data["results"][0]["approval_blocked"]["code"] == "approval_permission_missing"
        assert data["results"][0]["approval_status"] == "DRAFT"


class TestRollbackTool:
    @pytest.mark.asyncio
    async def test_dry_run_default(self, fake_token):
        post_mock = AsyncMock(return_value={"dry_run": True, "operations": []})
        with patch.object(server.TurboEAClient, "post", post_mock):
            await server.rollback_batch(batch_id=BATCH_ID)
        path, _ = post_mock.call_args[0][0], None
        body = post_mock.call_args[1]["json"]
        assert path == f"/mutation-batches/{BATCH_ID}/rollback"
        assert body == {"dry_run": True, "force": False}

    @pytest.mark.asyncio
    async def test_force_flag_propagates(self, fake_token):
        post_mock = AsyncMock(return_value={"results": []})
        with patch.object(server.TurboEAClient, "post", post_mock):
            await server.rollback_batch(batch_id=BATCH_ID, dry_run=False, force=True)
        body = post_mock.call_args[1]["json"]
        assert body["dry_run"] is False
        assert body["force"] is True


class TestAnalyzeImpact:
    @pytest.mark.asyncio
    async def test_groups_nodes_by_depth(self, fake_token):
        get_mock = AsyncMock(
            return_value={
                "nodes": [
                    {"id": "centre", "type": "Application", "name": "C"},
                    {"id": "n1", "type": "Application", "name": "N1"},
                    {"id": "n2", "type": "DataObject", "name": "N2"},
                ],
                "edges": [
                    {"source": "centre", "target": "n1", "type": "uses"},
                    {"source": "n1", "target": "n2", "type": "uses"},
                ],
            }
        )
        with patch.object(server.TurboEAClient, "get", get_mock):
            out = await server.analyze_impact(card_id="centre", max_depth=2)
        data = _parse(out)
        # centre at depth 0, n1 at depth 1, n2 at depth 2 (via downstream)
        assert "0" in {str(k) for k in data["nodes_by_depth"].keys()}
        assert "1" in {str(k) for k in data["nodes_by_depth"].keys()}
        assert "2" in {str(k) for k in data["nodes_by_depth"].keys()}

    @pytest.mark.asyncio
    async def test_asks_for_relations_in_effect_today_only(self, fake_token):
        # An impact analysis is about the landscape now: the BFS must not walk a
        # relation that has not started or has ended by its own dates.
        get_mock = AsyncMock(return_value={"nodes": [], "edges": []})
        with patch.object(server.TurboEAClient, "get", get_mock):
            await server.analyze_impact(card_id="centre", max_depth=3)
        assert get_mock.call_args[0][0] == "/reports/dependencies"
        assert get_mock.call_args[1]["params"] == {
            "center_id": "centre",
            "depth": 3,
            "in_effect_only": True,
        }

    @pytest.mark.asyncio
    async def test_depth_clamped(self, fake_token):
        out = await server.analyze_impact(card_id="c", max_depth=99)
        data = _parse(out)
        assert data["error"] == "depth_out_of_range"

    @pytest.mark.asyncio
    async def test_card_type_filter(self, fake_token):
        get_mock = AsyncMock(
            return_value={
                "nodes": [
                    {"id": "centre", "type": "Application", "name": "C"},
                    {"id": "n1", "type": "ITComponent", "name": "ITC"},
                ],
                "edges": [{"source": "centre", "target": "n1", "type": "runs_on"}],
            }
        )
        with patch.object(server.TurboEAClient, "get", get_mock):
            out = await server.analyze_impact(card_id="centre", include_types=["Application"])
        data = _parse(out)
        # ITComponent node should be dropped along with the edge that touches it
        all_node_ids = {n["id"] for nodes in data["nodes_by_depth"].values() for n in nodes}
        assert "n1" not in all_node_ids


class TestDiagramReadTools:
    @pytest.mark.asyncio
    async def test_list_diagrams_passes_card_filter(self, fake_token):
        get_mock = AsyncMock(return_value=[])
        with patch.object(server.TurboEAClient, "get", get_mock):
            await server.list_diagrams(card_id="c1")
        path, kwargs = get_mock.call_args[0][0], get_mock.call_args[1]
        assert path == "/diagrams"
        assert kwargs["params"] == {"card_id": "c1"}

    @pytest.mark.asyncio
    async def test_get_diagram(self, fake_token):
        get_mock = AsyncMock(return_value={"id": DIAGRAM_ID, "name": "X"})
        with patch.object(server.TurboEAClient, "get", get_mock):
            await server.get_diagram(diagram_id=DIAGRAM_ID)
        assert get_mock.call_args[0][0] == f"/diagrams/{DIAGRAM_ID}"


class TestAddCardComment:
    @pytest.mark.asyncio
    async def test_threaded_reply(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch(
            write_responses={f"/cards/{CARD_1}/comments": {"id": "cmt-1"}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.add_card_comment(
                card_id=CARD_1, body="reply", parent_id="cmt-0", dry_run=False
            )
        assert _parse(out) == {"id": "cmt-1", "batch_id": "B-001"}
        (write,) = [c for c in calls["post"] if not c[0].startswith("/mutation-batches")]
        path, body = write
        assert path == f"/cards/{CARD_1}/comments"
        # Backend CommentCreate names the field `content` — sending `body`
        # was an unconditional 422 (#802 audit).
        assert body["content"] == "reply"
        assert "body" not in body
        assert body["parent_id"] == "cmt-0"


class TestCreateSoaw:
    SECTIONS = [
        {"heading": "Scope", "body": "Everything."},
        {"heading": "Constraints", "body": "Budget.", "insert_after": "1.1"},
    ]

    @pytest.mark.asyncio
    async def test_dry_run_shows_translated_payload(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_soaw(
                initiative_id="i1", title="SoAW for X", sections=self.SECTIONS
            )
        # A preview posts no SoAW: only its own dry-run batch, opened and closed.
        assert calls["post"] == [
            ("/mutation-batches?row_count=1", {"tool_name": "create_soaw", "dry_run": True}),
            ("/mutation-batches/B-001/commit", {"summary": {"status": "previewed"}}),
        ]
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["batch_id"] == "B-001"
        wc = data["would_create"]
        # Backend field is `name`, not `title` — sending `title` was the
        # unconditional 422 of #802.
        assert wc["name"] == "SoAW for X"
        assert "title" not in wc
        # Sections are a dict keyed by custom section id, not a list.
        assert wc["sections"] == {
            "custom_mcp_1": {
                "title": "Scope",
                "content": "Everything.",
                "hidden": False,
            },
            "custom_mcp_2": {
                "title": "Constraints",
                "content": "Budget.",
                "hidden": False,
                "insertAfter": "1.1",
            },
        }
        assert wc["initiative_id"] == "i1"
        assert wc["status"] == "draft"

    @pytest.mark.asyncio
    async def test_commit_posts_backend_fields_through_batch(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            write_responses={"/soaw": {"id": "S-1", "name": "SoAW for X"}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_soaw(
                initiative_id="i1",
                title="SoAW for X",
                sections=self.SECTIONS,
                dry_run=False,
            )
        data = _parse(out)
        assert data["id"] == "S-1"
        assert data["batch_id"] == "B-001"
        soaw_calls = [c for c in calls["post"] if c[0] == "/soaw"]
        assert len(soaw_calls) == 1
        body = soaw_calls[0][1]
        assert body["name"] == "SoAW for X"
        assert isinstance(body["sections"], dict)
        assert "title" not in body

    @pytest.mark.asyncio
    @pytest.mark.parametrize("status", ["in_review", "approved", "signed", "accepted"])
    async def test_rejects_non_draft_status(self, fake_token, status):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out = await server.create_soaw(
                initiative_id="i1",
                title="x",
                sections=[{"heading": "h", "body": "b"}],
                status=status,
                dry_run=False,
            )
        post_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] in ("invalid_status", "unknown_status")

    @pytest.mark.asyncio
    async def test_rejects_malformed_sections(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out_no_heading = await server.create_soaw(
                initiative_id="i1", title="x", sections=[{"body": "b"}], dry_run=False
            )
            out_no_body = await server.create_soaw(
                initiative_id="i1",
                title="x",
                sections=[{"heading": "h"}],
                dry_run=False,
            )
            out_not_dict = await server.create_soaw(
                initiative_id="i1", title="x", sections=["nope"], dry_run=False
            )
        post_mock.assert_not_called()
        assert _parse(out_no_heading)["error"] == "missing_heading"
        assert _parse(out_no_body)["error"] == "missing_body"
        assert _parse(out_not_dict)["error"] == "invalid_section"


_IGNORED_DRY_RUN_MESSAGE = (
    "The Turbo EA backend did not honour dry_run (it is older "
    "than 2.180.0), so this call WAS PERSISTED. Tell the user; "
    "upgrade the backend before using diagram previews."
)


class TestUpdateDiagramDryRun:
    @pytest.mark.asyncio
    async def test_dry_run_is_a_backend_dry_run_inside_a_dry_run_batch(self, fake_token):
        # Regression: before the backend had a `dry_run` flag, forwarding one
        # in the PATCH body silently overwrote the diagram. The preview now
        # always carries `dry_run: true`, which the backend rolls back.
        verified = {
            "dry_run": True,
            "id": DIAGRAM_ID,
            "name": "New name",
            "card_ids": [CARD_1],
            "card_refs": ["11111111-2222-3333-4444-555555555555"],
            "xml_chars": 92,
            "xml_changed": True,
            "changes": {"name": {"old": "Landscape", "new": "New name"}},
            "added_card_ids": [],
            "removed_card_ids": [],
        }
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={f"/diagrams/{DIAGRAM_ID}": verified},
            get_responses={
                f"/diagrams/{DIAGRAM_ID}": {"id": DIAGRAM_ID, "data": {"xml": "<old/>"}}
            },
        )
        xml = '<mxGraphModel><object cardId="11111111-2222-3333-4444-555555555555"/></mxGraphModel>'
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.update_diagram(
                diagram_id=DIAGRAM_ID, drawio_xml=xml, name="New name"
            )
        assert calls["patch"] == [
            (f"/diagrams/{DIAGRAM_ID}", {"data": {"xml": xml}, "name": "New name", "dry_run": True})
        ]
        assert calls["post"] == [
            ("/mutation-batches?row_count=1", {"tool_name": "update_diagram", "dry_run": True}),
            (
                "/mutation-batches/B-001/commit",
                {"summary": {"diagram_id": DIAGRAM_ID, "status": "previewed"}},
            ),
        ]
        assert _parse(out) == {
            "dry_run": True,
            "diagram_id": DIAGRAM_ID,
            "would_update": {"data": {"xml": xml}, "name": "New name"},
            "verified": verified,
            "batch_id": "B-001",
            "new_card_refs": ["11111111-2222-3333-4444-555555555555"],
        }

    @pytest.mark.asyncio
    async def test_a_backend_that_ignored_dry_run_is_reported_as_persisted(self, fake_token):
        # A backend older than 2.180.0 drops the unknown `dry_run` flag and
        # commits: the response then lacks `dry_run: true`, and the tool must
        # say the diagram was overwritten, never present it as a preview.
        committed = {"id": DIAGRAM_ID, "name": "n", "card_ids": []}
        post, patch_, _get, calls = _route_writes_through_batch(
            patch_responses={f"/diagrams/{DIAGRAM_ID}": committed}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            out = await server.update_diagram(diagram_id=DIAGRAM_ID, name="n")
        data = _parse(out)
        assert data["error"] == "backend_ignored_dry_run"
        assert data["persisted"] == committed
        assert data["batch_id"] == "B-001"
        assert data["message"] == _IGNORED_DRY_RUN_MESSAGE
        assert "dry_run" not in data
        assert calls["post"][-1] == (
            "/mutation-batches/B-001/commit",
            {"summary": {"status": "backend_ignored_dry_run"}},
        )

    @pytest.mark.asyncio
    async def test_commit_body_carries_dry_run_false(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={f"/diagrams/{DIAGRAM_ID}": {"id": DIAGRAM_ID}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            out = await server.update_diagram(diagram_id=DIAGRAM_ID, name="n", dry_run=False)
        assert _parse(out) == {"id": DIAGRAM_ID, "batch_id": "B-001"}
        assert calls["patch"] == [(f"/diagrams/{DIAGRAM_ID}", {"name": "n", "dry_run": False})]
        assert calls["post"] == [
            ("/mutation-batches?row_count=1", {"tool_name": "update_diagram", "dry_run": False}),
            (
                "/mutation-batches/B-001/commit",
                {"summary": {"diagram_id": DIAGRAM_ID, "xml_sent": False}},
            ),
        ]

    @pytest.mark.asyncio
    async def test_commit_with_xml_records_it_changed(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={f"/diagrams/{DIAGRAM_ID}": {"id": DIAGRAM_ID}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            await server.update_diagram(diagram_id=DIAGRAM_ID, drawio_xml="<x/>", dry_run=False)
        assert calls["post"][-1] == (
            "/mutation-batches/B-001/commit",
            {"summary": {"diagram_id": DIAGRAM_ID, "xml_sent": True}},
        )


class TestUpdateDiagramKeepsItsSettings:
    """`PATCH /diagrams/{id}` stores `data` whole, so an XML update must carry
    the diagram's other settings over or the backend deletes them."""

    _STORED = {
        "id": DIAGRAM_ID,
        "data": {
            "xml": "<old/>",
            "card_refs": ["11111111-2222-3333-4444-555555555555"],
            "view": {"kind": "ldv", "rootId": "r1"},
            "cardLabels": {"fields": ["lifecycle"]},
            "hideRelationLabels": True,
            "notation": "archimate",
            "thumbnail": "<svg>old</svg>",
        },
    }
    _KEPT = {
        "view": {"kind": "ldv", "rootId": "r1"},
        "cardLabels": {"fields": ["lifecycle"]},
        "hideRelationLabels": True,
        "notation": "archimate",
        "thumbnail": "<svg>old</svg>",
    }

    def _routes(self, stored, patch_response):
        return _route_writes_through_batch(
            patch_responses={f"/diagrams/{DIAGRAM_ID}": patch_response},
            get_responses={f"/diagrams/{DIAGRAM_ID}": stored},
        )

    @pytest.mark.asyncio
    async def test_commit_merges_the_new_xml_into_the_stored_data(self, fake_token):
        post, patch_, get, calls = self._routes(self._STORED, {"id": DIAGRAM_ID})
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.update_diagram(
                diagram_id=DIAGRAM_ID, drawio_xml="<new/>", dry_run=False
            )
        assert _parse(out) == {"id": DIAGRAM_ID, "batch_id": "B-001"}
        assert calls["get"] == [(f"/diagrams/{DIAGRAM_ID}", None)]
        # Every other key survives; `card_refs` is derived, the backend
        # re-extracts it from the new XML.
        assert calls["patch"] == [
            (f"/diagrams/{DIAGRAM_ID}", {"data": {**self._KEPT, "xml": "<new/>"}, "dry_run": False})
        ]

    @pytest.mark.asyncio
    async def test_dry_run_sends_the_merged_data_as_a_backend_dry_run(self, fake_token):
        verified = {"dry_run": True, "id": DIAGRAM_ID, "xml_changed": True}
        post, patch_, get, calls = self._routes(self._STORED, verified)
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.update_diagram(diagram_id=DIAGRAM_ID, drawio_xml="<new/>")
        # The only write is the backend's rolled-back dry run, inside a
        # dry-run batch: nothing is persisted.
        assert calls["patch"] == [
            (f"/diagrams/{DIAGRAM_ID}", {"data": {**self._KEPT, "xml": "<new/>"}, "dry_run": True})
        ]
        assert calls["post"][0] == (
            "/mutation-batches?row_count=1",
            {"tool_name": "update_diagram", "dry_run": True},
        )
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["verified"] == verified
        # The preview names what is kept rather than echoing a whole SVG.
        assert data["would_update"] == {"data": {"xml": "<new/>"}}
        assert data["kept_data_keys"] == [
            "cardLabels",
            "hideRelationLabels",
            "notation",
            "thumbnail",
            "view",
        ]

    @pytest.mark.asyncio
    async def test_a_diagram_with_only_xml_is_sent_only_the_new_xml(self, fake_token):
        stored = {"id": DIAGRAM_ID, "data": {"xml": "<old/>", "card_refs": []}}
        post, patch_, get, calls = self._routes(stored, {"dry_run": True, "id": DIAGRAM_ID})
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.update_diagram(diagram_id=DIAGRAM_ID, drawio_xml="<new/>")
        assert calls["patch"] == [
            (f"/diagrams/{DIAGRAM_ID}", {"data": {"xml": "<new/>"}, "dry_run": True})
        ]
        assert "kept_data_keys" not in _parse(out)

    @pytest.mark.asyncio
    async def test_a_stored_diagram_without_data_is_sent_only_the_new_xml(self, fake_token):
        post, patch_, get, calls = self._routes(
            {"id": DIAGRAM_ID, "data": None}, {"id": DIAGRAM_ID}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            await server.update_diagram(diagram_id=DIAGRAM_ID, drawio_xml="<new/>", dry_run=False)
        assert calls["patch"] == [
            (f"/diagrams/{DIAGRAM_ID}", {"data": {"xml": "<new/>"}, "dry_run": False})
        ]

    @pytest.mark.asyncio
    async def test_a_name_only_update_reads_nothing_and_sends_no_data(self, fake_token):
        post, patch_, get, calls = self._routes(self._STORED, {"id": DIAGRAM_ID})
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            await server.update_diagram(diagram_id=DIAGRAM_ID, name="n", dry_run=False)
        assert calls["get"] == []
        assert calls["patch"] == [(f"/diagrams/{DIAGRAM_ID}", {"name": "n", "dry_run": False})]

    @pytest.mark.asyncio
    async def test_an_unreadable_diagram_is_refused_before_any_batch(self, fake_token):
        request = httpx.Request("GET", f"http://x/diagrams/{DIAGRAM_ID}")
        response = httpx.Response(404, json={"detail": "Diagram not found"}, request=request)
        missing = httpx.HTTPStatusError("404", request=request, response=response)
        post, patch_, _get, calls = self._routes(self._STORED, {"id": DIAGRAM_ID})
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=missing)),
        ):
            out = await server.update_diagram(
                diagram_id=DIAGRAM_ID, drawio_xml="<new/>", dry_run=False
            )
        assert _parse(out) == {
            "error": "diagram_unavailable",
            "diagram_id": DIAGRAM_ID,
            "status": "refused",
            "http_status": 404,
            "detail": "Diagram not found",
        }
        assert calls["post"] == []
        assert calls["patch"] == []


class TestAssignStakeholders:
    @pytest.mark.asyncio
    async def test_assign_sends_json_body_not_query_string(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            write_responses={f"/cards/{CARD_1}/stakeholders": {"id": STAKEHOLDER_ID}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.assign_stakeholders(
                operations=[
                    {
                        "action": "assign",
                        "card_id": CARD_1,
                        "user_id": "u1",
                        "role": "responsible",
                    }
                ],
                dry_run=False,
            )
        data = _parse(out)
        assert data["batch_id"] == "B-001"
        st_calls = [c for c in calls["post"] if c[0].startswith("/cards/")]
        assert len(st_calls) == 1
        path, body = st_calls[0]
        assert path == f"/cards/{CARD_1}/stakeholders"  # no ?user_id=… query string
        assert body == {"user_id": "u1", "role": "responsible"}

    @pytest.mark.asyncio
    async def test_remove_uses_client_delete(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch()
        delete_mock = AsyncMock(return_value={})
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "delete", delete_mock),
        ):
            out = await server.assign_stakeholders(
                operations=[{"action": "remove", "stakeholder_id": STAKEHOLDER_ID}],
                dry_run=False,
            )
        data = _parse(out)
        delete_mock.assert_awaited_once_with(f"/stakeholders/{STAKEHOLDER_ID}")
        assert data["outcomes"][0]["result"] == {"status": "deleted"}

    @pytest.mark.asyncio
    async def test_malformed_op_rejected_in_dry_run(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out_missing = await server.assign_stakeholders(
                operations=[{"action": "assign", "card_id": "c1"}]
            )
            out_unknown = await server.assign_stakeholders(
                operations=[{"action": "promote", "card_id": "c1"}]
            )
        post_mock.assert_not_called()
        missing = _parse(out_missing)
        assert missing["error"] == "missing_fields"
        assert set(missing["missing"]) == {"user_id", "role"}
        assert _parse(out_unknown)["error"] == "unknown_action"


class TestCreateRisks:
    @pytest.mark.asyncio
    async def test_dry_run_shows_translated_payload(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch()
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_risks(
                risks=[
                    {
                        "title": "Key-person dependency",
                        "probability": "high",
                        "impact": "critical",
                        "linked_card_ids": ["c1"],
                    }
                ]
            )
        # The preview opens and closes its own dry-run batch (#1302) and
        # writes nothing.
        assert [c[0] for c in calls["post"]] == [
            "/mutation-batches?row_count=1",
            "/mutation-batches/B-001/commit",
        ]
        assert calls["post"][0][1] == {"tool_name": "create_risks", "dry_run": True}
        data = _parse(out)
        assert data["dry_run"] is True
        assert data["batch_id"] == "B-001"
        assert "confirm_token" not in data
        row = data["would_create"][0]
        # Aliases rewritten onto the real RiskCreate field names.
        assert row["initial_probability"] == "high"
        assert row["initial_impact"] == "critical"
        assert row["card_ids"] == ["c1"]
        assert "probability" not in row
        assert "linked_card_ids" not in row

    @pytest.mark.asyncio
    async def test_commit_single_post_with_card_ids(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            write_responses={"/risks": {"id": "R-1", "reference": "R-000001"}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            out = await server.create_risks(
                risks=[{"title": "t", "linked_card_ids": ["c1", "c2"]}],
                dry_run=False,
            )
        data = _parse(out)
        assert data["batch_id"] == "B-001"
        risk_calls = [c for c in calls["post"] if c[0].startswith("/risks")]
        # One POST /risks with card_ids inline — no follow-up /risks/{id}/cards.
        assert len(risk_calls) == 1
        assert risk_calls[0][0] == "/risks"
        assert risk_calls[0][1]["card_ids"] == ["c1", "c2"]

    @pytest.mark.asyncio
    async def test_numeric_probability_rejected(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out = await server.create_risks(risks=[{"title": "t", "probability": 3}], dry_run=False)
        post_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "invalid_value"
        assert data["field"] == "initial_probability"
        assert data["allowed_values"] == ["very_high", "high", "medium", "low"]

    @pytest.mark.asyncio
    async def test_unknown_field_rejected_never_dropped(self, fake_token):
        post_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "post", post_mock):
            out_status = await server.create_risks(
                risks=[{"title": "t", "status": "mitigated"}], dry_run=False
            )
            out_source = await server.create_risks(
                risks=[{"title": "t", "source_type": "manual"}], dry_run=False
            )
            out_other = await server.create_risks(
                risks=[{"title": "t", "severity": "high"}], dry_run=False
            )
        post_mock.assert_not_called()
        assert _parse(out_status)["error"] == "unknown_field"
        assert "update_risks" in _parse(out_status)["message"]
        assert _parse(out_source)["error"] == "unknown_field"
        other = _parse(out_other)
        assert other["error"] == "unknown_field"
        assert other["field"] == "severity"
        assert "title" in other["allowed_fields"]


class TestUpdateRisks:
    @pytest.mark.asyncio
    async def test_update_validates_literals_and_adds_links(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            patch_responses={f"/risks/{RISK_ID}": {"id": RISK_ID}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "patch", AsyncMock(side_effect=patch_)),
        ):
            out = await server.update_risks(
                updates=[
                    {
                        "risk_id": RISK_ID,
                        "residual_probability": "low",
                        "status": "mitigated",
                        "linked_card_ids": [CARD_9],
                    }
                ],
                dry_run=False,
            )
        data = _parse(out)
        assert data["batch_id"] == "B-001"
        body = calls["patch"][0][1]
        assert body == {"residual_probability": "low", "status": "mitigated"}
        link_calls = [c for c in calls["post"] if c[0] == f"/risks/{RISK_ID}/cards"]
        assert link_calls[0][1] == {"card_ids": [CARD_9]}

    @pytest.mark.asyncio
    async def test_bad_status_rejected(self, fake_token):
        patch_mock = AsyncMock()
        with patch.object(server.TurboEAClient, "patch", patch_mock):
            out = await server.update_risks(
                updates=[{"risk_id": RISK_ID, "status": "resolved"}], dry_run=False
            )
        patch_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "invalid_value"
        assert data["field"] == "status"

    @pytest.mark.asyncio
    async def test_missing_risk_id_rejected(self, fake_token):
        out = await server.update_risks(updates=[{"title": "t"}])
        assert _parse(out)["error"] == "missing_risk_id"


class TestSignAdrComment:
    @pytest.mark.asyncio
    async def test_commit_sends_comment_body(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch(
            write_responses={f"/adr/{ADR_ID}/sign": {"signed": True}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            await server.sign_adr(adr_id=ADR_ID, comment="LGTM", dry_run=False)
        assert (f"/adr/{ADR_ID}/sign", {"comment": "LGTM"}) in calls["post"]

    @pytest.mark.asyncio
    async def test_commit_without_comment_sends_empty_body(self, fake_token):
        post, _patch, _get, calls = _route_writes_through_batch(
            write_responses={f"/adr/{ADR_ID}/sign": {"signed": True}}
        )
        with patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)):
            await server.sign_adr(adr_id=ADR_ID, dry_run=False)
        assert (f"/adr/{ADR_ID}/sign", {}) in calls["post"]


class TestArchiveCardsValidation:
    @pytest.mark.asyncio
    async def test_invalid_child_strategy_rejected_up_front(self, fake_token):
        # The dry-run path calls a different endpoint than the commit, so
        # a bad enum used to pass preview and 422 on commit.
        post_mock = AsyncMock()
        get_mock = AsyncMock()
        with (
            patch.object(server.TurboEAClient, "post", post_mock),
            patch.object(server.TurboEAClient, "get", get_mock),
        ):
            out = await server.archive_cards(card_ids=[CARD_1], child_strategy="orphan")
        post_mock.assert_not_called()
        get_mock.assert_not_called()
        data = _parse(out)
        assert data["error"] == "invalid_child_strategy"
        assert data["allowed_values"] == ["cascade", "disconnect", "reparent"]

    @pytest.mark.asyncio
    async def test_dry_run_includes_would_send_payload(self, fake_token):
        post, patch_, get, calls = _route_writes_through_batch(
            get_responses={f"/cards/{CARD_1}/archive-impact": {"child_count": 0}}
        )
        with (
            patch.object(server.TurboEAClient, "post", AsyncMock(side_effect=post)),
            patch.object(server.TurboEAClient, "get", AsyncMock(side_effect=get)),
        ):
            out = await server.archive_cards(
                card_ids=[CARD_1], reason="cleanup", child_strategy="cascade"
            )
        data = _parse(out)
        assert data["would_send"] == {
            "card_ids": [CARD_1],
            "cascade_all_related": False,
            "child_strategy": "cascade",
            "reason": "cleanup",
        }
