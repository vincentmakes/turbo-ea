"""An administrator switched MCP off: every connection is paused, none is ended.

The backend decides (503 ``mcp_paused``, backend/app/services/mcp_switch.py);
this server says it to the AI tool and to the person. What must never happen
is an answer that makes a client drop its tokens: a 401 at the gate, or
``invalid_grant`` at the token endpoint.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from mcp.server.fastmcp.exceptions import ToolError
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.routing import Route
from starlette.testclient import TestClient

from tests.browser import decide
from tests.refresh_tokens import signed_refresh
from turbo_ea_mcp import api_client, oauth, server
from turbo_ea_mcp.api_client import (
    McpPausedError,
    RefreshUnavailableError,
    TurboEAClient,
    _is_paused,
    _raise_for_status_with_detail,
)
from turbo_ea_mcp.oauth import AuthCode, OAuthStore

SENTENCE = (
    "MCP is switched off by an administrator of Turbo EA: this connection is paused, "
    "not ended, and works again once it is switched on."
)
PAUSED_ANSWER = {"error": "temporarily_unavailable", "error_description": SENTENCE}
#: The backend's own answer, as its tests pin it.
BACKEND_ANSWER = {"detail": {"code": "mcp_paused", "message": "…"}}
OFF = {"enabled": False, "sso_configured": True}
CB = "http://127.0.0.1:5000/cb"
VERIFIER = "v" * 43
CHALLENGE = (
    base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
)
PAGE_TITLE = "<h1>MCP is switched off by an administrator</h1>"
PAGE_TEXT = (
    "<p>AI tools cannot connect to Turbo EA at the moment. Connections made earlier are "
    "paused, not ended, and work again once MCP is switched on. Ask your Turbo EA "
    "administrator, then start the connection again from your AI tool.</p>"
)


def assert_paused(resp) -> None:
    assert resp.status_code == 503
    assert resp.headers["retry-after"] == "60"
    assert "www-authenticate" not in resp.headers
    assert json.loads(resp.body) == PAUSED_ANSWER


@pytest.fixture
def wire(monkeypatch):
    """Every backend request is answered by ``wire.reply``."""
    w = SimpleNamespace(reply=httpx.Response(503, json=BACKEND_ANSWER), requests=[])
    real = httpx.AsyncClient

    def handler(request):
        w.requests.append(request)
        return w.reply

    monkeypatch.setattr(
        api_client.httpx,
        "AsyncClient",
        lambda *a, **kw: real(*a, transport=httpx.MockTransport(handler), **kw),
    )
    monkeypatch.setattr(api_client, "MCP_SERVICE_PROOF_KEY", b"k" * 32)
    return w


# ── Telling a pause from an outage ──────────────────────────────────────────


class TestReadingTheBackendsReason:
    def test_the_backends_reason_is_a_pause(self):
        assert _is_paused(httpx.Response(503, json=BACKEND_ANSWER)) is True

    @pytest.mark.parametrize(
        "resp",
        [
            httpx.Response(503),
            httpx.Response(503, text="<html>mcp_paused</html>"),
            httpx.Response(503, json={}),
            httpx.Response(503, json={"detail": "mcp_paused"}),
            httpx.Response(503, json={"detail": None}),
            httpx.Response(503, json={"detail": {}}),
            httpx.Response(503, json={"detail": {"code": "other"}}),
            httpx.Response(503, json=["mcp_paused"]),
            httpx.Response(500, json=BACKEND_ANSWER),
            httpx.Response(403, json=BACKEND_ANSWER),
            httpx.Response(200, json=BACKEND_ANSWER),
        ],
    )
    def test_anything_else_is_not(self, resp):
        assert _is_paused(resp) is False

    def test_the_error_says_the_sentence(self):
        assert str(McpPausedError()) == SENTENCE == api_client.PAUSED_MESSAGE

    def test_it_is_try_again_later_and_not_an_answer_about_the_call(self):
        assert issubclass(McpPausedError, RefreshUnavailableError)
        assert not issubclass(McpPausedError, httpx.HTTPStatusError)

    def test_a_paused_call_raises_it(self):
        request = httpx.Request("GET", "http://backend:8000/api/v1/cards")
        with pytest.raises(McpPausedError):
            _raise_for_status_with_detail(httpx.Response(503, json=BACKEND_ANSWER, request=request))
        with pytest.raises(httpx.HTTPStatusError):
            _raise_for_status_with_detail(httpx.Response(503, request=request))

    @pytest.mark.asyncio
    async def test_opening_and_renewing_raise_it(self, wire):
        with pytest.raises(McpPausedError):
            await api_client.create_mcp_session("jwt", "Claude", "mcp:read")
        with pytest.raises(McpPausedError):
            await api_client.refresh_mcp_session("tea1r.x")
        assert len(wire.requests) == 2


# ── The remembered answer ───────────────────────────────────────────────────


class TestTheStatus:
    @pytest.fixture
    def clock(self, monkeypatch):
        moment = SimpleNamespace(now=1000.0)
        monkeypatch.setattr(
            oauth, "time", SimpleNamespace(monotonic=lambda: moment.now, time=time.time)
        )
        return moment

    @pytest.mark.parametrize(
        ("status", "paused"),
        [
            ({"enabled": False}, True),
            ({"enabled": True}, False),
            # Not an answer this server knows: the backend decides.
            ({}, False),
            ({"enabled": None}, False),
            (["enabled"], False),
        ],
    )
    @pytest.mark.asyncio
    async def test_only_a_plain_off_pauses(self, mcp_status, status, paused):
        mcp_status.return_value = status
        assert await oauth.mcp_is_paused() is paused

    @pytest.mark.asyncio
    async def test_an_answer_is_used_for_five_seconds(self, mcp_status, clock):
        mcp_status.return_value = OFF
        assert await oauth.mcp_is_paused() is True
        mcp_status.return_value = {"enabled": True}
        clock.now += 4.99
        assert await oauth.mcp_is_paused() is True
        assert mcp_status.await_count == 1
        clock.now = 1005.0
        assert await oauth.mcp_is_paused() is False
        assert mcp_status.await_count == 2

    @pytest.mark.asyncio
    async def test_an_unreadable_status_holds_nobody_up(self, mcp_status, clock, caplog):
        mcp_status.side_effect = httpx.ConnectError("refused")
        with caplog.at_level(logging.WARNING, logger="turbo_ea_mcp.oauth"):
            assert await oauth.mcp_is_paused() is False
            # Remembered too: an outage costs one attempt, not one per request.
            assert await oauth.mcp_is_paused() is False
        assert mcp_status.await_count == 1
        assert [(r.levelname, r.getMessage()) for r in caplog.records] == [
            ("WARNING", "Could not read whether MCP is switched on: refused")
        ]

    @pytest.mark.asyncio
    async def test_an_old_off_does_not_outlive_an_outage(self, mcp_status, clock):
        mcp_status.return_value = OFF
        assert await oauth.mcp_is_paused() is True
        clock.now += 5
        mcp_status.side_effect = httpx.ConnectError("refused")
        assert await oauth.mcp_is_paused() is False


# ── The sign-in pages ───────────────────────────────────────────────────────


class TestSigningIn:
    @pytest.fixture
    def sso(self, monkeypatch):
        monkeypatch.setattr(oauth, "store", OAuthStore())
        monkeypatch.setattr(oauth, "MCP_PUBLIC_URL", "https://ea.example.com/mcp")
        mock = AsyncMock(
            return_value={
                "enabled": True,
                "client_id": "sso-cid",
                "authorization_endpoint": "https://sso.example.com/authorize",
            }
        )
        monkeypatch.setattr(oauth, "_get_sso_config", mock)
        return mock

    @pytest.fixture
    def browser(self, sso):
        app = Starlette(
            routes=[
                Route("/oauth/authorize", oauth.authorize),
                Route("/oauth/authorize/decision", oauth.authorize_decision, methods=["POST"]),
            ]
        )
        return TestClient(app, base_url="https://ea.example.com", follow_redirects=False)

    @staticmethod
    def start(browser, redirect_uri=CB):
        return browser.get(
            "/oauth/authorize",
            params={
                "response_type": "code",
                "client_id": oauth.mint_client_id([CB], "Claude"),
                "redirect_uri": redirect_uri,
                "code_challenge": CHALLENGE,
                "code_challenge_method": "S256",
            },
        )

    @staticmethod
    def assert_page(resp):
        assert resp.status_code == 503
        assert "location" not in resp.headers
        assert PAGE_TITLE in resp.text
        assert PAGE_TEXT in resp.text
        assert "<form" not in resp.text

    def test_no_sign_in_starts_while_off(self, browser, sso, mcp_status):
        mcp_status.return_value = OFF
        resp = self.start(browser)
        self.assert_page(resp)
        assert "set-cookie" not in resp.headers
        assert oauth.store.pending == {}
        sso.assert_not_awaited()

    def test_an_unregistered_address_is_still_refused_first(self, browser, mcp_status):
        mcp_status.return_value = OFF
        assert self.start(browser, "https://evil.example/cb").status_code == 400
        mcp_status.assert_not_awaited()

    def test_allow_goes_nowhere_while_off_and_works_once_on(
        self, browser, sso, mcp_status, monkeypatch
    ):
        page = self.start(browser)
        assert page.status_code == 200
        sso.reset_mock()
        monkeypatch.setattr(oauth, "_mcp_status_cache", None)
        mcp_status.return_value = OFF
        self.assert_page(decide(browser, page, "allow"))
        sso.assert_not_awaited()

        monkeypatch.setattr(oauth, "_mcp_status_cache", None)
        mcp_status.return_value = {"enabled": True}
        resp = decide(browser, page, "allow")
        assert resp.status_code == 303
        assert resp.headers["location"].startswith("https://sso.example.com/authorize?")

    def test_the_pages_language_is_the_browsers(self, mcp_status):
        request = Request(
            {"type": "http", "headers": [(b"accept-language", b"ar")], "query_string": b""}
        )
        resp = oauth._paused_page(request)
        assert resp.status_code == 503
        assert b'<html lang="ar" dir="rtl">' in resp.body

    def test_an_unreadable_status_does_not_block_a_sign_in(self, browser, mcp_status):
        mcp_status.side_effect = httpx.ConnectError("refused")
        page = self.start(browser)
        assert page.status_code == 200
        assert decide(browser, page, "allow").status_code == 303


# ── The token endpoint ──────────────────────────────────────────────────────


def _code() -> dict:
    """An authorization code ready to be exchanged; the request that does it."""
    oauth.store.codes["code"] = AuthCode(
        code="code",
        client_id="cid",
        redirect_uri=CB,
        scope="mcp:read",
        code_challenge=CHALLENGE,
        turbo_jwt="h.e30.s",
        client_name="Claude",
    )
    return {"code": "code", "code_verifier": VERIFIER, "redirect_uri": CB}


@pytest.mark.asyncio
class TestTheTokenEndpoint:
    @pytest.fixture(autouse=True)
    def _store(self, monkeypatch):
        monkeypatch.setattr(oauth, "store", OAuthStore())

    async def test_a_renewal_is_put_off(self, wire, caplog):
        with caplog.at_level(logging.WARNING, logger="turbo_ea_mcp.oauth"):
            assert_paused(await oauth._handle_refresh({"refresh_token": signed_refresh()}))
        # A decision of the administrator's, not an outage worth a warning.
        assert caplog.records == []

    async def test_a_code_is_put_off_and_can_be_used_later(self, wire):
        body = _code()
        assert_paused(await oauth._handle_code_exchange(body))
        # Free again, and as the flag it is: not merely something falsy.
        assert oauth.store.codes["code"].used is False
        # The same code again, as a client that waits does.
        assert_paused(await oauth._handle_code_exchange(body))
        assert oauth.store.codes["code"].used is False

        wire.reply = httpx.Response(
            201,
            json={
                "access_token": "h.e30.s",
                "refresh_token": "tea1r.s.0.x",
                "expires_in": 3600,
                "scope": "mcp:read",
            },
        )
        resp = await oauth._handle_code_exchange(body)
        assert resp.status_code == 200
        assert json.loads(resp.body)["refresh_token"] == "tea1r.s.0.x"

    async def test_an_outage_still_reads_as_one(self, wire):
        wire.reply = httpx.Response(503)
        for resp in (
            await oauth._handle_refresh({"refresh_token": signed_refresh()}),
            await oauth._handle_code_exchange(_code()),
        ):
            assert resp.status_code == 503
            assert resp.headers["retry-after"] == "5"
            assert json.loads(resp.body) == {
                "error": "temporarily_unavailable",
                "error_description": "Turbo EA is not reachable, retry shortly",
            }

    async def test_a_connection_without_a_session_is_not_handed_out_while_off(
        self, mcp_status, monkeypatch
    ):
        """The backend is not asked at all when this server has no SECRET_KEY."""
        monkeypatch.setattr(api_client, "create_mcp_session", AsyncMock(return_value=None))
        mcp_status.return_value = OFF
        body = _code()
        assert_paused(await oauth._handle_code_exchange(body))
        assert oauth.store.codes["code"].used is False

        monkeypatch.setattr(oauth, "_mcp_status_cache", None)
        mcp_status.return_value = {"enabled": True}
        resp = await oauth._handle_code_exchange(body)
        assert resp.status_code == 200
        assert "refresh_token" not in json.loads(resp.body)

    async def test_a_session_the_backend_opened_needs_no_second_opinion(
        self, mcp_status, monkeypatch
    ):
        session = api_client.McpSessionTokens(
            access_token="h.e30.s", refresh_token="r", expires_in=60, scope="mcp:read"
        )
        monkeypatch.setattr(api_client, "create_mcp_session", AsyncMock(return_value=session))
        assert (await oauth._handle_code_exchange(_code())).status_code == 200
        mcp_status.assert_not_awaited()


# ── The bearer gate ─────────────────────────────────────────────────────────


def _gate(path: str, *, paused: bool, headers=(), kind="http"):
    """Run the gate once; ``(inner app reached?, messages, times asked)``."""
    reached, sent, asked = [], [], []

    async def inner(scope, receive, send):
        reached.append(scope)

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent.append(message)

    async def is_paused():
        asked.append(path)
        return paused

    async def resolve(token):
        return "jwt"

    gate = server.RequireBearerForMcp(inner, "https://m/meta", resolve=resolve, paused=is_paused)
    asyncio.run(gate({"type": kind, "path": path, "headers": list(headers)}, receive, send))
    return bool(reached), sent, len(asked)


class TestTheGate:
    @pytest.mark.parametrize("path", ["/mcp", "/mcp/", "/mcp/messages"])
    @pytest.mark.parametrize("headers", [(), ((b"authorization", b"Bearer abc"),)])
    def test_a_protocol_request_is_put_off_with_or_without_a_token(self, path, headers):
        reached, sent, _ = _gate(path, paused=True, headers=headers)
        assert not reached
        start, body = sent
        assert start["status"] == 503
        names = {k.decode().lower(): v.decode() for k, v in start["headers"]}
        assert names["retry-after"] == "60"
        assert "www-authenticate" not in names
        assert json.loads(body["body"]) == PAUSED_ANSWER

    def test_it_passes_while_on(self):
        reached, sent, asked = _gate(
            "/mcp", paused=False, headers=[(b"authorization", b"Bearer abc")]
        )
        assert (reached, sent, asked) == (True, [], 1)

    @pytest.mark.parametrize(
        ("path", "kind"),
        [("/oauth/token", "http"), ("/health", "http"), ("/mcp", "lifespan")],
    )
    def test_other_routes_stay_open(self, path, kind):
        assert _gate(path, paused=True, kind=kind) == (True, [], 0)

    def test_the_default_is_the_oauth_modules(self):
        gate = server.RequireBearerForMcp(lambda *a: None, resource_metadata_url="https://m")
        assert gate.paused is oauth.mcp_is_paused

    def test_the_answer_is_sent_on_the_requests_own_channels(self, monkeypatch):
        response = AsyncMock()
        monkeypatch.setattr(oauth, "paused_response", lambda: response)
        gate = server.RequireBearerForMcp(None, "https://m", paused=AsyncMock(return_value=True))
        scope, receive, send = {"type": "http", "path": "/mcp"}, object(), object()
        asyncio.run(gate(scope, receive, send))
        response.assert_awaited_once_with(scope, receive, send)

    def test_the_whole_application_answers_so(self, mcp_status):
        mcp_status.return_value = OFF
        client = TestClient(server.create_app())
        resp = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
        assert resp.status_code == 503
        assert resp.json() == PAUSED_ANSWER
        assert client.get("/health").status_code == 200


# ── A tool call ─────────────────────────────────────────────────────────────


@pytest.mark.asyncio
class TestAToolCall:
    """One that got past the gate in the seconds before it noticed."""

    @pytest.fixture(autouse=True)
    def _signed_in(self, monkeypatch):
        monkeypatch.setattr(server, "_stdio_token", "jwt")

    @pytest.mark.parametrize(
        ("tool", "arguments"),
        [
            ("search_cards", {"query": "SAP"}),
            # Catches the backend's refusals of a query itself.
            ("query_cards", {"query": {"type": "Application"}}),
            # Opens a mutation batch first.
            ("create_cards_bulk", {"cards": [{"type": "Application", "name": "SAP"}]}),
        ],
    )
    async def test_the_tool_reads_one_sentence(self, wire, tool, arguments):
        with pytest.raises(ToolError) as exc:
            await server.mcp.call_tool(tool, arguments)
        assert str(exc.value) == SENTENCE
        assert isinstance(exc.value.__cause__, McpPausedError)
        assert wire.requests

    async def test_paused_in_the_middle_of_a_run_of_rows(self, monkeypatch):
        """A tool that reports each row's failure still ends on the sentence:
        its batch cannot be closed either."""
        calls = []

        async def post(self, path, json=None):
            calls.append(path)
            if path.startswith("/mutation-batches?"):
                return {"id": "b1"}
            raise McpPausedError

        async def delete(self, path):
            calls.append(path)
            raise McpPausedError

        monkeypatch.setattr(TurboEAClient, "post", post)
        monkeypatch.setattr(TurboEAClient, "delete", delete)
        card = "3f2a6c1e-0d4b-4a77-9b1e-5c8d2e7f9a01"
        with pytest.raises(ToolError) as exc:
            await server.mcp.call_tool("clear_card_logos", {"card_ids": [card], "dry_run": False})
        assert str(exc.value) == SENTENCE
        assert f"/cards/{card}/logo" in calls

    async def test_any_other_error_keeps_the_sdks_words(self, wire):
        wire.reply = httpx.Response(503, text="down")
        with pytest.raises(ToolError) as exc:
            await server.mcp.call_tool("search_cards", {})
        assert str(exc.value).startswith("Error executing tool search_cards: ")
        assert isinstance(exc.value.__cause__, httpx.HTTPStatusError)

    async def test_a_call_that_works_is_answered(self, wire):
        wire.reply = httpx.Response(200, json={"items": []})
        content, structured = await server.mcp.call_tool("search_cards", {"page": 3})
        assert json.loads(content[0].text) == {"items": []}
        assert json.loads(structured["result"]) == {"items": []}
        assert wire.requests[0].url.params["page"] == "3"


def test_only_a_pause_is_reworded():
    plain = ToolError("Unknown tool: x")
    assert server._tool_error(plain) is plain
