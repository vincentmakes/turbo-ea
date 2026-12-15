"""The external reference on a PPM work package or task (discussion 1525).

A work package or task may point at the item that tracks its execution in
another tool (a Jira issue, a Planner task, an Azure DevOps work item): a URL
and an optional display name such as ``PROJ-123``. It is a link and nothing
more — no API call, no sync.

The rules live here as plain functions, so the schemas (create / update) and
the PATCH routes share one definition and the mutation tests can reach them
(mutmut skips decorated functions):

- ``external_url``: stripped; ``""`` / whitespace / ``None`` is "no URL"
  (``None``). Anything else must be an ``http://`` or ``https://`` address —
  the scheme is matched case-insensitively and the value is stored as typed —
  with a host after the ``//``, no space or control character, and at most
  ``MAX_EXTERNAL_URL_LENGTH`` characters. ``mailto:``, ``javascript:``,
  scheme-relative (``//host``) and relative values are refused.
- ``external_ref``: stripped; ``""`` is "no name" (``None``); plain text of at
  most ``MAX_EXTERNAL_REF_LENGTH`` characters with no control character (it is
  rendered as text, never as HTML).
- A display name needs a URL (``check_reference_pair``). On a PATCH the rule is
  evaluated against the row's resulting state (``merge_external_reference``).
"""

from __future__ import annotations

import re

MAX_EXTERNAL_URL_LENGTH = 2048
MAX_EXTERNAL_REF_LENGTH = 200

URL_SCHEME_MESSAGE = "External URL must be an http:// or https:// address"
URL_LENGTH_MESSAGE = f"External URL must be at most {MAX_EXTERNAL_URL_LENGTH} characters"
REF_LENGTH_MESSAGE = f"Display name must be at most {MAX_EXTERNAL_REF_LENGTH} characters"
REF_TEXT_MESSAGE = "Display name must be plain text on one line"
PAIR_MESSAGE = "A display name needs an external URL"


def normalise_external_url(value: str | None) -> str | None:
    """The URL to store, ``None`` for "no URL"; raises ``ValueError`` otherwise."""
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if len(value) > MAX_EXTERNAL_URL_LENGTH:
        raise ValueError(URL_LENGTH_MESSAGE)
    # A scheme, then a host character (not "/", "?" or "#", so neither
    # "https://" alone nor "https:///path" passes), then no space or control
    # character anywhere.
    if not re.fullmatch(r"https?://[^\x00-\x20\x7f/?#][^\x00-\x20\x7f]*", value, re.IGNORECASE):
        raise ValueError(URL_SCHEME_MESSAGE)
    return value


def normalise_external_ref(value: str | None) -> str | None:
    """The display name to store, ``None`` for "no name"; raises ``ValueError``."""
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if len(value) > MAX_EXTERNAL_REF_LENGTH:
        raise ValueError(REF_LENGTH_MESSAGE)
    if re.search(r"[\x00-\x1f\x7f]", value):
        raise ValueError(REF_TEXT_MESSAGE)
    return value


def check_reference_pair(url: str | None, ref: str | None) -> None:
    """A display name without a URL is refused (``ValueError``)."""
    if ref is not None and url is None:
        raise ValueError(PAIR_MESSAGE)


def merge_external_reference(data: dict, current_url: str | None, current_ref: str | None) -> None:
    """Apply the pairing rule to a PATCH body against the row it updates.

    ``data`` is ``model_dump(exclude_unset=True)`` with both values already
    normalised. The rule is judged on the row's resulting state:

    - a display name sent on its own is fine when the row keeps a URL;
    - clearing the URL while the row keeps a display name the caller did not
      send clears the name too (the reference goes as a whole, rather than
      the save failing);
    - a display name the caller sends while the resulting URL is empty is
      refused (``ValueError``), as on create.

    Mutates ``data`` in place (adds ``external_ref: None`` in the second case).
    """
    url = data["external_url"] if "external_url" in data else current_url
    ref = data["external_ref"] if "external_ref" in data else current_ref
    if url is not None or ref is None:
        return
    if "external_ref" in data:
        raise ValueError(PAIR_MESSAGE)
    data["external_ref"] = None
