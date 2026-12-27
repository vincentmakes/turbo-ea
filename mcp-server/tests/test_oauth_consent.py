"""A sign-in goes on only for a person who approved it, in the browser they
approved it in (GHSA-wmfg-mcm9-w52p).

Client registration is open, so an exact redirect-URI match proves nothing
about who is behind a client: an attacker registers one named "Claude" with
their own address and sends somebody a link. Before the approval page, a person
already signed in at the identity provider then handed over an authorization
code with one click, and an attacker who started the sign-in themselves needed
only the identity provider's link to be opened.
"""

from __future__ import annotations

import base64
import hashlib
import re
import time
from html import unescape
from unittest.mock import AsyncMock
from urllib.parse import parse_qsl, urlsplit

import pytest
from starlette.applications import Starlette
from starlette.routing import Route
from starlette.testclient import TestClient

from tests.browser import BROWSER, allow, approved, as_browser, decide, request_id
from turbo_ea_mcp import api_client, consent_text, oauth
from turbo_ea_mcp.api_client import McpSessionTokens
from turbo_ea_mcp.consent_page import (
    approval_page,
    describe_address,
    display_name,
    is_loopback,
)
from turbo_ea_mcp.oauth import AUTH_CODE_TTL, OAuthStore, PendingAuth

PUBLIC = "https://ea.example.com/mcp"
IDP = "https://sso.example.com/authorize"
SSO = {"enabled": True, "client_id": "sso-cid", "authorization_endpoint": IDP}
CB = "http://127.0.0.1:5000/cb"
EVIL_CB = "https://evil.example/cb"
VERIFIER = "v" * 43
CHALLENGE = (
    base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
)
# Addresses that begin like this computer's and are somebody else's.
LOOKALIKES = [
    "http://localhost@evil.example/",
    "http://127.0.0.1.evil.example/",
    "http://localhost.evil.example/",
]
REFUSED = "It was started in another browser, was not approved, or has expired."
LOOPBACK, APP = "note_loopback", "note_app"
UNREADABLE = ("", "note_unreadable")


@pytest.fixture
def store(monkeypatch):
    fresh = OAuthStore()
    monkeypatch.setattr(oauth, "store", fresh)
    monkeypatch.setattr(oauth, "MCP_PUBLIC_URL", PUBLIC + "/")
    monkeypatch.setattr(oauth, "MCP_OAUTH_ALLOWED_REDIRECT_URIS", [])
    return fresh


@pytest.fixture
def sso(store, monkeypatch):
    mock = AsyncMock(return_value=SSO)
    monkeypatch.setattr(oauth, "_get_sso_config", mock)
    return mock


@pytest.fixture
def exchange(monkeypatch):
    mock = AsyncMock(return_value={"access_token": "victim.jwt.value"})
    monkeypatch.setattr(api_client, "exchange_sso_code", mock)
    return mock


@pytest.fixture
def new_browser(sso, exchange):
    """Makes browsers, each with its own cookie jar. Over https, as a Secure
    cookie is kept from a plain-http address."""
    app = Starlette(
        routes=[
            Route("/oauth/register", oauth.register_client, methods=["POST"]),
            Route("/oauth/authorize", oauth.authorize),
            Route("/oauth/authorize/decision", oauth.authorize_decision, methods=["POST"]),
            Route("/oauth/callback", oauth.sso_callback),
            Route("/oauth/token", oauth.token_endpoint, methods=["POST"]),
        ]
    )
    return lambda base_url="https://ea.example.com": TestClient(
        app, base_url=base_url, follow_redirects=False
    )


@pytest.fixture
def browser(new_browser):
    return new_browser()


def start(browser, redirect_uri=CB, name="My tool", **overrides):
    """Register a client and open its sign-in link in ``browser``."""
    client_id = browser.post(
        "/oauth/register", json={"client_name": name, "redirect_uris": [redirect_uri]}
    ).json()["client_id"]
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "state": "client-state",
        "code_challenge": CHALLENGE,
        "code_challenge_method": "S256",
        **overrides,
    }
    return browser.get("/oauth/authorize", params=params)


def query_of(resp) -> dict:
    return dict(parse_qsl(urlsplit(resp.headers["location"]).query))


def host_line(name: str) -> str:
    """The prominent line for a host. It reads left to right in any language."""
    return f'<div class="host"><bdi dir="ltr">{name}</bdi></div>'


