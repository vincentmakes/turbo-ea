"""The approval pages' wording, in the languages Turbo EA ships.

One flat JSON file per language in ``consent_locales/``; English is the source.
A language whose file or key is missing reads in English, key by key. Only what
a person reads is here: errors an AI tool reads (``error_description``, the JSON
answers) stay English.
"""

from __future__ import annotations

import json
import re
from html import escape
from pathlib import Path

DEFAULT_LOCALE = "en"
LOCALES = ("en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar")
_RTL_LOCALES = frozenset({"ar"})

# A module constant rather than a literal at the call: header names are
# case-insensitive, so a mutated spelling could never fail a test.
ACCEPT_LANGUAGE = "Accept-Language"

_WEIGHT = re.compile(r"0(\.[0-9]{0,3})?|1(\.0{0,3})?")  # RFC 9110 §12.4.2

_DIRECTORY = Path(__file__).parent / "consent_locales"


def _load(path: Path) -> dict[str, str]:
    """One language's strings; none for a file that is missing or broken, as
    this page in English is better than no page."""
    try:
        return json.loads(path.read_bytes())
    except (OSError, ValueError):
        return {}


# Read once, when the server starts.
_STRINGS = {locale: _load(_DIRECTORY / f"{locale}.json") for locale in LOCALES}


def negotiate(accept_language: str | None) -> str:
    """The supported language a browser prefers: the highest weight first, the
    header's order between equals, matched on the primary subtag (``de-CH`` is
    ``de``). English when none is supported. Entries that make no sense are
    passed over."""
    if not accept_language:
        return DEFAULT_LOCALE
    wanted = []
    for entry in accept_language.split(","):
        tag, separator, parameter = entry.partition(";")
        locale = tag.partition("-")[0].strip().lower()
        weight = 1.0
        if separator:
            name, _, value = parameter.partition("=")
            if name.strip().lower() != "q" or not _WEIGHT.fullmatch(value.strip()):
                continue
            weight = float(value)
        # A weight of 0 means "not this one".
        if locale in LOCALES and weight:
            wanted.append((weight, locale))
    # max() keeps the first of equals.
    return max(wanted, key=lambda w: w[0])[1] if wanted else DEFAULT_LOCALE


def direction(locale: str) -> str:
    """The ``dir`` a page in ``locale`` is laid out in."""
    return "rtl" if locale in _RTL_LOCALES else "ltr"


def _string(locale: str, key: str) -> str:
    return _STRINGS[locale].get(key) or _STRINGS[DEFAULT_LOCALE][key]


def html_text(locale: str, key: str) -> str:
    """One string as HTML. ``{{cancel}}`` in it is the label of the Cancel
    button. Escaped last, so no language file can put markup on the page."""
    return escape(_string(locale, key).replace("{{cancel}}", _string(locale, "cancel")))
