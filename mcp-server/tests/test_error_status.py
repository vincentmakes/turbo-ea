"""A refusal is read off the response's status, never off the error's text.

The text of a backend error holds the request URL, and a card id is a UUID: one
that happens to contain "403" or "404" used to make any failure on that card
read as a missing permission or a missing logo.
"""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from turbo_ea_mcp import server
from turbo_ea_mcp.api_client import _raise_for_status_with_detail

#: Both codes sit inside the id, and so inside every URL that names it.
TRICKY_ID = "00000000-0000-4000-8000-000403040400"
PNG = "iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAA"


def _backend_error(status: int, detail: object, path: str) -> httpx.HTTPStatusError:
    """The error exactly as ``api_client`` raises it, URL in its text."""
    request = httpx.Request("POST", f"http://backend/api/v1{path}")
    response = httpx.Response(status, json={"detail": detail}, request=request)
    with pytest.raises(httpx.HTTPStatusError) as caught:
        _raise_for_status_with_detail(response)
    assert TRICKY_ID in str(caught.value)
    return caught.value


@pytest.fixture(autouse=True)
def fake_token(monkeypatch):
    monkeypatch.setattr(server, "_stdio_token", "test-token")


def _post(status: int, detail: object) -> AsyncMock:
    """Answers the mutation batch; every other POST fails with ``status``."""

    async def post(path, json=None):
        if path.startswith("/mutation-batches"):
            return {"id": "B-1"}
        raise _backend_error(status, detail, path)

    return AsyncMock(side_effect=post)


class TestStatusOf:
    @pytest.mark.parametrize("status", [400, 403, 404, 500])
    def test_the_status_is_the_responses_own(self, status):
        exc = _backend_error(status, "nope", f"/cards/{TRICKY_ID}")
        assert server._status_of(exc) == status

    @pytest.mark.parametrize(
        "exc",
        [
            RuntimeError("HTTP 403 Forbidden: Not enough permissions"),
            httpx.ConnectError(f"no route to /cards/{TRICKY_ID}"),
        ],
    )
    def test_an_error_without_a_response_has_no_status(self, exc):
        assert server._status_of(exc) is None


@pytest.mark.asyncio
class TestTransitionCardLifecycle:
    async def _approve(self, status: int, detail: object) -> str:
        with patch.object(server.TurboEAClient, "post", _post(status, detail)):
            return await server.transition_card_lifecycle(
                card_id=TRICKY_ID, target="approve", dry_run=False
            )

    async def test_a_server_error_is_not_a_missing_permission(self):
        with pytest.raises(httpx.HTTPStatusError) as caught:
            await self._approve(500, "boom")
        assert caught.value.response.status_code == 500

    async def test_a_real_403_still_is(self):
        assert json.loads(await self._approve(403, "Not enough permissions")) == {
            "status": "pending",
            "reason": "missing_permission",
            "deep_link": f"/cards/{TRICKY_ID}?tab=approval",
            "target": "approve",
            "batch_id": "B-1",
        }


@pytest.mark.asyncio
class TestSignAdr:
    async def _sign(self, status: int, detail: object) -> str:
        with patch.object(server.TurboEAClient, "post", _post(status, detail)):
            return await server.sign_adr(adr_id=TRICKY_ID, dry_run=False)

    async def test_a_server_error_is_not_a_missing_permission(self):
        with pytest.raises(httpx.HTTPStatusError) as caught:
            await self._sign(500, "boom")
        assert caught.value.response.status_code == 500

    async def test_a_real_403_still_is(self):
        data = json.loads(await self._sign(403, "Not enough permissions"))
        assert data["status"] == "pending"
        assert data["reason"] == "missing_adr_sign_permission"
        assert data["deep_link"] == f"/ea-delivery/adr/{TRICKY_ID}?action=sign"


@pytest.mark.asyncio
class TestCardLogos:
    @pytest.mark.parametrize(
        "status, detail, expected",
        [
            (500, "boom", "failed"),
            (404, "Card not found", "failed"),
            (403, "Not enough permissions", "forbidden"),
            (
                400,
                "Custom logos are not enabled for card type 'Provider'",
                "logos_disabled_for_type",
            ),
        ],
    )
    async def test_an_upload_failure_is_named_by_its_status(self, status, detail, expected):
        upload = AsyncMock(
            side_effect=_backend_error(status, detail, f"/cards/{TRICKY_ID}/logo"),
        )
        with (
            patch.object(server.TurboEAClient, "post", _post(500, "unexpected")),
            patch.object(server.TurboEAClient, "post_file", upload),
        ):
            out = await server.set_card_logos(
                items=[{"card_id": TRICKY_ID, "image_base64": PNG}], dry_run=False
            )
        upload.assert_awaited_once()
        assert json.loads(out)["results"][0]["status"] == expected

    @pytest.mark.parametrize(
        "status, detail, expected",
        [
            (500, "boom", "failed"),
            (403, "Not enough permissions", "forbidden"),
            (404, "No logo", "no_logo"),
        ],
    )
    async def test_a_failed_clear_is_named_by_its_status(self, status, detail, expected):
        error = _backend_error(status, detail, f"/cards/{TRICKY_ID}/logo")
        with (
            patch.object(server.TurboEAClient, "post", _post(500, "unexpected")),
            patch.object(server.TurboEAClient, "delete", AsyncMock(side_effect=error)),
        ):
            out = await server.clear_card_logos(card_ids=[TRICKY_ID], dry_run=False)
        assert json.loads(out)["results"] == [
            {"card_id": TRICKY_ID, "status": expected, "error": str(error)}
        ]

    async def _read(self, status: int) -> str:
        error = _backend_error(status, "nope", f"/cards/{TRICKY_ID}/logo")
        card = {"logo_updated_at": "2026-08-28T10:00:00Z"}
        with (
            patch.object(server.TurboEAClient, "get", AsyncMock(return_value=card)),
            patch.object(server.TurboEAClient, "get_bytes", AsyncMock(side_effect=error)),
        ):
            return await server.get_card_logo(card_id=TRICKY_ID)

    async def test_a_server_error_is_not_a_missing_logo(self):
        with pytest.raises(httpx.HTTPStatusError) as caught:
            await self._read(500)
        assert caught.value.response.status_code == 500

    async def test_a_logo_deleted_between_the_reads_is_a_missing_logo(self):
        assert json.loads(await self._read(404)) == {"card_id": TRICKY_ID, "status": "no_logo"}