def an_approval_page(**overrides) -> str:
    """The page for values no request can carry."""
    values = {
        "locale": "en",
        "client_name": "Tool",
        "default_name": "MCP Client",
        "redirect_uri": EVIL_CB,
        "request_id": "rid",
        "action": "/decide",
    }
    return approval_page(**{**values, **overrides}).body.decode()


def assert_refused(resp):
    """The readable page, and no way on from it."""
    assert resp.status_code == 400
    assert "location" not in resp.headers
    assert resp.headers["content-type"] == "text/html; charset=utf-8"
    assert resp.headers["x-frame-options"] == "DENY"
    assert '<html lang="en" dir="ltr">' in resp.text
    assert "<h1>This sign-in cannot continue</h1>" in resp.text
    assert (
        f"<p>{REFUSED} Go back to your AI tool and start the connection again.</p>"
    ) in resp.text


def nonce_of(resp_text: str) -> str:
    [nonce] = re.findall(r'<style nonce="([^"]+)">', resp_text)
    return nonce


def assert_page_headers(resp):
    """What every page here answers with: no framing, caching or scripts."""
    assert resp.headers["content-type"] == "text/html; charset=utf-8"
    assert resp.headers["x-frame-options"] == "DENY"
    assert resp.headers["cache-control"] == "no-store"
    assert resp.headers["referrer-policy"] == "no-referrer"
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["vary"] == "Accept-Language"
    # No form-action: it would block the redirect to the identity provider.
    assert resp.headers["content-security-policy"] == (
        f"default-src 'none'; style-src 'nonce-{nonce_of(resp.text)}'; frame-ancestors 'none'; "
        "base-uri 'none'"
    )
    assert "<script" not in resp.text


# ── The advisory, replayed ──────────────────────────────────────────────────


class TestTheAdvisory:
    def test_a_link_to_an_attackers_client_yields_a_page_and_no_code(self, browser, store):
        resp = start(browser, EVIL_CB, name="Claude")
        assert resp.status_code == 200
        assert "location" not in resp.headers
        assert host_line("evil.example") in resp.text
        [pending] = store.pending.values()
        assert pending.approved is False
        assert store.codes == {}

    def test_the_link_does_not_finish_when_the_page_is_skipped(self, browser, store, exchange):
        """The request id is not a state the callback takes, in the very
        browser that was shown the page either."""
        shown = request_id(start(browser, EVIL_CB, name="Claude"))
        resp = browser.get("/oauth/callback", params={"code": "victim-code", "state": shown})
        assert_refused(resp)
        exchange.assert_not_awaited()
        assert store.codes == {}
        assert list(store.pending) == [shown]

    @pytest.mark.parametrize("victim_has_own_cookie", [False, True])
    def test_a_sign_in_the_attacker_approved_does_not_finish_for_a_victim(
        self, new_browser, store, exchange, victim_has_own_cookie
    ):
        attacker, victim = new_browser(), new_browser()
        idp = allow(attacker, start(attacker, EVIL_CB, name="Claude"))
        state = query_of(idp)["state"]
        if victim_has_own_cookie:
            start(victim)
        before = dict(store.pending)
        resp = victim.get("/oauth/callback", params={"code": "victim-code", "state": state})
        assert_refused(resp)
        exchange.assert_not_awaited()
        assert store.codes == {}
        assert store.pending == before
        assert state in before

    @pytest.mark.asyncio
    async def test_a_person_connecting_their_own_tool_gets_tokens(
        self, browser, store, exchange, monkeypatch
    ):
        session = AsyncMock(
            return_value=McpSessionTokens(
                access_token="session.jwt.value",
                expires_in=3600,
                refresh_token="tea1r.x",
                session_id="s1",
                scope="mcp:read",
            )
        )
        monkeypatch.setattr(api_client, "create_mcp_session", session)
        page = start(browser)
        client_id = next(iter(store.clients))
        state = query_of(allow(browser, page))["state"]
        back = browser.get("/oauth/callback", params={"code": "idp-code", "state": state})
        assert back.status_code == 302
        assert back.headers["location"].startswith(CB + "?")
        exchange.assert_awaited_once_with("idp-code", f"{PUBLIC}/oauth/callback")
        assert query_of(back)["state"] == "client-state"
        assert store.pending == {}
        tokens = browser.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": query_of(back)["code"],
                "client_id": client_id,
                "redirect_uri": CB,
                "code_verifier": VERIFIER,
            },
        )
        assert tokens.status_code == 200, tokens.text
        assert tokens.json()["refresh_token"] == "tea1r.x"
        assert await oauth.resolve_token(tokens.json()["access_token"]) == "session.jwt.value"


