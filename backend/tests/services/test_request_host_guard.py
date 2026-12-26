"""Guard: the application never builds an address from the request's host.

Whoever sends a request chooses its ``Host`` header, and the bundled edge
nginx passes it on. Until 2.249.1 the password mails took their link from
``request.base_url`` when **App Base URL** was empty, so a stranger could have
a genuine reset mail sent whose link, token included, pointed at their own
site. The instance's address has one definition, ``services/public_url.py``.

This scan fails on any read of the request's own address under ``app/``
(``request.base_url``, ``request.url_for``, ``request.url.hostname`` /
``.netloc``, the ``Host`` and ``X-Forwarded-Host`` headers), unless the module
is in ``REQUEST_HOST_OK`` with the reason the value cannot reach anyone but
the sender.

Reads ``app/`` as source, so it is a ``source_scan`` and is deselected under
mutmut (``tests/mutation_plugin.py``).
"""

from __future__ import annotations

import re

import pytest

from tests.app_source import iter_py

pytestmark = pytest.mark.source_scan

REQUEST_HOST = re.compile(
    r"""
    \.base_url\b(?!\s*=)                      # request.base_url, read not assigned
    | \.url_for\(
    | \.url\.(?:hostname|netloc|port)\b
    | headers(?:\.get\(|\[)\s*["'](?:x-forwarded-)?host["']
    """,
    re.IGNORECASE | re.VERBOSE,
)

# ``.base_url`` is also an attribute of HTTP clients and provider configs;
# only a read off the incoming request is what this guard is about.
ON_THE_REQUEST = re.compile(r"\brequest\.(?:base_url|url_for|url\.|headers)", re.IGNORECASE)

REQUEST_HOST_OK: dict[str, str] = {
    "api/v1/bookmarks.py": (
        "the OData address of a saved view, returned only to the signed-in caller "
        "who sent the request, so a forged host reaches nobody else"
    ),
}


def _reads_request_host(text: str) -> bool:
    return any(
        REQUEST_HOST.search(line) and ON_THE_REQUEST.search(line) for line in text.splitlines()
    )


def _modules_reading_the_request_host() -> set[str]:
    return {rel for rel, text in iter_py().items() if _reads_request_host(text)}


def test_no_address_is_built_from_the_request_outside_the_allowlist():
    offenders = sorted(_modules_reading_the_request_host() - set(REQUEST_HOST_OK))
    assert not offenders, (
        "These modules read the request's own host. A link that is sent, stored or shown "
        "to anyone but the sender must come from public_url.public_base_url(); if the value "
        f"only ever returns to the sender, list the module in REQUEST_HOST_OK with why: {offenders}"
    )


def test_allowlist_is_not_stale():
    files = iter_py()
    found = _modules_reading_the_request_host()
    for rel in REQUEST_HOST_OK:
        assert rel in files, f"{rel} no longer exists; drop it from REQUEST_HOST_OK"
        assert rel in found, f"{rel} no longer reads the request's host; drop it"


@pytest.mark.parametrize(
    "snippet",
    [
        'base = str(request.base_url).rstrip("/")',
        'link = request.url_for("reset_password")',
        'host = request.url.hostname or ""',
        "origin = request.url.netloc",
        'host = request.headers.get("host")',
        'host = request.headers["Host"]',
        'host = request.headers.get("X-Forwarded-Host", "")',
    ],
)
def test_scanner_sees_a_read_of_the_request_host(snippet):
    assert _reads_request_host(snippet)


@pytest.mark.parametrize(
    "near_miss",
    [
        'async with httpx.AsyncClient(base_url="https://snow.test") as client:',
        "url = f'{provider.base_url}/v1/chat'",
        "client.base_url = configured",
        'proto = request.headers.get("x-forwarded-proto", "")',
        'secure = request.url.scheme == "https"',
        "path = request.url.path",
        "base_url = public_base_url()",
    ],
)
def test_scanner_ignores_near_misses(near_miss):
    assert not _reads_request_host(near_miss)
