"""The page a person sees before an AI tool's sign-in goes to the identity provider.

Anyone may register an OAuth client, under any name and with any redirect
address (``oauth.register_client``), so a valid registration says nothing about
who is behind it. The person decides instead, on this page, and the page is
written for that decision: the address that will receive the access is the
prominent part, and the name is labelled as the tool's own claim.

Every value on the page may come from an attacker. It is escaped, invisible and
text-direction characters are taken out or shown as escapes, and the page runs
no script, loads nothing and cannot be framed. The wording comes from
``consent_text``, in the browser's language.
"""

from __future__ import annotations

import ipaddress
import secrets
import unicodedata
from html import escape
from urllib.parse import SplitResult, quote, unquote, urlsplit

from starlette.responses import HTMLResponse

from turbo_ea_mcp.consent_text import ACCEPT_LANGUAGE, direction, html_text

_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "[::1]"})
_WEB_SCHEMES = frozenset({"http", "https"})

# What Starlette's RedirectResponse leaves unescaped in a Location header: an
# address escaped with it reads here exactly as the browser will be sent it.
_LOCATION_SAFE = ":/%#?=@[]!$&'()*+,;"

# Python's IDNA codec folds or drops these four (sharp s becomes "ss"), while
# browsers keep them, so a host holding one would be shown as a different host.
_IDNA_DEVIATIONS = frozenset("\u00df\u03c2\u200c\u200d")

# The characters no browser accepts in a host, beside the space and the control
# ones below it.
_REFUSED_IN_HOST = frozenset("#/:<>?@[\\]^|%\x7f")

# Constants rather than literals in ``_page``: header names are case-insensitive,
# so a mutated spelling could never fail a test.
_CSP = "Content-Security-Policy"
_PAGE_HEADERS = {
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Vary": ACCEPT_LANGUAGE,
}

_STYLE = """
:root { color-scheme: light dark; --page: #f3f5f8; --card: #ffffff; --ink: #1b2430;
  --muted: #566273; --line: #d5dbe3; --well: #f3f5f8; --accent: #1565c0; --on-accent: #ffffff; }
@media (prefers-color-scheme: dark) {
  :root { --page: #10151c; --card: #1a212b; --ink: #e8edf3; --muted: #a5b1c0; --line: #37424f;
    --well: #10151c; --accent: #90caf9; --on-accent: #0b1a2a; }
}
* { box-sizing: border-box; }
body { margin: 0; padding: 24px 16px; min-height: 100vh; display: flex; justify-content: center;
  align-items: center; background: var(--page); color: var(--ink);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
main { width: 100%; max-width: 520px; padding: 28px; background: var(--card);
  border: 1px solid var(--line); border-radius: 12px; overflow-wrap: anywhere; }
h1 { margin: 0 0 12px; font-size: 22px; line-height: 1.3; }
p { margin: 0 0 16px; }
main > p:last-child { margin-bottom: 0; }
dl { margin: 0 0 20px; }
dt { color: var(--muted); font-size: 14px; }
dd { margin: 0 0 16px; }
.well { margin: 4px 0 16px; padding: 12px 14px; background: var(--well);
  border: 1px solid var(--line); border-radius: 8px; }
.host { font-size: 20px; font-weight: 600; line-height: 1.3; }
.address { display: block; margin-top: 6px; color: var(--muted); word-break: break-all;
  font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.note { margin-top: 6px; font-size: 14px; }
form { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
button { flex: 1 1 140px; min-height: 44px; padding: 10px 20px; border-radius: 8px;
  border: 1px solid var(--line); background: transparent; color: var(--ink);
  font: inherit; font-weight: 600; cursor: pointer; }
button.allow { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
"""


def _page(locale: str, title: str, content: str, status_code: int) -> HTMLResponse:
    """The shell every page here shares. ``title`` and ``content`` are already HTML."""
    nonce = secrets.token_urlsafe()
    html = (
        f'<!doctype html><html lang="{locale}" dir="{direction(locale)}">'
        '<head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<title>{title}</title><style nonce="{nonce}">{_STYLE}</style></head>'
        f"<body><main><h1>{title}</h1>{content}</main></body></html>"
    )
    # No ``form-action``: Chrome applies it to the redirects that follow the
    # form's POST as well, and would block the hop to the identity provider.
    csp = f"default-src 'none'; style-src 'nonce-{nonce}'; frame-ancestors 'none'; base-uri 'none'"
    return HTMLResponse(
        html,
        status_code=status_code,
        headers={**_PAGE_HEADERS, _CSP: csp},
    )


def display_name(client_name: str, default: str) -> str:
    """The name a tool gave itself, without control and format characters: a
    bidi override or a zero-width character could make it read as another."""
    visible = "".join(c for c in client_name if unicodedata.category(c) not in ("Cc", "Cf"))
    return visible.strip() or default