# ── The decision ────────────────────────────────────────────────────────────


class TestAllow:
    def test_goes_to_the_identity_provider_under_a_fresh_state(self, browser, store):
        page = start(browser)
        shown = request_id(page)
        assert list(store.pending) == [shown]
        resp = allow(browser, page)
        [internal] = store.pending
        assert internal != shown
        assert len(internal) == 43
        assert resp.headers["location"].startswith(IDP + "?")
        assert query_of(resp) == {
            "client_id": "sso-cid",
            "response_type": "code",
            "redirect_uri": f"{PUBLIC}/oauth/callback",
            "scope": "openid email profile",
            "response_mode": "query",
            "state": internal,
        }
        assert store.pending[internal].approved is True

    @pytest.mark.parametrize("config", [{"enabled": False}, {}])
    def test_sso_switched_off_meanwhile_is_a_503_and_keeps_the_request(
        self, browser, store, sso, config
    ):
        page = start(browser)
        sso.return_value = config
        resp = decide(browser, page, "allow")
        assert resp.status_code == 503
        assert resp.json() == {"error": "server_error", "error_description": "SSO not configured"}
        assert store.pending[request_id(page)].approved is False
        # So Allow works once SSO is back.
        sso.return_value = SSO
        allow(browser, page)

    def test_a_request_answered_while_sso_was_looked_up_is_not_answered_twice(
        self, browser, store, sso
    ):
        page = start(browser)

        async def answered_meanwhile():
            store.pending.clear()
            return SSO

        sso.side_effect = answered_meanwhile
        assert_refused(decide(browser, page, "allow"))
        assert store.pending == {}


class TestCancel:
    def test_tells_a_tool_on_this_computer_with_access_denied(self, browser, store, sso):
        page = start(browser)
        sso.reset_mock()
        resp = decide(browser, page, "deny")
        assert resp.status_code == 303
        assert resp.headers["location"].startswith(CB + "?")
        assert query_of(resp) == {
            "error": "access_denied",
            "error_description": "The connection was not approved",
            "state": "client-state",
        }
        assert store.pending == {}
        sso.assert_not_awaited()

    @pytest.mark.parametrize(
        "uri", [EVIL_CB, "cursor://anysphere.cursor-mcp/oauth/callback", *LOOKALIKES]
    )
    def test_never_delivers_the_person_to_any_other_address(self, browser, store, sso, uri):
        page = start(browser, uri)
        sso.reset_mock()
        resp = decide(browser, page, "deny")
        assert resp.status_code == 200
        assert "location" not in resp.headers
        assert (
            "<h1>Cancelled</h1><p>Nothing was connected. You can close this page.</p>"
        ) in resp.text
        assert_page_headers(resp)
        assert store.pending == {}
        sso.assert_not_awaited()
        assert_refused(decide(browser, page, "allow"))

    def test_leaves_nothing_to_allow_afterwards(self, browser, store):
        page = start(browser)
        decide(browser, page, "deny")
        assert_refused(decide(browser, page, "allow"))


