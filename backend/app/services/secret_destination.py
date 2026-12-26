"""When a stored secret has to be entered again: its address moved.

Secrets are write-only: every read answers a mask, and a save that carries the
mask (or nothing) keeps what is stored. A save that keeps the secret but points
the integration at another host would therefore send it to a host its owner never
gave it to, so such a save must bring the secret along
(:func:`needs_secret_again`). Pure functions, shared by the settings and the
ServiceNow routes.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any
from urllib.parse import urlsplit

from fastapi import HTTPException

#: What the admin forms show in place of a stored secret, and may send back.
SECRET_MASKS: frozenset[str] = frozenset({"••••••••", "--------"})


def address_host(address: Any) -> str:
    """The host of a URL or of a bare ``host[:port]``, in lower case.

    ``""`` for no address. A text no host can be read from is returned as it
    is, so two of them only match when they are the same.
    """
    text = str(address or "").strip().lower()
    if not text:
        return ""
    try:
        host = urlsplit(text if "://" in text else f"//{text}").hostname
    except ValueError:
        host = None
    return host or text


def is_new_secret(value: Any) -> bool:
    """Whether a request really carries a secret: not absent, empty or the mask."""
    return bool(value) and value not in SECRET_MASKS


def needs_secret_again(
    *, stored: bool, old: Iterable[str], new: Iterable[str], sent: Iterable[Any]
) -> bool:
    """Whether a save must be refused until the secret is entered again.

    ``stored`` says whether there is a secret to protect, ``old`` / ``new`` are
    the places it goes to before and after the save, and ``sent`` is what the
    request carries for it. Giving up a place (an address cleared) needs nothing.
    """
    if not stored or any(is_new_secret(value) for value in sent):
        return False
    return bool({place for place in new if place} - set(old))


def refuse_kept_secret(secret: str, address: str) -> HTTPException:
    """The 400 for :func:`needs_secret_again`, naming both in the form's words."""
    return HTTPException(
        400,
        f"The {address} changed. Enter the {secret} again: "
        "a stored one is only ever sent to the address it was saved for.",
    )
