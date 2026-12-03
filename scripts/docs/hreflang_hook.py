"""MkDocs hook: make the manual's language alternates usable by search engines.

The theme writes one ``<link rel="alternate" hreflang="..">`` per language into
every page, with a path relative to the page (``../../ru/guide/inventory/``).
Search engines only honour fully-qualified alternate URLs, so those tags were
ignored and a translated page could be shown to a reader of another language.

This hook rewrites each alternate to an absolute URL and adds the ``x-default``
alternate, which names the version to show when no language matches. It is
registered under ``hooks:`` in ``mkdocs.yml`` and imports nothing from MkDocs,
so ``backend/tests/services/test_docs_hreflang_hook.py`` can load it by path.
"""

from __future__ import annotations

import re
from urllib.parse import urljoin

DEFAULT_LANG = "en"

_LINK_TAG = re.compile(r"<link\b[^>]*>")
_REL_ALTERNATE = re.compile(r'\brel="alternate"')
_HREF = re.compile(r'\bhref="([^"]*)"')
_HREFLANG = re.compile(r'\bhreflang="([^"]*)"')


def _alternate(tag: str) -> tuple[re.Match[str], str] | None:
    """The ``href`` match and the language of an hreflang alternate tag, else ``None``."""
    lang = _HREFLANG.search(tag)
    href = _HREF.search(tag)
    if _REL_ALTERNATE.search(tag) and lang and href:
        return href, lang.group(1)
    return None


def absolute_alternates(html: str, page_url: str | None, default_lang: str = DEFAULT_LANG) -> str:
    """Return ``html`` with absolute hreflang alternates and an ``x-default`` one.

    ``page_url`` is the page's own absolute URL; every relative alternate is
    resolved against it. Without it (no ``site_url`` configured) nothing can be
    resolved, so the page is returned unchanged.
    """
    if not page_url:
        return html

    def rewrite(match: re.Match[str]) -> str:
        tag = match.group(0)
        found = _alternate(tag)
        if found is None:
            return tag
        href, _lang = found
        return tag[: href.start(1)] + urljoin(page_url, href.group(1)) + tag[href.end(1) :]

    out = _LINK_TAG.sub(rewrite, html)

    # x-default goes straight after the last alternate and points at the default
    # language's version of this page.
    default_url: str | None = None
    insert_at: int | None = None
    for match in _LINK_TAG.finditer(out):
        found = _alternate(match.group(0))
        if found is None:
            continue
        href, lang = found
        if lang == "x-default":
            return out
        if lang == default_lang:
            default_url = href.group(1)
        insert_at = match.end()
    if default_url is None or insert_at is None:
        return out
    x_default = f'<link rel="alternate" href="{default_url}" hreflang="x-default">'
    return out[:insert_at] + x_default + out[insert_at:]


def on_post_page(output: str, page, config) -> str:
    return absolute_alternates(output, page.canonical_url)