class TestARefusedDecision:
    @pytest.fixture
    def page(self, browser, sso):
        page = start(browser)
        sso.reset_mock()
        return page

    @pytest.fixture(autouse=True)
    def _nothing_moves(self, page, store, sso):
        """Whatever is refused below leaves the request as it was."""
        before = dict(store.pending)
        yield
        assert store.pending == before
        assert [p.approved for p in store.pending.values()] == [False]
        sso.assert_not_awaited()

    @pytest.mark.parametrize("decision", ["allow", "deny"])
    def test_without_the_cookie(self, new_browser, page, decision):
        assert_refused(decide(new_browser(), page, decision))

    @pytest.mark.parametrize("decision", ["allow", "deny"])
    @pytest.mark.parametrize("cookie", [BROWSER, "short", "b" * 42 + "!", "b" * 44, ""])
    def test_with_another_or_a_malformed_cookie(self, new_browser, page, decision, cookie):
        assert_refused(decide(as_browser(new_browser(), cookie), page, decision))

    def test_an_unknown_request_id(self, browser, page):
        resp = browser.post(
            "/oauth/authorize/decision", data={"request": "x" * 43, "decision": "allow"}
        )
        assert_refused(resp)

    @pytest.mark.parametrize("decision", ["", "ALLOW", "yes"])
    def test_an_unknown_decision(self, browser, page, decision):
        assert_refused(decide(browser, page, decision))

    @pytest.mark.parametrize("missing", ["request", "decision"])
    def test_a_missing_field(self, browser, page, missing):
        data = {"request": request_id(page), "decision": "allow"}
        del data[missing]
        assert_refused(browser.post("/oauth/authorize/decision", data=data))

    @pytest.mark.parametrize("override", [{"request": ["x"]}, {"decision": {}}, {"decision": True}])
    def test_a_field_that_is_not_text(self, browser, page, override):
        data = {"request": request_id(page), "decision": "allow", **override}
        assert_refused(browser.post("/oauth/authorize/decision", json=data))

    def test_a_file_in_place_of_a_field(self, browser, page):
        resp = browser.post(
            "/oauth/authorize/decision",
            data={"request": request_id(page)},
            files={"decision": ("allow", b"allow")},
        )
        assert_refused(resp)

    def test_an_unreadable_body(self, browser, page):
        resp = browser.post(
            "/oauth/authorize/decision",
            content=b"garbage",
            headers={"content-type": "application/json"},
        )
        assert resp.status_code == 400
        assert resp.json() == {"error": "invalid_request"}


def test_an_expired_request_cannot_be_allowed(browser, store):
    page = start(browser)
    store.pending[request_id(page)].created_at = time.time() - AUTH_CODE_TTL - 1
    assert_refused(decide(browser, page, "allow"))
    assert store.pending == {}


@pytest.mark.parametrize("decision", ["allow", "deny"])
def test_an_approved_request_takes_no_second_decision(browser, store, decision):
    """Its state travels through the identity provider, so it is not a secret
    of the page any more."""
    state = query_of(allow(browser, start(browser)))["state"]
    resp = browser.post("/oauth/authorize/decision", data={"request": state, "decision": decision})
    assert_refused(resp)
    assert list(store.pending) == [state]


# ── The callback ────────────────────────────────────────────────────────────


class TestTheCallbackChecksBothConditions:
    @pytest.fixture
    def pending(self, store):
        entry = approved(PendingAuth("c", CB, "mcp:read", "st", "ch", "S256"))
        store.pending["st8"] = entry
        return entry

    def call(self, client):
        return client.get("/oauth/callback", params={"code": "c", "state": "st8"})

    def test_the_helpers_own_request_passes(self, browser, pending, exchange):
        assert self.call(as_browser(browser)).status_code == 302
        exchange.assert_awaited_once()

    def test_the_right_browser_without_approval(self, browser, pending, store, exchange):
        pending.approved = False
        assert_refused(self.call(as_browser(browser)))
        exchange.assert_not_awaited()
        assert store.pending == {"st8": pending}

    @pytest.mark.parametrize("cookie", [None, "c" * 43, "b" * 44, "b" * 42])
    def test_approval_without_the_right_browser(self, browser, pending, store, exchange, cookie):
        client = browser if cookie is None else as_browser(browser, cookie)
        assert_refused(self.call(client))
        exchange.assert_not_awaited()
        assert store.pending == {"st8": pending}
        assert store.codes == {}

    def test_a_request_bound_to_no_browser_matches_none(self, browser, pending):
        pending.browser_hash = ""
        assert_refused(self.call(browser))
        assert_refused(self.call(as_browser(browser)))


def test_a_request_starts_unapproved_and_bound_to_no_browser():
    fresh = PendingAuth("c", CB, "mcp:read", "st", "ch", "S256")
    assert (fresh.approved, fresh.browser_hash) == (False, "")


# ── The browser cookie ──────────────────────────────────────────────────────


def cookie_of(resp) -> tuple[str, str, set[str]]:
    """The one cookie set: its name, its value and its attributes."""
    [header] = resp.headers.get_list("set-cookie")
    first, *attributes = header.split("; ")
    name, _, value = first.partition("=")
    return name, value, {a.lower() for a in attributes}


