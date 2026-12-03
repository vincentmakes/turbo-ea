"""``scripts/docs/hreflang_hook.py``, the MkDocs hook behind the manual's hreflang tags.

The hook is imported by path (it lives outside the backend package) and its pure
function is exercised on in-memory HTML shaped like the theme's output.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import SimpleNamespace

_SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "docs" / "hreflang_hook.py"
_spec = importlib.util.spec_from_file_location("hreflang_hook", _SCRIPT)
hook = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook)

SITE = "https://docs.turbo-ea.org"

NESTED_PAGE = (
    "<head>"
    '<link rel="canonical" href="https://docs.turbo-ea.org/de/guide/inventory/">'
    '<link rel="alternate" href="../../../guide/inventory/" hreflang="en">'
    '<link rel="alternate" href="./" hreflang="de">'
    '<link rel="alternate" href="../../../ru/guide/inventory/" hreflang="ru">'
    '<link rel="icon" href="../../../assets/favicon.png">'
    "</head>"
)


class TestAbsoluteAlternates:
    def test_relative_alternates_become_absolute(self):
        out = hook.absolute_alternates(NESTED_PAGE, f"{SITE}/de/guide/inventory/")
        assert f'<link rel="alternate" href="{SITE}/guide/inventory/" hreflang="en">' in out
        assert f'<link rel="alternate" href="{SITE}/de/guide/inventory/" hreflang="de">' in out
        assert f'<link rel="alternate" href="{SITE}/ru/guide/inventory/" hreflang="ru">' in out

    def test_root_relative_alternates_resolve_against_the_site(self):
        html = (
            '<link rel="alternate" href="/" hreflang="en">'
            '<link rel="alternate" href="/ru/" hreflang="ru">'
        )
        out = hook.absolute_alternates(html, f"{SITE}/ru/")
        assert f'href="{SITE}/" hreflang="en"' in out
        assert f'href="{SITE}/ru/" hreflang="ru"' in out

    def test_x_default_points_at_the_default_language_after_the_last_alternate(self):
        out = hook.absolute_alternates(NESTED_PAGE, f"{SITE}/de/guide/inventory/")
        x_default = f'<link rel="alternate" href="{SITE}/guide/inventory/" hreflang="x-default">'
        last = f'<link rel="alternate" href="{SITE}/ru/guide/inventory/" hreflang="ru">'
        assert out.count('hreflang="x-default"') == 1
        assert last + x_default in out

    def test_other_link_tags_are_left_alone(self):
        out = hook.absolute_alternates(NESTED_PAGE, f"{SITE}/de/guide/inventory/")
        assert '<link rel="icon" href="../../../assets/favicon.png">' in out
        assert '<link rel="canonical" href="https://docs.turbo-ea.org/de/guide/inventory/">' in out

    def test_alternate_without_hreflang_is_left_alone(self):
        feed = '<link rel="alternate" type="application/rss+xml" href="feed.xml">'
        assert hook.absolute_alternates(feed, f"{SITE}/") == feed

    def test_attribute_order_does_not_matter(self):
        html = '<link hreflang="en" href="../" rel="alternate">'
        out = hook.absolute_alternates(html, f"{SITE}/ru/")
        assert f'<link hreflang="en" href="{SITE}/" rel="alternate">' in out
        assert f'href="{SITE}/" hreflang="x-default"' in out

    def test_no_x_default_without_the_default_language(self):
        html = '<link rel="alternate" href="/ru/" hreflang="ru">'
        out = hook.absolute_alternates(html, f"{SITE}/ru/")
        assert out == f'<link rel="alternate" href="{SITE}/ru/" hreflang="ru">'

    def test_existing_x_default_is_not_duplicated(self):
        html = (
            '<link rel="alternate" href="/" hreflang="en">'
            '<link rel="alternate" href="/" hreflang="x-default">'
        )
        out = hook.absolute_alternates(html, f"{SITE}/")
        assert out.count('hreflang="x-default"') == 1

    def test_already_absolute_alternates_are_kept(self):
        html = f'<link rel="alternate" href="{SITE}/fr/" hreflang="fr">'
        assert hook.absolute_alternates(html, f"{SITE}/de/") == html

    def test_page_without_a_url_is_returned_unchanged(self):
        assert hook.absolute_alternates(NESTED_PAGE, None) == NESTED_PAGE
        assert hook.absolute_alternates(NESTED_PAGE, "") == NESTED_PAGE

    def test_default_language_is_a_parameter(self):
        html = (
            '<link rel="alternate" href="/" hreflang="en">'
            '<link rel="alternate" href="/de/" hreflang="de">'
        )
        out = hook.absolute_alternates(html, f"{SITE}/", default_lang="de")
        assert f'href="{SITE}/de/" hreflang="x-default"' in out


class TestOnPostPage:
    def test_uses_the_page_canonical_url(self):
        page = SimpleNamespace(canonical_url=f"{SITE}/ru/")
        out = hook.on_post_page('<link rel="alternate" href="../" hreflang="en">', page, {})
        assert f'<link rel="alternate" href="{SITE}/" hreflang="en">' in out
        assert f'href="{SITE}/" hreflang="x-default"' in out