def _host(parts: SplitResult) -> str:
    """The host a browser will connect to for an address split in its escaped
    form, an IPv6 one in brackets. ``ValueError`` when there is none, or one a
    browser refuses. Not ``netloc``: that of ``https://claude.ai@evil.example/``
    starts with a user name."""
    escaped = parts.hostname or ""
    if parts.netloc.rpartition("@")[2].startswith("["):
        # A zone ("%eth0") is valid to ipaddress and refused by browsers.
        if "%" in escaped:
            raise ValueError
        return f"[{ipaddress.IPv6Address(escaped)}]"

    # Browsers undo the escapes in a host, then fold compatibility characters:
    # a circled e is an e, a full-width solidus a "/" (and so refused).
    host = unicodedata.normalize("NFKC", unquote(escaped)).lower()
    if not host.isascii() and not _IDNA_DEVIATIONS.intersection(host):
        try:
            host = host.encode("idna").decode()
        except UnicodeError:
            pass  # escaped below, as the browser will be sent it
    if not host or any(c <= " " or c in _REFUSED_IN_HOST for c in host):
        raise ValueError
    return quote(host, safe=_LOCATION_SAFE)


def _as_sent(redirect_uri: str) -> SplitResult:
    """The address split in the escaped form the browser will be sent."""
    return urlsplit(quote(redirect_uri, safe=_LOCATION_SAFE))


def is_loopback(redirect_uri: str) -> bool:
    """Whether ``redirect_uri`` is a web address on the person's own computer.
    ``False`` for one that cannot be read."""
    try:
        parts = _as_sent(redirect_uri)
        parts.port  # raises for a port that is not one
        return parts.scheme in _WEB_SCHEMES and _host(parts) in _LOOPBACK_HOSTS
    except ValueError:
        return False


def describe_address(redirect_uri: str) -> tuple[str, str]:
    """Who receives the access at ``redirect_uri``, and the ``consent_text``
    key of a note on what kind of address it is (empty for an ordinary web
    address).

    The address is read as the browser will be sent it, escaped: the registered
    text can split differently. One whose host cannot be read has no receiver,
    also when a browser might make something of it, as it does of
    ``https:evil.example``; its own text is the attacker's, and may start with a
    name people trust.

    Under a scheme other than http(s) the receiver is whatever app owns the
    scheme, so the scheme is what is shown: the "host" of
    ``other-app://claude.ai/`` names nobody."""
    try:
        parts = _as_sent(redirect_uri)
        if parts.scheme and parts.scheme not in _WEB_SCHEMES:
            return f"{parts.scheme}:", "note_app"
        host = _host(parts)
        receiver = host if parts.port is None else f"{host}:{parts.port}"
    except ValueError:
        return "", "note_unreadable"
    return receiver, "note_loopback" if is_loopback(redirect_uri) else ""


def approval_page(
    *,
    locale: str,
    client_name: str,
    default_name: str,
    redirect_uri: str,
    request_id: str,
    action: str,
) -> HTMLResponse:
    """Ask whether this tool, at this address, may act for the person.

    The host and the address keep their left-to-right order on a right-to-left
    page: reordered, a host would read as another."""
    name = escape(display_name(client_name, default_name))
    host, note = describe_address(redirect_uri)
    receiver = f'<bdi dir="ltr">{escape(host)}</bdi>' if host else html_text(locale, "unreadable")
    note_html = f'<div class="note">{html_text(locale, note)}</div>' if note else ""
    address = escape(quote(redirect_uri, safe=_LOCATION_SAFE))
    content = (
        f"<p>{html_text(locale, 'intro')}</p>"
        "<dl>"
        f"<dt>{html_text(locale, 'receiver_label')}</dt>"
        f'<dd class="well"><div class="host">{receiver}</div>'
        f'<code class="address"><bdi dir="ltr">{address}</bdi></code>{note_html}</dd>'
        f"<dt>{html_text(locale, 'name_label')}</dt>"
        f"<dd><bdi>{name}</bdi></dd>"
        f"<dt>{html_text(locale, 'grant_label')}</dt>"
        f"<dd>{html_text(locale, 'grant')}</dd>"
        "</dl>"
        f"<p><strong>{html_text(locale, 'advice_lead')}</strong> {html_text(locale, 'advice')}</p>"
        # autocomplete: Firefox otherwise restores a hidden field's old value on reload.
        f'<form method="post" action="{escape(action)}" autocomplete="off">'
        f'<input type="hidden" name="request" value="{escape(request_id)}">'
        '<button class="allow" type="submit" name="decision" value="allow">'
        f"{html_text(locale, 'allow')}</button>"
        '<button type="submit" name="decision" value="deny">'
        f"{html_text(locale, 'cancel')}</button>"
        "</form>"
    )
    return _page(locale, html_text(locale, "title"), content, 200)


def message_page(locale: str, message: str, status_code: int) -> HTMLResponse:
    """A short message a person will read in their browser: the strings
    ``<message>_title`` and ``<message>_text``."""
    text = html_text(locale, f"{message}_text")
    return _page(locale, html_text(locale, f"{message}_title"), f"<p>{text}</p>", status_code)