class TestTheBrowserCookie:
    def test_over_https(self, browser, store):
        name, value, attributes = cookie_of(start(browser))
        assert name == "__Host-tea-mcp-signin"
        assert attributes == {"httponly", "max-age=600", "path=/", "samesite=lax", "secure"}
        assert re.fullmatch(r"[A-Za-z0-9_-]{43}", value)
        # Only its hash is kept.
        [pending] = store.pending.values()
        assert pending.browser_hash == hashlib.sha256(value.encode()).hexdigest()
        assert value not in repr(pending)

    @pytest.mark.parametrize(
        ("public_url", "path"),
        [
            ("http://localhost:8920/mcp", "/mcp"),
            ("http://localhost:8920/mcp/", "/mcp"),
            ("http://localhost:8001/MCPX/", "/MCPX"),
            ("http://localhost:8001", "/"),
            ("http://localhost:8001/", "/"),
        ],
    )
    def test_over_plain_http(self, browser, monkeypatch, public_url, path):
        monkeypatch.setattr(oauth, "MCP_PUBLIC_URL", public_url)
        [header] = start(browser).headers.get_list("set-cookie")
        first, *attributes = header.split("; ")
        assert first.startswith("tea-mcp-signin=")
        assert sorted(attributes) == ["HttpOnly", "Max-Age=600", f"Path={path}", "SameSite=lax"]

    def test_a_plain_http_install_signs_in(self, new_browser, monkeypatch, exchange):
        monkeypatch.setattr(oauth, "MCP_PUBLIC_URL", "http://localhost:8001")
        browser = new_browser("http://localhost:8001")
        state = query_of(allow(browser, start(browser)))["state"]
        back = browser.get("/oauth/callback", params={"code": "c", "state": state})
        assert "code" in query_of(back)

    def test_two_tools_connecting_at_once_in_one_browser_both_finish(self, browser):
        first, second = start(browser, name="One"), start(browser, name="Two")
        assert cookie_of(first)[1] == cookie_of(second)[1]
        for page in (first, second):
            state = query_of(allow(browser, page))["state"]
            back = browser.get("/oauth/callback", params={"code": "c", "state": state})
            assert "code" in query_of(back)

    def test_a_malformed_value_is_replaced(self, browser):
        for bad in ("short", "b" * 42 + ".", "b" * 44):
            value = cookie_of(start(as_browser(browser, bad)))[1]
            assert value != bad
            assert re.fullmatch(r"[A-Za-z0-9_-]{43}", value)

    def test_each_browser_gets_its_own(self, new_browser):
        assert cookie_of(start(new_browser()))[1] != cookie_of(start(new_browser()))[1]


# ── The page ────────────────────────────────────────────────────────────────


