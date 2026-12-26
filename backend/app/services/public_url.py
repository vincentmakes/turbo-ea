"""The address of this instance in a link it sends.

One definition, used by every mail and every notification link. It is never
derived from a request: whoever sends the request chooses its ``Host`` header,
and a password mail's link carries a token that sets the account's password.
Until 2.249.1 the password mails fell back to the request's host when
**App Base URL** was empty, so a stranger could have a genuine reset mail sent
whose link pointed at a site of their own.
"""

from __future__ import annotations

from urllib.parse import urlparse

from app.config import settings

DEFAULT_PUBLIC_URL = "http://localhost:8920"

_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def _http_origin(value: str) -> str:
    """``scheme://host[:port]`` of an http(s) address, else an empty string."""
    parsed = urlparse(value.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname or "@" in parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}"


def _is_loopback(url: str) -> bool:
    return urlparse(url).hostname in _LOOPBACK_HOSTS


def _deployment_url() -> str:
    """``TURBO_EA_PUBLIC_URL`` as the edge nginx reads it: no scheme means http."""
    value = (settings.PUBLIC_URL or "").strip().rstrip("/")
    if value and "://" not in value:
        value = f"http://{value}"
    return value


def _sole_allowed_origin() -> str:
    """The CORS origin, when the deployment names exactly one.

    Every deployment template passes ``ALLOWED_ORIGINS`` to the backend and
    defaults it to the public address, so an install that updates the image
    but keeps a compose file from before the backend received
    ``TURBO_EA_PUBLIC_URL`` still sends working links. Several origins, or a
    wildcard, name no single address and are not used.
    """
    origins = [o for o in settings.ALLOWED_ORIGINS if o]
    if len(origins) != 1:
        return ""
    return _http_origin(origins[0])


def public_base_url() -> str:
    """The base of every link this instance sends, without a trailing slash.

    1. **App Base URL** from Settings > Email, when the admin filled it in.
    2. ``TURBO_EA_PUBLIC_URL``, the address the instance was deployed with.
    3. The single ``ALLOWED_ORIGINS`` entry.
    4. ``http://localhost:8920``.

    A local ``TURBO_EA_PUBLIC_URL`` (``.env.example`` ships
    ``http://localhost``) gives way to a single ``ALLOWED_ORIGINS`` entry on a
    real host — the MCP server's ``public_app_url`` follows the same rule.
    """
    explicit = (getattr(settings, "_app_base_url", "") or "").strip().rstrip("/")
    if explicit:
        return explicit
    deployed = _deployment_url()
    origin = _sole_allowed_origin()
    origin_is_real = bool(origin) and not _is_loopback(origin)
    if deployed and not (origin_is_real and _is_loopback(deployed)):
        return deployed
    return origin or DEFAULT_PUBLIC_URL
