"""The browser side of an MCP sign-in, for tests (GHSA-wmfg-mcm9-w52p).

``/oauth/authorize`` answers with an approval page and a cookie, and the
decision and the SSO callback are accepted only from the browser holding that
cookie. A test about something else signs in through these helpers:

- ``approved(pending)`` binds a ``PendingAuth`` put in the store by hand to
  ``BROWSER`` and marks it approved; ``as_browser(client)`` gives a
  ``TestClient`` that browser's cookie;
- ``allow(client, page)`` presses Allow on an approval page.
"""

from __future__ import annotations

import hashlib
import re
from html import unescape

from turbo_ea_mcp import oauth

BROWSER = "b" * 43

_REQUEST_ID = re.compile(r'<input type="hidden" name="request" value="([^"]*)">')


def approved(pending: oauth.PendingAuth, browser: str = BROWSER) -> oauth.PendingAuth:
    """``pending`` as the store holds it once ``browser`` pressed Allow."""
    pending.browser_hash = hashlib.sha256(browser.encode()).hexdigest()
    pending.approved = True
    return pending


def as_browser(client, browser: str = BROWSER):
    """``client`` sending ``browser`` as its cookie on every request. A header
    rather than the cookie jar, which would hold back a Secure cookie on the
    test client's plain-http address."""
    name = (
        "__Host-tea-mcp-signin" if oauth.MCP_PUBLIC_URL.startswith("https:") else "tea-mcp-signin"
    )
    client.headers["cookie"] = f"{name}={browser}"
    return client


def request_id(page) -> str:
    """The request id in an approval page."""
    [value] = _REQUEST_ID.findall(page.text)
    return unescape(value)


def decide(client, page, decision: str):
    """Answer an approval page as ``client``'s browser."""
    return client.post(
        "/oauth/authorize/decision",
        data={"request": request_id(page), "decision": decision},
        follow_redirects=False,
    )


def allow(client, page):
    """Press Allow: the redirect to the identity provider."""
    assert page.status_code == 200, page.text
    assert "location" not in page.headers
    resp = decide(client, page, "allow")
    assert resp.status_code == 303, resp.text
    return resp