class TestThePage:
    def test_what_it_says(self, browser, store):
        page = start(browser, name="Claude")
        [shown] = store.pending
        text = re.sub(r"<style.*?</style>", "", page.text, flags=re.S)
        assert text == (
            '<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            "<title>Connect an AI tool to Turbo EA?</title></head><body><main>"
            "<h1>Connect an AI tool to Turbo EA?</h1>"
            "<p>An AI tool is asking to connect to Turbo EA with your account.</p>"
            "<dl><dt>Access will be sent to</dt>"
            '<dd class="well"><div class="host"><bdi dir="ltr">127.0.0.1:5000</bdi></div>'
            f'<code class="address"><bdi dir="ltr">{CB}</bdi></code>'
            '<div class="note">This address is an app on this computer.</div></dd>'
            "<dt>Name the tool gave itself (not verified)</dt><dd><bdi>Claude</bdi></dd>"
            "<dt>What it will be able to do</dt>"
            "<dd>Read and change Turbo EA data with your permissions, until the connection is "
            "revoked or expires.</dd></dl>"
            "<p><strong>Allow this only if you started it yourself from the tool, just "
            "now.</strong> If you followed a link someone sent you, or do not recognise the "
            "address, choose Cancel.</p>"
            f'<form method="post" action="{PUBLIC}/oauth/authorize/decision" autocomplete="off">'
            f'<input type="hidden" name="request" value="{shown}">'
            '<button class="allow" type="submit" name="decision" value="allow">Allow</button>'
            '<button type="submit" name="decision" value="deny">Cancel</button>'
            "</form></main></body></html>"
        )

    @pytest.mark.parametrize("kind", ["approval", "message"])
    def test_headers_forbid_framing_caching_and_scripts(self, browser, kind):
        page = start(browser)
        resp = page if kind == "approval" else decide(browser, page, "neither")
        assert_page_headers(resp)

    def test_the_nonce_is_new_every_time(self, browser):
        nonces = {nonce_of(start(browser).text) for _ in range(3)}
        assert len(nonces) == 3
        assert all(len(nonce) == 43 for nonce in nonces)

    def test_a_hostile_name_is_text(self, browser):
        name = "\u202e<script>alert(1)</script>\n\"'&\u200b"
        page = start(browser, name=name)
        assert "<bdi>&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#x27;&amp;</bdi>" in page.text
        assert "<script" not in page.text
        assert not {"\u202e", "\u200b"} & set(page.text)

    def test_a_hostile_address_is_text(self, browser):
        uri = "https://evil.example/\"><script>alert(1)</script>'\u202e&x"
        page = start(browser, uri)
        assert host_line("evil.example") in page.text
        [address] = re.findall(
            r'<code class="address"><bdi dir="ltr">([^<]*)</bdi></code>', page.text
        )
        # As the browser would be sent it, so what is read is where it goes.
        assert unescape(address) == (
            "https://evil.example/%22%3E%3Cscript%3Ealert(1)%3C/script%3E'%E2%80%AE&x"
        )
        assert "&#x27;" in address and "&amp;x" in address
        state = query_of(allow(browser, page))["state"]
        back = browser.get("/oauth/callback", params={"code": "c", "state": state})
        assert back.headers["location"].startswith(unescape(address))
        assert "<script" not in page.text

    @pytest.mark.parametrize(
        ("value", "where"),
        [
            ("client_name", "<bdi>{}</bdi>"),
            ("default_name", "<bdi>{}</bdi>"),
            ("request_id", 'name="request" value="{}">'),
            ("action", 'action="{}" autocomplete'),
        ],
    )
    def test_every_value_passed_in_is_escaped(self, value, where):
        page = an_approval_page(**{"client_name": "", value: "<b>\"'&"})
        assert where.format("&lt;b&gt;&quot;&#x27;&amp;") in page

    def test_the_host_and_the_address_are_escaped(self):
        page = an_approval_page(redirect_uri="https://a'b.example/\"'")
        assert host_line("a&#x27;b.example") in page
        assert "https://a&#x27;b.example/%22&#x27;</bdi></code>" in page

    def test_a_name_with_nothing_visible_reads_as_the_default(self, browser):
        assert "<bdi>MCP Client</bdi>" in start(browser, name="\u200b").text

    def test_an_ordinary_web_address_has_no_note(self, browser):
        assert f"{EVIL_CB}</bdi></code></dd>" in start(browser, EVIL_CB).text


class TestDisplayName:
    @pytest.mark.parametrize(
        ("name", "shown"),
        [
            ("Claude", "Claude"),
            ("Clàude 名前", "Clàude 名前"),
            ("\u202eedualC\u202c", "edualC"),
            ("Cla\u200bude\r\n", "Claude"),
            ("  Claude ", "Claude"),
            ("\u202e\u200b\n ", "MCP Client"),
        ],
    )
    def test_invisible_characters_go(self, name, shown):
        assert display_name(name, oauth.DEFAULT_CLIENT_NAME) == shown


class TestDescribeAddress:
    @pytest.mark.parametrize(
        ("uri", "receiver", "note"),
        [
            ("https://claude.ai/api/mcp/auth_callback", "claude.ai", ""),
            ("https://EVIL.example:8443/cb", "evil.example:8443", ""),
            # The name before the @ is not where it goes.
            ("https://claude.ai@evil.example/cb", "evil.example", ""),
            ("https://claude.ai:443@evil.example:99/cb", "evil.example:99", ""),
            ("https://evil.example?@claude.ai/", "evil.example", ""),
            ("http://localhost/cb", "localhost", LOOPBACK),
            ("http://127.0.0.1:5000/cb", "127.0.0.1:5000", LOOPBACK),
            ("http://[::1]:5000/cb", "[::1]:5000", LOOPBACK),
            ("http://[0:0:0:0:0:0:0:1]:5000/cb", "[::1]:5000", LOOPBACK),
            ("http://127.0.0.1.evil.example/cb", "127.0.0.1.evil.example", ""),
            ("http://[2001:db8::1]/cb", "[2001:db8::1]", ""),
            ("http://claude.ai@[2001:db8::1]/cb", "[2001:db8::1]", ""),
            # Allowed in a host, so shown as it is.
            ("https://claude.ai;evil.example/", "claude.ai;evil.example", ""),
            # Whoever owns the scheme receives it, whatever follows.
            ("cursor://anysphere.cursor-mcp/oauth/callback", "cursor:", APP),
            ("vscode:callback", "vscode:", APP),
            ("evil-app://claude.ai/cb", "evil-app:", APP),
            ("evil-app://localhost/cb", "evil-app:", APP),
            # Cyrillic lookalike letters show as what they are.
            ("https://\u0441laude.ai/cb", "xn--laude-0ye.ai", ""),
            # Not "strasse.example", which is a different host in a browser.
            ("https://stra\u00dfe.example:1/cb", "stra%C3%9Fe.example:1", ""),
            ("https://cl\u200caude.ai/cb", "cl%E2%80%8Caude.ai", ""),
            # Refused by IDNA: shown escaped, never raw.
            ("https://\u202eia.edualc/cb", "%E2%80%AEia.edualc", ""),
            # Read as a browser reads it: escapes undone, letters folded.
            ("https://evil.example%2eclaude.ai/", "evil.example.claude.ai", ""),
            ("http://127.0.0.%31:5000/cb", "127.0.0.1:5000", LOOPBACK),
            ("https://\u24d4vil.example/", "evil.example", ""),
            ("https://\U0001f134vil.example/", "evil.example", ""),
            ("https://claude.ai\u3002evil.example/", "claude.ai.evil.example", ""),
            # Python refuses these as registered; the browser is sent them escaped.
            ("https://claude.ai\uff0f@evil.example/", "evil.example", ""),
            ("https://claude.ai\\@evil.example/", "evil.example", ""),
            ("//evil.example/cb", "evil.example", ""),
        ],
    )
    def test_names_who_receives_the_access(self, uri, receiver, note):
        assert describe_address(uri) == (receiver, note)

    @pytest.mark.parametrize(
        "uri",
        [
            # Refused in a host, written out, escaped or folded into one.
            "https://claude.ai .evil.example/cb",
            "https://claude.ai%20evil.example/cb",
            "https://claude.ai%40evil.example/",
            "https://claude.ai%00.evil.example/",
            "https://claude.ai%1F.evil.example/",
            "https://claude.ai%7F.evil.example/",
            "https://claude.ai%252eevil.example/",
            "https://claude.ai\uff0fevil.example/",
            "https://claude.ai\uff0f\u0435vil.example/",
            "https://claude.ai\uff20evil.example/",
            "https://evil.example%5C.claude.ai/",
            *(f"https://claude.ai%{ord(c):02X}evil.example/" for c in "#/:<>?[]^|%"),
            # No host to Python, evil.example to a browser.
            "https:evil.example/cb",
            "https:///evil.example/cb",
            "https:claude.ai@evil.example/cb",
            "https://claude.ai@/cb",
            "/claude.ai",
            " https://claude.ai/",
            # Not parseable.
            "https://[claude.ai/cb",
            "https://[v1.claude.ai]/cb",
            "https://[::1%claude.ai]/cb",
            "https://claude.ai:port/cb",
            "https://claude.ai:80:90/cb",
            "https://a.example:80:90/cb",
        ],
    )
    def test_an_unreadable_address_is_not_shown_as_its_own_text(self, uri):
        assert describe_address(uri) == UNREADABLE

    def test_a_name_in_front_of_the_real_host_is_not_the_prominent_line(self, browser):
        page = start(browser, "https://claude.ai\uff0f@evil.example/")
        [host] = re.findall(r'<div class="host"><bdi dir="ltr">([^<]*)</bdi></div>', page.text)
        assert "evil.example" in host
        assert "claude.ai" not in host

    def test_an_unreadable_address_is_still_written_out_below(self, browser):
        page = start(browser, "https:claude.ai/cb")
        assert '<div class="host">An address this page cannot read</div>' in page.text
        assert '<code class="address"><bdi dir="ltr">https:claude.ai/cb</bdi></code>' in page.text
        assert (
            '<div class="note">Choose Cancel unless you know exactly what this address is.</div>'
        ) in page.text

    def test_an_app_scheme_carries_its_note(self, browser):
        page = start(browser, "vscode:callback")
        assert host_line("vscode:") in page.text
        assert '<div class="note">This address opens an app on this device.</div>' in page.text


class TestIsLoopback:
    @pytest.mark.parametrize(
        "uri",
        [
            "http://localhost:1234/cb",
            "http://127.0.0.1:5000/cb",
            "https://localhost/cb",
            "http://[::1]:9/cb",
            "http://[0:0:0:0:0:0:0:1]/cb",
        ],
    )
    def test_an_app_on_this_computer(self, uri):
        assert is_loopback(uri) is True

    @pytest.mark.parametrize(
        "uri",
        [
            *LOOKALIKES,
            EVIL_CB,
            "cursor://localhost/cb",
            "http://[2001:db8::1]/cb",
            # Unreadable, the last two in the port or for want of a host.
            "http://localhost%2F.evil.example/",
            "http://localhost:80:90/cb",
            "http:localhost/cb",
        ],
    )
    def test_anything_else(self, uri):
        assert is_loopback(uri) is False


# ── The language ────────────────────────────────────────────────────────────


class TestTheLanguage:
    """The wording itself is in ``test_consent_text.py``."""

    @pytest.fixture
    def pages(self, browser, mcp_status, monkeypatch):
        """Every page a person can meet, asked for in one language."""

        def ask(accept_language):
            browser.headers["accept-language"] = accept_language
            approval = start(browser, EVIL_CB)
            refused = decide(browser, approval, "neither")
            callback = browser.get(
                "/oauth/callback", params={"code": "c", "state": request_id(approval)}
            )
            cancelled = decide(browser, approval, "deny")
            mcp_status.return_value = {"enabled": False}
            monkeypatch.setattr(oauth, "_mcp_status_cache", None)
            paused = start(browser, EVIL_CB)
            pages = [approval, refused, callback, cancelled, paused]
            assert [r.status_code for r in pages] == [200, 400, 400, 200, 503]
            return pages

        return ask

    @pytest.mark.parametrize(
        ("accept", "attributes"),
        [
            ("ar", 'lang="ar" dir="rtl"'),
            ("de-CH, en;q=0.5", 'lang="de" dir="ltr"'),
            ("xx", 'lang="en" dir="ltr"'),
        ],
    )
    def test_every_page_is_in_the_browsers_language(self, pages, accept, attributes):
        for page in pages(accept):
            assert f"<!doctype html><html {attributes}>" in page.text
            assert page.headers["vary"] == "Accept-Language"

    def test_every_string_on_every_page_is_translated(self, pages, monkeypatch):
        """No English is left in the code: each string shows as its own key."""
        english = consent_text._STRINGS["en"]
        monkeypatch.setitem(consent_text._STRINGS, "de", {key: f"[{key}]" for key in english})
        text = "".join(page.text for page in pages("de"))
        text += an_approval_page(locale="de", redirect_uri=CB)
        text += an_approval_page(locale="de", redirect_uri="vscode:x")
        text += an_approval_page(locale="de", redirect_uri="https:x")
        assert set(re.findall(r">\[(\w+)\]", text)) | {"advice"} == set(english)
        assert "</strong> [advice]</p>" in text
        for wording in english.values():
            assert f">{wording}<" not in text

    def test_a_language_file_cannot_put_markup_on_the_page(self, monkeypatch):
        english = consent_text._STRINGS["en"]
        hostile = dict.fromkeys(english, "<script>\"'")
        monkeypatch.setitem(consent_text._STRINGS, "de", hostile)
        page = an_approval_page(locale="de", redirect_uri="https:x")
        page += oauth.consent_page.message_page("de", "refused", 400).body.decode()
        assert "<script" not in page
        assert page.count("&lt;script&gt;&quot;&#x27;") == 16

    def test_a_right_to_left_page_keeps_the_address_left_to_right(self, browser):
        browser.headers["accept-language"] = "ar"
        page = start(browser, EVIL_CB)
        assert host_line("evil.example") in page.text
        assert f'<code class="address"><bdi dir="ltr">{EVIL_CB}</bdi></code>' in page.text

    def test_what_the_tool_reads_stays_english(self, browser):
        browser.headers["accept-language"] = "de"
        resp = decide(browser, start(browser), "deny")
        assert query_of(resp)["error_description"] == "The connection was not approved"
